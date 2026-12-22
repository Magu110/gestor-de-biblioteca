"""Tu historial de Xbox (juegos de la app de Xbox / Microsoft Store), con OpenXBL (xbl.io).

Hace falta tu clave de OpenXBL (se pega en el paso a paso de "Jugaste en" con Xbox elegida; queda en
datos/openxbl-clave.txt). Lo que devuelve Xbox se guarda en datos/xbox-historial.json y se vuelve a pedir
cada 6 horas como mucho (la cuenta gratis de OpenXBL da 150 pedidos por hora). detector.py solo lee ese archivo.

Por cada juego: nombre, pfn (el paquete de la Store), ultima vez, si es de Game Pass, logros, imagen y minutos jugados.
Los minutos van en otro pedido por juego (achievements/stats, la estadistica MinutesPlayed): se piden solo los
juegos nuevos o que jugaste desde la ultima vez, y como mucho MAX_MINUTOS por pasada.
"""
import os, re, json, time, calendar, urllib.request
from detector import DATOS

ARCHIVO = os.path.join(DATOS, 'xbox-historial.json')
CADA = 6 * 3600
NO_SON_JUEGOS = ('launcher',)
MAX_MINUTOS = 40


def _fecha(s):
    try:
        return calendar.timegm(time.strptime((s or '')[:19], '%Y-%m-%dT%H:%M:%S'))
    except ValueError:
        return 0


def leer():
    """[{nombre, pfn, ultima_vez, game_pass, logros, imagen, titulo, minutos}] de lo ultimo que se bajo (sin internet)."""
    try:
        return json.load(open(ARCHIVO, encoding='utf-8')).get('juegos') or []
    except (OSError, ValueError):
        return []


def _pedir(clave, ruta):
    req = urllib.request.Request('https://xbl.io/api/v2/' + ruta,
                                 headers={'X-Authorization': clave, 'Accept': 'application/json', 'User-Agent': 'SaveRoom/1.0'})
    with urllib.request.urlopen(req, timeout=90) as r:   # OpenXBL a veces tarda
        return json.loads(r.read())


def _minutos(clave, titulo):
    """Los minutos que Xbox anoto para ese juego (0 si el juego no los anota)."""
    d = _pedir(clave, 'achievements/stats/' + titulo)
    for lista in (d.get('content') or d).get('statlistscollection') or []:
        for s in lista.get('stats') or []:
            if s.get('name') == 'MinutesPlayed':
                try:
                    return int(s.get('value') or 0)
                except ValueError:
                    return 0
    return 0


def actualizar(clave, forzar=False):
    """Pide el historial a Xbox si hace falta. Devuelve True si cambio algo."""
    if not clave:
        return False
    try:
        if not forzar and time.time() - os.path.getmtime(ARCHIVO) < CADA:
            return False
    except OSError:
        pass
    d = _pedir(clave, 'player/titleHistory')
    titulos = (d.get('content') or d).get('titles') or []
    juegos = []
    for t in titulos:
        nombre = re.sub(r'\s*(\((PC|Game Preview|Windows)\)|-\s*Windows)\s*$', '', (t.get('name') or '').strip())
        disp = t.get('devices') or []
        if t.get('type') != 'Game' or not nombre or any(x in nombre.lower() for x in NO_SON_JUEGOS) or not ({'PC', 'Win32'} & set(disp)):
            continue
        a = t.get('achievement') or {}
        juegos.append({'nombre': nombre, 'pfn': t.get('pfn') or '', 'ultima_vez': _fecha((t.get('titleHistory') or {}).get('lastTimePlayed')),
                       'game_pass': bool((t.get('gamePass') or {}).get('isGamePass')), 'logros': a.get('currentAchievements') or 0,
                       'imagen': (t.get('displayImage') or '').replace('http://', 'https://'), 'titulo': str(t.get('titleId') or '')})
    antes = leer()
    viejos = {x.get('titulo'): x for x in antes if x.get('titulo')}
    pedidos = 0
    for j in juegos:
        v = viejos.get(j['titulo'])
        if v and 'minutos' in v and v.get('ultima_vez') == j['ultima_vez']:
            j['minutos'] = v['minutos']   # no lo jugaste desde la ultima vez: no hace falta pedirlo
        elif j['titulo'] and pedidos < MAX_MINUTOS:
            pedidos += 1
            try:
                j['minutos'] = _minutos(clave, j['titulo'])
            except Exception:   # sin internet, limite de pedidos o algo raro: queda lo de antes y se reintenta la proxima
                if v and 'minutos' in v:
                    j['minutos'] = v['minutos']
        elif v and 'minutos' in v:
            j['minutos'] = v['minutos']
    tmp = ARCHIVO + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump({'cuando': int(time.time()), 'juegos': juegos}, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ARCHIVO)
    return juegos != antes


if __name__ == '__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf-8')
    for j in leer():
        print(f"{j['nombre'][:50]:50} {time.strftime('%Y-%m-%d', time.localtime(j['ultima_vez']))} {j.get('minutos', '?'):>6} min {'Game Pass' if j['game_pass'] else ''}")
