"""Decide la proxima version de Save Room y escribe sus notas, a partir de los commits desde el ultimo tag vX.Y.Z.

La version es A.B.C. Cada commit (en su titulo o en cualquier linea del cuerpo) se anota con:
  nuevo: <una funcion nueva>
  mejora: <algo sumado a lo que ya habia>
  arreglo: <un arreglo, o un retoque de diseño>
y con todo lo juntado desde la ultima version:
  A (1.4.2 -> 2.0.0): solo a mano (Actions -> instalador -> Run workflow -> A), para un salto grande de verdad
  B (1.4.2 -> 1.5.0): alguna funcion nueva o alguna mejora (las haya juntas o no)
  C (1.4.2 -> 1.4.3): solo arreglos o retoques de diseño
Sin ninguna linea (documentacion, pruebas...), no se publica nada.

Uso: python .github/version.py [A|B|C]   (el argumento fuerza el salto, para correrlo a mano)
Escribe version=X.Y.Z y publicar=true|false en $GITHUB_OUTPUT (o en pantalla) y las notas en notas.md."""
import os, re, subprocess, sys

TIPOS = ('nuevo', 'mejora', 'arreglo')
TITULOS = {'nuevo': 'Funciones nuevas', 'mejora': 'Mejoras', 'arreglo': 'Arreglos'}
PATRON = re.compile(r'^\s*[-*]?\s*(nuevo|nueva|mejora|arreglo)\s*:\s*(.+)$', re.I)


def git(*a):
    return subprocess.run(['git', *a], capture_output=True, text=True, encoding='utf-8').stdout.strip()


def main():
    forzado = (sys.argv[1] if len(sys.argv) > 1 else '').strip().lower()
    forzado = {'nuevo': 'a', 'mejora': 'b', 'arreglo': 'c'}.get(forzado, forzado)
    ultimo = git('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*')
    actual = tuple(int(x) for x in re.findall(r'\d+', ultimo)[:3]) if ultimo else (0, 0, 0)
    rango = f'{ultimo}..HEAD' if ultimo else 'HEAD'

    items = {t: [] for t in TIPOS}
    for bloque in git('log', '--format=%s%n%b%x1e', rango).split('\x1e'):
        for linea in bloque.splitlines():
            m = PATRON.match(linea)
            if m:
                tipo = 'nuevo' if m.group(1).lower() in ('nuevo', 'nueva') else m.group(1).lower()
                texto = m.group(2).strip().rstrip('.')
                if texto and texto not in items[tipo]:
                    items[tipo].append(texto)

    if forzado in ('a', 'b', 'c'):
        salto = forzado
    elif items['nuevo'] or items['mejora']:
        salto = 'b'
    elif items['arreglo']:
        salto = 'c'
    else:
        salto = None
    if not salto:
        salida(version='.'.join(map(str, actual)), publicar='false')
        print(f'Nada para publicar desde {ultimo or "el principio"}: ningun commit dice nuevo:, mejora: ni arreglo:.')
        return
    x, y, z = actual
    nueva = {'a': (x + 1, 0, 0), 'b': (x, y + 1, 0), 'c': (x, y, z + 1)}[salto]
    version = '.'.join(map(str, nueva))

    partes = []
    for t in TIPOS:
        if items[t]:
            partes.append(f'## {TITULOS[t]}\n\n' + '\n'.join(f'- {i[0].upper() + i[1:]}.' for i in items[t]))
    if not partes:
        partes.append('Cambios internos.')
    partes.append('## Instalar\n\nBajá `Save.Room_' + version + '_x64-setup.exe` (abajo, en *Assets*) y abrilo. '
                  'Si ya tenías Save Room, se actualiza encima y tus datos quedan como estaban.\n\n'
                  'En Linux: el `.deb` (Ubuntu, Debian, Mint) o la `.AppImage` (cualquier otra), que aparecen unos minutos después. '
                  'Hace falta Python 3.10 o más nuevo, que casi todas traen.')
    with open('notas.md', 'w', encoding='utf-8') as f:
        f.write('\n\n'.join(partes) + '\n')
    salida(version=version, publicar='true')
    print(f'{ultimo or "(sin tags)"} -> v{version} (salto {salto.upper()}: {len(items["nuevo"])} nuevas, {len(items["mejora"])} mejoras, {len(items["arreglo"])} arreglos)')
    print(open('notas.md', encoding='utf-8').read())


def salida(**kv):
    destino = os.environ.get('GITHUB_OUTPUT')
    texto = ''.join(f'{k}={v}\n' for k, v in kv.items())
    if destino:
        with open(destino, 'a', encoding='utf-8') as f:
            f.write(texto)
    else:
        print(texto, end='')


if __name__ == '__main__':
    main()
