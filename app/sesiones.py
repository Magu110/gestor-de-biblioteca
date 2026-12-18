"""Sesiones de juego propias: mientras Save Room esta abierto (tambien minimizado junto al reloj), cada 30 segundos
mira que programas estan corriendo y si alguno esta adentro de la carpeta de un juego instalado, anota cuando empezo
y cuando termino. Asi hay horas para cualquier tienda (Xbox, Epic, GOG, juegos sueltos), no solo Steam.

No lee el disco: pide la lista de procesos a Windows (unos milisegundos). Las sesiones van a datos\\sesiones.json.
Las de menos de un minuto no cuentan (un launcher que abre y cierra, por ejemplo)."""
import os, json, time, threading
import plataforma

ADMIN = os.environ.get('SAVE_ROOM_DATOS') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARCHIVO = os.path.join(ADMIN, 'datos', 'sesiones.json')
INTERVALO = 30
MINIMO = 60
GUARDAR_CADA = 300   # con una sesion abierta, se guarda cada 5 minutos: si Save Room se cierra de golpe, se pierde poco

_lock = threading.Lock()
_activas = {}   # id del juego -> {'nombre', 'inicio', 'visto', 'pid'}
_memo = {'firma': None, 'totales': {}}
_despertador = threading.Event()   # la pagina puede pedir una mirada ya (al volver de jugar), sin esperar los 30 s


def despertar():
    _despertador.set()


def _leer():
    try:
        with open(ARCHIVO, encoding='utf-8') as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _escribir(d):
    os.makedirs(os.path.dirname(ARCHIVO), exist_ok=True)
    tmp = ARCHIVO + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False)
    os.replace(tmp, ARCHIVO)


def totales():
    """{id: {'minutos', 'ultima', 'sesiones'}} sumando las sesiones cerradas y las que estan en curso."""
    try:
        st = os.stat(ARCHIVO)
        firma = (st.st_mtime_ns, st.st_size)
    except OSError:
        firma = None
    if firma != _memo['firma']:
        t = {}
        for s in _leer().get('sesiones', []):
            x = t.setdefault(s['id'], {'minutos': 0, 'ultima': 0, 'sesiones': 0})
            x['minutos'] += max(0, s['fin'] - s['inicio']) // 60
            x['ultima'] = max(x['ultima'], s['fin'])
            x['sesiones'] += 1
        _memo.update(firma=firma, totales=t)
    res = {k: dict(v) for k, v in _memo['totales'].items()}
    with _lock:
        for jid, a in _activas.items():
            x = res.setdefault(jid, {'minutos': 0, 'ultima': 0, 'sesiones': 0})
            x['minutos'] += max(0, a['visto'] - a['inicio']) // 60
            x['ultima'] = max(x['ultima'], a['visto'])
    return res


def jugando():
    """[{id, nombre, desde}] de los juegos abiertos ahora."""
    with _lock:
        return [{'id': k, 'nombre': a['nombre'], 'desde': a['inicio']} for k, a in _activas.items()]


def _cerrar(jid, a, fin):
    """Pasa una sesion a la lista de cerradas. Devuelve los minutos, o 0 si fue muy corta."""
    d = _leer()
    d['abiertas'] = {k: v for k, v in (d.get('abiertas') or {}).items() if k != jid}
    dur = fin - a['inicio']
    if dur >= MINIMO:
        d.setdefault('sesiones', []).append({'id': jid, 'nombre': a['nombre'], 'inicio': int(a['inicio']), 'fin': int(fin)})
    _escribir(d)
    return int(dur // 60) if dur >= MINIMO else 0


def _guardar_abiertas():
    d = _leer()
    with _lock:
        d['abiertas'] = {k: {'nombre': a['nombre'], 'inicio': int(a['inicio']), 'visto': int(a['visto'])} for k, a in _activas.items()}
    _escribir(d)


def _en_que_juego(ruta, carpetas):
    """El juego cuya carpeta contiene ese .exe (la mas larga gana: una carpeta adentro de otra)."""
    r = os.path.normcase(ruta)
    mejor = None
    for jid, c in carpetas:
        if r.startswith(c + os.sep) and (not mejor or len(c) > len(mejor[1])):
            mejor = (jid, c)
    return mejor[0] if mejor else None


def vigilar(lista_juegos, al_empezar=None, al_terminar=None, cada_vuelta=None, log=None):
    """Hilo que no termina. lista_juegos() devuelve los juegos (con 'id', 'nombre', 'instalado', 'instalacion')."""
    # si Save Room se cerro con una sesion abierta, se cierra con la ultima vez que se la vio
    d = _leer()
    for jid, a in (d.get('abiertas') or {}).items():
        _cerrar(jid, {'nombre': a.get('nombre', jid), 'inicio': a.get('inicio', 0)}, a.get('visto', a.get('inicio', 0)))
    ultimo_guardado = time.time()
    while True:
        try:
            juegos = {j['id']: j for j in lista_juegos() if j.get('instalado') and j.get('instalacion')}
            carpetas = [(jid, os.path.normcase(os.path.normpath(j['instalacion']))) for jid, j in juegos.items()]
            ahora = time.time()
            corriendo = {}
            for pid, ruta in plataforma.procesos_con_ruta().items():
                jid = _en_que_juego(ruta, carpetas)
                if jid and jid not in corriendo:
                    corriendo[jid] = pid
            empezaron, terminaron = [], []
            with _lock:
                for jid, pid in corriendo.items():
                    if jid in _activas:
                        _activas[jid]['visto'] = ahora
                    else:
                        _activas[jid] = {'nombre': juegos[jid]['nombre'], 'inicio': ahora, 'visto': ahora, 'pid': pid}
                        empezaron.append(jid)
                for jid in [k for k in _activas if k not in corriendo]:
                    terminaron.append((jid, _activas.pop(jid)))
            for jid in empezaron:
                _guardar_abiertas()
                if al_empezar:
                    al_empezar(juegos[jid])
            for jid, a in terminaron:
                minutos = _cerrar(jid, a, a['visto'])
                if al_terminar:
                    al_terminar(juegos.get(jid) or {'id': jid, 'nombre': a['nombre']}, minutos)
            if _activas and ahora - ultimo_guardado > GUARDAR_CADA:
                _guardar_abiertas()
                ultimo_guardado = ahora
            if cada_vuelta:
                cada_vuelta()
        except Exception as e:
            if log:
                log(f'sesiones: {e!r}')
        _despertador.wait(INTERVALO)
        _despertador.clear()
