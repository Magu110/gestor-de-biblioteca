"""Fusiones (22/12): crossovers entre juegos de tu biblioteca y que se puede mezclar con que.

Arma lo que muestra el panel del rayito:
  - fusiones: las de fusiones.json, con cada requisito comprobado en tu PC (instalado, de que tienda, si esta el
    archivo del Script Extender, si tenes Fabric) y un estado: lista, falta poco, en otra plataforma o sin el juego;
  - motores: tus juegos instalados agrupados por motor (motores.py), con lo que se puede pasar entre ellos, las
    herramientas para modearlos, y en gris los que tienen anti-trampas (con esos no se toca nada).
Los crossovers que ya existen en Nexus (nexus.cruce) se piden aparte, cuando se abre una tarjeta.
"""
import os, sys, json
import detector, motores, minecraft

ARCHIVO = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fusiones.json')
PLATAFORMA = 'windows' if sys.platform.startswith('win') else 'macos' if sys.platform == 'darwin' else 'linux'


def leer():
    try:
        return json.load(open(ARCHIVO, encoding='utf-8')).get('fusiones') or []
    except (OSError, ValueError):
        return []


def _hallar(ref, juegos):
    """El juego de tu biblioteca que corresponde a {nombre, steam}: por numero de Steam o por nombre."""
    if not ref:
        return None
    if ref.get('steam'):
        j = next((j for j in juegos if str(j.get('steam') or '') == str(ref['steam'])), None)
        if j:
            return j
    k = detector.normalizar(ref.get('nombre', '').split('(')[0])
    if not k:
        return None
    return next((j for j in juegos if detector.normalizar(j['nombre']) == k), None) \
        or next((j for j in juegos if k.startswith(detector.normalizar(j['nombre'])) and len(detector.normalizar(j['nombre'])) > 4), None)


def _fabric():
    try:
        return any(v.get('cargador') == 'Fabric' for v in minecraft.versiones())
    except Exception:
        return False


def _chequear(c, partes):
    """True, False o None (lo comprobas vos)."""
    j = partes.get(c.get('juego', 'anfitrion'))
    t = c.get('tipo')
    if t == 'manual':
        return None
    if t == 'fabric':
        return _fabric()
    if not j or not j.get('instalado'):
        return False
    if t == 'instalado':
        return True
    if t == 'tienda':
        return j.get('tienda') == c.get('tienda')
    if t == 'archivo':
        return motores.tiene(j.get('instalacion'), *c.get('archivos', []))
    return None


def _resumen(j):
    return {'id': j['id'], 'nombre': j['nombre'], 'instalado': j.get('instalado'), 'tienda': j.get('tienda')} if j else None


def panel(juegos):
    fus = []
    for f in leer():
        anf, inv = _hallar(f.get('anfitrion'), juegos), _hallar(f.get('invitado'), juegos)
        partes = {'anfitrion': anf, 'invitado': inv}
        chequeos = [{**{k: c.get(k) for k in ('t', 'enlace', 'tipo')}, 'ok': _chequear(c, partes)} for c in f.get('chequeos', [])]
        plat = f.get('plataforma') or []
        if plat and PLATAFORMA not in plat:
            estado = 'otra'
        elif not anf:
            estado = 'sin-juego'
        elif all(c['ok'] is not False for c in chequeos):
            estado = 'lista'
        else:
            estado = 'falta'
        fus.append({**{k: f.get(k) for k in ('id', 'titulo', 'url', 'nivel', 'como', 'nota', 'plataforma', 'verificado', 'video', 'requisitos')},
                    'anfitrion': {**f.get('anfitrion', {}), 'juego': _resumen(anf)},
                    'invitado': {**f.get('invitado', {}), 'juego': _resumen(inv)},
                    'chequeos': chequeos, 'estado': estado,
                    'faltan': sum(1 for c in chequeos if c['ok'] is False)})
    orden = {'lista': 0, 'falta': 1, 'sin-juego': 2, 'otra': 3}
    fus.sort(key=lambda f: (orden[f['estado']], f['faltan'], -(f.get('nivel') or 0)))

    grupos = {}
    for j in juegos:
        if not j.get('instalado'):
            continue
        m = motores.detectar(j.get('instalacion'), j.get('exe'), j['id'])
        if not m or not m['motor']:
            continue
        grupos.setdefault(m['motor'], []).append({'id': j['id'], 'nombre': j['nombre'], 'antitrampas': m['antitrampas'],
                                                  'en_linea': bool(j.get('solo_en_linea')), 'bits': m['bits']})
    mot = []
    for k, js in grupos.items():
        info = motores.MOTORES[k]
        js.sort(key=lambda x: (x['antitrampas'], x['nombre'].lower()))
        mot.append({'id': k, 'nombre': info['nombre'], 'mezcla': info['mezcla'],
                    'herramientas': [{'t': t, 'url': u} for t, u in info['herramientas']], 'juegos': js,
                    'mezclables': sum(1 for x in js if not x['antitrampas'])})
    mot.sort(key=lambda m: (-m['mezclables'], m['nombre']))
    return {'fusiones': fus, 'motores': mot, 'plataforma': PLATAFORMA}
