"""Lo que el launcher de Epic sabe de tu cuenta (20/12): los juegos que tenes, las horas y la ultima vez.

El launcher nuevo (2025 en adelante, se instala en %LOCALAPPDATA%\\Epic Games\\Launcher) guarda una copia de tu
biblioteca en %LOCALAPPDATA%\\com.epicgames.eglv2\\cache\\prod:
  account\\<cuenta>\\library-cache.json    los juegos de tu cuenta (tambien DLC, bandas sonoras y extras)
  account\\<cuenta>\\playtime-cache.json   segundos jugados por juego (artifactId = appName)
  catalog-cache.json                     titulo, categorias, si depende de otro juego e imagenes de cada uno
  ..\\..\\last-played.json                 la ultima vez, por "namespace:item:appName"
Solo lectura. Se lee de nuevo solo si alguno de esos archivos cambio. Sin el launcher nuevo, devuelve [].
"""
import os, json, glob, time
from datetime import datetime

RAIZ = os.path.join(os.environ['LOCALAPPDATA'], 'com.epicgames.eglv2') if os.environ.get('LOCALAPPDATA') else ''   # fuera de Windows no hay
CACHE = os.path.join(RAIZ, 'cache', 'prod') if RAIZ else ''
NO_SON_JUEGOS = {'addons', 'digitalextras', 'engines', 'plugins', 'software'}   # categorias de Epic que no son juegos
_memo = {'firma': None, 'lista': []}


def _leer(ruta, defecto):
    try:
        with open(ruta, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _cuenta():
    """La carpeta de la cuenta que uso el launcher mas hace menos (puede haber mas de una en la PC)."""
    if not CACHE:
        return None
    libs = glob.glob(os.path.join(CACHE, 'account', '*', 'library-cache.json'))
    return os.path.dirname(max(libs, key=os.path.getmtime)) if libs else None


def _fecha(iso):
    try:
        return int(datetime.fromisoformat(str(iso).replace('Z', '+00:00')).timestamp())
    except (ValueError, TypeError):
        return 0


def _imagen(url, ancho, alto):
    # el servidor de imagenes de Epic las achica: las originales pesan varios MB
    return f'{url}?w={ancho}&h={alto}&resize=1&quality=high' if url else None


def biblioteca():
    """[{nombre, appname, minutos, ultima_vez, arte: {portada, fondo, logo}}] de los juegos de tu cuenta de Epic,
    sin DLC, bandas sonoras, libros de arte ni betas."""
    cuenta = _cuenta()
    if not cuenta:
        return []
    archivos = [os.path.join(cuenta, 'library-cache.json'), os.path.join(cuenta, 'playtime-cache.json'),
                os.path.join(CACHE, 'catalog-cache.json'), os.path.join(RAIZ, 'last-played.json')]
    firma = tuple(os.path.getmtime(a) if os.path.isfile(a) else 0 for a in archivos)
    if firma == _memo['firma']:
        return _memo['lista']
    lib = (_leer(archivos[0], {}) or {}).get('items') or []
    tiempos = {x.get('artifactId'): x.get('totalTime') or 0 for x in (_leer(archivos[1], {}) or {}).get('items') or []}
    catalogo = (_leer(archivos[2], {}) or {}).get('items') or {}
    jugados = {}
    for por_cuenta in (_leer(archivos[3], {}) or {}).values():
        if isinstance(por_cuenta, dict):
            for clave, cuando in por_cuenta.items():
                jugados[clave.split(':')[-1]] = max(jugados.get(clave.split(':')[-1], 0), _fecha(cuando))
    lista, vistos = [], set()
    for x in lib:
        app = x.get('appId') or {}
        nombre, appname = (x.get('title') or '').strip(), app.get('appName') or ''
        if not nombre or not appname or appname in vistos or x.get('recordType', 'APPLICATION') != 'APPLICATION':
            continue
        item = (catalogo.get(app.get('itemId')) or {}).get('item') or {}
        cats = {c.get('path') for c in item.get('categories') or []}
        if item.get('mainGameItem') or cats & NO_SON_JUEGOS or any(p in nombre.lower() for p in ('beta', 'public testing', 'playtest')):
            continue
        imgs = {i.get('type'): i.get('url') for i in item.get('keyImages') or []}
        vistos.add(appname)
        lista.append({
            'nombre': nombre, 'appname': appname,
            'minutos': round((tiempos.get(appname) or 0) / 60),
            'ultima_vez': jugados.get(appname, 0),
            'arte': {'portada': _imagen(imgs.get('DieselGameBoxTall') or imgs.get('OfferImageTall'), 600, 900),
                     'fondo': _imagen(imgs.get('DieselGameBox') or imgs.get('OfferImageWide'), 1920, 1080),
                     'logo': _imagen(imgs.get('DieselGameBoxLogo'), 800, 400)},
        })
    _memo.update(firma=firma, lista=lista)
    return lista


if __name__ == '__main__':   # python epic.py: lo que encuentra
    import sys
    sys.stdout.reconfigure(encoding='utf-8')
    t = time.time()
    b = biblioteca()
    for j in sorted(b, key=lambda j: -j['minutos']):
        print(f"{j['nombre'][:45]:45} {j['minutos'] / 60:6.1f} h  {time.strftime('%Y-%m-%d', time.localtime(j['ultima_vez'])) if j['ultima_vez'] else ''}")
    print(len(b), 'juegos', round((time.time() - t) * 1000), 'ms')
