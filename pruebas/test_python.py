"""Pruebas del lado Python (red de seguridad para la limpieza). Sin dependencias: solo la biblioteca estandar.

    python pruebas/test_python.py --linea-base   guarda la huella de la API en pruebas/salida/linea-base/
                                                 (siempre con el codigo ORIGINAL de 346ca12, ver pruebas/original.py)
    python pruebas/test_python.py                compara el codigo de hoy contra esa linea base (falla si cambia la estructura)
    python pruebas/test_python.py --original     compara, pero levantando el codigo original (para ver que la prueba es estable)
    python pruebas/test_python.py --linea-base --codigo-actual   linea base con el codigo de hoy (solo si un cambio es a proposito)
    python pruebas/test_python.py --red          ademas consulta las rutas que salen a internet (Spotify, YouTube, Modrinth)
    python pruebas/test_python.py --puerto 47901 usa ese puerto para el servidor de prueba (rango 47900-47903)

Que prueba:
  1. que cada modulo de app/ se importe sin efectos (salvo armar_portadas.py, que es un script suelto);
  2. funciones puras (normalizar nombres, VDF, versiones de Minecraft, titulos y duraciones de temas, Spotify, YouTube),
     con los resultados que dan HOY (si la limpieza cambia uno, esta prueba lo marca);
  3. la API real: levanta su propio servidor, pide todas las rutas GET de solo lectura y guarda una "huella"
     estructural de cada respuesta (claves, tipos, cantidades; nunca nombres de juegos, rutas ni textos tuyos).
Nunca llama a una ruta que cambie algo (POST con efecto, Spotify salir/entrar, poner fondos, etc.)."""
import os, sys, io, re, json, time, socket, struct, unittest, importlib, subprocess, urllib.parse, urllib.request, http.client

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(RAIZ, 'app')
SALIDA = os.path.join(RAIZ, 'pruebas', 'salida')
BASE = os.path.join(SALIDA, 'linea-base')
PUERTOS = range(47900, 47904)   # 47904-47909 son de interfaz.mjs

# opciones propias (se sacan antes de que las vea unittest)
LINEA_BASE = '--linea-base' in sys.argv
RED = '--red' in sys.argv
# la linea base sale del codigo original salvo que se pida lo contrario; --original sirve tambien para comparar
ORIGINAL = ('--original' in sys.argv or LINEA_BASE) and '--codigo-actual' not in sys.argv
PUERTO_PEDIDO = None
if '--puerto' in sys.argv:
    PUERTO_PEDIDO = int(sys.argv[sys.argv.index('--puerto') + 1])
    del sys.argv[sys.argv.index('--puerto'):sys.argv.index('--puerto') + 2]
sys.argv = [a for a in sys.argv if a not in ('--linea-base', '--red', '--original', '--codigo-actual')]

sys.path.insert(0, APP)
MODULOS = ['detector', 'steam', 'mods', 'minecraft', 'respaldos', 'personal', 'arte', 'musica', 'modrinth', 'fondos',
           'youtube', 'spotify', 'servidor']


# ---------- 1. importar sin efectos ----------
class Importes(unittest.TestCase):
    def test_cada_modulo_se_importa(self):
        for m in MODULOS:
            with self.subTest(modulo=m):
                mod = importlib.import_module(m)
                self.assertTrue(hasattr(mod, '__file__'))

    def test_importar_no_lanza_hilos(self):
        # en un proceso aparte (aca ya estan importados): importar todo no debe dejar hilos ni servidores andando
        codigo = ('import sys, threading; sys.path.insert(0, sys.argv[1]); n = threading.active_count(); '
                  'import ' + ', '.join(MODULOS) + '; print(threading.active_count() - n)')
        r = subprocess.run([sys.executable, '-c', codigo, APP], capture_output=True, text=True, timeout=60,
                           creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        self.assertEqual(r.returncode, 0, r.stderr[-800:])
        self.assertEqual(r.stdout.strip(), '0')

    def test_servidor_no_arranca_al_importar(self):
        servidor = importlib.import_module('servidor')
        self.assertEqual(servidor.PUERTO, 47820)   # sin --puerto queda el de siempre
        self.assertTrue(callable(servidor.main))
        self.assertTrue(servidor.TOKEN)


# ---------- 2. funciones puras (resultados de hoy) ----------
class FuncionesPuras(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        global detector, steam, minecraft, mods, musica, spotify, servidor, youtube
        import detector, steam, minecraft, mods, musica, spotify, servidor, youtube

    def test_normalizar(self):
        casos = {'The Elder Scrolls V: Skyrim Special Edition': 'elderscrollsvskyrimspecial',
                 'Hollow Knight: Silksong': 'hollowknightsilksong', 'Pokémon™ Rojo GOTY': 'pokemontmrojo',
                 'Assassin’s Creed® Remastered': 'assassinscreed', '': ''}
        for t, esperado in casos.items():
            self.assertEqual(detector.normalizar(t), esperado, t)
        self.assertEqual(detector.normalizar(None), '')

    def test_resolver_y_abreviar(self):
        d = detector.TOKENS['{D}']
        self.assertEqual(detector.abreviar(d + '\\X\\Y'), '{D}/X/Y')
        self.assertEqual(detector.resolver('{D}/X/Y'), d + '\\X\\Y')
        self.assertIsNone(detector.resolver('{INST}/a'))
        self.assertEqual(detector.resolver('{INST}/a', r'C:\juego'), r'C:\juego\a')
        self.assertEqual(list(detector.TOKENS), ['{U}', '{D}', '{SG}', '{R}', '{L}', '{LL}', '{SC}', '{OT}', '{IMG}', '{CJ}', '{VC}'])

    def test_vdf_texto(self):
        self.assertEqual(steam._vdf_texto('"a"\n{\n "b" "1"\n "c" { "d" "x\\\\y" }\n}\n"e" "2"'),
                         {'a': {'b': '1', 'c': {'d': 'x\\y'}}, 'e': '2'})

    def test_vdf_binario(self):
        # 0x00 = objeto, 0x01 = texto, 0x02 = entero, 0x08 = fin; sin tabla de claves (formato v28)
        data = b'\x00raiz\x00' + b'\x01nombre\x00Far Cry\xae 3\x00' + b'\x02n\x00' + struct.pack('<i', 7) + b'\x08' + b'\x08'
        obj, pos = steam._kv_binario(data, 0, None)
        self.assertEqual(obj, {'raiz': {'nombre': 'Far Cry® 3', 'n': 7}})
        self.assertEqual(pos, len(data))

    def test_versiones_minecraft(self):
        self.assertEqual(minecraft._num('26.2.1'), (26, 2, 1))
        self.assertEqual(minecraft._num('26.3-snapshot-3'), (26, 3, 0))
        self.assertEqual(minecraft._num('1.21'), (1, 21, 0))
        for v in ('abc', '', None):
            self.assertIsNone(minecraft._num(v))
        casos = [('~26.2', '26.2.1', 'si'), ('>=26.2 <26.3', '26.2.5', 'si'), ('>=26.2 <26.3', '26.3', 'no'),
                 ('26.2.x', '26.2.4', 'si'), ('[1.20,1.21)', '1.20.4', 'si'), ('[1.20,1.21)', '1.21', 'no'),
                 ('1.19 || 1.20', '1.20.1', 'si'), ('*', '1.0', 'si'), ('^1.20', '1.21', 'si'), ('', '', None),
                 ('>1.20', '1.20', 'no'), ('1.20.1', '1.20.1', 'si'), ('=1.20', '1.20.6', 'si')]
        for spec, v, esperado in casos:
            self.assertEqual(minecraft.compatible(spec, v), esperado, (spec, v))

    def test_version_en_nombre(self):
        casos = [('sodium-fabric-0.5.8+mc1.20.4.jar', '1.20.4', '1.20.4'), ('modmenu-26.2.0.jar', '26.2.0', '26.2.0'),
                 ('iris-mc26.2-1.8.jar', '26.2', '1.8'), ('algo.jar', None, None), ('fabric-api-0.92.0+1.20.1.jar', '1.20.1', '1.20.1')]
        for n, a, b in casos:
            self.assertEqual(minecraft.version_en_nombre(n), a, n)
            self.assertEqual(mods.version_mc_de_nombre(n), b, n)

    def test_evaluar_mod(self):
        casos = [(({'mc': '>=1.20'}, 'x-1.19.2.jar', '1.20.4'), ('si', 'Pide Minecraft >=1.20 (el archivo se hizo para 1.19.2).')),
                 (({'mc': '~1.20'}, 'x.jar', '1.21'), ('no', 'El mod pide Minecraft ~1.20.')),
                 (({}, 'x+1.20.1.jar', '1.20.4'), ('si', 'Según el nombre del archivo es para 1.20.1.')),
                 (({}, 'x.jar', '1.20.1'), (None, 'El mod no dice para qué versión es.')),
                 ((None, 'x.jar', None), (None, '')),
                 (({'mc': '>=1.20'}, 'x+1.20.1.jar', '1.20.4'), ('si', 'Pide Minecraft >=1.20.')),
                 (({'mc': '>=1.20'}, 'x+26.2.jar', '1.20.4'), ('dudoso', 'Dice >=1.20, pero el archivo es para 26.2: seguramente no funcione.'))]
        for args, esperado in casos:
            self.assertEqual(minecraft.evaluar(*args), esperado, args)

    def test_titulo_de_tema(self):
        casos = {'01 Enter Pharloom.flac': 'Enter Pharloom', '12_-_Main_Theme.mp3': '- Main Theme', '  3) Final.ogg': 'Final',
                 '42.mp3': '42.mp3', 'sin numero.wav': 'sin numero'}
        for a, esperado in casos.items():
            self.assertEqual(musica._titulo(a), esperado, a)

    def test_texto_id3(self):
        self.assertEqual(musica._texto_id3(b'\x00Hola mundo\x00'), 'Hola mundo')
        self.assertEqual(musica._texto_id3('\x03Canción'.encode('utf-8')), 'Canción')
        self.assertEqual(musica._texto_id3(b'\x01' + 'Tema'.encode('utf-16')), 'Tema')

    def test_flac(self):
        si = bytearray(34)
        si[10:18] = ((44100 << 44) | (2 << 41) | (15 << 36) | 441000).to_bytes(8, 'big')
        vc = struct.pack('<I', 3) + b'lib' + struct.pack('<I', 2)
        for c in (b'TITLE=Tema uno', b'ARTIST=Banda'):
            vc += struct.pack('<I', len(c)) + c
        flac = b'fLaC' + bytes([0]) + (34).to_bytes(3, 'big') + bytes(si) + bytes([0x84]) + len(vc).to_bytes(3, 'big') + vc
        self.assertEqual(musica._flac(io.BytesIO(flac)), {'seg': 10.0, 'titulo': 'Tema uno', 'artista': 'Banda'})
        self.assertEqual(musica._flac(io.BytesIO(b'OggS')), {})

    def test_mp3(self):
        cuadro = bytes([0xFF, 0xFB, 0x90, 0x00])   # MPEG1 capa 3, 128 kbps, 44100 Hz
        self.assertEqual(musica._mp3_info(io.BytesIO(cuadro + bytes(400)), 1_600_000), {'seg': 100.0})
        xing = cuadro + bytes(32) + b'Xing' + bytes([0, 0, 0, 1]) + struct.pack('>I', 1000) + bytes(300)
        self.assertAlmostEqual(musica._mp3_info(io.BytesIO(xing), 500000)['seg'], 26.122448979591837)
        tag = b'TIT2' + struct.pack('>I', 6) + b'\x00\x00\x00Hola!' + b'TPE1' + struct.pack('>I', 5) + b'\x00\x00\x00Yo12'
        n = len(tag)
        id3 = b'ID3\x03\x00\x00' + bytes([(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127]) + tag
        info = musica._mp3_info(io.BytesIO(id3 + cuadro + bytes(400)), 1_600_000)
        self.assertEqual((info['titulo'], info['artista']), ('Hola!', 'Yo12'))
        self.assertAlmostEqual(info['seg'], 99.9974375)

    def test_spotify_formatos(self):
        self.assertEqual(spotify._img([]), '')
        self.assertEqual(spotify._img([{'url': 'g'}, {'url': 'c'}]), 'c')
        self.assertEqual(spotify._img([{'url': 'g'}, {'url': 'c'}], True), 'g')
        self.assertEqual(spotify._img([{'url': 'u'}]), 'u')
        self.assertEqual(spotify._tema({'name': 'T', 'artists': [{'name': 'A'}, {'name': 'B'}], 'uri': 'u', 'duration_ms': 123456,
                                        'album': {'images': [{'url': 'g'}, {'url': 'c'}]}}),
                         {'titulo': 'T', 'artista': 'A, B', 'uri': 'u', 'seg': 123, 'img': 'c'})
        self.assertEqual(spotify._lista_corta({'id': 'i', 'name': 'n', 'images': [{'url': 'g'}], 'tracks': {'total': 3}, 'owner': {'display_name': 'd'}}),
                         {'id': 'i', 'tipo': 'playlist', 'nombre': 'n', 'img': 'g', 'temas': 3, 'de': 'd'})
        self.assertEqual(spotify._album_corto({'id': 'i', 'name': 'n', 'images': [], 'total_tracks': 9, 'artists': [{'name': 'x'}], 'release_date': '2020-01-02'}),
                         {'id': 'i', 'tipo': 'album', 'nombre': 'n', 'img': '', 'temas': 9, 'de': 'x', 'anio': '2020'})
        self.assertEqual(spotify.VUELTA, 'http://127.0.0.1:47820/spotify/vuelta')   # registrada en Spotify: no puede cambiar

    def test_youtube_videos(self):
        r = []
        youtube._videos({'x': [{'videoRenderer': {'videoId': 'v1', 'title': {'runs': [{'text': 'Ti'}, {'text': 'tulo'}]},
                                                  'ownerText': {'runs': [{'text': 'Canal'}]}, 'lengthText': {'simpleText': '3:21'},
                                                  'shortViewCountText': {'simpleText': '1 M'}}}, {'videoRenderer': {}}]}, r)
        self.assertEqual(r, [{'id': 'v1', 'titulo': 'Titulo', 'canal': 'Canal', 'duracion': '3:21', 'vistas': '1 M'}])

    def test_servidor_auxiliares(self):
        self.assertEqual(servidor._lista_nombres(['a']), 'a')
        self.assertEqual(servidor._lista_nombres(['a', 'b', 'c']), 'a, b y c')
        self.assertTrue(servidor._adentro(r'C:\a\b\c', r'C:\a'))
        self.assertFalse(servidor._adentro(r'C:\a', r'C:\a'))
        self.assertFalse(servidor._adentro(r'C:\ab', r'C:\a'))
        self.assertTrue(servidor._adentro(r'c:\A\B', r'C:\a'))

    def test_entra_mod(self):
        u = {'ocultar': ['viejo.jar'], 'filtro': ['.jar']}
        self.assertTrue(mods._entra('sodium.jar', u))
        self.assertFalse(mods._entra('viejo.jar', u))
        self.assertFalse(mods._entra('leeme.txt', u))
        self.assertFalse(mods._entra('desktop.ini', {}))
        self.assertFalse(mods._entra('.oculto', {}))


# ---------- 3. huella estructural de la API ----------
# diccionarios que en realidad son "mapas" (las claves son datos: ids de juegos, formatos): se cuentan, no se listan
MAPAS = ('opiniones', 'formatos', 'conjuntos', 'juegos[].ajustes', 'juego.ajustes')
# textos que son de la app (valores fijos), no del usuario: se guardan los valores que aparecen
ENUMS = {'tienda', 'origen_fecha', 'origen_horas', 'origen', 'estado', 'cargador', 'accion'}


def forma(x, ruta=''):
    if isinstance(x, dict):
        clave = ruta.split('.')[-1]
        if clave in MAPAS or ruta in MAPAS or any(ruta.endswith('.' + m) for m in MAPAS):
            return {'t': ['mapa'], 'n': len(x), 'v': unir([forma(v, ruta + '{}') for v in x.values()])}
        return {'t': ['dict'], 'k': {k: forma(v, (ruta + '.' if ruta else '') + k) for k, v in x.items()}}
    if isinstance(x, list):
        return {'t': ['lista'], 'n': len(x), 'v': unir([forma(v, ruta + '[]') for v in x])}
    t = {'t': ['null']} if x is None else {'t': [type(x).__name__]}
    if isinstance(x, str) and ruta.split('.')[-1] in ENUMS:
        t['vals'] = [x]
    return t


def unir(formas):
    """Une las formas de los elementos de una lista: claves de todos, tipos posibles, cantidades sumadas."""
    if not formas:
        return None
    r = {'t': []}
    for f in formas:
        if f is None:
            continue
        r['t'] = sorted(set(r['t']) | set(f['t']))
        if 'vals' in f:
            r['vals'] = sorted(set(r.get('vals', [])) | set(f['vals']))
        if 'n' in f:
            r['n'] = r.get('n', 0) + f['n']
        if 'k' in f:
            k = r.setdefault('k', {})
            for nombre, sub in f['k'].items():
                k[nombre] = unir([k.get(nombre), sub]) if nombre in k else sub
        if 'v' in f and f['v'] is not None:
            r['v'] = unir([r.get('v'), f['v']]) if r.get('v') else f['v']
    return r


def diferencias(a, b, ruta='$'):
    """Lista de diferencias legibles entre dos huellas."""
    if type(a) != type(b):
        return [f'{ruta}: era {json.dumps(a, ensure_ascii=False)[:120]}, ahora {json.dumps(b, ensure_ascii=False)[:120]}']
    if isinstance(a, dict):
        out = []
        for k in sorted(set(a) | set(b)):
            if k not in a:
                out.append(f'{ruta}.{k}: aparecio (nuevo)')
            elif k not in b:
                out.append(f'{ruta}.{k}: desaparecio')
            else:
                out += diferencias(a[k], b[k], f'{ruta}.{k}')
        return out
    if a != b:
        return [f'{ruta}: era {json.dumps(a, ensure_ascii=False)[:160]}, ahora {json.dumps(b, ensure_ascii=False)[:160]}']
    return []


def puerto_libre():
    for p in ([PUERTO_PEDIDO] if PUERTO_PEDIDO else PUERTOS):
        with socket.socket() as s:
            try:
                s.bind(('127.0.0.1', p))
                return p
            except OSError:
                continue
    raise RuntimeError('No hay puerto libre entre 47900 y 47903.')


class Api(unittest.TestCase):
    proc = None

    @classmethod
    def setUpClass(cls):
        cls.puerto = puerto_libre()
        cls.base = f'http://127.0.0.1:{cls.puerto}'
        programa = os.path.join(RAIZ, 'pruebas', 'original.py') if ORIGINAL else os.path.join(APP, 'servidor.py')
        print(f'\nservidor de prueba en {cls.puerto} con el codigo {"ORIGINAL (346ca12)" if ORIGINAL else "de hoy"}', file=sys.stderr)
        cls.proc = subprocess.Popen([sys.executable, programa, '--sin-ventana', '--siempre', '--puerto', str(cls.puerto)],
                                    cwd=RAIZ, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                    creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        html = None
        for _ in range(120):
            try:
                html = urllib.request.urlopen(cls.base + '/', timeout=5).read().decode('utf-8')
                break
            except OSError:
                time.sleep(.25)
        if html is None:
            cls.tearDownClass()
            raise RuntimeError('El servidor de prueba no arranco.')
        cls.html = html
        cls.token = re.search(r'<meta name="token" content="([^"]+)"', html).group(1)
        # se espera a que termine de medir pesos y de poner al dia la supercarpeta: asi la respuesta es la de siempre
        for _ in range(240):
            d = cls.get_json('/api/juegos')[1]
            if not d.get('midiendo') and not d.get('supercarpeta', {}).get('trabajando'):
                break
            time.sleep(.5)
        cls.huellas = {}

    @classmethod
    def tearDownClass(cls):
        if cls.proc:   # solo el proceso que lanzo esta prueba (por su propio identificador)
            cls.proc.kill()
            cls.proc.wait(10)
            cls.proc = None

    # ---- pedidos ----
    @classmethod
    def pedir(cls, ruta, token=True, encabezados=None, metodo='GET', cuerpo=None, host=None):
        c = http.client.HTTPConnection('127.0.0.1', cls.puerto, timeout=120)
        h = {'Host': host or f'127.0.0.1:{cls.puerto}'}
        if token:
            h['X-Token'] = cls.token
        h.update(encabezados or {})
        c.request(metodo, ruta, body=cuerpo, headers=h)
        r = c.getresponse()
        datos = r.read()
        c.close()
        return r.status, dict((k.lower(), v) for k, v in r.getheaders()), datos

    @classmethod
    def get_json(cls, ruta, **kw):
        st, h, d = cls.pedir(ruta, **kw)
        try:
            return st, json.loads(d)
        except ValueError:
            return st, None

    def anotar(self, nombre, huella):
        self.huellas[nombre] = huella

    def huella_json(self, ruta):
        st, d = self.get_json(ruta)
        return {'estado': st, 'forma': forma(d)}

    def huella_binaria(self, ruta, **kw):
        st, h, d = self.pedir(ruta, token=False, **kw)
        return {'estado': st, 'tipo': h.get('content-type'), 'rango': bool(h.get('content-range')), 'vacio': not d}

    # ---- las pruebas (en orden: unittest las corre por nombre) ----
    def test_1_pagina_y_archivos(self):
        st, h, d = self.pedir('/', token=False)
        html = d.decode('utf-8')
        self.assertEqual(st, 200)
        self.assertNotIn('__TOKEN__', html)
        self.anotar('GET /', {'estado': st, 'tipo': h.get('content-type'), 'ids': sorted(set(re.findall(r'\sid="([^"]+)"', html))),
                              'scripts': re.findall(r'<script[^>]*src="([^"]+)"', html),
                              'enlaces': re.findall(r'<link[^>]*href="([^"]+)"', html)})
        # los archivos que la pagina, el estilo y el manifiesto piden por /web/...
        textos = html
        web = os.path.join(SALIDA, 'original', 'web') if ORIGINAL else os.path.join(APP, 'web')
        for a in ('app.js', 'estilo.css', 'app.webmanifest'):
            p = os.path.join(web, a)
            if os.path.isfile(p):
                with open(p, encoding='utf-8') as f:
                    textos += f.read()
        usados = sorted(set(re.findall(r'/web/[A-Za-z0-9_./-]+\.[a-z0-9]+', textos)))
        for u in usados:
            st, h, d = self.pedir(u, token=False)
            self.anotar('GET ' + u, {'estado': st, 'tipo': h.get('content-type'), 'vacio': not d})

    def test_2_seguridad(self):
        self.anotar('seguridad: api sin token', {'estado': self.pedir('/api/juegos', token=False)[0]})
        self.anotar('seguridad: host ajeno', {'estado': self.pedir('/', host='evil.example')[0]})
        self.anotar('seguridad: ruta que no existe', {'estado': self.pedir('/api/no-existe')[0]})
        self.anotar('seguridad: salir de web/', {'estado': self.pedir('/web/../servidor.py', token=False)[0],
                                                'estado_barra_invertida': self.pedir('/web/..%5Cservidor.py', token=False)[0]})
        self.anotar('seguridad: captura sin token', {'estado': self.pedir('/captura?id=x&n=0', token=False)[0]})
        self.anotar('seguridad: musica sin token', {'estado': self.pedir('/musica/tapa?id=x', token=False)[0]})
        self.anotar('seguridad: fondo sin token', {'estado': self.pedir('/fondo-vista?id=x', token=False)[0]})
        self.anotar('seguridad: spotify entrar sin token', {'estado': self.pedir('/spotify/entrar', token=False)[0]})
        # la vuelta de Spotify sin codigo ni "state": no guarda nada, redirige a la pagina con el error
        st, h, _ = self.pedir('/spotify/vuelta', token=False)
        self.anotar('seguridad: spotify vuelta sin codigo', {'estado': st, 'a_la_pagina': h.get('location', '').startswith('/?spotify=')})
        # un POST sin token se rechaza antes de hacer nada; uno con token a una ruta que no existe da 404
        self.anotar('seguridad: post sin token', {'estado': self.pedir('/api/abrir', token=False, metodo='POST', cuerpo=b'{}',
                                                                     encabezados={'Content-Type': 'application/json'})[0]})
        self.anotar('seguridad: post a ruta que no existe', {'estado': self.pedir('/api/no-existe', metodo='POST', cuerpo=b'{}',
                                                                                encabezados={'Content-Type': 'application/json'})[0]})
        self.anotar('seguridad: juego que no existe', self.huella_json('/api/juego?id=no-existe-este-juego'))

    def test_3_api_json(self):
        for ruta in ('/api/juegos', '/api/musica', '/api/fondos', '/api/ventana', '/api/spotify', '/api/registro', '/api/minecraft'):
            h = self.huella_json(ruta)
            self.assertEqual(h['estado'], 200, ruta)
            self.anotar('GET ' + ruta, h)
        mc = self.get_json('/api/minecraft')[1] or {}
        if mc.get('versiones'):
            self.anotar('GET /api/minecraft?version=(la primera)', self.huella_json('/api/minecraft?version=' + urllib.parse.quote(mc['versiones'][0]['mc'])))

    def test_4_fichas(self):
        """La ficha de algunos juegos elegidos por un criterio fijo (no se guarda cual es)."""
        lista = sorted(self.get_json('/api/juegos')[1]['juegos'], key=lambda j: j['id'])
        criterios = {
            'minecraft': lambda j: j['id'] == 'minecraft',
            'instalado con mods': lambda j: j['instalado'] and j['mods'] and j['id'] != 'minecraft',
            'instalado sin mods': lambda j: j['instalado'] and not j['mods'],
            'desinstalado con partidas': lambda j: not j['instalado'] and j['partidas'],
            'con capturas': lambda j: j['capturas'],
            'con respaldo': lambda j: j.get('respaldo'),
            'oculto': lambda j: j.get('oculto'),
        }
        self.elegidos = {}
        for nombre, f in criterios.items():
            j = next((x for x in lista if f(x)), None)
            if not j:
                self.anotar('ficha: ' + nombre, 'no hay')
                continue
            self.elegidos[nombre] = j
            h = self.huella_json('/api/juego?id=' + urllib.parse.quote(j['id']))
            self.assertEqual(h['estado'], 200, nombre)
            self.anotar('ficha: ' + nombre, h)
        type(self).elegidos = self.elegidos

    def test_5_imagenes_y_audio(self):
        t = urllib.parse.quote(self.token)
        lista = sorted(self.get_json('/api/juegos')[1]['juegos'], key=lambda j: j['id'])
        for clase in ('portada', 'fondo', 'logo', 'cabecera'):
            j = next((x for x in lista if x['arte'].get(clase)), None)
            if j:
                self.anotar('arte: ' + clase, self.huella_binaria(f"/arte/{urllib.parse.quote(j['id'])}/{clase}"))
        self.anotar('arte: juego que no existe', {'estado': self.pedir('/arte/no-existe/portada', token=False)[0]})
        # una captura del primer juego que tenga
        con = next((x for x in lista if x['capturas']), None)
        if con:
            det = self.get_json('/api/juego?id=' + urllib.parse.quote(con['id']))[1]
            if det.get('capturas') and det['capturas'].get('total'):
                self.anotar('captura n=0', self.huella_binaria(f"/captura?id={urllib.parse.quote(con['id'])}&n=0&t={t}"))
                self.anotar('captura fuera de rango', {'estado': self.pedir(f"/captura?id={urllib.parse.quote(con['id'])}&n=99999&t={t}", token=False)[0]})
        # musica: tapa y los primeros bytes de un tema
        m = self.get_json('/api/musica')[1]
        disco = next((d for d in sorted(m['discos'], key=lambda d: d['id']) if d.get('tapa')), None)
        if disco:
            self.anotar('musica: tapa', self.huella_binaria(f"/musica/tapa?id={urllib.parse.quote(disco['id'])}&t={t}"))
        disco = next((d for d in sorted(m['discos'], key=lambda d: d['id']) if d.get('formatos')), None)
        if disco:
            f = sorted(disco['formatos'])[0]
            self.anotar('musica: tema (rango)', self.huella_binaria(f"/musica/tema?id={urllib.parse.quote(disco['id'])}&f={f}&n=0&t={t}",
                                                                   encabezados={'Range': 'bytes=0-99'}))
        # vista previa de un fondo
        fnd = self.get_json('/api/fondos')[1]
        fondo = next((x for x in sorted(fnd.get('fondos', []), key=lambda x: x['id']) if x.get('hay_vista')), None)
        if fondo:
            self.anotar('fondo: vista', self.huella_binaria(f"/fondo-vista?id={urllib.parse.quote(fondo['id'])}&t={t}"))
        # icono de un mod de Minecraft
        mc = self.get_json('/api/minecraft')[1] or {}
        item = next((i for i in sorted(mc.get('items', []), key=lambda i: i['nombre']) if i.get('activo') and (i.get('mc') or {}).get('icono')), None)
        if item:
            self.anotar('minecraft: icono de mod', self.huella_binaria('/mc-icono?archivo=' + urllib.parse.quote(item['nombre']) + '&activo=1'))

    @unittest.skipUnless(RED, 'sin --red: no se consulta internet')
    def test_6_red(self):
        """Rutas que salen a internet: solo se mira que respondan y sus claves de primer nivel (los resultados cambian solos)."""
        def arriba(ruta):
            st, d = self.get_json(ruta)
            return {'estado': st, 'claves': sorted(d) if isinstance(d, dict) else type(d).__name__}
        sp = self.get_json('/api/spotify')[1]
        rutas = ['/api/youtube?q=hollow%20knight%20soundtrack', '/api/modrinth?q=sodium&tipo=mod&version=']
        if sp.get('conectado'):
            rutas += ['/api/spotify/datos', '/api/spotify/buscar?q=hollow%20knight']
        for r in rutas:
            self.anotar('red: ' + r.split('?')[0], arriba(r))
        yt = self.get_json(rutas[0])[1] or {}
        if yt.get('resultados'):
            self.anotar('red: /api/youtube/capitulos', arriba('/api/youtube/capitulos?v=' + urllib.parse.quote(yt['resultados'][0]['id'])))
        if sp.get('conectado'):
            d = self.get_json('/api/spotify/datos')[1] or {}
            if d.get('listas'):
                self.anotar('red: /api/spotify/lista', arriba('/api/spotify/lista?id=' + urllib.parse.quote(d['listas'][0]['id'])))
            if d.get('albumes'):
                self.anotar('red: /api/spotify/album', arriba('/api/spotify/album?id=' + urllib.parse.quote(d['albumes'][0]['id'])))

    def test_9_comparar(self):
        """Guarda la huella; sin --linea-base la compara con la guardada."""
        os.makedirs(SALIDA, exist_ok=True)
        nombre = 'api-red.json' if RED else 'api.json'
        with open(os.path.join(SALIDA, nombre), 'w', encoding='utf-8') as f:
            json.dump(self.huellas, f, ensure_ascii=False, indent=1, sort_keys=True)
        if LINEA_BASE:
            os.makedirs(BASE, exist_ok=True)
            with open(os.path.join(BASE, nombre), 'w', encoding='utf-8') as f:
                json.dump(self.huellas, f, ensure_ascii=False, indent=1, sort_keys=True)
            print(f'\nlinea base guardada: {os.path.join(BASE, nombre)} ({len(self.huellas)} huellas)')
            return
        p = os.path.join(BASE, nombre)
        if not os.path.isfile(p):
            self.fail(f'No hay linea base ({p}). Corre primero con --linea-base, sobre el codigo que anda.')
        with open(p, encoding='utf-8') as f:
            base = json.load(f)
        actual = json.loads(json.dumps(self.huellas))
        difs = diferencias(base, actual)
        if difs:
            self.fail(f'La API cambio en {len(difs)} lugares (si cambiaron tus datos, por ejemplo instalaste un juego, '
                      'regenera la linea base sobre el codigo original):\n  ' + '\n  '.join(difs[:80]))


if __name__ == '__main__':
    unittest.main(verbosity=2)
