"""Instalar un mod tal como se baja (23/12): un .zip, .7z o .rar (o un archivo suelto) que se mira por dentro y se
reparte donde va, segun el motor del juego. Primero arma un PLAN (que va a donde) y solo despues instala.

Reglas:
- Nunca se pisa un archivo que ya existe: si alguno choca, no se instala nada y se dice cual.
- Si el comprimido trae un instalador con opciones (FOMOD) o un .exe de instalacion, no se adivina: se avisa.
- Una carpeta unica que envuelve todo (skse64_2_03_01/, MiMod-1.2/) se saltea.
- Bethesda: un Script Extender (*_loader.exe y su .dll) va al lado del .exe del juego y su Data/ a Data; un mod con
  Data/ adentro o con plugins y carpetas de Data (meshes, textures, scripts...) va a Data.
- Otros juegos: si la carpeta de mods filtra extensiones (.pak, .asi...), van esos archivos; si no, el mod entero en
  su propia carpeta adentro de la de mods (como antes con los .zip).
Los .7z y .rar se leen con el tar de Windows (libarchive), que viene con Windows 10 y 11."""
import os, re, shutil, subprocess, tempfile, zipfile, time

COMPRIMIDOS = ('.zip', '.7z', '.rar')
DATA_BETHESDA = {'meshes', 'textures', 'scripts', 'interface', 'sound', 'music', 'skse', 'f4se', 'sfse', 'seq', 'strings',
                 'video', 'shadersfx', 'lodsettings', 'grass', 'materials', 'calientetools', 'nemesis_engine', 'tools',
                 'dialogueviews', 'facegen', 'source', 'netscriptframework', 'mcm', 'platform', 'distantlod', 'lsdata'}
EXT_DATA = ('.esp', '.esm', '.esl', '.bsa', '.ba2', '.ini', '.modgroups')
EXT_RAIZ = ('.exe', '.dll', '.asi')


def _tar():
    t = os.path.join(os.environ.get('SystemRoot', r'C:\Windows'), 'System32', 'tar.exe')
    return t if os.path.isfile(t) else shutil.which('bsdtar')


def listar(archivo):
    """Los archivos de adentro (rutas con /, sin carpetas)."""
    n = archivo.lower()
    if n.endswith('.zip'):
        with zipfile.ZipFile(archivo) as z:
            return [i.filename for i in z.infolist() if not i.is_dir()]
    if n.endswith(('.7z', '.rar')):
        t = _tar()
        if not t:
            raise ValueError('Para abrir .7z o .rar hace falta el tar de Windows 10 u 11 (o bsdtar en Linux).')
        r = subprocess.run([t, '-tf', archivo], capture_output=True, text=True, errors='replace', timeout=120,
                           creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        if r.returncode != 0:
            raise ValueError('No pude abrir el comprimido: ' + (r.stderr.strip().splitlines() or ['formato desconocido'])[-1])
        return [l for l in r.stdout.splitlines() if l and not l.endswith('/')]
    return [os.path.basename(archivo)]


def _seguro(rutas):
    for r in rutas:
        p = r.replace('\\', '/')
        if p.startswith('/') or re.match(r'^[a-zA-Z]:', p) or '..' in p.split('/'):
            raise ValueError('El comprimido tiene rutas raras: descomprimilo a mano.')


def _sin_envoltorio(rutas):
    """Si todo esta adentro de una sola carpeta, la saca. Devuelve (prefijo, rutas relativas)."""
    pref = ''
    while True:
        partes = {r.split('/', 1)[0] for r in rutas}
        if len(partes) == 1 and all('/' in r for r in rutas):
            p = partes.pop()
            if p.lower() == 'data':   # Data es significativa: no se saca
                return pref, rutas
            pref += p + '/'
            rutas = [r.split('/', 1)[1] for r in rutas]
        else:
            return pref, rutas


def planear(archivo, ubic, inst):
    """El plan: lista de (ruta adentro del comprimido, destino absoluto). ubic: la ubicacion de mods del juego."""
    todo = [r.replace('\\', '/') for r in listar(archivo)]
    _seguro(todo)
    if not todo:
        raise ValueError('El comprimido está vacío.')
    if any(r.lower().split('/')[-1] == 'moduleconfig.xml' and '/fomod/' in '/' + r.lower() for r in todo):
        raise ValueError('Este mod trae un instalador con opciones (FOMOD): instalalo con Vortex o Mod Organizer, '
                         'o descomprimilo y elegí a mano siguiendo su página.')
    pref, rel = _sin_envoltorio(todo)
    if any(re.search(r'(setup|install|instalar)[^/]*\.exe$', r.lower()) for r in rel):
        raise ValueError('Este mod trae su propio instalador (.exe): abrilo desde el comprimido y seguí sus pasos.')
    plan = []
    data = ubic['ruta'] if ubic.get('motor') == 'Bethesda' else None
    if data:
        se = any(re.search(r'(skse|f4se|sfse|obse|nvse|fose)\w*_loader\.exe$', r.lower()) for r in rel)
        for r in rel:
            primero, nombre = r.split('/', 1)[0].lower(), r.lower().split('/')[-1]
            if primero == 'data' and '/' in r:
                plan.append((pref + r, os.path.join(data, *r.split('/')[1:])))
            elif '/' not in r and (se or nombre.endswith(EXT_RAIZ)) and nombre.endswith(EXT_RAIZ):
                plan.append((pref + r, os.path.join(inst, r)))
            elif '/' not in r and nombre.endswith(EXT_DATA):
                plan.append((pref + r, os.path.join(data, r)))
            elif primero in DATA_BETHESDA:
                plan.append((pref + r, os.path.join(data, *r.split('/'))))
            elif primero in ('src', 'docs') or nombre.endswith(('.txt', '.md', '.pdf', '.url', '.jpg', '.png', '.html')):
                continue   # el codigo fuente, los leeme y las capturas no hacen falta
            else:
                raise ValueError(f'No sé dónde va «{r}». Seguí las instrucciones de la página del mod.')
    elif ubic.get('filtro'):
        ext = tuple(ubic['filtro'])
        plan = [(pref + r, os.path.join(ubic['ruta'], r.split('/')[-1])) for r in rel if r.lower().endswith(ext)]
        if not plan:
            raise ValueError('Adentro no hay archivos ' + ', '.join(ext) + ': seguí las instrucciones de la página del mod.')
    else:
        base = os.path.join(ubic['ruta'], re.sub(r'\.(zip|7z|rar)$', '', os.path.basename(archivo), flags=re.I))
        if not archivo.lower().endswith(COMPRIMIDOS):
            base = ubic['ruta']
        plan = [(pref + r, os.path.join(base, *r.split('/'))) for r in rel]
    if not plan:
        raise ValueError('No encontré nada para instalar adentro.')
    choques = [d for _, d in plan if os.path.exists(d)]
    return {'plan': plan, 'choques': choques}


def resumen(plan, ubic, inst):
    """Para mostrar: cuantos archivos van a cada lugar."""
    lugares = {}
    for _, d in plan:
        if inst and os.path.normcase(os.path.dirname(d)) == os.path.normcase(inst):
            k = 'la carpeta del juego (al lado del .exe)'
        elif ubic.get('motor') == 'Bethesda' and os.path.normcase(d).startswith(os.path.normcase(ubic['ruta']) + os.sep):
            k = 'Data'
        else:
            k = os.path.dirname(d)
        lugares[k] = lugares.get(k, 0) + 1
    return [{'lugar': k, 'archivos': v} for k, v in lugares.items()]


def instalar(archivo, plan):
    """Copia segun el plan. Extrae a una carpeta temporal y despues copia (sin pisar nada)."""
    choques = [d for _, d in plan if os.path.exists(d)]
    if choques:
        raise FileExistsError(f'Ya existe «{os.path.basename(choques[0])}»' + (f' y {len(choques) - 1} más' if len(choques) > 1 else '') +
                              ': no instalé nada. Si es una versión vieja del mod, desactivala primero.')
    with tempfile.TemporaryDirectory(prefix='saveroom-mod-') as tmp:
        n = archivo.lower()
        if n.endswith('.zip'):
            with zipfile.ZipFile(archivo) as z:
                z.extractall(tmp)
        elif n.endswith(('.7z', '.rar')):
            r = subprocess.run([_tar(), '-xf', archivo, '-C', tmp], capture_output=True, text=True, errors='replace', timeout=600,
                               creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            if r.returncode != 0:
                raise ValueError('No pude descomprimirlo: ' + (r.stderr.strip().splitlines() or ['error'])[-1])
        else:
            shutil.copy2(archivo, os.path.join(tmp, os.path.basename(archivo)))
        hechos = []
        for adentro, destino in plan:
            origen = os.path.join(tmp, *adentro.split('/'))
            os.makedirs(os.path.dirname(destino), exist_ok=True)
            shutil.copy2(origen, destino)
            hechos.append(destino)
    return hechos


def descargas():
    """La carpeta de descargas del usuario."""
    if os.name == 'nt':
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Folders') as k:
                return winreg.QueryValueEx(k, '{374DE290-123F-4565-9164-39C4925E467B}')[0]
        except OSError:
            pass
    return os.path.join(os.path.expanduser('~'), 'Downloads')


def nuevas_descargas(desde):
    """Mods bajados despues de 'desde' (ya terminados: sin .crdownload, .part ni .tmp)."""
    d = descargas()
    res = []
    try:
        for e in os.scandir(d):
            n = e.name.lower()
            if not e.is_file() or n.endswith(('.crdownload', '.part', '.tmp', '.download')):
                continue
            if not n.endswith(COMPRIMIDOS + ('.esp', '.esm', '.esl', '.pak', '.asi', '.jar')):
                continue
            st = e.stat()
            if max(st.st_ctime, st.st_mtime) >= desde and time.time() - st.st_mtime > 2:
                res.append(e.path)
    except OSError:
        pass
    return sorted(res, key=os.path.getmtime)
