# Save Room

**Toda tu biblioteca de juegos de PC en un solo lugar**: lo que tenés en Steam, Epic, GOG y Xbox / Microsoft Store, con sus horas,
tus partidas respaldadas, los mods, la música de tus juegos y tus fondos animados. Es una app de Windows que corre entera en tu PC:
no pide cuenta ni manda tus datos a ningún lado.

![La pantalla principal: el último juego que jugaste, cuánto ocupa cada uno y tus juegos instalados](docs/capturas/principal.jpg)

**Qué hace**

- **Junta las tiendas.** Encuentra solos los juegos instalados y los que jugaste en cada tienda, aunque ya no estén en la PC, con sus horas y la última vez que los abriste.
- **Cuida tus partidas.** Hace un respaldo antes de jugar y otro al cerrar, y los restaura con un clic.
- **Maneja mods** sin romper nada: prender y apagar con copia de seguridad, compatibilidad por versión en Minecraft, búsqueda en Modrinth y la tienda de Nexus Mods de cualquier juego.
- **NetGaming:** juegos que corren en el navegador, revisados uno por uno y por categoría: porteados (Quake, Halo CE con tu copia, Half-Life, Diablo…), de mesa (Board Game Arena, Chess.com, Lichess, PlayingCards.io), familiares (Codenames, Richup.io) y los tuyos (juegos HTML de un solo archivo que agregás vos). En la app de escritorio se juegan en una ventana de Save Room que solo se mueve por el sitio del juego y frena publicidad, rastreadores y ventanas emergentes; si no, en tu navegador predeterminado (se recomienda Brave).
- **Fusión:** muestra los proyectos que meten un juego adentro de otro (Minecraft en Skyrim, Mario 64 en Garry's Mod…), con lo que te falta comprobado en tu PC y los crossovers que ya hay en Nexus. Abajo, con qué motor está hecho cada juego tuyo.
- **Pone música mientras jugás:** las bandas sonoras que bajaste con Steam, Spotify, YouTube y YouTube Music en un mismo reproductor, con un overlay (Ctrl + Alt + M) para manejarla sin salir del juego y un widget para la Xbox Game Bar (Win + G), que se ve también en pantalla completa.
- **Lleva tu historia:** opiniones con estrellas, el estado de cada juego, "Tus números" por año y un modo histórico con lo que más jugaste.

| La ficha de cada juego | La música |
|---|---|
| ![Ficha de Hollow Knight Silksong: descripción, tu opinión, estado y pestañas de carpetas, partidas, mods y capturas](docs/capturas/ficha.jpg) | ![La música: lo que suena, música local, Spotify / YouTube Music y YouTube](docs/capturas/musica.jpg) |

![El overlay de la música, encima del juego](docs/capturas/overlay.jpg)

**Cómo está hecha:** un servidor local en Python (solo biblioteca estándar, sin dependencias para lo principal), una página en
HTML, CSS y JavaScript sin frameworks, y una ventana propia con [Tauri](https://tauri.app) (Rust + WebView2). Un instalador NSIS
se arma y se publica solo con GitHub Actions en cada cambio, y la app se actualiza desde adentro.

> Antes se llamaba *Gestor de biblioteca* (y antes *Administrador de juegos*): la carpeta del proyecto conserva ese nombre; el programa es el mismo.

## Descargar (Windows)

La forma más fácil: bajá el instalador (`Save.Room_..._x64-setup.exe`) de la [última versión](https://github.com/Magu110/gestor-de-biblioteca/releases/latest) y abrilo.

- Se instala solo para tu usuario, sin pedir permisos de administrador, y trae su propio Python: no hace falta instalar nada más.
- Windows puede avisar que es una app no reconocida, porque el instalador no está firmado: *Más información* → *Ejecutar de todas formas*.
- Tus datos (catálogo, opiniones, ajustes) van a `%APPDATA%\Save Room`, y los respaldos de partidas a `Documentos\Save Room\Respaldos`.
- Se desinstala desde *Configuración → Aplicaciones*, como cualquier programa.

Es la primera versión publicada y se probó en una sola PC: si algo no anda, avisá en *Issues*.

Para correrla desde el código, seguí leyendo.

## Requisitos

| Sistema | Qué hace falta |
|---|---|
| **Windows 10/11** | Python 3.12 o más nuevo (de python.org o la Microsoft Store). Brave o Edge (Edge ya viene con Windows). |
| **Linux** | Python 3.10 o más nuevo (`python3`, ya viene en Ubuntu 22.04 y casi todas las distros). Desde el código, además, cualquier navegador. |
| Opcional | `ffmpeg` para las vistas previas de fondos en video. Node 24 solo para correr las pruebas. |

No hay que instalar paquetes de Python.

## Instalar y abrir

**Windows**

1. Cloná o copiá la carpeta donde quieras.
2. Doble clic en `iniciar.cmd`. Se abre la ventana con la página.
3. Para tener accesos directos (escritorio y menú Inicio): clic derecho en `instalar-accesos.ps1` → *Ejecutar con PowerShell*.
4. Si usás Brave, podés instalar la página como app (menú → *Instalar*): así tiene su propia barra de título.

**Windows, como programa propio (recomendado)**

La carpeta `src-tauri` arma la app en su propia ventana, sin navegador ni barra de Windows: el encabezado hace de barra.
Usa WebView2, que ya viene con Windows, y pesa unos 8 MB.

1. Instalá [Rust](https://rustup.rs) y las *Build Tools* de Visual Studio, con la parte de C++.
2. En `src-tauri`: `cargo build --release`. La primera vez tarda unos minutos.
3. Corré `instalar-accesos.ps1`: si encuentra `src-tauri\target\release\save-room.exe`, los accesos directos abren ese programa.
   El programa prende solo el servidor de Python y lo apaga al cerrarse.
4. Para armar el instalador: `armar-instalador.ps1` (necesita además Node, por `npx`). Copia solo el código que está en git,
   le suma un Python portable y deja el `-setup.exe` en `src-tauri\target\release\bundle\nsis`.

**Linux, como programa propio**

Cada versión publicada en *Releases* trae, además del instalador de Windows, un `.deb` (Ubuntu, Debian, Mint, Pop!_OS…)
y una AppImage (cualquier distro: `chmod +x` y doble clic). Es la misma ventana que en Windows; usa el `python3` del sistema.
Para armarlos vos: `./armar-linux.sh` (necesita Rust, Node y las librerías de Tauri; la lista está al principio del script).
Instalada, guarda tus datos en `~/.local/share/Save Room`.

**Linux, desde el código**

```
chmod +x iniciar.sh
./iniciar.sh
```

Abre la página en el navegador predeterminado. Para tenerlo en el menú de aplicaciones, copiá `gestor-de-biblioteca.desktop`
a `~/.local/share/applications/` y cambiá `/RUTA` por la carpeta del proyecto.

En los dos sistemas la página queda en `http://127.0.0.1:47820/`, solo accesible desde tu PC.
Al cerrar la ventana, el servidor se apaga solo al rato.

### Qué anda en Linux

Se probó en Ubuntu 22.04 (Python 3.10) dentro de un contenedor, con una biblioteca de Steam de prueba; todavía no en una PC
con juegos de verdad, así que cualquier cosa que no ande, avisá en *Issues*.

- Anda: la página y la ventana propia, la biblioteca de Steam (la normal, la de `~/.local/share/Steam` y la de Flatpak),
  la música local, YouTube y Spotify, los mods, los respaldos y las sesiones de juego.
- **Juegos de Windows con Proton:** Steam les arma un Windows de mentira por juego
  (`steamapps/compatdata/<número>/pfx`). Save Room busca ahí sus partidas (Documentos, Saved Games, AppData), así que se
  respaldan y se restauran igual que en Windows.
- Actualizar: avisa de las versiones nuevas. Con la AppImage, la nueva reemplaza a la vieja; con el `.deb`, lo abre el
  instalador de programas del sistema. Para desinstalar: `sudo apt remove save-room` o borrar la AppImage.
- No anda: **Wallpaper Engine**, Xbox/Microsoft Store, Epic y GOG (sus launchers son de Windows; Heroic todavía no se lee),
  los fondos de NVIDIA, la supercarpeta de accesos directos y la ventana de Brave con barra propia.
- El widget de la Game Bar es de Windows. El overlay de la música y los atajos Ctrl+Alt+J / Ctrl+Alt+M dependen del
  escritorio: en X11 andan; en Wayland los atajos globales pueden no responder.

## Tus datos

Todo lo personal queda en la carpeta del proyecto y **no se sube al repositorio** (está en `.gitignore`):

| Archivo o carpeta | Qué guarda |
|---|---|
| `ajustes.json` | Números que podés cambiar a mano (ver más abajo). Si no existe, se crea solo con los valores iniciales. `ajustes.ejemplo.json` muestra el formato. |
| `catalogo.json` | Juegos agregados o corregidos a mano, carpetas de partidas, cómo se abre cada uno. |
| `opiniones.json` | Tus opiniones y estrellas. |
| `estados.json` | El estado de cada juego: para jugar, en curso, terminado o lo dejaste. |
| `horas-extra.json` | Horas leídas de partidas de juegos que no pasan por Steam. |
| `datos/sesiones.json` | Las sesiones de juego que anotó Save Room (cuándo empezó y terminó cada una). |
| `datos/` | La sesión de Spotify, el registro del servidor (`datos/servidor.log`) y estado de la ventana. |
| `cache/` | Portadas, vistas previas y lo que se puede volver a generar. |

Con el instalador, esos mismos archivos van a `%APPDATA%\Save Room` (en Linux, a `~/.local/share/Save Room`).

Si vas a compartir la carpeta, no compartas esos archivos.

## Pruebas

Desde la carpeta del proyecto (necesita Node 24 y, en Windows, Edge):

```
node pruebas/correr.mjs                # compara el código de hoy contra la línea base: dice OK o FALLA
node pruebas/correr.mjs --linea-base   # vuelve a sacar la línea base
```

Usan tu biblioteca real, solo para leer: no lanzan juegos, no tocan mods, fondos ni Spotify. Detalle en `pruebas/LEEME_PRUEBAS.md`.

En GitHub (`.github/workflows/pruebas.yml`) se revisa en Windows y Linux que el código compile, la sintaxis de la página y las pruebas
que no necesitan juegos instalados.

Para programarlo: `DESARROLLO.md` (cómo está armado e historial de cambios).

---

# Guía de uso

## Cómo se abre

Doble clic en el acceso directo **Save Room**. Si compilaste la app (`src-tauri`), se abre en su propia ventana; si no, en una ventana de Brave (o Edge) con la página. También sirve `iniciar.cmd`.

- No hace falta internet. Las portadas salen de las que Steam ya tiene guardadas en tu PC.
- Funciona solo en esta PC: nadie más puede entrar.
- Al cerrar la ventana, el programa se apaga solo al rato. No queda nada abierto.

## Qué se ve

- **Arriba:** van pasando lo último que jugaste y los juegos que más jugás o venís jugando seguido, con botón para jugar. Los puntitos de arriba sirven para elegir uno. Si dejás el mouse encima, se queda quieto.
- **La barra del disco:** cuánto ocupa cada juego y cuánto espacio queda libre. Si tenés juegos en más de un disco (Steam, Xbox, Epic o GOG en D:, por ejemplo), sale una barra por disco. Las unidades de la nube, como Google Drive, no se leen.
- **Instalados:** las portadas ordenadas por la última vez que jugaste. Las que dicen **Mods** tienen mods puestos.
- **Para jugar:** los que marcaste en su ficha (estado *Para jugar*), justo después de Instalados, con una fila y **Ver más**.
- **Desinstalados, con datos guardados en la PC:** juegos que ya no están pero dejaron partidas o datos guardados. Si los volvés a instalar, los encuentran solos. Se ve una fila; abajo, **Ver más** suma otra y después quedan **Ver menos** y **Ver todo**. Cada uno dice de qué tienda es. Algunos dicen *Quedan restos*: son archivos que quedaron de la instalación y se pueden borrar a mano.
- **Jugaste en:** lo que tenés en cada tienda sin instalar, ordenado por horas. La pastilla con el logo cambia de tienda: **Steam** (lo que jugaste), **Epic Games** (toda tu biblioteca, con las horas del launcher de Epic), **Xbox** y **GOG**. Se acuerda de la última que elegiste. Instalar un juego de Epic abre la ventana de instalar del launcher.
- **Agregar un juego:** el **+** chico al lado de *Capturas* (o Ctrl+K, "agregar"). Para un port, un emulador o un juego que no es de ninguna tienda: elegís el `.exe`, le ponés nombre y, si querés, una portada. Aparece como instalado, **Jugar** abre ese `.exe` y se le cuentan las horas. No mueve ni copia nada.
- **Tirar desde arriba de todo:** estando arriba de todo, seguí subiendo con la ruedita o con dos dedos en el touchpad. Un tirón corto **actualiza la lista** (busca juegos, partidas, mods y capturas nuevas); un tirón largo prende o apaga el **modo histórico**.
- **Modo histórico:** también se prende tocando el título **Save Room**. Arriba van pasando, mezclados y con un fundido lento, los juegos que mejor valoraste y tus 25 con más horas, con un contador para moverte entre ellos. Mientras está activo, debajo del título dice *Histórico* y los colores corren por las letras.
- **Tus números:** aparece con el modo histórico. **Ver historia** despliega tus horas en total, lo que más jugaste y lo que hace mucho no tocás; con el cuadrito de la izquierda (Total, 2026, 2025…), que se despliega de costado, se ve cada año que se puede reconstruir, a partir de los logros de Steam (con su fecha), tus capturas y la última vez que jugaste cada juego. Las horas de cada mes salen de todas las tiendas (Steam, Epic, GOG y lo que Save Room cuenta), pero solo desde el 16 de diciembre de 2026: ninguna tienda guarda cuándo jugaste cada hora, así que Save Room anota un resumen por día desde entonces.
- Tocar tu opinión en la portada grande abre la ficha del juego en la pestaña *Opinión*.
- Los juegos que no están instalados tienen un botón azul **Instalar**. Si son de Steam, abre su ventana de instalar. Si no se sabe de qué tienda son (como Lies of P), te pregunta: Steam, Microsoft Store o Xbox, Epic o GOG. Podés hacer que se acuerde para la próxima.
- **Desinstalar:** en la ficha, pestaña *Configuración*, está el botón rojo **Desinstalar**, solo para los juegos instalados. Si el juego tiene mods dentro de su carpeta, como GTA, primero los copia a la carpeta de respaldos (`Respaldos\Mods`), así se conservan. Después abre la ventana de Steam o de Windows, que te pregunta antes de borrar.
- **Música de tus juegos:** arriba, al lado del buscador, está el **disquito**. Si no suena nada está apagado y quieto; si suena, gira con la tapa del disco en el centro. Al tocarlo se abre la música como una ficha: las bandas sonoras que instalaste con Steam (como la de Silksong), sus temas, MP3 o FLAC, y el enlace al juego. El reproductor queda abajo y sigue sonando mientras navegás. Tocando la tapa o el nombre se abre la música. Tiene orden al azar, y se puede **minimizar** en un disco que gira abajo a la izquierda (tocalo y vuelve la barra) u **ocultar**: ahí queda solo el disquito de arriba. Si tocás afuera de la barra o te desplazás, se minimiza sola. El disco se lleva a cualquier lado arrastrándolo, sin esperar; si lo soltás cerca de la esquina, vuelve a la esquina. Un tirón brusco no lo mueve, hace un gesto y el disco vuelve a su lugar: hacia la derecha pasa al siguiente, hacia la izquierda vuelve atrás, hacia arriba abre la música y hacia abajo oculta el disco. Tiene que ser de verdad brusco (soltando en pleno movimiento); un arrastre normal, aunque sea ligero, solo lo cambia de lugar. Para parar la música del todo está el botón rojo **Parar la música** en la ficha de música, donde los temas se ven como lista con su duración y el total del disco. La ficha de música arranca con lo que está sonando y tres tarjetas: **Música local** (las bandas sonoras de Steam, las que tenés en tu cuenta para bajar con un botón y los audios de tu carpeta Música), **Spotify** y **YouTube**, que por ahora abren la búsqueda. Si dejás el mouse un rato sobre el disco de la esquina, o lo mantenés apretado sin moverlo, salen "Ir a la música" y "Sacar el disco". En la ficha de cada juego, la fila *Música* lleva a su banda sonora y la busca en Spotify o YouTube. **Toques en el disco de la esquina:** 1 muestra la barra, 2 pausa o sigue, 3 vuelve atrás (si el tema va por más de 4 segundos, lo empieza de nuevo) y 4 pasa al siguiente. El disquito de arriba cuenta los toques igual, pero ahí un toque abre o cierra la música. El disquito de arriba no se mueve, así que ahí alcanza con un tirón tranquilo (sin necesidad de que sea brusco): derecha pasa al siguiente, izquierda vuelve atrás y abajo vuelve a mostrar el disco flotante si estaba oculto. Con el touchpad, deslizar dos dedos encima de cualquiera de los dos discos pasa al siguiente (hacia la derecha) o vuelve atrás (hacia la izquierda): una deslizada es un solo salto, aunque sea larga. Con el mouse encima, el disco (y el disquito de arriba) muestran un botoncito rojo con un cuadrado que para la música y la saca. Si dejás el mouse un rato sobre el disco, salen alrededor unas esferitas con íconos: en el de la esquina, ir a la música, sacar el disco y descartar; en el de arriba, poner el disco en la esquina, mostrar la barra y descartar. Con una ficha abierta, el disco de la esquina se corre al costado y se puede seguir usando; si la ventana es angosta, se esconde hasta que cierres la ficha. **Al abrir el administrador (o con F5)** suenan al azar, en MP3, los temas que marcaste. Se marcan con el amanecer al lado de cada tema en la lista de un disco, y pueden ser de varios discos. Arriba de esa columna, el amanecer muestra cuántos hay marcados: tocándolo se marcan todos, y tocándolo de nuevo vuelve a como estaba. Todos los marcados se ven juntos en la tarjeta **Lista de fondo**, debajo de las tres fuentes. Cada disco tiene un solo botón de play con dos llaves al costado: **al azar** y **solo los del amanecer**. Si el disco ya suena de esa forma, el botón muestra pausa. El disquito de arriba está siempre. El **disco flotante** es un estado que se prende o se apaga con el botón de arriba a la derecha de la ficha de música (o con las esferitas), y parar la música no lo cambia. Con el flotante prendido, al abrir la música desde el disquito de arriba el disco queda al costado. Arriba de la ficha de música, lo que suena muestra el disco y al lado *desde Música local* (o *desde Lista de fondo*), que lleva a esa fuente. En el espacio libre a la derecha hay una onda suave que se mueve mientras suena: con volumen bajo es fina y tenue, con volumen alto se nota más, y en pausa queda plana. Debajo de los botones está la barra del tema, con el tiempo que va y lo que dura: tocándola o arrastrándola se adelanta o se retrocede. Pegado al borde derecho está el volumen, una línea vertical que se desliza. Si parás la música, arriba de la ficha queda lo último que sonó y de dónde venía, con un play para retomarlo. La flechita de volver lleva al paso anterior; si entraste desde la ficha de un juego, vuelve a esa ficha. Parar la música es siempre el mismo botón rojo con un cuadrado, en la ficha, en las esferitas y sobre los discos. La primera vez vienen marcados Choral Chambers, Bilewater, Mount Fay, Lost Verdania, Fleatopia, Silksong y Sister of the Void. Si el navegador no deja sonar sin un toque, arranca con el primer toque o tecla. Cada vez que cambia el tema, arriba aparece un rato "Reproduciendo *tema* de *artista*". Las teclas de música del teclado andan aunque la ventana no esté al frente. Tiene volumen propio, que se recuerda, y responde a las teclas de música del teclado.
- **Videos de YouTube:** mientras suena un video, la barra de abajo es una ventanita con el video y los mismos controles. Al desplazarte o tocar otra cosa se achica hasta el disco flotante, y un toque al disco la vuelve a abrir. Con la **chinche** queda fija; si abrís la ficha de un juego, se corre al margen libre de la izquierda.
- **Cerrar:** en la app propia, la X deja Save Room junto al reloj; **dos toques** en la X lo cierran del todo.
- **Ocultar un juego:** en su ficha, pestaña *Configuración*, botón **Ocultar juego**. No borra nada. Los ocultos van al estante *Ocultos*, al final de la página, y desde su ficha se vuelven a mostrar.
- **Sin conexión:** Save Room se fija si hay internet de verdad (no alcanza con que el wifi esté prendido) y lo vuelve a mirar cada minuto. Sin internet queda en gris todo lo que lo necesita: YouTube, Spotify, Modrinth, los botones **Instalar** y los juegos que **solo se juegan en línea**, que además llevan el sello *Solo en línea*. Los de Steam se reconocen solos por sus categorías de la tienda (sin un jugador ni juego local); los demás se marcan en el catálogo con `"soloEnLinea": true`. Al tocar **Jugar** sin conexión, Save Room abre el juego igual y te dice cómo es el modo sin conexión de su tienda. Cuando vuelve internet, avisa y pone todo al día solo.
- **Sesiones de juego:** mientras Save Room está abierto (también minimizado junto al reloj), cada 30 segundos se fija si hay un juego corriendo, venga de la tienda que venga, y anota cuándo empezó y cuándo terminó. Así cuenta horas también para los juegos de Xbox, Epic, GOG y los sueltos. Su tapa muestra **Jugando** mientras tanto.
- **Mientras jugás:** el fondo animado de Wallpaper Engine se pausa, así el juego tiene la placa de video para él solo, y vuelve cuando lo cerrás (si lo habías pausado vos, no se toca). Al cerrar el juego se hace un respaldo de sus partidas, y se guardan los últimos 10 respaldos automáticos de cada juego.
- **Copia en Google Drive:** con Google Drive para computadoras instalado, en **?** → *Ver más* → *Copia en Google Drive* se prende una copia de cada respaldo de partidas en `Mi unidad\Save Room\Respaldos`, que Drive sube solo. Al prenderla copia también los que ya había. Los respaldos de mods no se copian, porque pueden pesar mucho.
- **Actualizar:** si Steam tiene una actualización pendiente o a medias de un juego, su tapa dice **Actualizar** y la ficha tiene un botón que abre las Descargas de Steam.
- **Liberar espacio:** debajo de la barra del disco. Muestra lo que se puede mandar a la Papelera, con su peso: restos de juegos desinstalados, la caché de shaders de Steam (se vuelve a armar sola), temporales de descargas que ya terminaron, respaldos automáticos viejos y videos de más de 300 MB. Nada se borra sin preguntar.
- **Actualizaciones:** el botón de las flechitas en redondo, arriba a la derecha. Tocarlo también vuelve a buscar tus juegos (lo mismo que tirar la página para abajo desde arriba). Con internet, Save Room se fija en GitHub cada tanto (o con **Buscar ahora**) si salió una versión más nueva: el botón lleva un puntito, avisa una vez y el panel muestra lo que trae cada versión. En la versión instalada, **Actualizar ahora** la baja, la instala sola y vuelve a abrir Save Room; en la copia del código, se pone al día con git.
- **App de NVIDIA:** si está instalada, se usa la última vez que abriste cada juego según NVIDIA (también los que no son de Steam), y sus capturas y videos (`Videos\NVIDIA\<juego>`) aparecen en la pestaña *Capturas*.
- **Con joystick:** conectá un control de Xbox, PlayStation u otro. La cruz o la palanca izquierda mueven el marco, **A** elige, **B** vuelve, **Y** juega (con una ficha abierta), **Start** busca, **LB/RB** cambian de pestaña en la ficha, **Select** prende o apaga el modo TV y la palanca derecha desplaza.
- **Bienvenida:** la primera vez, un panel corto con lo que encontró en tu compu y lo básico, con **Omitir** bien a la vista. El botón **?** de arriba (o la tecla `?`) lo vuelve a abrir completo: dónde guarda cada cosa, los atajos y tus datos.
- **Al cerrar un juego:** un aviso dice cuánto jugaste, si se respaldó la partida y cuántas horas llevás. Si Jugar había pausado la música, vuelve a sonar recién cuando el juego se cierra (no al pasar a Save Room con Alt + Tab).
- **Sin cargador:** al tocar Jugar con la notebook a batería, el aviso lo dice con el porcentaje.
- **Buscador rápido:** **Ctrl + K** abre una lista para buscar juegos (abrir su ficha o jugar) y acciones: sortear un juego, liberar espacio, la galería, la música, el modo TV, exportar tus datos y más.
- **¿A qué juego?:** junto a los filtros. Sortea un juego de tu biblioteca, instalado o no (los no instalados traen el botón Instalar), con más chances para los que marcaste *Para jugar* o *En curso*, los instalados y los que no tocás hace rato. Sin conexión, solo los instalados. *Otro* sortea de nuevo.
- **Estado de cada juego:** en la ficha, debajo de Jugar: **Para jugar**, **En curso**, **Terminado** o **Lo dejé** (otro toque lo saca). Los marcados *Para jugar* tienen su estante arriba de Instalados, y si jugás uno más de 10 minutos pasa solo a *En curso*.
- **Filtros:** además de los botones (Instalados, Todos, Con mods, Sin jugar hace mucho) y el orden, se puede elegir **Tienda** y **Estado**.
- **Galería:** el botón **Capturas**, junto a los filtros, junta las capturas de todos tus juegos, por mes. Un toque la abre en grande.
- **Modo TV:** desde Ctrl + K o con Select del joystick. Todo más grande y a pantalla completa, para usarlo desde el sillón.
- **¿Cuánto dura?:** en la ficha, abre la búsqueda del juego en HowLongToBeat.
- **Liberar espacio** también sugiere los juegos de más de 5 GB que no abrís hace más de 4 meses, con un botón para ir a desinstalarlos desde su ficha (con su tienda: las partidas se quedan).
- **Reproductores stream (Spotify o YouTube Music):** en Música, la tarjeta *Reproductores stream*. Adentro, el interruptor a la izquierda del logo cambia entre **Spotify** y **YouTube Music** (cambia el logo, el color y la búsqueda) y se recuerda. Con YouTube Music, la búsqueda anda sin cuenta; conectando tu cuenta (una vez, pegando los encabezados de music.youtube.com como explica la pantalla) aparecen tus listas, *Me gusta*, álbumes y lo último que escuchaste. Suena con el reproductor de YouTube. Usa [ytmusicapi](https://github.com/sigma67/ytmusicapi), que no es oficial: si Google cambia algo, puede dejar de andar hasta que se actualice. En la copia del código hace falta instalarla una vez: `python -m pip install --target app/vendor -r requirements.txt` (el instalador ya la trae).
- **Tus datos a otra PC:** en la ayuda (**?** → Ver más) o con Ctrl + K, **Exportar mis datos** arma un .zip con tus estrellas, opiniones, estados, horas, ajustes y catálogo en la carpeta de respaldos (`Datos de Save Room`). **Importar datos** lo carga en otra PC; antes guarda un .zip con lo que había.
- Tecla `/`: buscar un juego.

## La ficha de cada juego

Hacé clic en una portada.

| Pestaña | Qué tiene |
|---|---|
| **Carpetas** | Todas las carpetas del juego. Botones para copiar la ruta o abrirla en el Explorador. |
| **Partidas** | Dónde están las partidas, el botón **Hacer respaldo ahora** y la lista de respaldos para restaurar. |
| **Mods** | Dónde están los mods y dónde se ponen los nuevos, aunque la carpeta todavía no exista. Un interruptor para activar o desactivar cada uno. Para instalar uno, se arrastra el archivo a la zona punteada. |
| **Capturas** | 5 capturas del juego elegidas al azar, en calidad original: cada vez que abrís la ficha salen otras, y *Mostrar otras* las cambia. Tocá una para verla en grande: con la rueda del mouse, pellizcando el touchpad o con doble clic hacés zoom, arrastrando te movés, con las flechas pasás a la siguiente, y otro toque o Esc la cierra. El botón de abajo abre la carpeta con todas. Abajo están los videos del juego: tocá uno para verlo. Esta pestaña solo aparece si el juego tiene capturas o videos. |
| **Opinión** | Lo que pensás del juego y tus estrellas, de 0 a 7. Con el lapicito de abajo a la izquierda la escribís o la cambiás. Tocá una estrella para calificar, y la misma estrella otra vez para sacarla. **Ctrl+Enter** guarda y **Esc** cancela. |
| **Logs** | Todo lo que hizo el administrador con ese juego: respaldos, mods, cambios de configuración. |
| **Configuración** | Lo que podés cambiar de ese juego. Cómo se abre: un `.exe` propio, sin pasar por Steam. De qué tienda es, si no está instalado. Elegir una captura como fondo o portada. Agregar o quitar carpetas de partidas (quitarla de la lista no borra nada). Ocultar y desinstalar. Todo queda anotado en `catalogo.json`. |

### Mods

- **Desactivar** un mod lo mueve a la carpeta de desactivados del mismo juego. Antes se guarda una copia `.zip`. Al lado aparece **Deshacer** por unos segundos.
- **Nunca se borra un mod.**
- **Mods bajados de la página:** al tocar **Ver en Nexus**, Save Room mira tu carpeta de Descargas durante una hora. Cuando termina de bajar un `.zip`, `.7z` o `.rar`, aparece un aviso con **Instalar**: muestra a dónde va cada cosa (en Skyrim, Fallout y compañía: lo de `Data` a `Data` y los `.exe`/`.dll` del lanzador a la carpeta del juego) y lo copia sin pisar nada. Si un archivo ya existe, no instala nada y te avisa. Los mods con instalador de opciones (FOMOD) se dejan para Vortex o Mod Organizer. También podés soltar el comprimido tal cual en la zona punteada.
- **Con Vortex (opcional):** si tenés Vortex instalado y ya administra un juego, Save Room lo detecta solo. En ese juego no mueve los mods (los muestra, con *De Vortex* en los que puso Vortex), la pestaña Mods trae **Mods de Vortex** (cada mod con su versión, cuándo se bajó, cuándo se instaló, si está activo, su página de Nexus y dónde quedó el archivo) y **Administrar en Vortex**, **Jugar** ofrece *Con Vortex*, y Ver en Nexus te recuerda bajar con «Mod Manager Download». Sin Vortex, todo sigue igual.
- **Jugar con mods:** si el juego tiene mods, **Jugar** pregunta desde dónde abrirlo: el lanzador de mods (por ejemplo `skse64_loader.exe`), el ejecutable del juego o su tienda (Steam, Xbox, Epic). Con *No volver a preguntar* se acuerda (`abrir_con` en el catálogo); Shift + clic en Jugar vuelve a preguntar.
- **GTA San Andreas:** `modloader.asi`, `CLEO.asi` y `cleo_redux.asi` no se pueden apagar, porque sin ellos no anda ningún mod. Lo que guardaste a mano en `_mods_desactivados` aparece como *Guardados a mano*: se puede ver y abrir, pero no se mueve solo, porque no se sabe de qué carpeta salió.
- **Minecraft:** arriba se elige **Mods**, **Shaders** o **Recursos**, y las listas van de a 6 (*Ver 6 más*). **Bajar más de Modrinth** se despliega con lo que todavía no tenés, ordenado por descargas, valoración o novedad y filtrado por categoría; **Abrir en Modrinth** abre la tienda y copia la ruta de la carpeta, para soltar ahí lo que bajes. Cada mod muestra su nombre, su versión y si **sirve** para la versión que elijas arriba (por ejemplo 26.2). También avisa si un mod está **repetido**, porque así Minecraft no arranca. Los desactivados van a `corregir_mods`.

- **Cualquier otro juego:** abajo está **Bajar mods de Nexus**: los mods de ese juego en Nexus Mods, ordenados por votos, bajadas o novedad, con buscador. Arriba se ve el motor detectado (Unity, Unreal, Bethesda, Source…), si es de 32 o 64 bits, si tiene anti-trampas y las herramientas para modearlo (BepInEx, UE4SS, SKSE…). Bajar de Nexus pide tu cuenta: **Ver en Nexus** abre el mod en el navegador y después se suelta en la zona punteada. Si Nexus no encuentra el juego por su nombre, se anota `"nexus": "<nombre en la dirección de Nexus>"` en el catálogo. Debajo, **Dónde hay mods para…** lleva al sitio conocido de ese motor o cargador de mods, ya buscando el juego: Thunderstore (BepInEx, Unity), GameBanana (Source, GameMaker, Godot), mod.io (Unreal), GTA5-Mods y GTAinside (los GTA), Paradox Mods, Doomworld (Doom y Quake) y ModDB.

### Fusión

El botón de las dos tapas con el rayo, arriba.

- **Las fusiones:** proyectos que meten un juego adentro de otro (salen de `app/fusiones.json`, armada a partir de [universal-modder](https://github.com/rehan-remade/universal-modder)). Cada uno dice su nivel de integración (de 1, contenido portado, a 5, el motor entero) y tilda solo lo que Save Room puede comprobar: si tenés el juego, de qué tienda, si está el Script Extender o Fabric. Con un video y los crossovers que ya hay en Nexus.
- **¿Con qué motor está hecho cada juego?:** al pie, desplegable. Tus juegos instalados agrupados por motor, con qué se suele poder pasar entre ellos. Los que tienen anti-trampas quedan en gris.

### NetGaming

El botón de la nube con el joystick. Juegos que corren en el navegador, revisados uno por uno (sin publicidad y sin copias de juegos ajenos; la lista y lo descartado están en `app/navegador.json`). Cada tarjeta dice si es gratis, una demo oficial, si pide tu copia o si es de fans, y si lo tenés en tu biblioteca. **Jugar** lo abre en una ventana de Save Room (en la app de escritorio) o en tu navegador; el botón de la flechita lo abre siempre en tu navegador predeterminado. Para eso se recomienda Brave, que frena publicidad y rastreadores. En la ficha de un juego que tiene versión web aparece la línea *También se juega en NetGaming*.

**Categorías (23/12):** arriba, las pestañas *Todos*, *Porteados*, *De mesa*, *Familiares* y *Tuyos*. En *Tuyos*, **Agregar un juego HTML** suma un juego de un solo archivo (.html con todo adentro, hasta 40 MB), como los de preguntas para jugar en la tele; si el juego carga sus preguntas o imágenes desde un archivo aparte, se lo das adentro del juego. Quedan solo en tu compu y no se pueden conectar a ningún lado; el tachito los manda a la Papelera.

**La ventana de NetGaming (23/12)** es un navegador con candado, para que no haga falta Brave: solo se mueve por el sitio de cada juego (un enlace o una redirección a otro sitio no se abre y arriba aparece *Save Room no abrió…*), no abre ventanas emergentes, no baja archivos de internet, guarda sus cookies aparte de Save Room y, en Windows, frena las redes de publicidad y rastreo conocidas y usa la prevención de rastreo estricta de Edge. Chess.com muestra publicidad en la cuenta gratis: ahí se ve el hueco.

- **Tus sitios:** en *Tuyos* podés sumar cualquier sitio de juegos con https (dirección y un nombre opcional). Se abre en la misma ventana con candado: solo ese sitio, sin ventanas emergentes ni descargas, y con la publicidad y los rastreadores cortados. El tacho lo saca de la lista.

### Tu opinión y tus estrellas

- Las **estrellas** se ven en la tapa del juego, en columna arriba a la derecha, solo las que marcaste. También aparecen arriba en la ficha.
- Si la opinión es **corta**, también se ve arriba en la ficha, debajo del nombre. Si es larga, solo en la pestaña *Opinión*, para no llenar de texto la ficha. Mientras mirás la pestaña *Opinión*, la de arriba se esconde para no repetirla.
- Si el juego es **lo último que jugaste**, la opinión se ve también en la portada grande de la página.
- Se guardan en `opiniones.json`, en esta carpeta.

### Cambiar números a mano: `ajustes.json`

En esta carpeta está `ajustes.json`. Lo podés abrir con el Bloc de notas y cambiar:

| Ajuste | Qué es | Valor inicial |
|---|---|---|
| `opinionCorta` | Hasta cuántos caracteres una opinión es **corta** y se ve también arriba en la ficha | 140 |
| `estrellas` | Cuántas estrellas tiene la calificación | 7 |
| `capturasVistaPrevia` | Cuántas capturas se muestran en la pestaña *Capturas* | 5 |
| `cuentaSteam` | De qué cuenta de Steam salen las horas y las fechas. Así no se mezclan los juegos de otras personas de la familia de Steam que usaron esta PC. Con 0, usa la que tiene la sesión iniciada | 0 |
| `respaldoAntesDeJugarDias` | Al tocar **Jugar**, si el último respaldo de las partidas tiene más de estos días, se hace uno antes de abrir. 9999 lo apaga | 7 |
| `respaldoAlCerrarMinutos` | Al cerrar un juego después de jugar al menos estos minutos, se hace un respaldo de sus partidas. 9999 lo apaga | 5 |
| `respaldosAutomaticos` | Cuántos respaldos automáticos (antes de jugar y al cerrar) se guardan por juego; los más viejos van a la Papelera. Los que hacés a mano no se borran nunca | 5 |
| `respaldoModo` | Cuándo se respaldan solas las partidas. 4 = uno solo: cada vez que cerrás un juego se pisa el mismo respaldo. 1 = moderado: al cerrar, como mucho uno por día y por juego. 2 = cada vez que cerrás un juego. 3 = apagado (solo a mano). Salvo apagado, no se respalda si la partida no cambió desde el último respaldo, ni si pesa más de 500 MB (te avisa una vez). También se elige en Configuración | 1 |

Guardá el archivo y recargá la página con F5. Si el archivo se rompe, borralo: se vuelve a crear con los valores iniciales.

### Respaldos de partidas

- Van a la carpeta de respaldos: `Documentos\Save Room\Respaldos`. Las partidas, en `Partidas\<juego>\`, un `.zip` por fecha.
  (En la PC donde nació Save Room, si existe la carpeta `MaguFiles`, la de respaldos es `MaguFiles\Juegos\Respaldos`.)
- **Restaurar** primero guarda otra copia de cómo están las partidas ahora, por si te arrepentís. Cerrá el juego antes de restaurar.
- Borrar un respaldo lo manda a la **Papelera**: se puede recuperar.
- Todo queda anotado en `Registro de cambios.csv`, en la misma carpeta de respaldos.

## Sumar o corregir un juego

Las carpetas que claramente son partidas (tienen archivos de guardado y pesan poco) se suman solas y te avisa cuáles. Las dudosas aparecen en una tarjeta chica: **Sumar todas**, **Ninguna** o **Ahora no** (vuelve en 7 días), y *Revisar una por una* si querés elegir.

Los juegos instalados de Steam, Xbox, GOG y Epic aparecen solos, y también tu biblioteca de Epic (con el launcher nuevo). Los que no son de ninguna tienda se suman con **Agregar un juego**. Si un juego no muestra sus partidas o sus mods, se agregan en `catalogo.json`, en esta carpeta. Las abreviaturas están explicadas al principio del archivo.

**Juegos con mods que Steam podría romper** (como GTA San Andreas): en su entrada del catálogo, `"abrirDirecto": "{INST}/gta-sa.exe"` hace que **Jugar** abra ese `.exe` directo, igual que un acceso directo, sin pasar por Steam. Así Steam no lo actualiza y no pisa los mods. Steam no cuenta esas horas, pero el administrador las lee de tus partidas (en GTA SA y en los de Bethesda).

**Juegos que solo se juegan en línea:** `"soloEnLinea": true` lo marca (sin internet queda en gris) y `"soloEnLinea": false` le saca la marca si la detección de Steam se equivoca.

Si la página encuentra una carpeta con el nombre de un juego, te pregunta **¿Estas carpetas son partidas?** y la anota sola.

Si usás una carpeta de accesos por juego (`MaguFiles\Juegos`, armada con el script de iconos del autor), se pone al día sola: cada vez que abrís Save Room o actualizás la lista (tirando desde arriba), se fija si instalaste o desinstalaste algo y, si hace falta, rehace la carpeta y te avisa qué cambió.

## Si algo falla

| Problema | Qué hacer |
|---|---|
| El acceso directo no abre nada | Correr `instalar-accesos.ps1` (clic derecho → *Ejecutar con PowerShell*). Rehace los accesos con el Python que esté instalado. |
| "Recargá la página (F5)" | El programa se reinició: apretá F5. |
| "Un archivo está en uso" | Cerrá el juego o su launcher y probá de nuevo. |
| "Windows no dejó escribir" | Pasa con algunos juegos de Xbox. Abrí la carpeta y hacé el cambio a mano. |

Los errores técnicos quedan en `datos\servidor.log`.

## Reglas que respeta

- No mueve las carpetas de instalación, partidas ni mods: los juegos y los launchers las buscan en su ruta exacta.
- No borra archivos de juegos. Lo único que borra son respaldos propios, que van a la Papelera, y siempre pregunta antes.
- Las carpetas nuevas que crea reciben su ícono con `poner-icono.ps1`.

## Widget para la Xbox Game Bar

El overlay de Ctrl + Alt + M no se ve en los juegos en pantalla completa exclusiva. La Game Bar de Windows (Win + G) sí, y por eso está `gamebar/`: un widget chiquito (C++/WinRT) con lo que suena en Save Room, pausa, anterior, siguiente y volumen. Le pregunta a Save Room cada segundo por `127.0.0.1:47820/widget/*`, así que Save Room tiene que estar abierto.

- **Armarlo:** `powershell -ExecutionPolicy Bypass -File gamebar\armar.ps1`. Pide lo mismo que Tauri (Build Tools de C++ y el SDK de Windows); el SDK de la Game Bar se baja solo. Crea un certificado propio en tu usuario y deja `gamebar\obra\SaveRoomGameBar.msix`.
- **Instalarlo:** `powershell -ExecutionPolicy Bypass -File gamebar\instalar.ps1`. Pide permiso de administrador una vez: confía en ese certificado, instala el paquete y le deja hablar con Save Room en la misma PC (las apps de la Store no pueden por defecto).
- **Usarlo:** Win + G → menú de widgets → *Save Room: música*. Se puede fijar para que quede encima del juego.

## Versiones

Cada vez que se sube algo a `main`, GitHub arma el instalador solo (en sus máquinas) y publica una versión nueva en *Releases*, con sus notas. El número es **A.B.C**. Cada commit anota lo que trae, en el título o en cualquier línea del cuerpo:

| En el commit | Qué es |
|---|---|
| `nuevo: ...` | una función nueva |
| `mejora: ...` | algo sumado a una función que ya existía |
| `arreglo: ...` | un arreglo, o un retoque de diseño |

Con todo lo que se junta desde la versión anterior se decide qué número sube:

| Sube | Cuándo | Ejemplo |
|---|---|---|
| **A** | solo a mano, para un salto grande (*Actions → instalador → Run workflow* → A) | 1.4.2 → **2**.0.0 |
| **B** | alguna función nueva, o algo sumado a lo que ya había | 1.4.2 → 1.**5**.0 |
| **C** | solo arreglos o retoques de diseño | 1.4.2 → 1.4.**3** |

Los commits sin ninguna de esas palabras (documentación, pruebas) no publican nada. El instalador también se puede armar a mano con `armar-instalador.ps1`, o desde *Actions → instalador → Run workflow*, eligiendo A, B o C.

**Actualizar:** desde la 3.0.0, el botón de las flechitas en redondo, arriba a la derecha, abre **Actualizaciones**. Muestra qué versión tenés y lo que trae cada versión nueva, y tiene **Buscar ahora**. Si hay una versión nueva, el botón lleva un puntito y **Actualizar ahora** la baja, la instala sola (sin preguntas) y vuelve a abrir Save Room. Tus datos, juegos y partidas no se tocan. Si tenés una versión anterior a la 3.0.0, bajá el instalador nuevo una vez a mano: se instala encima.

## Licencia

MIT: ver [LICENSE](LICENSE).

### Novedades del 20/12

- **Ficha:** la primera pestaña es **Descripción**: lo que dice Steam del juego, **¿Cuánto dura?**, tu opinión y el estado (Para jugar, En curso, Terminado, Abandonado). Arriba de Jugar se ve el estado solo si elegiste uno, y debajo de la música, de qué tienda es y si está instalado.
- **Filtros:** "Filtros: Todos" se abre en fila con Instalados, Con mods, Tienda y Estado. El **+** para agregar un juego está al lado de Instalados.
- **Imágenes:** el botón de arriba junta Fondos y Capturas en dos pestañas.
- **Pasos a paso:** para ver tu biblioteca de Xbox / Microsoft Store (con OpenXBL, en "Jugaste en" → Xbox) y tus horas por año (con Steam Replay, en Tus números).- **Xbox y Microsoft Store:** con tu clave de OpenXBL (se pega en el paso a paso), "Jugaste en Xbox" muestra lo que jugaste en la app de Xbox, instalado o no, e **Instalar** abre su página en la Store. Xbox no da minutos jugados.
- **Steam Replay:** los años que tengas públicos en Steam suman a Tus números las horas reales de Steam, por mes y por juego.

