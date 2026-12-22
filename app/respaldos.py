"""Respaldos: copias .zip de partidas y de mods, con registro de todo lo que se hace.

  MaguFiles\\Juegos\\Respaldos\\Partidas\\<Juego>\\AAAA-MM-DD HH-MM.zip
  MaguFiles\\Juegos\\Respaldos\\Mods\\<Juego>\\AAAA-MM-DD HH-MM-SS desactivar <mod>.zip
  MaguFiles\\Juegos\\Respaldos\\Registro de cambios.csv

Restaurar NO borra archivos que esten en la carpeta de partidas y no en el respaldo:
solo vuelve a poner los del respaldo. Antes de restaurar se hace otro respaldo automatico."""
import os, re, json, time, zipfile, csv, threading
import plataforma

U = os.path.expanduser('~')
# en esta PC van a MaguFiles\Juegos\Respaldos; en otra, a Documentos\Save Room\Respaldos
RAIZ = os.path.join(U, 'MaguFiles', 'Juegos', 'Respaldos') if os.path.isdir(os.path.join(U, 'MaguFiles')) \
    else os.path.join(U, 'Documents', 'Save Room', 'Respaldos')
REGISTRO = os.path.join(RAIZ, 'Registro de cambios.csv')
PONER_ICONO = os.path.join(U, 'Atención del dispositivo', 'Personalización del dispositivo', 'Iconización', 'Scripts', 'poner-icono.ps1')
_lock = threading.Lock()


def iconizar(carpeta, icono, descripcion):
    """Le pone su icono a una carpeta nueva con poner-icono.ps1 (que ademas la anota en el registro)."""
    if not os.path.isfile(PONER_ICONO):
        return False
    try:
        plataforma.powershell('-ExecutionPolicy', 'Bypass', '-File', PONER_ICONO,
                              '-Carpeta', carpeta, '-Icono', icono, '-Descripcion', descripcion, timeout=30)
        return True
    except Exception:
        return False


def carpeta_nueva(ruta, icono, descripcion):
    """Crea la carpeta si no existe y, si es nueva, la iconiza."""
    if os.path.isdir(ruta):
        return ruta
    os.makedirs(ruta, exist_ok=True)
    iconizar(ruta, icono, descripcion)
    return ruta


def _seguro(nombre):
    return re.sub(r'[<>:"/\\|?*]', '_', nombre).strip(' .') or 'juego'


def preparar_raiz():
    carpeta_nueva(RAIZ, 'respaldo', 'Respaldos de Save Room: partidas y mods')
    carpeta_nueva(os.path.join(RAIZ, 'Partidas'), 'respaldo', 'Copias .zip de las partidas de cada juego')
    carpeta_nueva(os.path.join(RAIZ, 'Mods'), 'respaldo', 'Copia de cada mod antes de activarlo o desactivarlo')


def anotar(juego, accion, detalle, archivo=''):
    preparar_raiz()
    with _lock:
        nuevo = not os.path.exists(REGISTRO)
        with open(REGISTRO, 'a', encoding='utf-8-sig' if nuevo else 'utf-8', newline='') as f:
            w = csv.writer(f, delimiter=';')
            if nuevo:
                w.writerow(['Fecha', 'Juego', 'Acción', 'Detalle', 'Respaldo'])
            w.writerow([time.strftime('%Y-%m-%d %H:%M:%S'), juego, accion, detalle, archivo])


def leer_registro(juego=None, n=60):
    try:
        with open(REGISTRO, encoding='utf-8-sig', newline='') as f:
            filas = list(csv.reader(f, delimiter=';'))[1:]
    except OSError:
        return []
    if juego:
        filas = [r for r in filas if len(r) > 1 and r[1] == juego]
    return [dict(zip(['fecha', 'juego', 'accion', 'detalle', 'respaldo'], r)) for r in filas[-n:]][::-1]


def _zip_carpetas(destino, fuentes, nota):
    """Arma un .zip con cada fuente en su propia carpeta (0, 1, ...) y un indice con la ruta original."""
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    tmp = destino + '.parcial'
    indice = {'creado': time.strftime('%Y-%m-%d %H:%M:%S'), 'nota': nota, 'fuentes': {}}
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED, compresslevel=5) as z:
        for i, f in enumerate(fuentes):
            clave = str(i)
            indice['fuentes'][clave] = f
            if os.path.isfile(f):
                z.write(f, f'{clave}/{os.path.basename(f)}')
                indice['fuentes'][clave] = {'ruta': f, 'archivo': True}
                continue
            for raiz, _, archivos in os.walk(f):
                for a in archivos:
                    p = os.path.join(raiz, a)
                    try:
                        z.write(p, f'{clave}/' + os.path.relpath(p, f).replace('\\', '/'))
                    except (OSError, ValueError):
                        pass   # archivos en uso o con fechas raras: se saltean
        z.writestr('respaldo.json', json.dumps(indice, ensure_ascii=False, indent=1))
    os.replace(tmp, destino)
    return destino


# ---------- copia en Google Drive (22/12) ----------
# Con Google Drive para computadoras instalado, "Mi unidad" aparece como una unidad mas (G:\Mi unidad). Si la copia esta
# prendida (ajuste copiaDrive), cada respaldo de partidas se copia tambien a Mi unidad\Save Room\Respaldos\Partidas y
# Drive lo sube solo. Los de mods no van: pueden pesar gigas.
DRIVE_NOMBRES = ('Mi unidad', 'My Drive', 'Meu Drive', 'Mon Drive', 'Meine Ablage', 'Il mio Drive')


def drive_unidad():
    """La carpeta "Mi unidad" de Google Drive para computadoras, o None si no esta instalado (o no esta abierto)."""
    if not plataforma.ES_WINDOWS:
        return None
    import ctypes, string
    for letra in string.ascii_uppercase[2:]:
        raiz = letra + ':\\'
        if not os.path.exists(raiz):
            continue
        etiqueta = ctypes.create_unicode_buffer(261)
        if not ctypes.windll.kernel32.GetVolumeInformationW(raiz, etiqueta, 261, None, None, None, None, 0):
            continue
        if 'google drive' not in etiqueta.value.lower():
            continue
        for n in DRIVE_NOMBRES:
            if os.path.isdir(raiz + n):
                return raiz + n
    for n in ('Google Drive', 'Google_Drive'):   # el programa viejo (Copia de seguridad y sincronizacion) usaba una carpeta
        p = os.path.join(U, n)
        for sub in DRIVE_NOMBRES + ('',):
            if os.path.isdir(os.path.join(p, sub)) and os.listdir(os.path.join(p, sub)):
                return os.path.join(p, sub).rstrip('\\')
    return None


def drive_destino():
    u = drive_unidad()
    return os.path.join(u, 'Save Room', 'Respaldos') if u else None


def _copia_drive_activa():
    import personal
    return personal.ajustes().get('copiaDrive') == 1


def copiar_a_drive(archivo):
    """Copia un respaldo de partidas a Drive (en un hilo: si Drive anda lento, el respaldo no espera)."""
    if not _copia_drive_activa():
        return
    def hacer():
        dest = drive_destino()
        if not dest:
            return
        try:
            import shutil
            final = os.path.join(dest, os.path.relpath(archivo, RAIZ))
            os.makedirs(os.path.dirname(final), exist_ok=True)
            shutil.copy2(archivo, final + '.parcial')
            os.replace(final + '.parcial', final)
        except (OSError, ValueError) as e:
            anotar('', 'copia en Drive', f'no se pudo copiar: {e}', archivo)
    threading.Thread(target=hacer, daemon=True).start()


def sincronizar_drive():
    """Copia a Drive los respaldos de partidas que todavia no estan (al prender la copia). Devuelve cuantos va a copiar."""
    dest = drive_destino()
    if not dest:
        raise ValueError('No encontré Google Drive en esta PC.')
    faltan = []
    base = os.path.join(RAIZ, 'Partidas')
    for raiz, _, archivos in os.walk(base):
        for a in archivos:
            if a.lower().endswith('.zip'):
                p = os.path.join(raiz, a)
                if not os.path.exists(os.path.join(dest, os.path.relpath(p, RAIZ))):
                    faltan.append(p)
    def hacer():
        import shutil
        for p in faltan:
            final = os.path.join(dest, os.path.relpath(p, RAIZ))
            try:
                os.makedirs(os.path.dirname(final), exist_ok=True)
                shutil.copy2(p, final + '.parcial')
                os.replace(final + '.parcial', final)
            except OSError:
                pass
        if faltan:
            anotar('', 'copia en Drive', f'{len(faltan)} respaldos copiados a {dest}')
    threading.Thread(target=hacer, daemon=True).start()
    return len(faltan)


def respaldar_partidas(juego, rutas, nota='manual'):
    if not rutas:
        raise ValueError('Este juego no tiene carpetas de partidas anotadas.')
    preparar_raiz()
    carpeta = carpeta_nueva(os.path.join(RAIZ, 'Partidas', _seguro(juego)), 'respaldo', f'Respaldos de partidas de {juego}')
    nombre = time.strftime('%Y-%m-%d %H-%M-%S')
    if nota != 'manual':
        nombre += ' ' + nota
    destino = _zip_carpetas(os.path.join(carpeta, nombre + '.zip'), rutas, nota)
    anotar(juego, 'respaldar partidas' if nota == 'manual' else 'respaldo automático', '; '.join(rutas), destino)
    copiar_a_drive(destino)
    return destino


AUTOMATICOS = (' antes de jugar.zip', ' al cerrar.zip')
GRANDE = 500 * 1024 * 1024   # partidas de mas de 500 MB no se respaldan solas (te avisa una vez)


def partidas_info(rutas, tope=50000):
    """(fecha del archivo mas nuevo, bytes en total) de las carpetas (o archivos) de partidas. Para decidir si hace falta
    un respaldo automatico: si nada cambio desde el ultimo, no. Corta a los `tope` archivos."""
    nuevo, peso, n = 0, 0, 0
    for r in rutas or []:
        if os.path.isfile(r):
            st = os.stat(r); nuevo = max(nuevo, st.st_mtime); peso += st.st_size; continue
        for base, _, archivos in os.walk(r):
            for a in archivos:
                try:
                    st = os.stat(os.path.join(base, a))
                except OSError:
                    continue
                nuevo = max(nuevo, st.st_mtime); peso += st.st_size; n += 1
                if n >= tope:
                    return int(nuevo), peso
    return int(nuevo), peso


def dejar_solo(juego, nuevo):
    """Modo "uno solo": borra (del todo, sin Papelera) los otros respaldos automaticos del juego, y su copia en Drive,
    para que quede solo `nuevo`. Es como pisar siempre el mismo. Los que hiciste a mano no se tocan nunca."""
    otros = [r for r in listar(juego) if r['archivo'].lower().endswith(AUTOMATICOS)
             and os.path.normcase(r['ruta']) != os.path.normcase(nuevo)]
    dest = drive_destino() if otros and _copia_drive_activa() else None
    for r in otros:
        for ruta in [r['ruta']] + ([os.path.join(dest, os.path.relpath(r['ruta'], RAIZ))] if dest else []):
            try:
                if os.path.isfile(ruta):
                    os.remove(ruta)
            except (OSError, ValueError):
                pass
    return len(otros)


def limpiar_automaticos(juego, quedarse=10):
    """Deja los ultimos `quedarse` respaldos automaticos (antes de jugar y al cerrar) de un juego y manda el resto a la
    Papelera. Los que hiciste a mano no se tocan nunca. Devuelve cuantos mando."""
    viejos = [r for r in listar(juego) if r['archivo'].lower().endswith(AUTOMATICOS)][max(1, quedarse):]
    dest = drive_destino() if viejos and _copia_drive_activa() else None
    for r in viejos:
        plataforma.a_la_papelera(r['ruta'])
        if dest:   # la copia en Drive sigue a la local: va a la papelera de Drive (30 dias para recuperarla)
            copia = os.path.join(dest, os.path.relpath(r['ruta'], RAIZ))
            try:
                if os.path.isfile(copia):
                    os.remove(copia)
            except (OSError, ValueError):
                pass
    if viejos:
        anotar(juego, 'limpiar respaldos', f'{len(viejos)} respaldos automáticos viejos a la Papelera (quedan los últimos {quedarse})')
    return len(viejos)


def respaldar_mod(juego, ruta, accion):
    preparar_raiz()
    carpeta = carpeta_nueva(os.path.join(RAIZ, 'Mods', _seguro(juego)), 'respaldo', f'Respaldos de mods de {juego}')
    destino = os.path.join(carpeta, f"{time.strftime('%Y-%m-%d %H-%M-%S')} {accion} {_seguro(os.path.basename(ruta))}.zip")
    return _zip_carpetas(destino, [ruta], f'antes de {accion}')


def respaldar_carpeta(juego, ruta):
    """Copia completa de una carpeta de mods o del juego (antes de parchear a mano)."""
    preparar_raiz()
    carpeta = carpeta_nueva(os.path.join(RAIZ, 'Mods', _seguro(juego)), 'respaldo', f'Respaldos de mods de {juego}')
    destino = os.path.join(carpeta, f"{time.strftime('%Y-%m-%d %H-%M-%S')} carpeta {_seguro(os.path.basename(ruta))}.zip")
    _zip_carpetas(destino, [ruta], 'copia de carpeta')
    anotar(juego, 'respaldar carpeta', ruta, destino)
    return destino


def listar(juego, tipo='Partidas'):
    carpeta = os.path.join(RAIZ, tipo, _seguro(juego))
    res = []
    if os.path.isdir(carpeta):
        for e in os.scandir(carpeta):
            if e.name.lower().endswith('.zip'):
                st = e.stat()
                res.append({'archivo': e.name, 'ruta': e.path, 'bytes': st.st_size, 'fecha': int(st.st_mtime)})
    res.sort(key=lambda r: -r['fecha'])
    return res


def restaurar(juego, archivo, rutas_actuales):
    carpeta = os.path.join(RAIZ, 'Partidas', _seguro(juego))
    zipr = os.path.join(carpeta, os.path.basename(archivo))
    if not os.path.isfile(zipr):
        raise FileNotFoundError('No encontré ese respaldo.')
    with zipfile.ZipFile(zipr) as z:
        indice = json.loads(z.read('respaldo.json'))
        fuentes = indice['fuentes']
        destinos = []
        for clave, f in fuentes.items():
            destinos.append(f['ruta'] if isinstance(f, dict) else f)
        # copia de seguridad de como esta todo ahora, antes de pisar nada
        existentes = [d for d in destinos if os.path.exists(d)]
        previo = respaldar_partidas(juego, existentes, 'antes de restaurar') if existentes else None
        for miembro in z.infolist():
            if miembro.filename == 'respaldo.json' or miembro.is_dir():
                continue
            clave, _, resto = miembro.filename.partition('/')
            f = fuentes.get(clave)
            if f is None or '..' in resto.split('/'):
                continue
            if isinstance(f, dict):   # era un archivo suelto
                destino = f['ruta']
            else:
                destino = os.path.join(f, *resto.split('/'))
            os.makedirs(os.path.dirname(destino), exist_ok=True)
            with z.open(miembro) as src, open(destino, 'wb') as dst:
                while True:
                    b = src.read(1 << 20)
                    if not b:
                        break
                    dst.write(b)
    anotar(juego, 'restaurar partidas', os.path.basename(zipr), previo or '')
    return {'previo': previo}


a_la_papelera = plataforma.a_la_papelera   # se usa como respaldos.a_la_papelera


def borrar_respaldo(juego, archivo, tipo='Partidas'):
    ruta = os.path.join(RAIZ, tipo, _seguro(juego), os.path.basename(archivo))
    if not os.path.isfile(ruta):
        raise FileNotFoundError('No encontré ese respaldo.')
    a_la_papelera(ruta)
    anotar(juego, 'respaldo a la papelera', os.path.basename(ruta))
