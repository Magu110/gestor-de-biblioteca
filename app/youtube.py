"""YouTube sin clave: lee la pagina de resultados (los datos vienen en ytInitialData) y devuelve los videos."""
import re, json, time, urllib.request, urllib.parse

_memoria = {}

AGENTE = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
          'Accept-Language': 'es-419,es;q=0.9'}


def _videos(nodo, res):
    if isinstance(nodo, dict):
        v = nodo.get('videoRenderer')
        if v and v.get('videoId'):
            txt = lambda k: ''.join(r.get('text', '') for r in (v.get(k) or {}).get('runs', [])) or (v.get(k) or {}).get('simpleText', '')
            res.append({'id': v['videoId'], 'titulo': txt('title'), 'canal': txt('ownerText'),
                        'duracion': (v.get('lengthText') or {}).get('simpleText', ''), 'vistas': txt('shortViewCountText')})
            return
        for x in nodo.values():
            _videos(x, res)
    elif isinstance(nodo, list):
        for x in nodo:
            _videos(x, res)


def buscar(q):
    q = (q or '').strip()
    if not q:
        return []
    if q.lower() in _memoria and time.time() - _memoria[q.lower()][0] < 600:
        return _memoria[q.lower()][1]
    res = _buscar(q)
    _memoria[q.lower()] = (time.time(), res)
    return res


def _buscar(q):
    url = 'https://www.youtube.com/results?' + urllib.parse.urlencode({'search_query': q, 'hl': 'es'})
    req = urllib.request.Request(url, headers=AGENTE)
    with urllib.request.urlopen(req, timeout=15) as r:
        pagina = r.read().decode('utf-8', 'replace')
    m = re.search(r'var ytInitialData\s*=\s*(\{.*?\});</script>', pagina, re.S)
    if not m:
        raise LookupError('YouTube cambió su página: no pude leer los resultados.')
    res = []
    _videos(json.loads(m.group(1)), res)
    return res[:20]


_capitulos = {}


def capitulos(vid):
    """Las secciones del video ("0:00 Enter Pharloom, 2:06 Moss Grotto..."): las que YouTube arma como capitulos
    y, si no hay, las marcas de tiempo de la descripcion. Devuelve [{'t': segundos, 'titulo': ...}]."""
    if not re.fullmatch(r'[\w-]{6,20}', vid or ''):
        raise ValueError('Video no válido.')
    if vid in _capitulos:
        return _capitulos[vid]
    req = urllib.request.Request(f'https://www.youtube.com/watch?v={vid}&hl=es', headers=AGENTE)
    with urllib.request.urlopen(req, timeout=15) as r:
        pagina = r.read().decode('utf-8', 'replace')
    res, vistos = [], set()
    m = re.search(r'var ytInitialData\s*=\s*(\{.*?\});</script>', pagina, re.S)
    if m:
        def recorrer(n):
            if isinstance(n, dict):
                c = n.get('chapterRenderer')
                if c and 'timeRangeStartMillis' in c:
                    t = c['timeRangeStartMillis'] // 1000
                    titulo = (c.get('title') or {}).get('simpleText') or ''.join(x.get('text', '') for x in (c.get('title') or {}).get('runs', []))
                    if t not in vistos and titulo:
                        vistos.add(t); res.append({'t': t, 'titulo': titulo})
                    return
                for x in n.values():
                    recorrer(x)
            elif isinstance(n, list):
                for x in n:
                    recorrer(x)
        recorrer(json.loads(m.group(1)))
    if not res:   # sin capitulos: las marcas de la descripcion ("12:00 Magia parte 2")
        d = re.search(r'"shortDescription":"((?:[^"\\]|\\.)*)"', pagina)
        texto = json.loads('"' + d.group(1) + '"') if d else ''
        for linea in texto.splitlines():
            mm = re.match(r'^\s*[\[(]?((?:\d{1,2}:)?\d{1,2}:\d{2})[\])]?\s*[-–—:|.]?\s*(.+?)\s*$', linea)
            if mm:
                t = sum(int(x) * 60 ** i for i, x in enumerate(reversed(mm.group(1).split(':'))))
                if t not in vistos:
                    vistos.add(t); res.append({'t': t, 'titulo': mm.group(2)})
        if len(res) < 2 or res[0]['t'] > 5:   # YouTube pide que arranquen en 0:00; si no, no son secciones
            res = []
    res.sort(key=lambda c: c['t'])
    _capitulos[vid] = res
    return res
