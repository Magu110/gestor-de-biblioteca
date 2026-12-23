# Administrador de juegos: guía técnica

Este documento sirve para retomar el proyecto: cómo está armado, de qué depende, qué se cambió y cómo probarlo.

- Para usarlo: `README.md`.
- Para saber dónde quedó: `ESTADO.md`.
- Para ver lo que falta y las ideas: `PENDIENTES.md` (solo local, no se sube a GitHub).

## Reglas del usuario (no negociables)

- No mover carpetas de instalación, partidas ni mods: los juegos y los launchers las buscan en su ruta exacta.
- No borrar archivos de juegos sin preguntar. Lo único que se borra son respaldos propios, y van a la Papelera.
- Todo en español (rioplatense, "vos") y fácil de usar.
- La PC se recalienta (el SSD calienta). Por eso:
  - nada de recorridos pesados del disco;
  - como máximo un Edge invisible a la vez;
  - el trabajo pesado se deja para después.
- Puede haber otras sesiones de Claude editando los mismos archivos (sobre todo `armar-juegos.ps1`). Releé el archivo antes de reescribirlo. Las versiones viejas quedan en `~\.claude\file-history\`.

## Dependencias

| Qué | Dónde | Para qué |
|---|---|---|
| Python 3.14 | `C:\Python314\` (`pythonw.exe` para abrir sin consola) | Servidor y detección. Solo usa la biblioteca estándar. |
| Pillow (PIL) | instalado en ese Python | Solo `app\armar_portadas.py` y `generar_iconos.py`. El servidor no lo necesita. |
| Brave (o Edge si no está) | `%LOCALAPPDATA%\BraveSoftware\Brave-Browser\Application\brave.exe` | Abre la página en modo app (`--app`). Ver `abrir_ventana` en `servidor.py`. |
| PowerShell 5.1 | el que trae Windows | `instalar-accesos.ps1`, `armar-juegos.ps1`, `poner-icono.ps1`. |
| Node 24 | opcional | Solo para capturas de prueba: `captura.mjs`, que maneja Edge por CDP. Estaba en el scratchpad de la sesión: si se perdió, se rehace. |
| Biblioteca de íconos | `%USERPROFILE%\Atención del dispositivo\Personalización del dispositivo\Iconización\` | `Iconos\*.ico`, `Iconos\generar_iconos.py`, `Scripts\poner-icono.ps1`, `Scripts\armar-juegos.ps1`, `Logs\Registro de iconizacion.csv`. |

No hay `pip install` ni `npm install`: el servidor es stdlib puro.

## Estructura

```
Administrador de juegos\
  catalogo.json          lista de juegos: lo que no se puede adivinar (partidas, mods, capturas, arte)
  opiniones.json         opinión y estrellas por id de juego ({texto, estrellas, fecha}). NO es caché: no borrar
  ajustes.json           números que el usuario cambia a mano (opinionCorta, estrellas, capturasVistaPrevia), con "_ayuda"
  instalar-accesos.ps1   crea "Administrador de juegos.lnk" en el escritorio y en MaguFiles\Juegos (ícono administrador-juegos.ico)
  README.md / ESTADO.md / PENDIENTES.md / DESARROLLO.md
  Informes\              informe del 2026-12-08 (falta el PDF)
  datos\                 caché: se puede borrar
    cache-tamanos.json   tamaños medidos de carpetas
    supercarpeta.json    huella del estado de MaguFiles\Juegos
    arte\<id>\           portadas bajadas una vez (library_600x900.jpg, library_hero.jpg, logo.png); _web\ = logos de Wikipedia
    servidor.log         errores
  app\
    servidor.py  detector.py  steam.py  arte.py  mods.py  minecraft.py  respaldos.py  personal.py  armar_portadas.py
    web\index.html  web\estilo.css  web\*.js (11 scripts, en este orden: base.js, juegos.js, ficha.js, acciones.js, musica.js, reproductor.js, youtube.js, spotify.js, fondos.js, encabezado.js, app.js)
```

Fuera del proyecto, lo que usa o arma:

- `MaguFiles\Juegos\`: la supercarpeta. Tiene una carpeta de accesos `.lnk` por juego y `LEEME.txt`.
- `MaguFiles\Juegos\Respaldos\`: zips de partidas y mods, más `Registro de cambios.csv`.
- `Pictures\Capturas de juegos\`: accesos a las capturas de cada juego.

## Cómo funciona cada parte

### servidor.py

- `ThreadingHTTPServer` en `127.0.0.1:47820`.
- **Seguridad:**
  - token por sesión, que se inyecta en el HTML (`__TOKEN__`) y se exige en el encabezado `X-Token`;
  - chequeo del encabezado Host.
- **Ciclo de vida:**
  - la página manda un latido cada 20 s y `sendBeacon('/api/adios')` al cerrarse;
  - sin latido, el servidor se apaga solo.
- **Banderas:**
  - `--siempre`: no se apaga solo;
  - `--sin-ventana`: no abre Edge.
- **Rutas GET:** `/`, `/web/*`, `/arte/<jid>/<clase>`, `/mc-icono`, `/api/juegos[?refrescar=1]`, `/api/juego`, `/api/minecraft`, `/api/registro`.
- **Rutas POST:** `/api/adios`, `/api/latido`, `/api/cerrar`, `/api/subir`, `/api/abrir`, `/api/carpeta`, `/api/mod`, `/api/mod/crear-carpeta`, `/api/mod/respaldar-carpeta`, `/api/respaldar`, `/api/restaurar`, `/api/respaldo/papelera`, `/api/sugerencia`.
- `/api/carpeta` abre en el Explorador solo rutas que estén en una lista permitida: las del juego, las capturas y `CAPTURAS_JUEGOS`.
- **Supercarpeta automática** (`revisar_supercarpeta`, llamada al final de `juegos()`):
  1. calcula un SHA1 de `detector.datos_supercarpeta(lista)` y lo compara con `datos\supercarpeta.json`;
  2. si no hay archivo previo, solo guarda la huella;
  3. si cambió, corre `armar-juegos.ps1` en un hilo de fondo, guarda la huella nueva y anota "supercarpeta al día" en el registro;
  4. deja un aviso ("se sumó X; se quitó Y") que `/api/juegos` entrega **una sola vez** dentro de `supercarpeta: {trabajando, aviso}`.

### detector.py

- **Fuentes de juegos:**
  - **Steam:** vía `steam.py`.
  - **Xbox/Microsoft Store:** carpeta `C:\XboxGames`, con el AUMID de `Get-StartApps` para abrirlos.
  - **GOG:** registro de Windows.
  - **Epic:** manifests.
  - **`catalogo.json`:** el resto.
- **Tokens de ruta en el catálogo:**

  | Token | Ruta |
  |---|---|
  | `{U}` | perfil del usuario |
  | `{D}` | Documentos |
  | `{SG}` | Saved Games |
  | `{R}` | Roaming |
  | `{L}` | Local |
  | `{LL}` | LocalLow |
  | `{SC}` | `steamapps\common` |
  | `{OT}` | otros |
  | `{IMG}` | Imágenes |
  | `{CJ}` | Capturas de juegos |
  | `{VC}` | `Videos\Captures` |

  Ver `TOKENS` en el código.
- **Mods sugeridos por motor** (`mods_por_motor`):
  - Unreal → `<juego>\Content\Paks\~mods`;
  - Unity → `BepInEx\plugins`;
  - lo desactivado va a `_mods_desactivados`.
- **Restos:** un juego de Steam que Steam ya no tiene instalado, pero cuya carpeta sigue en `common`. La interfaz solo lo muestra si pesa más de 10 MB.
- **Sugerencias de partidas:** carpetas con nombre de juego (solo por nombres de exe) que no están en el catálogo. Lo descartado queda en `sugerenciasDescartadas`.
- **Arte** (`rutas_arte`), en orden de búsqueda:
  1. caché de Steam;
  2. `datos\arte\<arte|appid|jid>`;
  3. la última captura como fondo;
  4. si no hay nada, la tapa de color con la inicial (`imagenTapa` en `app.js`).
- **Tamaños:** se cachean en `cache-tamanos.json` y se miden en segundo plano. Mientras miden, la página reintenta cada 3,5 s.
- **Línea de comandos:** `python detector.py --json` imprime `datos_supercarpeta()`. Es lo que lee `armar-juegos.ps1`.

### arte.py

Baja de Steam las portadas, fondos y logos que faltan, una sola vez por juego.
- Corre en segundo plano, una vez por arranque del servidor (`servidor._bajar_arte`). Cuando termina, la lista se vuelve a armar en el próximo pedido.
- **Qué juegos:** los que no tienen portada o fondo. Usa el número de Steam del juego, y si no tiene, lo busca por nombre en `appinfo.vdf`, solo entre los de tipo `game`.
- **De dónde:** el arte nuevo tiene un código (`library_assets_full` en `appinfo.vdf`) y está en `shared.steamstatic.com/store_item_assets`. El viejo tiene nombre fijo y está en `cdn.cloudflare.steamstatic.com`. Si el juego tiene `parent`, prueba también con el arte del juego padre.
- **Dónde lo guarda:** `datos\arte\<id del juego>\`, con los nombres que espera `steam.portadas()`.
- `datos\arte\_intentados.json` anota cada intento: no se vuelve a probar el mismo juego hasta dentro de 30 días.

### steam.py

Solo lee archivos de Steam, nunca escribe.

- **`appmanifest_*.acf`:** `SizeOnDisk` y `LastPlayed`.
- **`localconfig.vdf`** de las 2 cuentas: `LastPlayed` y `Playtime`.
- **`appinfo.vdf` binario v29** (magic `0x07564429`), con tabla de strings: nombres de juegos.
- **Portadas:** `appcache\librarycache\<appid>\` (`library_600x900.jpg`, `library_hero.jpg`, `logo.png`). A veces están en subcarpetas con hash.

### mods.py

- **Activar o desactivar:** mueve el archivo entre la carpeta de mods y la de desactivados *del mismo juego*. Antes hace un zip en `Respaldos`.
- **Origen:** queda anotado en `.origen-mods.json`, un archivo oculto.
- **Lo desactivado a mano sin origen:** se asigna solo si una única ubicación con filtro lo acepta. Si no, va a "Guardados a mano", que es solo para ver.
- **Protegidos:** `modloader.asi`, `CLEO.asi`, `cleo_redux.asi`. Las ubicaciones `soloVer` tampoco se tocan.
- **Minecraft:** lee `fabric.mod.json`, `quilt.mod.json` y `mods.toml` dentro del `.jar`, junto con su ícono.

### minecraft.py

- Lee versiones y perfiles del launcher, y la versión actual.
- `compatible(spec, version)` compara rangos semver.
- `evaluar()` devuelve `si`, `no`, `dudoso` o `None`. Es "dudoso" cuando el nombre del archivo indica otra versión *mayor* (por ejemplo, un mod de 1.x en 26.x).
- Avisa de mods repetidos por id.

### personal.py

- **Ajustes:** `ajustes()` lee `ajustes.json` (y lo crea con `AJUSTES_BASE` si falta), ignorando valores que no sean enteros positivos.
- **Opiniones:** `guardar_opinion(id, texto, estrellas)` valida (máx. 5000 caracteres, estrellas de 0 al máximo) y escribe de forma atómica (`.tmp` + `os.replace`). Texto vacío y 0 estrellas borra la entrada.
- **Capturas:** `capturas(j)` recorre las carpetas `j['capturas']` sin entrar en `thumbnails`, junta imágenes (sin repetir), cuenta videos y ordena por fecha. Se cachea 60 s por juego. La carpeta del botón "Ver todas" es `Imágenes\Capturas de juegos\<juego>` si existe.
- **Rutas del servidor:**
  - `GET /captura?id=&n=&t=<token>`: el token va en la dirección porque `<img>` no manda encabezados. Solo sirve las imágenes de esa lista, por número, nunca una ruta libre.
  - `POST /api/opinion {id, texto, estrellas}`.
  - `/api/juegos` devuelve también `opiniones` y `ajustes`; `/api/juego` devuelve `capturas` (resumen) y `opinion`.

### respaldos.py

- **Raíz:** `MaguFiles\Juegos\Respaldos`. Las carpetas nuevas se iconizan con `poner-icono.ps1`.
- **Formato:** un zip con un `respaldo.json` de índice adentro.
- **Restaurar:** primero guarda un respaldo "antes de restaurar" y nunca borra archivos extra.
- **Papelera:** `SHFileOperationW` con `FOF_ALLOWUNDO`.
- **Registro:** `Registro de cambios.csv`, separado por `;`.
- **Google Drive (22/12):** `drive_unidad()` busca la unidad con etiqueta "Google Drive" (`GetVolumeInformationW`) y su `Mi unidad`/`My Drive` (o la carpeta vieja de Copia de seguridad y sincronización). Con el ajuste `copiaDrive = 1`, `respaldar_partidas` llama a `copiar_a_drive` (en un hilo, vía `.parcial` + `os.replace`) y `limpiar_automaticos` borra también la copia en Drive de los que manda a la Papelera (quedan 30 días en la papelera de Drive). `POST /api/drive {activar}` guarda el ajuste y, al prender, `sincronizar_drive()` copia los que faltan. `/api/bienvenida` devuelve `drive {carpeta, activo}`.

### Página (app\web)

- **Letras:** Bahnschrift condensada para títulos, Segoe UI para texto.
- **Tema oscuro:** `--noche #0d1630`, `--acento #3ee6a8` (verde), `--violeta #a78bfa`, `--azul #5aa9ff`.
- **Modo claro (22/12):** `--acento #cc3340`, `--violeta #c42b69`, `--azul #c4461a`, `--menta #a85a10`, `--ambar #9a6206`, `--rojo #b8283e`: todos llegan a 4.5:1 sobre `#fff7f2`. En Fusión `--fc #9a6a00` con texto blanco en el sello y el rayo; en NetGaming `--fc #1a73b8`.
- **Entrada de Fusión y NetGaming (22/12):** `entradaPanel(c)` (en `fusiones.js`, la usa también `nube.js`) pone `--i` a cada tarjeta y la clase `panel-entra` por 2,2 s, solo en la primera pintada de cada apertura (`fus.entra`, `nube.entra`); repintar una tarjeta no la vuelve a animar. Con menos movimiento no hace nada.
- **Animaciones:**
  - una sola al cargar, que "reparte" las tapas;
  - View Transitions para abrir la ficha;
  - se respeta `prefers-reduced-motion`.
- **Partes:** destacado (último jugado), barra del disco, sugerencias, estantes de instalados y desinstalados, ficha con pestañas (Carpetas, Partidas, Mods, Historial).
- **Enlace directo:** `#<id>/<pestaña>`.
- **Botones:** un solo botón, **Actualizar**, que llama a `/api/juegos?refrescar=1`.

### armar-juegos.ps1 (fuera del proyecto)

- Corre `python detector.py --json` y arma `MaguFiles\Juegos\<juego>\`, con accesos a:
  - Instalación;
  - Restos de instalación;
  - Partidas y configuración;
  - Mods;
  - Respaldo viejo;
  - Capturas.
- También arma `Pictures\Capturas de juegos` y los accesos generales de Steam y Xbox Game Bar.
- Quita carpetas que solo tengan `.lnk` o `desktop.ini`, salvo `Respaldos`.
- Escribe `LEEME.txt`.

## Cosas a tener en cuenta

- **Codificación:**
  - Los `.ps1` deben quedar en UTF-8 **con BOM**, porque PowerShell 5.1 rompe las tildes sin él.
  - Para correr el detector desde PowerShell hay que usar `[Console]::OutputEncoding=UTF8`.
- **Escritura de archivos:** los heredocs de bash colapsan las barras invertidas. Los archivos con rutas de Windows se escriben con Write o Edit.
- **Pruebas con comillas:** probar la API con scripts de Python, no con `curl` y comillas anidadas.
- **Partidas de Xbox/Microsoft Store:** están en `%LOCALAPPDATA%\Packages\<pkg>\SystemAppData\wgs`, en un contenedor con nombres raros. Se pueden respaldar tal cual, pero no se pueden copiar directo a Steam. Ver `PENDIENTES.md`.
- **Rendimiento (la PC calienta):**
  - Nada de animaciones en bucle ni `backdrop-filter` sobre zonas grandes: obligan a la placa de video a redibujar todo el tiempo, y se notaba hasta en el mouse dentro de otros programas.
  - Para redibujar, usar `poner(el, html)`, que solo toca el DOM si el HTML cambió. Mientras mide pesos, la página vuelve a pedir datos cada 3,5 s.
- **Portadas de Steam por internet:** `https://cdn.cloudflare.steamstatic.com/steam/apps/<id>/<archivo>`. Para verificar un id: `store.steampowered.com/api/appdetails?appids=<id>`.

## Cómo probar

```
cd "%USERPROFILE%\MaguFiles\Proyectos\Administrador de juegos\app"
python servidor.py --sin-ventana --siempre
```

1. Sacá el token del HTML de `http://127.0.0.1:47820/` (`<meta name="token" content="...">`).
2. Llamá a la API con el encabezado `X-Token`.
3. Para cerrar el servidor: POST `/api/cerrar`, con el token.

Para revisar la sintaxis sin abrir nada:

- Python: `python -m py_compile app\*.py`;
- JavaScript: `node --check` sobre cada `app\web\*.js`; la batería completa es `node pruebas/correr.mjs` (ver `pruebas/LEEME_PRUEBAS.md`);
- PowerShell: `[scriptblock]::Create((Get-Content -Raw -Encoding UTF8 archivo.ps1))`.

## Historial de cambios

### 08/12/2026

1. **Base:**
   - detección en Steam, Xbox, GOG y Epic, más el catálogo;
   - peso y última vez jugado;
   - abrir juegos;
   - respaldos (hacer, restaurar y mandar a la Papelera);
   - mods (activar y desactivar con zip, deshacer, arrastrar para instalar, protegidos);
   - Minecraft (compatibilidad por versión y mods repetidos).
2. **Se movió el proyecto:** pasó de `MaguFiles\Juegos\Administrador` a `MaguFiles\Proyectos\Administrador de juegos`.
3. **`armar-juegos.ps1`:** ahora usa el detector, y se recuperó la parte de Capturas de juegos (que había pisado otra sesión) pasándola a `catalogo.json`.
4. **Arreglos de detección:**
   - sugerencias falsas (`speech`, `modloader`);
   - restos de 365 B por culpa de `desktop.ini`;
   - Twilight Forest de 1.19.2 marcado como compatible, que llevó a la regla "dudoso";
   - items de GTA sin origen, que pasaron a solo lectura.
5. **Accesos, documentación e informe:** accesos directos, `LEEME.md`, el informe y su fila en el índice de Atención del dispositivo.
6. **Portadas para todos:**
   - campo `arte` en el catálogo, con descarga única a `datos\arte`;
   - Minecraft, Hytale y Fortnite armados con `armar_portadas.py`;
   - The Witcher 2 (20920) y Fallout 3 (22370) pasaron a Steam;
   - se sumó Jackbox Party Starter.
7. **Tema oscuro:** azul, violeta y verde, en lugar del violeta con naranja.
8. **Un solo botón "Actualizar":** la supercarpeta se rehace sola por huella. Probado: avisa una vez y anota en el registro.
9. **Ícono propio para el acceso directo:** `administrador-juegos.ico`, con el color "indigo" de `generar_iconos.py`, para distinguirlo de los otros íconos del escritorio.

### 09/12/2026

- Se escribió este documento.
- La ventana se abre con **Brave** (Edge queda de respaldo).
- Barra de título del color del fondo (`<meta name="theme-color" content="#0d1630">`).
- Ícono de la ventana: `web\icono-32.png` y `web\icono-256.png`, sacados del mismo dibujo que `administrador-juegos.ico`.
- Letras nuevas, guardadas en `app/web/fuentes/` (licencia OFL, sin internet): **Unbounded** para la marca y los títulos de sección (`--f-marca`) y **Fraunces** en cursiva para lo personal, como "Lo último que jugaste" y las futuras opiniones (`--f-voz`). El servidor manda los `.woff2` como `font/woff2`.
- Barra superior: buscador más corto (300 px) y Actualizar convertido en un botón redondo, solo con el ícono, pegado al buscador. Mientras trabaja, el ícono gira.
- **Pestaña Capturas:** las 5 más nuevas en una grilla (la primera grande) y un visor a pantalla completa con zoom (rueda, doble clic, teclas + y -), arrastre, flechas, y un botón para mostrar el archivo en su carpeta. Pesa poco: solo lista nombres y fechas, y carga 5 imágenes al abrir la pestaña.
- **Opinión y estrellas** (0 a 7), con la letra Fraunces cursiva en `--voz` (#e6e0ff), y las estrellas del mismo color:
  - en la portada de "Lo último que jugaste": cita abajo a la derecha, con un degradado oscuro solo detrás;
  - arriba en la ficha: estrellas, más la opinión si es corta (`ajustes.opinionCorta`). Se esconde con `.ficha.viendo-opinion`;
  - en las tapas: solo las estrellas llenas, en columna arriba a la derecha (`.tapa-estrellas`);
  - pestaña Opinión: lapicito abajo a la izquierda, editor con contador de caracteres que avisa si es corta o larga, Ctrl+Enter guarda y Esc cancela. Las estrellas aparecen de a una con una animación (`brillar`).
- **Arreglo:** en Windows, `SO_REUSEADDR` dejaba prender varios servidores en el mismo puerto (encontré 4 viejos andando). Ahora `Servidor` lo apaga: si el administrador ya está abierto, solo se muestra la ventana. Con `--sin-ventana` tampoco abre ventana en ese caso.
- **Más liviana (tarde del 09/12):**
  - La imagen grande de arriba ya no se mueve sin parar: hace un solo acercamiento al cargar (`asentar`).
  - Se sacaron todos los `backdrop-filter`: la barra de arriba, el fondo de la ficha, los sellos y las fechas de las capturas.
  - `pintar()` ya no rehace las tapas en cada consulta mientras mide pesos (antes se perdían clics). La portada grande solo actualiza sus números si el juego y la opinión no cambiaron.
- **Cabecera:**
  - El logo es el ícono del acceso directo (`icono-256.png`) más "Juegos" en Unbounded 600, en color liso, sin degradado.
  - El buscador mide 220px.
  - Se sacó el texto "Lo último que jugaste", que queda solo como `aria-label`.
- **Portada que rota (noche del 09/12):**
  - Rota entre lo último que jugaste y los 5 que más jugás, cada 9 s (`ROTAR_MS`).
  - El puntaje es `(minutos + 60) × 0,5^(días sin jugar / 30)`: las horas pierden la mitad del peso cada 30 días. Si el último jugado está entre los 5, son 5 en total; si no, son 6.
  - Encima del logo hay unos puntos que se pueden tocar y un texto con el motivo: "Lo último que jugaste", "Lo venís jugando seguido" (jugado en los últimos 14 días) o "De los que más jugaste".
  - La rotación se frena con el mouse encima, con el foco adentro, con la ficha abierta, con la ventana oculta o con la portada fuera de la pantalla (`IntersectionObserver`). Si Windows pide menos movimiento, no rota sola.
  - Antes de cambiar, carga la imagen siguiente (`img.decode()`), y el fondo nuevo entra fundiéndose sobre el anterior (`.fondo.entra`).
  - Lo demás entra con la clase `.entrando`, que se quita a los 1,4 s, para que la actualización de números no repita las animaciones.
- **Marca:** vuelve el degradado de antes, ahora repartido letra por letra (`armarMarca()` mide cada letra y ajusta `--x` y `--ancho`). Las letras entran con el mismo rebote de las estrellas, y al pasar el mouse hacen una ola.
- **Más animaciones de una sola vez**, todas con el rebote de `brillar`:
  - las tapas se reparten con un pequeño rebote;
  - las estrellas y el sello de Mods de cada tapa aparecen después de su tapa;
  - los avisos suben rebotando;
  - el ícono de "copiado" hace pop.
  - Ninguna queda en bucle.
- **Juegos que Steam recuerda (noche del 09/12):**
  - `detector.detectar()` tiene un paso 3: todo lo que figura con horas o con última vez en `localconfig.vdf` y no está ya detectado se suma con `solo_steam: True`.
  - Solo entra lo de tipo `game` en `appinfo.vdf`. Spacewar (480) se ignora con `NO_SON_JUEGOS`.
  - Fueron 227 juegos, como Borderlands 2, Metro 2033 y Dishonored. Casi todos tienen portada en `librarycache`.
  - `datos_supercarpeta()` los saltea, así que no llevan accesos directos.
  - En la página van en el estante "Jugaste antes", ordenados por horas: se ven 18, el botón muestra el resto y la búsqueda encuentra todos (`body.buscando`).
  - Detectar sigue tardando alrededor de 1 s: `appinfo.vdf` pesa 4 MB.
- **Instalados:** se saltean las apps de Steam de tipo `music`, `tool`, `dlc`, `video` y `config`. La banda sonora de Silksong aparecía como juego.
- **Nombres:** `steam._texto()` lee los nombres viejos en Windows-1252 si no son UTF-8. Por ejemplo, el ® de Far Cry® 3.
- **Modo histórico:**
  - Al tocar el título "Juegos" (`#btn-historico`), la portada rota entre los 10 con más horas (instalados o no) y los que tienen 5 estrellas o más (70% de `ajustes.estrellas`).
  - El orden se mezcla al azar cada vez que se activa y se respeta mientras el grupo no cambie.
  - Se guarda en `localStorage.modoHistorico`.
  - Debajo del título dice "Modo histórico", y el degradado corre sin parar por las letras (`fluir`). Es lo único en bucle de la página, y son 6 letras.
  - Cada letra es `.letra` (rebote y ola) con `.tinta` adentro (degradado): así las dos animaciones no se pisan.
  - En la portada, los juegos sin instalar muestran "Sin instalar" en vez del peso, y no tienen botón Jugar.
- **La opinión de la portada** lleva a la ficha, en la pestaña Opinión (`data-ficha-pestana`), sin estilo de botón.
- **Botón Jugar:** el triángulo trae aire propio a la izquierda dentro del ícono. Con `.boton.grande:has(> svg)` queda más angosto a la izquierda y con menos separación.
- **Para probar sin cortar la ventana abierta:** `servidor.PUERTO = 47821` antes de `servidor.main()`. Ojo: ese servidor también puede rehacer la supercarpeta.
- **Solo tu cuenta de Steam (familia de Steam):**
  - En `userdata` había otra cuenta de otra persona de la familia. `historial()` sumaba las dos.
  - Ahora `steam.historial(cuenta)` lee una sola: `ajustes.json` → `cuentaSteam`, fijada en tu número de cuenta. Con 0, usa la que tiene la sesión iniciada (`steam.cuentas()` lee `config/loginusers.vdf`).
  - Las capturas de Steam (`760\remote`) también salen solo de esa cuenta.
  - Con esto, "Jugaste antes" pasó de 227 a 102 juegos.
- **Ocultar juegos:**
  - Botón en la pestaña Historial. `POST /api/ocultar {id, ocultar}` guarda el id en `catalogo.json` → `ocultos`. El detector marca `oculto: true` y la página los separa en `estado.ocultos`.
  - Van al estante "Ocultos", al final, cerrado. Desde su ficha se vuelven a mostrar.
  - El aviso tiene "Deshacer".
- **Instalar:** los no instalados con número de Steam tienen un botón azul `.boton.azul` (`POST /api/instalar` → `steam://install/<appid>`), en la portada y en la ficha (`botonJugar(j)`).
- **Origen de los datos:** la ficha de los `solo_steam` aclara que las horas y la fecha salen del historial de Steam, con el nombre de la cuenta (`cuenta_steam` en `/api/juegos`).
- **Horas según las partidas:**
  - Si un juego no tiene horas de Steam, `detector.minutos_partidas()` las calcula con sus partidas: el tiempo de la partida más avanzada de cada personaje, sumados. Esto pasa con Skyrim de Microsoft Store, por ejemplo.
  - Lee el encabezado de los `.ess` y `.fos` de Skyrim (`TESV_SAVEGAME`) y Fallout 4 (`FO4_SAVEGAME`), donde el tiempo jugado está como `HHH.MM.SS` después del nombre, el nivel y el lugar. De Oblivion lo saca del nombre del archivo (`Playing Time 100.08.33`).
  - Guarda el resultado mientras la fecha de la carpeta no cambie.
  - Marca `origen_horas: 'partidas'`, y la página dice "según tus partidas".
  - Skyrim quedó en 97,8 h: Pichula, nivel 42.
- **Último ajuste del 09/12:**
  - **Título:** la "g" se cortaba porque `background-clip: text` solo pinta dentro de la caja de la letra. Se solucionó con padding y margen negativo en `.tinta`.
  - **Modo histórico:** colores tornasolados (celeste `#8fd8ff`, violeta oscuro `#6a35d8` y verde oscuro `#1f9f72`), un brillo que late (`latir`, con `filter: drop-shadow` en el botón) y letras que flotan (`flotar`).
  - **Buscador:** mide 150px y se estira a 260px mientras escribís. Ya no tiene la tecla `/` dibujada: el atajo sigue andando.
  - **Rotación:** tocar un puntito ya no la frena, porque el foco en `.punto` se ignora. El mouse solo la frena sobre la opinión o los botones.
  - **Modo histórico:** hasta 15 juegos (`HISTORICO_MAX`). Entran primero los bien valorados y se completa con los de más horas. Los que tienen opinión escrita se quedan 9 s; los demás, 5,5 s (`ROTAR_RAPIDO_MS`).
  - **Desinstalar:** botón rojo oscuro y chico en Historial, solo para los instalados.
    - `POST /api/desinstalar` primero copia los mods de adentro de la instalación (`mods_dentro()` + `copiar_mods()`) a `Respaldos\Mods\<juego>\Antes de desinstalar <fecha>\`, con las mismas subcarpetas. Es una copia: las originales no se tocan.
    - Después abre `steam://uninstall/<appid>`, que pregunta, o la lista de aplicaciones de Windows para los demás.
    - Las ubicaciones `soloVer` ("Archivos del juego") y las de afuera de la instalación (`.minecraft`) no se copian. Para GTA son 2,3 GB: modloader, cleo, los `.asi` y `_mods_desactivados`.

### 09/12/2026 (a la tarde)
- **Capturas al azar:** `personal.resumen_capturas` manda la lista de todas (ruta y fecha, hasta 3000) y la página elige `capturasVistaPrevia` al azar con `elegirCapturas()`, ordenadas por fecha y con la grande elegida también al azar. Cada vez que se abre la ficha salen otras; el botón "Mostrar otras" vuelve a mezclar.
- **Collage de capturas:** con 5, un mosaico en molinete (`grid-template-areas: "a b c" "a b d" "a e d"`). Al aparecer, cada foto se revela de arriba abajo con un flash (`revelar` y `flash`, una sola vez, 90 ms entre cada una). Al pasar el mouse, las demás se apagan. La fecha va sobre un degradado y en la grande queda siempre a la vista.
- **Visor:**
  - un toque sin arrastrar lo cierra, sobre la imagen o al costado; espera 230 ms por si es doble clic;
  - la rueda hace zoom proporcional al giro;
  - el pellizco del touchpad (`wheel` con `ctrlKey`) hace zoom suave y no agranda toda la página;
  - con zoom puesto, dos dedos en el touchpad mueven la imagen.
- **Portadas que faltaban:** nuevo `arte.py`. Ganaron arte 11 juegos (13 MB): AVICII Invector, Biped, GeoGuessr, How to Fish, MISERY, Party Club, Supermarket Together, Trombone Champ, Enter the Gungeon y los dos de Black Ops II. Siguen sin fondo Fortnite y Hytale, que no están en Steam: usan tus capturas. `steam.appinfo(completo=True)` devuelve también la sección `common`.
- **Skyrim, de Microsoft Store a Steam:** se copiaron las 8 partidas a `My Games\Skyrim Special Edition\Saves`, con respaldo previo y verificadas por MD5, y se sumó esa carpeta al catálogo. `detector.minutos_partidas` ahora junta los personajes de todas las carpetas y se queda con el máximo de cada uno: antes sumaba por carpeta y con la copia hubiera duplicado las horas.
- **Abrir sin Steam:** campo `abrirDirecto` en el catálogo (ruta al `.exe`, admite `{INST}`). El detector lo resuelve en `abrir_directo`, y `servidor.abrir_juego` lo abre con `Popen` desde su carpeta, antes de probar `steam://rungameid`. GTA SA usa `{INST}/gta-sa.exe`, que es el 1.0 que necesitan los mods: una actualización de Steam lo reemplazaría. El botón Jugar lo explica al pasar el mouse.
- **Horas de GTA SA según sus partidas:** `_leer_partida` reconoce `GTASAsf*.b` (empiezan con `BLOCK`) y lee el uint32 en `5 + 0x80`, el reloj del juego en ms (`CTimer::m_snTimeInMilliseconds`, sin pausas). Ahora `_armar` usa las horas de las partidas siempre que sean más que las de Steam, no solo cuando Steam tiene 0: GTA SA pasó de 7 min a 19,3 h.
- **Pestaña Configuración** (`panelConfig`) y **Historial pasa a llamarse Logs** (la clave interna sigue siendo `historial`). Ocultar y Desinstalar se mudaron de Logs a Configuración.
  - `POST /api/configurar {id, campo, valor}` → `detector.configurar()`. Escribe solo en el catálogo, con `entrada_de()`, que crea la entrada si no existe, y con `abreviar()`, que pone `{D}`, `{INST}` y el resto. Cada cambio queda en el registro como "configuración".
  - Campos:
    - `tienda`, solo para juegos no instalados;
    - `abrirDirecto`, un `.exe`, `.bat` o `.lnk` que tiene que existir;
    - `fondo` y `portada`, una imagen que pisa el arte de Steam en `_armar`;
    - `partidaAgregar` y `partidaQuitar`, este último solo para carpetas anotadas en el catálogo (`partidas_catalogo`).
  - Los juegos de "Jugaste antes" ahora usan su entrada del catálogo si la tienen (`por_steam`), así un fondo elegido no se pierde.
- **Arte con firma:** `j.arte[parte]` es un CRC del archivo y su fecha (`_firma`), y la página pide `/arte/<id>/<parte>?v=<firma>` (`urlArte`). Si cambia la imagen, el navegador no muestra la vieja guardada.
- **Instalar desde cualquier tienda:** `servidor.instalar(j, donde, recordar)`.
  - Steam: `steam://install` si está en tu historial de Steam, y si no, `steam://store`. Sin número de Steam, la búsqueda de la tienda.
  - Microsoft Store: `ms-windows-store://pdp/?PFN=` cuando el `pfn` sale de la ruta `Packages\<PFN>` de sus partidas, y si no, la búsqueda de la Store.
  - Epic y GOG: la búsqueda de su tienda en el navegador.
  - Si no se sabe la tienda, la página pregunta con el diálogo `#tiendas`. Con "Recordar", la guarda en el catálogo.
- **Videos en Capturas:**
  - `personal.capturas` junta `lista_videos`, y ahora también acepta archivos sueltos además de carpetas. Antes, los `.mp4` anotados y los de `{VC}/Juego*` se perdían.
  - `/captura?video=1` responde por pedazos (`_enviar_video`, con `Range`, de a 4 MB como mucho).
  - El visor muestra un `<video>`: sin zoom, y el toque sobre el video no lo cierra.
  - Se corrigió la ruta del video de GTA en el catálogo: `{U}/Videos/deVideo`, no `{VC}`.
- **Minecraft:**
  - `minecraft.para_jugar()`: el selector "Revisar si sirven para" muestra solo las versiones de tus perfiles del launcher (4) en vez de toda la carpeta `versions` (15). "Última versión" y "Última snapshot" se traducen a la más nueva bajada.
  - `mods.info_jar` guarda lo leído en `datos\cache_jars.json`, con clave ruta, fecha y tamaño. La pestaña pasó de 1,4 s a 0,2 s en un arranque nuevo.
- **Visor sin barra fija:** la imagen ocupa toda la pantalla. La barra flota encima con un degradado y, junto con las flechas, se esconde a los 2,2 s sin mover el mouse (clase `quieto` y `despertarVisor()`); al moverlo vuelve. La fecha va en Fraunces derecha, con el "2 de 5" aparte y más chico. Se sumó `fuentes/fraunces.woff2`, la versión derecha, de 66 KB, bajada de Google Fonts: antes solo estaba la cursiva.
- **Minecraft, los que no sirven se esconden:** con una versión elegida en "Revisar si sirven para", la lista y los números de los filtros dejan afuera los mods con estado `no`. El botón `chip-ver` ("Mostrar los N que no sirven en X") los vuelve a mostrar (`estado.mcVerNoSirven`). Los números grandes de arriba siguen contando todos.
- **Música de juegos:** nuevo `app/musica.py`.
  - Busca las apps instaladas de tipo `music` en `appinfo.vdf` y las encuentra en `steamapps/music/<installdir>`. Junta los temas por formato (MP3, FLAC…) recorriendo las subcarpetas. La tapa es `cover.jpg` o, si no hay, el arte de Steam. El juego sale del `parent`.
  - La lista se rehace como mucho cada 60 s.
  - Rutas del servidor: `GET /api/musica`, más `/musica/tapa` y `/musica/tema`, que llevan el token en la dirección. `/musica/tema` responde por pedazos, con `_enviar_video(p, tipo)` y `AUDIO_TIPOS`.
  - Las carpetas de música entran en `rutas_permitidas`.
  - En la página: el estante `#estante-musica` (tapa y vinilo que asoma con el mouse), el diálogo `#disco-ficha` (`pintarDiscoMusica`; el formato elegido queda en `localStorage.formatoMusica`) y `#reproductor`, fijo abajo, con `<audio>`. Pasa solo al tema siguiente y se para al final del disco. Usa Media Session para los controles de Windows. Cuando suena, `body.con-musica` sube los avisos.
- **Música, disquito y volumen:**
  - `#btn-disquito` en la barra de arriba aparece cuando suena algo. Gira mientras suena y se frena en pausa (`animation-play-state`).
  - Al tocarlo, `irAMusica()` cierra la ficha, baja hasta el estante de música y hace saludar una vez al vinilo del disco que suena.
  - Volumen con `#rep-volumen` y un botón de silenciar (`ponerVolumen`), guardado en `localStorage.volumenMusica`.
- **La música pasa al disquito y a una ficha propia:** se sacaron el estante `#estante-musica` y el diálogo `#disco-ficha`.
  - `#btn-disquito` está siempre que haya música instalada. Apagado (gris y quieto) si no suena; girando, con la tapa en `.disquito-tapa`, si suena.
  - Al tocarlo se abre `#musica`, una `.ficha` con `#musica-fondo`. La cabecera tiene la tapa grande y el vinilo, que asoma más mientras suena, y abajo van los temas. Si hay más de un disco, se cambia con las miniaturas de `.otros-discos`.
  - `marcarSonando()` marca el tema sin redibujar la lista. Se cierra con Esc, la cruz o tocando afuera.
- **Reproductor con tres vistas, azar y más animaciones:**
  - `ponerVista(v)` maneja `rep.vista` (`barra`, `mini` u `oculto`, guardada en `localStorage.vistaMusica`). Con la barra o el disco minimizado, el disquito de arriba no se muestra; aparece solo con el reproductor oculto o sin nada sonando. Pasó de 36 a 44 px.
  - `#rep-mini`: un disco de 92 px abajo a la izquierda, con la tapa en el centro y un anillo SVG que marca el avance (`.avance-anillo`, `stroke-dashoffset`). Al tocarlo vuelve la barra.
  - Tocar la tapa o el nombre en la barra (`data-rep="abrir"`) abre la ficha de música en el formato que suena. Con el reproductor oculto, la ficha muestra el botón "Mostrar el reproductor".
  - Azar (`data-rep="azar"`, `localStorage.azarMusica`): `proximo()` elige entre los temas que todavía no sonaron (`rep.sonados`). "Anterior" vuelve por `rep.historial`, y al terminar todos se para.
  - `body.musica-sonando` prende y frena todas las animaciones de música: ecualizador en lugar del número del tema, el vinilo de la ficha que gira, la tapa de la barra que late, la línea de avance que brilla y el nombre que entra deslizando al cambiar de tema. Con "reducir movimiento" no se mueve nada.
- **Gestos del reproductor, lista del disco y duraciones:**
  - Con la barra abierta, tocar en cualquier otro lado (un `pointerdown` en captura) o desplazarse (un `scroll` en captura) la minimiza. No cuentan la barra, los diálogos ni los temas de la ficha, y se ignora lo que pase justo después de abrirla.
  - `viajar(hacia)`: la barra se encoge hasta el disco con Web Animations, al revés para volver, mientras un clon de la tapa (`.tapa-volando`) vuela girando. Con "reducir movimiento" no hay viaje.
  - El disco minimizado se arrastra manteniéndolo apretado (380 ms). El lugar queda en `localStorage.lugarMini`; si se suelta cerca de la esquina, vuelve a la de siempre.
  - Se sacó la cruz de la barra: parar está en la ficha, en rojo oscuro ("Parar la música", `.parar-musica`). La barra muestra solo el tema y el disco. Se redibujó `i-mezclar`, que se veía roto.
  - Ficha: botón "Al azar" (el mismo `data-rep="azar"` de la barra, sincronizado), y "Escuchar todo" con el azar prendido arranca por un tema cualquiera. La lista tiene cabecera (#, Tema, Duración, Peso) y el total del disco ("1 h 57 min").
  - `musica.duracion(ruta)`: FLAC por STREAMINFO; MP3 por la cabecera Xing, Info o VBRI, o por bitrate si no tiene ninguna. Lee solo la cabecera y lo guarda en `datos/cache_duraciones.json`. Los 106 temas de Silksong tardan 0,13 s la primera vez.
- **La ficha de música con fuentes:**
  - `pintarMusica(vista, id)` arma `inicio`, `local`, `spotify`, `youtube` o `disco`. Cada una tiene arriba `barraMusica()`, con el botón para volver (`data-musica-ir`) y la cruz. `abrirMusica()` sin disco va al inicio; con disco, al disco.
  - En el inicio, `.sonando-ahora` (tapa con vinilo, que gira mientras suena) y las tarjetas `.fuente`. `FUENTES` tiene el nombre y el color de cada fuente, para cuando el reproductor sepa de cuál viene lo que suena.
  - `marcarSonando()` arma de nuevo el inicio cuando la música empieza o para. Si ya estaba sonando, solo cambia el texto.
  - `musica._de_la_compu()` lee la carpeta Música de Windows (`musica.MUSICA`, del registro), hasta 3 niveles y 3000 archivos. Cada subcarpeta es un álbum (`origen: 'carpeta'`) y los sueltos van juntos (`origen: 'sueltos'`), todo bajo el formato `Audios`. La carpeta está en `rutas_permitidas`.
  - El juego de cada disco ahora se calcula en `para_pagina` (por `padre`) y no en el cache. Antes se perdía si la lista de discos se armaba antes que la de juegos.
  - `/api/buscar-musica {donde, q}` → `buscar_musica()`: `spotify:search:` si `spotify_instalado()` (la clave `HKCR\spotify`); si no, open.spotify.com. YouTube abre su búsqueda en el navegador. `/api/musica` también manda `carpeta` y `spotify_app`.
  - `musicaDelJuego(j)`: la fila *Música* de la ficha del juego.
  - `#mini-menu`: sale con el mouse encima 650 ms, o manteniendo el disco apretado sin moverlo (`arrastre.armado`). Se ubica del lado donde haya lugar, con la flecha a la altura del disco (`--flecha`). `menuMiniTimer` es `var`, porque `ponerVista` lo usa antes de que se lea esa línea.
- **Toques, descartar, anuncio y etiquetas:**
  - `viajar()` mide la barra, el disco y las dos tapas antes de animar. Antes medía después de empezar y la tapa volaba a un lugar ya encogido. Esto arreglaba "el movimiento del disco está medio roto".
  - Toques en `#rep-mini` (`toqueMini`, ventana de 330 ms): 1 abre la barra, 2 pausa o sigue, 3 hace "anterior" y 4 hace "siguiente". `gestoMini(icono)` muestra lo que hizo. Volver atrás va con menos toques porque se repiten mucho los temas.
  - `[data-descartar]`: la crucecita roja dentro de `.disquito` y de `#rep-mini`, más "Descartar" en el menú. El clic la detecta antes que al botón que la contiene. Solo se ve si hay música cargada (`body.hay-musica`).
  - El menú del disco sale a los 975 ms con el mouse encima (antes, 650).
  - `#anuncio-tema` al lado del disquito: "Reproduciendo *tema* de *artista*", con la letra de las opiniones y las palabras entrando de a una. Se va a los 6,5 s. Las clases son `pal-tema` y `pal-quien`, porque `.tema` ya es la fila de la lista.
  - `musica.info_tema(ruta)` lee duración, artista y título: ID3v2 (2.2, 2.3 y 2.4; TPE1, TIT2 y TPE2) y FLAC (VORBIS_COMMENT, saltando las imágenes). El cache guarda un diccionario por tema; las entradas viejas, que eran solo números, se leen de nuevo.
  - Teclas de música: Media Session con `play`, `pause`, `previoustrack`, `nexttrack` y `stop`.
  - Spotify y YouTube con íconos redibujados.
- **Esferas, arranque y el disco junto a las fichas:**
  - `#esferas` reemplaza al menú con texto. `mostrarEsferas('mini' | 'arriba')` pone botones redondos de solo íconos (`ESFERAS`, con `aria-label`) en arco alrededor del disco. Las del disco de la esquina se abren hacia el centro de la ventana; las del de arriba, en abanico hacia abajo. Cada una sale desde el disco (`--dx`, `--dy`), una después de otra. Mientras están abiertas, la crucecita roja se esconde.
  - `acomodarMini()`, con un `MutationObserver` sobre el `hidden` de `#ficha` y `#musica`: si la ficha deja lugar a la izquierda, el disco se corre ahí (`.apartado`) y vuelve a su lugar al cerrarla. Si no hay lugar, se esconde (`.tapado`).
  - `arrancarMusica()`: una vez por ventana (`sessionStorage`) toca al azar los temas de `ARRANQUE`, dentro de `rep.lista`. `proximo()` y `ended` siguen dentro de esa lista; elegir un tema a mano la saca. Si el navegador bloquea el sonido sin un gesto (`NotAllowedError`), `esperarGesto()` arranca con el primer toque o tecla. Brave se abre con `--autoplay-policy=no-user-gesture-required`, que solo cuenta si Brave no estaba ya abierto.
- **Bandas sonoras para bajar y barra de tareas:**
  - `steam.apps_con_licencia()` lee `appcache/packageinfo.vdf`, los paquetes de la cuenta: KeyValues binario sin tabla de textos (versión 0x06565528, con token). Se lee de nuevo solo si el archivo cambia.
  - `musica.para_bajar()` toma las apps de tipo music que están en `librarycache` y entre tus licencias, y saca las que ya están bajadas. La tapa es la imagen cuadrada de `librarycache` (`_tapa_cuadrada`, que lee el tamaño del JPG por sus marcadores).
  - `/api/musica` también manda `para_bajar`, y `/api/bajar-musica {id}` abre `steam://install/<id>`. En Música local van en "Tuyas en Steam, para bajar". Al tocar Actualizar se vuelve a pedir la música.
  - Al 09/12 eran 11: Death's Door, Dorfromantik, Firewatch, Gang Beasts, Hollow Knight (dos), Poly Bridge, Psychonauts, Stardew Valley, This War of Mine y UNDERTALE.
  - Barra de tareas: la ventana es de Brave, con el AppUserModelID `Brave.127.0.0.1_/`. Los accesos lanzan `pythonw` y no tenían ID, así que Windows mostraba la ventana como un botón aparte con el ícono de la página. `instalar-accesos.ps1` ahora le pone ese ID a los accesos del escritorio, de MaguFiles\Juegos y al fijado en la barra. Si cambia la dirección o el puerto de la página, cambia el ID.
- **Temas marcados para el arranque:**
  - El amanecer de cada fila (`[data-arranque]`, un span dentro del botón del tema) y `[data-arranque-todo]` guardan en `localStorage.arranqueMusica` un `{idDisco: [títulos]}`. Van por título, para que no dependan del formato. `ARRANQUE_INICIAL` son los 7 de Silksong.
  - `arrancarMusica()` corre una vez por carga de la página (abrir o F5): `rep.lista` es `[{id, f: 'MP3', i}]`, puede abarcar varios discos, y se recorre al azar sin repetir (`siguienteLista`, `anteriorLista` y `rep.listaHist`). Tocar un tema a mano la apaga (`tocar(..., deLista)`).
  - `para_pagina` ordena los formatos con MP3 primero (`ORDEN_FORMATOS`), porque antes el selector cambiaba de orden entre discos.
  - El anillo del disco elegido en `.otros-discos` ahora es un `outline`, porque arriba se cortaba.
- **Medición del 09/12 (temperatura y disco):**
  - HWiNFO, sensor 2 del SSD: 52 °C al medir (mínimo 49, máximo 64, promedio 54), con la app abierta y música sonando. Escrituras totales: 15.475 GB (el 08/12 eran 15.392).
  - El administrador quieto no usa el disco. Con música lee unos 0,3 MB/s, y unos MB de golpe al empezar cada tema (el navegador carga de a 4 MB).
  - Al arrancar lee unos 18 MB. Revisar los 163 juegos tarda 1,2 s, con los tamaños guardados por 24 h; recorrer las carpetas enteras pasa como mucho una vez por día.
  - Lo que más usaba el disco en ese momento era VS Code.


### 15/12/2026 (última tanda)

- **Barra de la ventana (app instalada):** `app/web/app.webmanifest` con `"id": "/"` y `display_override: ["window-controls-overlay"]`; `index.html` lo enlaza. El servidor lo sirve como `application/manifest+json`.
  - `beforeinstallprompt` se atrapa y se ofrece con un aviso propio (`instalarApp`, hasta 3 veces: `localStorage.ofertaApp`).
  - `servidor.app_instalada()` busca `Juegos.lnk` en *Brave Apps* o *Aplicaciones de Brave* del menú Inicio, lee su destino y sus argumentos con PowerShell (`--profile-directory`, `--app-id`) y los guarda en `datos/ventana.json` (se relee si cambia la fecha del acceso). `abrir_ventana` la abre así; si no está instalada, sigue con `--app`. La primera vez corre `instalar-accesos.ps1`, que copia el AppUserModelID del acceso de Brave (`[Acceso]::LeerId`) para que la ventana se agrupe con el acceso fijado.
  - El id de app de Brave no se puede calcular (probado con el de YouTube): por eso se lee del acceso.
  - CSS `@media (display-mode: window-controls-overlay)`: `.barra` con `app-region: drag`, los botones con `no-drag`, y a la derecha el lugar de los botones de Windows con `env(titlebar-area-x/width)`. `theme-color` cambia con el modo claro.
- **YouTube:**
  - **Bug del video flotando:** `$('#musica-fondo').addEventListener('click', cerrarMusica)` guardaba la función de antes del envoltorio que llama a `ubicarYT`. Ahora es una flecha, y un `MutationObserver` sobre el `hidden` de `#musica` vuelve a ubicar el video.
  - `youtube.capitulos(vid)`: lee la página del video; primero los `chapterRenderer` de `ytInitialData` y, si no hay, las marcas de `shortDescription` (tienen que arrancar en 0:00). Se guardan en el tema (`t.caps`, en `localStorage.ytDiscos`).
  - `ytTocar` envuelto: pide las secciones. `ytSeccion()` corre en cada `timeupdate`: cambia `#yt-cap-actual`, la lista `#yt-caps`, `#rep-tema` y `#rep-disco`, la `mediaSession` y el anuncio. `controlReproductor` envuelto: con secciones, `sig`/`ant` saltan de sección.
  - La tarjeta `.sonando-ahora.con-video` ya no lleva la onda ni el volumen parado: el volumen va acostado en `.ahora-vol-h` (mismo `#ahora-volumen`), y la barra va dentro de `.pista` con `.caps-marcas`. `marcarSonando` rearma el inicio si cambia de video a disco (o al revés).
  - `fuenteQueSuena()` decide qué tarjeta de fuente dice "Sonando".
- **Spotify:**
  - `spotify.lista` pagina hasta 500 temas; nuevos `album(id)`, `buscar(q)` (temas, álbumes y listas, 10 de cada uno); `datos()` suma `albumes` (guardados) y ordena listas y álbumes por `reciente` (su lugar en los contextos de `recently-played`).
  - Rutas `/api/spotify/album`, `/api/spotify/buscar`, `/api/youtube/capitulos`, `/api/ventana`.
  - `buscarMusica('spotify')` busca adentro si la cuenta está conectada (`buscarSpotify`, resultados en `#spo-resultados`). `spAbrir('playlist/ID' | 'album/ID')` arma un disco `sp:ID` con `spTipo` y lo abre; `pintarDiscoMusica` deriva a `pintarDiscoSp`. Sin permiso de reproducir, se usa el reproductor incrustado (`spEmbed`).
  - `spoBiblioteca()` (5 últimas, **Ver todo**, filtro en `localStorage.spoFiltro`) y `spoRecientes()` (5 y **Ver más**).
  - `playDisco` ignora el modo amanecer en discos de Spotify y YouTube.

### 15/12/2026 (segunda tanda)

- **Instalar:** en una ventana `--app` Chromium no dispara `beforeinstallprompt` (probado: en una pestaña común de Brave sí, y la página no tiene errores de instalabilidad). El aviso sale si `/api/ventana` dice que no está instalada; `instalarApp` usa la oferta si existe y, si no, `POST /api/ventana/instalar` abre `brave --new-window /?instalar=1`. Esa pestaña no arranca música y ofrece Instalar con un aviso largo.
- **`seguirHueco(ms)`:** al abrir o repintar la música, `ubicarYT` corre en cada cuadro durante 900 ms con `.sin-viaje` (solo fundido), porque el panel entra deslizando y el hueco se mueve.
- **Animaciones:** `ytSeccion` envuelta (marquita `.brilla`, `--cp` en la sección que suena); `.spo-lista` con `--mx/--my`; `irConVuelo` usa View Transitions (`spo-tapa`) desde la tarjeta al `.disco-grande img`.
- **Amanecer online:** `discosAlba` (localStorage) guarda los discos `sp:`/`yt:` con marcas; `discoPorId` cae ahí si el disco ya no está entre los 6 últimos; `listaArranque` saca los online sin conexión. `albaAhora()` pone el amanecer en la tarjeta de lo que suena; `pintarDiscoSp` envuelta suma la columna.
- **Encabezado:** `#btn-claro` al lado de `#btn-actualizar` (`.boton-barra`); el ícono de fondos es un SVG propio (`.f-sol`, `.f-lejos`, `.f-cerca`).

### 15/12/2026 (tercera tanda: Spotify)

- `spCola()` arma los índices que siguen (en orden, o mezclados con el azar, hasta 40) y `spTocar` los manda junto al tema en `uris`. En `spEstado`, si el tema actual de Spotify (`linked_from.uri` o `uri`) no es `sp.uri`, se busca en la cola y se llama a `tocar(..., k)` con `sp.interno = true`: `spTocar` entonces solo anota el tema, sin pedir nada a la API.
- `refrescarAhora()` (envuelve `marcarSonando`): tapa y fondo de la tarjeta, `.ahora-canal` (`subAhora`: artista · lista), clase `.de-spotify` y `body.suena-spotify`. El CSS redefine `--violeta` en verde dentro de la tarjeta, `#reproductor`, `#rep-mini` y `#btn-disquito`. La onda usa tonos verdes con `rep.sp`.

### 15/12/2026 (cuarta tanda)

- App instalada (`display-mode: window-controls-overlay`): `#btn-claro` y `#btn-actualizar` van `position: fixed` en la franja (`env(titlebar-area-*)`), a 82 y 42 px del final del área libre. Se sacó el `padding-right` grande de `.barra`.
- `refrescarAhora` (envuelto otra vez) pone `body.suena-youtube`, `suena-local` y `suena-video` (`rep.yt && ytConVideo()`). Con `suena-video`, `.disquito-vinilo` y `.mini-vinilo` son un cuadro con perforaciones (fondos con `background-position` animado, `--paso`), y `.disquito-tapa`/`.mini-tapa` un fotograma sin máscara. `ytCaja` suma dos `i.yt-perfo` arriba y abajo de `.yt-pantalla`.
- `ponerClaro` envuelto con `startViewTransition` y un `clip-path: circle()` sobre `::view-transition-new(root)` (clase `html.vt-tema` mientras dura).
- `marcarActualizado(n)`: `data-hecho` (✓ o +N) y clase `.hecho` en `#btn-actualizar`, mostrado con `::after`.
- `.repartir .disco-barra`: animación `barra-llena` con `clip-path: inset()`.
- `--anillo` por fuente en el `box-shadow` del disquito.

### 15/12/2026 (quinta tanda)

- Apertura: `#intro` es lo primero del `body`; el script del `head` le pone `html.sin-intro` si ya se vio en la sesión (`sessionStorage.introVista`) o si es la pestaña de instalar. Al final de `app.js` se trae el SVG como texto y se ajusta antes de insertarlo: tamaño de la ventana, centro corrido al medio, línea del encabezado a la altura real de `.barra`, y la pose final del logo (`translate(73px,34.9px) scale(0.205)`) recalculada con la caja de `.barra .marca`. Ojo: la regla general `svg { width: 18px }` obliga a darle `#intro > svg { width: 100% }`.
- Secciones con amanecer: disco `yt:caps:<video>` (mapa `ytSecciones`, guardado en `discosAlba` si tiene marcas) con un tema por sección (`desde`, `hasta`). `ytTocar` lo pide como tramo (`loadVideoById({videoId, startSeconds, endSeconds})`), y si la API todavía no cargó, `yp.cola` es ese objeto (`onYouTubeIframeAPIReady` envuelto). `ytCaps`, `ytCapsLista`, `ytCargarCaps`, `ytTapa`, `refrescarArranqueDisco`, `guardarDiscoAlba` y `discoPorId` están envueltos.
- `vistaFondo` agrupa por `fuenteDeDisco(id)` (`GRUPOS_FONDO`), manteniendo el índice `k` original en `data-tema-fondo`.
- Con WCO: `.ficha { top: env(titlebar-area-height) }`, la X de la ficha a la izquierda, y en `.musica-barra` los botones juntos a la izquierda.

### 15/12/2026 (sexta tanda)

- WCO: las regiones de arrastre las arma el navegador sin mirar qué está encima. `.ficha`, `dialog`, los fondos, `#yt-caja`, `#rep-mini`, `#reproductor`, `#intro` y `.avisos` llevan `app-region: no-drag`.
- `.yt-perfo` oculto. El arte de película es un SVG en data URI en `.yt-hueco::before`, que asoma alrededor del recuadro.
- Teclas multimedia: `silencio` (WAV de 10 s en silencio, generado en el momento) suena mientras suena YouTube o Spotify, para que la sesión multimedia activa sea la de la página. Hay además un `keydown` de respaldo para `MediaTrackNext`, `MediaTrackPrevious` y `MediaPlayPause`. El envoltorio de `controlReproductor` no salta por secciones si `ytActual().desde` está definido.

- Más tarde: en la ficha, el video va sin `.yt-m-titulo` y con menos sombra; `.yt-hueco` pasa a 16/9.25 con 26 px abajo. El arte quedó como dos cintas de 35 mm horizontales (perforaciones, fotogramas con escenas y numeración del borde), armadas como SVG en data URI.

### 15/12/2026 (séptima tanda)

- `anunciarTema` envuelto: descarta el mismo título y artista dentro de 5 s, y si hay un anuncio visible lo apaga (`.cambia`, 160 ms) antes del nuevo. `@keyframes palabra` redefinido sin `filter: blur`.
- `audio.play()` ignora `AbortError`.
- Spotify: `spTemaDisco(t)` crea `sp:tema:<id>` (un tema) y `albaTemaSp(t)` dibuja el amanecer en los resultados. `albaAhora` lo usa cuando suena `sp:buscar`. El click de `[data-spo-tema]` ignora los clicks sobre `[data-arranque]`.

### 15/12/2026 (octava tanda)

- Links `steam:` interceptados en captura y abiertos por un `iframe` oculto. La navegación a un protocolo externo dispara `beforeunload` y el SDK de Spotify desconecta su dispositivo.
- `spReconectar(t, pos)`: `disconnect` y `connect`, y en `ready` se pide `t` con `position_ms` (`sp.pedidoPos`). `spTocar` llama a esto si la API devuelve 404. `spPlay` y `spPausa` miran `getCurrentState()`: si es null, reconectan o pausan por la API web.
- `localStorage.ytVistos` (6 videos): se carga en el envoltorio de `ytTocar` y se dibuja en `#yt-vistos`. Al tocar uno se arma el disco `yt:vistos`.

### 16/12/2026

- Fondos: `fnd.origen` arranca en `'workshop'` y la pestaña va primera en `index.html`. `fnd.hay` sale de `/api/fondos`; sin Wallpaper Engine la pestaña queda `disabled`, se pasa a `propio` y `#btn-fondos` lleva `.sin-we`.
- La pestaña ya no llama a `/api/fondos/arrancar`. Un envoltorio de `pintarFondos` pone `panelEncender()` en la grilla cuando la pestaña es Wallpaper Engine y `!fnd.corriendo` (`#fondos.we-apagado` esconde las herramientas). `[data-we-encender]` llama a arrancar y consulta `/api/fondos` cada 0,5 s (hasta 20 s) hasta ver `corriendo`.
- `tituloMusica(texto)`: `h2.fuente-titulo[data-fuente=musica]` con `.ft-ico` (`<i>` funda, `<b>` vinilo). Lo agregan los envoltorios de `vistaInicio` (arriba de todo) y `vistaLocal` (reemplaza su `h2`). El vinilo gira con `body.musica-sonando`.
- Wallpaper Engine pausa fondos según su `config.json` (`playbackmaximized`, `playbackonbattery`); un fondo de audio no reacciona con la app maximizada.

### 16/12/2026 (segunda tanda)

- `sp.turno`: el envoltorio de `spTocar` sale si `!rep.sp` (pedido viejo del `ready`), y al volver del PUT, si lo soltaron (`!rep.sp` y otro turno), llama a `spCallar()`. `spSoltar` sube el turno, borra `sp.pedido` y llama a `spCallar()` (pausa por el SDK si hay estado; si no, `PUT /me/player/pause?device_id=`). `playback_error` se vuelve a enganchar en un envoltorio de `onSpotifyWebPlaybackSDKReady`, sin avisar "no list was loaded".
- Envoltorio de `tocar`: deja la tapa anterior en `.disquito-tapa`, `.mini-tapa` y `#rep-tapa` y pone la nueva después de `Image.decode()` (`window.turnoTapa` para no pisar con una vieja).
- `yp.arranco`: `suena-video` solo con el video en estado 1. `vigilarYT(t)`: a los 3,5 s `playVideo()`, y si sigue sin sonar, espera un `pointerdown` o `keydown`.
- `fondos._pid()`, `pausado()`, `pausar(si)` (`-control pause|play`, la pausa atada al pid), `mostrar()`. Rutas POST `/api/fondos/pausa` y `/api/fondos/mostrar`; `/api/fondos` devuelve `pausado`.

### 16/12/2026 (tercera tanda)

- `ytSoltar` borra `yp.cola` y el vigía. El envoltorio de `ytEstado` llama a `stopVideo()` si llega estado 1 o 3 con `!rep.yt`.
- `#marca-icono` (botón antes de `.marca-caja`, con `data-ficha`): `.mi-a` adelante, `.mi-b` y `.mi-c` atrás. Lo pinta `pintarIcono(j)` desde el envoltorio de `teñirMarca`, que también le copia `--m1`. Entra a los 2,3 s (0,25 s con `html.sin-intro`) y se esconde debajo de 700 px de ancho.
- La marca: `--grad-marca` con más luz arriba, y en `.lista:not(.historico) .tinta` una segunda capa de brillo (`marca-brillo`, 9 s, escalonada por `--k`).
- Intro nueva: `app\web\intro*.svg` son los diseños de la intro (los anteriores quedaron, sin versionar, en `Informes\diseños intro\`). Mide después de `document.fonts.ready`, con `W`/`H` de `caja.clientWidth`/`clientHeight` (sin la barra de desplazamiento); el centro del marco está a 49,7 unidades del ancla (antes 70,5). Las finales de `.k0`/`.k1`/`.k2` se reemplazan por el centro medido de `.mi-c`/`.mi-b`/`.mi-a`, con escala `offsetWidth / (153·k)`. Se agrega `jgsale` a `.w` (opacidad 1 → 0 entre 87 % y 100 %). Se saca en el `animationend` de `.bg`, o a los 3,3 s (250 ms con movimiento reducido). `#intro.con-svg` sin fondo, y sin entrada propia de `.marca-icono` cuando hay intro.
- `.barra-acciones { min-height: 44px }`: el disquito aparecía al cargar y la barra pasaba de 71 a 73 px.

### 18/12/2026

- **Conexión real:** `servidor.en_linea()` prueba abrir un socket a 1.1.1.1:443, 8.8.8.8:53 o www.youtube.com:443 (1,5 s cada uno) y lo recuerda 10 s; ruta GET `/api/conexion` (`?forzar=1` sin memoria). En `base.js`, `conexion`/`enLinea()`/`revisarConexion()` reemplazan a `navigator.onLine` (que en Windows dice "conectado" sin internet): pregunta al cargar, cada 60 s (15 s sin conexión), con `online`/`offline` y al volver a la ventana. Pone `body.sin-conexion` y dispara el evento `conexion` (`detail.en`, `detail.primera`) solo cuando cambia, o la primera vez si arranca sin internet.
- **`data-necesita-red`:** todo lo que lo lleva queda gris sin conexión y un clic (captura) solo muestra el aviso, con el texto del atributo si tiene. Lo llevan: Instalar, Jugar de los juegos solo en línea, `#modrinth`, el enlace de CurseForge y "Bajar con Steam" de la música.
- **Solo en línea:** `steam.appinfo` devuelve también `cat` (categorías de la tienda). `steam.solo_en_linea(cat)`: sin 2 (un jugador), 24/37/39 (pantalla compartida) ni 47/48 (LAN), y con alguna de 1/9/27/36/38/49. El catálogo manda con `soloEnLinea` (true o false). El juego lleva `solo_en_linea`; la tapa, `data-en-linea` y el sello `.sello-red` (visible solo sin conexión).
- **Modo sin conexión de las tiendas:** `ayudaSinConexion(j)` (acciones.js) suma al aviso de Jugar qué hace cada tienda sin internet (Steam: "Iniciar en modo sin conexión"; Epic: haberlo abierto antes; Microsoft Store: dispositivo sin conexión; GOG anda). Al volver la conexión: aviso, `cargar(false)`, `recargarFicha()` y, si el SDK de Spotify no llegó a cargar, se saca `#sp-sdk`, se borra `sp.falla` y se vuelve a pedir. Al cortarse, si suena YouTube o Spotify, se pausa.
- **`app/fusiones.json`:** borrador para el panel Fusiones (todavía no lo usa la página), con las filas de `mashup-cases.md` de universal-modder (MIT) que cruzan con la biblioteca.
- **Medir sin calentar:** `_medir_fondo` espera `ESPERA_MEDIR` (8 s) antes de arrancar, baja la prioridad del hilo con `plataforma.prioridad_baja()` (Windows: `THREAD_MODE_BACKGROUND_BEGIN`, que también baja la prioridad de disco; hacen falta `restype`/`argtypes` de 64 bits o no hace nada. Linux: nice 19 del hilo) y pone `detector.SUAVE.si`, que hace que `medir()` se quede quieto `PAUSA_SEG` (15 ms) cada `PAUSA_CADA` (400) archivos. Solo afecta la medición por detrás; `--json` y `medir_ahora` miden como siempre. En la carpeta del proyecto (2,2 GB): 0,5 s normal, 2,2 s suave.
- **Varios discos:** `plataforma.unidades_locales()` (discos fijos y USB; afuera red, CD y las unidades de la nube por su etiqueta: Google Drive, OneDrive, Dropbox, iCloud) y `unidad_de(ruta)`. Xbox: `detector.carpetas_xbox()` lee `X:\.GamingRoot` de cada disco ("RGBX", 4 bytes de versión, rutas UTF-16 relativas a la raíz) más `C:\XboxGames`. `/api/juegos` suma `discos` (`servidor.discos(lista)`: el del sistema y cada uno con un juego instalado); `pintarDisco` hace una barra por disco con `barraDisco`, y con uno solo queda igual que antes. `disco()` usa `/` en Linux (antes `C:\` fijo).
- **Instalador automático:** `.github/workflows/instalador.yml` corre con cada push a `main`. El trabajo `version` (Ubuntu) corre `.github/version.py`: lee los commits desde el último tag `v*` y busca líneas `nuevo:`, `mejora:` y `arreglo:`. La A sube solo a mano (23/12; antes subía sola con 3 o más `nuevo:` y avanzaba demasiado rápido); con alguna `nuevo:` o `mejora:`, la B; con solo `arreglo:`, la C (19/12; antes una sola `nuevo:` subía la A). Sin ninguna, no publica. A mano se fuerza con A, B o C (también acepta los nombres viejos). Si hay, `armar` (Windows) revisa la sintaxis, compila con caché de Rust, corre `armar-instalador.ps1 -Version X.Y.Z` (pasa la versión a Tauri con `--config` desde un JSON sin BOM, sin tocar `tauri.conf.json`) y hace `gh release create vX.Y.Z` con las notas agrupadas. El tag es la fuente de verdad del número; `tauri.conf.json` y `Cargo.toml` pueden quedar atrás.

### 18/12/2026 (segunda tanda)

- **`sesiones.py`:** `vigilar(lista, al_empezar, al_terminar, cada_vuelta, log)` corre en un hilo desde `main()` (no con `--puerto`, así las pruebas no anotan sesiones). Cada 30 s, `plataforma.procesos_con_ruta()` (EnumProcesses + QueryFullProcessImageNameW por ctypes, ~35 ms; en Linux `/proc/*/exe`) y el juego cuya carpeta de instalación contiene el exe (la más larga gana). Las sesiones de menos de 60 s no cuentan. Se guardan en `datos/sesiones.json` (`sesiones` cerradas y `abiertas`, guardadas cada 5 min; al arrancar, las abiertas se cierran con su último `visto`). `totales()` (memo por mtime) da minutos y última vez; el detector los usa si superan a las otras fuentes (`origen_horas`/`origen_fecha` = `sesiones`). La lista que usa es `_estado['juegos']`: la vigía no dispara la detección.
- **Fondo y respaldo al jugar:** `pausar_fondo_para_jugar` (en `/api/abrir` con `por='abriendo'` y al empezar una sesión) pausa Wallpaper Engine solo si estaba andando y no en pausa; `reanudar_fondo` lo reanuda al terminar la última sesión, o a los 3 min (`ESPERA_JUEGO`) si después de Jugar no apareció ningún juego. `_al_terminar` anota la sesión en el registro, pone `_estado['t'] = 0` y, con `respaldoAlCerrarMinutos`, hace `respaldar_partidas(..., 'al cerrar')` y `respaldos.limpiar_automaticos` (deja `respaldosAutomaticos`; los manuales no se tocan, se reconocen por el final del nombre: ` antes de jugar.zip` / ` al cerrar.zip`).
- **Latido:** `/api/latido` devuelve `jugando` y la página marca `.tapa.jugando` (por `data-id`).
- **Actualizar:** `steam.instalados()` suma `estado` (StateFlags); `detector._estado_actualizacion`: 512 `pausada`, 256/1024 `bajando`, 2 `pendiente`. Sello `.sello-act` y botón `data-steam-descargas` → POST `/api/steam/descargas` (`steam://open/downloads`).
- **`espacio.py`:** `listar(juegos)` en prioridad baja y con `SUAVE`: restos (≥ 10 MB, con botón para abrir la carpeta), `steamapps/shadercache/<appid>` y `steamapps/temp/<appid>` (≥ 20 MB; los temp con descarga en `downloading` se saltean), respaldos automáticos de más y videos ≥ 300 MB. `liberar(ruta)` solo acepta rutas de la última lista (`_permitidas`). GET `/api/espacio`, POST `/api/espacio/liberar`. Página: `espacio.js` y `dialog#espacio`, abierto con `[data-espacio]` debajo de la barra del disco.
- **Versión:** `version_actual()` lee `app/VERSION` (lo escribe `armar-instalador.ps1`) o `git describe`; `version_nueva()` pregunta a la API de GitHub como mucho cada hora (antes 6 h) y solo con conexión. GET `/api/version`, POST `/api/version/abrir`. La página avisa una vez por versión (`localStorage.versionAvisada`), a los 12 s o al volver la conexión.
- **`nvidia.py`:** lee `NVIDIA App\NvBackend\ApplicationStorage.json` (memo por mtime). `buscar(nombre, carpeta)` por exe adentro de la instalación o por nombre: su `LastLaunchTimeISO` es una fuente más de última vez (`origen_fecha` = `nvidia`). `carpeta_capturas` suma `Videos\NVIDIA\<juego>` a las capturas.
- **`mando.js`:** Gamepad API con `requestAnimationFrame` solo mientras hay un joystick conectado y la ventana tiene el foco. Navegación espacial (`mover(dx, dy)`: avance en la dirección + 2,5 × desvío) dentro del `dialog[open]`, la ficha o la música abiertas; A = click, B = `volver()` (cierra el diálogo o manda Escape), Y = Jugar en la ficha, Start = `#buscar`, LB/RB = pestañas. `body.con-mando` muestra el marco; se va al mover el mouse.


### 18/12/2026 (tercera tanda)

- **Fin de sesión:** `_al_terminar` llama a `_anotar_terminada` (`{n, id, nombre, minutos, respaldo, total}`, las últimas 10). `/api/latido` recibe `desde` y `mirar`: devuelve `terminadas` con `n > desde` y `ultima`; con `mirar` hace `sesiones.despertar()` (un `threading.Event`: la vigía mira ya en vez de esperar los 30 s). La página muestra el resumen (y la notificación de Windows si está escondida) y, si `estado.jugando` pasó a vacío, `retomarMusica()`. `alVolver` (foco) ya no la retoma con un juego abierto: pide `latido(true)`, espera 1,2 s y la retoma solo si no hay ninguno.
- **Estados:** `personal.estados()` / `guardar_estado` en `estados.json` (al lado de `opiniones.json`, en `.gitignore`). POST `/api/estado-juego`; `/api/juegos` trae `estados`. Una sesión de 10 min o más pasa `pendiente` a `en-curso`. Tapas con `data-tienda` y `data-estado`; `pasaFiltro` mira `estado.tienda` y `estado.estadoJ` (selects `#tienda-estante`, `#estado-estante`). Estante `#estante-para-jugar` (`data-vacio`).
- **Bienvenida:** `bienvenida.js`, `dialog#bienvenida`, GET `/api/bienvenida` (carpetas de respaldos, música y datos; Steam, Wallpaper Engine, NVIDIA y discos). La primera vez (`localStorage.bienvenidaVista`) en versión corta (`.primera`: Omitir en el encabezado, `details.bv-mas` cerrado); `#btn-ayuda` y la tecla `?` la abren completa. Las pruebas ponen `bienvenidaVista`.
- **`extras.js`:** buscador rápido (`dialog#paleta`, Ctrl + K, acciones de `accionesPaleta()`), sorteo (`sortearJuego`: peso `(1 + días/30)` × 3 para pendiente, × 2 en curso, × 0,3 si lo jugaste hace menos de 2 días; sin terminados, abandonados ni abiertos; × 1,5 los instalados; sin conexión solo instalados y sin los solo en línea; los no instalados con `botonJugar` = Instalar), modo TV (`body.modo-tv` con `zoom: 1.35` y `requestFullscreen`; Select = botón 8 del joystick), galería (GET `/api/capturas/todas`, las 600 más nuevas, abiertas en el visor con `src`) y datos (`datos_personales.py`: POST `/api/datos/exportar` y `/api/datos/importar` con el .zip crudo; reconoce los suyos por `save-room-datos.txt`, valida los JSON antes de pisar y guarda `antes de importar`).
- **Batería:** `plataforma.bateria()` (GetSystemPowerStatus; en Linux `/sys/class/power_supply/BAT*`). `/api/abrir` devuelve `bateria` solo si está desenchufada.
- **Actualizar desde la app:** `version_nueva()` guarda la URL del asset `*-setup.exe`; `puede_instalar` solo en la instalada (`app/VERSION`). POST `/api/version/instalar` lo baja en un hilo a `%TEMP%` (solo de `github.com/<REPO>/releases/download/`) y lo abre; `/api/version/avance` da el progreso.
- **Espacio:** `listar` suma `olvidados` (instalados ≥ 5 GB sin abrir hace 120 días), que no van a la Papelera: llevan a la ficha (`config`) para desinstalar.
- **HowLongToBeat:** POST `/api/hltb` abre su búsqueda en el navegador (no tiene API pública).

### 18/12/2026 (cuarta tanda: YouTube Music)

- **`ytmusica.py`:** ytmusicapi desde `app/vendor` (se suma a `sys.path`; `requirements.txt`; `app/vendor/` en `.gitignore`). `armar-instalador.ps1` la baja para el Python portable (`pip install --target paquete\app\vendor --python-version 3.14 --platform win_amd64 --only-binary=:all:`). Sin ella, `estado().disponible` es falso y la página explica cómo sumarla.
- **Entrar:** POST `/api/ytmusic/conectar` con los encabezados copiados del navegador (o un `curl`, que `_desde_curl` pasa a líneas): `ytmusicapi.setup` a `datos/ytmusic.json.prueba`, se prueba con `get_account_info()` y recién ahí reemplaza `datos/ytmusic.json`. POST `/api/ytmusic/salir` borra ese archivo.
- **Datos:** GET `/api/ytmusic` (estado), `/api/ytmusic/datos` (usuario, listas con `LM` = Me gusta primero, álbumes, historial; memo 5 min, `?forzar=1`), `/api/ytmusic/lista?id`, `/api/ytmusic/album?id`, `/api/ytmusic/buscar?q` (estas tres andan sin cuenta). Temas: `{titulo, artista, vid, seg, img}`.
- **Página (`ytmusic.js`):** `stream.fuente` (`localStorage.streamFuente`) y `interruptorStream()` en `vistaBuscar('spotify')`, a la izquierda del logo (`data-fuente="ytmusic"`, color `#ff2d55`). `spotifyCuenta()` y `spoResultados()` delegan en `ytmCuenta()` / `ytmResultados()` si está elegido YouTube Music, y `buscarMusica('spotify')` va a `buscarYtm`. Cada lista es un disco `yt:m:<tipo>:<id>` en `ytDiscos` con `ytm: true`, que suena con el reproductor de YouTube (`tocar(id, 'YT', k)`); `fuenteQueSuena` lo cuenta como la tarjeta de streaming y "Sonando ahora" lleva a YouTube Music (`data-ytm-ver`).

- **Búsqueda:** ya no filtra los estantes (`filtrar` usa `q = ""` y `limitarFilas` no abre todo): los resultados van solo en la lista del buscador, así un texto olvidado no esconde juegos.

### 19/12: Actualizaciones desde la app
- **Botón y panel:** `#btn-versiones` (las flechitas en redondo) va antes de `#btn-ayuda`; en Tauri entra a `.ventana-botones` con los otros (`.barra` deja 212 px). Lleva `.punto-version` si hay versión nueva y gira mientras busca. Abre `#versiones`, panel al costado como `#espacio` (`espacio.js`: `vers`, `revisarVersion(forzar)`, `abrirVersiones`, `pintarVersiones`, `notasHtml`, `actualizarSaveRoom`).
- **`/api/version`** (`?forzar=1` para "Buscar ahora", como mucho cada 30 s; si no, cada hora) pide `releases?per_page=15` en vez de `releases/latest`: devuelve `novedades` (las versiones desde la tuya, con fecha y notas, hasta 10), `bytes`, `instalada`, `buscada` y `en_linea`. Al abrir el panel busca siempre (salvo que haya buscado hace menos de 1 min; antes eran 10 min y una versión publicada en ese rato no se veía); y al abrir Save Room (forzada, a los 12 s). Con versión nueva, `#btn-versiones.hay-version` brilla en celeste y titila lento (`vers-brilla`, 2,6 s).
- **Instalar de un clic:** `bajar_e_instalar()`, en la copia instalada de Windows, abre el instalador con `/P /R` (pasivo de NSIS de Tauri: sin preguntas, cierra Save Room con el Restart Manager y al terminar lo vuelve a abrir) a través de `cmd /c ping -n 4 ... & start`, y el servidor se apaga a 1 s (`os._exit`): así su `pythonw.exe`, que está dentro de la carpeta instalada, no queda trabado cuando el instalador arranca 3 s después. El avance pasa por `bajando` → `instalando`; la página toma la caída del servidor en `instalando` como lo esperado. En la copia del código (o Linux) sigue abriendo el instalador común (`listo`).
- **Versión 2.0.0 → 3.0.0:** la 2.0.0 no trae esto, así que ese salto es a mano una vez.

### 19/12: Steam en otra PC (la de un amigo)
- **Dónde está Steam:** `plataforma.carpeta_steam()` en Windows lee el registro (`HKCU\Software\Valve\Steam\SteamPath`, después `InstallPath` de HKLM) y solo si no está usa `C:\Program Files (x86)\Steam`. Antes era fija: con Steam en otro disco no aparecía nada de Steam. Si el registro dice la ruta de siempre, se devuelve escrita igual que antes (el registro la guarda en minúsculas).
- **Qué cuenta:** `steam.cuentas()` suma las cuentas con carpeta en `userdata` (aunque no estén en `loginusers.vdf`), `activa` (registro `ActiveProcess\ActiveUser`, la de la sesión abierta) y `uso` (fecha de su `localconfig.vdf`). `cuenta_principal()` elige ajustes → activa → `MostRecent` → la que usó la PC más hace menos; ya no devuelve None con varias cuentas (antes eso juntaba el historial de toda la familia).
- **Elegirla:** si hay más de una cuenta, la bienvenida (y el `?`) muestra "Cuenta de Steam" (`.bv-cuenta`, `data-bv-cuenta`). POST `/api/steam/cuenta {id}` (0 = la de la sesión abierta) la guarda con `personal.guardar_ajuste('cuentaSteam', …)` y vuelve a detectar. `/api/bienvenida` trae `cuentas_steam`.

### 19/12: YouTube Music, otra versión del mismo tema
- Muchos temas de discográficas no se dejan ver fuera de YouTube (error 101/150/100 del reproductor). `ytError` (youtube.js), si el tema tiene título y artista y no es un tramo, pide `/api/ytmusic/alternativa?titulo&artista&evitar=` y, si sigue en el mismo tema, cambia `t.vid` y llama a `ytTocar(t)` sin cortar la lista. Hasta 2 versiones por tema (`t.probados`, `t.original`); después saltea como antes.
- `ytmusica.alternativas()`: una búsqueda sin filtro (con `filter='songs'` y sin cuenta YouTube Music no devuelve nada), y de los resultados `song` y `video` que se llaman igual (`_limpio` saca acentos, paréntesis y "official video", "lyrics"...) toma el mejor de cada tipo: 3 puntos si es del artista y se llama igual, 2 si es del artista, 1 si lo subió otro (letra, karaoke) solo si no hay nada mejor.
- **Simulación (20/12):** en la copia del código, `datos/simular-version.txt` con un número (por ejemplo `3.0.0`) hace que `/api/version` diga tener esa versión (`simulada: true`, `instalada: true`): brillo, aviso (sale cada vez que se abre, sin `versionAvisada`), panel con las notas reales y "Actualizar ahora" de mentira (`simularActualizacion`: barra hasta 100 %, "Instalando…" y un aviso). `/api/version/instalar` se niega en simulación. En la instalada no hace nada. Borrar el archivo la apaga; con el archivo puesto, la batería de pruebas cambia (usa tus datos).

### 20/12: "Jugaste en <tienda>", biblioteca de Epic y Agregar un juego
- **Epic (`epic.py`):** el launcher nuevo (2025+, en `%LOCALAPPDATA%\Epic Games\Launcher`) ya no usa `ProgramData\Epic\EpicGamesLauncher\Data\Manifests` (que `detectar_epic` sigue leyendo para los instalados). Su caché está en `%LOCALAPPDATA%\com.epicgames.eglv2\cache\prod`: `account\<cuenta>\library-cache.json` (tu biblioteca), `playtime-cache.json` (`totalTime` en segundos por `artifactId` = `appName`), `catalog-cache.json` (categorías, `mainGameItem`, `keyImages`) y `..\..\last-played.json`. `biblioteca()` saca DLC (`mainGameItem`, categorías addons/digitalextras/engines), bandas sonoras, libros de arte y betas; se relee solo si cambia algún archivo (unos 4 ms).
- **detector, paso 4:** los de Epic que no están se arman con `tienda: 'epic'`, `solo_biblioteca: 'epic'`, `epic: appName`; a los que ya están (instalados o del catálogo) se les suman horas y fecha de Epic si son más, y si figuraban como "otra" pasan a Epic. `solo_biblioteca` (`'steam'`/`'epic'`) reemplaza a `solo_steam` donde quería decir "no dejó nada en la PC" (estante de desinstalados, accesos directos, ficha); `solo_steam` sigue para los textos de Steam. `arte_epic` (URLs con `?w=600&h=900&resize=1`, achicadas por el servidor de Epic) lo baja `arte.completar` antes de probar con Steam. Instalar un juego de Epic abre `com.epicgames.launcher://apps/<appName>?action=install`.
- **"Jugaste en":** `juegosDeTienda(t)` (Steam y Epic: `solo_biblioteca`; Xbox y GOG: los de esa tienda sin instalar), `antesTienda()` (`localStorage.antesTienda`, la primera con juegos si la elegida no tiene), `pintarTiendaAntes()` y el menú `#antes-tiendas` (Escape lo cierra). Logos propios en `LOGO_TIENDA` y colores por `[data-tienda]` (`--t1`, `--t2`, `--tc`).
- **Agregar un juego:** `.chip-mas` (`data-agregar-juego`) y la paleta abren `#agregar-juego`. `plataforma.elegir_archivo()` es la ventana de Windows (PowerShell `-STA`, `OpenFileDialog` con un formulario invisible TopMost como dueño); POST `/api/elegir-exe` (devuelve también `detector.nombre_sugerido`, que saltea carpetas como bin/Win64/x64) y `/api/elegir-imagen`. POST `/api/juego/agregar {exe, nombre, portada}` → `detector.agregar_juego`: entrada de catálogo con `instalacion` (la carpeta del .exe), `exe`, `abrirDirecto: {INST}/<exe>` y `agregadoAMano`; nombre repetido o archivo inexistente dan error. El título de Jugar "sin pasar por Steam" ahora sale solo en juegos de Steam.

### 20/12: el botón de actualizar, los hover y los años en fila

- `#btn-versiones` abre el panel y además llama a `actualizarLista()` (espacio.js, `actualizarDesdeBoton`), con el botón girando mientras busca.
- estilo.css, al final: todos los `.chip`, `.boton` y `.boton.fantasma` reaccionan al pasar el mouse (fondo, borde de acento y un `translateY(-1px)`, sin movimiento con reduced motion). Los `select` de la barra, la bienvenida y Modrinth usan `appearance: none` con su propia flechita y `padding-right: 36px`, para que no choque con el borde.
- Tus números: el desplegable de años pasó a ser una fila de pestañas (`.num-anios`, siempre visible, con scroll horizontal si no entra). `estado.numAnios` queda sin uso.
- `personal.horas_por_mes()` compara cada foto diaria con la anterior: un juego que aparece por primera vez (por ejemplo, la biblioteca de Epic recién leída) arranca en 0, y un salto de más de 16 horas por día no cuenta. Antes, todas las horas previas de Epic caían en diciembre.

### 20/12 (tarde): el año en un cuadrito, filas por estante y tocar afuera

- Tus números: el año elegido es un cuadrito (`.num-anio-caja`, `data-num-anios`) a la izquierda de las tarjetas; al tocarlo, los años salen de costado (`.num-anios`, absoluto). `.num-dentro` es una grilla de dos columnas y `.num-vista` es `display: contents`, así sus tarjetas quedan en la fila del cuadrito. Las tarjetas de un año ya no repiten el año.
- Estantes: `limitarFilas()` usa `FILAS_BASE` (Desinstalados, 1; el resto, 2) y `filasVistas`. Abajo, "Una fila más" y "Ver los N restantes" / "Mostrar menos".
- Desinstalados se llama "con datos guardados en la PC" y cada tapa lleva `.tapa-tienda` con el logo y el nombre de la tienda (no en "otra").
- base.js: tocar afuera de un `<dialog>` lo cierra (el clic tiene que empezar y terminar afuera). No vale para `.confirmar`, salvo `#tiendas`.
- base.js: una portada que falla se reintenta una vez a los 2 s; si vuelve a fallar, queda la portada de letras.

### 21/12: Xbox con OpenXBL y Steam Replay

- `xboxlive.py`: con la clave de `datos/openxbl-clave.txt` pide `xbl.io/api/v2/player/titleHistory` (cada 6 h como mucho; 150 pedidos por hora en la cuenta gratis) y lo guarda en `datos/xbox-historial.json`. `detector.py` (paso 4b) solo lee ese archivo: suma los juegos como `solo_biblioteca='xbox'`, con `pfn` (Instalar abre la Store) y la portada de la Store por `arte_epic`. El pedido corre en `_bajar_arte`, al arrancar.
- `servidor.steam_replay()`: `ISaleFeatureService/GetUserYearInReview` por año (solo responde si el Replay es público). Se guarda en `datos/steam-replay.json`; los años vacíos y el año en curso se vuelven a pedir una vez por día. `historia_por_anio` suma las horas por mes y de los 10 más jugados, y `replay` (minutos del año).
- `/api/replay` y `/api/openxbl` hacen que los pasos a paso se vayan solos.


### 22/12: Jugando, overlay de música, repetir, repetidos de Xbox y Replay por año

- **Jugando:** `acciones.js` lleva `abriendo` (3 min como mucho) y `marcarJugando()`, que cambia los botones Jugar (`textoJugar`: *Abriendo…* o *Jugando* con barritas), marca las tapas (`.jugando`) y llena la pastilla `#jugando-ahora` de la barra de arriba. `mirarJuego()` pide el latido a los 6, 15, 30, 60 y 120 s después de tocar Jugar. En `juegos.js`, el juego abierto va primero en la portada grande, no rota mientras está abierto y dice "Jugando ahora".
- **Overlay:** `src-tauri/src/main.rs` crea a demanda la ventana `overlay` (transparente, siempre encima, sin foco ni barra de tareas) con `http://127.0.0.1:47820/overlay` (`web/overlay.html`). Ctrl + Alt + M la muestra o la esconde. Se habla con la ventana principal por eventos: `musica-estado`, `overlay-pedir`, `overlay-control`, `overlay-esconder` y `overlay-auto` (al cambiar el tema con un juego abierto y Save Room sin foco). El puente está al final de `encabezado.js`. No se ve en pantalla completa exclusiva.
- **Repetir:** `rep.repetir` (0 apagado, 1 una vez más, 2 en bucle) en `reproductor.js`, `botonRepetir()` en la tarjeta de lo que suena. Spotify usa `PUT /me/player/repeat` (`spRepetir`) y detecta la vuelta al principio para volver de 1 a 0.
- **Repetidos de Xbox:** `detector.py` guarda `pfn` y `store_id` (de `MicrosoftGame.config`) de los juegos de `C:\XboxGames`. Los juegos de Epic y del historial de Xbox se unen con los del catálogo por nombre, por `"alias"` del catálogo o por el mismo `pfn`.
- **Arte de la Microsoft Store:** `arte.arte_store(store_id)` saca Poster y SuperHeroArt de `displaycatalog.mp.microsoft.com` (sin clave). El intento se anota como `store:<id>`.
- **Replay por año:** en la Historia, cada año desde 2022 sin datos tiene un botón (`/api/replay/abrir`) que abre ese Replay en el cliente de Steam. Al volver a la ventana se piden de nuevo con `/api/estadisticas?anios=1&replay=1` (fuerza los años vacíos, como mucho una vez por minuto).
- **Horas de Xbox:** `xboxlive.py` guarda el `titleId` y pide `achievements/stats/<titleId>` (la estadística `MinutesPlayed`) solo de los juegos nuevos o jugados desde la última vez, 40 por pasada como mucho. `detector.py` (4b) las usa si son más que las otras (`origen_horas='xbox'`). `ORIGEN_HORAS` en `juegos.js` dice de dónde sale cada número en la portada y la ficha.
- README: presentación, 4 capturas en `docs/capturas` y rutas generales (`Documentos\Save Room\Respaldos`).
- Pruebas: `pruebas/interfaz.mjs` deja un vigía (PowerShell aparte) que cierra el Edge invisible y borra su perfil si node muere de golpe, y al arrancar barre los Edge huérfanos de corridas anteriores.

### 22/12 (segunda tanda): Fusiones, Nexus para cualquier juego y el widget de la Game Bar

- **`motores.py`:** `detectar(inst, exe, jid)` mira solo el primer nivel de la carpeta (y `Content` en los de Xbox): motor (Creation, Gamebryo, Source, Source 2, Unreal, Unity, RAGE, RenderWare, Java, Godot, GameMaker, RPG Maker, Paradox, id Tech), anti-trampas (EasyAntiCheat, BattlEye… arriba o en `*/Binaries/Win64`) y bits del exe (cabecera PE). Memo por carpeta y fecha. `MOTORES` tiene, por motor, qué se puede mezclar y las herramientas con su enlace. `tiene(inst, *archivos)` para los chequeos de Fusiones. `SITIOS` (22/12): por motor, los sitios de mods conocidos con su búsqueda (`{q}` = nombre del juego); `sitios(motor, juego)` los arma (sin motor, GameBanana y ModDB) y `/api/nexus` los devuelve en `sitios`. `SITIOS_DOMINIOS` entra en `enlace_permitido`. `detector.mods_por_motor` (dónde van los mods) sigue aparte.
- **`nexus.py`:** la API GraphQL pública de Nexus (`api.nexusmods.com/v2/graphql`, sin clave). `dominio(nombre, forzado, steam)`: primero `POR_STEAM` (Skyrim = Special Edition, GTA SA…), después el nombre como dominio y si no una búsqueda WILDCARD por las dos primeras palabras (60 resultados, el de nombre igual o el de más mods). Se guarda en `datos/nexus-juegos.json` (los no encontrados, una semana). `mods()` (sin contenido adulto, memo 10 min) y `cruce(dom, invitado)`: los mods del anfitrión que nombran al invitado. El catálogo acepta `"nexus"`.
- **`fusiones.py` + `fusiones.json`:** cada fusión tiene `chequeos` (`instalado`, `tienda`, `archivo` en la carpeta del anfitrión, `fabric`, `manual`) y `video`. `panel(juegos)` da el estado (`lista`, `falta`, `sin-juego`, `otra` plataforma) y los motores con sus juegos.
- **Servidor:** `GET /api/fusiones`, `GET /api/nexus?juego=&q=&orden=&desde=&lista=0`, `GET /api/nexus/cruce?anfitrion=&invitado=`, `POST /api/fusiones/abrir` (solo `enlace_permitido`: Nexus, el Workshop y lo anotado en `fusiones.json`/`motores.py`).
- **Página:** `fusiones.js` (panel `#fusiones`; las pestañas se sacaron en la tercera tanda; el video se busca con `/api/youtube` y va en un iframe dentro de la tarjeta, y pausa la música local). En la ficha, la pestaña Mods aparece en todos los instalados y abajo va `#nexus-tienda` (`pintarNexusTienda`, `buscarNexus`; `tarjetaNexus` está en fusiones.js).
- **Widget de la Game Bar (`gamebar/`):** UWP en C++/WinRT sin XAML compilado (`widget.cpp`), armado a mano con `armar.ps1`: cppwinrt (Windows + el winmd del NuGet `Microsoft.Gaming.XboxGameBar` 7.3), `cl` + `link /APPCONTAINER` con el CRT de `lib\x64\store` y `WindowsApp.lib`, makepri, makeappx y signtool con un certificado propio `CN=Save Room` (CurrentUser\My). El manifiesto registra las clases del SDK (`windows.activatableClass.inProcessServer`) y la extensión `microsoft.gameBarUIExtension`. `instalar.ps1` (administrador): el certificado a LocalMachine\TrustedPeople, `Add-AppxPackage` y `CheckNetIsolation LoopbackExempt`.
- **Relevo del widget:** la música la sabe la página. `estadoMusica()` y `ordenMusica()` (encabezado.js) quedaron afuera del bloque de Tauri. La página manda `POST /api/widget/estado` cuando cambia algo y cada 4 s (cada 1 s si el widget miró en los últimos 20 s); la respuesta trae las órdenes que dejó el widget. El widget usa `GET /widget/estado`, `GET /widget/tapa` y `POST /widget/control`, sin token pero con el encabezado `X-Save-Room-Widget: 1` (una página web no lo puede mandar sin CORS). Al widget no le llega la dirección de la tapa (lleva el token): solo `tapa_local`.
- **Juegos en el navegador (`navegador.json`, `nube.js`):** lista revisada a mano el 22/12. Se bajó solo el HTML de cada link (sin ejecutar nada) y se buscaron redes de publicidad, mineros, redirecciones y si suben el juego entero; lo descartado queda en `revisados_y_descartados`. `GET /api/navegador` suma `tuyos` (juegos de tu biblioteca por nombre normalizado, igual o empieza con) y `POST /api/navegador/abrir {id}` abre en el navegador predeterminado (`webbrowser.open`). Panel `#nube` (NetGaming) y una línea en la ficha (`lineaNube`).
- **(22/12, tercera tanda) NetGaming y Fusión, segunda vuelta:** en Tauri, *Jugar* emite `netgaming-abrir {url, titulo}`; `main.rs` (`netgaming()`) abre o reusa la ventana `netgaming`, maximizada, con `WebviewUrl::External` y solo https. No está en `capabilities`, así que la página del juego no llega a nada de Tauri. Sin Tauri, o con el botón de la flechita, va al navegador predeterminado. Tarjetas con ilustración (`imagenNube`): `imagen` del json (la og:image de la página) → el `fondo` de un juego tuyo → `steam` (header de Steam) → un degradé con el nombre. Se sacó el BO2 de vibeslops (ya no carga) y Skate pasó a *Con tu copia*. Fusión quedó sin pestañas: las fusiones y, al pie, `<details class="fus-motores">` con los motores, sin los enlaces a herramientas (confundían). Se sacó *Armá la tuya*. Logos nuevos en la barra (`.barra-logo`, sin el círculo) y animados en el título (`.panel-logo`, `.logo-fusion.animado`, `.logo-nube.animado`), con `prefers-reduced-motion`.
- **(23/12) NetGaming por categorías, juegos HTML tuyos y ventana con candado:**
  - `navegador.json`: `categoria` (`porteados`, `mesa`, `familiares`; sin campo cuenta como porteados), `dominios` (a dónde puede navegar la ventana, con subdominios) y el tipo `oficial`. Se sumaron Board Game Arena, Chess.com (con publicidad en la cuenta gratis: va porque se pidió y la ventana la frena), Lichess, PlayingCards.io, Codenames y Richup.io; se descartaron skribbl.io y Gartic Phone (AdinPlay), papergames.io (Venatus), buddyboardgames.com (Nitropay) y jackbox.tv (es el control del celular). Se revisó igual que antes: el HTML de la portada, buscando redes de publicidad.
  - Juegos HTML tuyos (`servidor.py`): `POST /api/navegador/agregar {nombre, html}` guarda `datos/netgaming/<id>/index.html` y la lista en `datos/netgaming/lista.json`; `POST /api/navegador/quitar {id}` manda la carpeta a la Papelera. `juegos_html()` los suma a `/api/navegador` con `categoria: 'tuyos'`, `tipo: 'tuyo'`, `local: true`. Se sirven desde **otro puerto** (`puerto_html()` = `PUERTO + 1`, 47821; `ManejadorHtml`, solo GET, chequea el Host, no sale de la carpeta del juego): en otro origen no leen el token de la página ni pueden llamar a la API (los POST piden `X-Token`, que dispara el preflight de CORS, y el servidor no lo contesta). Van con `CSP_HTML`: pueden usar lo suyo, `data:`/`blob:`, las tipografías de Google e imágenes o audio por https, pero `connect-src 'self'` y `form-action 'none'` (no mandan nada a ningún lado). Probado con Movie Quiz Party y Pixel Movie Challenge: cargan sin quejas de la CSP.
  - Panel (`nube.js`): pestañas `NUBE_CATEGORIAS` (`localStorage.nubeCat`), con descripción; *Todos* agrupa *De tu biblioteca* y cada categoría. En *Tuyos*, **Agregar un juego HTML** (lee el archivo con `file.text()`) y el tachito en cada tarjeta (`confirmar`). Sin la app, un juego tuyo se abre en una pestaña (sigue en su puerto).
  - Ventana (`main.rs`, `netgaming()`): el evento trae `dominios`; `NG_DOMINIOS` guarda el host del juego (sin `www.`) y esos dominios. `on_navigation` solo deja ir ahí (más `about:blank`, `blob:` y los juegos tuyos en 127.0.0.1:47821); si no, `ng_avisar()` pone un cartelito *Save Room no abrió…* con `eval`. `on_new_window` nunca abre ventanas: si es del mismo sitio navega en la misma. `on_download` solo deja bajar lo que arma un juego tuyo (`NG_LOCAL`, `blob:`/`data:`). `data_directory` aparte (`datos/netgaming-web`). En Windows, `blindar_webview2()` (con `webview2-com` 0.39 y `windows-core` 0.62, las mismas que usa Tauri): prevención de rastreo estricta del perfil, sin herramientas de desarrollo ni barra de estado, y un `WebResourceRequested` sobre `*` que contesta 403 a `PUBLICIDAD` (redes de publicidad y rastreo conocidas, con subdominios).
- **Widget, segunda vuelta (22/12, 1.0.5):** "Algo no está funcionando bien" era `RPC_E_WRONG_THREAD`: los controles XAML nacían con la `App`, antes de la ventana; ahora nacen en `Musica::Armar()`. Rediseño en código: fondo con la tapa oscurecida y un degradé, tapa redondeada (sin tapa, el logo), barras propias (`Barra`: pista, relleno y bolita, se toca o se arrastra) para el tiempo y el volumen, íconos de Segoe Fluent, play verde. `Acomodar(w, h)` en `SizeChanged`: sin tapa por debajo de 330 px de ancho, sin volumen por debajo de 420, sin minutos por debajo de 360, sin la línea de arriba por debajo de 118 de alto. El tiempo avanza solo cada 250 ms (`pos` + lo que pasó, más `edad` del servidor) y se pregunta cada 500 ms; después de un botón, a los 220 ms (`Pronto`), y el play cambia en el momento. Orden nueva `ir` (segundos) → `saltarA()` en la página. Las órdenes llegan al instante: la página deja abierta `POST /api/widget/ordenes` (espera hasta 20 s en una `threading.Condition`) mientras el widget está en uso. El `Id` de la extensión pasó a `Musica` para que la Game Bar tome el nombre "Música" (guardaba el viejo).
- **Guía (`guia.js`, 22/12):** recorrido de 8 pasos sobre la interfaz real (`PASOS`: selector, título y texto; se saltean los que no están a la vista). `.guia-foco` es un recuadro con una sombra gigante que oscurece todo menos el elemento, y se desliza de un paso a otro; `.guia-globo` se ubica abajo o arriba con su flechita. Teclado: ← → y Esc; mientras dura, los demás atajos no corren. Arranca desde la bienvenida (la primera vez el botón principal es "Mostrame cómo se usa") y se repite desde "?" ("Ver la guía de nuevo"). Pistas de una sola vez (`PISTAS`, `localStorage.pistas`) al abrir la ficha, la música o Imágenes, con un `MutationObserver` sobre `hidden`/`open`. Fusión y NetGaming van juntos en un paso, marcados beta.
- **Avisos:** tarjeta oscura con ícono según el tipo (`ok`, `curso` si el texto termina en "…", `error`) y una línea que se consume mientras dura (`--dura`). **Beta:** `.beta` en los títulos de Fusión y NetGaming y `.beta-marca` (β) en sus botones. **Buscador:** más corto (112 px, 250 al escribir), sin la palabra "Buscar" y el atajo como `.buscador-atajo`, tenue, que se va al enfocar.
- **Pruebas:** `interfaz.mjs` espera cada orden de `Fetch` adentro del `try` (un pedido que la página cancela ya no corta la corrida). Líneas base regeneradas el 22/12 con el código de hoy.
- El widget se instaló en esta PC el 22/12 (`SaveRoom.GameBar_2g7gq6cmpe186`, con LoopbackExempt) y arranca sin errores; falta probarlo en la Game Bar sobre un juego.

### 22/12: Linux con la ventana propia (.deb y AppImage)
- **`main.rs`:** `paquete()` busca `paquete/` al lado del exe (NSIS) y en `<prefijo>/lib/<producto>/` (donde lo dejan el `.deb` y la AppImage; también bajo `$APPDIR/usr/lib`). `carpeta_datos()` en Linux usa `$XDG_DATA_HOME/Save Room` o `~/.local/share/Save Room`. `pythonw()` en Linux es el `python3` del PATH (no hay Python propio en el paquete).
- **Proton:** `steam.prefijo_proton(appid)` da `steamapps/compatdata/<appid>/pfx/drive_c/users/steamuser` en cualquier biblioteca. `detector.resolver(ruta, inst, appid)`, en Linux y con appid, prueba primero la ruta dentro del prefijo (`_DE_WINDOWS`: `{U}`, `{D}` = Documents, `{SG}`, `{R}`, `{L}`, `{LL}`) y si no existe sigue con la nativa. `_armar` lo usa para `partidas`, `respaldo` y `partidas_catalogo`.
- **Servidor:** la primera `instalada()` (la carpeta con `uninstall.exe`) se llamaba igual que la de la versión y quedaba pisada: Desinstalar fallaba en la instalada de Windows. Ahora es `carpeta_instalada()`. En Linux `desinstalar` explica cómo hacerlo. `_instalador_propio()` elige el archivo de la versión nueva (`-setup.exe`, `.appimage` si hay `$APPIMAGE`, o `.deb`); con AppImage, `bajar_e_instalar` reemplaza el archivo de `$APPIMAGE`. `armar_supercarpeta` avisa que es solo de Windows. `epic.py` no arma rutas relativas cuando no hay `LOCALAPPDATA`.
- **Armado:** `armar-linux.sh [versión]` (como `armar-instalador.ps1`, sin Python embebido; `ytmusicapi` va en `app/vendor`) → `tauri build --bundles deb,appimage`. `tauri.conf.json`: el `.deb` depende de `python3` y `libayatana-appindicator3-1`. CI: `armar-linux` (ubuntu-22.04, en paralelo con Windows) y `publicar-linux`, que suma los paquetes a la versión que crea el job de Windows con `gh release upload`.
- **AppImage:** su lanzador apunta `PYTHONHOME`, `PYTHONPATH`, `LD_LIBRARY_PATH`, `PATH` y las variables de GTK adentro de `$APPDIR`. Con eso, el `python3` del sistema no arranca ("No module named 'encodings'"). `limpiar_entorno_appimage()` (main.rs) saca esas rutas del entorno del servidor (deja `APPIMAGE`), y `pythonw()` no toma un `python3` de adentro de la AppImage. Hay que compilarla en la distro más vieja que se quiera soportar: una armada en Debian 12 trae un pango que no anda con el harfbuzz de Ubuntu 22.04 (por eso la CI usa ubuntu-22.04). No incluye a propósito las librerías que trae todo escritorio (fribidi, gbm, asound…).
- **Probado:** el `.deb` instalado en un Ubuntu 22.04 limpio (con `xvfb-run`): instala sus dependencias (Tauri suma solas webkit, gtk y appindicator), la ventana prende `/usr/bin/python3 "/usr/lib/Save Room/paquete/app/servidor.py"`, responde en 2 s y crea `~/.local/share/Save Room/datos`. Ubuntu 22.04 en Docker con Python 3.10: el servidor arranca, `/api/juegos` encuentra un juego de Steam falso con sus partidas dentro de `compatdata`, el respaldo guarda la partida, y las demás rutas responden. Falta: una PC con escritorio (bandeja, atajos, ventana sin bordes en Wayland).

### 22/12: sonidos de la intro y la música que arranca con ella
- **`sonidos.js`** (va después de `base.js`): Web Audio sintetizado, sin archivos, con salida general `VOLUMEN_SONIDOS` (.16) y un compresor. Piezas: `chispa` (ruido por un pasabanda agudo, 45 ms), `brillo` (seno + quinta + octava), `golpe` (seno grave que cae), `barrido` (ruido por un filtro que se mueve), `zumbido` (sierra por un pasabajos; en la salida cae de tono). `sonidoIntro()` se llama al poner `html.rx-va` y `sonidoOutro()` al poner `html.rx-sale`; los tiempos copian los de `estilo.css` (letras: picos de `rx-letra`, `rx-letra-b` y `rx-slot` según `--k`, `.casillero` y `:nth-child(even)`; brillos en los destellos de `rx-tono`; barra 1,35 s; línea 1,7 s; resto 2,3 s). `prepararSonido()` arma y despierta el `AudioContext` al empezar la intro (mientras carga); si no queda `running` no suena nada, así nunca sale a destiempo. Tocar la intro para saltearla llama a `callarSonido()`. Llave en Configuración → Apariencia (`localStorage.sonidosIntro`, '0' apagado).
- **Entrada corta y salida suave** (`encabezado.js`): al esconder la ventana sin salir del todo (`despedirse(false)`) pone `html.chau-suave` y suena `sonidoChau()`. Al volver, si estuvo escondida (en `visibilitychange` oculto se pregunta a Tauri `isMinimized()`; minimizar no cuenta), a los 60 ms `holaSuave()` pone `html.hola-suave` (fundido y escala del cuerpo .35 s y un destello `hola-logo`) y suena `sonidoHola()`. Si está prendida "Repetir la intro al volver" y ya hay `#intro`, la entrada corta no se hace.
- **Modo liviano** (`base.js`): `LIVIANO_SOLO` es `navigator.deviceMemory <= 4` o `hardwareConcurrency <= 4`; `LIVIANO` toma `localStorage.modoLiviano` ('1'/'0') o, si no hay, lo automático, y pone `html.liviano`. `ponerLiviano(si)` lo cambia desde Configuración → Apariencia. Efectos: la rotación del panel grande dura 15/9 más (15 s), los cambios de juego son un fundido de opacidad sin escala, rebote, sombras, desenfoque ni neblina (bloque `html.liviano` al final de `estilo.css`), el logo no brilla solo y el neón del modo histórico avanza una de cada tres vueltas. Medido en headless: Edge baja de ~43-65 % a ~35 % de un núcleo con la música en pausa.
- **(23/12) Ocultar las funciones beta:** Configuración → Apariencia tiene la llave `data-sin-beta` (`localStorage.ocultarBeta`, '1' oculto). `ponerSinBeta()` (`base.js`) pone `html.sin-beta`, que esconde `#btn-fusiones` y `#btn-nube`; la guía se saltea ese paso porque mira si los botones se ven. Los íconos de la barra ya no llevan la marca β (sigue la etiqueta Beta en el título de cada panel) y crecen a 37 px, del tamaño del disquito.
- **(23/12) La barra del tema ya no se traba:** `#rep-barra` y `#ahora-barra` dejaban de avanzar mientras tenían el foco, y después de un toque el foco quedaba ahí hasta hacer clic en otro lado (con Spotify se notaba más). Ahora se frenan solo mientras se arrastran (`barraArrastrada`, con `pointerdown` / `pointerup`). Además, tras un salto en Spotify, durante 1,5 s (`sp.saltoHasta`) se ignora una posición que llegue lejos de la pedida: a veces el reproductor avisa todavía la vieja y la barra rebotaba.
- **(23/12, después) Entrada corta en pausa:** aun disparándose bien, al volver se veía trabada, así que `volvio()` ya no llama a `holaSuave()` (queda escrita, junto con `sonidoHola()` y el CSS `hola-suave`, para retomarla). La despedida corta (`chau-suave`) sigue.
- **(23/12) La entrada corta no salía:** WebView2 no siempre avisa a la página (`visibilitychange`) que la ventana se escondió. Ahora la X marca `estabaEscondida` justo antes de `v.close()`, Rust emite `vuelta` en `mostrar()` cuando la ventana no estaba visible, y el `focus` al volver también llama a `volvio()`. `holaSuave()` no se repite antes de 1,5 s.
- **(23/12) Línea blanca abajo de la ventana:** era el borde de un píxel que Windows dibuja en las ventanas sin marco con sombra (al mostrarlas y esconderlas, y a pedacitos al abrir). `tauri.conf.json` pone `"shadow": false` en la ventana principal.
- **(23/12) Overlay de la música más prolijo y con interruptor:** `overlay.html` deja 18 px de aire (la ventana pasa a 490×164 y se ubica a 2 px del borde, así la tarjeta queda donde estaba) para que la sombra no se corte; encabezado chico y tenue con la fuente en color, el título en Unbounded, una línea de luz arriba y el atajo solo con el mouse encima. Configuración tiene la sección **Mientras jugás** (solo en la app de escritorio): `data-app="overlay"` manda `config-overlay` y Rust guarda `datos\overlay-apagado` (`OverlayApagado`): apagado, ni Ctrl+Alt+M ni el aviso lo abren, y si estaba a la vista se esconde. `data-overlay-auto` (`localStorage.overlayAuto`, '0' apagado) corta solo el aviso al cambiar de tema. `estado_config()` arma lo que Rust le devuelve a la Configuración.
- **La música al abrir:** antes esperaba `/api/juegos` (10 s en frío) y después `/api/musica`, que además volvía a esperar la detección. Ahora `app.js` llama `cargarMusica(true)` en paralelo: `/api/musica?rapido=1` usa la lista de juegos que ya haya (`_estado['juegos']`, sin detectar). La respuesta completa de después manda (`musicaCompleta`). `arrancarMusica` elige el primer tema entre los de la compu si hay (YouTube y Spotify tardan en conectarse), y `entrarDeAPoco()` lo sube de 0 a tu volumen en 2,5 s (cuadrático); si movés el volumen o pausás, se corta y queda lo tuyo.
- **Medido** (Edge invisible, biblioteca real, en frío): se pide a los 0,46 s, la lista rápida llega a los 2 s, la intro arranca a los 2,9 s y el tema suena a los 4,3 s, en plena intro. Los juegos tardaron más de 9 s.
- **(23/12) La intro en dos tiempos con espera:** `html.rx-va` es solo el logo (titileo, color, icono). A los 1,35 s, si ya están `musicaLista` (musica.js: el primer tema sonando, o que no va a sonar nada), `primeraCarga` y la portada del panel (`portadaLista`), va `html.rx-abre` (barra, panel, línea, resto, reproductor: los mismos tiempos de antes, menos 1,35 s) y se ve igual que antes. Si no están, `html.rx-espera` (como mucho `ESPERA_MAX`, 14 s, y al menos 0,9 s para que no parpadee): `.rx-carga`, con el riel (`--p` por tercios y un destello que corre), los pasos Música / Biblioteca / Portadas (con un brillo cada uno, `sonidoPaso`), el tema que ya suena o cuántos juegos hay, y `CONSEJOS` que rotan cada 3,6 s. Detrás, `.rx-pared`: tres filas de miniaturas que se deslizan y se prenden de a una. Salen de `localStorage.introTapas` (21 JPEG de 110×165, unos 110 KB, renovadas una vez por día con `guardarTapasIntro`), porque `/arte/` espera la detección. El logo respira (`rx-respira`) y suena un colchón grave (`sonidoEspera` / `callarEspera`). Las tapas de la apertura se miden recién ahí (`tapasOscuras`), con el panel ya armado. La bienvenida espera `finIntro`. En la batería, `interfaz.mjs` espera `rx-abre` y corre 1350 ms las animaciones de la apertura al congelar.
- **Arreglo, Desinstalar:** había dos `instalada()` en `servidor.py`; la segunda (la de la versión, que devuelve si hay `app/VERSION`) pisaba a la primera (la carpeta con `uninstall.exe`), así que en la app instalada `desinstalar()` recibía `True` en vez de la carpeta y fallaba. La primera ahora es `carpeta_instalada()`.

### 23/12: Mods desde Descargas, elegir cómo abrir y partidas sin atosigar
- **`app/instalar_mods.py`:** `planear(archivo, ubicacion, instalacion)` arma el plan sin tocar nada (`{plan, choques}`) e `instalar(archivo, plan)` extrae a una carpeta temporal y copia; si hay choques no copia nada. Lee `.zip` con zipfile y `.7z`/`.rar` con el `tar.exe` de Windows (libarchive). Saca una carpeta envoltorio, rechaza FOMOD y setups, y descarta rutas peligrosas (`_seguro`). Reglas Bethesda: `Data/` y sus subcarpetas conocidas (`DATA_BETHESDA`) van a Data; `.esp/.esm/.esl/.bsa/.ba2` sueltos a Data; `.exe/.dll/.asi` sueltos a la raíz; se saltean src, docs y readmes. Con filtro de extensiones copia solo esos archivos; si no, va todo a su propia carpeta.
- **Descargas:** `descargas()` lee la carpeta del registro. Ver en Nexus llama `/api/mods/esperar` (una hora); el latido devuelve `descargaMod` (`descarga_nueva`, que ignora `.crdownload`/`.part`) y la página ofrece Instalar → `/api/mods/plan` → confirmar → `/api/mods/instalar`. Solo acepta archivos de Descargas (`_de_descargas`). `/api/subir` manda los comprimidos por el mismo camino cuando hay filtro, es Bethesda o no es `.zip`.
- **Jugar:** `opciones_abrir(j)` → `{conMods, opciones:[se, exe, tienda], recordado}`; `lanzador_se` busca `*_loader.exe`, `exe_del_juego` el exe más parecido al nombre (sin launchers ni setups), `tienda_de` Steam/Xbox/Epic. `/api/abrir` acepta `con` y `recordar` (guarda `abrir_con`). En la página, `comoAbrir()` (acciones.js) solo pregunta si hay mods activos y más de una opción; Shift+clic fuerza la pregunta.
- **Partidas:** `detector.parece_partida` (extensiones de guardado, carpetas tipo *saves*, hasta 1 GB) marca `seguro`; el servidor suma esas solas (`partidasSolas` en `/api/juegos`, aviso en juegos.js) y sugiere el resto en una tarjeta compacta (`pintarSugerencias`), con `aceptar-todas`/`descartar-todas` en `/api/sugerencia` y `localStorage.sugPospuesto` (7 días).
- **Arreglos chicos:** cada ficha se abre arriba (`#ficha.scrollTop = 0` en `abrirFicha`); apagar el overlay deshabilita en el momento "Mostrarlo solo al cambiar de tema"; llave **Pausar la música al jugar** (`localStorage.pausaAlJugar`, '0' apagado) que respetan Jugar y "Jugar a lo último" de la bandeja.
- **NetGaming, sitios tuyos:** `datos/netgaming/sitios.json` (`agregar_sitio`, `quitar_sitio`, `sitios_tuyos`; POST `/api/navegador/sitio`, y `/api/navegador/quitar` con id `sitio-…`). Solo https, sin IP, `localhost`, `.local` ni usuario:clave en la dirección. Van en *Tuyos* con `tipo: 'sitio'` y `propio`, y se abren con la misma ventana `netgaming` de main.rs (dominios = el del sitio).
- **Vortex (opcional), `app/vortex.py`:** `exe()` sale del comando de `nxm://` en el registro (o `Program Files\Vortex`); `juegos_vortex()` son las carpetas de `%APPDATA%\Vortex` con `mods` o `profiles`; `id_de(j)` va por número de Steam (`POR_STEAM`) o por el nombre plano. `marcar(lista)` (en `juegos()`) pone `j['vortex']` y deja sus ubicaciones en `soloVer` con `vortex` y una nota: así alternar, papelera, soltar y Descargas ya lo respetan. `desplegados(j)` lee `vortex.deployment*.json` para marcar los ítems *De Vortex*. `abrir(id)` → `Vortex.exe --game <id>` (POST `/api/vortex/abrir`, y `con: 'vortex'` en `/api/abrir`). `/api/mods/esperar` no mira Descargas en esos juegos. Nunca se escribe nada de Vortex.
- **Vortex, cuándo y dónde:** `vortex.lista_mods(j, dominio)` recorre `%APPDATA%\Vortex\<id>\mods` (cada carpeta: `<nombre> <número en Nexus> <versión> <fecha> <código>`, `_NOMBRE_MOD`) y empareja el comprimido de `downloads\<id>`: bajado = fecha del archivo, instalado = creación de la carpeta, activo = su carpeta figura como `source` en `Data\vortex.deployment.json`. `detalle()` lo manda como `vortex` y la ficha lo muestra en *Mods de Vortex* (`bloqueVortex`, lo más nuevo primero, con Ver en Nexus y Mostrar en la carpeta). `rutas_permitidas` suma esas dos carpetas de Vortex. La batería suma la ficha `ficha-vortex` si algún juego lo tiene.
