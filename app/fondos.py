"""Wallpaper Engine: ver los fondos que tenes, cual esta puesto, ponerlo y sacarlo.
Las vistas previas animadas pesan: se guarda una imagen quieta (primer cuadro) una sola vez y la animada se pide al pasar el mouse."""
import os, json, shutil, subprocess, time, threading
import steam, detector, plataforma

WE = os.path.join(steam.STEAM, 'steamapps', 'common', 'wallpaper_engine')
WORKSHOP = os.path.join(steam.STEAM, 'steamapps', 'workshop', 'content', '431960')
CACHE = os.path.join(detector.ADMIN, 'cache', 'fondos')
FFMPEG = plataforma.ffmpeg()
TIPOS = {'video': 'Video', 'scene': 'Escena', 'web': 'Web', 'application': 'Programa'}


def hay():
    return os.path.isfile(os.path.join(WE, 'wallpaper64.exe'))


def _carpetas():
    # los que vienen con Wallpaper Engine (defaultprojects) no se muestran: solo tus suscripciones y los tuyos
    for base, origen in ((WORKSHOP, 'workshop'), (os.path.join(WE, 'projects', 'myprojects'), 'propio')):
        if os.path.isdir(base):
            for e in os.scandir(base):
                if e.is_dir() and os.path.isfile(os.path.join(e.path, 'project.json')):
                    yield e, origen


def puestos():
    """Rutas (carpetas) de los fondos puestos ahora, segun config.json de Wallpaper Engine."""
    try:
        with open(os.path.join(WE, 'config.json'), encoding='utf-8') as f:
            c = json.load(f)
    except (OSError, ValueError):
        return set()
    res = set()
    for v in c.values():
        if isinstance(v, dict):
            sel = ((v.get('general') or {}).get('wallpaperconfig') or {}).get('selectedwallpapers') or {}
            for m in sel.values():
                if m.get('file'):
                    res.add(os.path.normcase(os.path.dirname(os.path.normpath(m['file']))))
    return res


_lista = [None, None]   # (firma, fondos): se relee solo si cambio alguna carpeta de fondos


def _firma():
    f = []
    for p in (WORKSHOP, os.path.join(WE, 'projects', 'myprojects'), os.path.join(WE, 'projects', 'defaultprojects'),
              os.path.join(steam.STEAM, 'steamapps', 'workshop', 'appworkshop_431960.acf')):   # quien se suscribio a cada uno
        try:
            f.append(os.path.getmtime(p))
        except OSError:
            f.append(0)
    return tuple(f)


def listar():
    if not hay():
        return {'hay': False}
    firma = _firma()
    if _lista[0] != firma:
        _lista[0], _lista[1] = firma, _leer_todos()
        if not _limpio[0]:
            _limpio[0] = True
            threading.Thread(target=_limpiar_vistas, daemon=True).start()
    ya, fijados = puestos(), _fijados()
    fondos = [{**x, 'puesto': x['_ruta'] in ya, 'fijado': fijados.get(x['id'], 0)} for x in _lista[1]]
    fondos += fotos_para_lista(fijados, any(x['puesto'] for x in fondos) and corriendo())
    fondos.sort(key=lambda x: (not x['puesto'], -x['fecha']))
    return {'hay': True, 'fondos': [{k: v for k, v in x.items() if k != '_ruta'} for x in fondos]}


_limpio = [False]   # la limpieza de vistas corre una sola vez por arranque


def _limpiar_vistas():
    """Borra de cache/fondos las imagenes quietas de fondos que ya no estan (cache regenerable, no datos tuyos)."""
    try:
        if not os.path.isdir(WORKSHOP) or not os.path.isdir(CACHE):   # sin la carpeta del workshop no se sabe que sobra: no se toca nada
            return
        hay_ids = {e.name for e, _ in _carpetas()}
        base = os.path.join(WE, 'projects', 'defaultprojects')   # los que vienen con Wallpaper Engine tambien se respetan
        if os.path.isdir(base):
            hay_ids |= {e.name for e in os.scandir(base) if e.is_dir()}
        if not hay_ids:
            return
        for e in os.scandir(CACHE):
            nombre, ext = os.path.splitext(e.name)
            if e.is_file() and ext.lower() == '.jpg' and nombre not in hay_ids:
                try:
                    os.remove(e.path)
                except OSError:
                    pass
    except OSError:
        pass


def _de_otros():
    """Fondos del workshop suscriptos por OTRA cuenta de la PC (familia de Steam): comparten la carpeta, pero no son tuyos."""
    cuenta = detector.cuenta_steam()
    if not cuenta:
        return set()
    try:
        acf = steam.leer_vdf(os.path.join(steam.STEAM, 'steamapps', 'workshop', 'appworkshop_431960.acf'))
        det = acf['AppWorkshop']['WorkshopItemDetails']
    except (OSError, ValueError, KeyError, TypeError):
        return set()
    return {fid for fid, v in det.items() if isinstance(v, dict) and v.get('subscribedby') not in (None, '', str(cuenta))}


def _leer_todos():
    res = []
    otros = _de_otros()
    for e, origen in _carpetas():
        if origen == 'workshop' and e.name in otros:
            continue
        try:
            with open(os.path.join(e.path, 'project.json'), encoding='utf-8-sig') as f:
                p = json.load(f)
        except (OSError, ValueError):
            continue
        prev = p.get('preview') or ''
        tipo = TIPOS.get((p.get('type') or '').lower(), p.get('type') or '')
        if os.path.splitext(p.get('gestorOrigen') or '')[1].lower() in IMAGENES:
            tipo = 'Foto'   # armado desde una imagen: por dentro es un video quieto
        res.append({'id': e.name, 'titulo': p.get('title') or e.name, 'tipo': tipo,
                    'origen': origen, 'animada': prev.lower().endswith('.gif'), 'hay_vista': os.path.isfile(os.path.join(e.path, prev)) if prev else False,
                    '_ruta': os.path.normcase(os.path.normpath(e.path)), 'fecha': int(e.stat().st_mtime),
                    'etiquetas': p.get('tags') or []})
    return res


def _carpeta(fid):
    for e, _ in _carpetas():
        if e.name == fid:
            return e.path
    raise LookupError('No encontré ese fondo.')


def vista(fid, animada=False):
    """Ruta de la vista previa: la original si se pide animada; si no, una imagen quieta guardada en cache."""
    if es_foto(fid):
        return miniatura(ruta_foto(fid))
    d = _carpeta(fid)
    with open(os.path.join(d, 'project.json'), encoding='utf-8-sig') as f:
        prev = os.path.join(d, os.path.basename(json.load(f).get('preview') or ''))
    if not os.path.isfile(prev):
        raise FileNotFoundError('Sin vista previa.')
    if animada or not prev.lower().endswith('.gif') or not FFMPEG:
        return prev
    quieta = os.path.join(CACHE, fid + '.jpg')
    if not os.path.isfile(quieta) or os.path.getmtime(quieta) < os.path.getmtime(prev):
        os.makedirs(CACHE, exist_ok=True)
        subprocess.run([FFMPEG, '-v', 'quiet', '-y', '-i', prev, '-frames:v', '1', '-vf', 'scale=320:-2', '-q:v', '4', quieta],
                       timeout=20, creationflags=plataforma.SIN_VENTANA)
    return quieta if os.path.isfile(quieta) else prev


# listar procesos tarda casi medio segundo: se recuerda unos segundos (se olvida al arrancar o pausar)
_visto = {'t': 0.0, 'pid': None}


def _pid(fresco=False):
    """El proceso de Wallpaper Engine (o None si esta cerrado)."""
    ahora = time.monotonic()
    if fresco or ahora - _visto['t'] > 3:
        _visto['pid'] = next((pid for nombre, pid in plataforma.procesos() if nombre in ('wallpaper64.exe', 'wallpaper32.exe')), None)
        _visto['t'] = ahora
    return _visto['pid']


def corriendo():
    """Si Wallpaper Engine esta abierto."""
    return _pid() is not None


# Wallpaper Engine no guarda ni dice si el fondo esta en pausa: se recuerda la pausa que pidio la app,
# atada al proceso (si Wallpaper Engine se reinicia, vuelve a andar y la pausa ya no cuenta)
_pausa = {'pid': None}


def pausado():
    return _pausa['pid'] is not None and _pausa['pid'] == _pid()


def pausar(si):
    _control('pause' if si else 'play')
    _pausa['pid'] = _pid(True) if si else None
    return pausado()


def mostrar():
    """Abre la ventana de Wallpaper Engine (si ya esta andando, la trae al frente)."""
    if hay():
        subprocess.Popen([os.path.join(WE, 'wallpaper64.exe')], cwd=WE)


def arrancar():
    if hay() and _pid(True) is None:
        subprocess.Popen([os.path.join(WE, 'wallpaper64.exe')], cwd=WE, creationflags=plataforma.SIN_VENTANA)
        _visto['t'] = 0.0


def _control(*args):
    subprocess.Popen([os.path.join(WE, 'wallpaper64.exe'), '-control', *args], cwd=WE, creationflags=plataforma.SIN_VENTANA)


# los propios que pusiste de fondo desde el Gestor, con la hora: "Ultimo fijado" muestra solo esos
FIJADOS = os.path.join(detector.ADMIN, 'datos', 'fondos-fijados.json')


def _fijados():
    try:
        with open(FIJADOS, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _anotar_fijado(fid):
    f = _fijados()
    f[fid] = int(time.time())
    os.makedirs(os.path.dirname(FIJADOS), exist_ok=True)
    with open(FIJADOS, 'w', encoding='utf-8') as g:
        json.dump(f, g, ensure_ascii=False, indent=1)


def archivo(fid):
    """El video (o la foto) de un fondo propio, para verlo en el visor."""
    if es_foto(fid):
        return ruta_foto(fid)
    d = _carpeta(fid)
    if os.path.normcase(os.path.dirname(d)) != os.path.normcase(PROPIOS):
        raise PermissionError('Solo los fondos tuyos se ven en el visor.')
    with open(os.path.join(d, 'project.json'), encoding='utf-8-sig') as f:
        p = os.path.join(d, os.path.basename(json.load(f).get('file') or ''))
    if not os.path.isfile(p):
        raise FileNotFoundError('No encontré el archivo del fondo.')
    return p


def poner(fid, monitor=None):
    if es_foto(fid):
        return poner_foto(fid)
    d = _carpeta(fid)
    if os.path.normcase(os.path.dirname(d)) == os.path.normcase(PROPIOS):
        _anotar_fijado(fid)
    args = ['openWallpaper', '-file', os.path.join(d, 'project.json')]
    if monitor is not None:
        args += ['-monitor', str(int(monitor))]
    _control(*args)
    _pausa['pid'] = None   # el fondo nuevo arranca andando


def sacar():
    _control('closeWallpaper')


PROPIOS = os.path.join(WE, 'projects', 'myprojects')
VIDEOS = ('.mp4', '.webm', '.mkv', '.mov', '.avi')
IMAGENES = ('.png', '.jpg', '.jpeg', '.webp', '.bmp')


def crear(origen, titulo, mover=False):
    """Arma un fondo propio de Wallpaper Engine (carpeta en myprojects con project.json y vista previa).
    Un video se usa tal cual; una imagen queda como foto para el fondo normal de Windows (no necesita Wallpaper Engine)."""
    if os.path.splitext(origen)[1].lower() in IMAGENES:
        return crear_foto(origen, titulo)
    if not hay():
        raise LookupError('No encontré Wallpaper Engine.')
    ext = os.path.splitext(origen)[1].lower()
    if ext not in VIDEOS + IMAGENES:
        raise ValueError('Solo videos (mp4, webm, mkv, mov) o imágenes (png, jpg, webp).')
    if ext in IMAGENES and not FFMPEG:
        raise LookupError('Para usar una imagen hace falta ffmpeg.')
    titulo = (titulo or os.path.splitext(os.path.basename(origen))[0]).strip()[:80]
    base = ''.join(c if c.isalnum() or c in ' -_' else '_' for c in titulo).strip() or 'fondo'
    carpeta, k = os.path.join(PROPIOS, base), 2
    while os.path.exists(carpeta):
        carpeta, k = os.path.join(PROPIOS, f'{base} {k}'), k + 1
    os.makedirs(carpeta)
    try:
        if ext in IMAGENES:
            archivo = 'fondo.mp4'
            subprocess.run([FFMPEG, '-v', 'quiet', '-y', '-loop', '1', '-framerate', '1', '-i', origen, '-t', '10', '-r', '1',
                            # como mucho 4K: las capturas del modo foto pueden medir 12000 px y el codificador revienta (o tarda minutos)
                            '-vf', "scale='min(3840,iw)':'min(2160,ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2",
                            '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-pix_fmt', 'yuv420p',
                            os.path.join(carpeta, archivo)], timeout=120, check=True, creationflags=plataforma.SIN_VENTANA)
        else:
            archivo = 'fondo' + ext
            (shutil.move if mover else shutil.copy2)(origen, os.path.join(carpeta, archivo))
        prev = 'preview.jpg'
        if FFMPEG:
            subprocess.run([FFMPEG, '-v', 'quiet', '-y', '-i', origen if ext in IMAGENES else os.path.join(carpeta, archivo),
                            '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', os.path.join(carpeta, prev)],
                           timeout=30, creationflags=plataforma.SIN_VENTANA)
        with open(os.path.join(carpeta, 'project.json'), 'w', encoding='utf-8') as f:
            # gestorOrigen: de que archivo salio (asi una captura que ya es fondo no se vuelve a armar)
            json.dump({'file': archivo, 'preview': prev, 'title': titulo, 'type': 'video', 'tags': ['Propio'],
                       'gestorOrigen': os.path.normcase(os.path.normpath(origen))}, f, ensure_ascii=False, indent=1)
    except Exception:
        shutil.rmtree(carpeta, ignore_errors=True)
        raise
    finally:
        _lista[0] = None   # la carpeta se crea antes que su project.json: sin esto la lista podia quedar vieja sin el fondo nuevo
    return os.path.basename(carpeta)


def de_archivo(origen):
    """El fondo propio que ya se armo con ese archivo (una captura usada antes), o None."""
    clave = os.path.normcase(os.path.normpath(origen))
    for fid, x in _fotos().items():
        if x.get('origen') == clave:
            return fid
    if os.path.isdir(PROPIOS):
        for e in os.scandir(PROPIOS):
            try:
                with open(os.path.join(e.path, 'project.json'), encoding='utf-8-sig') as f:
                    if json.load(f).get('gestorOrigen') == clave:
                        return e.name
            except (OSError, ValueError, AttributeError):
                continue
    return None


def borrar(fid):
    """Solo los propios (myprojects) van a la Papelera; los del Workshop se borran desuscribiendose."""
    if es_foto(fid):
        return borrar_foto(fid)
    d = _carpeta(fid)
    if os.path.normcase(os.path.dirname(d)) != os.path.normcase(PROPIOS):
        raise ValueError('Ese fondo es del Workshop: se borra desuscribiéndote desde Steam.')
    if os.path.normcase(os.path.normpath(d)) in puestos():
        sacar()
    import respaldos
    respaldos.a_la_papelera(d)
    _lista[0] = None


def miniatura(origen, ancho=480):
    """Copia chica (jpg de 480 px) de una captura, para las grillas: las originales pueden medir 12000 px
    y el navegador tardaba en dibujarlas (y calentaba la compu). Se hace una vez; sin ffmpeg, la original."""
    if not FFMPEG:
        return origen
    import hashlib
    destino = os.path.join(CACHE, 'mini', hashlib.sha1(os.path.normcase(origen).encode('utf-8')).hexdigest()[:20] + '.jpg')
    try:
        if not os.path.isfile(destino) or os.path.getmtime(destino) < os.path.getmtime(origen):
            os.makedirs(os.path.dirname(destino), exist_ok=True)
            subprocess.run([FFMPEG, '-v', 'quiet', '-y', '-i', origen, '-frames:v', '1', '-vf', f'scale={ancho}:-2', '-q:v', '4', destino],
                           timeout=30, creationflags=plataforma.SIN_VENTANA)
    except (OSError, subprocess.SubprocessError):
        return origen
    return destino if os.path.isfile(destino) else origen


# ---------- 16/12: fotos como fondo normal de Windows ----------
# Una foto fija no necesita Wallpaper Engine: se guarda una copia (jpg, como mucho 4K) en datos\fondos-fotos
# y se pone con el fondo de Windows. Consumo cero; Wallpaper Engine queda para los fondos que se mueven.
FOTOS = os.path.join(detector.ADMIN, 'datos', 'fondos-fotos')
_INDICE_FOTOS = os.path.join(FOTOS, 'fotos.json')


def _fotos():
    try:
        with open(_INDICE_FOTOS, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _guardar_fotos(d):
    os.makedirs(FOTOS, exist_ok=True)
    with open(_INDICE_FOTOS, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, indent=1)


def es_foto(fid):
    return str(fid).startswith('foto-') and fid in _fotos()


def ruta_foto(fid):
    x = _fotos().get(fid)
    if not x:
        raise FileNotFoundError('No encontré esa foto.')
    p = os.path.join(FOTOS, x['archivo'])
    if not os.path.isfile(p):
        raise FileNotFoundError('No encontré el archivo de esa foto.')
    return p


def crear_foto(origen, titulo, fecha=None, clave_origen=None):
    """Guarda una foto para usarla de fondo de Windows. Devuelve su id."""
    titulo = (titulo or os.path.splitext(os.path.basename(origen))[0]).strip()[:80]
    base = 'foto-' + (''.join(c if c.isalnum() or c in '-_' else '-' for c in titulo).strip('-') or 'fondo')[:60]
    indice = _fotos()
    fid, k = base, 2
    while fid in indice:
        fid, k = f'{base}-{k}', k + 1
    os.makedirs(FOTOS, exist_ok=True)
    archivo = fid + '.jpg'
    destino = os.path.join(FOTOS, archivo)
    if FFMPEG:
        subprocess.run([FFMPEG, '-v', 'quiet', '-y', '-i', origen, '-frames:v', '1',
                        '-vf', "scale='min(3840,iw)':'min(2160,ih)':force_original_aspect_ratio=decrease", '-q:v', '2', destino],
                       timeout=60, creationflags=plataforma.SIN_VENTANA)
    if not os.path.isfile(destino):   # sin ffmpeg (o si fallo): la imagen tal cual
        archivo = fid + os.path.splitext(origen)[1].lower()
        destino = os.path.join(FOTOS, archivo)
        shutil.copy2(origen, destino)
    indice[fid] = {'titulo': titulo, 'archivo': archivo, 'fecha': int(fecha or time.time()),
                   'origen': clave_origen if clave_origen is not None else os.path.normcase(os.path.normpath(origen))}
    _guardar_fotos(indice)
    return fid


def _fondo_windows_actual():
    if os.name != 'nt':
        return ''
    import ctypes
    b = ctypes.create_unicode_buffer(1024)
    ctypes.windll.user32.SystemParametersInfoW(0x0073, len(b), b, 0)   # SPI_GETDESKWALLPAPER
    return os.path.normcase(os.path.normpath(b.value)) if b.value else ''


def _poner_fondo_windows(ruta):
    if os.name != 'nt':
        raise OSError('Poner una foto de fondo por ahora anda solo en Windows.')
    import ctypes, winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Control Panel\Desktop', 0, winreg.KEY_SET_VALUE) as k:
        winreg.SetValueEx(k, 'WallpaperStyle', 0, winreg.REG_SZ, '10')   # rellenar la pantalla
        winreg.SetValueEx(k, 'TileWallpaper', 0, winreg.REG_SZ, '0')
    if not ctypes.windll.user32.SystemParametersInfoW(0x0014, 0, ruta, 3):   # SPI_SETDESKWALLPAPER, guardar y avisar
        raise OSError('Windows no quiso cambiar el fondo.')


def poner_foto(fid):
    p = ruta_foto(fid)
    if corriendo():
        sacar()   # si Wallpaper Engine tiene un fondo puesto, tapa al de Windows
    _poner_fondo_windows(p)
    _anotar_fijado(fid)


def borrar_foto(fid):
    p = ruta_foto(fid)
    import respaldos
    respaldos.a_la_papelera(p)
    indice = _fotos()
    indice.pop(fid, None)
    _guardar_fotos(indice)


def fotos_para_lista(fijados, hay_we_puesto):
    actual = _fondo_windows_actual()
    res = []
    for fid, x in _fotos().items():
        p = os.path.normcase(os.path.normpath(os.path.join(FOTOS, x['archivo'])))
        res.append({'id': fid, 'titulo': x['titulo'], 'tipo': 'Foto', 'origen': 'propio', 'animada': False, 'hay_vista': True,
                    'fecha': x.get('fecha', 0), 'etiquetas': ['Propio'], 'foto': True,
                    'puesto': p == actual and not hay_we_puesto, 'fijado': fijados.get(fid, 0)})
    return res


def migrar_fotos():
    """Los fondos propios de Wallpaper Engine que salieron de una imagen (videos quietos) pasan a ser fotos.
    La carpeta vieja va a la Papelera (se puede recuperar). Devuelve cuantas paso."""
    if not os.path.isdir(PROPIOS):
        return 0
    n, fijados = 0, _fijados()
    for e in list(os.scandir(PROPIOS)):
        try:
            with open(os.path.join(e.path, 'project.json'), encoding='utf-8-sig') as f:
                p = json.load(f)
        except (OSError, ValueError):
            continue
        if os.path.splitext(p.get('gestorOrigen') or '')[1].lower() not in IMAGENES:
            continue
        video = os.path.join(e.path, os.path.basename(p.get('file') or ''))
        if not os.path.isfile(video):
            continue
        fid = crear_foto(video, p.get('title') or e.name, fecha=int(e.stat().st_mtime), clave_origen=p.get('gestorOrigen'))
        if e.name in fijados:
            fijados[fid] = fijados.pop(e.name)
        import respaldos
        respaldos.a_la_papelera(e.path)
        n += 1
    os.makedirs(os.path.dirname(FIJADOS), exist_ok=True)
    with open(FIJADOS, 'w', encoding='utf-8') as g:
        json.dump(fijados, g, ensure_ascii=False, indent=1)
    _lista[0] = None
    return n
