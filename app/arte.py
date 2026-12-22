"""Portadas que faltan: las baja una sola vez del servidor de imagenes de Steam.

Solo para juegos que estan en Steam y no tienen arte en la PC (por ejemplo los de "Jugaste antes",
o los del catalogo que entraron sin numero de Steam). El numero se busca por nombre en appinfo.vdf,
que Steam ya tiene en la PC. Se guarda en datos/arte/<id del juego>, donde detector.rutas_arte ya busca.
Cada juego se intenta una vez cada 30 dias: si Steam no tiene la imagen, no se insiste.
"""
import os, re, json, time, urllib.request
import steam
from detector import DATOS, normalizar

CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps/'                 # arte viejo, con nombre fijo
CDN_CODIGO = 'https://shared.steamstatic.com/store_item_assets/steam/apps/'  # arte nuevo, con codigo
CARPETA = os.path.join(DATOS, 'arte')
INTENTOS = os.path.join(CARPETA, '_intentados.json')
REINTENTAR = 30 * 24 * 3600
_clave = lambda s: re.sub(r'[^a-z0-9]', '', (s or '').lower())


def _bajar(url, destino):
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'AdministradorDeJuegos/1.0'})
        with urllib.request.urlopen(req, timeout=20) as r:
            datos = r.read(15 * 2**20)   # tope de 15 MB por imagen
        if len(datos) < 2000:
            return False
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        tmp = destino + '.bajando'
        with open(tmp, 'wb') as f:
            f.write(datos)
        os.replace(tmp, destino)
        return True
    except Exception:
        return False


def _urls(appid, comun):
    """Direcciones posibles de portada, fondo y logo. Los juegos nuevos las tienen con un codigo
    (library_assets_full); los viejos, con el nombre fijo."""
    full = comun.get('library_assets_full') or {}

    def de(clave, *tamanos):
        a = full.get(clave) or {}
        return [CDN_CODIGO + appid + '/' + a[t]['english'] for t in tamanos if isinstance(a.get(t), dict) and a[t].get('english')]

    return {
        'library_600x900.jpg': de('library_capsule', 'image2x', 'image') + [CDN + appid + '/library_600x900_2x.jpg', CDN + appid + '/library_600x900.jpg'],
        'library_hero.jpg': de('library_hero', 'image') + [CDN + appid + '/library_hero.jpg'],
        'logo.png': de('library_logo', 'image') + [CDN + appid + '/logo.png'],
    }


STORE = 'https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds={}&market=AR&languages=es-AR,en-US'


def arte_store(store_id):
    """{portada, fondo} del catalogo publico de la Microsoft Store, por el StoreId de MicrosoftGame.config.
    Sirve para los juegos de Xbox instalados que todavia no figuran en tu historial (22/12, Age of Empires)."""
    try:
        req = urllib.request.Request(STORE.format(store_id), headers={'User-Agent': 'SaveRoom/1.0'})
        with urllib.request.urlopen(req, timeout=20) as r:
            prod = (json.loads(r.read()).get('Products') or [{}])[0]
    except Exception:
        return {}
    imgs = ((prod.get('LocalizedProperties') or [{}])[0]).get('Images') or []
    def de(*usos):
        for u in usos:
            for i in imgs:
                if i.get('ImagePurpose') == u and i.get('Uri'):
                    return ('https:' + i['Uri']) if i['Uri'].startswith('//') else i['Uri']
    res = {}
    if de('Poster'):
        res['portada'] = de('Poster') + '?w=600&h=900&q=90&format=jpg'
    if de('SuperHeroArt', 'Hero', 'Screenshot'):
        res['fondo'] = de('SuperHeroArt', 'Hero', 'Screenshot') + '?w=1920&q=90&format=jpg'
    return res


def completar(juegos):
    """Baja el arte que falta. Devuelve cuantos juegos ganaron alguna imagen. Pensado para correr en segundo plano."""
    faltan = [j for j in juegos if 'portada' not in j['arte'] or 'fondo' not in j['arte']]
    if not faltan:
        return 0
    try:
        intentos = json.load(open(INTENTOS, encoding='utf-8'))
    except (OSError, ValueError):
        intentos = {}
    ahora = time.time()
    # la Store (por StoreId) tiene sus propios intentos: un juego que ya se probo en Steam igual se prueba ahi
    for j in faltan:
        if j.get('store_id') and not j.get('arte_epic') and ahora - intentos.get('store:' + j['id'], 0) > REINTENTAR:
            intentos['store:' + j['id']] = ahora
            j['arte_epic'] = arte_store(j['store_id'])
            if j['arte_epic']:
                intentos.pop(j['id'], None)   # hay de donde bajar: se prueba ya, sin esperar los 30 dias
    faltan = [j for j in faltan if ahora - intentos.get(j['id'], 0) > REINTENTAR]
    if not faltan:
        _guardar_intentos(intentos)
        return 0
    info = steam.appinfo(completo=True)   # lee appinfo.vdf una vez (unos 4 MB, menos de un segundo)
    por_nombre = {}
    for k, v in info.items():
        if v['tipo'] == 'game':
            por_nombre.setdefault(_clave(v['nombre']), k)
    ganaron = 0
    for j in faltan:
        intentos[j['id']] = ahora
        destino = os.path.join(CARPETA, normalizar(j['nombre']))
        # los de Epic (20/12): sus propias imagenes, achicadas por su servidor; lo que falte se busca en Steam
        bajo_epic = False
        for parte, archivo in (('portada', 'library_600x900.jpg'), ('fondo', 'library_hero.jpg'), ('logo', 'logo.png')):
            url = (j.get('arte_epic') or {}).get(parte)
            if url and parte not in j['arte'] and not os.path.isfile(os.path.join(destino, archivo)) and _bajar(url, os.path.join(destino, archivo)):
                bajo_epic = True
        ganaron += bajo_epic
        appid = str(j.get('steam') or '') or por_nombre.get(_clave(j['nombre']))
        if not appid or appid not in info:
            continue
        comun = info[appid].get('comun') or {}
        candidatos = [appid] + ([str(comun['parent'])] if comun.get('parent') else [])   # p. ej. el multijugador de un Call of Duty usa el arte del juego
        bajo = False
        quiere = {'library_600x900.jpg': 'portada', 'library_hero.jpg': 'fondo', 'logo.png': 'logo'}
        for archivo, parte in quiere.items():
            if parte in j['arte'] or os.path.isfile(os.path.join(destino, archivo)):
                continue
            for a in candidatos:
                urls = _urls(a, (info.get(a) or {}).get('comun') or {})[archivo]
                if any(_bajar(u, os.path.join(destino, archivo)) for u in urls):
                    bajo = True
                    break
        ganaron += bajo
    _guardar_intentos(intentos)
    return ganaron


def _guardar_intentos(intentos):
    os.makedirs(CARPETA, exist_ok=True)
    with open(INTENTOS, 'w', encoding='utf-8') as f:
        json.dump(intentos, f, ensure_ascii=False, indent=1)
