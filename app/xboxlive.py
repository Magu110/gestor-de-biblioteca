"""Tu historial de Xbox (juegos de la app de Xbox / Microsoft Store), con OpenXBL (xbl.io).

Hace falta tu clave de OpenXBL (se pega en el paso a paso de "Jugaste en" con Xbox elegida; queda en
datos/openxbl-clave.txt). Lo que devuelve Xbox se guarda en datos/xbox-historial.json y se vuelve a pedir
cada 6 horas como mucho (la cuenta gratis de OpenXBL da 150 pedidos por hora). detector.py solo lee ese archivo.

Por cada juego: nombre, pfn (el paquete de la Store), ultima vez, si es de Game Pass, logros e imagen.
Xbox no da los minutos jugados.
"""
import os, re, json, time, calendar, urllib.request
from detector import DATOS

ARCHIVO = os.path.join(DATOS, 'xbox-historial.json')
CADA = 6 * 3600
NO_SON_JUEGOS = ('launcher',)


def _fecha(s):
    try:
        return calendar.timegm(time.strptime((s or '')[:19], '%Y-%m-%dT%H:%M:%S'))
    except ValueError:
        return 0


def leer():
    """[{nombre, pfn, ultima_vez, game_pass, logros, imagen}] de lo ultimo que se bajo (sin internet)."""
    try:
        return json.load(open(ARCHIVO, encoding='utf-8')).get('juegos') or []
    except (OSError, ValueError):
        return []


def actualizar(clave, forzar=False):
    """Pide el historial a Xbox si hace falta. Devuelve True si cambio algo."""
    if not clave:
        return False
    try:
        if not forzar and time.time() - os.path.getmtime(ARCHIVO) < CADA:
            return False
    except OSError:
        pass
    req = urllib.request.Request('https://xbl.io/api/v2/player/titleHistory',
                                 headers={'X-Authorization': clave, 'Accept': 'application/json', 'User-Agent': 'SaveRoom/1.0'})
    with urllib.request.urlopen(req, timeout=90) as r:   # OpenXBL a veces tarda
        d = json.loads(r.read())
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
                       'imagen': (t.get('displayImage') or '').replace('http://', 'https://')})
    antes = leer()
    tmp = ARCHIVO + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump({'cuando': int(time.time()), 'juegos': juegos}, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ARCHIVO)
    return juegos != antes


if __name__ == '__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf-8')
    for j in leer():
        print(f"{j['nombre'][:50]:50} {time.strftime('%Y-%m-%d', time.localtime(j['ultima_vez']))} {'Game Pass' if j['game_pass'] else ''}")
