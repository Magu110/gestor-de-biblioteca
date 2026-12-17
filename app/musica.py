"""Musica de juegos: las bandas sonoras que instala Steam (apps de tipo "music").

Steam las pone en steamapps\\music\\<carpeta>, a veces en varios formatos (MP3 y FLAC) en subcarpetas.
Lee nombres y tamaños, y de cada tema solo la cabecera (unos KB) para saber cuánto dura. Las duraciones
quedan en datos/cache_duraciones.json, así cada archivo se lee una sola vez. La lista se arma de nuevo como mucho cada 60 s.
"""
import os, re, time, json, struct, zlib
import steam, plataforma

MUSICA = plataforma.carpeta_musica()   # la carpeta Musica del usuario: los audios de la compu

ORDEN_FORMATOS = {'MP3': 0, 'FLAC': 1}   # siempre MP3 primero, para que el selector no cambie de orden entre discos
AUDIO = ('.mp3', '.flac', '.ogg', '.wav', '.m4a', '.opus')
TAPAS = ('cover.jpg', 'cover.png', 'folder.jpg', 'folder.png', 'front.jpg')
_cache = {'t': 0, 'discos': []}
_DURACIONES = os.path.join(os.environ.get('SAVE_ROOM_DATOS') or os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'datos', 'cache_duraciones.json')
_dur = None


def _flac(f):
    """Un FLAC: segundos (STREAMINFO: muestras totales / frecuencia) y etiquetas (VORBIS_COMMENT). Salta las imagenes."""
    info = {}
    if f.read(4) != b'fLaC':
        return info
    for _ in range(64):
        cab = f.read(4)
        if len(cab) < 4:
            break
        ultimo, tipo, largo = cab[0] & 0x80, cab[0] & 0x7F, int.from_bytes(cab[1:4], 'big')
        if tipo == 0:
            x = int.from_bytes(f.read(largo)[10:18], 'big')
            hz, muestras = x >> 44, x & ((1 << 36) - 1)
            info['seg'] = muestras / hz if hz else None
        elif tipo == 4:
            d = f.read(largo)
            v = struct.unpack('<I', d[:4])[0]
            n, pos = struct.unpack('<I', d[4 + v:8 + v])[0], 8 + v
            for _ in range(min(n, 200)):
                l = struct.unpack('<I', d[pos:pos + 4])[0]
                clave, _, valor = d[pos + 4:pos + 4 + l].decode('utf-8', 'replace').partition('=')
                pos += 4 + l
                clave = clave.upper()
                if clave in ('ARTIST', 'TITLE', 'ALBUMARTIST') and valor.strip():
                    info.setdefault({'ARTIST': 'artista', 'TITLE': 'titulo', 'ALBUMARTIST': 'artista_disco'}[clave], valor.strip())
        else:
            f.seek(largo, 1)
        if ultimo:
            break
    return info


def _texto_id3(d):
    """Un cuadro de texto de ID3: el primer byte dice la codificacion."""
    cod = {0: 'latin-1', 1: 'utf-16', 2: 'utf-16-be', 3: 'utf-8'}.get(d[:1][0] if d else 3, 'utf-8')
    return d[1:].decode(cod, 'replace').replace('\x00', ' ').strip().split('  ')[0].strip()


def _id3(tag, version):
    """Artista y titulo de una etiqueta ID3v2 (2.2, 2.3 o 2.4)."""
    info, pos = {}, 0
    ids = {'TPE1': 'artista', 'TIT2': 'titulo', 'TPE2': 'artista_disco', 'TP1': 'artista', 'TT2': 'titulo', 'TP2': 'artista_disco'}
    while pos + 10 <= len(tag):
        if version == 2:
            fid, largo, cab = tag[pos:pos + 3].decode('latin-1'), int.from_bytes(tag[pos + 3:pos + 6], 'big'), 6
        else:
            fid = tag[pos:pos + 4].decode('latin-1')
            b = tag[pos + 4:pos + 8]
            largo = (b[0] << 21 | b[1] << 14 | b[2] << 7 | b[3]) if version == 4 else int.from_bytes(b, 'big')
            cab = 10
        if not fid.strip('\x00') or largo <= 0:
            break
        if fid in ids:
            t = _texto_id3(tag[pos + cab:pos + cab + largo])
            if t:
                info.setdefault(ids[fid], t)
        pos += cab + largo
    return info


_BITRATES = {  # kbps segun (version MPEG 1 o 2, layer 3)
    1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
}
_HZ = {3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000]}


def _mp3(f, tam):
    """Un MP3: etiquetas del ID3 y segundos (salta el ID3, busca el primer cuadro y usa Xing/Info o VBRI; si no hay, el bitrate)."""
    info = _mp3_info(f, tam)
    return info


def _mp3_info(f, tam):
    cab = f.read(10)
    ini, info = 0, {}
    if cab[:3] == b'ID3':
        ini = 10 + ((cab[6] & 127) << 21 | (cab[7] & 127) << 14 | (cab[8] & 127) << 7 | (cab[9] & 127))
        try:
            info = _id3(f.read(min(ini - 10, 262144)), cab[3])   # las tapas van al final: con 256 KB alcanza
        except (IndexError, ValueError):
            info = {}
    info['seg'] = _mp3_seg(f, tam, ini)
    return info


def _mp3_seg(f, tam, ini):
    f.seek(ini)
    datos = f.read(16384)
    for k in range(len(datos) - 4):
        if datos[k] != 0xFF or datos[k + 1] & 0xE0 != 0xE0:
            continue
        b1, b2, b3 = datos[k + 1], datos[k + 2], datos[k + 3]
        ver, layer, bi, hi = (b1 >> 3) & 3, (b1 >> 1) & 3, b2 >> 4, (b2 >> 2) & 3
        if ver == 1 or layer != 1 or bi in (0, 15) or hi == 3:
            continue
        mpeg1 = ver == 3
        hz = _HZ[ver][hi]
        por_cuadro = 1152 if mpeg1 else 576
        mono = (b3 >> 6) == 3
        lado = (17 if mono else 32) if mpeg1 else (9 if mono else 17)
        for pos in (k + 4 + lado, k + 36):
            etiqueta = datos[pos:pos + 4]
            if etiqueta in (b'Xing', b'Info') and datos[pos + 7] & 1:
                return struct.unpack('>I', datos[pos + 8:pos + 12])[0] * por_cuadro / hz
            if etiqueta == b'VBRI':
                return struct.unpack('>I', datos[pos + 14:pos + 18])[0] * por_cuadro / hz
        kbps = _BITRATES[1 if mpeg1 else 2][bi]
        return (tam - ini - k) * 8 / (kbps * 1000)
    return None


def duracion(ruta, tam=None):
    """Segundos que dura un tema (FLAC o MP3), o None si no se pudo saber."""
    return info_tema(ruta).get('seg')


def info_tema(ruta):
    """{seg, artista, titulo} de un tema, de su cabecera. Usa el cache en disco (datos/cache_duraciones.json)."""
    global _dur
    if _dur is None:
        try:
            _dur = json.load(open(_DURACIONES, encoding='utf-8'))
        except (OSError, ValueError):
            _dur = {}
    try:
        st = os.stat(ruta)
    except OSError:
        return None
    clave = f'{ruta}|{int(st.st_mtime)}|{st.st_size}'
    if isinstance(_dur.get(clave), dict):   # las entradas viejas eran solo segundos: se leen de nuevo
        return _dur[clave]
    info = {}
    try:
        with open(ruta, 'rb') as f:
            ext = os.path.splitext(ruta)[1].lower()
            info = _flac(f) if ext == '.flac' else _mp3(f, st.st_size) if ext == '.mp3' else {}
    except (OSError, struct.error, IndexError, ZeroDivisionError, ValueError):
        info = {}
    if info.get('seg'):
        info['seg'] = round(info['seg'], 1)
    _dur[clave] = {k: v for k, v in info.items() if v}
    _dur['_cambio'] = True
    return _dur[clave]


def _guardar_duraciones():
    if _dur and _dur.pop('_cambio', None):
        try:
            os.makedirs(os.path.dirname(_DURACIONES), exist_ok=True)
            json.dump(_dur, open(_DURACIONES, 'w', encoding='utf-8'))
        except OSError:
            pass


def _titulo(archivo):
    """'01 Enter Pharloom.flac' -> 'Enter Pharloom'."""
    t = os.path.splitext(archivo)[0]
    t = re.sub(r'^\s*\d{1,3}\s*[-._)]?\s*', '', t)
    return t.replace('_', ' ').strip() or archivo


def _formatos(carpeta):
    """{'MP3': [ {archivo, ruta, titulo, bytes} ], 'FLAC': [...]}, juntando las subcarpetas por extension."""
    res, tapa = {}, None
    for raiz, _, archivos in os.walk(carpeta):
        for a in sorted(archivos, key=str.lower):
            ext = os.path.splitext(a)[1].lower()
            p = os.path.join(raiz, a)
            if a.lower() in TAPAS and not tapa:
                tapa = p
            if ext not in AUDIO:
                continue
            try:
                tam = os.path.getsize(p)
            except OSError:
                continue
            i = info_tema(p)
            res.setdefault(ext[1:].upper(), []).append({'archivo': a, 'ruta': p, 'titulo': i.get('titulo') or _titulo(a), 'bytes': tam,
                                                        'seg': i.get('seg'), 'artista': i.get('artista') or i.get('artista_disco')})
    return res, tapa


def discos(juegos=None):
    """Las bandas sonoras instaladas, con su juego si se sabe (el "parent" en appinfo de Steam)."""
    if time.time() - _cache['t'] < 60:
        return _cache['discos']
    inst = steam.instalados()
    info = steam.appinfo({str(i['appid']) for i in inst}, completo=True)
    res = []
    for i in inst:
        a = info.get(str(i['appid'])) or {}
        if a.get('tipo') != 'music':
            continue
        base = os.path.dirname(os.path.dirname(i['carpeta']))   # la biblioteca de Steam
        carpeta = os.path.join(base, 'music', os.path.basename(i['carpeta']))
        if not os.path.isdir(carpeta):
            carpeta = i['carpeta']
        if not os.path.isdir(carpeta):
            continue
        formatos, tapa = _formatos(carpeta)
        if not formatos:
            continue
        if not tapa:
            arte = steam.portadas(i['appid'])
            tapa = arte.get('cabecera') or arte.get('portada')
        padre = str((a.get('comun') or {}).get('parent') or '')
        nombre = re.sub(r'\s*[-:]?\s*(Official\s+)?Soundtrack$', '', a['nombre'] or i['nombre'], flags=re.I).strip()
        res.append({
            'id': str(i['appid']), 'nombre': a['nombre'] or i['nombre'], 'corto': nombre, 'carpeta': carpeta,
            'tapa': tapa, 'bytes': i['bytes'], 'padre': padre,
            'formatos': formatos, 'origen': 'steam',
        })
    res.sort(key=lambda d: d['nombre'].lower())
    res += _de_la_compu()
    _guardar_duraciones()
    _cache.update(t=time.time(), discos=res)
    return res


def _de_la_compu(limite=3000):
    """Los audios de la carpeta Musica: cada subcarpeta con audios es un album; los sueltos de arriba van juntos.
    Mira hasta 3 niveles y como mucho 3000 archivos, para no recorrer de mas."""
    if not os.path.isdir(MUSICA):
        return []
    res, vistos = [], 0
    for raiz, carpetas, archivos in os.walk(MUSICA):
        if raiz[len(MUSICA):].count(os.sep) >= 3:
            carpetas[:] = []
        carpetas.sort(key=str.lower)
        temas, tapa = [], None
        for a in sorted(archivos, key=str.lower):
            p = os.path.join(raiz, a)
            if a.lower() in TAPAS and not tapa:
                tapa = p
            if os.path.splitext(a)[1].lower() not in AUDIO:
                continue
            vistos += 1
            try:
                i = info_tema(p)
                temas.append({'archivo': a, 'ruta': p, 'titulo': i.get('titulo') or _titulo(a), 'bytes': os.path.getsize(p),
                              'seg': i.get('seg'), 'artista': i.get('artista') or i.get('artista_disco')})
            except OSError:
                pass
        if temas:
            sueltos = os.path.normcase(raiz) == os.path.normcase(MUSICA)
            nombre = 'Audios sueltos' if sueltos else os.path.basename(raiz)
            res.append({'id': 'pc-%08x' % zlib.crc32(raiz.lower().encode()), 'nombre': nombre, 'corto': nombre, 'carpeta': raiz,
                        'tapa': tapa, 'bytes': sum(t['bytes'] for t in temas), 'padre': '',
                        'formatos': {'Audios': temas}, 'origen': 'sueltos' if sueltos else 'carpeta'})
        if vistos >= limite:
            break
    return res


def para_pagina(juegos=None):
    """Lo que necesita la pagina, sin rutas de cada tema. El juego de cada disco se busca aca (no en el cache),
    asi no se pierde si la lista de discos se armo antes que la de juegos."""
    por_steam = {str(j['steam']): j for j in (juegos or []) if j.get('steam')}
    def juego(d):
        j = por_steam.get(d.get('padre') or '')
        return {'id': j['id'], 'nombre': j['nombre']} if j else None
    return [{**{k: v for k, v in d.items() if k not in ('formatos', 'tapa', 'padre')}, 'tapa': bool(d['tapa']), 'juego': juego(d),
             'formatos': {f: [{'titulo': t['titulo'], 'bytes': t['bytes'], 'seg': t['seg'], 'artista': t.get('artista')} for t in ts]
                          for f, ts in sorted(d['formatos'].items(), key=lambda x: ORDEN_FORMATOS.get(x[0], 9))}}
            for d in discos(juegos)]


def ruta_tema(disco_id, formato, n):
    d = next((x for x in discos() if x['id'] == disco_id), None)
    temas = (d or {}).get('formatos', {}).get(formato) or []
    if not 0 <= n < len(temas):
        raise LookupError('Ese tema no existe.')
    return temas[n]['ruta']


def ruta_tapa(disco_id):
    d = next((x for x in discos() + _para_bajar_cache['lista'] if x['id'] == disco_id), None)
    if not d or not d['tapa']:
        raise LookupError('Sin tapa.')
    return d['tapa']


_para_bajar_cache = {'t': 0, 'lista': []}


def _tamano_jpg(ruta):
    """(ancho, alto) de un JPG leyendo solo sus marcadores, sin abrir la imagen entera."""
    try:
        with open(ruta, 'rb') as f:
            d = f.read(65536)
        i = 2
        while i + 9 < len(d):
            if d[i] != 0xFF:
                i += 1; continue
            if d[i + 1] in (0xC0, 0xC1, 0xC2):
                alto, ancho = struct.unpack('>HH', d[i + 5:i + 9]); return ancho, alto
            i += 2 + struct.unpack('>H', d[i + 2:i + 4])[0]
    except (OSError, struct.error):
        pass
    return 0, 0


def _tapa_cuadrada(carpeta):
    """La tapa del album: en librarycache Steam la guarda cuadrada (800 a 1600 px) con un nombre de hash."""
    mejor, lado = None, 0
    for raiz, _, archivos in os.walk(carpeta):
        for a in archivos:
            if a.lower().endswith('.jpg'):
                w, h = _tamano_jpg(os.path.join(raiz, a))
                if w == h and w >= 200 and w > lado:
                    mejor, lado = os.path.join(raiz, a), w
    return mejor


def para_bajar():
    """Las bandas sonoras que son tuyas en Steam pero no estan bajadas: apps de tipo music de la biblioteca
    (las que tienen arte en librarycache) que estan entre tus licencias. Steam las baja con steam://install."""
    if time.time() - _para_bajar_cache['t'] < 60:
        return _para_bajar_cache['lista']
    import os as _os
    base = _os.path.join(steam.STEAM, 'appcache', 'librarycache')
    try:
        ids = {d for d in _os.listdir(base) if d.isdigit()}
    except OSError:
        ids = set()
    tuyas = steam.apps_con_licencia()
    bajadas = {d['id'] for d in discos()}
    info = steam.appinfo(ids & tuyas, completo=True) if tuyas else {}
    res = []
    for a, i in info.items():
        if i.get('tipo') != 'music' or a in bajadas:
            continue
        arte = steam.portadas(a)
        nombre = i['nombre'] or a
        cuadrada = _tapa_cuadrada(_os.path.join(base, a))
        res.append({'id': a, 'nombre': nombre, 'corto': re.sub(r'\s*[-:]?\s*(Official\s+|Original\s+)?Soundtrack$', '', nombre, flags=re.I).strip() or nombre,
                    'padre': str((i.get('comun') or {}).get('parent') or ''), 'tapa': cuadrada or arte.get('portada') or arte.get('cabecera')})
    res.sort(key=lambda d: d['nombre'].lower())
    _para_bajar_cache.update(t=time.time(), lista=res)
    return res


def para_bajar_pagina(juegos=None):
    por_steam = {str(j['steam']): j for j in (juegos or []) if j.get('steam')}
    return [{'id': d['id'], 'nombre': d['nombre'], 'corto': d['corto'], 'tapa': bool(d['tapa']),
             'juego': ({'id': por_steam[d['padre']]['id'], 'nombre': por_steam[d['padre']]['nombre']} if d['padre'] in por_steam else None)}
            for d in para_bajar()]
