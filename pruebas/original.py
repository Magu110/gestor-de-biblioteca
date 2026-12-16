"""Levanta el servidor con el codigo ORIGINAL (el del commit 346ca12), sin tocar la carpeta de trabajo.

    python pruebas/original.py --puerto 47900 [--sin-ventana --siempre]

Sirve para sacar la linea base en cualquier momento (aunque app/ ya este a medio limpiar): la linea base
siempre sale del codigo original, sobre los datos de HOY (asi un juego nuevo o una captura nueva no dan
falsas alarmas: se vuelve a sacar la linea base y listo).

Como funciona: los .py de app/ se leen con "git show 346ca12:app/<modulo>.py" y se ejecutan como si
estuvieran en app/ (mismo __file__), asi usan las mismas carpetas de datos (datos/, cache/, catalogo.json).
La pagina (app/web/) se saca con "git archive" a pruebas/salida/original/web/ y el servidor la sirve de ahi.
No escribe nada en app/ (ni siquiera __pycache__)."""
import os, sys, io, shutil, tarfile, subprocess, importlib.abc, importlib.util

ORIGINAL = '346ca12'
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(RAIZ, 'app')
COPIA_WEB = os.path.join(RAIZ, 'pruebas', 'salida', 'original', 'web')


def git(*args):
    return subprocess.run(['git', *args], cwd=RAIZ, capture_output=True, check=True,
                          creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0)).stdout


def modulos_originales():
    """{'detector': 'app/detector.py', ...}: los .py que estaban en app/ en el commit original."""
    nombres = git('ls-tree', '--name-only', ORIGINAL, 'app/').decode('utf-8').split()
    return {os.path.splitext(os.path.basename(n))[0]: n for n in nombres if n.endswith('.py')}


def sacar_web():
    """Copia app/web/ del commit original a pruebas/salida/original/web/ (se rehace cada vez)."""
    datos = git('archive', '--format=tar', ORIGINAL, 'app/web')
    destino = os.path.dirname(COPIA_WEB)
    shutil.rmtree(destino, ignore_errors=True)
    os.makedirs(destino)
    with tarfile.open(fileobj=io.BytesIO(datos)) as t:
        for m in t.getmembers():
            if not m.isfile() or not m.name.startswith('app/web/'):
                continue
            p = os.path.join(COPIA_WEB, *m.name[len('app/web/'):].split('/'))
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, 'wb') as f:
                f.write(t.extractfile(m).read())


class Cargador(importlib.abc.Loader):
    """Ejecuta el codigo del commit original, pero con __file__ apuntando a app/ (asi las rutas de datos son las de siempre)."""
    def __init__(self, ruta_git):
        self.ruta_git = ruta_git

    def create_module(self, spec):
        return None

    def exec_module(self, modulo):
        fuente = git('show', f'{ORIGINAL}:{self.ruta_git}')
        exec(compile(fuente, modulo.__file__, 'exec'), modulo.__dict__)


class Buscador(importlib.abc.MetaPathFinder):
    def __init__(self, mods):
        self.mods = mods

    def find_spec(self, nombre, ruta=None, destino=None):
        if nombre not in self.mods:
            return None
        return importlib.util.spec_from_file_location(nombre, os.path.join(APP, nombre + '.py'),
                                                      loader=Cargador(self.mods[nombre]))


def main():
    if '--puerto' not in sys.argv:
        sys.exit('Falta --puerto N (el original no se puede levantar en el puerto de siempre: ese es el del usuario).')
    puerto = int(sys.argv[sys.argv.index('--puerto') + 1])
    if puerto == 47820:
        sys.exit('47820 es el puerto del usuario: usa uno de pruebas.')
    sys.dont_write_bytecode = True
    sacar_web()
    sys.meta_path.insert(0, Buscador(modulos_originales()))
    sys.path.insert(0, APP)
    import servidor
    servidor.PUERTO = puerto        # el original no tenia --puerto: se fija aca, antes de arrancar
    servidor.WEB = COPIA_WEB        # la pagina del commit original
    servidor.main()


if __name__ == '__main__':
    main()
