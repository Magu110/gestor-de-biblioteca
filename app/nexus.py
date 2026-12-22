"""Nexus Mods sin clave: la API GraphQL publica (api.nexusmods.com/v2/graphql), revisada el 22/12.

Sirve para dos cosas: la tienda de mods de cualquier juego que este en Nexus (pestana Mods de la ficha) y los
crossovers de Fusiones (los mods de un juego que nombran a otro). Bajar un archivo de Nexus pide tu cuenta, asi
que la app abre la pagina del mod en el navegador y despues se arrastra a la zona de soltar.

El juego de Nexus de cada juego tuyo (su "domainName") se busca por nombre y se guarda en datos/nexus-juegos.json;
se puede forzar con "nexus": "<dominio>" en el catalogo. Sin contenido para adultos.
"""
import os, re, json, time, threading, unicodedata, urllib.request
from detector import DATOS

URL = 'https://api.nexusmods.com/v2/graphql'
ARCHIVO = os.path.join(DATOS, 'nexus-juegos.json')
NO_ESTA = 7 * 86400          # un juego que no esta en Nexus se vuelve a buscar a la semana
MEMO = 600                   # las busquedas de mods se recuerdan 10 minutos
ORDENES = {'votos': 'endorsements', 'bajadas': 'downloads', 'nuevos': 'createdAt', 'actualizados': 'updatedAt'}
_lock = threading.Lock()
_memo = {}

# juegos cuyo nombre corto confunde (Skyrim es la Special Edition, GTA SA va abreviado): por su numero de Steam
POR_STEAM = {'489830': 'skyrimspecialedition', '72850': 'skyrim', '377160': 'fallout4', '22380': 'newvegas', '22300': 'fallout3',
             '22330': 'oblivion', '12120': 'gtasanandreas', '12110': 'gtavicecity', '12100': 'gta3', '12210': 'gta4', '271590': 'gta5',
             '1716740': 'starfield', '292030': 'witcher3', '1091500': 'cyberpunk2077', '1086940': 'baldursgate3'}

CAMPOS = 'modId name summary endorsements downloads thumbnailUrl author updatedAt game { domainName name }'


def _gql(consulta, variables=None):
    req = urllib.request.Request(URL, data=json.dumps({'query': consulta, 'variables': variables or {}}).encode(),
                                 headers={'Content-Type': 'application/json', 'User-Agent': 'SaveRoom/1.0'})
    with urllib.request.urlopen(req, timeout=25) as r:
        d = json.loads(r.read())
    if d.get('errors') and not d.get('data'):
        raise RuntimeError(d['errors'][0].get('message', 'Nexus no respondió bien'))
    return d.get('data') or {}


def _norm(t):
    t = unicodedata.normalize('NFKD', t or '').encode('ascii', 'ignore').decode().lower()
    t = re.sub(r'\b(the|edition|definitive|remastered|special|anniversary|goty|game of the year|complete)\b', ' ', t)
    return re.sub(r'[^a-z0-9]+', '', t)


def _leer():
    try:
        return json.load(open(ARCHIVO, encoding='utf-8'))
    except (OSError, ValueError):
        return {}


def _guardar(d):
    tmp = ARCHIVO + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ARCHIVO)


def dominio(nombre, forzado=None, steam=None):
    """{'dominio', 'nombre', 'mods'} del juego en Nexus, o None si no esta."""
    forzado = forzado or POR_STEAM.get(str(steam or ''))
    if forzado:
        return {'dominio': forzado, 'nombre': nombre, 'mods': None}
    k = _norm(nombre)
    if not k:
        return None
    with _lock:
        guardados = _leer()
    g = guardados.get(k)
    if g and (g.get('dominio') or time.time() - g.get('cuando', 0) < NO_ESTA):
        return g if g.get('dominio') else None
    # primero el nombre tal cual como dominio (raft, minecraft, cyberpunk2077...); si no, se busca por las dos primeras
    # palabras (los nombres de Nexus a veces cambian el final) y se elige el mas parecido
    nodos = []
    try:
        g = _gql('query($d: String!) { game(domainName: $d) { domainName name modCount } }', {'d': re.sub(r'[^a-z0-9]', '', nombre.lower())}).get('game')
        if g:
            nodos.append(g)
    except Exception:
        pass
    palabras = re.sub(r'[^\w\s]', ' ', nombre).split()
    busca = ' '.join(palabras[:2]) if len(palabras) > 1 else nombre
    d = _gql('query($n: String!) { games(count: 60, filter: {name: [{value: $n, op: WILDCARD}]}) { nodes { domainName name modCount } } }', {'n': busca})
    nodos += (d.get('games') or {}).get('nodes') or []
    elegido = next((n for n in nodos if _norm(n['name']) == k), None)
    if not elegido:
        cand = [n for n in nodos if _norm(n['name']).startswith(k) or k.startswith(_norm(n['name']))]
        elegido = max(cand, key=lambda n: n.get('modCount') or 0) if cand else None
    r = {'dominio': elegido['domainName'], 'nombre': elegido['name'], 'mods': elegido.get('modCount'), 'cuando': int(time.time())} if elegido \
        else {'dominio': None, 'cuando': int(time.time())}
    with _lock:
        guardados = _leer()
        guardados[k] = r
        _guardar(guardados)
    return r if elegido else None


def _mod(n):
    return {'id': n['modId'], 'titulo': n['name'], 'desc': n.get('summary') or '', 'votos': n.get('endorsements') or 0,
            'descargas': n.get('downloads') or 0, 'imagen': n.get('thumbnailUrl') or '', 'autor': n.get('author') or '',
            'fecha': n.get('updatedAt') or '', 'dominio': (n.get('game') or {}).get('domainName'),
            'url': f"https://www.nexusmods.com/{(n.get('game') or {}).get('domainName')}/mods/{n['modId']}"}


def mods(dom, texto='', orden='votos', desde=0, cuantos=12):
    """{'total', 'resultados'} de los mods de ese juego en Nexus."""
    clave = (dom, texto.strip().lower(), orden, desde, cuantos)
    m = _memo.get(clave)
    if m and time.time() - m[0] < MEMO:
        return m[1]
    filtro = {'gameDomainName': [{'value': dom}], 'adultContent': [{'value': False}]}
    if texto.strip():
        filtro['name'] = [{'value': texto.strip(), 'op': 'WILDCARD'}]
    d = _gql(f'query($f: ModsFilter, $s: [ModsSort!], $o: Int, $c: Int) {{ mods(filter: $f, sort: $s, offset: $o, count: $c) {{ totalCount nodes {{ {CAMPOS} }} }} }}',
             {'f': filtro, 's': [{ORDENES.get(orden, 'endorsements'): {'direction': 'DESC'}}], 'o': int(desde), 'c': int(cuantos)})
    m = d.get('mods') or {}
    r = {'total': m.get('totalCount') or 0, 'resultados': [_mod(n) for n in m.get('nodes') or []]}
    _memo[clave] = (time.time(), r)
    return r


def cruce(dom, invitado, cuantos=12):
    """Mods del juego anfitrion que nombran al invitado, los mas votados primero (los crossovers que ya existen)."""
    # se busca por la palabra mas distintiva del invitado ("Minecraft", "Halo", "Mario"...)
    palabras = [p for p in re.findall(r'[A-Za-z0-9]+', invitado) if len(p) > 2 and p.lower() not in ('the', 'of', 'and', 'edition', 'remastered')]
    texto = palabras[0] if palabras else invitado
    return {**mods(dom, texto, 'votos', 0, cuantos), 'buscado': texto}
