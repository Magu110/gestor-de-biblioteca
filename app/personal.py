"""Lo personal de cada juego: tu opinion con estrellas, los ajustes que podes cambiar a mano
y las capturas de pantalla para la pestaña Capturas.

- opiniones.json (en la carpeta del proyecto, NO en datos\\ porque eso es cache): {id: {texto, estrellas, fecha}}
- ajustes.json   (en la carpeta del proyecto): numeros que se pueden cambiar a mano, ver "_ayuda" adentro."""
import os, json, time, threading
import detector

ARCH_OPINIONES = os.path.join(detector.ADMIN, 'opiniones.json')
ARCH_AJUSTES = os.path.join(detector.ADMIN, 'ajustes.json')
AJUSTES_BASE = {
    '_ayuda': {
        'opinionCorta': 'Hasta cuantos caracteres una opinion se considera corta. Las cortas aparecen tambien '
                        'arriba en la ficha, debajo del nombre del juego; las largas, solo en la pestaña Opinion.',
        'estrellas': 'Cuantas estrellas tiene la calificacion.',
        'capturasVistaPrevia': 'Cuantas capturas (elegidas al azar) se muestran en la pestaña Capturas.',
        'cuentaSteam': 'Numero de tu cuenta de Steam (la carpeta de Steam\\userdata). Las horas y fechas salen solo de esa cuenta, '
                       'para no mezclar los juegos de otras personas de la familia de Steam. 0 = la que tiene la sesion iniciada.',
        'respaldoAntesDeJugarDias': 'Al tocar Jugar, si el ultimo respaldo de las partidas tiene mas de estos dias, se hace uno '
                                    'antes de abrir el juego. Un numero muy grande (por ejemplo 9999) lo apaga.',
        'respaldoAlCerrarMinutos': 'Al cerrar un juego despues de jugar al menos estos minutos, se hace un respaldo de sus partidas. '
                                   'Un numero muy grande (por ejemplo 9999) lo apaga.',
        'respaldosAutomaticos': 'Cuantos respaldos automaticos (antes de jugar y al cerrar) se guardan por juego. Los mas viejos van '
                                'a la Papelera. Los que hiciste a mano no se borran nunca.',
        'respaldoModo': 'Cuando se respaldan solas las partidas. 4 = uno solo: cada vez que cerras un juego se pisa el mismo '
                        'respaldo (ocupa lo minimo). 1 = moderado: al cerrar, como mucho uno por dia y por juego. '
                        '2 = cada vez que cerras un juego. 3 = apagado (solo a mano). Salvo apagado, no se respalda si la partida '
                        'no cambio desde el ultimo respaldo, ni si las partidas pesan mas de 500 MB (te avisa una vez).',
        'copiaDrive': '1 = cada respaldo de partidas se copia tambien a Google Drive (Mi unidad\\Save Room\\Respaldos). '
                      '0 = no. Necesita Google Drive para computadoras instalado.',
    },
    'opinionCorta': 140,
    'estrellas': 7,
    'capturasVistaPrevia': 5,
    'cuentaSteam': 0,
    'respaldoAntesDeJugarDias': 7,
    'respaldoAlCerrarMinutos': 5,
    'respaldosAutomaticos': 5,
    'copiaDrive': 0,
    'respaldoModo': 1,
}
IMAGENES = ('.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp')
VIDEOS = ('.mp4', '.webm', '.mkv', '.mov')
_lock = threading.Lock()


def _leer(ruta, defecto):
    try:
        with open(ruta, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir(ruta, datos):
    tmp = ruta + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
    os.replace(tmp, ruta)


# ---------- ajustes ----------
def ajustes():
    a = _leer(ARCH_AJUSTES, None)
    if not isinstance(a, dict):
        _escribir(ARCH_AJUSTES, AJUSTES_BASE)   # la primera vez lo crea, para que se pueda editar a mano
        a = {}
    elif 'respaldoModo' not in a:
        # 22/12: ajustes.json de antes del modo de respaldos. Si los automaticos seguian en el 10 de antes (nunca los
        # cambiaste), pasan a los 5 nuevos; se agrega el modo moderado. Una sola vez
        with _lock:
            if a.get('respaldosAutomaticos') == 10:
                a['respaldosAutomaticos'] = 5
            a['respaldoModo'] = 1
            if isinstance(a.get('_ayuda'), dict):
                a['_ayuda'] = AJUSTES_BASE['_ayuda']
            _escribir(ARCH_AJUSTES, a)
    r = {k: v for k, v in AJUSTES_BASE.items() if k != '_ayuda'}
    for k in r:
        if isinstance(a.get(k), int) and a[k] > 0:
            r[k] = a[k]
    return r


# ---------- opiniones ----------
def guardar_ajuste(clave, valor):
    """Cambia un ajuste en ajustes.json sin tocar los demas (ni la ayuda)."""
    if clave not in AJUSTES_BASE or clave == '_ayuda':
        raise ValueError('Ese ajuste no existe.')
    with _lock:
        a = _leer(ARCH_AJUSTES, None)
        if not isinstance(a, dict):
            a = dict(AJUSTES_BASE)
        a[clave] = valor
        _escribir(ARCH_AJUSTES, a)


def opiniones():
    o = _leer(ARCH_OPINIONES, {})
    return o if isinstance(o, dict) else {}


def guardar_opinion(jid, texto, estrellas):
    maximo = ajustes()['estrellas']
    texto = str(texto or '').strip().replace('\r\n', '\n')
    if len(texto) > 5000:
        raise ValueError('La opinión es muy larga (máximo 5000 caracteres).')
    try:
        estrellas = int(estrellas or 0)
    except (TypeError, ValueError):
        raise ValueError('Las estrellas tienen que ser un número.')
    if not 0 <= estrellas <= maximo:
        raise ValueError(f'Las estrellas van de 0 a {maximo}.')
    with _lock:
        o = opiniones()
        if not texto and not estrellas:
            o.pop(jid, None)
            nueva = None
        else:
            nueva = {'texto': texto, 'estrellas': estrellas, 'fecha': int(time.time())}
            o[jid] = nueva
        _escribir(ARCH_OPINIONES, o)
    return nueva


# ---------- estado de cada juego: para jugar, en curso, terminado o lo dejaste ----------
ARCH_ESTADOS = os.path.join(detector.ADMIN, 'estados.json')   # {id: {estado, fecha}}, junto a opiniones.json
ESTADOS = ('pendiente', 'en-curso', 'terminado', 'abandonado')


def estados():
    e = _leer(ARCH_ESTADOS, {})
    return e if isinstance(e, dict) else {}


def guardar_estado(jid, estado):
    """estado vacio lo saca. Devuelve el nuevo, o None."""
    if estado and estado not in ESTADOS:
        raise ValueError('Ese estado no existe.')
    with _lock:
        e = estados()
        if estado:
            e[jid] = {'estado': estado, 'fecha': int(time.time())}
        else:
            e.pop(jid, None)
        _escribir(ARCH_ESTADOS, e)
    return e.get(jid)


# ---------- capturas ----------
_cache_capturas = {}   # jid -> (momento, resultado): la lista se arma de nuevo como mucho cada 60 s


def capturas(j):
    """Lista de capturas del juego, de la mas nueva a la mas vieja. Solo lee nombres y fechas
    (como abrir la carpeta en el Explorador): no abre ni mide las imagenes."""
    c = _cache_capturas.get(j['id'])
    if c and time.time() - c[0] < 60:
        return c[1]
    vistos, imgs, lista_videos = set(), [], []
    for base in j.get('capturas') or []:
        # una carpeta, o un archivo suelto (los de Xbox Game Bar y videos anotados a mano)
        recorrido = [(os.path.dirname(base), [], [os.path.basename(base)])] if os.path.isfile(base) else os.walk(base)
        for raiz, carpetas, archivos in recorrido:
            carpetas[:] = [d for d in carpetas if d.lower() != 'thumbnails']   # miniaturas de Steam: repetidas y chicas
            for a in archivos:
                ext = os.path.splitext(a)[1].lower()
                p = os.path.join(raiz, a)
                if ext in VIDEOS:
                    if os.path.normcase(p) not in vistos:
                        vistos.add(os.path.normcase(p))
                        try:
                            st = os.stat(p)
                            lista_videos.append({'ruta': p, 'fecha': int(st.st_mtime), 'bytes': st.st_size})
                        except OSError:
                            pass
                    continue
                if ext not in IMAGENES:
                    continue
                clave = os.path.normcase(p)
                if clave in vistos:
                    continue
                vistos.add(clave)
                try:
                    st = os.stat(p)
                except OSError:
                    continue
                imgs.append({'ruta': p, 'fecha': int(st.st_mtime), 'bytes': st.st_size})
    imgs.sort(key=lambda x: (x['fecha'], x['ruta']), reverse=True)   # con el nombre de desempate: si no, las del mismo segundo cambian de orden
    hub = os.path.join(detector.CAPTURAS_JUEGOS, j['nombre'])
    carpeta = hub if os.path.isdir(hub) else ((j.get('capturas') or [None])[0])
    lista_videos.sort(key=lambda x: (x['fecha'], x['ruta']), reverse=True)
    r = {'imagenes': imgs, 'total': len(imgs), 'videos': len(lista_videos), 'lista_videos': lista_videos, 'carpeta': carpeta}
    _cache_capturas[j['id']] = (time.time(), r)
    return r


def resumen_capturas(j):
    c = capturas(j)
    n = ajustes()['capturasVistaPrevia']
    # todas (solo ruta y fecha, hasta 3000): la pagina elige cuales mostrar, al azar, y puede mezclar de nuevo
    return {'total': c['total'], 'videos': c['videos'], 'carpeta': c['carpeta'], 'muestra': n,
            'lista_videos': [{'n': i, 'ruta': x['ruta'], 'fecha': x['fecha'], 'bytes': x['bytes']} for i, x in enumerate(c['lista_videos'][:60])],
            'todas': [{'n': i, 'ruta': x['ruta'], 'fecha': x['fecha']} for i, x in enumerate(c['imagenes'][:3000])]}


# ---------- 16/12: horas por dia (para "Tus numeros": horas por mes) ----------
# Steam y los demas solo dicen el total de horas: se guarda una foto por dia de esos totales y la diferencia
# entre fotos da lo jugado en cada mes. Arranca a contar desde el dia que se agrego.
ARCH_HORAS = os.path.join(detector.ADMIN, 'datos', 'horas-por-dia.json')


def anotar_horas(lista):
    hoy = time.strftime('%Y-%m-%d')
    h = _leer(ARCH_HORAS, {})
    if not isinstance(h, dict):
        h = {}
    foto = {j['id']: int(j['minutos']) for j in lista if j.get('minutos')}
    if h.get(hoy) == foto:
        return
    h[hoy] = foto
    os.makedirs(os.path.dirname(ARCH_HORAS), exist_ok=True)
    _escribir(ARCH_HORAS, h)


def horas_por_mes():
    """[{'mes': 'AAAA-MM', 'minutos': n, 'juegos': {id: n}}], solo los meses con una foto anterior para comparar.
    Se compara foto con foto (dia a dia): un juego que aparece por primera vez arranca en cero (sus horas de antes no
    son de este mes, 20/12: al sumar la biblioteca de Epic entraban de golpe), y un salto imposible (mas de 16 horas
    por dia entre dos fotos) es un cambio de fuente de las horas, no horas jugadas."""
    h = _leer(ARCH_HORAS, {})
    if not isinstance(h, dict) or len(h) < 2:
        return []
    dias = sorted(h)
    por_mes, previo, dia_previo = {}, dict(h[dias[0]]), dias[0]
    for d in dias[1:]:
        foto = h[d]
        try:
            entre = max(1, (time.mktime(time.strptime(d, '%Y-%m-%d')) - time.mktime(time.strptime(dia_previo, '%Y-%m-%d'))) / 86400)
        except ValueError:
            entre = 1
        mes = por_mes.setdefault(d[:7], {})
        for k, v in foto.items():
            if k in previo:
                delta = v - previo[k]
                if 0 < delta <= entre * 16 * 60:
                    mes[k] = mes.get(k, 0) + delta
            previo[k] = v
        dia_previo = d
    return [{'mes': m, 'minutos': sum(j.values()), 'juegos': j} for m, j in sorted(por_mes.items())]
