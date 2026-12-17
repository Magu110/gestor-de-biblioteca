"""Mods: listar lo que hay en cada carpeta de mods, activar/desactivar (con respaldo antes),
crear carpetas que faltan y leer los .jar de Minecraft.

Activar/desactivar = mover el mod entre su carpeta y la carpeta de desactivados del MISMO juego.
Nunca se borra nada. El origen de cada mod desactivado queda anotado en
<desactivados>\\.origen-mods.json (archivo oculto) para saber a donde devolverlo."""
import os, re, json, shutil, zipfile, time
import respaldos

OCULTOS = {'desktop.ini', 'thumbs.db', '.origen-mods.json'}


def _origenes(des):
    try:
        with open(os.path.join(des, '.origen-mods.json'), encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _guardar_origenes(des, datos):
    ruta = os.path.join(des, '.origen-mods.json')
    if os.path.exists(ruta):
        os.system('attrib -h "%s" >nul 2>&1' % ruta)
    with open(ruta, 'w', encoding='utf-8') as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.system('attrib +h "%s" >nul 2>&1' % ruta)


def _medir(p):
    if os.path.isfile(p):
        st = os.stat(p)
        return st.st_size, int(st.st_mtime)
    total, ultima = 0, int(os.stat(p).st_mtime)
    for raiz, _, archivos in os.walk(p):
        for a in archivos:
            try:
                st = os.stat(os.path.join(raiz, a))
                total += st.st_size
                ultima = max(ultima, int(st.st_mtime))
            except OSError:
                pass
    return total, ultima


def _entra(nombre, ubic):
    if nombre.lower() in OCULTOS or nombre.startswith('.'):
        return False
    if nombre in ubic.get('ocultar', []):
        return False
    filtro = ubic.get('filtro')
    if filtro and not any(nombre.lower().endswith(f.lower()) for f in filtro):
        return False
    return True


def listar(ubic, todas):
    """Contenido de una ubicacion de mods: activos y desactivados que salieron de aca."""
    ruta, des = ubic['ruta'], ubic.get('desactivados')
    items = []
    if os.path.isdir(ruta):
        for e in os.scandir(ruta):
            if not _entra(e.name, ubic):
                continue
            if ubic.get('filtro') and e.is_dir():
                continue
            if des and os.path.normcase(e.path) == os.path.normcase(des):
                continue
            b, m = _medir(e.path)
            items.append({'nombre': e.name, 'activo': True, 'carpeta': e.is_dir(), 'bytes': b, 'fecha': m,
                          'protegido': e.name in ubic.get('protegidos', [])})
    if des and os.path.isdir(des) and not ubic.get('soloVer'):
        org = _origenes(des)
        hermanas = [u for u in todas if u.get('desactivados') and os.path.normcase(u['desactivados']) == os.path.normcase(des)]
        for e in os.scandir(des):
            if e.name.lower() in OCULTOS or e.name.startswith('.'):
                continue
            o = org.get(e.name)
            if o:
                mio = os.path.normcase(o) == os.path.normcase(ruta)
            else:
                mio = _duenio(e, hermanas) is ubic
            if not mio:
                continue
            b, m = _medir(e.path)
            items.append({'nombre': e.name, 'activo': False, 'carpeta': e.is_dir(), 'bytes': b, 'fecha': m,
                          'sin_origen': not o})
    items.sort(key=lambda i: (not i['activo'], i['nombre'].lower()))
    if ubic.get('mcpack') == 'shader':
        for i in items:
            i['pack'] = 'Cualquier versión, con Iris u OptiFine'
    elif ubic.get('mcpack') == 'recursos':
        for i in items:
            i['pack'] = info_pack(os.path.join(ruta if i['activo'] else des, i['nombre']))
    if ubic.get('minecraft'):
        for i in items:
            base = ruta if i['activo'] else des
            i['mc'] = info_jar(os.path.join(base, i['nombre']))
    return items


def _duenio(entrada, hermanas):
    """Para algo desactivado a mano (sin anotar): la unica ubicacion que acepta ese tipo de archivo
    por su extension (.jar, .asi...). Si no hay una sola, no se adivina: queda como "guardado a mano"."""
    if entrada.is_dir():
        return None
    aceptan = [u for u in hermanas if u.get('filtro') and any(entrada.name.lower().endswith(f.lower()) for f in u['filtro'])]
    return aceptan[0] if len(aceptan) == 1 else None


def guardados_a_mano(todas):
    """Lo que hay en cada carpeta de desactivados sin origen conocido: [(carpeta, items)]."""
    res = []
    vistas = set()
    for u in todas:
        des = u.get('desactivados')
        if not des or u.get('soloVer') or os.path.normcase(des) in vistas or not os.path.isdir(des):
            continue
        vistas.add(os.path.normcase(des))
        org = _origenes(des)
        hermanas = [x for x in todas if x.get('desactivados') and os.path.normcase(x['desactivados']) == os.path.normcase(des)]
        items = []
        for e in os.scandir(des):
            if e.name.lower() in OCULTOS or e.name.startswith('.') or e.name in org or _duenio(e, hermanas):
                continue
            b, m = _medir(e.path)
            items.append({'nombre': e.name, 'activo': False, 'carpeta': e.is_dir(), 'bytes': b, 'fecha': m})
        if items:
            items.sort(key=lambda i: i['nombre'].lower())
            res.append((des, items))
    return res


def alternar(juego, ubic, nombre, activar):
    """Mueve un mod entre la carpeta de mods y la de desactivados, con respaldo .zip antes."""
    if not nombre or nombre != os.path.basename(nombre) or nombre in ('.', '..'):
        raise ValueError('Nombre de mod no válido.')
    ruta, des = ubic['ruta'], ubic.get('desactivados')
    if not des or ubic.get('soloVer'):
        raise ValueError('Esta carpeta es solo para ver: los mods no se activan desde acá.')
    if nombre in ubic.get('protegidos', []) and not activar:
        raise ValueError(f'{nombre} es necesario para que funcionen los demás mods. No se desactiva desde acá.')
    origen = os.path.join(des if activar else ruta, nombre)
    destino = os.path.join(ruta if activar else des, nombre)
    if not os.path.exists(origen):
        raise FileNotFoundError(f'No encontré «{nombre}». Puede que lo hayas movido: tocá Actualizar.')
    if os.path.exists(destino):
        raise FileExistsError(f'Ya hay un «{nombre}» en la carpeta de destino. Revisalo a mano antes de seguir.')
    accion = 'activar' if activar else 'desactivar'
    zipr = respaldos.respaldar_mod(juego, origen, accion)
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    shutil.move(origen, destino)
    org = _origenes(des)
    if activar:
        org.pop(nombre, None)
    else:
        org[nombre] = ruta
    _guardar_origenes(des, org)
    respaldos.anotar(juego, accion + ' mod', f'{nombre}  ({origen} → {destino})', zipr)
    return {'respaldo': zipr}


# pack_format de los paquetes de recursos -> versiones de Minecraft
PACK_FORMAT = {1: '1.6 a 1.8', 2: '1.9 y 1.10', 3: '1.11 y 1.12', 4: '1.13 y 1.14', 5: '1.15 y 1.16.1', 6: '1.16.2 a 1.16.5',
               7: '1.17', 8: '1.18', 9: '1.19 a 1.19.2', 12: '1.19.3', 13: '1.19.4', 15: '1.20 y 1.20.1', 18: '1.20.2',
               22: '1.20.3 y 1.20.4', 32: '1.20.5 y 1.20.6', 34: '1.21 y 1.21.1', 42: '1.21.2 y 1.21.3', 46: '1.21.4',
               55: '1.21.5', 63: '1.21.6', 64: '1.21.7 y 1.21.8', 69: '1.21.9 y 1.21.10'}


def info_pack(ruta):
    """'Para Minecraft 1.21.4' leyendo pack.mcmeta (dentro del .zip o de la carpeta) sin abrir lo demas."""
    try:
        if os.path.isdir(ruta):
            with open(os.path.join(ruta, 'pack.mcmeta'), encoding='utf-8-sig') as f:
                d = json.load(f)
        else:
            with zipfile.ZipFile(ruta) as z:
                d = json.loads(z.read('pack.mcmeta').decode('utf-8-sig'))
        n = int(d['pack']['pack_format'])
    except Exception:
        return 'Sin dato de versión'
    v = PACK_FORMAT.get(n)
    if v:
        return 'Para Minecraft ' + v
    return f'Formato {n} (Minecraft más nuevo que 1.21.10)' if n > 69 else f'Formato {n}'


def a_papelera(juego, ubic, nombre, activo):
    """Manda un mod (o shader o paquete) a la Papelera de reciclaje, con respaldo .zip antes."""
    if not nombre or nombre != os.path.basename(nombre) or nombre in ('.', '..'):
        raise ValueError('Nombre no válido.')
    if ubic.get('soloVer'):
        raise ValueError('Esta carpeta es solo para ver.')
    if nombre in ubic.get('protegidos', []):
        raise ValueError(f'{nombre} es necesario para los demás mods. No se borra desde acá.')
    base = ubic['ruta'] if activo else ubic.get('desactivados')
    p = os.path.join(base or '', nombre)
    if not base or not os.path.exists(p):
        raise FileNotFoundError(f'No encontré «{nombre}». Tocá Actualizar.')
    zipr = respaldos.respaldar_mod(juego, p, 'borrar')
    respaldos.a_la_papelera(p)
    if not activo:
        org = _origenes(base); org.pop(nombre, None); _guardar_origenes(base, org)
    respaldos.anotar(juego, 'mod a la papelera', p, zipr)
    return {'respaldo': zipr}


def _archivo_conjuntos(admin):
    return os.path.join(admin, 'conjuntos-minecraft.json')


def conjuntos(admin):
    try:
        with open(_archivo_conjuntos(admin), encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def guardar_conjunto(admin, ubic, nombre):
    """Anota que mods estan activos ahora, con un nombre (por ejemplo 'Minecraft 1.21.4')."""
    nombre = (nombre or '').strip()[:60]
    if not nombre:
        raise ValueError('Ponele un nombre al conjunto.')
    activos = sorted(e.name for e in os.scandir(ubic['ruta']) if e.is_file() and _entra(e.name, ubic))
    todos = conjuntos(admin)
    todos[nombre] = {'mods': activos, 'fecha': int(time.time())}
    with open(_archivo_conjuntos(admin), 'w', encoding='utf-8') as f:
        json.dump(todos, f, ensure_ascii=False, indent=1)
    return todos


def borrar_conjunto(admin, nombre):
    todos = conjuntos(admin)
    todos.pop(nombre, None)
    with open(_archivo_conjuntos(admin), 'w', encoding='utf-8') as f:
        json.dump(todos, f, ensure_ascii=False, indent=1)
    return todos


def usar_conjunto(juego, admin, ubic, nombre):
    """Deja activos exactamente los mods del conjunto: un respaldo de toda la carpeta antes, despues mueve."""
    c = conjuntos(admin).get(nombre)
    if not c:
        raise LookupError('No encontré ese conjunto.')
    ruta, des = ubic['ruta'], ubic['desactivados']
    quiero = set(c['mods'])
    activos = {e.name for e in os.scandir(ruta) if e.is_file() and _entra(e.name, ubic)}
    apagar = [n for n in activos - quiero if n not in ubic.get('protegidos', [])]
    prender = [n for n in quiero - activos if os.path.isfile(os.path.join(des, n))]
    faltan = sorted(quiero - activos - set(prender))
    if not apagar and not prender:
        return {'apagados': 0, 'prendidos': 0, 'faltan': faltan, 'respaldo': None}
    zipr = respaldos.respaldar_carpeta(juego, ruta)
    os.makedirs(des, exist_ok=True)
    org = _origenes(des)
    for n in apagar:
        if os.path.exists(os.path.join(des, n)):
            continue
        shutil.move(os.path.join(ruta, n), os.path.join(des, n)); org[n] = ruta
    for n in prender:
        if os.path.exists(os.path.join(ruta, n)):
            continue
        shutil.move(os.path.join(des, n), os.path.join(ruta, n)); org.pop(n, None)
    _guardar_origenes(des, org)
    respaldos.anotar(juego, 'usar conjunto de mods', f'{nombre}: {len(apagar)} apagados, {len(prender)} prendidos', zipr)
    return {'apagados': len(apagar), 'prendidos': len(prender), 'faltan': faltan, 'respaldo': zipr}


def crear_carpeta(ubic):
    os.makedirs(ubic['ruta'], exist_ok=True)
    return ubic['ruta']


# ---------- Minecraft: que hay adentro de cada .jar ----------
# Lo leido se guarda en datos/cache_jars.json: asi la pestaña abre rapido aunque el servidor recien arranque.
_cache_jar = None
_CACHE_JAR = os.path.join(os.environ.get('SAVE_ROOM_DATOS') or os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'datos', 'cache_jars.json')
_cache_cambio = False


def _cargar_cache_jar():
    global _cache_jar
    if _cache_jar is None:
        try:
            with open(_CACHE_JAR, encoding='utf-8') as f:
                _cache_jar = json.load(f)
        except (OSError, ValueError):
            _cache_jar = {}
    return _cache_jar


def guardar_cache_jar():
    """Guarda lo leido si hubo algo nuevo (lo llama el servidor despues de armar la pestaña)."""
    global _cache_cambio
    if not _cache_cambio:
        return
    vivos = {k: v for k, v in _cache_jar.items() if os.path.exists(k.split('|')[0])}   # se olvidan los que ya no estan
    tmp = _CACHE_JAR + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(vivos, f, ensure_ascii=False)
    os.replace(tmp, _CACHE_JAR)
    _cache_cambio = False


def info_jar(ruta):
    global _cache_cambio
    try:
        st = os.stat(ruta)
    except OSError:
        return None
    cache = _cargar_cache_jar()
    clave = f'{ruta}|{int(st.st_mtime)}|{st.st_size}'
    if clave in cache:
        return cache[clave]
    info = {'id': None, 'nombre': None, 'version': None, 'mc': None, 'cargador': None, 'icono': None, 'descripcion': None}
    try:
        with zipfile.ZipFile(ruta) as z:
            nombres = set(z.namelist())
            if 'fabric.mod.json' in nombres or 'quilt.mod.json' in nombres:
                quilt = 'quilt.mod.json' in nombres and 'fabric.mod.json' not in nombres
                d = json.loads(z.read('quilt.mod.json' if quilt else 'fabric.mod.json').decode('utf-8', 'replace'), strict=False)
                if quilt:
                    d = d.get('quilt_loader', {})
                    meta = d.get('metadata', {})
                    info.update(id=d.get('id'), nombre=meta.get('name'), version=d.get('version'), cargador='Quilt',
                                descripcion=meta.get('description'))
                    deps = {x.get('id'): x.get('versions') for x in d.get('depends', []) if isinstance(x, dict)}
                    icono = meta.get('icon')
                else:
                    info.update(id=d.get('id'), nombre=d.get('name'), version=d.get('version'), cargador='Fabric',
                                descripcion=d.get('description'))
                    deps = d.get('depends', {}) or {}
                    icono = d.get('icon')
                mc = deps.get('minecraft')
                info['mc'] = mc if isinstance(mc, str) else (' || '.join(mc) if isinstance(mc, list) else None)
                if isinstance(icono, dict):
                    icono = list(icono.values())[-1] if icono else None
                if icono and icono.lstrip('/') in nombres:
                    info['icono'] = icono.lstrip('/')
            else:
                toml = next((n for n in ('META-INF/neoforge.mods.toml', 'META-INF/mods.toml') if n in nombres), None)
                if toml:
                    t = z.read(toml).decode('utf-8', 'replace')
                    info['cargador'] = 'NeoForge' if 'neoforge' in toml else 'Forge'
                    g = lambda k: (re.search(r'^\s*%s\s*=\s*"([^"]*)"' % k, t, re.M) or [None, None])[1]
                    info.update(id=g('modId'), nombre=g('displayName'), version=g('version'), descripcion=None)
                    m = re.search(r'modId\s*=\s*"minecraft"[^\[]*?versionRange\s*=\s*"([^"]*)"', t, re.S)
                    info['mc'] = m.group(1) if m else None
                    logo = g('logoFile')
                    if logo and logo in nombres:
                        info['icono'] = logo
    except (zipfile.BadZipFile, OSError, ValueError, KeyError):
        info['error'] = 'No se pudo leer el .jar (puede estar dañado).'
    if info['version'] and '${' in str(info['version']):
        info['version'] = None
    for k in [k for k in cache if k.split('|')[0] == ruta]:   # la version vieja del mismo archivo
        del cache[k]
    cache[clave] = info
    _cache_cambio = True
    return info


def icono_jar(ruta, interno):
    with zipfile.ZipFile(ruta) as z:
        return z.read(interno)


def version_mc_de_nombre(nombre_archivo):
    """Adivina la version de Minecraft por el nombre del archivo (ej. ...-mc26.2-... o ...+1.21.1)."""
    m = re.search(r'(?:mc|MC|\+|-|_|^)((?:1\.\d{1,2}(?:\.\d{1,2})?)|(?:2\d\.\d{1,2}(?:\.\d{1,2})?))(?=[-+_.](?:jar|\D)|$)', nombre_archivo)
    return m.group(1) if m else None
