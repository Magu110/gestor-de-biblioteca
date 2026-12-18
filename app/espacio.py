"""Panel Espacio: lo que se puede borrar para liberar lugar, con su peso. Todo va a la Papelera (se puede recuperar)
y nada se borra sin que lo pidas desde la pagina, con confirmacion.

- Restos: carpetas que quedaron de juegos de Steam desinstalados.
- Cache de shaders de Steam (steamapps\\shadercache\\<juego>): se vuelve a armar sola la proxima vez que jugas.
- Archivos temporales de descargas de Steam (steamapps\\temp), salvo los de una descarga en curso.
- Respaldos automaticos viejos de mas (antes de jugar y al cerrar): quedan los ultimos N de cada juego.
- Videos de capturas pesados (mas de 300 MB).
- Aparte, como sugerencia: juegos instalados grandes que no abris hace meses. Esos no van a la Papelera: se
  desinstalan desde su ficha, con su tienda (y antes se copian los mods).

Mide por detras y sin apuro (prioridad baja de disco y pausas, como el peso de los juegos), y recuerda lo medido."""
import os
import detector, plataforma, steam, respaldos, personal

VIDEO_PESADO = 300 * 2 ** 20
OLVIDADO_BYTES = 5 * 2 ** 30   # sugerir desinstalar: mas de 5 GB...
OLVIDADO_DIAS = 120            # ...y sin abrirlo hace 4 meses
_permitidas = {}   # ruta (normcase) -> tipo: solo se libera lo que la ultima lista mostro


def _peso(ruta):
    c = detector.medida_cacheada(ruta, 24 * 3600)
    return (c or detector.medir_y_guardar(ruta))[0]


def listar(juegos):
    plataforma.prioridad_baja()
    detector.SUAVE.si = True
    nombres = {str(j['steam']): j['nombre'] for j in juegos if j.get('steam')}
    items = []

    for j in juegos:
        if j.get('restos') and os.path.isdir(j['restos']):
            b = j.get('bytes_restos') or _peso(j['restos'])
            if b >= 10 * 2 ** 20:   # las carpetas casi vacias no valen la pena
                items.append({'tipo': 'restos', 'titulo': f"Restos de {j['nombre']}", 'ruta': j['restos'], 'bytes': b, 'abrir': True,
                              'nota': 'Quedaron de juegos desinstalados. Algunos juegos guardan partidas o configuraciones en su carpeta: '
                                      'si no estás seguro, abrila y fijate antes.'})

    descargando = set()
    for lib in steam.bibliotecas():
        try:
            descargando |= {e.name for e in os.scandir(os.path.join(lib, 'downloading')) if e.is_dir()}
        except OSError:
            pass
    for lib in steam.bibliotecas():
        for sub, tipo, nota in (('shadercache', 'shaders', 'Se vuelve a armar sola la próxima vez que jugás (los primeros minutos pueden ir un poco más lentos).'),
                                ('temp', 'temporales', 'Archivos temporales de una descarga de Steam que ya terminó.')):
            try:
                carpetas = [e for e in os.scandir(os.path.join(lib, sub)) if e.is_dir()]
            except OSError:
                continue
            for e in carpetas:
                if tipo == 'temporales' and e.name in descargando:
                    continue   # una descarga a medias (por ejemplo una actualizacion en pausa): no se toca
                b = _peso(e.path)
                if b < 20 * 2 ** 20:
                    continue
                nombre = nombres.get(e.name) or (steam.appinfo({e.name}).get(e.name) or {}).get('nombre') or f'juego {e.name}'
                items.append({'tipo': tipo, 'titulo': ('Shaders de ' if tipo == 'shaders' else 'Temporales de ') + nombre,
                              'ruta': e.path, 'bytes': b, 'nota': nota})

    quedarse = personal.ajustes().get('respaldosAutomaticos', 10)
    for j in juegos:
        viejos = [r for r in respaldos.listar(j['nombre']) if r['archivo'].lower().endswith(respaldos.AUTOMATICOS)][quedarse:]
        if viejos:
            items.append({'tipo': 'respaldos', 'titulo': f"{len(viejos)} respaldos automáticos viejos de {j['nombre']}", 'ruta': j['nombre'],
                          'bytes': sum(r['bytes'] for r in viejos),
                          'nota': f'Quedan los últimos {quedarse}. Los que hiciste a mano no se tocan.'})

    vistos = set()
    for j in juegos:
        if not j.get('capturas'):
            continue
        for v in personal.capturas(j)['lista_videos']:
            k = os.path.normcase(v['ruta'])
            if v['bytes'] >= VIDEO_PESADO and k not in vistos:
                vistos.add(k)
                items.append({'tipo': 'video', 'titulo': f"Video de {j['nombre']}: {os.path.basename(v['ruta'])}", 'ruta': v['ruta'],
                              'bytes': v['bytes'], 'fecha': v['fecha'], 'nota': 'Una grabación tuya: mirala antes de mandarla a la Papelera.'})

    detector._guardar_cache()
    items.sort(key=lambda x: -x['bytes'])
    _permitidas.clear()
    _permitidas.update({os.path.normcase(i['ruta']): i['tipo'] for i in items})
    import time
    limite = time.time() - OLVIDADO_DIAS * 86400
    olvidados = sorted(({'id': j['id'], 'nombre': j['nombre'], 'bytes': j['bytes'], 'ultima': j.get('ultima_vez') or 0, 'tienda': j.get('tienda')}
                        for j in juegos if j.get('instalado') and (j.get('bytes') or 0) >= OLVIDADO_BYTES
                        and 0 < (j.get('ultima_vez') or 0) < limite), key=lambda x: -x['bytes'])
    return {'items': items, 'total': sum(i['bytes'] for i in items), 'olvidados': olvidados}


def liberar(ruta):
    """Manda a la Papelera algo de la ultima lista (o limpia los respaldos automaticos viejos de un juego)."""
    tipo = _permitidas.get(os.path.normcase(ruta))
    if not tipo:
        raise ValueError('Eso ya no está en la lista: actualizala.')
    if tipo == 'respaldos':
        n = respaldos.limpiar_automaticos(ruta, personal.ajustes().get('respaldosAutomaticos', 10))
    else:
        if not os.path.exists(ruta):
            raise ValueError('Ya no existe.')
        plataforma.a_la_papelera(ruta)
        respaldos.anotar('Save Room', 'liberar espacio', ruta)
        n = 1
    _permitidas.pop(os.path.normcase(ruta), None)
    return n
