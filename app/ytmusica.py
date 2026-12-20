"""YouTube Music con tu cuenta: tus listas, albumes, me gusta y lo ultimo que escuchaste, y buscar.

Usa ytmusicapi (https://github.com/sigma67/ytmusicapi, MIT), que no es oficial: imita a la web de YouTube Music.
Va en app/vendor (requirements.txt; el instalador la trae puesta). Si no esta, Save Room anda igual y esta parte
avisa que falta.

Para entrar se pegan los encabezados de una pagina de music.youtube.com con la sesion abierta (ver la pagina):
quedan en datos/ytmusic.json, que es personal y no se sube. No se guarda la contraseña: es la sesion del navegador,
que dura hasta que salgas de tu cuenta en ese navegador.

El sonido sale del reproductor de YouTube de siempre: cada tema es un video con su id."""
import os, sys, json, time, threading
import detector

VENDOR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vendor')
if os.path.isdir(VENDOR) and VENDOR not in sys.path:
    sys.path.insert(0, VENDOR)

ARCH = os.path.join(detector.ADMIN, 'datos', 'ytmusic.json')
_lock = threading.Lock()
_memo = {'cliente': None, 'firma': None, 'datos': None, 't': 0}


def disponible():
    try:
        import ytmusicapi  # noqa: F401
        return True
    except ImportError:
        return False


def estado():
    return {'disponible': disponible(), 'conectado': os.path.isfile(ARCH)}


def _cliente(con_cuenta=True):
    from ytmusicapi import YTMusic
    if not con_cuenta:
        return YTMusic(language='es')
    try:
        firma = os.stat(ARCH).st_mtime_ns
    except OSError:
        raise PermissionError('YouTube Music no está conectado.')
    with _lock:
        if _memo['firma'] != firma:
            _memo.update(cliente=YTMusic(ARCH, language='es'), firma=firma, datos=None)
        return _memo['cliente']


def conectar(encabezados):
    """encabezados: el texto copiado del navegador (Copiar encabezados de solicitud, o Copiar como cURL)."""
    if not disponible():
        raise RuntimeError('Falta ytmusicapi: ver requirements.txt.')
    texto = str(encabezados or '').strip()
    if texto.lower().startswith('curl '):
        texto = _desde_curl(texto)
    if 'cookie' not in texto.lower():
        raise ValueError('En lo que pegaste no está la cookie: copiá los encabezados de una solicitud "browse" de music.youtube.com.')
    from ytmusicapi import setup
    os.makedirs(os.path.dirname(ARCH), exist_ok=True)
    tmp = ARCH + '.prueba'
    try:
        setup(filepath=tmp, headers_raw=texto)
        from ytmusicapi import YTMusic
        cuenta = YTMusic(tmp, language='es').get_account_info()
    except Exception as e:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise ValueError(f'YouTube Music no aceptó esa sesión ({e.__class__.__name__}). Volvé a copiar los encabezados con la sesión abierta.')
    os.replace(tmp, ARCH)
    _memo.update(firma=None, datos=None)
    return {**estado(), 'usuario': cuenta.get('accountName')}


def _desde_curl(texto):
    """De "Copiar como cURL (bash)" a lineas "clave: valor"."""
    import re, shlex
    try:
        partes = shlex.split(texto.replace('\\\n', ' '))
    except ValueError:
        partes = re.findall(r"-H '([^']*)'", texto)
        return '\n'.join(partes)
    lineas = []
    for i, p in enumerate(partes):
        if p in ('-H', '--header') and i + 1 < len(partes):
            lineas.append(partes[i + 1])
        elif p in ('-b', '--cookie') and i + 1 < len(partes):
            lineas.append('cookie: ' + partes[i + 1])
    return '\n'.join(lineas)


def salir():
    with _lock:
        if os.path.exists(ARCH):
            os.remove(ARCH)   # el archivo de la sesion, nada mas
        _memo.update(cliente=None, firma=None, datos=None)
    return estado()


# ---------- de lo que devuelve ytmusicapi a lo que usa la pagina ----------
def _img(thumbs, grande=False):
    t = sorted(thumbs or [], key=lambda x: x.get('width') or 0)
    if not t:
        return ''
    if grande:
        return t[-1].get('url', '')
    return next((x['url'] for x in t if (x.get('width') or 0) >= 120), t[-1].get('url', ''))


def _artistas(x):
    return ', '.join(a['name'] for a in (x.get('artists') or []) if a.get('name'))


def _tema(t, img=''):
    if not t.get('videoId'):
        return None
    seg = t.get('duration_seconds')
    if not seg and t.get('duration'):
        try:
            seg = sum(int(n) * 60 ** k for k, n in enumerate(reversed(str(t['duration']).split(':'))))
        except ValueError:
            seg = 0
    return {'titulo': t.get('title') or '', 'artista': _artistas(t), 'vid': t['videoId'], 'seg': seg or 0,
            'img': _img(t.get('thumbnails')) or img}


def _lista_corta(p):
    pid = p.get('playlistId') or p.get('browseId') or ''
    autor = p.get('author')
    de = f"{p['count']} temas" if p.get('count') else (autor[0].get('name', '') if isinstance(autor, list) and autor else str(autor or ''))
    return {'tipo': 'lista', 'id': pid[2:] if pid.startswith('VL') else pid, 'nombre': p.get('title') or 'Lista',
            'img': _img(p.get('thumbnails'), True), 'de': de}


def _album_corto(a):
    return {'tipo': 'album', 'id': a.get('browseId') or '', 'nombre': a.get('title') or 'Álbum', 'img': _img(a.get('thumbnails'), True),
            'de': _artistas(a) or a.get('year') or ''}


def datos(forzar=False):
    """Tu biblioteca: usuario, listas (con "Me gusta" primero), albumes y lo ultimo que escuchaste. Se recuerda 5 minutos."""
    yt = _cliente()
    if _memo['datos'] and not forzar and time.time() - _memo['t'] < 300:
        return _memo['datos']
    try:
        usuario = yt.get_account_info().get('accountName')
    except Exception:
        usuario = None
    listas = [_lista_corta(p) for p in yt.get_library_playlists(limit=60) or []]
    # "Me gusta" (LM) siempre primero
    listas.sort(key=lambda l: l['id'] != 'LM')
    try:
        albumes = [_album_corto(a) for a in yt.get_library_albums(limit=60) or []]
    except Exception:
        albumes = []
    try:
        recientes = [x for x in (_tema(t) for t in (yt.get_history() or [])[:40]) if x]
    except Exception:
        recientes = []
    d = {'usuario': usuario, 'listas': [l for l in listas if l['id']], 'albumes': [a for a in albumes if a['id']], 'recientes': recientes}
    _memo.update(datos=d, t=time.time())
    return d


def lista(pid):
    yt = _cliente(os.path.isfile(ARCH))
    p = yt.get_playlist(pid, limit=300)
    img = _img(p.get('thumbnails'), True)
    return {'nombre': p.get('title'), 'img': img, 'temas': [x for x in (_tema(t, img) for t in p.get('tracks') or []) if x]}


def album(bid):
    yt = _cliente(os.path.isfile(ARCH))
    a = yt.get_album(bid)
    img = _img(a.get('thumbnails'), True)
    temas = []
    for t in a.get('tracks') or []:
        x = _tema(t, img)
        if x:
            x['img'] = img   # en un album, todas con la tapa del album
            temas.append(x)
    return {'nombre': a.get('title'), 'img': img, 'de': _artistas(a), 'temas': temas}


def buscar(q):
    yt = _cliente(os.path.isfile(ARCH))
    r = yt.search(q, limit=20) or []
    temas = [x for x in (_tema(t) for t in r if t.get('resultType') in ('song', 'video')) if x][:12]
    albumes = [_album_corto(a) for a in r if a.get('resultType') == 'album' and a.get('browseId')][:8]
    listas = [_lista_corta(p) for p in r if p.get('resultType') == 'playlist'][:8]
    return {'temas': temas, 'albumes': albumes, 'listas': [l for l in listas if l['id']]}


# ---------- otra version del mismo tema (19/12) ----------
# Muchas canciones de discograficas no se dejan ver fuera de YouTube (error 101/150 del reproductor). YouTube Music
# casi siempre tiene dos versiones de cada tema: la "cancion" (audio oficial) y el video; si una esta bloqueada,
# la otra suele andar. Se busca por titulo y artista y solo se aceptan las que se llaman parecido.
def _limpio(t):
    import re, unicodedata
    t = unicodedata.normalize('NFKD', str(t or '').lower())
    t = ''.join(c for c in t if not unicodedata.combining(c))
    t = re.sub(r'[\(\[].*?[\)\]]', ' ', t)   # (Official Video), [Remastered]...
    t = re.sub(r'\b(official|oficial|video|audio|lyrics?|letra|hd|4k|remaster(ed)?|visualizer)\b', ' ', t)
    return ' '.join(re.sub(r'[^a-z0-9]+', ' ', t).split())


def alternativas(titulo, artista='', evitar=()):
    """Hasta 3 videoId del mismo tema que no esten en evitar: primero los que se llaman igual, de cancion y de video."""
    if not disponible() or not str(titulo or '').strip():
        return []
    base, art = _limpio(titulo), _limpio(artista.split(',')[0] if artista else '')
    if not base:
        return []
    yt = _cliente(os.path.isfile(ARCH))
    evitar = set(evitar)
    try:   # sin filtro: con filter='songs' y sin cuenta, YouTube Music a veces no devuelve nada
        r = yt.search(f'{titulo} {artista}'.strip(), limit=20) or []
    except Exception:
        return []
    mejores = {}   # tipo -> (puntaje, orden, vid)
    for i, t in enumerate(r):
        tipo, vid = t.get('resultType'), t.get('videoId')
        if tipo not in ('song', 'video') or not vid or vid in evitar:
            continue
        nom, quien = _limpio(t.get('title')), _limpio(_artistas(t))
        if not (nom == base or (len(base) >= 4 and (base in nom or nom in base))):
            continue
        if art and (art in quien or quien and quien in art):
            puntos = 3 if nom == base else 2   # del artista de verdad
        elif not art or art in nom:
            puntos = 1   # subido por otro (letra, karaoke...): solo si no hay nada mejor
        else:
            continue
        if puntos > mejores.get(tipo, (0,))[0]:
            mejores[tipo] = (puntos, i, vid)
    orden = sorted(mejores.values(), key=lambda x: (-x[0], x[1]))
    return [v for _, _, v in orden][:3]
