"""Modrinth (API publica, sin clave): buscar mods, shaders y paquetes de recursos y bajarlos a su carpeta."""
import os, json, time, urllib.request, urllib.parse

_memoria = {}   # busquedas recientes: repetir una es instantaneo (10 minutos)

API = 'https://api.modrinth.com/v2'
AGENTE = {'User-Agent': 'AdministradorDeJuegos/1.0'}
# tipo de proyecto -> cargador que se pide
CARGADOR = {'mod': 'fabric', 'shader': 'iris', 'resourcepack': 'minecraft'}


def _get(url):
    req = urllib.request.Request(url, headers=AGENTE)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode('utf-8'))


def buscar(texto, tipo, version):
    clave = (texto.strip().lower(), tipo, version)
    if clave in _memoria and time.time() - _memoria[clave][0] < 600:
        return _memoria[clave][1]
    res = _buscar(texto, tipo, version)
    _memoria[clave] = (time.time(), res)
    return res


def _buscar(texto, tipo, version):
    if tipo not in CARGADOR:
        raise ValueError('Tipo no válido.')
    facetas = [[f'project_type:{tipo}']]
    if version:
        facetas.append([f'versions:{version}'])
    if tipo == 'mod':
        facetas.append(['categories:fabric'])
    q = urllib.parse.urlencode({'query': texto or '', 'limit': 20, 'facets': json.dumps(facetas),
                                'index': 'relevance' if texto else 'downloads'})
    d = _get(f'{API}/search?{q}')
    return [{'id': h['project_id'], 'slug': h.get('slug'), 'titulo': h.get('title'), 'desc': h.get('description', ''),
             'icono': h.get('icon_url') or '', 'descargas': h.get('downloads', 0), 'autor': h.get('author', '')}
            for h in d.get('hits', [])]


def archivo_para(proyecto, tipo, version):
    """El archivo principal de la version mas nueva que sirve: (nombre, url, version_del_mod)."""
    if tipo not in CARGADOR or not proyecto.replace('-', '').replace('_', '').isalnum():
        raise ValueError('Proyecto no válido.')
    q = {'loaders': json.dumps([CARGADOR[tipo]] + (['optifine'] if tipo == 'shader' else []))}
    if version:
        q['game_versions'] = json.dumps([version])
    vs = _get(f'{API}/project/{proyecto}/version?{urllib.parse.urlencode(q)}')
    if not vs:
        raise LookupError(f'No hay una versión para Minecraft {version}' + (' con Fabric.' if tipo == 'mod' else '.'))
    fs = vs[0].get('files') or []
    f = next((x for x in fs if x.get('primary')), fs[0] if fs else None)
    if not f:
        raise LookupError('Esa versión no trae archivos.')
    return f['filename'], f['url'], vs[0].get('version_number', '')


def bajar(url, destino):
    host = urllib.parse.urlparse(url).hostname or ''
    if not (host == 'cdn.modrinth.com' or host.endswith('.modrinth.com')):
        raise ValueError('La descarga no viene de Modrinth.')
    req = urllib.request.Request(url, headers=AGENTE)
    tmp = destino + '.bajando'
    with urllib.request.urlopen(req, timeout=60) as r, open(tmp, 'wb') as f:
        while True:
            b = r.read(1 << 16)
            if not b:
                break
            f.write(b)
    os.replace(tmp, destino)
