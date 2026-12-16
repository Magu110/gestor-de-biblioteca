# Pruebas (red de seguridad para la limpieza)

Sirven para confirmar que, después de ordenar el código, el Gestor de biblioteca se ve y se comporta **igual que antes**.
Comparan el código de hoy contra una *línea base* sacada del código original (commit `346ca12`).

Sin dependencias: Python con la biblioteca estándar, Node 24 y Microsoft Edge (que ya viene con Windows).

## Cómo correrlas

Desde la carpeta del proyecto (`Administrador de juegos`):

```
node pruebas/correr.mjs                  # compara todo y dice OK o FALLA con un resumen
node pruebas/correr.mjs --linea-base     # vuelve a sacar la línea base (con el código ORIGINAL)
node pruebas/correr.mjs --original       # compara levantando el código original (para ver que la batería es estable)
node pruebas/correr.mjs --solo-python    # o --solo-interfaz
node pruebas/correr.mjs --red            # además consulta lo que sale a internet (YouTube, Modrinth, Spotify si está conectado)
```

Cada parte también se puede correr suelta:

```
python pruebas/test_python.py [--linea-base] [--original] [--red] [--puerto 47901]
node pruebas/interfaz.mjs [--linea-base] [--original] [--puerto 47905] [--umbral 0.1] [--solo ficha] [--detalle]
```

Tarda unos 2 o 3 minutos en total. **Las pruebas no tocan nada tuyo**: no ponen fondos, no lanzan juegos, no activan mods,
no hacen respaldos, no guardan opiniones ni ajustes, no tocan Spotify. Son de lectura.

### La línea base sale siempre del código original

`--linea-base` no usa `app/` tal como está: levanta el servidor con `pruebas/original.py`, que lee cada `.py` con
`git show 346ca12:app/...` y saca la página (`app/web/`) de ese mismo commit a `pruebas/salida/original/web/`.
Usa tus datos de hoy (catálogo, caché, carpetas de juegos), así que:

- si una comparación falla porque **cambiaron tus datos** (jugaste, instalaste algo, sacaste capturas, bajaste música),
  se vuelve a sacar la línea base y se compara de nuevo. Si sigue fallando, el cambio es del código;
- se puede sacar en cualquier momento, aunque `app/` esté a medio limpiar.

Si un cambio de comportamiento es **a propósito**, se puede aceptar con `--linea-base --codigo-actual` (línea base con el código de hoy).
Usalo solo después de revisar que lo único distinto es lo que se quería cambiar.

## Puertos

| Qué | Puerto |
|---|---|
| El Gestor de siempre (el tuyo) | 47820, **no se toca nunca** |
| Servidor de `test_python.py` | 47900 a 47903 (el primero libre) |
| Servidor de `interfaz.mjs` | 47904 a 47906 |
| Edge de `interfaz.mjs` (depuración) | el del servidor + 3 (47907 a 47909) |

Cada prueba levanta su propio servidor (`--sin-ventana --siempre --puerto N`) y al terminar apaga **solo ese proceso** (por su identificador).
Edge corre sin ventana, sin sonido (`--mute-audio`) y con un perfil temporal `gestor-pruebas-edge-*`; al terminar se cierran solo los Edge con ese perfil
y el perfil se borra. Brave y los Edge tuyos no se tocan.

## Qué cubre

**`test_python.py`** (unittest):
1. Cada módulo de `app/` se importa sin efectos (y sin dejar hilos andando). `armar_portadas.py` queda afuera: es un script suelto que necesita PIL.
2. Funciones puras con los resultados que dan hoy: normalizar nombres, rutas abreviadas, VDF de texto y binario de Steam, versiones y compatibilidad de Minecraft,
   versión en el nombre de un mod, títulos de temas, ID3/FLAC/MP3, formatos de Spotify y YouTube, auxiliares del servidor.
3. La API real: todas las rutas GET de solo lectura (`/`, `/web/...`, `/api/juegos`, `/api/juego`, `/api/musica`, `/api/fondos`, `/api/ventana`,
   `/api/spotify`, `/api/registro`, `/api/minecraft`, arte, capturas, tapas, temas con rango, vistas de fondos, íconos de mods) y la seguridad
   (token, Host ajeno, salir de `web/`, rutas que no existen, vuelta de Spotify sin código). De cada respuesta guarda una *huella*:
   claves, tipos, cantidades y valores fijos de la app; **nunca** nombres de juegos, rutas ni textos tuyos.

**`interfaz.mjs`** (Edge sin ventana por CDP, 1500x1000): 53 pasos, cada uno con errores JS/consola (tienen que ser 0), huella del DOM
(clases presentes, cantidades de elementos clave, textos de la interfaz con los datos tapados) y captura PNG comparada píxel a píxel:
- intro (con movimiento, congelada a los 600, 1500 y 2690 ms; en claro y oscuro), que se saque sola, y que con movimiento reducido se saque enseguida;
- inicio, encabezado, destacado (el segundo y vuelta), modo histórico;
- estantes (instalados, desinstalados, "antes"), filtros (instalados, mods, olvidados, todos) y orden (nombre, horas, peso);
- búsqueda (con resultados y sin resultados);
- ficha del juego del destacado y de Minecraft, con todas sus pestañas;
- Música: inicio, Música local, Lista de fondo, YouTube, Spotify (como "no conectado") y un disco;
- Fondos: Wallpaper Engine (todos y solo video) y Tuyos;
- Pendientes;
- modo claro (inicio, ficha, música, fondos) y vuelta a oscuro.

Para que dos corridas den lo mismo: hora fija (la de la línea base), `Math.random` con semilla, rotación del destacado quieta,
movimiento reducido (salvo la intro), animaciones terminadas o congeladas antes de cada captura, la música en pausa al principio del tema,
el espacio libre del disco fijo y Spotify como "no conectado". Los POST con efecto se cortan antes de llegar al servidor (si la página intenta uno, es FALLA);
las llamadas a internet (Spotify, YouTube, Modrinth, imágenes externas) también se cortan.

Tolerancia de las capturas: un píxel cuenta como distinto si algún canal cambia más de 24 (de 255); una captura falla si más del 0,1 % de sus píxeles
son distintos (`--umbral`). Las imágenes de diferencias quedan en `pruebas/salida/interfaz/dif-<paso>.png` (lo distinto en rojo).

## Qué NO cubre

- Las acciones con efecto real (abrir juegos, poner o pausar fondos, Wallpaper Engine, activar mods, respaldar y restaurar, desinstalar, mover,
  guardar opiniones y ajustes, subir archivos, Spotify entrar/salir/reproducir): solo se prueba que sin token se rechacen.
  Si se toca ese código, probarlo a mano con cuidado.
- `/api/spotify/token` y lo que sale a internet: solo con `--red`, y ahí solo se miran las claves de primer nivel (los resultados cambian solos).
- La ventana instalada de Brave (barra de título propia, window-controls-overlay), el apagado automático del servidor, el sonido real y los videos andando.
- Hover, arrastrar y soltar, y el teclado más allá de Escape.
- La URL de vuelta de Spotify queda fija en `127.0.0.1:47820` a propósito (es la registrada en Spotify); con `--puerto` no cambia.

## Archivos

- `test_python.py`, `interfaz.mjs`, `correr.mjs`, `original.py`: las pruebas (versionadas).
- `salida/` (no versionada, en `.gitignore`): la última corrida, `salida/linea-base/` (la línea base) y `salida/original/` (la página del commit original).
  No contiene datos personales en las huellas, pero las capturas PNG sí muestran tu biblioteca: no las subas a ningún lado.
