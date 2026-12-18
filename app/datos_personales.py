"""Llevar tus datos de Save Room a otra PC (o guardarlos aparte): un solo .zip con tus estrellas y opiniones,
el estado de cada juego, los ajustes, el catalogo, las sesiones y las horas.

No lleva juegos, partidas ni portadas: las partidas tienen sus propios respaldos y las portadas se vuelven a bajar.
Importar pisa esos archivos, asi que antes guarda un .zip con los que habia ("antes de importar")."""
import os, io, time, zipfile
import detector, respaldos

ARCHIVOS = ['opiniones.json', 'estados.json', 'ajustes.json', 'catalogo.json', 'horas-extra.json', 'conjuntos-minecraft.json',
            'datos/sesiones.json', 'datos/horas-por-dia.json']
CARPETA = os.path.join(respaldos.RAIZ, 'Datos de Save Room')
MARCA = 'save-room-datos.txt'   # adentro del zip: asi se reconoce uno nuestro


def _ruta(nombre):
    return os.path.join(detector.ADMIN, *nombre.split('/'))


def _armar_zip(destino, nota):
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    n = 0
    with zipfile.ZipFile(destino, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr(MARCA, f'Datos de Save Room ({nota}), {time.strftime("%Y-%m-%d %H:%M")}.\n'
                          'Se importan desde Save Room: boton ?, "Importar datos".\n')
        for a in ARCHIVOS:
            if os.path.isfile(_ruta(a)):
                z.write(_ruta(a), a)
                n += 1
    return n


def exportar():
    destino = os.path.join(CARPETA, time.strftime('%Y-%m-%d %H-%M') + ' datos de Save Room.zip')
    n = _armar_zip(destino, 'exportados')
    respaldos.anotar('Save Room', 'exportar datos', f'{n} archivos', destino)
    return {'ruta': destino, 'archivos': n}


def importar(datos):
    """datos: los bytes del zip. Devuelve {'archivos', 'antes'}."""
    try:
        z = zipfile.ZipFile(io.BytesIO(datos))
    except zipfile.BadZipFile:
        raise ValueError('Ese archivo no es un .zip.')
    with z:
        nombres = set(z.namelist())
        if MARCA not in nombres:
            raise ValueError('Ese .zip no es una exportación de Save Room.')
        elegidos = [a for a in ARCHIVOS if a in nombres]
        if not elegidos:
            raise ValueError('El .zip no trae datos de Save Room.')
        antes = os.path.join(CARPETA, time.strftime('%Y-%m-%d %H-%M-%S') + ' antes de importar.zip')
        _armar_zip(antes, 'antes de importar')
        for a in elegidos:
            contenido = z.read(a)
            if a.endswith('.json'):
                import json
                json.loads(contenido.decode('utf-8'))   # si alguno esta roto, no se pisa nada a medias
        for a in elegidos:
            r = _ruta(a)
            os.makedirs(os.path.dirname(r), exist_ok=True)
            tmp = r + '.tmp'
            with open(tmp, 'wb') as f:
                f.write(z.read(a))
            os.replace(tmp, r)
    respaldos.anotar('Save Room', 'importar datos', f'{len(elegidos)} archivos', antes)
    return {'archivos': len(elegidos), 'antes': antes}
