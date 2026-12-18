"""Lo que la app de NVIDIA (antes GeForce Experience) sabe de tus juegos. Solo lee, y solo si esta instalada.

De su lista (AppData\\Local\\NVIDIA Corporation\\NVIDIA App\\NvBackend\\ApplicationStorage.json) sale la ultima vez
que abriste cada juego, tambien los que no son de Steam (por ejemplo GTA SA abierto directo desde su .exe).
Sus capturas y videos van a Videos\\NVIDIA\\<juego>. NVIDIA solo anota los juegos que reconoce: es una fuente
mas, no la lista principal."""
import os, json, time, calendar

U = os.path.expanduser('~')
LISTA = os.path.join(os.environ.get('LOCALAPPDATA') or os.path.join(U, 'AppData', 'Local'),
                     'NVIDIA Corporation', 'NVIDIA App', 'NvBackend', 'ApplicationStorage.json')
CAPTURAS = os.path.join(U, 'Videos', 'NVIDIA')
_memo = {'firma': None, 'juegos': []}


def _fecha(iso):
    """'2026-12-14T05:19:33Z' -> segundos. NVIDIA pone 1601-01-01 cuando no sabe."""
    try:
        t = calendar.timegm(time.strptime((iso or '')[:19], '%Y-%m-%dT%H:%M:%S'))
    except ValueError:
        return 0
    return t if t > 946684800 else 0   # antes del 2000: sin dato


def juegos():
    """[{nombre, carpeta, exes, ultima}] de la lista de NVIDIA. Se relee solo si el archivo cambio."""
    try:
        st = os.stat(LISTA)
    except OSError:
        return []
    firma = (st.st_mtime_ns, st.st_size)
    if _memo['firma'] == firma:
        return _memo['juegos']
    try:
        with open(LISTA, encoding='utf-8') as f:
            apps = json.load(f).get('Applications', [])
    except (OSError, ValueError, AttributeError):
        return []
    res = []
    for x in apps:
        a = x.get('Application') or {}
        if a.get('IsCreativeApplication') or (a.get('Distributor') or '').lower() == 'standalone' and not a.get('IsOpsSupported'):
            continue
        exes = [e for e in a.get('DetectedFiles') or [] if isinstance(e, str)]
        carpeta = (a.get('InstallDirectory') or '').rstrip('\\/') or (os.path.dirname(exes[0]) if exes else '')
        res.append({'nombre': a.get('DisplayName') or '', 'carpeta': carpeta, 'exes': exes,
                    'ultima': _fecha(a.get('LastLaunchTimeISO'))})
    _memo.update(firma=firma, juegos=res)
    return res


def buscar(nombre, carpeta, normalizar):
    """La entrada de NVIDIA de un juego: por carpeta (el .exe adentro de la instalacion) o por nombre.
    Si NVIDIA lo anoto dos veces, se queda con la ultima vez mas nueva."""
    clave = normalizar(nombre)
    c = os.path.normcase(carpeta or '')
    mejor = None
    for g in juegos():
        por_carpeta = c and any(os.path.normcase(e).startswith(c + os.sep) for e in g['exes'] + [g['carpeta'] + os.sep])
        if por_carpeta or (clave and normalizar(g['nombre']) == clave):
            if not mejor or g['ultima'] > mejor['ultima']:
                mejor = g
    return mejor


def carpeta_capturas(nombres, normalizar):
    """Videos\\NVIDIA\\<juego>, si existe con alguno de esos nombres."""
    try:
        claves = {normalizar(n) for n in nombres if n}
        for e in os.scandir(CAPTURAS):
            if e.is_dir() and normalizar(e.name) in claves:
                return e.path
    except OSError:
        pass
    return None
