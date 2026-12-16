"""Spotify con tu cuenta (PKCE: no hace falta clave secreta, solo el Client ID de una app que registras gratis).
Guarda el permiso en datos\\spotify.json. Solo pide permisos de lectura: tus listas, lo ultimo que escuchaste y lo que suena."""
import os, json, time, base64, hashlib, secrets, urllib.request, urllib.parse, urllib.error
import detector

ARCH = os.path.join(detector.ADMIN, 'datos', 'spotify.json')
VUELTA = 'http://127.0.0.1:47820/spotify/vuelta'
# streaming y los de playback: para que el administrador sea un dispositivo de tu cuenta (hace falta Premium)
PERMISOS = ('playlist-read-private playlist-read-collaborative user-read-recently-played user-read-currently-playing user-library-read '
            'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state')


def _leer():
    try:
        with open(ARCH, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _guardar(d):
    os.makedirs(os.path.dirname(ARCH), exist_ok=True)
    with open(ARCH, 'w', encoding='utf-8') as f:
        json.dump(d, f, indent=1)


def estado():
    d = _leer()
    return {'configurado': bool(d.get('client_id')), 'conectado': bool(d.get('refresh')), 'usuario': d.get('usuario'), 'vuelta': VUELTA,
            'reproducir': 'streaming' in (d.get('permisos') or '').split()}


def poner_client_id(cid):
    cid = (cid or '').strip()
    if not (len(cid) == 32 and cid.isalnum()):
        raise ValueError('El Client ID son 32 letras y números: copialo del panel de tu app en Spotify.')
    d = _leer(); d['client_id'] = cid
    for k in ('token', 'refresh', 'expira', 'usuario'):
        d.pop(k, None)
    _guardar(d)


def url_entrar():
    d = _leer()
    if not d.get('client_id'):
        raise LookupError('Falta el Client ID.')
    d['verificador'] = secrets.token_urlsafe(64)[:96]
    d['estado'] = secrets.token_urlsafe(16)
    _guardar(d)
    reto = base64.urlsafe_b64encode(hashlib.sha256(d['verificador'].encode()).digest()).rstrip(b'=').decode()
    return 'https://accounts.spotify.com/authorize?' + urllib.parse.urlencode({
        'client_id': d['client_id'], 'response_type': 'code', 'redirect_uri': VUELTA, 'scope': PERMISOS,
        'code_challenge_method': 'S256', 'code_challenge': reto, 'state': d['estado']})


def _pedir_token(datos):
    d = _leer()
    datos['client_id'] = d['client_id']
    req = urllib.request.Request('https://accounts.spotify.com/api/token', data=urllib.parse.urlencode(datos).encode(),
                                 headers={'Content-Type': 'application/x-www-form-urlencoded'})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            t = json.loads(r.read())
    except urllib.error.HTTPError as e:
        if e.code == 400 and datos.get('grant_type') == 'refresh_token':   # Spotify vencio el permiso: hay que volver a conectar
            for k in ('token', 'refresh', 'expira'):
                d.pop(k, None)
            _guardar(d)
            raise LookupError('Spotify pidió volver a conectar: tocá «Conectar con Spotify».')
        raise
    d['token'] = t['access_token']
    if t.get('scope'):
        d['permisos'] = t['scope']; d['expira'] = time.time() + t.get('expires_in', 3600) - 60
    if t.get('refresh_token'):
        d['refresh'] = t['refresh_token']
    _guardar(d)
    return d


def vuelta(code, estado_q):
    d = _leer()
    if not code or not estado_q or estado_q != d.get('estado'):
        raise PermissionError('La vuelta de Spotify no coincide: probá conectar de nuevo.')
    d = _pedir_token({'grant_type': 'authorization_code', 'code': code, 'redirect_uri': VUELTA, 'code_verifier': d['verificador']})
    yo = api('/me')
    d = _leer(); d['usuario'] = yo.get('display_name') or yo.get('id'); d.pop('verificador', None); d.pop('estado', None)
    _guardar(d)


def token():
    """El permiso de una hora, renovado solo si vencio."""
    d = _leer()
    if not d.get('refresh'):
        raise LookupError('Spotify no está conectado.')
    if time.time() > d.get('expira', 0):
        d = _pedir_token({'grant_type': 'refresh_token', 'refresh_token': d['refresh']})
    return d['token']


def api(ruta):
    tok = token()
    req = urllib.request.Request('https://api.spotify.com/v1' + ruta, headers={'Authorization': 'Bearer ' + tok})
    with urllib.request.urlopen(req, timeout=15) as r:
        cuerpo = r.read()
    return json.loads(cuerpo) if cuerpo else {}


def salir():
    d = _leer()
    for k in ('token', 'refresh', 'expira', 'usuario'):
        d.pop(k, None)
    _guardar(d)


# ---------- 15/12: entrar a listas y albumes, buscar adentro y ordenar por lo ultimo que escuchaste ----------
def _img(imgs, grande=False):
    imgs = imgs or []
    if not imgs:
        return ''
    return (imgs[0] if grande or len(imgs) < 2 else imgs[1])['url']


def _tema(t, img=''):
    return {'titulo': t['name'], 'artista': ', '.join(a['name'] for a in t.get('artists', [])), 'uri': t['uri'],
            'seg': round((t.get('duration_ms') or 0) / 1000), 'img': img or _img((t.get('album') or {}).get('images'))}


def lista(pid):
    """Los temas de una lista (hasta 500), para tocarlos uno por uno desde el reproductor."""
    if not pid.isalnum():
        raise ValueError('Lista no válida.')
    # desde 2026 la API dice items/item (antes tracks/track): se aceptan las dos
    campos = 'next,items(is_local,item(id,name,uri,duration_ms,artists(name),album(images)),track(id,name,uri,duration_ms,artists(name),album(images)))'
    res, desde = [], 0
    while desde < 500:
        d = api(f'/playlists/{pid}/items?limit=100&offset={desde}&fields={urllib.parse.quote(campos)}')
        for it in d.get('items', []):
            t = it.get('item') or it.get('track') or {}
            if t.get('uri') and not it.get('is_local') and t['uri'].startswith('spotify:track:'):
                res.append(_tema(t))
        if not d.get('next'):
            break
        desde += 100
    return res


def album(aid):
    if not aid.isalnum():
        raise ValueError('Álbum no válido.')
    a = api(f'/albums/{aid}')
    img = _img(a.get('images'), True)
    temas = [_tema(t, img) for t in (a.get('tracks') or {}).get('items', []) if t and t.get('uri')]
    sig = (a.get('tracks') or {}).get('next')
    while sig and len(temas) < 300:
        d = api(sig.replace('https://api.spotify.com/v1', ''))
        temas += [_tema(t, img) for t in d.get('items', []) if t and t.get('uri')]
        sig = d.get('next')
    return {'nombre': a.get('name'), 'artista': ', '.join(x['name'] for x in a.get('artists', [])), 'img': img, 'temas': temas}


def _lista_corta(p):
    return {'id': p['id'], 'tipo': 'playlist', 'nombre': p['name'], 'img': _img(p.get('images'), True),
            'temas': (p.get('tracks') or p.get('items') or {}).get('total', 0), 'de': (p.get('owner') or {}).get('display_name') or ''}


def _album_corto(a):
    return {'id': a['id'], 'tipo': 'album', 'nombre': a['name'], 'img': _img(a.get('images'), True), 'temas': a.get('total_tracks', 0),
            'de': ', '.join(x['name'] for x in a.get('artists', [])), 'anio': (a.get('release_date') or '')[:4]}


def buscar(q):
    q = (q or '').strip()
    if not q:
        return {'temas': [], 'albumes': [], 'listas': []}
    d = api('/search?' + urllib.parse.urlencode({'q': q, 'type': 'track,album,playlist', 'limit': 10}))
    return {'temas': [dict(_tema(t), id=t['id']) for t in (d.get('tracks') or {}).get('items', []) if t],
            'albumes': [_album_corto(a) for a in (d.get('albums') or {}).get('items', []) if a],
            'listas': [_lista_corta(p) for p in (d.get('playlists') or {}).get('items', []) if p]}


def datos():
    recientes, vistos, orden = [], set(), []
    for it in api('/me/player/recently-played?limit=50').get('items', []):
        t = it.get('track') or {}
        ctx = (it.get('context') or {}).get('uri') or ''
        if ctx and ctx not in orden:
            orden.append(ctx)   # las listas y albumes, de lo ultimo que escuchaste para atras
        if t.get('id') and t['id'] not in vistos:
            vistos.add(t['id'])
            recientes.append({'id': t['id'], 'nombre': t['name'], 'artista': ', '.join(a['name'] for a in t.get('artists', [])),
                              'img': _img((t.get('album') or {}).get('images')), 'uri': t.get('uri'), 'seg': round((t.get('duration_ms') or 0) / 1000),
                              'img_grande': _img((t.get('album') or {}).get('images'), True)})
    listas = [_lista_corta(p) for p in api('/me/playlists?limit=50').get('items', []) if p]
    albumes = [_album_corto(x['album']) for x in api('/me/albums?limit=50').get('items', []) if x and x.get('album')]
    pos = lambda tipo, i: orden.index(f'spotify:{tipo}:{i}') if f'spotify:{tipo}:{i}' in orden else len(orden)
    for l in listas:
        l['reciente'] = pos('playlist', l['id'])
    for a in albumes:
        a['reciente'] = pos('album', a['id'])
    listas.sort(key=lambda l: l['reciente'])   # sort estable: las que no escuchaste hace poco quedan en su orden
    albumes.sort(key=lambda a: a['reciente'])
    sonando = None
    try:
        s = api('/me/player/currently-playing')
        t = s.get('item') or {}
        if t.get('id'):
            sonando = {'id': t['id'], 'nombre': t['name'], 'artista': ', '.join(a['name'] for a in t.get('artists', [])), 'sonando': s.get('is_playing')}
    except Exception:
        pass
    return {'usuario': _leer().get('usuario'), 'listas': listas, 'albumes': albumes, 'recientes': recientes[:20], 'sonando': sonando}
