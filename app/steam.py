"""Lee lo que Steam ya sabe: juegos instalados (appmanifest), ultima vez jugado (localconfig),
nombres y tipos (appinfo.vdf, formato binario v28/v29) y portadas en cache (librarycache).
Solo lectura: no cambia nada de Steam."""
import os, re, struct, glob
import plataforma

STEAM = plataforma.carpeta_steam()


def _vdf_texto(texto):
    """Parser minimo de VDF de texto (KeyValues). Devuelve dicts anidados."""
    tokens = re.findall(r'"((?:[^"\\]|\\.)*)"|([{}])', texto)
    pila = [{}]
    clave = None
    for cadena, llave in tokens:
        if llave == '{':
            nuevo = {}
            pila[-1][clave] = nuevo
            pila.append(nuevo)
            clave = None
        elif llave == '}':
            if len(pila) > 1:
                pila.pop()
        elif clave is None:
            clave = cadena
        else:
            pila[-1][clave] = cadena.replace('\\\\', '\\')
            clave = None
    return pila[0]


def leer_vdf(ruta):
    with open(ruta, encoding='utf-8', errors='replace') as f:
        return _vdf_texto(f.read())


def bibliotecas():
    rutas = [os.path.join(STEAM, 'steamapps')]
    try:
        lf = leer_vdf(os.path.join(STEAM, 'steamapps', 'libraryfolders.vdf')).get('libraryfolders', {})
        for v in lf.values():
            if isinstance(v, dict) and v.get('path'):
                p = os.path.join(v['path'], 'steamapps')
                if os.path.normcase(p) not in map(os.path.normcase, rutas):
                    rutas.append(p)
    except OSError:
        pass
    return [r for r in rutas if os.path.isdir(r)]


def prefijo_proton(appid):
    """Linux: la carpeta de usuario del Windows de mentira que Proton le arma a un juego de Windows
    (steamapps/compatdata/<appid>/pfx/drive_c/users/steamuser), o None si no tiene."""
    if os.name == 'nt' or not appid:
        return None
    for b in bibliotecas():
        p = os.path.join(b, 'compatdata', str(appid), 'pfx', 'drive_c', 'users', 'steamuser')
        if os.path.isdir(p):
            return p
    return None


def instalados():
    """[{appid, nombre, carpeta, bytes, ultima_vez}] de cada appmanifest."""
    res = []
    for lib in bibliotecas():
        for acf in glob.glob(os.path.join(lib, 'appmanifest_*.acf')):
            try:
                st = leer_vdf(acf).get('AppState', {})
            except OSError:
                continue
            res.append({
                'appid': st.get('appid'),
                'nombre': st.get('name', ''),
                'carpeta': os.path.join(lib, 'common', st.get('installdir', '')),
                'bytes': int(st.get('SizeOnDisk') or 0),
                'ultima_vez': int(st.get('LastPlayed') or 0),
                'estado': int(st.get('StateFlags') or 0),   # 2 falta actualizar, 256 actualizando, 512 en pausa, 1024 empezo
                'workshop': os.path.join(lib, 'workshop', 'content', str(st.get('appid'))),
            })
    return res


SID_BASE = 76561197960265728   # el numero largo de Steam (SteamID64) menos esto da el numero de cuenta de userdata


def cuentas():
    """{numero de cuenta: {'nombre', 'reciente', 'activa', 'uso'}} de las cuentas de Steam de esta PC: las de
    config/loginusers.vdf y las que tienen carpeta en userdata. activa: la que tiene la sesion abierta ahora (el registro);
    uso: cuando uso esta PC por ultima vez (la fecha de su localconfig.vdf)."""
    try:
        lu = leer_vdf(os.path.join(STEAM, 'config', 'loginusers.vdf')).get('users', {})
    except OSError:
        lu = {}
    res = {}
    for sid, u in lu.items():
        try:
            res[str(int(sid) - SID_BASE)] = {'nombre': u.get('PersonaName') or u.get('AccountName') or '',
                                             'reciente': str(u.get('MostRecent')) == '1'}
        except (ValueError, AttributeError):
            pass
    for cfg in glob.glob(os.path.join(STEAM, 'userdata', '*', 'config', 'localconfig.vdf')):
        c = os.path.basename(os.path.dirname(os.path.dirname(cfg)))
        if c.isdigit() and c != '0':
            res.setdefault(c, {'nombre': '', 'reciente': False})['uso'] = os.path.getmtime(cfg)
    activa = str(plataforma.registro('HKCU', r'Software\Valve\Steam\ActiveProcess', 'ActiveUser') or '')
    for c, v in res.items():
        v.setdefault('uso', 0)
        v['activa'] = c == activa
    return res


def cuenta_principal(preferida=None):
    """La cuenta cuyos datos se muestran, siempre UNA (en una familia de Steam, en la misma PC hay datos de otros):
    la elegida en ajustes.json; si no, la que tiene la sesion abierta; si no, la ultima que inicio sesion; si no,
    la que uso esta PC mas hace menos. None solo si no hay ninguna cuenta."""
    if preferida:
        return str(preferida)
    c = cuentas()
    for clave in ('activa', 'reciente'):
        k = next((k for k, v in c.items() if v.get(clave) and v.get('uso')), None) or next((k for k, v in c.items() if v.get(clave)), None)
        if k:
            return k
    return max(c, key=lambda k: c[k].get('uso') or 0) if c else None


def logros_con_fecha(cuenta):
    """{appid: [fechas]} de los logros que desbloqueaste. Steam guarda la hora de cada uno en
    appcache\\stats\\UserGameStats_<cuenta>_<appid>.bin (bajo "AchievementTimes": nombre -> entero de 32 bits).
    Sirve para saber en que años jugaste cada juego, aunque las horas por año no existan."""
    res = {}
    if not cuenta:
        return res
    marca = b'AchievementTimes\x00'
    for p in glob.glob(os.path.join(STEAM, 'appcache', 'stats', f'UserGameStats_{cuenta}_*.bin')):
        appid = os.path.basename(p)[:-4].rsplit('_', 1)[-1]
        try:
            with open(p, 'rb') as f:
                b = f.read()
        except OSError:
            continue
        fechas, i = [], b.find(marca)
        while i >= 0:
            k = i + len(marca)
            while k < len(b) and b[k] == 2:   # 02 <nombre> 00 <entero>
                fin = b.find(b'\x00', k + 1)
                if fin < 0 or fin + 5 > len(b):
                    break
                t = struct.unpack_from('<I', b, fin + 1)[0]
                if t > 946684800:   # despues del 2000: lo demas no es una fecha
                    fechas.append(t)
                k = fin + 5
            i = b.find(marca, k)
        if fechas:
            res[appid] = fechas
    return res


def historial(cuenta=None):
    """{appid: {'ultima_vez', 'minutos'}} de una cuenta de Steam (o de todas si cuenta es None).
    Ojo: en una familia de Steam, en la misma PC puede haber datos de otra persona en userdata."""
    res = {}
    for cfg in glob.glob(os.path.join(STEAM, 'userdata', cuenta or '*', 'config', 'localconfig.vdf')):
        try:
            d = leer_vdf(cfg)
        except OSError:
            continue
        raiz = d.get('UserLocalConfigStore', {}).get('Software', {}).get('Valve', {}).get('Steam', {})
        apps = raiz.get('apps') or raiz.get('Apps') or {}
        for appid, a in apps.items():
            if not isinstance(a, dict):
                continue
            u = int(a.get('LastPlayed') or 0)
            m = int(a.get('Playtime') or 0)
            prev = res.get(appid, {'ultima_vez': 0, 'minutos': 0})
            res[appid] = {'ultima_vez': max(u, prev['ultima_vez']), 'minutos': prev['minutos'] + m}
    return res


_appinfo_memo = {}   # la deteccion lo lee cada 2 minutos: sin completo, se recuerda mientras el archivo no cambie


def appinfo(buscar=None, completo=False):
    """{appid: {'nombre', 'tipo'}} leyendo appcache/appinfo.vdf (binario). buscar: set de appids (str).
    Con completo, tambien 'comun': la seccion common entera (arte, juego padre...)."""
    ruta = os.path.join(STEAM, 'appcache', 'appinfo.vdf')
    # desde el 16/12/2026 Steam lo guarda partido en appcache\appinfo\appinfo_00.vdf ... appinfo_ff.vdf
    carpeta = os.path.join(STEAM, 'appcache', 'appinfo')
    nuevo = not os.path.isfile(ruta) and os.path.isdir(carpeta)
    leer = (lambda b, c: _appinfo_partido(carpeta, b, c)) if nuevo else (lambda b, c: _appinfo(ruta, b, c))
    if completo:
        return leer(buscar, True)
    try:
        if nuevo:
            st = [e.stat() for e in os.scandir(carpeta) if e.name.startswith('appinfo_')]
            firma = (max((x.st_mtime_ns for x in st), default=0), sum(x.st_size for x in st))
        else:
            x = os.stat(ruta)
            firma = (x.st_mtime_ns, x.st_size)
    except OSError:
        return {}
    clave = (*firma, None if buscar is None else frozenset(buscar))
    if clave not in _appinfo_memo:
        if len(_appinfo_memo) > 4:
            _appinfo_memo.clear()
        _appinfo_memo[clave] = leer(buscar, False)
    return {k: dict(v) for k, v in _appinfo_memo[clave].items()}


def _appinfo(ruta, buscar, completo):
    try:
        data = open(ruta, 'rb').read()
    except OSError:
        return {}
    magic, = struct.unpack_from('<I', data, 0)
    version = magic & 0xFF
    pos = 8
    tabla = None
    if version >= 0x29:
        off, = struct.unpack_from('<q', data, 8)
        pos = 16
        n, = struct.unpack_from('<I', data, off)
        tabla = data[off + 4:].split(b'\x00')[:n]
        tabla = [t.decode('utf-8', 'replace') for t in tabla]
    res = {}
    while pos + 8 <= len(data):
        appid, size = struct.unpack_from('<II', data, pos)
        if appid == 0:
            break
        inicio_kv = pos + 8 + 4 + 4 + 8 + 20 + 4 + 20
        fin = pos + 8 + size
        if buscar is None or str(appid) in buscar:
            try:
                kv = _kv_binario(data, inicio_kv, tabla)[0]
                c = kv.get('appinfo', kv).get('common', {})
                res[str(appid)] = {'nombre': c.get('name', ''), 'tipo': str(c.get('type', '')).lower(), 'cat': _categorias(c)}
                if completo:
                    res[str(appid)]['comun'] = c
            except Exception:
                pass
        pos = fin
    return res


def _appinfo_partido(carpeta, buscar, completo):
    """El formato nuevo: 256 archivos. Cada uno: encabezado, su propia tabla de textos y despues los juegos,
    cada uno como un KV binario que arranca con la seccion "appinfo" y su "appid" (las claves son indices de la tabla)."""
    res = {}
    try:
        archivos = sorted(e.path for e in os.scandir(carpeta) if e.name.startswith('appinfo_') and e.name.endswith('.vdf'))
    except OSError:
        return res
    for ruta in archivos:
        try:
            data = open(ruta, 'rb').read()
            tam_tabla, tam_datos = struct.unpack_from('<II', data, 28)
            inicio = len(data) - tam_datos
            tabla = [t.decode('utf-8', 'replace') for t in data[inicio - tam_tabla:inicio].split(b'\x00')]
            marca = b'\x00' + struct.pack('<I', tabla.index('appinfo')) + b'\x02' + struct.pack('<I', tabla.index('appid'))
        except (OSError, struct.error, ValueError):
            continue
        pos = data.find(marca, inicio)
        while pos >= 0:
            appid, = struct.unpack_from('<i', data, pos + len(marca))
            if buscar is None or str(appid) in buscar:
                try:
                    kv = _kv_binario(data, pos + 5, tabla)[0]   # solo la seccion appinfo (lo que sigue es del proximo juego)
                    c = kv.get('common', {})
                    res[str(appid)] = {'nombre': c.get('name', ''), 'tipo': str(c.get('type', '')).lower(), 'cat': _categorias(c)}
                    if completo:
                        res[str(appid)]['comun'] = c
                except Exception:
                    pass
            pos = data.find(marca, pos + 1)
    return res


# categorias de la tienda de Steam que sirven sin internet: 2 un jugador, 24/37/39 pantalla compartida, 47/48 red local
SIN_INTERNET = {2, 24, 37, 39, 47, 48}
EN_LINEA = {1, 9, 27, 36, 38, 49}   # multijugador, cooperativo, entre plataformas, en linea


def _categorias(c):
    try:
        return sorted(int(k.split('_')[1]) for k in (c.get('category') or {}) if k.startswith('category_'))
    except (ValueError, AttributeError):
        return []


def solo_en_linea(cat):
    """Sin un jugador ni juego local, pero con multijugador: no se puede jugar sin internet. Sin categorias: no se sabe (None)."""
    if not cat:
        return None
    return not (set(cat) & SIN_INTERNET) and bool(set(cat) & EN_LINEA)


def _texto(b):
    """Steam guarda casi todo en UTF-8, pero algunos nombres viejos vienen en Windows-1252 (por ejemplo el ® de Far Cry® 3)."""
    try:
        return b.decode('utf-8')
    except UnicodeDecodeError:
        return b.decode('cp1252', 'replace')


def _kv_binario(data, pos, tabla):
    obj = {}
    while True:
        t = data[pos]; pos += 1
        if t == 0x08:
            return obj, pos
        if tabla is not None:
            i, = struct.unpack_from('<I', data, pos); pos += 4
            clave = tabla[i]
        else:
            fin = data.index(b'\x00', pos); clave = data[pos:fin].decode('utf-8', 'replace'); pos = fin + 1
        if t == 0x00:
            obj[clave], pos = _kv_binario(data, pos, tabla)
        elif t == 0x01:
            fin = data.index(b'\x00', pos); obj[clave] = _texto(data[pos:fin]); pos = fin + 1
        elif t in (0x02, 0x04, 0x06):
            obj[clave], = struct.unpack_from('<i', data, pos); pos += 4
        elif t == 0x03:
            obj[clave], = struct.unpack_from('<f', data, pos); pos += 4
        elif t == 0x07:
            obj[clave], = struct.unpack_from('<Q', data, pos); pos += 8
        elif t == 0x0A:
            obj[clave], = struct.unpack_from('<q', data, pos); pos += 8
        else:
            raise ValueError('tipo KV desconocido %d' % t)


def portadas(appid, base=None):
    """Rutas locales de portada (600x900), fondo (hero) y logo, si Steam las tiene en cache.
    Con base, busca los mismos nombres en esa carpeta (arte bajado o armado a mano)."""
    base = base or os.path.join(STEAM, 'appcache', 'librarycache', str(appid))
    if not os.path.isdir(base):
        return {}
    encontrados = {}
    for raiz, _, archivos in os.walk(base):
        for a in archivos:
            encontrados.setdefault(a.lower(), os.path.join(raiz, a))
    res = {}
    for clave, nombres in (('portada', ['library_600x900.jpg', 'library_capsule.jpg']),
                           ('fondo', ['library_hero.jpg']),
                           ('cabecera', ['header.jpg', 'library_header.jpg']),
                           ('logo', ['logo.png'])):
        for n in nombres:
            if n in encontrados:
                res[clave] = encontrados[n]; break
    return res


_paquetes = {'mtime': None, 'apps': set()}


def _kv_simple(d, pos):
    """KeyValues binario sin tabla de textos (el de packageinfo.vdf)."""
    res = {}
    while True:
        t = d[pos]; pos += 1
        if t == 8:
            return res, pos
        f = d.index(b'\0', pos); k = d[pos:f].decode('utf-8', 'replace'); pos = f + 1
        if t == 0:
            v, pos = _kv_simple(d, pos)
        elif t == 1:
            f = d.index(b'\0', pos); v = d[pos:f].decode('utf-8', 'replace'); pos = f + 1
        elif t in (2, 3):
            v = struct.unpack_from('<i' if t == 2 else '<f', d, pos)[0]; pos += 4
        elif t == 7:
            v = struct.unpack_from('<Q', d, pos)[0]; pos += 8
        else:
            raise ValueError(f'tipo {t}')
        res[k] = v


def apps_con_licencia():
    """Las apps de los paquetes que Steam tiene en esta PC (appcache/packageinfo.vdf): lo que es tuyo, aunque no este bajado.
    Se lee de nuevo solo si el archivo cambio."""
    ruta = os.path.join(STEAM, 'appcache', 'packageinfo.vdf')
    try:
        m = os.path.getmtime(ruta)
    except OSError:
        return set()
    if _paquetes['mtime'] == m:
        return _paquetes['apps']
    apps = set()
    try:
        d = open(ruta, 'rb').read()
        magic = struct.unpack_from('<I', d, 0)[0]
        pos, extra = 8, (8 if magic >= 0x06565528 else 0)
        while True:
            pid = struct.unpack_from('<I', d, pos)[0]; pos += 4
            if pid == 0xFFFFFFFF:
                break
            pos += 24 + extra
            v, pos = _kv_simple(d, pos)
            for paq in v.values():
                if isinstance(paq, dict):
                    apps.update(str(a) for a in (paq.get('appids') or {}).values())
    except (OSError, ValueError, struct.error, IndexError):
        pass
    _paquetes.update(mtime=m, apps=apps)
    return apps

