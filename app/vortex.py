"""Save Room: Vortex (el administrador de mods de Nexus), opcional (23/12).

Si Vortex esta instalado y ya administra un juego, Save Room no le mueve los mods (Vortex los pone en la carpeta del
juego con enlaces y lleva su propia cuenta: moverlos lo confunde). En esos juegos:
- las carpetas de mods quedan en "solo ver" y avisan que se manejan desde Vortex;
- la pestana Mods tiene "Administrar en Vortex" (Vortex.exe --game <id>);
- "Jugar" ofrece abrir Vortex, para lanzar el juego con su orden de mods;
- Ver en Nexus sugiere el boton "Mod Manager Download", que manda el mod directo a Vortex.
Solo se lee: ni la configuracion ni las carpetas de Vortex se tocan nunca. Sin Vortex, todo sigue como siempre.
"""
import os, re, json, subprocess

import plataforma

# el id de Vortex de cada juego, por su numero de Steam (los que no estan se buscan por el nombre)
POR_STEAM = {
    489830: 'skyrimse', 72850: 'skyrim', 611670: 'skyrimvr', 377160: 'fallout4', 611660: 'fallout4vr', 22380: 'falloutnv',
    22300: 'fallout3', 22370: 'fallout3', 22330: 'oblivion', 22320: 'morrowind', 1716740: 'starfield',
    1086940: 'baldursgate3', 292030: 'witcher3', 1091500: 'cyberpunk2077', 413150: 'stardewvalley',
    261550: 'mountandblade2bannerlord', 1245620: 'eldenring', 892970: 'valheim', 582010: 'monsterhunterworld',
}

_CARPETAS_ELECTRON = {'cache', 'code cache', 'gpucache', 'blob_storage', 'local storage', 'session storage', 'network', 'temp',
                      'icon_cache', 'plugins', 'raft', 'shadercache', 'grshadercache', 'dawngraphitecache', 'dawnwebgpucache',
                      'gpupersistentcache', 'shared dictionary', 'extension state', 'downloads', 'loot_prelude', 'state.v2'}


def carpeta():
    return os.path.join(os.environ.get('APPDATA', ''), 'Vortex')


def exe():
    """Donde esta Vortex.exe: lo que anoto para los enlaces nxm:// (los de Mod Manager Download), o la ruta de siempre."""
    if not plataforma.ES_WINDOWS:
        return None
    try:
        import winreg
        for raiz in (winreg.HKEY_CURRENT_USER, winreg.HKEY_CLASSES_ROOT):
            sub = r'Software\Classes\nxm\shell\open\command' if raiz == winreg.HKEY_CURRENT_USER else r'nxm\shell\open\command'
            try:
                with winreg.OpenKey(raiz, sub) as k:
                    m = re.match(r'\s*"([^"]+vortex\.exe)"', winreg.QueryValue(k, None) or '', re.I)
                    if m and os.path.isfile(m.group(1)):
                        return m.group(1)
            except OSError:
                pass
    except ImportError:
        pass
    for p in (os.path.join(os.environ.get('ProgramFiles', r'C:\Program Files'), 'Vortex', 'Vortex.exe'),
              os.path.join(os.environ.get('ProgramFiles', r'C:\Program Files'), 'Black Tree Gaming Ltd', 'Vortex', 'Vortex.exe')):
        if os.path.isfile(p):
            return p
    return None


def juegos_vortex():
    """Los juegos que Vortex ya administra: sus carpetas en %APPDATA%\\Vortex (con mods o perfiles adentro)."""
    try:
        res = set()
        for e in os.scandir(carpeta()):
            if e.is_dir() and e.name.lower() not in _CARPETAS_ELECTRON and re.fullmatch(r'[a-z0-9]+', e.name):
                if any(os.path.isdir(os.path.join(e.path, s)) for s in ('mods', 'profiles')):
                    res.add(e.name)
        return res
    except OSError:
        return set()


def _plano(s):
    return re.sub(r'[^a-z0-9]+', '', str(s or '').lower())


def id_de(j, administrados=None, hay_exe=None):
    """El id de Vortex de ese juego, si Vortex esta instalado y lo administra; si no, None."""
    if hay_exe is None:
        hay_exe = bool(exe())
    if not hay_exe:
        return None
    adm = juegos_vortex() if administrados is None else administrados
    if not adm:
        return None
    try:
        vid = POR_STEAM.get(int(j.get('steam') or 0))
    except (TypeError, ValueError):
        vid = None
    if vid in adm:
        return vid
    nombre = _plano(j.get('nombre'))
    return nombre if nombre in adm else None


def marcar(lista):
    """Anota j['vortex'] y deja en "solo ver" las carpetas de mods de los juegos que administra Vortex."""
    adm, hay = juegos_vortex(), bool(exe())
    for j in lista:
        vid = id_de(j, adm, hay)
        if not vid:
            continue
        j['vortex'] = vid
        for u in j.get('mods') or []:
            if u.get('id') != 'workshop' and not u.get('soloVer'):
                u['soloVer'] = True
                u['vortex'] = True
                u['nota'] = ('Estos mods los administra Vortex: activalos, desactivalos e instalalos desde ahí (Administrar en Vortex). '
                             'Save Room no los mueve, para no desarmarle la cuenta.')
    return lista


def desplegados(j):
    """Los nombres (primer nivel) que Vortex puso en la carpeta del juego, segun sus vortex.deployment*.json."""
    inst, res = j.get('instalacion'), set()
    if not inst:
        return res
    for base in (inst, os.path.join(inst, 'Data'), os.path.join(inst, 'data')):
        try:
            nombres = [e.path for e in os.scandir(base) if e.is_file() and e.name.lower().startswith('vortex.deployment') and e.name.lower().endswith('.json')]
        except OSError:
            continue
        for p in nombres:
            try:
                for f in (json.load(open(p, encoding='utf-8')).get('files') or []):
                    rel = str(f.get('relPath') or '').replace('\\', '/').strip('/')
                    if rel:
                        res.add(rel.split('/')[0].lower())
            except (OSError, ValueError, AttributeError):
                pass
    return res


def abrir(vid):
    e = exe()
    if not e:
        raise FileNotFoundError('No encontré Vortex en esta compu.')
    if not re.fullmatch(r'[a-z0-9]{1,60}', str(vid or '')):
        raise ValueError('Ese juego no es de Vortex.')
    subprocess.Popen([e, '--game', vid], cwd=os.path.dirname(e))


# los mods de Vortex de un juego: Vortex guarda cada uno en %APPDATA%\Vortex\<juego>\mods\<carpeta> y el comprimido
# bajado en %APPDATA%\Vortex\downloads\<juego>. La carpeta se llama "<nombre> <numero en Nexus> <version> <fecha> <codigo>".
_NOMBRE_MOD = re.compile(r'^(?P<nombre>.+?) (?P<nexus>\d+) (?P<version>\S+) (?P<subido>\d{4}-\d\d-\d\dT\d\d-\d\dZ) \S+$')


def _fuentes_desplegadas(j):
    """Las carpetas de mods que Vortex tiene puestas en el juego (los activos), segun su vortex.deployment.json."""
    inst, res = j.get('instalacion'), set()
    for base in ((inst, os.path.join(inst, 'Data')) if inst else ()):
        try:
            d = json.load(open(os.path.join(base, 'vortex.deployment.json'), encoding='utf-8'))
            res |= {str(f.get('source')) for f in d.get('files') or [] if f.get('source')}
        except (OSError, ValueError, AttributeError):
            pass
    return res


def lista_mods(j, dominio=None):
    vid = j.get('vortex')
    if not vid:
        return None
    staging, bajadas = os.path.join(carpeta(), vid, 'mods'), os.path.join(carpeta(), 'downloads', vid)
    try:
        archivos = {os.path.splitext(e.name)[0]: e for e in os.scandir(bajadas) if e.is_file() and not e.name.startswith('__')}
    except OSError:
        archivos = {}
    activos, res = _fuentes_desplegadas(j), []
    try:
        carpetas = [e for e in os.scandir(staging) if e.is_dir() and not e.name.startswith('__')]
    except OSError:
        carpetas = []
    for e in carpetas:
        m = _NOMBRE_MOD.match(e.name)
        st = e.stat()
        a = archivos.get(e.name)
        x = {'nombre': m.group('nombre') if m else e.name, 'version': m.group('version') if m else '', 'carpeta': e.path,
             'instalado': int(getattr(st, 'st_birthtime', 0) or st.st_ctime), 'activo': e.name in activos,
             'subido': m.group('subido')[:10] if m else '', 'archivo': a.path if a else None,
             'bajado': int(a.stat().st_mtime) if a else None, 'bytes': a.stat().st_size if a else None}
        if m and dominio:
            x['nexus'] = f"https://www.nexusmods.com/{dominio}/mods/{m.group('nexus')}"
        res.append(x)
    res.sort(key=lambda x: -(x['bajado'] or x['instalado']))
    return {'mods': res, 'staging': staging if os.path.isdir(staging) else None, 'descargas': bajadas if os.path.isdir(bajadas) else None}
