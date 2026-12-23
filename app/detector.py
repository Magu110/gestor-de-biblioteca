"""Detecta los juegos de la PC (instalados y desinstalados con partidas) combinando lo que saben
Steam, Xbox, GOG y Epic con el catalogo.json. Solo lee: no mueve ni borra nada.

Uso por consola (lo usa armar-juegos.ps1):  python detector.py --json
"""
import struct
import os, re, json, glob, time, threading, unicodedata, zlib
import steam, plataforma, nvidia, sesiones, epic

U = os.path.expanduser('~')
# los datos van en la carpeta del proyecto; la app instalada pasa otra (SAVE_ROOM_DATOS = %APPDATA%\Save Room)
ADMIN = os.environ.get('SAVE_ROOM_DATOS') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.makedirs(ADMIN, exist_ok=True)
CATALOGO = os.path.join(ADMIN, 'catalogo.json')
DATOS = os.path.join(ADMIN, 'datos')
TOKENS = {
    '{U}': U, '{D}': os.path.join(U, 'Documents'), '{SG}': os.path.join(U, 'Saved Games'),
    '{R}': os.path.join(U, 'AppData', 'Roaming'), '{L}': os.path.join(U, 'AppData', 'Local'),
    '{LL}': os.path.join(U, 'AppData', 'LocalLow'), '{SC}': os.path.join(steam.STEAM, 'steamapps', 'common'),
    '{OT}': os.path.join(U, 'MaguFiles', 'Otros'),
    '{IMG}': os.path.join(U, 'Pictures'), '{CJ}': os.path.join(U, 'Pictures', 'Capturas de juegos'),
    '{VC}': os.path.join(U, 'Videos', 'Captures'),
}
CAPTURAS_JUEGOS = TOKENS['{CJ}']
XBOX = r'C:\XboxGames'   # la de siempre; la app de Xbox puede instalar en cualquier disco (ver carpetas_xbox)
OCULTOS = {'desktop.ini', 'thumbs.db'}


# ---------- utilidades ----------
def normalizar(t):
    t = unicodedata.normalize('NFKD', t or '').encode('ascii', 'ignore').decode().lower()
    t = re.sub(r'\b(the|edition|enhanced|remastered|definitive|game of the year|goty|rehydrated)\b', ' ', t)
    return re.sub(r'[^a-z0-9]', '', t)


# las carpetas de usuario de Windows: en Linux, un juego de Windows con Proton las tiene adentro de su prefijo
_DE_WINDOWS = {'{U}': '', '{D}': 'Documents', '{SG}': 'Saved Games', '{R}': os.path.join('AppData', 'Roaming'),
               '{L}': os.path.join('AppData', 'Local'), '{LL}': os.path.join('AppData', 'LocalLow')}


def resolver(ruta, inst=None, appid=None):
    if appid and os.name != 'nt':   # Linux + juego de Steam: primero en su prefijo de Proton, si ahi esta
        base = steam.prefijo_proton(appid)
        k = next((k for k in sorted(_DE_WINDOWS, key=len, reverse=True) if ruta.startswith(k)), None)
        if base and k:
            p = resolver(os.path.join(base, _DE_WINDOWS[k]) + ruta[len(k):].replace('\\', os.sep), inst)
            if p and os.path.exists(p):
                return p
    for k, v in TOKENS.items():
        ruta = ruta.replace(k, v)
    if '{INST}' in ruta:
        if not inst:
            return None
        ruta = ruta.replace('{INST}', inst)
    return os.path.normpath(ruta)


def leer_catalogo():
    if not os.path.isfile(CATALOGO):   # recien instalado: los juegos de las tiendas se detectan solos
        return {'juegos': [], 'ignorar': [], 'sugerenciasDescartadas': [], 'ocultos': []}
    with open(CATALOGO, encoding='utf-8') as f:
        return json.load(f)


_bloqueo_cat = threading.Lock()


def guardar_catalogo(cat):
    with _bloqueo_cat:
        tmp = CATALOGO + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(cat, f, ensure_ascii=False, indent=2)
        if os.path.exists(CATALOGO):
            os.replace(CATALOGO, CATALOGO + '.anterior')
        os.replace(tmp, CATALOGO)


# ---------- tamanos y fechas (con cache, porque recorrer carpetas grandes tarda) ----------
_cache = {}
_cache_ruta = os.path.join(DATOS, 'cache-tamanos.json')
_cache_lock = threading.Lock()
SUAVE = threading.local()   # en el hilo que mide por detras, SUAVE.si = True: pausas cortas entre carpetas
PAUSA_CADA, PAUSA_SEG = 400, 0.015   # cada 400 archivos, 15 ms quieto: la primera medicion tarda un poco mas y calienta menos


def _cargar_cache():
    global _cache
    try:
        with open(_cache_ruta, encoding='utf-8') as f:
            _cache = json.load(f)
    except (OSError, ValueError):
        _cache = {}


def _guardar_cache():
    os.makedirs(DATOS, exist_ok=True)
    with _cache_lock:
        datos = dict(_cache)
    with open(_cache_ruta, 'w', encoding='utf-8') as f:
        json.dump(datos, f)


def medir(ruta, limite=None):
    """(bytes, ultima_modificacion) recorriendo la carpeta."""
    total, ultima, n = 0, 0, 0
    if os.path.isfile(ruta):
        st = os.stat(ruta)
        return st.st_size, int(st.st_mtime)
    pila = [ruta]
    suave, proxima_pausa = getattr(SUAVE, 'si', False), PAUSA_CADA
    while pila:
        d = pila.pop()
        try:
            with os.scandir(d) as it:
                for e in it:
                    try:
                        if e.is_dir(follow_symlinks=False):
                            pila.append(e.path)
                        else:
                            st = e.stat(follow_symlinks=False)
                            total += st.st_size
                            if e.name.lower() not in OCULTOS and st.st_mtime > ultima:
                                ultima = st.st_mtime
                            n += 1
                    except OSError:
                        pass
        except OSError:
            pass
        if limite and n > limite:
            break
        if suave and n >= proxima_pausa:
            time.sleep(PAUSA_SEG)
            proxima_pausa = n + PAUSA_CADA
    return total, int(ultima)


def medida_cacheada(ruta, max_edad=6 * 3600):
    """Devuelve la medida guardada si es reciente; si no, None (se calcula en segundo plano)."""
    c = _cache.get(ruta)
    if c and time.time() - c['t'] < max_edad:
        return c['b'], c['m']
    return None


def medir_y_guardar(ruta):
    b, m = medir(ruta)
    with _cache_lock:
        _cache[ruta] = {'b': b, 'm': m, 't': time.time()}
    return b, m


_cargar_cache()


# ---------- tiendas ----------
_aumids = None


def aumids_xbox():
    """{nombre visible: AUMID} de las apps del menu Inicio (para abrir juegos de Xbox)."""
    global _aumids
    if _aumids is None:
        _aumids = {}
        try:
            out = plataforma.powershell('-Command', 'Get-StartApps | ConvertTo-Json -Compress', timeout=20)
            for a in json.loads(out.stdout.decode('utf-8', 'replace') or '[]'):
                _aumids[a['Name']] = a['AppID']
        except Exception:
            pass
    return _aumids


def carpetas_xbox():
    """Las carpetas donde la app de Xbox instala juegos, en todos los discos. Cada disco que tiene una anota su
    nombre en X:\\.GamingRoot ("RGBX", 4 bytes de version y las rutas en UTF-16, relativas a la raiz)."""
    res = []
    for raiz in plataforma.unidades_locales():
        try:
            with open(os.path.join(raiz, '.GamingRoot'), 'rb') as f:
                data = f.read(4096)
        except OSError:
            continue
        if data[:4] != b'RGBX':
            continue
        for r in data[8:].decode('utf-16-le', 'ignore').split('\x00'):
            p = os.path.join(raiz, r.strip('\\/'))
            if r and os.path.isdir(p) and os.path.normcase(p) not in map(os.path.normcase, res):
                res.append(p)
    if os.path.isdir(XBOX) and os.path.normcase(XBOX) not in map(os.path.normcase, res):
        res.append(XBOX)
    return res


def detectar_xbox():
    res = []
    for base in carpetas_xbox():
        res += _detectar_xbox_en(base)
    return res


def _detectar_xbox_en(base):
    res = []
    for e in os.scandir(base):
        if e.is_dir() and os.path.isdir(os.path.join(e.path, 'Content')):
            aumid = None
            for n, a in aumids_xbox().items():
                if normalizar(n) == normalizar(e.name):
                    aumid = a
            # el paquete (lo que va antes del ! en el AUMID) abre su pagina en la Store; el StoreId de MicrosoftGame.config
            # sirve para bajar sus imagenes del catalogo de la Store (arte.py), aunque todavia no este en tu historial de Xbox
            res.append({'nombre': e.name, 'carpeta': e.path, 'tienda': 'xbox', 'xbox': aumid,
                        'pfn': aumid.split('!')[0] if aumid and '!' in aumid else None,
                        'store_id': _store_id(os.path.join(e.path, 'Content', 'MicrosoftGame.config'))})
    return res


def _store_id(config):
    try:
        with open(config, encoding='utf-8', errors='replace') as f:
            m = re.search(r'<StoreId>\s*([0-9A-Za-z]{12})\s*</StoreId>', f.read(200000))
        return m.group(1).upper() if m else None
    except OSError:
        return None


def detectar_gog():
    res = []
    if not plataforma.ES_WINDOWS:   # GOG Galaxy es solo de Windows
        return res
    try:
        import winreg
        clave = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r'SOFTWARE\WOW6432Node\GOG.com\Games')
    except OSError:
        return res
    i = 0
    while True:
        try:
            sub = winreg.EnumKey(clave, i)
        except OSError:
            break
        i += 1
        try:
            k = winreg.OpenKey(clave, sub)
            val = lambda n: winreg.QueryValueEx(k, n)[0]
            ruta, exe = val('path'), val('exe')
            if os.path.isfile(exe):
                res.append({'nombre': val('gameName'), 'carpeta': ruta, 'tienda': 'gog', 'exe': exe, 'gog': sub})
        except OSError:
            pass
    return res


def detectar_epic():
    res = []
    for item in glob.glob(r'C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests\*.item'):
        try:
            with open(item, encoding='utf-8') as f:
                d = json.load(f)
            if os.path.isdir(d.get('InstallLocation', '')):
                res.append({'nombre': d.get('DisplayName'), 'carpeta': d['InstallLocation'], 'tienda': 'epic',
                            'epic': d.get('AppName'), 'bytes': d.get('InstallSize', 0)})
        except (OSError, ValueError):
            pass
    return res


# ---------- donde irian los mods de un juego que no esta en el catalogo ----------
def mods_por_motor(inst):
    if not inst or not os.path.isdir(inst):
        return []
    try:
        nombres = os.listdir(inst)
    except OSError:
        return []
    paks = glob.glob(os.path.join(inst, '*', 'Content', 'Paks')) + glob.glob(os.path.join(inst, '*', '*', 'Content', 'Paks'))
    paks = [p for p in paks if not os.path.normcase(p).startswith(os.path.normcase(os.path.join(inst, 'Engine')))]
    des = os.path.join(inst, '_mods_desactivados')
    bajo = {n.lower(): n for n in nombres}
    # Bethesda (Skyrim, Fallout, Oblivion, Starfield): carpeta Data con .esm
    data = os.path.join(inst, bajo.get('data', 'Data'))
    if os.path.isdir(data) and glob.glob(os.path.join(data, '*.esm')):
        base = {n for n in os.listdir(data) if (n.lower().endswith('.esm') and (n.lower().startswith(('cc', 'dlc')) or n.lower() in BETHESDA_BASE))
                or (n.lower().endswith('.esl') and n.lower().startswith(('cc', '_resourcepack')))}   # el contenido de Creation Club y el de la Anniversary son del juego
        res = [{'nombre': 'Plugins (.esp, .esm, .esl)', 'ruta': data, 'desactivados': des, 'filtro': ['.esp', '.esm', '.esl'],
                'protegidos': sorted(base), 'motor': 'Bethesda',
                'nota': 'Detectado: juego de Bethesda. Los plugins van en Data; los del juego y sus DLC quedan protegidos. '
                        'Si usás Mod Organizer o Vortex, manejalos desde ahí para no desordenar la lista de carga.'}]
        if any(n.startswith(('skse', 'f4se', 'obse', 'nvse', 'sfse')) for n in bajo):
            res[0]['nota'] += ' Tenés el Script Extender instalado: Jugar abre el juego con su lanzador (*_loader.exe).'
        return res + _gestor_mods()
    if paks:
        return [{'nombre': 'Mods (.pak)', 'ruta': os.path.join(paks[0], '~mods'), 'desactivados': os.path.join(inst, '_mods_desactivados'),
                 'nota': 'Detectado: juego en Unreal Engine. Los mods suelen ser archivos .pak (con .ucas y .utoc) que van acá adentro.',
                 'motor': 'Unreal Engine'}]
    if 'UnityPlayer.dll' in nombres or any(n.endswith('_Data') for n in nombres):
        return [{'nombre': 'Plugins (BepInEx)', 'ruta': os.path.join(inst, 'BepInEx', 'plugins'), 'desactivados': os.path.join(inst, '_mods_desactivados'),
                 'nota': 'Detectado: juego en Unity. La forma más común de modearlo es instalar BepInEx y poner los mods (.dll) acá.',
                 'motor': 'Unity'}]
    # Source (Valve): una subcarpeta con gameinfo.txt; los mods van en custom
    for n in nombres:
        if os.path.isfile(os.path.join(inst, n, 'gameinfo.txt')):
            return [{'nombre': 'Custom (Source)', 'ruta': os.path.join(inst, n, 'custom'), 'desactivados': des, 'motor': 'Source',
                     'nota': 'Detectado: juego en Source. Cada mod es una carpeta o un .vpk dentro de custom.'}]
    # Paradox: launcher-settings.json dice donde estan los documentos del juego
    ls = os.path.join(inst, 'launcher', 'launcher-settings.json')
    if not os.path.isfile(ls):
        ls = os.path.join(inst, 'launcher-settings.json')
    if os.path.isfile(ls):
        try:
            with open(ls, encoding='utf-8-sig') as f:
                dp = json.load(f).get('gameDataPath', '')
            docs = dp.replace('%USER_DOCUMENTS%', TOKENS['{D}']).replace('/', os.sep)
            if docs:
                return [{'nombre': 'Mods (Paradox)', 'ruta': os.path.join(docs, 'mod'), 'desactivados': os.path.join(docs, 'mod_desactivados'),
                         'motor': 'Paradox', 'nota': 'Detectado: juego de Paradox. Cada mod es un archivo .mod con su carpeta; se eligen en el lanzador del juego.'}]
        except (OSError, ValueError):
            pass
    # RPG Maker MV/MZ: plugins de JavaScript
    for pl in (os.path.join(inst, 'www', 'js', 'plugins'), os.path.join(inst, 'js', 'plugins')):
        if os.path.isdir(pl):
            return [{'nombre': 'Plugins (RPG Maker)', 'ruta': pl, 'soloVer': True, 'motor': 'RPG Maker',
                     'nota': 'Detectado: RPG Maker MV/MZ. Los plugins son .js y se prenden en js/plugins.js: tocarlos a mano puede romper el juego, por eso acá solo se ven.'}]
    # Godot: un .pck junto al ejecutable; los mods suelen ir en una carpeta mods
    if any(n.endswith('.pck') for n in bajo):
        return [{'nombre': 'Mods (Godot)', 'ruta': os.path.join(inst, 'mods'), 'desactivados': des, 'motor': 'Godot',
                 'nota': 'Detectado: juego en Godot. No hay una forma única: si el juego acepta mods, casi siempre van en una carpeta mods (.zip o .pck).'}]
    # GameMaker: data.win; los mods reemplazan archivos, solo se avisa
    if 'data.win' in bajo:
        return [{'nombre': 'Archivos del juego (GameMaker)', 'ruta': inst, 'soloVer': True, 'motor': 'GameMaker',
                 'nota': 'Detectado: juego en GameMaker. Los mods suelen reemplazar data.win: hacé "Respaldar esta carpeta" antes de parchearlo a mano.'}]
    return []


BETHESDA_BASE = {'skyrim.esm', 'update.esm', 'dawnguard.esm', 'hearthfires.esm', 'dragonborn.esm', 'fallout4.esm',
                 'oblivion.esm', 'fallout3.esm', 'falloutnv.esm', 'starfield.esm', 'blueprintships-starfield.esm',
                 'constellation.esm', 'oldmars.esm', 'sfbgs003.esm', 'sfbgs004.esm', 'sfbgs006.esm', 'sfbgs007.esm', 'sfbgs008.esm'}


def _gestor_mods():
    """Si estan Vortex o Mod Organizer 2, una nota (solo ver) con su carpeta."""
    for nombre, p in (('Vortex', os.path.join(TOKENS['{R}'], 'Vortex')), ('Mod Organizer 2', os.path.join(TOKENS['{L}'], 'ModOrganizer'))):
        if os.path.isdir(p):
            return [{'nombre': nombre, 'ruta': p, 'soloVer': True, 'motor': nombre,
                     'nota': f'Tenés {nombre} instalado. Si un mod lo instalaste con él, desactivalo desde {nombre}.'}]
    return []


# ---------- deteccion principal ----------
def _ultima_partida(rutas):
    ultima = 0
    for r in rutas:
        c = medida_cacheada(r, max_edad=1800)
        m = c[1] if c else medir_y_guardar(r)[1]
        ultima = max(ultima, m)
    return ultima


def _ultima_minecraft():
    try:
        with open(os.path.join(TOKENS['{R}'], '.minecraft', 'launcher_profiles.json'), encoding='utf-8') as f:
            perfiles = json.load(f).get('profiles', {})
        fechas = [p.get('lastUsed', '') for p in perfiles.values()]
        f = max(x for x in fechas if x)
        return int(time.mktime(time.strptime(f[:19], '%Y-%m-%dT%H:%M:%S')) - time.timezone)
    except Exception:
        return 0


CUENTA = {'id': None}   # la cuenta de Steam elegida en la ultima deteccion


def cuenta_steam():
    """ajustes.json "cuentaSteam" (numero de la carpeta de userdata); si es 0 o falta, la que tiene la sesion iniciada."""
    try:
        with open(os.path.join(ADMIN, 'ajustes.json'), encoding='utf-8') as f:
            a = json.load(f).get('cuentaSteam')
    except (OSError, ValueError, AttributeError):
        a = None
    return steam.cuenta_principal(a if isinstance(a, int) and a > 0 else None)


NO_SON_JUEGOS = {'480'}   # Spacewar: la app de prueba de Steam que usan algunos juegos piratas o de red local


def detectar(medir_ahora=False):
    cat = leer_catalogo()
    ignorar = {normalizar(n) for n in cat.get('ignorar', [])}
    CUENTA['id'] = cuenta_steam()
    hist = steam.historial(CUENTA['id'])   # solo tu cuenta: en la familia de Steam hay datos de otros en la misma PC
    juegos = {}

    def clave(nombre):
        return normalizar(nombre)

    # 1) instalados segun las tiendas
    instalados = []
    de_steam = steam.instalados()
    tipos = steam.appinfo({s['appid'] for s in de_steam if s['appid']})
    for s in de_steam:
        # Steam tambien instala bandas sonoras, herramientas y videos: no son juegos
        if tipos.get(s['appid'], {}).get('tipo') in ('music', 'tool', 'dlc', 'video', 'config'):
            continue
        instalados.append({'nombre': s['nombre'], 'carpeta': s['carpeta'], 'tienda': 'steam', 'steam': s['appid'],
                           'bytes': s['bytes'], 'ultima_vez': s['ultima_vez'], 'workshop': s['workshop'], 'estado_steam': s.get('estado', 0)})
    instalados += detectar_xbox() + detectar_gog() + detectar_epic()

    por_steam = {str(j.get('steam')): j for j in cat['juegos'] if j.get('steam')}
    por_nombre = {clave(j['nombre']): j for j in cat['juegos']}
    usados = set()

    def entrada_catalogo(inst):
        if inst.get('steam') and str(inst['steam']) in por_steam:
            return por_steam[str(inst['steam'])]
        k = clave(inst['nombre'])
        if k in por_nombre:
            return por_nombre[k]
        for j in cat['juegos']:
            for r in j.get('instalacion', []):
                if os.path.normcase(resolver(r) or '') == os.path.normcase(inst['carpeta']):
                    return j
            if j.get('xbox') and j['xbox'] == inst.get('xbox'):
                return j
        return None

    for inst in instalados:
        if clave(inst['nombre']) in ignorar:
            continue
        c = entrada_catalogo(inst) or {}
        if c:
            usados.add(id(c))
        nombre = c.get('nombre') or inst['nombre']
        j = _armar(nombre, c, inst, hist)
        juegos[clave(nombre)] = j

    # 2) del catalogo, los que no estan instalados pero dejaron rastros (partidas, respaldos)
    for c in cat['juegos']:
        if id(c) in usados or clave(c['nombre']) in juegos:
            continue
        inst_cat = next((resolver(r) for r in c.get('instalacion', []) if os.path.isdir(resolver(r))), None)
        # Si es de Steam y Steam no lo tiene instalado, lo que queda en la carpeta son restos.
        exe_ok = inst_cat and not c.get('steam') and (not c.get('exe') or os.path.isfile(os.path.join(inst_cat, c['exe'])))
        if inst_cat and exe_ok:   # instalado fuera de una tienda conocida
            j = _armar(c['nombre'], c, {'nombre': c['nombre'], 'carpeta': inst_cat, 'tienda': c.get('tienda', 'otra')}, hist)
        else:
            j = _armar(c['nombre'], c, None, hist)
            if inst_cat:
                j['restos'] = inst_cat
            if not j['partidas'] and not j['respaldo'] and not j['capturas'] and not inst_cat:
                continue
        juegos[clave(c['nombre'])] = j

    # 3) los que jugaste en Steam y no dejaron nada en esta PC: Steam los recuerda en localconfig.vdf
    #    (horas y ultima vez) y el nombre sale de appinfo.vdf. Solo se cuentan los de tipo "game".
    ya_steam = {j['steam'] for j in juegos.values() if j.get('steam')}
    candidatos = {a for a, v in hist.items() if (v['minutos'] or v['ultima_vez']) and a not in ya_steam and a not in NO_SON_JUEGOS}
    info = steam.appinfo(candidatos) if candidatos else {}
    for appid in candidatos:
        d = info.get(appid) or {}
        nombre = ' '.join((d.get('nombre') or '').replace('�', ' ').split())   # Steam guarda algunos con un simbolo roto
        k = clave(nombre)
        if not k or d.get('tipo') != 'game' or k in juegos or k in ignorar:
            continue
        j = _armar(nombre, por_steam.get(appid) or {'steam': appid}, None, hist)
        j.update(solo_steam=True, solo_biblioteca='steam', en_catalogo=False)
        juegos[k] = j

    # 4) la biblioteca de Epic (launcher nuevo): los juegos de tu cuenta, jugados o no, con sus horas (20/12).
    #    Si ya esta (instalado o en el catalogo), solo se le suman las horas y la fecha de Epic.
    # El mismo juego puede llamarse distinto en cada tienda ("Skyrim" y "The Elder Scrolls V: Skyrim Special Edition"):
    # se une por "alias" en el catalogo (lista de otros nombres) o, en la Store, por el mismo paquete (pfn). 22/12
    alias = {clave(a): clave(c['nombre']) for c in cat['juegos'] for a in c.get('alias', []) if clave(a)}

    def ya_esta(nombre, pfn=None):
        k = clave(nombre)
        j = juegos.get(k) or juegos.get(alias.get(k))
        if not j and pfn:
            j = next((x for x in juegos.values() if (x.get('pfn') or '').lower() == pfn.lower()), None)
        return j

    def del_catalogo(nombre):
        k = clave(nombre)
        return por_nombre.get(k) or por_nombre.get(alias.get(k)) or {}

    for e in epic.biblioteca():
        k = clave(e['nombre'])
        if not k or k in ignorar:
            continue
        j = ya_esta(e['nombre'])
        if not j:
            c = del_catalogo(e['nombre'])
            j = _armar(c.get('nombre') or e['nombre'], {**c, 'tienda': 'epic'}, None, hist)
            j.update(solo_biblioteca='epic', en_catalogo=bool(c), epic=e['appname'])
            juegos[clave(j['nombre'])] = j
        if j['tienda'] == 'otra':   # anotado sin tienda: es de Epic
            j['tienda'] = 'epic'
        j['epic'] = j.get('epic') or e['appname']
        if e['minutos'] > (j['minutos'] or 0):
            j['minutos'], j['origen_horas'] = e['minutos'], 'epic'
        if e['ultima_vez'] > (j['ultima_vez'] or 0):
            j['ultima_vez'], j['origen_fecha'] = e['ultima_vez'], 'epic'
        j['arte_epic'] = {p: u for p, u in e['arte'].items() if u}   # arte.py las baja si faltan

    # 4b) tu historial de Xbox (OpenXBL, 20/12): lo que jugaste en la app de Xbox / Microsoft Store, instalado o no.
    #     Trae la ultima vez, si es de Game Pass, la imagen y los minutos que anota Xbox (22/12).
    import xboxlive   # aca adentro: xboxlive usa DATOS de este modulo
    for x in xboxlive.leer():
        k = clave(x['nombre'])
        if not k or k in ignorar:
            continue
        j = ya_esta(x['nombre'], x['pfn'])
        if not j:
            c = del_catalogo(x['nombre'])
            j = _armar(c.get('nombre') or x['nombre'], {**c, 'tienda': 'xbox'}, None, hist)
            j.update(solo_biblioteca='xbox', en_catalogo=bool(c))
            juegos[clave(j['nombre'])] = j
        if j['tienda'] == 'otra':   # anotado sin tienda: es de la Store
            j['tienda'] = 'xbox'
        j['game_pass'] = x['game_pass']
        j['pfn'] = j.get('pfn') or x['pfn'] or None   # Instalar abre su pagina en la Store
        if x['ultima_vez'] > (j['ultima_vez'] or 0):
            j['ultima_vez'], j['origen_fecha'] = x['ultima_vez'], 'xbox'
        if (x.get('minutos') or 0) > (j['minutos'] or 0):
            j['minutos'], j['origen_horas'] = x['minutos'], 'xbox'
        if x['imagen'] and not j.get('arte_epic'):
            j['arte_epic'] = {'portada': x['imagen'] + '?w=600&h=900'}   # arte.py la baja si falta (mismo camino que Epic)

    # juegos que solo se juegan en linea: sin internet quedan en gris
    sin_marca = {j['steam'] for j in juegos.values() if j['solo_en_linea'] is None and j.get('steam')}
    if sin_marca:
        cats = steam.appinfo(sin_marca)
        for j in juegos.values():
            if j['solo_en_linea'] is None and j.get('steam'):
                j['solo_en_linea'] = bool(steam.solo_en_linea(cats.get(str(j['steam']), {}).get('cat')))
    for j in juegos.values():
        j['solo_en_linea'] = bool(j['solo_en_linea'])

    ocultos = set(cat.get('ocultos', []))   # los que ocultaste desde la ficha: siguen detectados, la pagina no los muestra
    for j in juegos.values():
        j['oculto'] = j['id'] in ocultos

    lista = sorted(juegos.values(), key=lambda j: (-(j['ultima_vez'] or 0), j['nombre'].lower()))
    if medir_ahora:
        for j in lista:
            completar_tamanos(j, forzar=True)
        _guardar_cache()
    return lista


# ---------- horas segun las partidas (para juegos sin horas de Steam, como Skyrim de Microsoft Store) ----------
_RE_TIEMPO = re.compile(r'^(\d{1,4})\.(\d{2})\.(\d{2})$')
_RE_OBLIVION = re.compile(r'Playing Time (\d+)\.(\d{2})\.(\d{2})', re.I)
_cache_horas = {}


def _leer_partida(ruta):
    """(personaje, minutos) de una partida de Bethesda, o None.
    Skyrim (TESV_SAVEGAME) y Fallout 4 (FO4_SAVEGAME) anotan en el encabezado el tiempo jugado como "HHH.MM.SS";
    Oblivion lo pone en el nombre del archivo ("Playing Time 100.08.33")."""
    m = _RE_OBLIVION.search(os.path.basename(ruta))
    try:
        with open(ruta, 'rb') as f:
            d = f.read(1024)
    except OSError:
        return None
    if d[:5] == b'BLOCK' and os.path.basename(ruta).lower().startswith('gtasasf'):
        # GTA San Andreas: el reloj interno del juego (milisegundos jugados, sin contar pausas ni menus),
        # en el bloque de variables simples. Un solo protagonista: se queda con la partida mas avanzada.
        try:
            ms, = struct.unpack_from('<I', d, 5 + 0x80)
        except struct.error:
            return None
        return ('CJ', ms // 60000) if ms else None
    if m:
        h, mi, _ = map(int, m.groups())
        partes = os.path.basename(ruta).split(' - ')
        return (partes[1] if len(partes) > 2 else '?'), h * 60 + mi
    for magia in (b'TESV_SAVEGAME', b'FO4_SAVEGAME'):
        if d.startswith(magia):
            try:
                p = len(magia) + 4 + 8          # tamaño del encabezado, version y numero de partida
                textos = []
                for i in range(4):               # nombre, (nivel), lugar, tiempo jugado
                    n, = struct.unpack_from('<H', d, p)
                    textos.append(d[p + 2:p + 2 + n].decode('utf-8', 'replace'))
                    p += 2 + n
                    if i == 0:
                        p += 4                   # el nivel va entre el nombre y el lugar
                    if len(textos) == 3:
                        break
                t = _RE_TIEMPO.match(textos[2].strip())
                if t:
                    h, mi, _ = map(int, t.groups())
                    return textos[0], h * 60 + mi
            except (struct.error, IndexError):
                return None
    return None


def minutos_minecraft():
    """Suma la duracion de cada sesion segun los logs del juego (.minecraft\\logs: un archivo por vez que lo abriste,
    de la primera a la ultima linea). Minecraft borra los logs viejos: lo ya contado queda anotado en horas-extra.json."""
    import gzip
    base = os.path.join(TOKENS['{R}'], '.minecraft', 'logs')
    archivo = os.path.join(ADMIN, 'horas-extra.json')
    try:
        with open(archivo, encoding='utf-8') as f:
            guardado = json.load(f)
    except (OSError, ValueError):
        guardado = {}
    mc = guardado.setdefault('minecraft', {})
    cambio = False
    try:
        nombres = [n for n in os.listdir(base) if n.endswith('.log.gz') and n not in mc]
    except OSError:
        nombres = []
    for n in nombres:
        try:
            with gzip.open(os.path.join(base, n), 'rt', encoding='utf-8', errors='replace') as f:
                horas = [m.group(1) for m in (re.match(r'\[(\d\d:\d\d:\d\d)\]', l) for l in f) if m]
        except (OSError, EOFError):
            continue
        if len(horas) < 2:
            mc[n] = 0; cambio = True; continue
        seg = lambda h: int(h[:2]) * 3600 + int(h[3:5]) * 60 + int(h[6:8])
        d = seg(horas[-1]) - seg(horas[0])
        if d < 0:
            d += 86400   # paso la medianoche
        mc[n] = round(d / 60); cambio = True
    if cambio:
        try:
            with open(archivo, 'w', encoding='utf-8') as f:
                json.dump(guardado, f, indent=1)
        except OSError:
            pass
    return sum(mc.values())


def minutos_gog():
    """GOG Galaxy guarda los minutos de cada juego en su base local: {titulo normalizado: minutos}."""
    import sqlite3
    db = r'C:\ProgramData\GOG.com\Galaxy\storage\galaxy-2.0.db'
    if not os.path.isfile(db):
        return {}
    try:
        con = sqlite3.connect(f'file:{db}?mode=ro', uri=True)
        filas = con.execute("SELECT g.minutesInGame, p.value FROM GameTimes g JOIN GamePieces p ON p.releaseKey = g.releaseKey "
                            "JOIN GamePieceTypes t ON t.id = p.gamePieceTypeId WHERE t.type = 'title'").fetchall()
        con.close()
    except Exception:
        return {}
    res = {}
    for m, v in filas:
        try:
            t = json.loads(v).get('title')
        except ValueError:
            continue
        if t and m:
            res[normalizar(t)] = max(res.get(normalizar(t), 0), int(m))
    return res


def minutos_partidas(rutas):
    """Suma, por personaje, el tiempo de su partida mas avanzada. Si el mismo personaje esta en varias
    carpetas (por ejemplo copiado de Microsoft Store a Steam), cuenta una sola vez.
    Solo lee el principio de cada archivo y lo recuerda mientras la carpeta no cambie."""
    todos = {}
    for base in rutas:
        try:
            firma = os.path.getmtime(base)
            carpetas = [base] + [e.path for e in os.scandir(base) if e.is_dir() and e.name.lower() in ('saves', 'save')]
            firma = (firma,) + tuple(os.path.getmtime(c) for c in carpetas)
        except OSError:
            continue
        guardado = _cache_horas.get(base)
        if guardado and guardado[0] == firma:
            por_personaje = guardado[1]
        else:
            por_personaje = {}
            for c in carpetas:
                try:
                    archivos = [e.path for e in os.scandir(c) if e.is_file() and (e.name.lower().endswith(('.ess', '.fos')) or (e.name.lower().startswith('gtasasf') and e.name.lower().endswith('.b')))]
                except OSError:
                    continue
                for a in archivos:
                    r = _leer_partida(a)
                    if r:
                        por_personaje[r[0]] = max(por_personaje.get(r[0], 0), r[1])
            _cache_horas[base] = (firma, por_personaje)
        for k, v in por_personaje.items():
            todos[k] = max(todos.get(k, 0), v)
    return sum(todos.values())


def _firma(ruta):
    try:
        return format(zlib.crc32(f'{ruta}|{os.path.getmtime(ruta)}'.encode('utf-8')), 'x')
    except OSError:
        return '0'


def _estado_actualizacion(f):
    if f & 512:
        return 'pausada'
    if f & (256 | 1024):
        return 'bajando'
    if f & 2:
        return 'pendiente'
    return None


def _armar(nombre, c, inst, hist):
    carpeta = inst['carpeta'] if inst else None
    appid = str((inst or {}).get('steam') or c.get('steam') or '') or None
    tienda = (inst or {}).get('tienda') or c.get('tienda') or ('steam' if appid else 'otra')
    partidas = [p for p in (resolver(r, carpeta, appid) for r in c.get('partidas', [])) if p and os.path.exists(p)]
    respaldo = [p for p in (resolver(r, carpeta, appid) for r in c.get('respaldo', [])) if p and os.path.exists(p)]
    capturas = []
    for r in c.get('capturas', []):   # admite * para los archivos sueltos de Xbox Game Bar
        p = resolver(r, carpeta)
        if p:
            capturas += sorted(glob.glob(p)) if any(ch in p for ch in '*?') else ([p] if os.path.exists(p) else [])
    nv_capturas = nvidia.carpeta_capturas([nombre, (nvidia.buscar(nombre, carpeta, normalizar) or {}).get('nombre')], normalizar)
    if nv_capturas:   # capturas y videos de la app de NVIDIA (Alt+F1 / Alt+F9): Videos\NVIDIA\<juego>
        capturas.append(nv_capturas)
    if appid:   # capturas de Steam (F12): una carpeta por numero de juego, en cada cuenta
        capturas += glob.glob(os.path.join(steam.STEAM, 'userdata', CUENTA['id'] or '*', '760', 'remote', appid, 'screenshots'))

    mods = []
    if inst:
        definidos = c.get('mods') or mods_por_motor(carpeta)
        for m in definidos:
            ruta = resolver(m['ruta'], carpeta)
            if not ruta:
                continue
            des = resolver(m['desactivados'], carpeta) if m.get('desactivados') else None
            mods.append({**m, 'ruta': ruta, 'desactivados': des, 'existe': os.path.isdir(ruta),
                         'id': normalizar(m['nombre'])})
        if inst.get('workshop') and os.path.isdir(inst['workshop']):
            mods.append({'nombre': 'Workshop de Steam', 'ruta': inst['workshop'], 'soloVer': True, 'existe': True, 'id': 'workshop',
                         'nota': 'Lo que te suscribiste en el Workshop. Lo maneja Steam: para quitar algo, desuscribite desde Steam.'})

    ultima = 0
    origen_fecha = None
    if appid and appid in hist:
        ultima, origen_fecha = hist[appid]['ultima_vez'], 'steam'
    if inst and inst.get('ultima_vez'):
        ultima, origen_fecha = max(ultima, inst['ultima_vez']), 'steam'
    if not ultima and normalizar(nombre) == 'minecraft':
        ultima, origen_fecha = _ultima_minecraft(), 'launcher'
    if not ultima and partidas:
        ultima, origen_fecha = _ultima_partida(partidas), 'partidas'
    # la app de NVIDIA anota cuando abriste cada juego que reconoce, tambien fuera de Steam
    nv = nvidia.buscar(nombre, carpeta, normalizar)
    if nv and nv['ultima'] > ultima:
        ultima, origen_fecha = nv['ultima'], 'nvidia'
    # las sesiones que anoto Save Room mirando los programas abiertos
    ses = sesiones.totales().get(normalizar(nombre) or re.sub(r'\W', '', nombre))
    if ses and ses['ultima'] > ultima:
        ultima, origen_fecha = ses['ultima'], 'sesiones'

    minutos = hist.get(appid, {}).get('minutos', 0) if appid else 0
    origen_horas = 'steam' if minutos else None
    if normalizar(nombre) == 'minecraft':
        m = minutos_minecraft()
        if m > minutos:
            minutos, origen_horas = m, 'logs'
    elif tienda == 'gog' or not minutos:
        m = minutos_gog().get(normalizar(nombre), 0)
        if m > minutos:
            minutos, origen_horas = m, 'gog'
    if ses and ses['minutos'] > minutos:   # juegos de Xbox, Epic, GOG o sueltos: las horas que conto Save Room
        minutos, origen_horas = ses['minutos'], 'sesiones'
    if partidas:   # si las partidas dicen mas que Steam (por ejemplo, porque lo abris sin Steam), valen esas
        segun_partidas = minutos_partidas(partidas)
        if segun_partidas > minutos:
            minutos, origen_horas = segun_partidas, 'partidas'

    arte = rutas_arte(appid, c.get('arte'), normalizar(nombre), capturas)
    for parte in ('fondo', 'portada'):   # elegidos en Configuracion (una captura, por ejemplo)
        elegido = resolver(c[parte]) if c.get(parte) else None
        if elegido and os.path.isfile(elegido):
            arte[parte] = elegido
    # el nombre de paquete de Microsoft Store, si sus partidas estan en Packages: sirve para abrir su pagina en la Store
    pfn = next((m.group(1) for p in c.get('partidas', []) for m in [re.search(r'Packages[\\/]([^\\/]+_[a-z0-9]{13})', p)] if m), None) \
        or (inst or {}).get('pfn') or (c['xbox'].split('!')[0] if '!' in (c.get('xbox') or '') else None)
    return {
        'id': normalizar(nombre) or re.sub(r'\W', '', nombre),
        'nombre': nombre,
        'instalado': bool(inst),
        'tienda': tienda,
        'steam': appid,
        'xbox': (inst or {}).get('xbox') or c.get('xbox'),
        'gog': (inst or {}).get('gog'),
        'epic': (inst or {}).get('epic'),
        'exe': (inst or {}).get('exe'),
        # abrirDirecto: el .exe que se abre sin pasar por Steam (juegos con mods que una actualizacion romperia)
        'abrir_directo': resolver(c['abrirDirecto'], carpeta) if c.get('abrirDirecto') and carpeta else None,
        'instalacion': carpeta,
        'bytes': (inst or {}).get('bytes') or 0,
        'ultima_vez': ultima,
        'origen_fecha': origen_fecha,
        'minutos': minutos,
        'origen_horas': origen_horas,
        'partidas': partidas,
        'respaldo': respaldo,
        'capturas': capturas,
        'mods': mods,
        'arte': {k: _firma(v) for k, v in arte.items()},   # cambia si cambia la imagen: la pagina la pide de nuevo
        '_arte': arte,
        'en_catalogo': bool(c),
        'arte_id': str(c.get('arte') or appid or '') or None,   # numero de Steam para instalar o ver en la tienda
        'pfn': pfn,
        'store_id': (inst or {}).get('store_id'),
        'nexus': c.get('nexus'),   # su juego en Nexus Mods, si el nombre no alcanza para encontrarlo (nexus.py)   # Microsoft Store: para bajar su portada (arte.py)
        # Steam: falta actualizar (pendiente), se esta bajando (bajando) o quedo a medias (pausada)
        'actualizar': _estado_actualizacion((inst or {}).get('estado_steam', 0)),
        # soloEnLinea en el catalogo manda; si no esta, detectar() lo deduce de las categorias de Steam
        'solo_en_linea': c.get('soloEnLinea') if isinstance(c.get('soloEnLinea'), bool) else None,
        'ajustes': {k: c[k] for k in ('tienda', 'abrirDirecto', 'fondo', 'portada') if c.get(k)},
        'partidas_catalogo': [resolver(p, carpeta, appid) for p in c.get('partidas', []) if resolver(p, carpeta, appid)],
        'peso_extra': [p for p in (resolver(r, carpeta) for r in c.get('pesoExtra', [])) if p and os.path.exists(p)] if inst else [],
        'restos': None,
    }


IMAGENES = ('.png', '.jpg', '.jpeg', '.webp')


def rutas_arte(appid, arte_id, jid, capturas):
    """Portada, fondo y logo: primero el cache de Steam; si falta algo, datos/arte/<numero o id del juego>;
    y si sigue sin fondo, la ultima captura que sacaste de ese juego."""
    res = steam.portadas(appid) if appid else {}
    for clave in (arte_id, appid, jid):
        if clave:
            for k, v in steam.portadas(None, os.path.join(DATOS, 'arte', str(clave))).items():
                res.setdefault(k, v)
    if 'fondo' not in res:
        ultima, fecha = None, 0
        for c in capturas:
            try:
                archivos = [c] if os.path.isfile(c) else [e.path for e in os.scandir(c) if e.is_file()]
            except OSError:
                continue
            for a in archivos:
                if a.lower().endswith(IMAGENES):
                    m = os.path.getmtime(a)
                    if m > fecha:
                        ultima, fecha = a, m
        if ultima:
            res['fondo'] = ultima
    return res


def completar_tamanos(j, forzar=False):
    """Rellena j['bytes'] (si la tienda no lo dio) y el peso de las partidas."""
    if j['instalado'] and not j['bytes'] and j['instalacion']:
        for r in [j['instalacion']] + j.get('peso_extra', []):
            c = None if forzar else medida_cacheada(r, 24 * 3600)
            j['bytes'] += (c or medir_y_guardar(r))[0]
    if j.get('restos'):
        c = None if forzar else medida_cacheada(j['restos'], 24 * 3600)
        j['bytes_restos'] = (c or medir_y_guardar(j['restos']))[0]
    total = 0
    for p in j['partidas']:
        c = None if forzar else medida_cacheada(p)
        total += (c or medir_y_guardar(p))[0]
    j['bytes_partidas'] = total


# ---------- sugerencias: carpetas que parecen partidas de un juego y no estan anotadas ----------
def sugerencias(lista):
    cat = leer_catalogo()
    descartadas = {os.path.normcase(x) for x in cat.get('sugerenciasDescartadas', [])}
    conocidas = set()
    for j in lista:
        for p in j['partidas'] + j['respaldo']:
            conocidas.add(os.path.normcase(p))
    for j in cat['juegos']:
        for r in j.get('partidas', []):
            p = resolver(r)
            if p:
                conocidas.add(os.path.normcase(p))
    candidatas = []
    bases = [TOKENS['{LL}'], TOKENS['{SG}'], os.path.join(TOKENS['{D}'], 'My Games'), TOKENS['{D}'], TOKENS['{L}'], TOKENS['{R}']]
    for b in bases:
        try:
            for e in os.scandir(b):
                if e.is_dir() and not e.name.startswith('.'):
                    candidatas.append(e.path)
                    if b == TOKENS['{LL}']:   # en LocalLow suele ser Empresa\Juego
                        try:
                            candidatas += [s.path for s in os.scandir(e.path) if s.is_dir()]
                        except OSError:
                            pass
        except OSError:
            pass
    res = []
    for j in lista:
        claves = {normalizar(j['nombre'])}
        if j['instalacion']:
            claves.add(normalizar(os.path.basename(j['instalacion'])))
            try:
                for n in os.listdir(j['instalacion']):
                    if n.lower().endswith('.exe'):
                        k = normalizar(os.path.splitext(n)[0])
                        if len(k) >= 5 and not re.match(r'(unitycrash|launcher|setup|unins|start|crash|redist)', k):
                            claves.add(k)
            except OSError:
                pass
        claves = {k for k in claves if len(k) >= 4}
        for cand in candidatas:
            nc = os.path.normcase(cand)
            if nc in conocidas or nc in descartadas:
                continue
            if any(nc.startswith(k + os.sep) or k.startswith(nc + os.sep) for k in conocidas):
                continue
            if normalizar(os.path.basename(cand)) in claves and not solo_orden_de_mods(cand):
                res.append({'juego': j['id'], 'nombre': j['nombre'], 'ruta': cand, 'seguro': parece_partida(cand)})
    return res


# la carpeta de AppData\Local que solo guarda el orden de los plugins (la usan el juego, Vortex y Mod Organizer): no son partidas
ORDEN_MODS = {'plugins.txt', 'loadorder.txt', 'dlclist.txt'}


def solo_orden_de_mods(ruta):
    try:
        nombres = {n.lower() for n in os.listdir(ruta)}
    except OSError:
        return False
    return bool(nombres) and nombres <= ORDEN_MODS


# 23/12: una carpeta "segura" (tiene archivos de partida de verdad y no es enorme) se suma sola; las otras se preguntan
EXT_PARTIDA = {'.sav', '.save', '.ess', '.sl2', '.savx', '.es3', '.savegame', '.lsv', '.dsv', '.fos', '.skse'}
CARPETAS_PARTIDA = {'saves', 'save', 'savegames', 'savedgames', 'savegame', 'savedata'}


def parece_partida(ruta, max_bytes=1024 ** 3):
    vistos, total, hay = 0, 0, False
    for raiz, dirs, archivos in os.walk(ruta):
        if raiz[len(ruta):].count(os.sep) >= 3:
            dirs[:] = []
        if os.path.basename(raiz).lower().replace(' ', '') in CARPETAS_PARTIDA and archivos:
            hay = True
        for a in archivos:
            vistos += 1
            n = a.lower()
            if os.path.splitext(n)[1] in EXT_PARTIDA or (n.startswith('save') and not n.endswith(('.exe', '.dll', '.log'))):
                hay = True
            try:
                total += os.path.getsize(os.path.join(raiz, a))
            except OSError:
                pass
            if total > max_bytes:
                return False
        if vistos > 2000:
            break
    return hay


def abreviar(ruta, inst=None):
    """C:\\Users\\...\\Documents\\X -> {D}/X, para que el catalogo sea legible. Con inst, tambien {INST}."""
    pares = sorted(TOKENS.items(), key=lambda kv: -len(kv[1]))
    if inst:
        pares = [('{INST}', inst)] + pares
    for k, v in pares:
        if os.path.normcase(ruta).startswith(os.path.normcase(v) + os.sep):
            return k + ruta[len(v):].replace('\\', '/')
    return ruta


def entrada_de(cat, j, crear=True):
    """La entrada del catalogo de un juego (por numero de Steam o por nombre). Si no tiene y crear, la agrega."""
    c = None
    if j.get('steam'):
        c = next((x for x in cat['juegos'] if str(x.get('steam') or '') == str(j['steam'])), None)
    c = c or next((x for x in cat['juegos'] if normalizar(x['nombre']) == normalizar(j['nombre'])), None)
    if not c and crear:
        c = {'nombre': j['nombre']}
        if j.get('steam'):
            c['steam'] = str(j['steam'])
        cat['juegos'].append(c)
        cat['juegos'].sort(key=lambda x: x['nombre'].lower())
    return c


TIENDAS = ('steam', 'xbox', 'epic', 'gog', 'otra')


def configurar(j, campo, valor):
    """Cambia un dato del juego en el catalogo, desde la pestaña Configuracion. Solo anota: no mueve ni borra archivos."""
    cat = leer_catalogo()
    c = entrada_de(cat, j)
    inst = j.get('instalacion')
    if campo == 'tienda':
        if valor not in TIENDAS:
            raise ValueError('Esa tienda no la conozco.')
        if j['instalado']:
            raise ValueError('La tienda de un juego instalado se detecta sola.')
        if valor == 'otra':
            c.pop('tienda', None)
        else:
            c['tienda'] = valor
    elif campo == 'abrirDirecto':
        if valor:
            if not valor.lower().endswith(('.exe', '.bat', '.lnk')) or not os.path.isfile(valor):
                raise ValueError('No encuentro ese archivo. Tiene que ser el .exe (o un acceso directo .lnk) que abre el juego.')
            c['abrirDirecto'] = abreviar(os.path.normpath(valor), inst)
        else:
            c.pop('abrirDirecto', None)
    elif campo in ('fondo', 'portada'):
        if valor:
            if not os.path.isfile(valor) or not valor.lower().endswith(IMAGENES):
                raise ValueError('No encuentro esa imagen.')
            c[campo] = abreviar(os.path.normpath(valor))
        else:
            c.pop(campo, None)
    elif campo == 'partidaAgregar':
        ruta = os.path.normpath(valor.strip().strip('"'))
        if not os.path.isdir(ruta):
            raise ValueError('No encuentro esa carpeta. Copiá la ruta desde el Explorador y pegala acá.')
        corta = abreviar(ruta)
        c.setdefault('partidas', [])
        if corta not in c['partidas']:
            c['partidas'].append(corta)
    elif campo == 'partidaQuitar':
        k = os.path.normcase(os.path.normpath(valor))
        antes = len(c.get('partidas', []))
        c['partidas'] = [p for p in c.get('partidas', []) if os.path.normcase(resolver(p, inst) or '') != k]
        if len(c['partidas']) == antes:
            raise ValueError('Esa carpeta no está anotada en el catálogo: la encontró el administrador solo.')
    else:
        raise ValueError('Ese ajuste no existe.')
    guardar_catalogo(cat)


def nombre_sugerido(exe):
    """El nombre que se propone al agregar un juego: el de su carpeta (sin "Win64", "bin" y parecidos), o el del .exe."""
    carpeta = os.path.dirname(os.path.normpath(exe))
    for _ in range(3):
        base = os.path.basename(carpeta)
        if not re.fullmatch(r'(?i)(bin(aries)?|win(64|32|dows)?|x64|x86|game|release|shipping|launcher)', base or ''):
            break
        carpeta = os.path.dirname(carpeta)
    base = os.path.basename(carpeta) or os.path.splitext(os.path.basename(exe))[0]
    return ' '.join(re.sub(r'[_.]+', ' ', base).split())


def agregar_juego(exe, nombre):
    """Agrega un juego que no es de ninguna tienda (un port, un emulador, uno suelto) al catalogo (20/12): su carpeta
    queda como instalacion y Jugar abre ese .exe. Asi se le cuentan las horas y se le pueden poner partidas y portada.
    Solo anota: no mueve ni copia nada."""
    exe, nombre = os.path.normpath(str(exe or '').strip().strip('"')), ' '.join(str(nombre or '').split())
    if not exe.lower().endswith(('.exe', '.lnk', '.bat')) or not os.path.isfile(exe):
        raise ValueError('No encuentro ese archivo. Tiene que ser el .exe (o un acceso directo .lnk) que abre el juego.')
    if not nombre or not normalizar(nombre):
        raise ValueError('Ponele un nombre al juego.')
    cat = leer_catalogo()
    if any(normalizar(c['nombre']) == normalizar(nombre) for c in cat['juegos']):
        raise ValueError(f'Ya hay un juego que se llama "{nombre}". Elegí otro nombre o buscalo en tu biblioteca.')
    carpeta = os.path.dirname(exe)
    cat['juegos'].append({'nombre': nombre, 'tienda': 'otra', 'instalacion': [abreviar(carpeta)],
                          'exe': os.path.basename(exe), 'abrirDirecto': '{INST}/' + os.path.basename(exe), 'agregadoAMano': True})
    cat['juegos'].sort(key=lambda j: j['nombre'].lower())
    cat['ignorar'] = [n for n in cat.get('ignorar', []) if normalizar(n) != normalizar(nombre)]
    guardar_catalogo(cat)
    return normalizar(nombre) or re.sub(r'\W', '', nombre)


def agregar_partida(nombre_juego, ruta):
    """Anota una carpeta de partidas en el catalogo (usa abreviaturas para que sea legible)."""
    cat = leer_catalogo()
    corta = abreviar(ruta)
    c = next((j for j in cat['juegos'] if normalizar(j['nombre']) == normalizar(nombre_juego)), None)
    if not c:
        c = {'nombre': nombre_juego}
        cat['juegos'].append(c)
        cat['juegos'].sort(key=lambda j: j['nombre'].lower())
    c.setdefault('partidas', [])
    if corta not in c['partidas']:
        c['partidas'].append(corta)
    guardar_catalogo(cat)


def descartar_sugerencia(ruta):
    cat = leer_catalogo()
    cat.setdefault('sugerenciasDescartadas', [])
    if ruta not in cat['sugerenciasDescartadas']:
        cat['sugerenciasDescartadas'].append(ruta)
    guardar_catalogo(cat)


def datos_supercarpeta(lista):
    """Lo que necesita armar-juegos.ps1 de cada juego: las carpetas a las que se les hace un acceso directo."""
    datos = []
    for j in lista:
        if j.get('solo_biblioteca'):   # no dejaron carpetas en la PC: no llevan accesos directos
            continue
        inst = os.path.normcase(j['instalacion'] or '')
        rutas = [m['ruta'] for m in j['mods'] if m['existe'] and m.get('id') != 'workshop']
        rutas += [m['desactivados'] for m in j['mods'] if m.get('desactivados') and os.path.isdir(m['desactivados'])]
        mods = []
        for r in rutas:
            if os.path.normcase(r) != inst and r not in mods:   # la instalacion ya tiene su propio acceso
                mods.append(r)
        datos.append({'nombre': j['nombre'], 'Instalacion': [j['instalacion']] if j['instalacion'] else [],
                      'Restos': [j['restos']] if j.get('restos') else [],
                      'Partidas': j['partidas'], 'Mods': mods, 'Respaldo': j['respaldo'], 'Capturas': j['capturas']})
    return sorted(datos, key=lambda d: d['nombre'].lower())


if __name__ == '__main__':
    import sys
    if '--json' in sys.argv:
        sys.stdout.buffer.write(json.dumps(datos_supercarpeta(detectar()), ensure_ascii=False).encode('utf-8'))
    else:
        for j in detectar(medir_ahora=True):
            print(('INST ' if j['instalado'] else '     ') + j['nombre'], j['bytes'] // 2**20, 'MB', time.strftime('%Y-%m-%d', time.localtime(j['ultima_vez'])) if j['ultima_vez'] else '-', j['origen_fecha'], len(j['partidas']), [m['nombre'] + ('' if m['existe'] else '*') for m in j['mods']])
