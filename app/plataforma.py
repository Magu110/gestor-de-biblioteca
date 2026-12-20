"""Lo que depende del sistema (Windows o Linux) junto en un solo lugar.

En Windows hace exactamente lo de siempre (os.startfile, explorer, tasklist, registro, powershell).
En Linux usa lo equivalente (xdg-open, ps, ~/.steam) y lo que no existe ahi (Wallpaper Engine,
Xbox, accesos directos, scripts de powershell) queda desactivado: devuelve None / False / [] sin romper."""
import os, glob, shutil, subprocess

ES_WINDOWS = os.name == 'nt'
U = os.path.expanduser('~')
SIN_VENTANA = 0x08000000 if ES_WINDOWS else 0   # CREATE_NO_WINDOW: que no aparezca la consola negra



# ---------- bateria: para avisar al tocar Jugar si la notebook esta sin cargador ----------
def bateria():
    """{'enchufada': bool, 'porcentaje': int|None}, o None si no hay bateria (PC de escritorio) o no se sabe."""
    if ES_WINDOWS:
        import ctypes

        class SPS(ctypes.Structure):
            _fields_ = [('ACLineStatus', ctypes.c_ubyte), ('BatteryFlag', ctypes.c_ubyte), ('BatteryLifePercent', ctypes.c_ubyte),
                        ('SystemStatusFlag', ctypes.c_ubyte), ('BatteryLifeTime', ctypes.c_ulong), ('BatteryFullLifeTime', ctypes.c_ulong)]
        s = SPS()
        if not ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(s)) or s.BatteryFlag & 128 or s.ACLineStatus == 255:
            return None   # 128: sin bateria
        return {'enchufada': s.ACLineStatus == 1, 'porcentaje': None if s.BatteryLifePercent == 255 else s.BatteryLifePercent}
    base = '/sys/class/power_supply'
    try:
        bats = [d for d in os.listdir(base) if d.startswith('BAT')]
        if not bats:
            return None
        leer = lambda d, a: open(os.path.join(base, d, a)).read().strip()
        return {'enchufada': leer(bats[0], 'status') != 'Discharging', 'porcentaje': int(leer(bats[0], 'capacity'))}
    except (OSError, ValueError):
        return None


# ---------- prioridad baja: para medir carpetas por detras sin calentar el disco ni frenar los juegos ----------
def prioridad_baja():
    """Baja la prioridad del hilo actual. En Windows, el "modo de fondo" baja tambien la prioridad de disco
    (lo que mas calienta el SSD). En Linux, nice 19 (en Linux la prioridad es por hilo). Si no se puede, sigue igual."""
    try:
        if ES_WINDOWS:
            import ctypes
            k = ctypes.windll.kernel32
            k.GetCurrentThread.restype = ctypes.c_void_p   # sin esto, en 64 bits el identificador se corta y no hace nada
            k.SetThreadPriority.argtypes = (ctypes.c_void_p, ctypes.c_int)
            k.SetThreadPriority(k.GetCurrentThread(), 0x00010000)   # THREAD_MODE_BACKGROUND_BEGIN
        else:
            import threading
            os.setpriority(os.PRIO_PROCESS, threading.get_native_id(), 19)
    except Exception:
        pass



# ---------- discos ----------
def unidades_locales():
    """Las unidades de disco de esta PC (C:\\, D:\\...). Deja afuera las de red, los lectores de CD y las unidades
    virtuales de la nube (Google Drive, por ejemplo): leerlas puede bajar archivos. En Linux, solo /."""
    if not ES_WINDOWS:
        return ['/']
    import ctypes, string
    k = ctypes.windll.kernel32
    res = []
    mascara = k.GetLogicalDrives()
    for i, letra in enumerate(string.ascii_uppercase):
        if not mascara >> i & 1:
            continue
        raiz = letra + ':\\'
        if k.GetDriveTypeW(raiz) not in (2, 3):   # 2 extraible (discos USB), 3 fijo
            continue
        nombre, fs = ctypes.create_unicode_buffer(261), ctypes.create_unicode_buffer(261)
        if not k.GetVolumeInformationW(raiz, nombre, 261, None, None, None, fs, 261):
            continue   # sin disco puesto
        if any(x in nombre.value.lower() for x in ('google drive', 'onedrive', 'dropbox', 'icloud')):
            continue
        res.append(raiz)
    return res


def unidad_de(ruta):
    """C:\\ para una ruta de C:. En Linux, /."""
    if not ES_WINDOWS:
        return '/'
    d = os.path.splitdrive(ruta or '')[0]
    return d.upper() + '\\' if d else None


# ---------- registro de Windows ----------
def registro(raiz, clave, valor):
    """Lee un valor del registro de Windows (raiz: 'HKCU', 'HKLM' o 'HKCR'). None si no esta o no es Windows."""
    if not ES_WINDOWS:
        return None
    try:
        import winreg
        with winreg.OpenKey(getattr(winreg, {'HKCU': 'HKEY_CURRENT_USER', 'HKLM': 'HKEY_LOCAL_MACHINE',
                                             'HKCR': 'HKEY_CLASSES_ROOT'}[raiz]), clave) as k:
            return winreg.QueryValueEx(k, valor)[0]
    except OSError:
        return None


def existe_clave(raiz, clave):
    if not ES_WINDOWS:
        return False
    try:
        import winreg
        winreg.OpenKey(getattr(winreg, {'HKCU': 'HKEY_CURRENT_USER', 'HKLM': 'HKEY_LOCAL_MACHINE',
                                        'HKCR': 'HKEY_CLASSES_ROOT'}[raiz]), clave).Close()
        return True
    except OSError:
        return False


# ---------- carpetas ----------
def carpeta_steam():
    """Donde esta Steam. Windows: la que dice el registro (Steam puede estar en otro disco, por ejemplo D:\\Steam);
    si no, la ruta de siempre. Linux: la nativa o la de Flatpak (la primera que exista)."""
    if ES_WINDOWS:
        siempre = r'C:\Program Files (x86)\Steam'
        for raiz, clave, valor in (('HKCU', r'Software\Valve\Steam', 'SteamPath'),
                                   ('HKLM', r'SOFTWARE\WOW6432Node\Valve\Steam', 'InstallPath'),
                                   ('HKLM', r'SOFTWARE\Valve\Steam', 'InstallPath')):
            v = registro(raiz, clave, valor)
            if v and os.path.isdir(os.path.join(v, 'steamapps')):
                v = os.path.normpath(v)   # el registro la guarda en minusculas y con /: la de siempre queda escrita igual que antes
                return siempre if os.path.normcase(v) == os.path.normcase(siempre) else v[:1].upper() + v[1:]
        return siempre
    candidatos = (os.path.join(U, '.steam', 'steam'), os.path.join(U, '.local', 'share', 'Steam'),
                  os.path.join(U, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam'))
    return next((os.path.realpath(c) for c in candidatos if os.path.isdir(os.path.join(c, 'steamapps'))),
                os.path.join(U, '.local', 'share', 'Steam'))


def carpeta_musica():
    """La carpeta Musica del usuario (en Windows, la que dice el registro aunque se haya movido)."""
    if ES_WINDOWS:
        v = registro('HKCU', r'Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders', 'My Music')
        return os.path.expandvars(v) if v else os.path.join(U, 'Music')
    try:   # xdg-user-dir dice el nombre real (Musica, Música, Music...)
        r = subprocess.run(['xdg-user-dir', 'MUSIC'], capture_output=True, text=True, timeout=5)
        if r.returncode == 0 and r.stdout.strip() and r.stdout.strip() != U:
            return r.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        pass
    return os.path.join(U, 'Music')


def carpeta_minecraft():
    if ES_WINDOWS:
        return os.path.join(U, 'AppData', 'Roaming', '.minecraft')
    return os.path.join(U, '.minecraft')


def ffmpeg():
    """ffmpeg del PATH; en Windows tambien el que deja winget aunque no este en el PATH."""
    if shutil.which('ffmpeg'):
        return shutil.which('ffmpeg')
    if not ES_WINDOWS:
        return None
    return next(iter(glob.glob(os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Microsoft', 'WinGet', 'Packages',
                                            'Gyan.FFmpeg*', '*', 'bin', 'ffmpeg.exe'))), None)


def navegador():
    """Brave primero (es el navegador del usuario); Edge si Brave no esta. Los dos son Chromium.
    En Linux: brave, chromium o chrome del PATH."""
    if ES_WINDOWS:
        local = os.environ.get('LOCALAPPDATA', '')
        candidatos = (os.path.join(local, r'BraveSoftware\Brave-Browser\Application\brave.exe'),
                      r'C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe',
                      r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
                      r'C:\Program Files\Microsoft\Edge\Application\msedge.exe')
        return next((p for p in candidatos if os.path.isfile(p)), None)
    for n in ('brave-browser', 'brave', 'chromium', 'chromium-browser', 'google-chrome', 'microsoft-edge'):
        if shutil.which(n):
            return shutil.which(n)
    return None


def menu_inicio():
    """Carpeta de programas del menu Inicio (donde Brave deja el acceso de la app instalada). None fuera de Windows."""
    if not ES_WINDOWS:
        return None
    return os.path.join(os.environ.get('APPDATA', ''), r'Microsoft\Windows\Start Menu\Programs')


# ---------- abrir cosas ----------
def abrir(destino):
    """Abre un archivo, carpeta, URL o enlace (steam://, spotify:...) con el programa que corresponda."""
    if ES_WINDOWS:
        os.startfile(destino)
    else:
        subprocess.Popen(['xdg-open', destino], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def mostrar_en_carpeta(ruta, seleccionar=False):
    """Abre la carpeta en el explorador; con seleccionar, la carpeta que lo contiene con el archivo marcado."""
    if ES_WINDOWS:
        if seleccionar:
            subprocess.Popen(['explorer.exe', '/select,', ruta])
        else:
            subprocess.Popen(['explorer.exe', ruta])
    else:
        abrir(os.path.dirname(ruta) if seleccionar else ruta)


def abrir_app_xbox(aumid):
    if not ES_WINDOWS:
        raise OSError('Los juegos de Xbox solo se abren en Windows.')
    subprocess.Popen(['explorer.exe', 'shell:AppsFolder\\' + aumid])


def maximizar_ventana(titulo, segundos=10):
    """Espera a que aparezca una ventana con ese titulo y la maximiza al frente (la Microsoft Store abre chica)."""
    if os.name != 'nt':
        return False
    import ctypes, time
    u = ctypes.windll.user32
    fin = time.time() + segundos
    while time.time() < fin:
        h = u.FindWindowW(None, titulo)
        if h and u.IsWindowVisible(h):
            time.sleep(0.4)   # recien aparecida, la tienda todavia se acomoda
            u.ShowWindow(h, 3)   # SW_MAXIMIZE
            u.SetForegroundWindow(h)
            return True
        time.sleep(0.3)
    return False


def protocolo_registrado(nombre):
    """Si hay una app que atiende enlaces nombre: (por ejemplo spotify:)."""
    if ES_WINDOWS:
        return existe_clave('HKCR', nombre)
    try:
        r = subprocess.run(['xdg-mime', 'query', 'default', 'x-scheme-handler/' + nombre],
                           capture_output=True, text=True, timeout=5)
        return bool(r.stdout.strip())
    except (OSError, subprocess.SubprocessError):
        return False


# ---------- procesos ----------
def procesos():
    """[(nombre en minuscula, pid como texto)] de los programas abiertos."""
    try:
        if ES_WINDOWS:
            r = subprocess.run(['tasklist', '/fo', 'csv', '/nh'], capture_output=True, text=True, timeout=10, creationflags=SIN_VENTANA)
        else:
            r = subprocess.run(['ps', '-eo', 'comm=,pid='], capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return []
    res = []
    for linea in r.stdout.lower().splitlines():
        if ES_WINDOWS:
            c = [x.strip('"') for x in linea.split('","')]
        else:
            c = linea.rsplit(None, 1)
        if len(c) > 1:
            res.append((c[0].strip(), c[1].strip()))
    return res



def procesos_con_ruta():
    """{pid: ruta del .exe} de los programas abiertos. En Windows con la API (sin abrir tasklist ni PowerShell:
    unos milisegundos), asi se puede preguntar seguido. Los que no dejan leer su ruta (del sistema) no aparecen."""
    res = {}
    if ES_WINDOWS:
        import ctypes
        from ctypes import wintypes
        k, ps = ctypes.windll.kernel32, ctypes.windll.psapi
        k.OpenProcess.restype = wintypes.HANDLE
        k.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
        k.QueryFullProcessImageNameW.argtypes = (wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD))
        k.CloseHandle.argtypes = (wintypes.HANDLE,)
        n = 4096
        pids = (wintypes.DWORD * n)()
        usados = wintypes.DWORD()
        if not ps.EnumProcesses(pids, ctypes.sizeof(pids), ctypes.byref(usados)):
            return res
        buf = ctypes.create_unicode_buffer(1024)
        for pid in pids[:usados.value // ctypes.sizeof(wintypes.DWORD)]:
            if not pid:
                continue
            h = k.OpenProcess(0x1000, False, pid)   # PROCESS_QUERY_LIMITED_INFORMATION
            if not h:
                continue
            try:
                largo = wintypes.DWORD(1024)
                if k.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(largo)):
                    res[int(pid)] = buf.value
            finally:
                k.CloseHandle(h)
    else:
        for e in os.scandir('/proc') if os.path.isdir('/proc') else []:
            if e.name.isdigit():
                try:
                    res[int(e.name)] = os.readlink(os.path.join(e.path, 'exe'))
                except OSError:
                    pass
    return res


# ---------- powershell ----------
def powershell(*args, timeout=30, **kw):
    """Corre powershell sin ventana (subprocess.run con capture_output). En Linux no hay: OSError."""
    if not ES_WINDOWS:
        raise OSError('powershell solo existe en Windows.')
    return subprocess.run(['powershell', '-NoProfile', *args], capture_output=True, timeout=timeout, creationflags=SIN_VENTANA, **kw)


def elegir_archivo(titulo, filtro, carpeta=''):
    """La ventana de Windows para elegir un archivo (por encima de todo). Devuelve la ruta, o '' si se cancela.
    filtro: el de .NET, por ejemplo 'Juegos (*.exe;*.lnk)|*.exe;*.lnk'. Espera a que la persona elija."""
    if not ES_WINDOWS:
        raise OSError('Elegir un archivo así solo anda en Windows: escribí la ruta.')
    lit = lambda s: "'" + str(s).replace("'", "''") + "'"
    guion = ('Add-Type -AssemblyName System.Windows.Forms; '
             '$f = New-Object System.Windows.Forms.Form -Property @{TopMost = $true; ShowInTaskbar = $false; Opacity = 0}; $f.Show(); $f.Activate(); '
             '$d = New-Object System.Windows.Forms.OpenFileDialog; '
             f'$d.Title = {lit(titulo)}; $d.Filter = {lit(filtro)}; $d.DereferenceLinks = $false; '
             + (f'$d.InitialDirectory = {lit(carpeta)}; ' if carpeta and os.path.isdir(carpeta) else '')
             + '[Console]::OutputEncoding = [Text.Encoding]::UTF8; '
             'if ($d.ShowDialog($f) -eq "OK") { $d.FileName }; $f.Close()')
    r = powershell('-STA', '-Command', guion, timeout=900)
    return (r.stdout or b'').decode('utf-8', 'replace').strip()


def powershell_suelto(*args):
    """Lanza powershell sin ventana y sin esperar."""
    if not ES_WINDOWS:
        raise OSError('powershell solo existe en Windows.')
    return subprocess.Popen(['powershell', '-NoProfile', *args], creationflags=SIN_VENTANA)


# ---------- papelera ----------
def a_la_papelera(ruta):
    """Manda un archivo a la Papelera (se puede recuperar)."""
    if ES_WINDOWS:
        import ctypes
        from ctypes import wintypes

        class _SHFILEOPSTRUCTW(ctypes.Structure):
            _fields_ = [('hwnd', wintypes.HWND), ('wFunc', wintypes.UINT), ('pFrom', wintypes.LPCWSTR),
                        ('pTo', wintypes.LPCWSTR), ('fFlags', ctypes.c_uint16), ('fAnyOperationsAborted', wintypes.BOOL),
                        ('hNameMappings', ctypes.c_void_p), ('lpszProgressTitle', wintypes.LPCWSTR)]

        op = _SHFILEOPSTRUCTW(wFunc=3, pFrom=ruta + '\0\0', fFlags=0x40 | 0x10 | 0x400 | 0x4)  # ALLOWUNDO|NOCONFIRMATION|NOERRORUI|SILENT
        r = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
        if r != 0 or os.path.exists(ruta):
            raise OSError('Windows no pudo mandarlo a la Papelera (código %s).' % r)
        return
    try:
        r = subprocess.run(['gio', 'trash', ruta], capture_output=True, timeout=30)
    except (OSError, subprocess.SubprocessError):
        r = None
    if r is None or r.returncode != 0 or os.path.exists(ruta):
        raise OSError('No pude mandarlo a la Papelera (hace falta gio).')
