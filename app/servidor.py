"""Administrador de juegos: servidor local (solo responde en esta PC) que sirve la pagina y hace
las acciones (abrir juegos y carpetas, respaldar, activar/desactivar mods).

Se abre con "Abrir administrador de juegos" (pythonw, sin ventana negra). Se apaga solo unos
minutos despues de cerrar la pagina."""
import os, re, sys, tempfile, json, time, gzip, hashlib, secrets, threading, subprocess, shutil, zipfile, traceback, mimetypes, urllib.parse, urllib.request, html, webbrowser, zlib, email.utils
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import sesiones, espacio, datos_personales, ytmusica, xboxlive
import detector, steam, mods, minecraft, respaldos, personal, arte, musica, modrinth, fondos, youtube, spotify, plataforma
import fusiones, nexus, motores, instalar_mods, vortex

PUERTO = 47820
WEB = os.path.join(AQUI, 'web')
TOKEN = secrets.token_urlsafe(24)
ARMAR = os.path.join(respaldos.U, 'Atención del dispositivo', 'Personalización del dispositivo', 'Iconización', 'Scripts', 'armar-juegos.ps1')
LOG = os.path.join(detector.DATOS, 'servidor.log')

_estado = {'juegos': [], 't': 0, 'midiendo': False, 'sugerencias': []}
_lock = threading.Lock()
_ultimo_latido = [time.time()]
_hubo_pagina = [False]
_adios = [0.0]


def log(msg):
    os.makedirs(detector.DATOS, exist_ok=True)
    try:   # si pasa de 256 KB se guarda como servidor.log.1 (pisa el anterior) y se empieza otro
        if os.path.getsize(LOG) > 256 * 1024:
            os.replace(LOG, LOG + '.1')
    except OSError:
        pass
    with open(LOG, 'a', encoding='utf-8') as f:
        f.write(time.strftime('%Y-%m-%d %H:%M:%S ') + msg + '\n')


# ---------- estado ----------
ESPERA_MEDIR = 8   # segundos: al abrir, primero la pagina, la musica y las portadas; despues se mide


def _medir_fondo(lista):
    try:
        # por detras y sin apuro: prioridad baja (tambien de disco) y pausas cortas. Lo pesado es la primera vez en
        # una PC nueva (carpetas de Xbox, GOG y juegos sueltos); despues queda guardado 24 h en cache-tamanos.json
        plataforma.prioridad_baja()
        detector.SUAVE.si = True
        time.sleep(ESPERA_MEDIR)
        for j in lista:
            detector.completar_tamanos(j)
        detector._guardar_cache()
    except Exception:
        log(traceback.format_exc())
    finally:
        _estado['midiendo'] = False


def _renovar_fondo():
    try:
        juegos(refrescar=True)
    except Exception:
        log(traceback.format_exc())
    finally:
        _estado['renovando'] = False


def juegos(refrescar=False):
    # pasados los 2 minutos, se devuelve la lista que hay y se renueva por detras (sin frenar el pedido);
    # con t en 0 (portadas nuevas) o refrescar, se renueva en el momento como siempre
    if not refrescar and _estado['juegos'] and _estado['t'] and time.time() - _estado['t'] > 120:
        if not _estado.get('renovando'):
            _estado['renovando'] = True
            threading.Thread(target=_renovar_fondo, daemon=True).start()
        return _estado['juegos']
    with _lock:
        if refrescar or not _estado['juegos'] or time.time() - _estado['t'] > 120:
            lista = vortex.marcar(detector.detectar())
            # lo ya medido (cache) se completa al instante; lo demas, en segundo plano
            pendientes = []
            for j in lista:
                listo = True
                for r in ([j['instalacion']] + j.get('peso_extra', []) if j['instalado'] and not j['bytes'] and j['instalacion'] else []) + j['partidas'] + ([j['restos']] if j.get('restos') else []):
                    if not detector.medida_cacheada(r, 24 * 3600):
                        listo = False
                if listo:
                    detector.completar_tamanos(j)
                else:
                    pendientes.append(j)
            _estado.update(juegos=lista, t=time.time())
            try:
                personal.anotar_horas(lista)
            except Exception as e:
                log(f'horas por dia: {e}')
            try:
                sug = detector.sugerencias(lista)
                for s in [s for s in sug if s.get('seguro')]:   # con archivos de partida de verdad: se suma sola
                    detector.agregar_partida(s['nombre'], s['ruta'])
                    respaldos.anotar(s['nombre'], 'partidas', f"carpeta sumada sola: {s['ruta']}")
                    _estado.setdefault('partidas_solas', []).append({'nombre': s['nombre'], 'ruta': s['ruta']})
                _estado['sugerencias'] = [s for s in sug if not s.get('seguro')]
            except Exception:
                _estado['sugerencias'] = []
            if pendientes and not _estado['midiendo']:
                _estado['midiendo'] = True
                threading.Thread(target=_medir_fondo, args=(pendientes,), daemon=True).start()
            try:
                revisar_supercarpeta(lista)
            except Exception:
                log(traceback.format_exc())
            if not _estado.get('arte_buscado'):   # una vez por arranque: baja de Steam las portadas que falten
                _estado['arte_buscado'] = True
                threading.Thread(target=_bajar_arte, args=(lista,), daemon=True).start()
        return _estado['juegos']


def _bajar_arte(lista):
    try:   # el historial de Xbox (si hay clave de OpenXBL): si trae algo nuevo, se rehace la lista antes de bajar portadas
        if xboxlive.actualizar(openxbl_clave()):
            lista = detector.detectar()
            _estado['t'] = 0
    except Exception as e:
        log(f'historial de Xbox: {e}')
    try:
        if arte.completar(lista):
            _estado['t'] = 0   # la proxima vez que la pagina pida la lista, ya trae las portadas nuevas
    except Exception:
        log(traceback.format_exc())


# ---------- la supercarpeta MaguFiles\Juegos se rehace sola cuando cambia la lista ----------
HUELLA = os.path.join(detector.DATOS, 'supercarpeta.json')
_super = {'trabajando': False, 'aviso': None}


def _lista_nombres(n):
    return n[0] if len(n) == 1 else ', '.join(n[:-1]) + ' y ' + n[-1]


def revisar_supercarpeta(lista):
    """Compara las carpetas de cada juego con las de la ultima vez. Si algo cambio (juego instalado o
    desinstalado, partidas, mods o capturas nuevas), rehace los accesos directos en segundo plano.
    Si no cambio nada, no toca el disco."""
    if not os.path.isfile(ARMAR):   # la supercarpeta es de esta PC (scripts de Iconizacion): en otra no hay
        return
    datos = detector.datos_supercarpeta(lista)
    huella = hashlib.sha1(json.dumps(datos, sort_keys=True, ensure_ascii=False).encode('utf-8')).hexdigest()
    nombres = [d['nombre'] for d in datos if any(d[k] for k in d if k != 'nombre')]
    try:
        with open(HUELLA, encoding='utf-8') as f:
            previa = json.load(f)
    except (OSError, ValueError):
        previa = None

    def guardar():
        os.makedirs(detector.DATOS, exist_ok=True)
        with open(HUELLA, 'w', encoding='utf-8') as f:
            json.dump({'huella': huella, 'nombres': nombres}, f, ensure_ascii=False)

    if previa and previa.get('huella') == huella:
        return
    if previa is None:   # primera vez: la supercarpeta ya estaba armada, solo se anota como esta
        guardar()
        return
    if _super['trabajando']:
        return
    _super['trabajando'] = True

    def tarea():
        try:
            armar_supercarpeta()
            guardar()
            nuevos = sorted(set(nombres) - set(previa.get('nombres', [])))
            idos = sorted(set(previa.get('nombres', [])) - set(nombres))
            partes = []
            if nuevos:
                partes.append(('se sumó ' if len(nuevos) == 1 else 'se sumaron ') + _lista_nombres(nuevos))
            if idos:
                partes.append(('se quitó ' if len(idos) == 1 else 'se quitaron ') + _lista_nombres(idos))
            _super['aviso'] = ('Accesos directos de MaguFiles\\Juegos al día: ' + '; '.join(partes) + '.') if partes \
                else 'Accesos directos de MaguFiles\\Juegos al día.'
            respaldos.anotar('(todos)', 'supercarpeta al día', '; '.join(partes) or 'cambiaron carpetas de partidas, mods o capturas')
        except Exception:
            log(traceback.format_exc())
        finally:
            _super['trabajando'] = False
    threading.Thread(target=tarea, daemon=True).start()


_DESCRIPCIONES = os.path.join(detector.DATOS, 'descripciones.json')
_OPENXBL = os.path.join(detector.DATOS, 'openxbl-clave.txt')   # la clave de OpenXBL: solo en esta PC (datos/ no se sube)


_replay = {'hay': None, 'cuando': 0}


def replay_publico():
    """Si tu Steam Replay de algun año ya es publico (Steam lo devuelve sin sesion). Se pregunta una vez por hora."""
    if _replay['hay'] is not None and time.time() - _replay['cuando'] < 3600:
        return {'hay': _replay['hay']}
    cuenta = steam.cuenta_principal()
    hay = False
    if cuenta:
        sid = str(76561197960265728 + int(cuenta))
        for anio in range(2022, time.localtime().tm_year + 1):
            try:
                u = f'https://api.steampowered.com/ISaleFeatureService/GetUserYearInReview/v1/?steamid={sid}&year={anio}'
                with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'SaveRoom/1.0'}), timeout=15) as r:
                    if json.loads(r.read()).get('response'):
                        hay = True
                        break
            except Exception:
                return {'hay': False}   # sin internet: no se guarda, se prueba la proxima
    _replay.update(hay=hay, cuando=time.time())
    return {'hay': hay}


def openxbl_clave():
    try:
        return open(_OPENXBL, encoding='utf-8').read().strip()
    except OSError:
        return ''


def openxbl_guardar(clave):
    """Prueba la clave con OpenXBL (tu cuenta de Xbox) y, si anda, la guarda. Devuelve tu gamertag."""
    clave = (clave or '').strip()
    if not re.fullmatch(r'[\w-]{16,128}', clave):
        raise ValueError('Eso no parece una clave de OpenXBL: copiala entera desde xbl.io → API Keys.')
    try:
        req = urllib.request.Request('https://xbl.io/api/v2/account', headers={'X-Authorization': clave, 'Accept': 'application/json', 'User-Agent': 'SaveRoom/1.0'})
        with urllib.request.urlopen(req, timeout=20) as r:
            d = json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise ValueError('OpenXBL no aceptó esa clave. Fijate de copiarla entera, sin espacios.' if e.code in (401, 403) else f'OpenXBL respondió con un error ({e.code}). Probá en un rato.')
    except OSError:
        raise ValueError('No se pudo hablar con OpenXBL: hace falta internet.')
    gamertag = ''
    try:
        ajustes = d['profileUsers'][0]['settings']
        gamertag = next((x['value'] for x in ajustes if x.get('id') == 'Gamertag'), '')
    except (KeyError, IndexError, TypeError):
        pass
    with open(_OPENXBL, 'w', encoding='utf-8') as f:
        f.write(clave)
    return {'ok': True, 'gamertag': gamertag}


def descripcion(jid):
    """La descripcion corta del juego, de la tienda de Steam (en castellano), por su numero de Steam o el de su arte.
    Se guarda en datos/descripciones.json: se pide a internet una sola vez por juego."""
    j = buscar(jid)
    appid = next((str(x) for x in (j.get('steam'), j.get('arte_id')) if x and str(x).isdigit()), None)
    if not appid:
        return {'texto': '', 'fuente': ''}
    try:
        guardadas = json.load(open(_DESCRIPCIONES, encoding='utf-8'))
    except (OSError, ValueError):
        guardadas = {}
    if appid not in guardadas:
        try:
            u = f'https://store.steampowered.com/api/appdetails?appids={appid}&l=spanish&filters=basic'
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'SaveRoom/1.0'}), timeout=15) as r:
                d = (json.loads(r.read()).get(appid) or {}).get('data') or {}
        except Exception:
            return {'texto': '', 'fuente': ''}   # sin internet: no se guarda, se prueba la proxima
        guardadas[appid] = html.unescape(re.sub(r'<[^>]+>', '', d.get('short_description') or '')).strip()
        try:
            with open(_DESCRIPCIONES, 'w', encoding='utf-8') as f:
                json.dump(guardadas, f, ensure_ascii=False, indent=1)
        except OSError:
            pass
    return {'texto': guardadas[appid], 'fuente': 'Steam' if guardadas[appid] else ''}


def buscar(jid):
    for j in juegos():
        if j['id'] == jid:
            return j
    raise LookupError('No encontré ese juego. Tocá Actualizar.')


# ---------- el widget de la Xbox Game Bar (22/12) ----------
# El widget (proyecto gamebar/) no tiene el token: usa /widget/*, que piden el encabezado X-Save-Room-Widget (una pagina
# web no puede mandarlo sin permiso de CORS, que aca no se da). Lo que suena lo sabe la pagina, no el servidor: la
# pagina manda su estado a /api/widget/estado y en la respuesta recibe las ordenes que dejo el widget.
_widget = {'estado': None, 'cuando': 0, 'visto': 0, 'ordenes': []}
_widget_lock = threading.Lock()
_widget_hay = threading.Condition(_widget_lock)   # despierta a la pagina que espera ordenes (/api/widget/ordenes)


def widget_estado_de_la_pagina(e):
    with _widget_lock:
        _widget['estado'], _widget['cuando'] = e, time.time()
        ordenes, _widget['ordenes'] = _widget['ordenes'], []
        return {'widget': time.time() - _widget['visto'] < 20, 'ordenes': ordenes}


def widget_estado():
    with _widget_lock:
        _widget['visto'] = time.time()
        e = dict(_widget['estado'] or {})
        if e:   # la direccion de la tapa lleva el token: al widget solo le llega si hay tapa (la pide a /widget/tapa)
            e['tapa_local'] = bool(e.pop('tapa_id', None))
            e.pop('tapa', None)
            e['edad'] = round(time.time() - _widget['cuando'], 2)   # el widget suma esto a pos si esta sonando
        return {'estado': e or None, 'viva': time.time() - _widget['cuando'] < 8}


def widget_orden(que, v=None):
    if que not in ('play', 'sig', 'ant', 'volumen', 'ir'):
        raise ValueError('orden desconocida')
    with _widget_lock:
        _widget['visto'] = time.time()
        _widget['ordenes'] = (_widget['ordenes'] + [{'que': que, 'v': v}])[-10:]
        _widget_hay.notify_all()


def widget_esperar_ordenes(segundos=20):
    """La pagina pregunta y la respuesta queda abierta hasta que el widget deja una orden (o pasan unos segundos):
    asi un boton del widget llega al instante, sin esperar la vuelta de cada segundo."""
    with _widget_lock:
        if not _widget['ordenes']:
            _widget_hay.wait(max(1, min(25, segundos)))
        ordenes, _widget['ordenes'] = _widget['ordenes'], []
        return {'ordenes': ordenes, 'widget': time.time() - _widget['visto'] < 20}


# ---------- NetGaming (22/12): juegos en el navegador, navegador.json ----------
NAVEGADOR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'navegador.json')


def juegos_navegador():
    try:
        lista = json.load(open(NAVEGADOR, encoding='utf-8')).get('juegos') or []
    except (OSError, ValueError):
        lista = []
    lista = [{**x, 'categoria': x.get('categoria') or 'porteados'} for x in lista] + juegos_html() + sitios_tuyos()
    tuyos = [(detector.normalizar(j['nombre']), j) for j in juegos()]
    res = []
    for x in lista:
        claves = [detector.normalizar(n) for n in x.get('juegos', []) if detector.normalizar(n)]
        mios = [{'id': j['id'], 'nombre': j['nombre']} for k, j in tuyos if any(k == c or k.startswith(c) for c in claves)]
        res.append({**x, 'tuyos': mios})
    return res


# ---------- NetGaming (23/12): tus juegos HTML ----------
# Juegos de una sola pagina (un .html con todo adentro) que agregas vos: se guardan en datos/netgaming/<id>/index.html,
# solo en esta compu (datos/ no se sube), y se sirven desde OTRO puerto (PUERTO + 1, ver ServidorHtml): asi quedan en
# otro origen y no pueden leer el token de esta pagina ni llamar a la API. Ademas van con una CSP que no les deja
# conectarse a ningun lado (solo las tipografias de Google e imagenes): nada raro entra ni sale.
JUEGOS_HTML = os.path.join(detector.DATOS, 'netgaming')
LISTA_HTML = os.path.join(JUEGOS_HTML, 'lista.json')
HTML_MAX = 40 * 2**20   # 40 MB: los que traen imagenes y audio adentro pesan bastante


def puerto_html():
    return PUERTO + 1


def _lista_html():
    try:
        return [x for x in json.load(open(LISTA_HTML, encoding='utf-8')) if isinstance(x, dict) and x.get('id')]
    except (OSError, ValueError):
        return []


def _guardar_lista_html(lista):
    os.makedirs(JUEGOS_HTML, exist_ok=True)
    tmp = LISTA_HTML + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(lista, f, ensure_ascii=False, indent=1)
    os.replace(tmp, LISTA_HTML)


def juegos_html():
    res = []
    for x in _lista_html():
        if not os.path.isfile(os.path.join(JUEGOS_HTML, x['id'], 'index.html')):
            continue
        res.append({'id': 'html-' + x['id'], 'titulo': x.get('titulo') or 'Juego sin nombre', 'url': f"http://127.0.0.1:{puerto_html()}/{x['id']}/",
                    'tipo': 'tuyo', 'categoria': 'tuyos', 'local': True, 'multijugador': False, 'juegos': [],
                    'como': x.get('como') or 'Un juego HTML que agregaste vos. Vive solo en esta compu y no se conecta a ningún lado.'})
    return res


# ---------- NetGaming (23/12): sitios tuyos ----------
# Paginas de juegos que sumas vos (solo https). Se abren en la misma ventana con candado que los de la lista: solo
# navega por ese sitio, sin ventanas emergentes ni descargas, y con la publicidad y los rastreadores cortados.
SITIOS = os.path.join(JUEGOS_HTML, 'sitios.json')


def _lista_sitios():
    try:
        return [x for x in json.load(open(SITIOS, encoding='utf-8')) if isinstance(x, dict) and x.get('id') and x.get('url')]
    except (OSError, ValueError):
        return []


def _guardar_sitios(lista):
    os.makedirs(JUEGOS_HTML, exist_ok=True)
    tmp = SITIOS + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(lista, f, ensure_ascii=False, indent=1)
    os.replace(tmp, SITIOS)


def sitios_tuyos():
    return [{'id': 'sitio-' + x['id'], 'titulo': x.get('titulo') or x['url'], 'url': x['url'], 'tipo': 'sitio', 'categoria': 'tuyos',
             'propio': True, 'multijugador': False, 'juegos': [], 'dominios': [],
             'como': 'Un sitio que sumaste vos. En la ventana de Save Room solo se mueve por ese sitio y frena publicidad y rastreadores.'}
            for x in _lista_sitios()]


def agregar_sitio(url, titulo=''):
    from urllib.parse import urlsplit
    import ipaddress
    url = str(url or '').strip()
    if url and '://' not in url:
        url = 'https://' + url
    p = urlsplit(url)
    host = (p.hostname or '').lower()
    if p.scheme != 'https':
        raise ValueError('Solo se pueden sumar sitios con https (los que tienen candado).')
    try:
        ipaddress.ip_address(host.strip('[]'))
        es_ip = True
    except ValueError:
        es_ip = False
    if es_ip:
        raise ValueError('Poné la dirección con nombre (por ejemplo, ejemplo.com), no un número de IP.')
    if '.' not in host or host.endswith(('.local', '.localhost', '.internal')) or p.username or p.password or len(url) > 500:
        raise ValueError('Esa dirección no parece la de un sitio de internet.')
    url = p._replace(fragment='').geturl()
    lista = _lista_sitios()
    if any(x['url'] == url for x in lista):
        raise ValueError('Ese sitio ya está en Tuyos.')
    titulo = re.sub(r'\s+', ' ', str(titulo or '')).strip()[:80] or host.removeprefix('www.')
    sid = (re.sub(r'[^a-z0-9]+', '-', detector.normalizar(titulo) or 'sitio').strip('-')[:40] or 'sitio') + '-' + secrets.token_hex(3)
    lista.append({'id': sid, 'titulo': titulo, 'url': url, 'agregado': time.strftime('%Y-%m-%d')})
    _guardar_sitios(lista)
    return {'id': 'sitio-' + sid, 'titulo': titulo}


def quitar_sitio(sid):
    sid = str(sid or '').removeprefix('sitio-')
    lista = _lista_sitios()
    if not any(x['id'] == sid for x in lista):
        raise LookupError('No conozco ese sitio.')
    _guardar_sitios([x for x in lista if x['id'] != sid])


def agregar_juego_html(nombre, contenido):
    """Guarda un juego HTML de un solo archivo. nombre: el del archivo (para el titulo si la pagina no trae <title>)."""
    if not isinstance(contenido, str) or not contenido.strip():
        raise ValueError('El archivo está vacío.')
    datos = contenido.encode('utf-8')
    if len(datos) > HTML_MAX:
        raise ValueError('Pesa más de 40 MB: por ahora solo entran juegos de un solo archivo más livianos.')
    cabeza = contenido[:4000].lower()
    if '<html' not in cabeza and '<!doctype' not in cabeza:
        raise ValueError('No parece una página HTML.')
    m = re.search(r'<title[^>]*>([^<]{1,120})</title>', contenido, re.I)
    titulo = (html.unescape(m.group(1)).strip() if m else '') or os.path.splitext(os.path.basename(str(nombre or '')))[0] or 'Juego sin nombre'
    jid = (re.sub(r'[^a-z0-9]+', '-', detector.normalizar(titulo) or 'juego').strip('-')[:40] or 'juego') + '-' + secrets.token_hex(3)
    carpeta = os.path.join(JUEGOS_HTML, jid)
    os.makedirs(carpeta, exist_ok=True)
    with open(os.path.join(carpeta, 'index.html'), 'wb') as f:
        f.write(datos)
    lista = _lista_html()
    lista.append({'id': jid, 'titulo': titulo[:120], 'archivo': os.path.basename(str(nombre or ''))[:200], 'agregado': time.strftime('%Y-%m-%d')})
    _guardar_lista_html(lista)
    return {'id': 'html-' + jid, 'titulo': titulo}


def quitar_juego_html(jid):
    """Saca un juego HTML tuyo: la carpeta va a la Papelera (de ahi se recupera)."""
    jid = str(jid or '').removeprefix('html-')
    lista = _lista_html()
    if not re.fullmatch(r'[a-z0-9-]{1,60}', jid) or not any(x['id'] == jid for x in lista):
        raise LookupError('No conozco ese juego.')
    carpeta = os.path.join(JUEGOS_HTML, jid)
    if os.path.isdir(carpeta):
        plataforma.a_la_papelera(carpeta)
    _guardar_lista_html([x for x in lista if x['id'] != jid])


# lo que un juego HTML tuyo puede usar: lo suyo, lo que trae adentro (data: y blob:), las tipografias de Google e
# imagenes o audio de https. No puede mandar datos a ningun lado (connect-src y form-action), ni meterse en marcos ajenos
CSP_HTML = ("default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; "
            "img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self' data: blob:; "
            "frame-src 'self' data: blob:; worker-src 'self' data: blob:; form-action 'none'; base-uri 'none'; object-src 'none'")


class ManejadorHtml(BaseHTTPRequestHandler):
    """El servidor aparte de tus juegos HTML: solo lee archivos de datos/netgaming/<id>/, nada mas."""
    server_version = 'SaveRoomJuegos/1'

    def log_message(self, *a):
        pass

    def _no(self, codigo=404):
        self.send_response(codigo)
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_GET(self):
        if self.headers.get('Host', '') not in (f'127.0.0.1:{puerto_html()}', f'localhost:{puerto_html()}'):
            return self._no(403)   # otra direccion que apunta aca (rebinding de DNS): no
        partes = urllib.parse.unquote(urllib.parse.urlparse(self.path).path).strip('/').split('/')
        if not partes or not re.fullmatch(r'[a-z0-9-]{1,60}', partes[0]):
            return self._no()
        if len(partes) == 1 and not self.path.split('?')[0].endswith('/'):
            self.send_response(301)
            self.send_header('Location', f'/{partes[0]}/')
            self.send_header('Content-Length', '0')
            return self.end_headers()
        resto = '/'.join(partes[1:]) or 'index.html'
        base = os.path.realpath(os.path.join(JUEGOS_HTML, partes[0]))
        ruta = os.path.realpath(os.path.join(base, resto))
        if not ruta.startswith(base + os.sep) or not os.path.isfile(ruta):
            return self._no()
        tipo = mimetypes.guess_type(ruta)[0] or 'application/octet-stream'
        if tipo.startswith('text/') or tipo in ('application/javascript', 'application/json'):
            tipo += '; charset=utf-8'
        try:
            with open(ruta, 'rb') as f:
                cuerpo = f.read()
        except OSError:
            return self._no()
        self.send_response(200)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(cuerpo)))
        self.send_header('Content-Security-Policy', CSP_HTML)
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        self.wfile.write(cuerpo)


def servir_juegos_html():
    try:
        srv = Servidor(('127.0.0.1', puerto_html()), ManejadorHtml)
    except OSError:
        log(f'no pude abrir el puerto {puerto_html()} para los juegos HTML')
        return
    srv.serve_forever()


def abrir_en_navegador(jid):
    """Abre ese juego en el navegador predeterminado (el panel recomienda Brave, pero no lo impone). En la app de
    escritorio el boton principal lo abre en una ventana de Save Room y esto queda para 'en tu navegador'."""
    x = next((x for x in juegos_navegador() if x['id'] == jid), None)
    if not x or not x['url'].startswith('https://'):
        raise LookupError('No conozco ese juego.')
    webbrowser.open(x['url'])
    return 'tu navegador'


def enlace_permitido(url):
    """Fusiones y la tienda de Nexus solo abren mods de Nexus y las direcciones anotadas en fusiones.json o motores.py."""
    if url.startswith(('https://www.nexusmods.com/',) + motores.SITIOS_DOMINIOS) or url in ('steam://url/SteamWorkshop', 'https://www.google.com/drive/download/'):
        return True
    conocidas = {f.get('url') for f in fusiones.leer()} | {u for m in motores.MOTORES.values() for _, u in m['herramientas']}
    conocidas |= {c.get('enlace') for f in fusiones.leer() for c in f.get('chequeos', []) if c.get('enlace')}
    return url in conocidas


def ubicacion(j, uid):
    for u in j['mods']:
        if u['id'] == uid:
            return u
    raise LookupError('No encontré esa carpeta de mods.')


def rutas_permitidas():
    ok = {os.path.normcase(respaldos.RAIZ), os.path.normcase(detector.ADMIN), os.path.normcase(minecraft.MC),
          os.path.normcase(detector.CAPTURAS_JUEGOS),
          os.path.normcase(os.path.join(respaldos.U, 'MaguFiles', 'Juegos'))}
    for j in juegos():
        for r in [j['instalacion'], j.get('restos')] + j['partidas'] + j['respaldo'] + j.get('peso_extra', []) + j.get('capturas', []):
            if r:
                ok.add(os.path.normcase(r))
        for u in j['mods']:
            ok.add(os.path.normcase(u['ruta']))
            if u.get('desactivados'):
                ok.add(os.path.normcase(u['desactivados']))
        if j.get('vortex'):   # sus mods y lo que bajo, en %APPDATA%\Vortex (solo para mostrarlos en la carpeta)
            ok.add(os.path.normcase(os.path.join(vortex.carpeta(), j['vortex'])))
            ok.add(os.path.normcase(os.path.join(vortex.carpeta(), 'downloads', j['vortex'])))
    for d in musica.discos():
        ok.add(os.path.normcase(d['carpeta']))
    ok.add(os.path.normcase(musica.MUSICA))
    return ok


def permitida(ruta):
    """La ruta es (o esta adentro de) una carpeta que el administrador conoce."""
    n = os.path.normcase(os.path.normpath(ruta))
    return any(n == r or n.startswith(r + os.sep) for r in rutas_permitidas())


# ---------- acciones ----------
ARCH_AVISOS_RESPALDO = os.path.join(detector.DATOS, 'respaldos-grandes.json')


def motivo_sin_respaldo(j, cuando, minutos=0):
    """None si toca un respaldo automatico de las partidas de `j` ('antes de jugar' o 'al cerrar'); si no, por que no.
    22/12: respaldoModo 1 (moderado, el de fabrica): al cerrar, como mucho uno por dia y por juego. 2: cada vez que
    cerras. 4: uno solo (cada vez que cerras, pisando el anterior: ver despues_de_respaldar). 3: apagado, solo a mano.
    Salvo apagado, nunca si la partida no cambio desde el ultimo respaldo ni si pesa mas de 500 MB."""
    a = personal.ajustes()
    modo = a.get('respaldoModo', 1)
    if modo == 3:
        return 'a mano'
    lista = respaldos.listar(j['nombre'])
    ultimo = lista[0]['fecha'] if lista else 0
    if cuando == 'antes de jugar' and ultimo and time.time() - ultimo < a.get('respaldoAntesDeJugarDias', 7) * 86400:
        return 'reciente'
    if cuando == 'al cerrar':
        if minutos < a.get('respaldoAlCerrarMinutos', 5):
            return 'corta'
        auto = [r for r in lista if r['archivo'].lower().endswith(respaldos.AUTOMATICOS)]
        if modo == 1 and auto and time.strftime('%Y-%m-%d', time.localtime(auto[0]['fecha'])) == time.strftime('%Y-%m-%d'):
            return 'hoy'
    nuevo, peso = respaldos.partidas_info(j['partidas'])
    if ultimo and nuevo and nuevo <= ultimo:
        return 'sin cambios'
    if peso > respaldos.GRANDE:
        return 'grande'
    return None


def avisar_grande(j):
    """True la primera vez que un juego queda sin respaldo automatico por pesado (para avisarte una sola vez)."""
    vistos = personal._leer(ARCH_AVISOS_RESPALDO, [])
    if not isinstance(vistos, list) or j['id'] in vistos:
        return False
    personal._escribir(ARCH_AVISOS_RESPALDO, vistos + [j['id']])
    respaldos.anotar(j['nombre'], 'respaldo automático', 'no se hizo: las partidas pesan más de 500 MB (respaldalas a mano)')
    return True


def despues_de_respaldar(j, nuevo):
    """Despues de un respaldo automatico: en "uno solo" queda solo ese; si no, los ultimos `respaldosAutomaticos`."""
    a = personal.ajustes()
    if a.get('respaldoModo', 1) == 4:
        respaldos.dejar_solo(j['nombre'], nuevo)
    else:
        respaldos.limpiar_automaticos(j['nombre'], a.get('respaldosAutomaticos', 5))


def respaldo_antes_de_jugar(j):
    """Si toca (motivo_sin_respaldo), hace un respaldo de las partidas antes de abrir el juego.
    Espera como mucho 8 segundos (con partidas enormes, el juego abre igual y el respaldo termina solo)."""
    if not j.get('partidas'):
        return False
    try:
        motivo = motivo_sin_respaldo(j, 'antes de jugar')
    except Exception as e:
        log(f'respaldo antes de jugar ({j["nombre"]}): {e}')
        return False
    if motivo:
        if motivo == 'grande':
            avisar_grande(j)
        return False
    hecho = threading.Event()
    def hacer():
        try:
            despues_de_respaldar(j, respaldos.respaldar_partidas(j['nombre'], j['partidas'], 'antes de jugar'))
        except Exception as e:
            log(f'respaldo antes de jugar ({j["nombre"]}): {e}')
        finally:
            hecho.set()
    threading.Thread(target=hacer, daemon=True).start()
    hecho.wait(8)
    return True


# ---------- sesiones de juego: el fondo animado se pausa mientras jugas y se hace un respaldo al cerrar ----------
_fondo_juego = {'por': None, 'desde': 0}   # quien pauso Wallpaper Engine: un juego (su id), 'abriendo' o nadie
ESPERA_JUEGO = 180   # si tocaste Jugar y en 3 minutos no aparece ningun juego corriendo, el fondo vuelve


def pausar_fondo_para_jugar(por):
    """Pausa Wallpaper Engine (si esta andando y no lo pausaste vos) para que el juego tenga la placa de video."""
    try:
        if _fondo_juego['por']:
            if _fondo_juego['por'] == 'abriendo':
                _fondo_juego['por'] = por
            return
        if fondos.corriendo() and not fondos.pausado():
            fondos.pausar(True)
            _fondo_juego.update(por=por, desde=time.time())
    except Exception as e:
        log(f'pausar el fondo: {e}')


def reanudar_fondo(por=None):
    if not _fondo_juego['por'] or (por and _fondo_juego['por'] != por):
        return
    _fondo_juego['por'] = None
    try:
        if fondos.pausado():   # si mientras tanto lo cambiaste a mano, no se toca
            fondos.pausar(False)
    except Exception as e:
        log(f'reanudar el fondo: {e}')


def _al_empezar(j):
    log(f'jugando: {j["nombre"]}')
    pausar_fondo_para_jugar(j['id'])


# lo que paso al cerrar cada juego, para el resumen de la pagina ("Jugaste 1 h 20 min a X · partida respaldada")
_terminadas = {'n': 0, 'lista': []}


def terminadas_desde(n):
    return [x for x in _terminadas['lista'] if x['n'] > n]


def _anotar_terminada(j, minutos, respaldo, grande=False):
    _terminadas['n'] += 1
    total = (sesiones.totales().get(j['id']) or {}).get('minutos')
    _terminadas['lista'] = (_terminadas['lista'] + [{'n': _terminadas['n'], 'id': j['id'], 'nombre': j['nombre'], 'minutos': minutos,
                                                    'respaldo': respaldo, 'grande': grande, 'total': total, 'cuando': int(time.time())}])[-10:]


def _al_terminar(j, minutos):
    if not sesiones.jugando():
        reanudar_fondo()
    if not minutos:
        return _anotar_terminada(j, 0, False)
    if minutos >= 10 and (personal.estados().get(j['id']) or {}).get('estado') == 'pendiente':
        personal.guardar_estado(j['id'], 'en-curso')
    respaldo = grande = False
    respaldos.anotar(j['nombre'], 'sesión de juego', f'{minutos} min')
    _estado['t'] = 0   # la proxima vez que la pagina pide la lista, salen las horas nuevas
    juego = next((x for x in _estado['juegos'] if x['id'] == j['id']), None)
    a = personal.ajustes()
    if juego and juego.get('partidas'):
        try:
            motivo = motivo_sin_respaldo(juego, 'al cerrar', minutos)
            if not motivo:
                nuevo = respaldos.respaldar_partidas(juego['nombre'], juego['partidas'], 'al cerrar')
                respaldo = True
                despues_de_respaldar(juego, nuevo)
            elif motivo == 'grande':
                grande = avisar_grande(juego)
        except Exception as e:
            log(f'respaldo al cerrar ({juego["nombre"]}): {e}')
    _anotar_terminada(j, minutos, respaldo, grande)


def _cada_vuelta():
    if _fondo_juego['por'] == 'abriendo' and time.time() - _fondo_juego['desde'] > ESPERA_JUEGO:
        reanudar_fondo('abriendo')


def cuentas_steam():
    """Las cuentas de Steam de esta PC, para elegir de cual salen las horas y los juegos sin instalar (19/12)."""
    elegida = personal.ajustes().get('cuentaSteam') or 0
    actual = detector.CUENTA['id'] or detector.cuenta_steam()
    return {'elegida': elegida, 'actual': actual,
            'lista': [{'id': k, 'nombre': v['nombre'] or f'Cuenta {k}', 'activa': v['activa']}
                      for k, v in sorted(steam.cuentas().items(), key=lambda kv: -(kv[1].get('uso') or 0))]}


def carpeta_instalada():
    """La carpeta donde esta instalada Save Room (la del desinstalador), o None si corre la copia del proyecto.
    (22/12: se llamaba instalada(), como la de mas abajo, que la pisaba: Desinstalar fallaba en la instalada)"""
    if not os.environ.get('SAVE_ROOM_DATOS'):
        return None
    raiz = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # <instalacion>\paquete\app
    return raiz if os.path.isfile(os.path.join(raiz, 'uninstall.exe')) else None


def desinstalar(con_datos):
    """Abre el desinstalador de Windows. Con con_datos, cuando Save Room se cierra manda tambien sus datos
    (estrellas, opiniones, horas, ajustes) a la Papelera, de donde se recuperan. Los respaldos de partidas no se tocan."""
    if not plataforma.ES_WINDOWS:
        raise ValueError('En Linux se desinstala desde el gestor de paquetes (por ejemplo: sudo apt remove save-room) '
                         'o borrando la AppImage. Tus datos quedan en ~/.local/share/Save Room.')
    raiz = carpeta_instalada()
    if not raiz:
        raise ValueError('Esta es la copia del proyecto, no la instalada: no hay nada que desinstalar.')
    if con_datos:
        lit = lambda x: "'" + str(x).replace("'", "''") + "'"
        plataforma.powershell_suelto('-WindowStyle', 'Hidden', '-Command',
            'while (Get-Process save-room -ErrorAction SilentlyContinue) { Start-Sleep 2 }; Start-Sleep 2; '
            'Add-Type -AssemblyName Microsoft.VisualBasic; '
            f'if (Test-Path {lit(detector.ADMIN)}) {{ [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory({lit(detector.ADMIN)}, '
            "'OnlyErrorDialogs', 'SendToRecycleBin') }")
    subprocess.Popen([os.path.join(raiz, 'uninstall.exe')], cwd=raiz)
    return {'ok': True}


AJUSTES_EDITABLES = ('respaldoAntesDeJugarDias', 'respaldoAlCerrarMinutos', 'respaldosAutomaticos', 'respaldoModo')


def bienvenida():
    """Lo que muestra el primer arranque: las carpetas que usa Save Room y los programas que encontro."""
    def carpeta(r):
        return {'ruta': r, 'existe': os.path.isdir(r)}
    return {
        'respaldos': carpeta(respaldos.RAIZ),
        'musica': carpeta(musica.MUSICA),
        'datos': carpeta(os.path.join(detector.ADMIN, 'datos')),
        'steam': os.path.isdir(steam.STEAM) if steam.STEAM else False,
        'cuentas_steam': cuentas_steam(),
        'fondos': fondos.hay(),
        'nvidia': bool(detector.nvidia.juegos()),
        'drive': {'carpeta': respaldos.drive_destino(), 'activo': personal.ajustes().get('copiaDrive') == 1},
        'instalada': bool(instalada()),
        'ajustes': personal.ajustes(),
        'discos': [u.rstrip(os.sep) for u in plataforma.unidades_locales()],
    }


# ---------- version: avisa si en GitHub hay una mas nueva ----------
REPO = 'Magu110/gestor-de-biblioteca'
_version = {'t': 0, 'ultima': None}


def version_actual():
    """La version de esta copia: app/VERSION en la instalada (la escribe armar-instalador.ps1); en el codigo, el ultimo tag."""
    try:
        with open(os.path.join(AQUI, 'VERSION'), encoding='utf-8') as f:
            return f.read().strip().lstrip('v')
    except OSError:
        pass
    try:
        r = subprocess.run(['git', 'describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*'], cwd=AQUI, capture_output=True,
                           text=True, timeout=5, creationflags=plataforma.SIN_VENTANA)
        return r.stdout.strip().lstrip('v') or None
    except (OSError, subprocess.SubprocessError):
        return None


def _num_version(v):
    return tuple(int(x) for x in re.findall(r'\d+', v or '')[:3])


def _instalador_propio():
    """Como termina el archivo de la version nueva que sirve en esta PC: el instalador de Windows, la AppImage
    (si esta copia corre desde una) o el .deb."""
    if plataforma.ES_WINDOWS:
        return '-setup.exe'
    return '.appimage' if os.environ.get('APPIMAGE') else '.deb'


def version_nueva(forzar=False):
    """{actual, ultima, url, notas, hay, puede_instalar, novedades, buscada, en_linea}. Pregunta a GitHub como mucho cada
    hora (con forzar, el boton "Buscar ahora" o al abrir el panel: como mucho cada 30 s), y solo con internet.
    novedades: las versiones publicadas mas nuevas que esta copia (y la de esta copia), con sus notas, de la mas nueva a la vieja."""
    import urllib.request
    espera = 30 if forzar else 3600   # sola, una vez por hora (20/12: con 6 horas, una version recien salida tardaba en verse)
    if time.time() - _version['t'] > espera and en_linea(forzar):
        _version['t'] = time.time()
        try:
            req = urllib.request.Request(f'https://api.github.com/repos/{REPO}/releases?per_page=15',
                                         headers={'Accept': 'application/vnd.github+json', 'User-Agent': 'save-room'})
            with urllib.request.urlopen(req, timeout=8) as r:
                lista = [d for d in json.load(r) if not d.get('draft') and not d.get('prerelease')]
            versiones = []
            for d in lista:
                exe = next((a for a in d.get('assets') or [] if str(a.get('name', '')).lower().endswith(_instalador_propio())), None)
                versiones.append({'version': (d.get('tag_name') or '').lstrip('v'), 'url': d.get('html_url'),
                                  'fecha': (d.get('published_at') or '')[:10], 'notas': (d.get('body') or '')[:4000],
                                  'instalador': exe and exe.get('browser_download_url'), 'bytes': exe and exe.get('size')})
            versiones.sort(key=lambda x: _num_version(x['version']), reverse=True)
            _version['versiones'] = versiones
            _version['ultima'] = next((x for x in versiones if x['instalador']), versiones[0] if versiones else None)
            _version['buscada'] = time.strftime('%Y-%m-%dT%H:%M:%S')
        except Exception as e:
            log(f'version nueva: {e}')
    actual, u = version_actual(), _version['ultima']
    simulada = simular_version()
    if simulada:   # la copia del codigo se hace pasar por una version instalada vieja (ver simular_version)
        actual = simulada
    hay = bool(actual and u and u['version'] and _num_version(u['version']) > _num_version(actual))
    novedades = [{k: x[k] for k in ('version', 'fecha', 'notas', 'url')} for x in _version.get('versiones') or []
                 if actual and _num_version(x['version']) >= _num_version(actual)][:10]
    return {'actual': actual, 'ultima': u and u['version'], 'url': u and u['url'], 'notas': u and u['notas'], 'hay': hay,
            'puede_instalar': bool(hay and (instalada() or simulada) and u.get('instalador')), 'bytes': u and u.get('bytes'),
            'instalada': instalada() or bool(simulada), 'simulada': bool(simulada), 'novedades': novedades, 'buscada': _version.get('buscada'), 'en_linea': en_linea()}


def simular_version():
    """Para probar Actualizaciones en la copia del codigo (20/12): si existe datos/simular-version.txt con un numero
    (por ejemplo 3.0.0), esta copia dice tener esa version y la pagina hace todo el recorrido (brillo, aviso, panel,
    bajar e instalar) de mentira, sin bajar ni instalar nada. En la instalada no hace nada. Borrar el archivo lo apaga."""
    if instalada():
        return None
    try:
        with open(os.path.join(detector.ADMIN, 'datos', 'simular-version.txt'), encoding='utf-8') as f:
            v = f.read().strip().lstrip('v')
        return v if re.fullmatch(r'\d+\.\d+\.\d+', v) else None
    except OSError:
        return None


def instalada():
    """La copia instalada (con el instalador) trae app/VERSION; la del codigo, no: esa se pone al dia con git."""
    return os.path.isfile(os.path.join(AQUI, 'VERSION'))


_bajando = {'estado': None, 'hecho': 0, 'total': 0, 'error': None}


def bajar_e_instalar():
    """Baja el instalador de la version nueva (de GitHub, del repo de Save Room) y lo abre: el instalador pregunta
    y cierra Save Room para reemplazarlo. Corre en un hilo; la pagina sigue el avance con /api/version/avance."""
    import urllib.request, tempfile
    u = _version['ultima'] or {}
    url = u.get('instalador') or ''
    if not url.startswith(f'https://github.com/{REPO}/releases/download/'):
        raise ValueError('No encontré el instalador de la versión nueva.')
    if _bajando['estado'] == 'bajando':
        return
    _bajando.update(estado='bajando', hecho=0, total=u.get('bytes') or 0, error=None)

    def trabajo():
        destino = os.path.join(tempfile.gettempdir(), os.path.basename(url))
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'save-room'})
            with urllib.request.urlopen(req, timeout=30) as r, open(destino + '.part', 'wb') as f:
                _bajando['total'] = int(r.headers.get('Content-Length') or _bajando['total'] or 0)
                while True:
                    b = r.read(1 << 18)
                    if not b:
                        break
                    f.write(b); _bajando['hecho'] += len(b)
            if _bajando['total'] and _bajando['hecho'] != _bajando['total']:
                raise IOError('La descarga quedó incompleta.')
            os.replace(destino + '.part', destino)
            log(f'version nueva bajada: {destino}')
            if plataforma.ES_WINDOWS and instalada():
                # un clic: el instalador en modo pasivo (/P: sin preguntas, solo la barrita; cierra Save Room solo)
                # y /R: al terminar vuelve a abrir Save Room. Arranca a los 3 s, cuando este servidor ya se apago:
                # asi su pythonw.exe no queda trabado y el instalador lo puede reemplazar.
                subprocess.Popen(f'cmd /c ping -n 4 127.0.0.1 >nul & start "" "{destino}" /P /R',
                                 creationflags=plataforma.SIN_VENTANA | 0x00000200, close_fds=True)   # + CREATE_NEW_PROCESS_GROUP
                _bajando['estado'] = 'instalando'
                threading.Timer(1.0, lambda: os._exit(0)).start()
            elif os.environ.get('APPIMAGE') and destino.lower().endswith('.appimage') and os.path.isfile(os.environ['APPIMAGE']):
                # Linux con AppImage: la nueva reemplaza a la vieja (queda lista para la proxima vez que se abra)
                vieja = os.environ['APPIMAGE']
                shutil.copyfile(destino, vieja + '.nueva')
                os.chmod(vieja + '.nueva', 0o755)
                os.replace(vieja + '.nueva', vieja)
                _bajando['estado'] = 'listo'
            else:   # el .deb: lo abre el instalador de programas del sistema
                _bajando['estado'] = 'listo'
                plataforma.abrir(destino)
        except Exception as e:
            log(f'bajar version nueva: {e!r}')
            _bajando.update(estado='error', error=str(e))
    threading.Thread(target=trabajo, daemon=True).start()


# los lanzadores de los Script Extender de Bethesda (SKSE, F4SE...): si estan al lado del juego, Jugar abre con ellos
LANZADORES_SE = ('skse64_loader.exe', 'skse_loader.exe', 'f4se_loader.exe', 'sfse_loader.exe', 'obse_loader.exe', 'nvse_loader.exe', 'fose_loader.exe')


def lanzador_se(j):
    inst = j.get('instalacion')
    if not inst or not os.path.isdir(inst):
        return None
    for n in LANZADORES_SE:
        p = os.path.join(inst, n)
        if os.path.isfile(p):
            return p
    return None


_NO_ES_EL_JUEGO = re.compile(r'(launcher|unins|setup|crash|redist|loader|helper|report|prereq|dxsetup|vc_?redist|updater|install|config|editor|server|benchmark|cleanup|touchup)', re.I)


def exe_del_juego(j):
    """El .exe del juego en su carpeta (el mismo juego, no un launcher ni un instalador): el que mas se parece al
    nombre del juego o de la carpeta; si ninguno, el mas pesado."""
    if j.get('exe') and os.path.isfile(j['exe']):
        return j['exe']
    inst = j.get('instalacion')
    if not inst or not os.path.isdir(inst):
        return None
    try:
        exes = [e for e in os.scandir(inst) if e.is_file() and e.name.lower().endswith('.exe') and not _NO_ES_EL_JUEGO.search(e.name)]
    except OSError:
        return None
    if not exes:
        return None
    claves = [detector.normalizar(j['nombre']), detector.normalizar(os.path.basename(inst))]
    def puntos(e):
        k = detector.normalizar(os.path.splitext(e.name)[0])
        parecido = max((len(os.path.commonprefix([k, c])) for c in claves if c), default=0)
        return (parecido >= 4, parecido, e.stat().st_size)
    return max(exes, key=puntos).path


def tienda_de(j):
    if j.get('steam') and j.get('tienda') == 'steam':
        return 'Steam'
    if j.get('xbox'):
        return 'la app de Xbox'
    if j.get('epic'):
        return 'Epic Games'
    return None


def hay_mods_activos(j):
    for u in j.get('mods') or []:
        if u.get('soloVer') or not u.get('existe') or u.get('id') == 'workshop':
            continue
        try:
            if any(i['activo'] and not i.get('protegido') for i in mods.listar(u, j['mods'])):
                return True
        except Exception:
            pass
    return False


def opciones_abrir(j):
    """23/12: desde donde se puede abrir un juego. Si va con mods y hay mas de una forma, la pagina pregunta."""
    ops, se, exe, tienda = [], lanzador_se(j), exe_del_juego(j), tienda_de(j)
    if se:
        ops.append({'id': 'se', 'nombre': 'Con el Script Extender', 'detalle': f'{os.path.basename(se)}: lo necesitan los mods que lo usan'})
    if exe and tienda:   # sin tienda, el .exe es la unica forma: no hace falta preguntar
        ops.append({'id': 'exe', 'nombre': 'El juego directo', 'detalle': f'{os.path.basename(exe)}, sin pasar por {tienda}'})
    if j.get('vortex'):
        ops.append({'id': 'vortex', 'nombre': 'Con Vortex', 'detalle': 'Abre Vortex en este juego: desde ahí lo lanzás con tus mods y su orden'})
    if tienda:
        ops.append({'id': 'tienda', 'nombre': f'Desde {tienda}', 'detalle': 'Como siempre: la tienda lo abre (y lo actualiza si hace falta)'})
    cat = detector.leer_catalogo()
    c = detector.entrada_de(cat, j, crear=False) or {}
    elegido = c.get('abrir_con') if c.get('abrir_con') in {o['id'] for o in ops} else None
    return {'conMods': bool(se) or bool(j.get('vortex')) or hay_mods_activos(j), 'opciones': ops, 'recordado': elegido}


def recordar_abrir(j, con):
    cat = detector.leer_catalogo()
    c = detector.entrada_de(cat, j, crear=True)
    if con:
        c['abrir_con'] = con
    else:
        c.pop('abrir_con', None)
    detector.guardar_catalogo(cat)


def abrir_juego(j, con=None):
    directo = j.get('abrir_directo')
    se = lanzador_se(j)
    if con is None:   # sin elegir (el icono junto al reloj, la Game Bar...): lo recordado, o el Script Extender si esta
        o = opciones_abrir(j)
        con = o['recordado'] or ('se' if se else None)
    if con == 'vortex' and j.get('vortex'):
        vortex.abrir(j['vortex'])
        return
    if con == 'se' and se:   # con el Script Extender instalado, abrir por Steam lo saltearia
        subprocess.Popen([se], cwd=os.path.dirname(se))
        return
    if con == 'exe' and exe_del_juego(j):
        e = exe_del_juego(j)
        subprocess.Popen([e], cwd=os.path.dirname(e))
        return
    if con != 'tienda' and directo and os.path.isfile(directo):   # como el acceso directo: sin Steam, asi no lo actualiza
        subprocess.Popen([directo], cwd=os.path.dirname(directo))
    elif j.get('steam') and j['tienda'] == 'steam':
        plataforma.abrir(f"steam://rungameid/{j['steam']}")
    elif j.get('xbox'):
        plataforma.abrir_app_xbox(j['xbox'])
    elif j.get('epic'):
        plataforma.abrir(f"com.epicgames.launcher://apps/{j['epic']}?action=launch&silent=true")
    elif j.get('exe') and os.path.isfile(j['exe']):
        subprocess.Popen([j['exe']], cwd=os.path.dirname(j['exe']))
    else:
        raise ValueError('No sé cómo abrir este juego. Abrilo desde su launcher.')


AUDIO_TIPOS = {'.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4'}


def id_microsoft_store(nombre):
    """El identificador del juego en la Microsoft Store (por ejemplo 9PCM4CMTPPGC para Lies of P), con el buscador
    publico de la tienda. Solo si el titulo coincide: mejor una busqueda que la pagina de otro juego."""
    import urllib.request
    url = ('https://displaycatalog.mp.microsoft.com/v7.0/productFamilies/autosuggest?market=AR&languages=es-AR'
           '&productFamilyNames=Games&query=' + urllib.parse.quote(nombre))
    try:
        with urllib.request.urlopen(url, timeout=6) as r:
            d = json.load(r)
    except Exception:
        return None
    clave = detector.normalizar(nombre)
    for f in d.get('Results', []):
        for p in f.get('Products', []):
            if p.get('ProductId') and detector.normalizar(p.get('Title', '')) == clave:
                return p['ProductId']
    return None


_REPLAY = os.path.join(detector.DATOS, 'steam-replay.json')


def steam_replay(forzar=False):
    """{AAAA: {total, meses: {MM: seg}, juegos: {appid: seg}}} de los Steam Replay públicos de tu cuenta.
    Se guarda en datos/steam-replay.json; los años vacíos y el año en curso se vuelven a pedir una vez por día.
    forzar: los años vacíos se piden ya (al volver de hacer público un año desde la Historia)."""
    try:
        guardado = json.load(open(_REPLAY, encoding='utf-8'))
    except (OSError, ValueError):
        guardado = {}
    cuenta, hoy, cambio = steam.cuenta_principal(), time.time(), False
    if cuenta:
        sid = str(76561197960265728 + int(cuenta))
        este = time.localtime().tm_year
        for anio in range(2022, este + 1):
            g = guardado.get(str(anio)) or {}
            if g.get('total') and anio < este or hoy - g.get('cuando', 0) < (60 if forzar and not g.get('total') else 86400):
                continue
            try:
                u = f'https://api.steampowered.com/ISaleFeatureService/GetUserYearInReview/v1/?steamid={sid}&year={anio}'
                with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'SaveRoom/1.0'}), timeout=15) as r:
                    st = ((json.loads(r.read()).get('response') or {}).get('stats') or {}).get('playtime_stats') or {}
            except Exception:
                break   # sin internet: queda lo guardado
            seg = lambda x: (x.get('stats') or {}).get('total_playtime_seconds') or 0
            guardado[str(anio)] = {'cuando': hoy, 'total': seg(st.get('total_stats') and {'stats': st['total_stats']} or {}),
                                   'meses': {time.strftime('%m', time.gmtime(m['rtime_month'] + 86400 * 3)): seg(m) for m in st.get('months') or [] if m.get('rtime_month')},
                                   'juegos': {str(x['appid']): seg(x) for x in st.get('games') or [] if x.get('appid')}}
            cambio = True
        if cambio:
            try:
                with open(_REPLAY, 'w', encoding='utf-8') as f:
                    json.dump(guardado, f, indent=1)
            except OSError:
                pass
    return {a: g for a, g in guardado.items() if g.get('total')}


def historia_por_anio(meses, forzar=False):
    """Lo que se sabe de cada año: {AAAA: {'juegos': {id: {logros, capturas, ultima, minutos}}, 'meses': {MM: {act, min}}}}.
    Logros de Steam con su fecha, capturas con su fecha y la ultima vez que jugaste dicen QUE jugaste y CUANDO;
    las horas por año solo se saben desde que Save Room las anota (16/12/2026)."""
    lista = juegos()
    por_app = {str(j['steam']): j['id'] for j in lista if j.get('steam')}
    anios = {}

    def sumar(fecha, jid, campo, n=1):
        t = time.localtime(fecha)
        a = anios.setdefault(str(t.tm_year), {'juegos': {}, 'meses': {}})
        d = a['juegos'].setdefault(jid, {'logros': 0, 'capturas': 0, 'ultima': 0, 'minutos': 0})
        d[campo] += n
        m = a['meses'].setdefault(f'{t.tm_mon:02d}', {'act': 0, 'min': 0})
        if campo in ('logros', 'capturas'):
            m['act'] += n

    for app, fechas in steam.logros_con_fecha(detector.CUENTA.get('id')).items():
        jid = por_app.get(app)
        for f in fechas if jid else []:
            sumar(f, jid, 'logros')
    for j in lista:
        if j.get('capturas'):
            for c in personal.capturas(j)['imagenes']:
                sumar(c['fecha'], j['id'], 'capturas')
        if j.get('ultima_vez'):
            sumar(j['ultima_vez'], j['id'], 'ultima')
    for m in meses:
        a = anios.setdefault(m['mes'][:4], {'juegos': {}, 'meses': {}})
        a['meses'].setdefault(m['mes'][5:], {'act': 0, 'min': 0})['min'] += m['minutos']
        for jid, n in m['juegos'].items():
            a['juegos'].setdefault(jid, {'logros': 0, 'capturas': 0, 'ultima': 0, 'minutos': 0})['minutos'] += n
    # Steam Replay (20/12): los años que tenés públicos traen las horas reales de Steam, por mes y de tus 10 más jugados
    for anio, rp in steam_replay(forzar).items():
        a = anios.setdefault(anio, {'juegos': {}, 'meses': {}})
        a['replay'] = round(rp['total'] / 60)
        for mm, seg in rp['meses'].items():
            m = a['meses'].setdefault(mm, {'act': 0, 'min': 0})
            m['min'] = max(m['min'], round(seg / 60))
        for app, seg in rp['juegos'].items():
            jid = por_app.get(app)
            if jid:
                x = a['juegos'].setdefault(jid, {'logros': 0, 'capturas': 0, 'ultima': 0, 'minutos': 0})
                x['minutos'] = max(x['minutos'], round(seg / 60))
    return anios


def instalar(j, donde, recordar=False):
    """Abre la tienda para instalar el juego. Nunca instala ni borra nada por su cuenta."""
    nombre = urllib.parse.quote(j['nombre'])
    appid = str(j.get('steam') or j.get('arte_id') or '')
    if donde == 'steam':
        if not appid.isdigit():
            plataforma.abrir(f'steam://openurl/https://store.steampowered.com/search/?term={nombre}')
        elif appid in steam.historial(detector.CUENTA['id']) or appid in {str(a) for a in steam.apps_con_licencia()}:
            # lo tenes en tu cuenta, o Steam te lo presta (biblioteca familiar): la ventana de instalar
            plataforma.abrir(f'steam://install/{appid}')
        else:   # no esta en tu cuenta (o es de la familia): su pagina en la tienda, con el boton de instalar o comprar
            plataforma.abrir(f'steam://store/{appid}')
    elif donde == 'xbox':
        pid = None if j.get('pfn') else id_microsoft_store(j['nombre'])
        plataforma.abrir(f"ms-windows-store://pdp/?PFN={j['pfn']}" if j.get('pfn') else
                         f'ms-windows-store://pdp/?productid={pid}' if pid else f'ms-windows-store://search/?query={nombre}')
        # la tienda abre con el tamaño que tenia: se maximiza cuando aparece
        threading.Thread(target=plataforma.maximizar_ventana, args=('Microsoft Store',), daemon=True).start()
    elif donde == 'epic':
        if j.get('epic') and re.fullmatch(r'[\w-]+', str(j['epic'])):   # en tu biblioteca: el launcher con la ventana de instalar
            plataforma.abrir(f'com.epicgames.launcher://apps/{j["epic"]}?action=install&silent=false')
        else:
            webbrowser.open(f'https://store.epicgames.com/es-ES/browse?q={nombre}')
    elif donde == 'gog':
        webbrowser.open(f'https://www.gog.com/es/games?query={nombre}')
    else:
        raise ValueError('Esa tienda no la conozco.')
    if recordar and not j['instalado'] and j['tienda'] != donde and not j.get('solo_biblioteca'):
        detector.configurar(j, 'tienda', donde)
        juegos(refrescar=True)
    return donde


def _adentro(ruta, base):
    r, b = os.path.normcase(os.path.abspath(ruta)), os.path.normcase(os.path.abspath(base))
    return r != b and r.startswith(b + os.sep)


def mods_dentro(j):
    """Lo que hay de mods DENTRO de la carpeta de instalacion (al desinstalar, la tienda la puede borrar):
    cada mod reconocido (no la carpeta entera del juego) y las carpetas de desactivados o guardados a mano."""
    inst = j.get('instalacion')
    if not j['instalado'] or not inst:
        return []
    fuentes = []
    for u in j['mods']:
        if u.get('id') == 'workshop':
            continue
        des = u.get('desactivados')
        if des and os.path.isdir(des) and _adentro(des, inst):
            fuentes.append(des)
        if not u.get('existe') or u.get('soloVer'):   # "Archivos del juego" y similares son el juego, no tus mods
            continue
        mismo = os.path.normcase(u['ruta']) == os.path.normcase(inst)
        if not (mismo or _adentro(u['ruta'], inst)):   # fuera de la instalacion (como .minecraft): no corre riesgo
            continue
        if u.get('filtro') or mismo:
            for i in mods.listar(u, j['mods']):   # mods sueltos (.asi en la carpeta del juego): solo esos archivos
                if i['activo']:
                    fuentes.append(os.path.join(u['ruta'], i['nombre']))
        else:
            fuentes.append(u['ruta'])            # carpeta propia de mods (modloader, cleo, ~mods...)
    for des, _items in mods.guardados_a_mano(j['mods']):
        if _adentro(des, inst):
            fuentes.append(des)
    vistas, res = set(), []
    for f in fuentes:   # sin repetidos ni cosas que ya estan dentro de otra de la lista
        k = os.path.normcase(f)
        if k not in vistas and not any(k.startswith(os.path.normcase(o) + os.sep) for o in fuentes if o != f):
            vistas.add(k)
            res.append(f)
    return res


def _peso(ruta):
    if os.path.isfile(ruta):
        return os.path.getsize(ruta)
    total = 0
    for r, _, fs in os.walk(ruta):
        for f in fs:
            try:
                total += os.path.getsize(os.path.join(r, f))
            except OSError:
                pass
    return total


def copiar_mods(j):
    """Copia (no mueve) los mods de adentro de la instalacion a Respaldos\\Mods\\<juego>\\Antes de desinstalar <fecha>,
    con las mismas subcarpetas. Las originales no se tocan: se borran con el juego o aparte, cuando quieras."""
    fuentes = mods_dentro(j)
    if not fuentes:
        return None
    total = sum(_peso(f) for f in fuentes)
    libre = shutil.disk_usage(respaldos.RAIZ if os.path.isdir(respaldos.RAIZ) else os.path.expanduser('~')).free
    if total * 1.1 > libre:
        raise ValueError(f'No hay lugar para copiar los mods ({total / 2**30:.1f} GB). Liberá espacio y probá de nuevo.')
    destino = os.path.join(respaldos.RAIZ, 'Mods', respaldos._seguro(j['nombre']), time.strftime('Antes de desinstalar %Y-%m-%d %H%M'))
    for f in fuentes:
        rel = os.path.relpath(f, j['instalacion'])
        d = os.path.join(destino, rel)
        os.makedirs(os.path.dirname(d), exist_ok=True)
        if os.path.isdir(f):
            shutil.copytree(f, d, dirs_exist_ok=True)
        else:
            shutil.copy2(f, d)
    respaldos.anotar(j['nombre'], 'copia de mods', f'Antes de desinstalar: {len(fuentes)} elementos, {total / 2**20:,.0f} MB'.replace(',', '.'), destino)
    return {'destino': destino, 'bytes': total, 'cantidad': len(fuentes)}


def spotify_instalado():
    """La app de Spotify registra el enlace spotify: (de la Microsoft Store o del instalador)."""
    return plataforma.protocolo_registrado('spotify')


def buscar_musica(donde, q):
    q = q.strip()
    if not q:
        raise ValueError('Escribí qué buscar.')
    c = urllib.parse.quote(q)
    if donde == 'spotify':
        if spotify_instalado():
            plataforma.abrir(f'spotify:search:{c}')
            return 'la app de Spotify'
        webbrowser.open(f'https://open.spotify.com/search/{c}')
        return 'Spotify en el navegador'
    if donde == 'youtube':
        webbrowser.open(f'https://www.youtube.com/results?search_query={c}')
        return 'YouTube'
    raise ValueError('No sé dónde buscar eso.')


def abrir_carpeta(ruta, seleccionar=False):
    if not permitida(ruta):
        raise PermissionError('Esa carpeta no es de ningún juego conocido.')
    if not os.path.exists(ruta):
        raise FileNotFoundError('Esa carpeta todavía no existe.')
    plataforma.mostrar_en_carpeta(ruta, seleccionar or os.path.isfile(ruta))


def detalle(j):
    ubics = []
    for u in j['mods']:
        try:
            items = mods.listar(u, j['mods']) if u['existe'] or (u.get('desactivados') and os.path.isdir(u['desactivados'])) else []
        except OSError as e:
            items, u = [], {**u, 'error': str(e)}
        ubics.append({**u, 'items': items})
    if j.get('vortex'):   # lo que puso Vortex en la carpeta del juego (segun su vortex.deployment.json)
        de_vortex = vortex.desplegados(j)
        for u in ubics:
            for i in u['items']:
                if i['nombre'].lower() in de_vortex:
                    i['vortex'] = True
    for n, (des, items) in enumerate(mods.guardados_a_mano(j['mods'])):
        ubics.append({'id': f'a-mano-{n}', 'nombre': 'Guardados a mano', 'ruta': des, 'existe': True, 'soloVer': True, 'items': items,
                      'nota': 'Cosas que guardaste vos en la carpeta de desactivados (mods viejos, archivos originales, paquetes). '
                              'Como no sé de qué carpeta salió cada una, no las muevo solo: si querés volver a usar algo, abrí la carpeta y copialo a mano.'})
    return {
        'juego': j,
        'mods': ubics,
        'respaldos': respaldos.listar(j['nombre']),
        'respaldos_mods': respaldos.listar(j['nombre'], 'Mods')[:30],
        'vortex': vortex.lista_mods(j, nexus.POR_STEAM.get(str(j.get('steam') or '')) or j.get('nexus')) if j.get('vortex') else None,
        'registro': respaldos.leer_registro(j['nombre'], 30),
        'carpeta_respaldos': os.path.join(respaldos.RAIZ, 'Partidas', respaldos._seguro(j['nombre'])),
        'capturas': personal.resumen_capturas(j) if j.get('capturas') else None,
        'opinion': personal.opiniones().get(j['id']),
    }


def datos_minecraft(version=None):
    j = next((x for x in juegos() if x['id'] == 'minecraft'), None)
    if not j:
        return {'hay': False}
    version = version or minecraft.version_actual()
    u = next((x for x in j['mods'] if x.get('minecraft')), None)
    items = mods.listar(u, j['mods']) if u else []
    ids = {}
    for i in items:
        info = i.get('mc') or {}
        i['estado'], i['motivo'] = minecraft.evaluar(info, i['nombre'], version)
        if i['activo'] and info.get('id'):
            ids.setdefault(info['id'], []).append(i['nombre'])
    for i in items:
        info = i.get('mc') or {}
        if i['activo'] and len(ids.get(info.get('id'), [])) > 1:
            i['duplicado'] = [n for n in ids[info['id']] if n != i['nombre']]
    activos = [i for i in items if i['activo']]
    try:
        mods.guardar_cache_jar()
    except OSError:
        pass
    return {
        'hay': True, 'version': version, 'versiones': minecraft.para_jugar(), 'perfiles': minecraft.perfiles(),
        'ubicacion': u['id'] if u else None, 'items': items, 'conjuntos': mods.conjuntos(detector.ADMIN),
        'resumen': {
            'activos': len(activos),
            'no': sum(1 for i in activos if i['estado'] in ('no', 'dudoso')),
            'duplicados': sum(1 for v in ids.values() if len(v) > 1),
            'sin_dato': sum(1 for i in activos if i['estado'] is None),
        },
    }


# ---------- 23/12: instalar mods tal como se bajan (instalar_mods.py) ----------
# Tocar "Ver en Nexus" en una ficha deja a Save Room mirando tus Descargas una hora: si aparece un mod, el latido avisa
# a la pagina, que ofrece instalarlo en ese juego mostrando antes a donde va cada cosa.
_esperando_mod = {}


def ubicacion_principal(j):
    for u in j.get('mods') or []:
        if u.get('existe') and not u.get('soloVer') and u.get('id') != 'workshop':
            return u
    if j.get('vortex'):
        raise ValueError(f'Los mods de {j["nombre"]} los administra Vortex: instalalo desde ahí (arrastrá el archivo a Vortex o bajalo con «Mod Manager Download»).')
    raise ValueError(f'Todavía no sé dónde van los mods de {j["nombre"]}: seguí las instrucciones de la página del mod.')


def descarga_nueva():
    e = _esperando_mod
    if not e or time.time() > e['hasta']:
        return None
    for ruta in instalar_mods.nuevas_descargas(e['desde']):
        if ruta not in e['vistos']:
            e['vistos'].add(ruta)
            return {'id': e['id'], 'nombre': e['nombre'], 'archivo': os.path.basename(ruta), 'ruta': ruta}
    return None


def _de_descargas(ruta):
    r, d = os.path.normcase(os.path.realpath(str(ruta or ''))), os.path.normcase(os.path.realpath(instalar_mods.descargas()))
    if not r.startswith(d + os.sep) or not os.path.isfile(r):
        raise ValueError('Solo instalo mods que estén en tu carpeta de Descargas.')
    return os.path.realpath(ruta)


def plan_mod(j, ruta):
    u, inst = ubicacion_principal(j), j.get('instalacion')
    p = instalar_mods.planear(ruta, u, inst)
    return {'archivo': os.path.basename(ruta), 'lugares': instalar_mods.resumen(p['plan'], u, inst),
            'choques': [os.path.basename(c) for c in p['choques'][:5]], 'cuantosChoques': len(p['choques'])}


def instalar_mod(j, ruta):
    u, inst = ubicacion_principal(j), j.get('instalacion')
    p = instalar_mods.planear(ruta, u, inst)
    hechos = instalar_mods.instalar(ruta, p['plan'])
    respaldos.anotar(j['nombre'], 'instalar mod', f'{os.path.basename(ruta)}: {len(hechos)} archivos (' +
                     ', '.join(f"{x['archivos']} a {x['lugar']}" for x in instalar_mods.resumen(p['plan'], u, inst)) + ')')
    return len(hechos)


def subir_mod(j, u, nombre, datos):
    if u.get('soloVer'):
        raise ValueError('En esta carpeta no se instalan mods desde acá.')
    nombre = os.path.basename(nombre)
    if not nombre or nombre.startswith('.'):
        raise ValueError('Nombre de archivo no válido.')
    os.makedirs(u['ruta'], exist_ok=True)
    if nombre.lower().endswith(instalar_mods.COMPRIMIDOS) and (u.get('filtro') or u.get('motor') == 'Bethesda' or not nombre.lower().endswith('.zip')):
        with tempfile.TemporaryDirectory(prefix='saveroom-subida-') as tmp:
            arch = os.path.join(tmp, nombre)
            with open(arch, 'wb') as f:
                f.write(datos)
            p = instalar_mods.planear(arch, u, j.get('instalacion'))
            hechos = instalar_mods.instalar(arch, p['plan'])
        respaldos.anotar(j['nombre'], 'instalar mod', f'{nombre}: {len(hechos)} archivos')
        return f'{len(hechos)} archivos'
    if u.get('filtro') and not any(nombre.lower().endswith(f) for f in u['filtro']):
        raise ValueError('Acá van solo archivos ' + ', '.join(u['filtro']) + '.')
    if nombre.lower().endswith('.zip') and not u.get('filtro'):
        destino = os.path.join(u['ruta'], os.path.splitext(nombre)[0])
        if os.path.exists(destino):
            raise FileExistsError(f'Ya existe «{os.path.basename(destino)}» en la carpeta de mods.')
        tmp = destino + '.zip.parcial'
        with open(tmp, 'wb') as f:
            f.write(datos)
        try:
            with zipfile.ZipFile(tmp) as z:
                for m in z.namelist():
                    if m.startswith('/') or '..' in m.replace('\\', '/').split('/'):
                        raise ValueError('El .zip tiene rutas raras: descomprimilo a mano.')
                z.extractall(destino)
        finally:
            os.remove(tmp)
        respaldos.anotar(j['nombre'], 'instalar mod', f'{nombre} descomprimido en {destino}')
        return destino
    destino = os.path.join(u['ruta'], nombre)
    if os.path.exists(destino):
        raise FileExistsError(f'Ya hay un «{nombre}» en esa carpeta.')
    with open(destino, 'wb') as f:
        f.write(datos)
    respaldos.anotar(j['nombre'], 'instalar mod', f'{nombre} copiado a {u["ruta"]}')
    return destino


def armar_supercarpeta():
    if not plataforma.ES_WINDOWS:
        raise OSError('Armar la supercarpeta de accesos directos solo anda en Windows.')
    r = plataforma.powershell('-ExecutionPolicy', 'Bypass', '-File', ARMAR, timeout=300)
    salida = (r.stdout or b'').decode('utf-8', 'replace').strip().splitlines()
    if r.returncode != 0:
        raise RuntimeError('armar-juegos.ps1 falló: ' + (r.stderr or b'').decode('utf-8', 'replace')[-400:])
    return salida[-1] if salida else 'Listo.'


def disco():
    raiz = 'C:\\' if plataforma.ES_WINDOWS else '/'
    t, usado, libre = shutil.disk_usage(raiz)
    return {'total': t, 'libre': libre}


def discos(lista):
    """Una barra por disco: el del sistema y cada uno donde haya un juego instalado (Steam, Xbox, Epic... en D:, E:).
    Las unidades de la nube (Google Drive) no cuentan aunque tengan algo."""
    locales = plataforma.unidades_locales()
    sistema = 'C:\\' if plataforma.ES_WINDOWS else '/'
    usadas = [sistema] + sorted({u for j in lista if j.get('instalado') for u in [plataforma.unidad_de(j.get('instalacion'))]
                                 if u and u in locales and u != sistema})
    res = []
    for u in usadas:
        try:
            t, _, libre = shutil.disk_usage(u)
        except OSError:
            continue
        res.append({'unidad': u.rstrip('\\') or u, 'raiz': u, 'total': t, 'libre': libre})
    return res


# ---------- HTTP ----------

_conexion = {'t': 0, 'en': True}


def en_linea(forzar=False):
    """Hay internet si se puede abrir una conexion a alguno de estos servidores (DNS publicos y YouTube).
    Se recuerda 10 segundos: la pagina pregunta seguido y cada prueba sin internet tarda hasta 1,5 s."""
    import socket
    if not forzar and time.time() - _conexion['t'] < 10:
        return _conexion['en']
    en = False
    for host, puerto in (('1.1.1.1', 443), ('8.8.8.8', 53), ('www.youtube.com', 443)):
        try:
            socket.create_connection((host, puerto), timeout=1.5).close()
            en = True
            break
        except OSError:
            continue
    _conexion.update(t=time.time(), en=en)
    return en

class Manejador(BaseHTTPRequestHandler):
    server_version = 'AdministradorDeJuegos/1'

    def log_message(self, *a):
        pass

    def _host_ok(self):
        return self.headers.get('Host', '') in (f'127.0.0.1:{PUERTO}', f'localhost:{PUERTO}')

    def _enviar(self, codigo, cuerpo, tipo='application/json; charset=utf-8', extra=None):
        if isinstance(cuerpo, (dict, list)):
            cuerpo = json.dumps(cuerpo, ensure_ascii=False).encode('utf-8')
        elif isinstance(cuerpo, str):
            cuerpo = cuerpo.encode('utf-8')
        comprimido = False
        if tipo.startswith('application/json') and len(cuerpo) > 20000 and 'gzip' in self.headers.get('Accept-Encoding', ''):
            cuerpo, comprimido = gzip.compress(cuerpo, 5), True   # la lista de juegos pesa ~190 KB: viaja en ~30
        self.send_response(codigo)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(cuerpo)))
        if comprimido:
            self.send_header('Content-Encoding', 'gzip')
            self.send_header('Vary', 'Accept-Encoding')
        if 'Cache-Control' not in (extra or {}):   # si el pedido trae su propio cache, no se pisa con no-store
            self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(cuerpo)

    def _enviar_archivo(self, p, tipo, cc):
        # archivo con validador (etag por ruta, fecha y tamaño): si el navegador ya lo tiene, 304 sin leer el disco
        st = os.stat(p)
        etag = '"%x-%x-%x"' % (zlib.crc32(p.encode('utf-8', 'replace')), st.st_mtime_ns, st.st_size)
        extra = {'Cache-Control': cc, 'ETag': etag,
                 'Last-Modified': email.utils.formatdate(st.st_mtime, usegmt=True)}
        if etag in self.headers.get('If-None-Match', ''):
            self.send_response(304)
            for k, v in extra.items():
                self.send_header(k, v)
            self.end_headers()
            return
        with open(p, 'rb') as f:
            cuerpo = f.read()
        return self._enviar(200, cuerpo, tipo, extra)

    def _enviar_video(self, p, tipo=None):
        total = os.path.getsize(p)
        ini, fin = 0, total - 1
        rango = self.headers.get('Range', '')
        m = re.match(r'bytes=(\d*)-(\d*)', rango)
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                ini = int(m.group(1))
                fin = min(int(m.group(2)) if m.group(2) else total - 1, total - 1)
            else:
                ini = max(0, total - int(m.group(2)))
        fin = min(fin, ini + 4 * 2**20 - 1)   # de a 4 MB como mucho: el navegador pide el resto cuando lo necesita
        self.send_response(206 if rango else 200)
        self.send_header('Content-Type', tipo or mimetypes.guess_type(p)[0] or 'video/mp4')
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(fin - ini + 1))
        if rango:
            self.send_header('Content-Range', f'bytes {ini}-{fin}/{total}')
        self.send_header('Cache-Control', 'private, max-age=600')
        self.end_headers()
        with open(p, 'rb') as f:
            f.seek(ini)
            restante = fin - ini + 1
            while restante > 0:
                trozo = f.read(min(256 * 1024, restante))
                if not trozo:
                    break
                self.wfile.write(trozo)
                restante -= len(trozo)

    def _error(self, e):
        msg = str(e) or e.__class__.__name__
        if isinstance(e, PermissionError) and getattr(e, 'winerror', None) == 5:
            msg = 'Windows no dejó escribir en esa carpeta (falta permiso). Probá abrirla y hacerlo a mano.'
        elif isinstance(e, PermissionError) and getattr(e, 'winerror', None) == 32:
            msg = 'Un archivo está en uso. Cerrá el juego (o su launcher) y probá de nuevo.'
        if not isinstance(e, (ValueError, LookupError, FileNotFoundError, FileExistsError, PermissionError)):
            log(traceback.format_exc())
        self._enviar(400, {'error': msg})

    def do_GET(self):
        if not self._host_ok():
            return self._enviar(403, {'error': 'host'})
        url = urllib.parse.urlparse(self.path)
        q = dict(urllib.parse.parse_qsl(url.query))
        ruta = url.path
        try:
            if ruta in ('/', '/index.html', '/overlay'):   # /overlay: la ventanita de la musica encima del juego (Tauri)
                with open(os.path.join(WEB, 'overlay.html' if ruta == '/overlay' else 'index.html'), encoding='utf-8') as f:
                    html = f.read().replace('__TOKEN__', TOKEN)
                return self._enviar(200, html, 'text/html; charset=utf-8')
            if ruta.startswith('/web/'):
                archivo = os.path.normpath(os.path.join(WEB, ruta[5:]))
                if not archivo.startswith(WEB + os.sep) or not os.path.isfile(archivo):
                    return self._enviar(404, {'error': 'no existe'})
                tipo = 'font/woff2' if archivo.endswith('.woff2') else 'application/manifest+json' if archivo.endswith('.webmanifest') else (mimetypes.guess_type(archivo)[0] or 'application/octet-stream')
                if tipo.startswith('text/') or tipo.endswith('javascript'):
                    tipo += '; charset=utf-8'
                return self._enviar_archivo(archivo, tipo, 'no-cache')   # se revalida siempre: un cambio de codigo se ve al toque
            if ruta.startswith('/arte/'):
                _, _, jid, clase = ruta.split('/')
                p = buscar(urllib.parse.unquote(jid))['_arte'].get(clase)
                if not p:
                    return self._enviar(404, {'error': 'sin arte'})
                return self._enviar_archivo(p, mimetypes.guess_type(p)[0] or 'image/jpeg', 'max-age=86400')
            if ruta == '/mc-icono':
                j = buscar('minecraft')
                u = next(x for x in j['mods'] if x.get('minecraft'))
                nombre = os.path.basename(q.get('archivo', ''))
                base = u['ruta'] if q.get('activo') == '1' else u['desactivados']
                info = mods.info_jar(os.path.join(base, nombre)) or {}
                if not info.get('icono'):
                    return self._enviar(404, {'error': 'sin icono'})
                return self._enviar(200, mods.icono_jar(os.path.join(base, nombre), info['icono']), 'image/png',
                                    {'Cache-Control': 'max-age=3600'})
            if ruta == '/spotify/entrar':   # se navega (no es fetch): token en la direccion
                if q.get('t') != TOKEN:
                    return self._enviar(403, {'error': 'token'})
                return self._enviar(302, b'', 'text/plain', {'Location': spotify.url_entrar()})
            if ruta == '/spotify/vuelta':   # viene de Spotify: se valida con el "state" guardado
                try:
                    spotify.vuelta(q.get('code'), q.get('state'))
                    destino = '/?spotify=ok'
                except Exception as e:
                    destino = '/?spotify=' + urllib.parse.quote(str(e)[:200] or q.get('error', 'error'))
                return self._enviar(302, b'', 'text/plain', {'Location': destino})
            if ruta == '/fondo-archivo':   # <video> del visor: token en la direccion
                if q.get('t') != TOKEN:
                    return self._enviar(403, {'error': 'token'})
                p = fondos.archivo(q.get('id', ''))
                if os.path.splitext(p)[1].lower() in fondos.IMAGENES:
                    return self._enviar_archivo(p, mimetypes.guess_type(p)[0] or 'image/jpeg', 'private, max-age=600')
                return self._enviar_video(p)
            if ruta == '/fondo-vista':   # <img>: token en la direccion
                if q.get('t') != TOKEN:
                    return self._enviar(403, {'error': 'token'})
                p = fondos.vista(q.get('id', ''), q.get('animada') == '1')
                return self._enviar_archivo(p, mimetypes.guess_type(p)[0] or 'image/jpeg', 'max-age=86400')
            if ruta in ('/musica/tema', '/musica/tapa'):   # las <audio> e <img> no mandan encabezados: token en la direccion
                if q.get('t') != TOKEN:
                    return self._enviar(403, {'error': 'token'})
                if ruta == '/musica/tapa':
                    p = musica.ruta_tapa(q.get('id', ''))
                    return self._enviar_archivo(p, mimetypes.guess_type(p)[0] or 'image/jpeg', 'max-age=86400')
                p = musica.ruta_tema(q.get('id', ''), q.get('f', ''), int(q.get('n', -1)))
                return self._enviar_video(p, AUDIO_TIPOS.get(os.path.splitext(p)[1].lower()))
            if ruta == '/captura':
                # las <img> no mandan encabezados: el token viaja en la direccion
                if q.get('t') != TOKEN:
                    return self._enviar(403, {'error': 'token'})
                c = personal.capturas(buscar(q.get('id', '')))
                imgs = c['lista_videos'] if q.get('video') == '1' else c['imagenes']
                n = int(q.get('n', -1))
                if not 0 <= n < len(imgs):
                    return self._enviar(404, {'error': 'no existe'})
                p = imgs[n]['ruta']
                if q.get('video') == '1':
                    return self._enviar_video(p)
                if q.get('chica') == '1':   # para las grillas
                    m = fondos.miniatura(p)
                    if m != p:
                        return self._enviar_archivo(m, 'image/jpeg', 'private, max-age=600')
                return self._enviar_archivo(p, mimetypes.guess_type(p)[0] or 'image/png', 'private, max-age=600')
            if ruta in ('/widget/estado', '/widget/tapa'):   # el widget de la Game Bar (sin token, con su encabezado)
                if self.headers.get('X-Save-Room-Widget') != '1':
                    return self._enviar(403, {'error': 'widget'})
                if ruta == '/widget/estado':
                    return self._enviar(200, widget_estado())
                tid = (_widget['estado'] or {}).get('tapa_id')
                if not tid:
                    return self._enviar(404, {'error': 'sin tapa'})
                p = musica.ruta_tapa(tid)
                return self._enviar_archivo(p, mimetypes.guess_type(p)[0] or 'image/jpeg', 'no-cache')
            if self.headers.get('X-Token') != TOKEN:
                return self._enviar(403, {'error': 'Recargá la página (F5).'})
            if ruta == '/api/replay':   # el paso a paso de Steam Replay se va solo cuando algun año ya es publico
                return self._enviar(200, replay_publico())
            if ruta == '/api/openxbl':   # solo si hay clave guardada (la clave nunca sale de la PC hacia la pagina)
                return self._enviar(200, {'hay': bool(openxbl_clave())})
            if ruta == '/api/descripcion':
                return self._enviar(200, descripcion(q.get('id', '')))
            if ruta == '/api/version':
                return self._enviar(200, version_nueva(q.get('forzar') == '1'))
            if ruta == '/api/espacio':
                return self._enviar(200, espacio.listar(juegos()))
            if ruta == '/api/bienvenida':   # el primer arranque: donde guarda cada cosa y que encontro
                return self._enviar(200, bienvenida())
            if ruta == '/api/conexion':   # navigator.onLine solo mira la placa de red: esto prueba internet de verdad
                return self._enviar(200, {'en_linea': en_linea(q.get('forzar') == '1')})
            if ruta == '/api/musica':
                # rapido=1 (22/12, al abrir): con la lista de juegos que ya haya, sin esperar la deteccion (10 s en frio),
                # asi la musica arranca durante la intro. La pagina la vuelve a pedir completa despues de los juegos.
                js = (_estado['juegos'] or None) if q.get('rapido') == '1' else juegos()
                return self._enviar(200, {'discos': musica.para_pagina(js), 'carpeta': musica.MUSICA,
                                          'para_bajar': musica.para_bajar_pagina(js or []),
                                          'spotify_app': spotify_instalado()})
            if ruta == '/api/juegos':
                lista = juegos(q.get('refrescar') == '1')
                aviso, _super['aviso'] = _super['aviso'], None   # el aviso se muestra una sola vez
                return self._enviar(200, {'juegos': lista, 'midiendo': _estado['midiendo'], 'disco': disco(), 'discos': discos(lista),
                                          'sugerencias': _estado['sugerencias'], 'partidasSolas': _estado.pop('partidas_solas', []), 'actualizado': _estado['t'],
                                          'supercarpeta': {'trabajando': _super['trabajando'], 'aviso': aviso},
                                          'opiniones': personal.opiniones(), 'estados': personal.estados(), 'ajustes': personal.ajustes(),
                                          'cuenta_steam': steam.cuentas().get(detector.CUENTA['id'] or '', {}).get('nombre')})
            if ruta == '/api/juego':
                return self._enviar(200, detalle(buscar(q.get('id', ''))))
            if ruta == '/api/spotify':
                return self._enviar(200, spotify.estado())
            if ruta == '/api/spotify/token':
                return self._enviar(200, {'token': spotify.token()})
            if ruta == '/api/spotify/lista':
                return self._enviar(200, {'temas': spotify.lista(q.get('id', ''))})
            if ruta == '/api/spotify/datos':
                return self._enviar(200, spotify.datos())
            if ruta == '/api/spotify/album':
                return self._enviar(200, spotify.album(q.get('id', '')))
            if ruta == '/api/spotify/buscar':
                return self._enviar(200, spotify.buscar(q.get('q', '')))
            # YouTube Music con tu cuenta (en el apartado de Spotify, con el interruptor)
            if ruta == '/api/ytmusic':
                return self._enviar(200, ytmusica.estado())
            if ruta == '/api/ytmusic/datos':
                return self._enviar(200, ytmusica.datos(q.get('forzar') == '1'))
            if ruta == '/api/ytmusic/lista':
                return self._enviar(200, ytmusica.lista(q.get('id', '')))
            if ruta == '/api/ytmusic/album':
                return self._enviar(200, ytmusica.album(q.get('id', '')))
            if ruta == '/api/ytmusic/alternativa':   # otra version del mismo tema, si esa no se deja ver fuera de YouTube
                return self._enviar(200, {'vids': ytmusica.alternativas(q.get('titulo', ''), q.get('artista', ''),
                                                                       [v for v in q.get('evitar', '').split(',') if v])})
            if ruta == '/api/ytmusic/buscar':
                return self._enviar(200, ytmusica.buscar(q.get('q', '')))
            if ruta == '/api/youtube/capitulos':
                return self._enviar(200, {'capitulos': youtube.capitulos(q.get('v', ''))})
            if ruta == '/api/ventana':
                return self._enviar(200, {'instalada': bool(app_instalada())})
            if ruta == '/api/youtube':
                return self._enviar(200, {'resultados': youtube.buscar(q.get('q', ''))})
            if ruta == '/api/capturas/todas':   # la galeria: las de todos los juegos juntas, de la mas nueva a la mas vieja
                todas = []
                for j in juegos():
                    if j.get('capturas'):
                        todas += [{'id': j['id'], 'nombre': j['nombre'], 'n': i, 'fecha': x['fecha']} for i, x in enumerate(personal.capturas(j)['imagenes'])]
                todas.sort(key=lambda x: -x['fecha'])
                return self._enviar(200, {'capturas': todas[:600], 'total': len(todas)})
            if ruta == '/api/fondos/capturas':   # en "Tuyos": las ultimas capturas de cada juego, para ponerlas de fondo
                grupos = []
                for j in juegos():
                    if not j.get('capturas'):
                        continue
                    c = personal.capturas(j)
                    if c['imagenes']:
                        grupos.append({'id': j['id'], 'nombre': j['nombre'], 'total': c['total'],
                                       'fotos': [{'n': i, 'fecha': x['fecha'], 'ruta': x['ruta']} for i, x in enumerate(c['imagenes'][:5])]})
                grupos.sort(key=lambda g: -g['fotos'][0]['fecha'])
                return self._enviar(200, {'grupos': grupos})
            if ruta == '/api/fondos':
                return self._enviar(200, {**fondos.listar(), 'corriendo': fondos.corriendo(), 'pausado': fondos.pausado()})
            if ruta == '/api/modrinth':
                return self._enviar(200, modrinth.buscar(q.get('q', ''), q.get('tipo', 'mod'), q.get('version', ''),
                                                         q.get('orden', ''), q.get('categoria', ''), int(q.get('desde', 0) or 0)))
            if ruta == '/api/modrinth/categorias':
                return self._enviar(200, {'categorias': modrinth.categorias(q.get('tipo', 'mod'))})
            if ruta == '/api/minecraft':
                return self._enviar(200, datos_minecraft(q.get('version')))
            if ruta == '/api/navegador':
                return self._enviar(200, {'juegos': juegos_navegador()})
            if ruta == '/api/abrir/opciones':   # desde donde se puede abrir (Script Extender, el .exe, la tienda)
                return self._enviar(200, opciones_abrir(buscar(q.get('id', ''))))
            if ruta == '/api/fusiones':
                return self._enviar(200, fusiones.panel(juegos()))
            if ruta == '/api/nexus':   # la tienda de mods de un juego en Nexus (pestana Mods)
                j = buscar(q.get('juego', ''))
                dom = nexus.dominio(j['nombre'], j.get('nexus'), j.get('steam'))
                m = motores.detectar(j.get('instalacion'), j.get('exe'), j['id']) if j.get('instalado') else None
                info = motores.MOTORES.get((m or {}).get('motor') or '', {})
                r = {'dominio': dom, 'motor': m, 'herramientas': [{'t': t, 'url': u} for t, u in info.get('herramientas', [])],
                     'sitios': motores.sitios((m or {}).get('motor'), j['nombre'])}
                if dom and q.get('lista') != '0':
                    r.update(nexus.mods(dom['dominio'], q.get('q', ''), q.get('orden', 'votos'), int(q.get('desde', 0) or 0)))
                return self._enviar(200, r)
            if ruta == '/api/nexus/cruce':   # mods del anfitrion que nombran al invitado (Fusiones)
                j = buscar(q.get('anfitrion', ''))
                dom = nexus.dominio(j['nombre'], j.get('nexus'), j.get('steam'))
                if not dom:
                    return self._enviar(200, {'dominio': None, 'resultados': [], 'total': 0})
                return self._enviar(200, {'dominio': dom, **nexus.cruce(dom['dominio'], q.get('invitado', ''))})
            if ruta == '/api/estadisticas':
                r = {'meses': personal.horas_por_mes()}
                if q.get('anios'):
                    r['anios'] = historia_por_anio(r['meses'], q.get('replay') == '1')
                    r['replay_desde'] = 2022   # Steam arma un Replay por año desde 2022
                return self._enviar(200, r)
            if ruta == '/api/registro':
                return self._enviar(200, respaldos.leer_registro(None, 100))
            return self._enviar(404, {'error': 'no existe'})
        except Exception as e:
            self._error(e)

    def do_POST(self):
        if not self._host_ok():
            return self._enviar(403, {'error': 'host'})
        url = urllib.parse.urlparse(self.path)
        q = dict(urllib.parse.parse_qsl(url.query))
        ruta = url.path
        if ruta == '/api/adios' and q.get('t') == TOKEN:
            _adios[0] = time.time()
            return self._enviar(200, {})
        if ruta == '/widget/control' and self.headers.get('X-Save-Room-Widget') == '1':
            try:
                d = json.loads(self.rfile.read(min(int(self.headers.get('Content-Length') or 0), 4096)) or b'{}')
                widget_orden(str(d.get('que', '')), d.get('v'))
                return self._enviar(200, {'ok': True})
            except (ValueError, TypeError) as e:
                return self._enviar(400, {'error': str(e)})
        if self.headers.get('X-Token') != TOKEN:
            return self._enviar(403, {'error': 'Recargá la página (F5).'})
        largo = int(self.headers.get('Content-Length') or 0)
        try:
            if ruta == '/api/fondos/subir':
                if largo > 4 * 1024 ** 3:
                    raise ValueError('El archivo es demasiado grande.')
                nombre = os.path.basename(q.get('nombre', ''))
                tmp = os.path.join(fondos.CACHE, 'subiendo' + os.path.splitext(nombre)[1].lower())
                os.makedirs(fondos.CACHE, exist_ok=True)
                with open(tmp, 'wb') as f:
                    resto = largo
                    while resto:
                        b = self.rfile.read(min(resto, 1 << 20))
                        if not b:
                            break
                        f.write(b); resto -= len(b)
                try:
                    fid = fondos.crear(tmp, os.path.splitext(nombre)[0], mover=True)
                finally:
                    if os.path.exists(tmp):
                        os.remove(tmp)
                return self._enviar(200, {'ok': True, 'id': fid})
            if ruta == '/api/datos/importar':
                if largo > 200 * 1024 ** 2:
                    raise ValueError('Ese archivo es demasiado grande para ser una exportación de Save Room.')
                r = datos_personales.importar(self.rfile.read(largo))
                _estado['t'] = 0
                return self._enviar(200, r)
            if ruta == '/api/subir':
                if largo > 2 * 1024 ** 3:
                    raise ValueError('El archivo es demasiado grande.')
                datos = self.rfile.read(largo)
                j = buscar(q.get('id', ''))
                destino = subir_mod(j, ubicacion(j, q.get('ubicacion', '')), q.get('nombre', ''), datos)
                return self._enviar(200, {'ok': True, 'destino': destino})
            d = json.loads(self.rfile.read(largo) or b'{}') if largo else {}
            if ruta == '/api/latido':
                _ultimo_latido[0] = time.time(); _hubo_pagina[0] = True; _adios[0] = 0
                if d.get('mirar'):
                    sesiones.despertar()
                return self._enviar(200, {'jugando': sesiones.jugando(), 'terminadas': terminadas_desde(int(d.get('desde') or 0)), 'descargaMod': descarga_nueva(),
                                          'ultima': _terminadas['n']})
            if ruta == '/api/cerrar':
                threading.Timer(0.5, lambda: os._exit(0)).start()
                return self._enviar(200, {})
            if ruta == '/api/abrir':
                j = buscar(d['id'])
                hizo = respaldo_antes_de_jugar(j)
                pausar_fondo_para_jugar('abriendo')
                if d.get('con') in ('se', 'exe', 'tienda') and d.get('recordar'):
                    recordar_abrir(j, d['con'])
                abrir_juego(j, d.get('con') if d.get('con') in ('se', 'exe', 'tienda') else None)
                b = plataforma.bateria()
                return self._enviar(200, {'ok': True, 'respaldo': hizo, 'bateria': b if b and not b['enchufada'] else None})
            if ruta == '/api/version/instalar':   # baja el instalador nuevo y lo abre
                if simular_version():
                    raise ValueError('Es una simulación: no se baja nada.')
                bajar_e_instalar()
                return self._enviar(200, {'ok': True})
            if ruta == '/api/elegir-exe':   # la ventana de Windows para elegir el .exe de un juego (Agregar un juego)
                p = plataforma.elegir_archivo('Elegí el archivo que abre el juego', 'Juegos (*.exe;*.lnk;*.bat)|*.exe;*.lnk;*.bat')
                return self._enviar(200, {'ruta': p, 'nombre': detector.nombre_sugerido(p) if p else ''})
            if ruta == '/api/elegir-imagen':   # para la portada de un juego
                p = plataforma.elegir_archivo('Elegí una imagen', 'Imágenes (*.png;*.jpg;*.jpeg;*.webp)|*.png;*.jpg;*.jpeg;*.webp',
                                              os.path.join(os.path.expanduser('~'), 'Pictures'))
                return self._enviar(200, {'ruta': p})
            if ruta == '/api/juego/agregar':
                jid = detector.agregar_juego(d.get('exe'), d.get('nombre'))
                if d.get('portada'):
                    try:
                        juegos(refrescar=True)
                        detector.configurar(buscar(jid), 'portada', d['portada'])
                    except Exception as e:
                        log(f'portada del juego agregado: {e}')
                juegos(refrescar=True)
                return self._enviar(200, {'id': jid})
            if ruta == '/api/openxbl/clave':   # pegar la clave de OpenXBL: se prueba y se guarda en datos/
                return self._enviar(200, openxbl_guardar(d.get('clave')))
            if ruta == '/api/steam/cuenta':   # de que cuenta de Steam salen las horas y los juegos sin instalar (0 = sola)
                c = int(d.get('id') or 0)
                if c and str(c) not in steam.cuentas():
                    raise ValueError('Esa cuenta de Steam no está en esta PC.')
                personal.guardar_ajuste('cuentaSteam', c)
                juegos(refrescar=True)
                return self._enviar(200, cuentas_steam())
            if ruta == '/api/ajustes':   # la Configuracion: los numeros de los respaldos
                clave, valor = d.get('clave'), int(d.get('valor') or 0)
                if clave not in AJUSTES_EDITABLES or not 1 <= valor <= (4 if clave == 'respaldoModo' else 9999):
                    raise ValueError('Ese valor no se puede guardar.')
                personal.guardar_ajuste(clave, valor)
                return self._enviar(200, {'ajustes': personal.ajustes()})
            if ruta == '/api/app/desinstalar':
                return self._enviar(200, desinstalar(bool(d.get('datos'))))
            if ruta == '/api/drive':   # prender o apagar la copia de los respaldos en Google Drive
                activar = bool(d.get('activar'))
                if activar and not respaldos.drive_destino():
                    raise ValueError('No encontré Google Drive en esta PC. Instalá Google Drive para computadoras y volvé a probar.')
                personal.guardar_ajuste('copiaDrive', 1 if activar else 0)
                n = respaldos.sincronizar_drive() if activar else 0
                return self._enviar(200, {'carpeta': respaldos.drive_destino(), 'activo': activar, 'copiando': n})
            if ruta == '/api/version/avance':
                return self._enviar(200, dict(_bajando))
            if ruta == '/api/datos/exportar':
                r = datos_personales.exportar()
                plataforma.mostrar_en_carpeta(r['ruta'], True)
                return self._enviar(200, r)
            if ruta == '/api/replay/abrir':   # el Steam Replay de un año, en Steam: ahi se hace publico con un toque
                anio, cuenta = int(d.get('anio') or 0), steam.cuenta_principal()
                if not cuenta or not 2022 <= anio <= time.localtime().tm_year:
                    raise ValueError('No hay Steam Replay de ese año.')
                sid = 76561197960265728 + int(cuenta)
                plataforma.abrir(f'steam://openurl/https://store.steampowered.com/replay/{sid}/{anio}')
                return self._enviar(200, {'ok': True})
            if ruta == '/api/hltb':   # cuanto dura: la busqueda del juego en HowLongToBeat, en tu navegador
                j = buscar(d['id'])
                webbrowser.open('https://howlongtobeat.com/?q=' + urllib.parse.quote(j['nombre']))
                return self._enviar(200, {'ok': True})
            if ruta == '/api/version/abrir':   # las notas de la version nueva, en GitHub
                u = _version['ultima']
                if not u or not str(u.get('url', '')).startswith(f'https://github.com/{REPO}/'):
                    raise ValueError('No hay una versión nueva para abrir.')
                webbrowser.open(u['url'])
                return self._enviar(200, {'ok': True})
            if ruta == '/api/espacio/liberar':
                return self._enviar(200, {'n': espacio.liberar(str(d.get('ruta', '')))})
            if ruta == '/api/steam/descargas':   # la pantalla de Descargas de Steam: ahi se sigue o se empieza una actualizacion
                plataforma.abrir('steam://open/downloads')
                return self._enviar(200, {'ok': True})
            if ruta == '/api/bajar-musica':   # le pide a Steam que baje una banda sonora tuya
                if not any(x['id'] == str(d.get('id')) for x in musica.para_bajar()):
                    raise ValueError('Esa banda sonora no está entre las tuyas para bajar.')
                plataforma.abrir(f"steam://install/{d['id']}")
                return self._enviar(200, {'ok': True})
            if ruta == '/api/buscar-musica':   # abre la busqueda en Spotify o YouTube: no pide cuenta ni clave
                return self._enviar(200, {'donde': buscar_musica(d.get('donde'), str(d.get('q', ''))[:120])})
            if ruta == '/api/instalar':   # abre la tienda: la tienda pregunta donde y cuando
                j = buscar(d['id'])
                donde = d.get('donde') or (j['tienda'] if j['tienda'] != 'otra' else None)
                if not donde:
                    raise ValueError('Elegí desde qué tienda instalarlo.')
                return self._enviar(200, {'donde': instalar(j, donde, d.get('recordar'))})
            if ruta == '/api/configurar':   # pestaña Configuracion: anota en el catalogo, no toca archivos
                j = buscar(d['id'])
                detector.configurar(j, d['campo'], d.get('valor') or '')
                que = {'tienda': 'tienda', 'abrirDirecto': 'cómo se abre', 'fondo': 'fondo', 'portada': 'portada',
                       'partidaAgregar': 'carpeta de partidas agregada', 'partidaQuitar': 'carpeta de partidas quitada'}.get(d['campo'], d['campo'])
                respaldos.anotar(j['nombre'], 'configuración', f"{que}: {d.get('valor') or 'como estaba originalmente'}")
                juegos(refrescar=True)
                return self._enviar(200, {'ok': True})
            if ruta == '/api/desinstalar':
                # Nunca borra nada por su cuenta: abre la ventana de desinstalar de Steam (que pregunta)
                # o la lista de aplicaciones de Windows para los demas.
                j = buscar(d['id'])
                if not j['instalado']:
                    raise ValueError('Este juego no está instalado.')
                copia = copiar_mods(j)   # primero se guardan los mods: si falla, no se abre nada
                if j['tienda'] == 'steam' and str(j.get('steam') or '').isdigit():
                    plataforma.abrir(f"steam://uninstall/{j['steam']}")
                    return self._enviar(200, {'modo': 'steam', 'copia': copia})
                plataforma.abrir('ms-settings:appsfeatures')
                return self._enviar(200, {'modo': 'windows', 'copia': copia})
            if ruta == '/api/ocultar':   # solo lo esconde de la pagina: no toca ningun archivo del juego
                j = buscar(d['id'])
                cat = detector.leer_catalogo()
                lista = [x for x in cat.get('ocultos', []) if x != j['id']]
                if d.get('ocultar', True):
                    lista.append(j['id'])
                cat['ocultos'] = sorted(lista)
                detector.guardar_catalogo(cat)
                j['oculto'] = bool(d.get('ocultar', True))
                return self._enviar(200, {'ok': True})
            if ruta == '/api/carpeta':
                abrir_carpeta(d['ruta'], d.get('seleccionar'))
                return self._enviar(200, {'ok': True})
            if ruta == '/api/mod':
                j = buscar(d['id'])
                r = mods.alternar(j['nombre'], ubicacion(j, d['ubicacion']), d['nombre'], bool(d['activar']))
                return self._enviar(200, {'ok': True, **r})
            if ruta == '/api/fondos/carpeta':   # la de tus fondos (o la de uno, seleccionado)
                if d.get('id') and fondos.es_foto(d['id']):
                    plataforma.mostrar_en_carpeta(fondos.archivo(d['id']), True)
                elif d.get('id'):
                    plataforma.mostrar_en_carpeta(os.path.dirname(fondos.archivo(d['id'])), False)
                else:
                    os.makedirs(fondos.PROPIOS, exist_ok=True)
                    plataforma.mostrar_en_carpeta(fondos.PROPIOS, False)
                return self._enviar(200, {'ok': True})
            if ruta == '/api/fondos/poner':
                fondos.poner(d['id'])
                return self._enviar(200, {'ok': True})
            if ruta == '/api/ventana/instalar':   # en la ventana suelta Brave no ofrece instalar: se abre en una pestaña comun
                nav = navegador()
                if not nav:
                    raise LookupError('No encontré Brave ni Edge.')
                subprocess.Popen([nav, '--new-window', f'http://127.0.0.1:{PUERTO}/?instalar=1'])
                return self._enviar(200, {'ok': True})
            if ruta == '/api/spotify/client':
                spotify.poner_client_id(d.get('client_id'))
                return self._enviar(200, spotify.estado())
            if ruta == '/api/spotify/salir':
                spotify.salir()
                return self._enviar(200, spotify.estado())
            if ruta == '/api/ytmusic/conectar':
                return self._enviar(200, ytmusica.conectar(d.get('encabezados')))
            if ruta == '/api/ytmusic/salir':
                return self._enviar(200, ytmusica.salir())
            if ruta == '/api/fondos/borrar':
                fondos.borrar(d['id'])
                return self._enviar(200, {'ok': True})
            if ruta == '/api/fondos/desde-captura':
                j = buscar(d['id'])
                c = personal.capturas(j)
                lista = c['lista_videos'] if d.get('video') else c['imagenes']
                x = lista[int(d['n'])]
                fid = fondos.de_archivo(x['ruta']) or fondos.crear(x['ruta'], f"{j['nombre']} {time.strftime('%Y-%m-%d', time.localtime(x.get('fecha') or time.time()))}")
                if d.get('poner'):
                    fondos.poner(fid)
                return self._enviar(200, {'ok': True, 'id': fid})
            if ruta == '/api/fondos/arrancar':
                fondos.arrancar()
                return self._enviar(200, {'ok': True})
            if ruta == '/api/fondos/pausa':
                return self._enviar(200, {'ok': True, 'pausado': fondos.pausar(bool(d.get('pausar')))})
            if ruta == '/api/fondos/mostrar':
                fondos.mostrar()
                return self._enviar(200, {'ok': True})
            if ruta == '/api/fondos/sacar':
                fondos.sacar()
                return self._enviar(200, {'ok': True})
            if ruta == '/api/mc/conjunto':
                j = buscar('minecraft')
                u = next(x for x in j['mods'] if x.get('minecraft'))
                que = d.get('accion')
                if que == 'guardar':
                    return self._enviar(200, {'conjuntos': mods.guardar_conjunto(detector.ADMIN, u, d.get('nombre'))})
                if que == 'borrar':
                    return self._enviar(200, {'conjuntos': mods.borrar_conjunto(detector.ADMIN, d.get('nombre'))})
                r = mods.usar_conjunto(j['nombre'], detector.ADMIN, u, d.get('nombre'))
                juegos(refrescar=True)
                return self._enviar(200, {'ok': True, **r})
            if ruta == '/api/mod/papelera':
                j = buscar(d['id'])
                r = mods.a_papelera(j['nombre'], ubicacion(j, d['ubicacion']), d['nombre'], bool(d.get('activo', True)))
                juegos(refrescar=True)
                return self._enviar(200, {'ok': True, **r})
            if ruta == '/api/modrinth/abrir':   # la pagina de Modrinth (o CurseForge) en tu navegador
                url = str(d.get('url', ''))
                if not url.startswith('https://') or (urllib.parse.urlparse(url).hostname or '') not in ('modrinth.com', 'www.curseforge.com'):
                    raise ValueError('Esa dirección no la abro.')
                webbrowser.open(url)
                return self._enviar(200, {'ok': True})
            if ruta == '/api/widget/ordenes':   # espera abierta: vuelve apenas el widget deja una orden
                return self._enviar(200, widget_esperar_ordenes(float(d.get('esperar') or 20)))
            if ruta == '/api/widget/estado':   # la pagina cuenta que suena; se lleva las ordenes del widget
                return self._enviar(200, widget_estado_de_la_pagina(d.get('estado')))
            if ruta == '/api/navegador/abrir':
                return self._enviar(200, {'en': abrir_en_navegador(str(d.get('id', '')))})
            if ruta == '/api/vortex/abrir':   # Administrar en Vortex
                vortex.abrir(buscar(d.get('id', '')).get('vortex'))
                return self._enviar(200, {'ok': True})
            if ruta == '/api/mods/esperar':   # se abrio Nexus desde una ficha: mirar Descargas una hora
                j = buscar(d.get('id', ''))
                if j.get('vortex'):   # lo baja Vortex (Mod Manager Download): no hace falta mirar Descargas
                    return self._enviar(200, {'ok': True, 'vortex': True})
                _esperando_mod.clear()
                _esperando_mod.update(id=j['id'], nombre=j['nombre'], desde=time.time() - 5, hasta=time.time() + 3600, vistos=set())
                return self._enviar(200, {'ok': True})
            if ruta == '/api/mods/plan':
                return self._enviar(200, plan_mod(buscar(d.get('id', '')), _de_descargas(d.get('ruta'))))
            if ruta == '/api/mods/instalar':
                j = buscar(d.get('id', ''))
                n = instalar_mod(j, _de_descargas(d.get('ruta')))
                juegos(refrescar=True)
                return self._enviar(200, {'ok': True, 'archivos': n})
            if ruta == '/api/navegador/agregar':   # un juego HTML tuyo (el contenido viaja en el cuerpo)
                return self._enviar(200, agregar_juego_html(d.get('nombre'), d.get('html')))
            if ruta == '/api/navegador/sitio':   # un sitio tuyo (solo https)
                return self._enviar(200, agregar_sitio(d.get('url'), d.get('titulo')))
            if ruta == '/api/navegador/quitar':
                (quitar_sitio if str(d.get('id', '')).startswith('sitio-') else quitar_juego_html)(d.get('id'))
                return self._enviar(200, {'ok': True})
            if ruta == '/api/fusiones/abrir':   # un proyecto, una herramienta o un mod de Nexus, en el navegador
                url = str(d.get('url', ''))
                if not enlace_permitido(url):
                    raise ValueError('Esa dirección no la abro.')
                webbrowser.open(url)
                return self._enviar(200, {'ok': True})
            if ruta == '/api/modrinth/instalar':
                j = buscar('minecraft')
                tipo = d.get('tipo', 'mod')
                u = next((x for x in j['mods'] if (x.get('minecraft') if tipo == 'mod' else x.get('mcpack') == {'shader': 'shader', 'resourcepack': 'recursos'}.get(tipo))), None)
                if not u:
                    raise LookupError('No encontré la carpeta para eso.')
                nombre, url_f, vmod = modrinth.archivo_para(d['proyecto'], tipo, d.get('version', ''))
                nombre = os.path.basename(nombre)
                destino = os.path.join(u['ruta'], nombre)
                if os.path.exists(destino) or (u.get('desactivados') and os.path.exists(os.path.join(u['desactivados'], nombre))):
                    raise FileExistsError(f'Ya tenés «{nombre}».')
                os.makedirs(u['ruta'], exist_ok=True)
                modrinth.bajar(url_f, destino)
                respaldos.anotar(j['nombre'], 'bajar de Modrinth', destino)
                juegos(refrescar=True)
                return self._enviar(200, {'ok': True, 'nombre': nombre, 'version': vmod})
            if ruta == '/api/mod/crear-carpeta':
                j = buscar(d['id'])
                u = ubicacion(j, d['ubicacion'])
                if os.path.isdir(u['ruta']):
                    raise FileExistsError('Esa carpeta ya existe.')
                os.makedirs(u['ruta'])
                respaldos.anotar(j['nombre'], 'crear carpeta de mods', u['ruta'])
                juegos(refrescar=True)
                return self._enviar(200, {'ok': True})
            if ruta == '/api/mod/respaldar-carpeta':
                j = buscar(d['id'])
                return self._enviar(200, {'ok': True, 'respaldo': respaldos.respaldar_carpeta(j['nombre'], ubicacion(j, d['ubicacion'])['ruta'])})
            if ruta == '/api/respaldar':
                j = buscar(d['id'])
                return self._enviar(200, {'ok': True, 'respaldo': respaldos.respaldar_partidas(j['nombre'], j['partidas'])})
            if ruta == '/api/restaurar':
                j = buscar(d['id'])
                return self._enviar(200, {'ok': True, **respaldos.restaurar(j['nombre'], d['archivo'], j['partidas'])})
            if ruta == '/api/respaldo/papelera':
                j = buscar(d['id'])
                respaldos.borrar_respaldo(j['nombre'], d['archivo'], d.get('tipo', 'Partidas'))
                return self._enviar(200, {'ok': True})
            if ruta == '/api/opinion':
                j = buscar(d['id'])
                return self._enviar(200, {'ok': True, 'opinion': personal.guardar_opinion(j['id'], d.get('texto'), d.get('estrellas'))})
            if ruta == '/api/estado-juego':   # para jugar, en curso, terminado o lo dejaste (vacio lo saca)
                j = buscar(d['id'])
                return self._enviar(200, {'ok': True, 'estado': personal.guardar_estado(j['id'], d.get('estado') or '')})
            if ruta == '/api/sugerencia' and d.get('accion') in ('aceptar-todas', 'descartar-todas'):
                for s in list(_estado['sugerencias']):
                    if d['accion'] == 'aceptar-todas':
                        detector.agregar_partida(s['nombre'], s['ruta'])
                    else:
                        detector.descartar_sugerencia(s['ruta'])
                juegos(refrescar=True)
                return self._enviar(200, {'ok': True})
            if ruta == '/api/sugerencia':
                if d['accion'] == 'aceptar':
                    detector.agregar_partida(d['nombre'], d['ruta'])
                else:
                    detector.descartar_sugerencia(d['ruta'])
                juegos(refrescar=True)
                return self._enviar(200, {'ok': True})
            return self._enviar(404, {'error': 'no existe'})
        except Exception as e:
            self._error(e)


def vigilante(srv):
    """Apaga el servidor cuando ya no hay ninguna pagina abierta."""
    inicio = time.time()
    while True:
        time.sleep(5)
        ahora = time.time()
        if _adios[0] and ahora - _adios[0] > 15 and _ultimo_latido[0] < _adios[0]:
            break
        if _hubo_pagina[0] and ahora - _ultimo_latido[0] > 300:
            break
        if not _hubo_pagina[0] and ahora - inicio > 600:
            break
    detector._guardar_cache()
    os._exit(0)


NOMBRE_APP = 'Juegos'   # el "name" de web\app.webmanifest: asi se llama el acceso que Brave crea al instalarla


def app_instalada():
    """Si la pagina esta instalada como app de Brave (asi tiene la barra de arriba propia, sin la de Windows),
    devuelve [brave.exe, --profile-directory=..., --app-id=...] sacado del acceso directo que Brave creo al instalarla."""
    menu = plataforma.menu_inicio()
    if not menu:   # fuera de Windows no hay accesos .lnk: se abre con --app
        return None
    for carpeta in ('Brave Apps', 'Aplicaciones de Brave'):
        lnk = os.path.join(menu, carpeta, NOMBRE_APP + '.lnk')
        if not os.path.isfile(lnk):
            continue
        guardado = os.path.join(AQUI, '..', 'datos', 'ventana.json')
        try:
            with open(guardado, encoding='utf-8') as f:
                v = json.load(f)
            if v.get('mtime') == os.path.getmtime(lnk) and os.path.isfile(v['exe']):
                return v['comando']
        except (OSError, ValueError, KeyError):
            pass
        ps = ('$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:LNK); $s.TargetPath; $s.Arguments')
        r = plataforma.powershell('-Command', ps, text=True, timeout=20, env=dict(os.environ, LNK=lnk))
        partes = r.stdout.strip().splitlines()
        if len(partes) < 2 or '--app-id=' not in partes[1]:
            continue
        exe, args = partes[0].strip(), partes[1].split()
        comando = [exe] + [a for a in args if a.startswith(('--profile-directory=', '--app-id='))]
        primera = not os.path.isfile(guardado)
        try:
            with open(guardado, 'w', encoding='utf-8') as f:
                json.dump({'mtime': os.path.getmtime(lnk), 'exe': exe, 'comando': comando}, f)
        except OSError:
            pass
        if primera:   # recien instalada: los accesos directos pasan a usar su identificador (asi se agrupan en la barra de tareas)
            plataforma.powershell_suelto('-ExecutionPolicy', 'Bypass', '-File', os.path.join(AQUI, '..', 'instalar-accesos.ps1'))
        return comando
    return None


def abrir_ventana(url):
    # Instalada como app de Brave: se abre asi (la barra de arriba es la de la pagina).
    instalada = app_instalada()
    if instalada:
        subprocess.Popen(instalada + ['--autoplay-policy=no-user-gesture-required'])
        return
    # Si no, Brave (o Edge) con --app.
    nav = navegador()
    if nav:
        subprocess.Popen([nav, f'--app={url}', '--window-size=1440,900', '--autoplay-policy=no-user-gesture-required'])
    else:
        webbrowser.open(url)


navegador = plataforma.navegador


class Servidor(ThreadingHTTPServer):
    # En Windows, SO_REUSEADDR deja que DOS servidores usen el mismo puerto a la vez: se apaga para
    # que abrir el administrador de nuevo reuse el que ya esta prendido en vez de sumar otro.
    allow_reuse_address = False
    allow_reuse_port = False
    daemon_threads = True


def main():
    global PUERTO
    if '--puerto' in sys.argv:   # --puerto N: otro puerto (para pruebas); sin la opcion, el de siempre
        PUERTO = int(sys.argv[sys.argv.index('--puerto') + 1])
    url = f'http://127.0.0.1:{PUERTO}/'
    try:
        srv = Servidor(('127.0.0.1', PUERTO), Manejador)
    except OSError:   # ya esta abierto: solo mostrar la ventana
        if '--sin-ventana' not in sys.argv:
            abrir_ventana(url)
        return
    threading.Thread(target=juegos, daemon=True).start()   # empieza a detectar mientras abre la ventana
    threading.Thread(target=servir_juegos_html, daemon=True).start()   # tus juegos HTML, en su propio puerto
    if '--puerto' not in sys.argv:   # las pruebas usan otro puerto: ahi no se anotan sesiones
        # la lista que ya esta en memoria: la vigia no dispara la deteccion (esa corre cuando la pagina la pide)
        threading.Thread(target=sesiones.vigilar, args=(lambda: _estado['juegos'], _al_empezar, _al_terminar, _cada_vuelta, log), daemon=True).start()
    if '--siempre' not in sys.argv:   # --siempre: no se apaga solo (para pruebas)
        threading.Thread(target=vigilante, args=(srv,), daemon=True).start()
    if '--sin-ventana' not in sys.argv:
        abrir_ventana(url)
    log('servidor abierto')
    srv.serve_forever()


if __name__ == '__main__':
    main()
