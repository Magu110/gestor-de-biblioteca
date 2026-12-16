# Pendientes del Administrador de juegos

Lo que no se llegó a revisar y las ideas para más adelante. Conviene retomarlo con la compu tranquila: la temperatura del SSD ya venía alta (ver la fila *Temperatura* del índice de *Atención del dispositivo*).

## Lo que falta, de lo más liviano a lo más pesado (reordenado el 11/12)

Antes de arrancar algo de la mitad para abajo, contar cuánto pesa y cuánto calienta la PC.

### Orden por consumo de tokens (12/12: quedan pocos tokens en la semana)
De lo que menos gasta a lo que más gasta. El detalle de cada uno está más abajo.
Esta lista también está adentro de la app: el cartelito de obra gris al final de la página abre los pendientes, ordenados por tokens o por calor. Sale de `app\web\pendientes.json`: al terminar algo, sacarlo de los dos lados.
1. **Capturas como fondos:** marcar una captura en el visor y verla en la ventana de fondos (parte del item 11). Poco código, sobre cosas que ya existen.
2. **Skyrim:** no gasta tokens, lo instalás vos (item 10).
3. **Buscador, lo mediano:** que busque música y la lista de resultados.
4. **Más animaciones** (item 5): primero proponer dónde, y después cada una es chica.
5. **Spotify y YouTube, solo YouTube incrustado** (parte del item 12): no pide claves.
6. **Minecraft "Administrar todo"** (item 6).
7. **Minecraft: conjuntos de mods por versión** (item 9).
8. **Horas fuera de Steam** (item 8): hay que investigar cada fuente.
9. **Spotify de verdad** (resto del item 12): inicio de sesión y una app registrada en Spotify.
10. **Mods para cualquier juego** (item 7): un motor por vez.
11. **Wallpaper Engine con su ventana** (resto del item 11).
12. **Copia de los respaldos en Google Drive** (item 14).
13. **Repaso general de fluidez** (item 13): recorre toda la página, es lo que más gasta.
14. **Música sacada de los juegos** (item 15): opcional, calienta.
15. **Modo claro** (item 16): opcional, al final.
- Jackbox queda fuera de la lista: no hay de dónde sacar la fecha.

### Hecho el 15/12, última tanda
- **Barra de la ventana:** la página se puede instalar como app de Brave (`app\web\app.webmanifest`, con *window-controls-overlay*). Instalada, no hay barra de Windows: el encabezado es la barra (se arrastra desde ahí) y minimizar, maximizar y cerrar quedan arriba a la derecha sobre el mismo fondo. Al abrir aparece un aviso con **Instalar** (hasta 3 veces). El acceso directo la abre como app solo (`servidor.app_instalada` lee el acceso "Juegos" que crea Brave) y `instalar-accesos.ps1` toma su identificador para que se agrupe en la barra de tareas. Si la barra de Windows sigue, la flechita ˄ de arriba a la derecha la esconde (se toca una vez). **Falta que lo instales y lo pruebes.**
- **Video de YouTube que quedaba flotando:** cerrar la música tocando afuera no avisaba al video. Arreglado, y además se vigila el panel. La ventana flotante sigue apagada.
- **"Sonando" en la fuente que suena:** Música local, Spotify o YouTube, según de dónde venga.
- **YouTube con su propia forma:** la sección que suena en grande, el título del video y el canal debajo, el volumen acostado junto a los botones, la barra con una marquita por sección (con el mouse encima dice cuál es) y la lista de secciones a la derecha. Las secciones salen de los capítulos del video o de las marcas de tiempo de su descripción (`youtube.capitulos`). Anterior y siguiente van de sección en sección; el nombre de la sección va a la barra de abajo, al anuncio de arriba y a los controles de Windows. En la pestaña YouTube, las secciones van debajo del video.
- **Spotify adentro:** buscar temas, álbumes y listas en la app (también desde las sugerencias y desde el botón Spotify de cada juego); entrar a una lista o álbum y ver sus temas como un disco; tu biblioteca muestra las 5 que escuchaste último, con **Ver todo** y el filtro Todo / Listas / Álbumes; lo último que escuchaste, 5 y **Ver más**. Las listas se leen enteras (hasta 500 temas).
- Probados a mano por vos: música con el teclado y el disco, el pellizco del visor y el acceso directo.

### Hecho el 15/12, después (segunda tanda)
- **Instalar como app:** en la ventana suelta Brave no ofrece instalar, por eso el aviso no salía. Ahora el aviso sale igual (si no está instalada), y **Instalar** abre la página en una ventana común de Brave (`/api/ventana/instalar`, con `?instalar=1`), donde sí se puede. Si ya está instalada pero con la barra de Windows, avisa de la flechita ˄.
- **El video se corría al abrir la música:** se ubicaba una sola vez mientras el panel entraba deslizando. Ahora lo sigue cuadro a cuadro durante la entrada (`seguirHueco`). También se arregló un error que cortaba el refresco de los botones con YouTube sonando (`#ahora-disco` ya no existe en esa tarjeta).
- **Animaciones:** al cambiar de sección se ilumina su marquita en la barra; la sección que suena se va llenando con una línea fina; las tapas de Spotify se inclinan hacia el mouse con brillo; al entrar a una lista, su tapa vuela hasta el disco grande.
- **Encabezado:** el modo claro está al lado de Actualizar, con el mismo peso (dos botones redondos sin borde). El botón de fondos tiene un ícono nuevo: con el mouse encima, el sol sube y las montañas se corren.
- **El amanecer para YouTube y Spotify:** en la tarjeta de lo que suena (video o tema) y en la lista de temas de Spotify. Lo marcado suena al abrir, mezclado con lo de la compu (sin conexión, solo lo de la compu). Se guarda aparte en `localStorage.discosAlba`.
- **Jugar pausa y retoma** también con YouTube y Spotify (probado con YouTube): ya pasaba por el mismo camino que la música local.

### Hecho el 15/12, tercera tanda (Spotify)
- **Sin hueco entre temas:** al poner un tema se le mandan a Spotify también los que siguen (hasta 40, en orden o ya mezclados si está el azar), así pasa solo de uno al otro. La app se entera del cambio y actualiza la tapa, el nombre y la lista. La lista de fondo (que mezcla fuentes) se sigue pidiendo de a un tema.
- **La foto cambia con cada tema** en la tarjeta de lo que suena (con un fundido corto), igual que el fondo difuso.
- **Debajo del título**, el artista y la lista (antes decía "Spotify desde Spotify").
- **Verde de Spotify:** mientras suena Spotify, la tarjeta, la onda, el play, el volumen, la barra de abajo y los discos pasan a verde.
- **Falta probarlo con Spotify de verdad** (el navegador de prueba no tiene el componente de video protegido).

### Hecho el 15/12, cuarta tanda
- **Íconos de Brave:** quedan (Brave no deja ocultarlos). El sol y Actualizar ahora van en la franja de arriba, pegados a los íconos de Brave y a su misma altura (antes quedaban corridos a la izquierda y más abajo). **Falta verlo en la app instalada.**
- **Video = cuadro de película:** mientras suena un video, el disco de arriba y el disco flotante pasan a un cuadro con perforaciones que corren; el video de la ficha queda entre dos tiras de película que se mueven mientras suena.
- **Modo claro/oscuro:** el cambio se abre como un círculo desde el botón del sol.
- **Actualizar:** al terminar muestra un tilde, o "+N" si aparecieron juegos nuevos.
- **Barra del disco:** se llena de izquierda a derecha al abrir, junto con las tapas que se reparten (eso ya existía).
- **Anillo del disco de arriba:** del color de la fuente que suena (violeta local, verde Spotify, rojo YouTube).
- **Modo claro revisado** con un video sonando: se lee bien.


### Hecho el 15/12, quinta tanda
- **Apertura:** la animación del SVG (`app/web/intro.svg` y `intro-claro.svg`, según el modo) sale la primera vez que se abre la app en la sesión (F5 no la repite). Dura 2,2 s, el logo aterriza sobre el del encabezado y se funde con la app. Tocándola se saltea. Los originales quedaron en la carpeta del proyecto.
- **Amanecer en las secciones de YouTube:** al pasar el mouse por una sección aparece el amanecer. Marcada, suena en la lista de fondo desde su comienzo hasta donde empieza la siguiente.
- **Lista de fondo separada** en Música local, YouTube y Spotify.
- **App instalada:** las fichas (música y juegos) arrancan debajo de la franja de Brave y su X va a la izquierda, así no queda apilada con la de la ventana. **Falta verlo en la app.**

### Hecho el 15/12, sexta tanda
- **Botones que a veces no respondían (app instalada):** la franja del encabezado es para arrastrar la ventana, y tomaba los botones de lo que se abre encima (fichas, reproductor, avisos). Ya no.
- **Cinta de película:** sacadas las tiras que se movían al lado del video. Ahora hay un fondo quieto, con dos tiras cruzadas detrás del recuadro.
- **Teclas de música (Fn + F8, F9, F10) con YouTube y Spotify:** mientras suenan, la app toca un audio en silencio para que el navegador le mande las teclas a ella y no al video. Con un video entero, siguiente y anterior van de sección en sección. Con una sección de la lista de fondo, pasan al tema siguiente de la lista. **Falta probarlo con las teclas de verdad.**

### Hecho el 15/12, séptima tanda
- **Anuncio de arriba entre temas:** ahora se cambia con un fundido corto, sin el desenfoque que pesaba, y ya no se repite dos veces con las secciones de YouTube.
- **Cartel rojo "The play() request was interrupted…":** ya no sale. Aparecía cuando se pedía otro tema antes de que arrancara el anterior, y no era un error.
- **Amanecer en Spotify:** también en los temas de la búsqueda y en la tarjeta cuando suena un tema buscado. Cada tema se guarda aparte. En las listas y álbumes ya estaba.
- **Azar de la lista de fondo:** probado con 300 sorteos y es parejo entre fuentes. **Si al abrir la app vuelve a pasar que suena todo lo local primero, avisar.**

### Hecho el 15/12, octava tanda
- **Spotify se rompía al abrir el Workshop desde Fondos:** el link `steam://` hacía creer al reproductor de Spotify que la ventana se cerraba, y se desconectaba (de ahí el "Device not found" y la pausa que no andaba). Ahora los links de Steam se abren sin tocar la página. Además, si Spotify pierde el reproductor, la app se reconecta sola y sigue el tema donde estaba; la pausa anda igual. **Falta probarlo con Spotify de verdad.**
- **YouTube:** debajo de la búsqueda, "Lo último que viste" muestra los últimos 6 videos en recuadros chicos (dos filas de tres).
- **Música que se pausa sola:** solo la pausa Jugar. Lo que pasó con la tienda de Steam era Spotify desconectándose (arreglado arriba).

### Hecho el 15/12, novena tanda
- **Video de YouTube:** ya no se sale de la ficha al bajar; se recorta a lo que se ve de ella.
- **Amanecer en "Lo último que escuchaste" (Spotify).**
- **Bandas sonoras de tus juegos (Spotify y YouTube):** de a 6, por valoración (de entrada) o por horas. Después "Ver 6 más", luego "Ver todos", y al cerrar la ficha vuelve a 6.
- **Títulos de Spotify y YouTube con estilo:** ícono propio (un ecualizador que respira, o un cuadro de película con play), brillo que recorre el texto y una línea de onda o de película abajo.
- **Fondos como ficha al costado**, igual que Música y Juegos.

### Hecho el 15/12, décima tanda
- **Fondo desde una captura daba error de ffmpeg:** las capturas del modo foto miden hasta 12787 × 7192 px. Ahora se achican a 4K como máximo y la imagen se lee una vez por segundo de video: de más de 2 minutos con la compu al máximo pasó a unos 10 segundos.
- **Ficha de Fondos:** el título va con su ícono (dos fotos apoyadas) y hay dos pestañas, "Tuyos" (de entrada) y "Wallpaper Engine" (lo que tenés suscripto). Wallpaper Engine se abre recién al tocar su pestaña. Hay un botón para buscar nuevos en el Workshop. Ya no aparecen los fondos que trae Wallpaper Engine incluidos.
- **Botón de fondos de arriba:** muestra la foto del fondo puesto, apoyada sobre otra, del tamaño del disco.
- **YouTube con la ventana oculta:** el navegador no deja arrancar un video nuevo con la ventana minimizada o tapada. La lista de fondo elige ahí entre los que no son de YouTube, y si un video quedó esperando, arranca apenas volvés.

### Hecho el 16/12
- **Título de Música con su ícono:** una funda de disco con el vinilo asomando (gira mientras suena y se asoma más con el mouse encima), brillo en el texto y una línea violeta y naranja abajo. Está en la portada de Música y en Música local. **Para después:** ver si se lleva algo así al logo JUEGOS de afuera (sin tocar su letra ni la animación).
- **Fondos, Wallpaper Engine primero:** es la pestaña de entrada. Ya no se abre solo: si está apagado, adentro de la pestaña hay un botón de encendido; al tocarlo gira un anillo mientras arranca y después aparecen los fondos. Si la compu no tiene Wallpaper Engine (pensado para la versión de GitHub), la pestaña y el botón de fondos de arriba quedan en gris.
- **Fondos que reaccionan al sonido:** no reaccionaban porque Wallpaper Engine pausa los fondos cuando hay otra ventana maximizada (la app) o la compu está a batería (`playbackmaximized` y `playbackonbattery` en *pause*). No es algo de la app: se cambia en la configuración de Wallpaper Engine.

### Hecho el 16/12, segunda tanda
- **Spotify y YouTube sonando juntos** (con el error "no list was loaded"): si la lista de fondo pasaba de un tema de Spotify a YouTube mientras Spotify todavía se conectaba o tenía el pedido en camino, Spotify arrancaba igual después. Ahora cada pedido de Spotify vence al soltarlo, y si llega tarde se lo calla. Ese aviso ya no sale por temas que ya no suenan.
- **Video de YouTube que no arrancaba:** si a los 3,5 s no está sonando, se le insiste una vez; si igual no (el navegador pide un toque antes), arranca con el primer toque o tecla.
- **Tapa del disquito de arriba entre temas de Spotify:** se cambia recién cuando la nueva cargó, y si un tema no trae imagen queda la anterior.
- **Disquito que se volvía película y de vuelta:** el cuadro de película aparece recién cuando el video arrancó de verdad.
- **Fondos:** el lápiz de cada fondo abre Wallpaper Engine (antes, la página de Steam). El fondo puesto tiene **Pausar** / **En pausa** (naranja si está en pausa). Wallpaper Engine no guarda ni dice si está en pausa: la app recuerda la pausa que pidió ella y la olvida si Wallpaper Engine se reinicia o ponés otro fondo.
- **Falta que pruebes:** la lista de fondo pasando de Spotify a YouTube, el lápiz (Wallpaper Engine no deja elegir el fondo desde afuera: se abre su ventana y ahí lo tocás) y la pausa.

### Hecho el 16/12, tercera tanda
- **YouTube sonando invisible:** el primer video de la sesión queda en cola mientras carga el reproductor de YouTube; si en ese rato la lista pasaba a otra cosa o parabas la música, la cola no se borraba y el video arrancaba igual al cargar, sin verse. Se repetía cada vez que pasaba eso. Ahora soltar YouTube borra la cola, y si YouTube suena sin ser lo que suena en la app, se lo para.
- **Logo JUEGOS:** al lado, tres cajas de juego en abanico con la portada del juego que pasa por el destacado adelante (gira al cambiar, se abre con el mouse, tocándolo abre la ficha). Las letras tienen más luz arriba, un halo del color del juego y un brillo lento que las recorre cada 9 s. La intro sigue aterrizando en el logo (lo mide en el momento).
- **Intro nueva (de Design):** 3,1 s; el logo aterriza a los 2,2 s, las tres cajas se abren en abanico y al final todo se funde con el encabezado de verdad (el logo y las cajas de la intro se desvanecen sobre los reales, que tienen el color del juego y las portadas). Antes se cortaba a los 2,25 s, por eso no se veía el fundido. Se arreglaron tres corrimientos: la intro contaba la barra de desplazamiento en el ancho, la barra crecía 2 px cuando aparecía el disquito, y el marco nuevo tiene otro centro. Ahora todo cae a menos de 1 px. Los SVG viejos quedaron como `juegos-intro-anterior.svg` y `juegos-intro-claro-anterior.svg`.

### Pendientes nuevos (16/12, durante la limpieza; se hacen apenas terminen los agentes)
- **Fondos de Wallpaper Engine de otra cuenta:** la carpeta del Workshop es una sola para todas las cuentas de Steam de la compu. De los 123 fondos, 55 son tuyos y 68 de otra cuenta de la familia. `steamapps\workshop\appworkshop_431960.acf` dice quién suscribió cada uno (`subscribedby`): filtrar por `cuentaSteam` de `ajustes.json`, igual que las horas.
- **Volver de Música a la ficha del juego tarda 3-4 s:** `volverMusica` cierra Música y llama a `abrirFicha`, que vuelve a pedir todo el juego al servidor antes de mostrarse. Mostrar enseguida la ficha que ya estaba armada y refrescarla atrás.
- **Botones de Spotify y YouTube en la ficha del juego:** hacerlos más lindos (en la línea de los títulos con ícono de Música). El viaje (buscar y volver con la flechita) está perfecto, no cambiarlo.
- **Músicas que siguen chocando a veces:** dos fuentes sonando juntas. Ya se arreglaron dos causas (Spotify que llegaba tarde y YouTube en cola); queda buscar las que falten y poner una guardia general: cuando arranca una fuente, todas las demás se callan.
- **Volver al tema anterior (F8, botón, gesto, controles de Windows):** hoy, si el tema lleva más de 4 s, vuelve a empezar, y si no, pasa al anterior. Bajarlo a 2 s como mucho. Revisar también YouTube con secciones (el "volver a empezar" tiene que ir al comienzo de la sección, no del video) y Spotify.
- **GitHub:** el repo es https://github.com/Magu110/gestor-de-biblioteca (ya conectado como `origin`; tiene un README de una línea que hay que unir). Antes de subir, revisar que no vaya nada personal (cuentas de Steam, rutas con el usuario, notas privadas en DESARROLLO/PENDIENTES) y elegir la licencia.

### Para la optimización
- **Clics que no responden y después se ejecutan todos juntos** (la ficha de Worms): probablemente la compu estaba al máximo con ffmpeg convirtiendo la captura gigante. Ver si se repite; si pasa, evitar que una ficha se abra varias veces.

### Pendientes nuevos (15/12, noche)
- **Spotify gris sin Premium:** si la cuenta deja de ser Premium, que Spotify quede en gris como sin conexión. Se puede detectar: `/me` devuelve `product` (`premium` o `free`), y el reproductor avisa con `account_error`. Revisarlo al abrir y cada tanto.
- **Ventana flotante del video:** sigue apagada. Pensar cuándo se muestra y cómo se abre.
- **Liberar espacio:** tema aparte. Ahí se decide qué hacer con los archivos de prueba de `MaguFiles\Juegos\Respaldos`.
- **Juegos sin conexión:** si no hay internet, que al tocar un juego te deje activar el modo sin conexión de una (Steam lo tiene: `steam://` con `-offline` o el menú de Steam; averiguar Epic, GOG y Xbox) y que apenas haya conexión se sincronicen los datos (horas, logros, nube).

### Hecho el 15/12 a la noche
- **Spotify como fuente del reproductor (Premium):** el administrador es un dispositivo de tu cuenta (Web Playback SDK). Cada lista es un disco y se toca un tema por vez, así la barra, el azar, siguiente y anterior, el disco de arriba y "lo último que sonó" son los del administrador. Pide volver a conectar una vez (permiso de reproducir). Si Spotify vence el permiso, vuelve a aparecer Conectar en lugar de un error. Ojo: la API de Spotify de 2026 cambió tracks por items en las listas.
- **YouTube como fuente del reproductor:** cada búsqueda es un "disco" y sus videos son los temas. La barra, el disco de arriba, las teclas, el fundido, el azar, siguiente y anterior, y "lo último que sonó" funcionan igual que con la música local (el `<audio>` le pasa las órdenes al video). El video vive en una caja que se acomoda sobre su lugar en la ficha (en la tarjeta *Sonando ahora* y en la pestaña YouTube) y, con la ficha cerrada, flota en la esquina en lugar del disco flotante; tocándolo se abre la ficha. Si el flotante está oculto, sigue sonando sin verse. Los temas oficiales de YouTube Music (canales "- Topic") se muestran como disco; el resto, como video en un marco animado con el título arriba a la izquierda y el autor abajo a la derecha.
- **Sin conexión:** YouTube y Spotify quedan grises y no se pueden tocar; solo la música de la compu.

### Hechos el 15/12 a la tarde (todo menos Google Drive)
- **Fondos con CRUD:** soltar un video o imagen en la ventana suma un fondo propio (myprojects); los propios van a la Papelera; los del Workshop se borran desuscribiéndose.
- **Capturas como fondos:** botón "Usar como fondo" en el visor de capturas.
- **Retomar la música:** si Jugar la pausó, sigue sola con fundido al volver a la ventana (pasados 15 s).
- **Portada de la ficha:** el fondo y el logo se precargan al pasar el mouse por la tapa. (El de Hollow Knight estaba bien en los datos.)
- **PDF del informe del 08/12:** en Informes.
- **YouTube adentro:** resultados leídos sin clave (`app/youtube.py`) y el video incrustado (youtube-nocookie); pausa tu música. Algunos videos no permiten verse incrustados.
- **Spotify:** PKCE sin clave secreta (`app/spotify.py`, guarda en `datos/spotify.json`); falta que registres la app y pegues el Client ID. Muestra tus listas y lo último escuchado, con el reproductor de Spotify incrustado.
- **Modo claro:** botón de sol en el encabezado; papel tibio con rojos, rosados y naranjas; el destacado conserva sus colores sobre la imagen.
- **Repaso de fluidez:** medidos los tiempos de la API. Modrinth y YouTube recuerdan las búsquedas 10 minutos (Modrinth tardaba de 1 a 15 s); la lista de fondos se relee solo si cambian sus carpetas (0,76 s → 0,004 s); la barra de progreso de la música ya no redibuja en cada cuadro (transform y opacidad en vez de ancho y sombra).
- Quedó fuera a pedido: respaldos en Google Drive (no se ve útil ahora).

### Hechos el 15/12 (todos los medianos)
- **Reproductor:** la pausa baja el volumen en un cuarto de segundo en vez de cortar seco; Jugar pausa la música.
- **Buscador, lo mediano:** lista de resultados debajo del buscador con juegos (portada, horas, estado), discos y temas; se recorre con flechas, Enter abre el juego o pone a sonar el disco o el tema.
- **5. Animaciones:** los números de la ficha cuentan desde cero al abrirla; la tapa debajo del mouse se inclina hacia él con un brillo que lo sigue. Quietas con "menos movimiento". Más lugares: proponer cuando se quiera.
- **6. Minecraft "Administrar todo":** Shaders y Recursos ahora se activan y desactivan (van a corregir_shaders y corregir_recursos); los paquetes de recursos dicen para qué versión son (pack.mcmeta); tacho en cada mod que lo manda a la Papelera con respaldo antes; buscador de Modrinth adentro de la ficha (mods con Fabric, shaders o recursos, para la versión elegida) que instala en la carpeta correcta. CurseForge: enlace al navegador.
- **7. Mods para cualquier juego:** `detector.mods_por_motor` reconoce además Bethesda (Data, plugins protegidos del juego y DLC, aviso de Script Extender, Vortex y Mod Organizer), Source (custom), Paradox (mod en Documentos), RPG Maker (solo ver), Godot (mods) y GameMaker (solo ver).
- **8. Horas fuera de Steam:** Minecraft las suma de sus logs (`.minecraft\logs`, quedan anotadas en `horas-extra.json` porque Minecraft borra los viejos); GOG Galaxy desde su base local si está instalado. Xbox y Epic no guardan horas en la PC: no hay fuente.
- **11. Wallpaper Engine:** el botón de fondos abre una ventana con los 141 fondos (buscar, filtrar por tipo, el puesto marcado), Ponerlo y Sacar el fondo usan la línea de comandos de Wallpaper Engine; las vistas previas son imágenes quietas (primer cuadro, guardado en cache/fondos) y la animada solo con el mouse encima. Borrar: desde el Workshop (enlace).
- **9. Minecraft, conjuntos de mods:** guardar los mods activos con un nombre y cambiar de conjunto con un clic (respaldo de la carpeta antes). Se guardan en `conjuntos-minecraft.json`.

### Hechos el 09/12 a la noche (muy livianos y livianos)
- **Menú del disco minimizado:** con el mouse encima un rato, o manteniéndolo apretado sin moverlo, salen "Ir a la música" y "Sacar el disco", con una flechita hacia el disco. Si se lo mueve mientras está apretado, se arrastra.
- **Botones de búsqueda de Spotify y YouTube:** en la ficha del juego (fila *Música*) y en las pestañas de Spotify y YouTube de la ficha de música. Spotify abre su app si está instalada (lo está); si no, el navegador.
- **La ficha de música con tres fuentes:** arriba, lo que suena y de dónde viene; debajo, las tarjetas *Música local*, *Spotify* y *YouTube*. Música local muestra los álbumes completos y los audios de la carpeta Música de Windows, que hoy está vacía.

### Liviano, pendiente
- **Buscador, lo mediano que falta** (lo liviano se hizo el 12/12: siglas como "hk", letras salteadas como "holow", Enter abre el juego y Esc borra):
  - que busque también la música (temas y álbumes) y un clic los ponga a sonar;
  - una lista de resultados debajo del buscador, con portada chica, horas y estado, que se recorra con las flechas.
- **Jackbox: fecha de la última vez jugado** (dejado de lado el 09/12: casi no se jugó). Es de la Microsoft Store y hoy no está instalado. Se revisaron las fuentes y ninguna sirve:
  - su carpeta en `Packages` está vacía;
  - no figura en UserAssist ni en JumplistData;
  - la app de Xbox (`AsyncCache.db`) solo guarda la ficha de la tienda.

### Medianos

#### 5. Más animaciones que le den vida a la página (calienta poco; idea del 11/12)
- La onda de la tarjeta de lo que suena gustó mucho: da vida. La idea es sumar animaciones así en muchos otros lugares. Todavía no está decidido dónde: proponer lugares antes de hacerlas.
- Que sean suaves, elegantes y con sentido: que respondan a algo (lo que suena, el volumen, lo que tocás, lo que cambia) y no decoración que se mueve porque sí.
- Que no pesen: igual que la onda, a 30 cuadros por segundo, solo mientras se ven y quietas si Windows tiene pedido "menos movimiento". Revisarlas junto con el repaso de fluidez (más abajo).

#### 6. Minecraft: "Administrar todo" (calienta poco)
- Un botón en la pestaña Mods que abre una vista con tres secciones: Mods (49 + 4 desactivados), Shaders (2) y Recursos (2).
- **Etiqueta de versión en cada uno**, con filtro por versión:
  - los mods ya se leen;
  - los paquetes de recursos dicen su `pack_format` en `pack.mcmeta`, que se lee sin abrir el `.zip` entero;
  - los shaders casi nunca dependen de la versión, sino de Iris u OptiFine: marcarlos como "cualquier versión con Iris".
- **Activar o desactivar**, moviéndolo a la carpeta de desactivados con respaldo, como los mods.
- **Borrar:** siempre pregunta antes y lo manda a la Papelera.
- **Agregar:** buscador de **Modrinth** adentro de la app, con su API pública. Filtra por versión y Fabric, y baja el archivo a la carpeta correcta (`mods`, `shaderpacks` o `resourcepacks`). CurseForge pide una clave para su API, así que sería un botón que abre su búsqueda en el navegador. Lo bajado se arrastra a la zona de soltar.

#### 7. Mods para cualquier juego
- Que al instalar o reinstalar cualquier juego se detecte solo qué tipo de mods admite, según el motor, la tienda de donde vino y el Workshop. Hoy solo se reconocen Unreal (`~mods`) y Unity (BepInEx), en `detector.mods_por_motor`. Sumar:
  - Bethesda: `Data`, `.esp` y `.esm`, SKSE y Mod Organizer;
  - RPG Maker;
  - Godot;
  - GameMaker;
  - Source: `addons` y `custom`;
  - Paradox: `Documents\Paradox Interactive\<juego>\mod`;
  - Nexus y Vortex, si están instalados;
  - las carpetas de mods de los juegos de Xbox (`C:\XboxGames\<juego>\Content`).
- **Orden:** en la pestaña Mods, primero lo que ya está puesto (mods instalados o cosas bajadas del Workshop) y después las carpetas sugeridas vacías.

#### 8. Horas de los juegos jugados fuera de Steam
- Hoy las calculan con sus partidas los de Bethesda y GTA SA (`detector.minutos_partidas`). Seguir la estrategia de *Cómo se cuentan las horas*, más abajo.
- Buscar fuentes para los demás:
  - Xbox y Microsoft Store: Minecraft, SpongeBob, Jackbox;
  - GOG Galaxy: base de datos local;
  - Epic: archivos `.item`;
  - launchers propios, como el de Minecraft (`launcher_profiles.json` o los logs).
- Mostrar siempre de dónde sale el número.

#### 9. Minecraft: conjuntos de mods por versión (no está hecho)
- Lo que existe es "Revisar si sirven para", que marca qué mods sirven en cada versión. Falta guardar un juego de mods por versión y cambiar con un clic, con respaldo antes.

### Pesados

#### 10. Skyrim en Steam (revisado el 10/12)
- La versión de Microsoft Store ya no está en la compu: no queda contenedor `wgs` que revisar.
- Las 7 partidas ya están en `Documentos\My Games\Skyrim Special Edition\Saves`: Pichula, nivel 42, 98 h.
- Usan solo lo que trae Skyrim Special Edition de Steam: base, 3 expansiones y 4 del Creation Club gratis (pesca, supervivencia, curiosidades, Saints & Seducers). No hace falta Anniversary.
- Te llega por la biblioteca compartida de un amigo. El catálogo ya tiene `"steam": "489830"`, así que al instalarlo se junta con su ficha. El botón Instalar abre la ventana de instalar de Steam.
- **Falta (lo hacés vos):** instalarlo (unos 15 GB: hacerlo con la compu fresca) y abrirlo una vez desde Steam.
- Con la biblioteca compartida, si tu amigo está jugando algo de su biblioteca, puede que no lo puedas abrir al mismo tiempo.

#### 11. Wallpaper Engine, con su ventana
- appid 431960, tipo `application`, instalado.
- Una ventana para manejar los fondos del fondo principal: ver, agregar, cambiar y quitar.
- **Se abre desde la barra de arriba,** con el ícono al lado del buscador (ver *Reacomodar la barra de arriba*).
- **Capturas como fondos** (idea que te pasaron, 11/12): poder marcar capturas de los juegos como "sirve de fondo de pantalla", y que aparezcan en esta ventana junto a los fondos de Wallpaper Engine. La marca se pone en el visor de capturas. Esta parte es liviana y no depende de Wallpaper Engine, así que se puede hacer antes que el resto.
- Los fondos del Workshop están en `steamapps\workshop\content\431960\<id>`, con un `project.json` (título, tipo, vista previa).
- Investigar cómo elegir el fondo activo: tiene línea de comandos, `wallpaper64.exe -control openWallpaper -file ...`.
- **Quitar uno del Workshop:** se hace desuscribiéndose en Steam. Borrar la carpeta sola no alcanza, porque Steam la vuelve a bajar. Siempre preguntar antes de borrar.
- Calienta: las vistas previas pueden ser videos o GIF pesados.

#### 12. Spotify y YouTube de verdad, adentro del administrador
- **Spotify:** ver tus playlists y controlar lo que suena desde el reproductor. Hace falta registrar una app en Spotify, porque su API pide iniciar sesión con tu cuenta. Mostrar la playlist del juego al lado del disco.
- **YouTube:** reproducir adentro del administrador con el reproductor incrustado de YouTube. Listar tus playlists pide una clave de la API de Google.
- El reproductor de abajo y el disco minimizado tienen que mostrar de qué fuente viene lo que suena.

#### 13. Repaso general de fluidez
- Revisar todo para que ande lo más fluido posible: animaciones, tiempos de carga y cada botón.
- **Animaciones:** que ninguna trabe el scroll ni la rotación del destacado. Usar solo `transform` y `opacity` donde se pueda, y medir con el panel *Rendimiento* del navegador.
- **Carga:** cuánto tarda en abrir la página y en abrir una ficha. Ver qué se lee del disco cada vez y guardarlo en memoria.
- **Funcionalidad:** recorrer cada pestaña y botón buscando cosas lentas, que no responden o que se pintan dos veces.
- Hacerlo con la compu fría y de a una cosa: medir antes y después de cada cambio.

#### 14. Copia de los respaldos en la nube (Google Drive)

### Opcional, al final

#### 15. Sacar la música de adentro de los juegos (idea del 12/12; calienta)
- Ejemplo: el tema nuevo de la zona nueva de Silksong. Antes, fijarse si salió en el soundtrack oficial (Steam, Spotify o YouTube): es mejor calidad y viene con nombre.
- Si no salió: leer los paquetes de Unity del juego, sin modificarlos, y copiar solo ese tema a un álbum aparte, "Silksong (del juego)", para no mezclarlo con el soundtrack.
- Ojo: salen con nombres internos y a veces partidos en capas o loops. Leer varios GB calienta el SSD: hacerlo una sola vez y con la compu fría.

#### 17. Retomar la música al volver (idea del 15/12)
- Jugar ya pausa la música con fundido. Opcional: si la pausó Jugar, que siga sola al volver a la ventana del administrador (no al cerrar el juego: no se puede saber bien cuándo se cerró y sorprende).

#### 16. Modo claro
- **Oscuro (hecho):** azules, violetas y verdes.
- **Claro (falta):** rojos, rosados y naranjas. Lleva trabajo a mano con Windows y su modo claro, así que queda para cuando haya tiempo de sobra.
- La página puede seguir sola el modo de Windows, en *Configuración → Personalización → Colores*.
- Windows 11 no cambia solo según la hora, como el celular. Para eso existe la app gratuita **Auto Dark Mode**.

## Después de la limpieza (16/12): lo que quedó y lo que viene

**Orden:** ~~arreglos a-e~~ (hechos el 16/12, commit c9559b8: fondos solo de tu cuenta, vuelta instantánea a la ficha, botones nuevos, una sola fuente sonando también entre ventanas, "anterior" a los 2 s) → subir a GitHub → optimización → ideas grandes.
**Licencia elegida:** MIT.

**Lo que dejaron anotado los agentes de limpieza**
- Backend: revisar la prolijidad de servidor.py, detector.py y mods.py (código muerto, manejo de errores parejo).
- Backend: `armar_portadas.py` tiene una ruta fija de C:\XboxGames (script manual, no se tocó).
- Linux: traducir los tokens de partidas ({R}, {L}, {LL}, {SG}, {D}) a compatdata de Proton. Probar en un Linux real (iniciar.sh, Wallpaper Engine en gris).
- Pruebas/CI: saltear fuera de Windows los tests con rutas C:\ (test_resolver_y_abreviar, test_servidor_auxiliares) y después sacar el continue-on-error del CI.
- JS: decidir si se borra la rama apagada `else if (false)` de ubicarYT (ventana flotante de YouTube) en youtube.js.
- CSS: reordenar por secciones y fundir las tandas fechadas, a mano, de a una sección y con la batería después de cada una.
- Antes de publicar: sacar rutas con el usuario de DESARROLLO.md, decidir la LICENSE y generalizar las rutas de la guía (MaguFiles\Juegos\Respaldos).

**Ideas grandes (para después de todo lo anterior)**
- **Fusiones** (panel nuevo, como Música y Fondos, con un rayito de logo): qué juegos instalados se pueden mezclar, con una matriz de compatibilidad por motor (Source/Garry's Mod, Creation Engine…), los crossovers que ya existen (API de Nexus) ordenados por calidad y con video, y las herramientas que necesita cada juego. El nivel que se busca es integración real, no un cambio de apariencia: CJ y su pandilla de GTA SA en Skyrim, manejando y peleando contra un gigante que los detecta; Minecraft dentro de Skyrim, con su barra de objetos, vida y minado según el material. Se enlazan mods que ya existen: no sacamos modelos de ningún juego.
- **Jugar en el navegador o en la nube:** una etiqueta o botón en la ficha cuando el juego tiene port WebAssembly con tus archivos (Doom, Quake, Half-Life/Xash3D), emulador web o streaming (GeForce Now, Xbox Cloud).

## Para revisar: hecho pero no probado a fondo

- [ ] **Botones de Instalar** de cada tienda (Steam, Microsoft Store, Epic y GOG).
- [ ] **La portada de la ficha:** se cambió para que cargue de inmediato, pero falta confirmarlo con una captura. En Hollow Knight tampoco apareció la imagen de fondo de la ficha.
- [ ] **Botones probados por dentro, pero no haciendo clic en la página:**
  - [ ] arrastrar un mod para instalarlo (un `.jar` en Minecraft y un `.zip` en GTA)
  - [ ] "Crear carpeta" en un juego sin carpeta de mods (por ejemplo Days Gone `~mods`)
  - [ ] "Deshacer" en el aviso que aparece después de activar o desactivar un mod
  - [ ] mandar un respaldo a la Papelera
  - [ ] el aviso "¿Estas carpetas son partidas?", que hoy no aparece porque no encuentra ninguna carpeta para sugerir
- [ ] **Restaurar partidas reales:** solo se probó con carpetas de prueba. La primera vez, probarlo con un juego chico (Hollow Knight ya tiene un respaldo).

## Para tener en cuenta

### Cómo se cuentan las horas (decidido el 09/12)
- GTA SA guarda en cada partida el reloj del juego (milisegundos jugados, sin pausas ni menús). El administrador lo lee y muestra 19,3 h "según tus partidas", en vez de los 7 min de Steam.
- **Orden para cualquier juego que lo necesite:**
  1. **Las partidas,** cuando el juego anota el tiempo. Es lo más barato: lee menos de 1 KB por partida, solo si la carpeta cambió, y cuenta también las horas viejas. Hoy lo entienden los de Bethesda (Skyrim, Fallout 4, Oblivion) y GTA SA. Cada juego nuevo hay que investigarlo aparte: muchos no lo guardan o lo guardan cifrado.
  2. **Esperar al juego al tocar Jugar,** si las partidas no lo guardan. El administrador abre el `.exe`, espera a que se cierre (sin revisar cada minuto: esperar no usa el procesador) y anota cuánto duró en `datos`. Para eso, el servidor no tiene que apagarse mientras haya un juego abierto. Solo cuenta lo que abras desde el administrador.
  3. **Las horas de Steam,** si no hay ninguna de las dos.
  - No mirar la lista de procesos todo el tiempo en segundo plano: exige dejar algo prendido siempre.
- **Skyrim con mods:** cuando lo instales en Steam con SKSE, se abre con `skse64_loader.exe`. Se le pone `abrirDirecto` y sus horas ya salen de las partidas.

### Skyrim en Steam
- **Al instalarlo:** la primera vez que lo abras, apagá la nube de Steam para Skyrim (*Propiedades → General*) para que no pise las copias. Si falta algún contenido extra (Creation Club o mods), el juego avisa al cargar.

### Portadas
- Hytale y Fortnite no tienen imagen de fondo (no hay capturas ni arte en Steam). Si sacás una captura de esos juegos, se usa sola como fondo.
- **Celeste no aparece** porque no dejó nada en la PC: era de Microsoft Store o Game Pass, y esas partidas se guardan en la nube. Si lo reinstalás, aparece solo.
- Para cambiar una portada a mano: poner una imagen en `datos\arte\<id del juego>\library_600x900.jpg`, o elegir una captura en la pestaña *Configuración* de la ficha.

### Otras
- Juegos de Microsoft Store instalados fuera de `C:\XboxGames`: revisar cuando instales uno nuevo que los detecte solo.

## Hecho (para consultar)

- **12/12, tarde:** estantes con dos filas y "Mostrar los N restantes"; arranca en Todos y con el modo histórico apagado; la marca toma el color del juego del destacado con un fundido lento (fuera del modo histórico); Jugar del destacado con estilo de cartel; etiqueta HISTÓRICO centrada.
- **12/12, estantes y teclado:** filtro Instalados (por defecto), Todos, Con mods y Sin jugar hace mucho (más de 3 meses); orden por última vez, horas, peso o nombre (se recuerdan). Al buscar se busca en todo. Atajos: espacio pausa la música, Shift + flechas pasa de tema, U abre el último juego jugado. Buscador: siglas, letras salteadas, Enter y Esc.
- **12/12:** barra de arriba reacomodada (Juegos, buscador, ícono de fondos con aviso "en camino", música, Actualizar a la derecha); el reproductor de abajo cambió minimizar y ocultar por un botón de música; el tirón para abajo en el disquito de arriba muestra y oculta el flotante; el destacado se desvanece suave al cambiar de juego.

- **11/12, música:**
  - tirones en 4 direcciones en el disco flotante (bruscos de verdad: derecha siguiente, izquierda atrás, arriba abre la música, abajo lo oculta); en el disquito de arriba, tirón tranquilo (derecha, izquierda, abajo muestra el flotante);
  - touchpad: una deslizada es un solo salto;
  - tarjeta de lo que suena: *desde Música local* al lado del disco (con enlace), onda suave que sigue al volumen y volumen vertical a la derecha.

- **10/12, música:**
  - el disco de la esquina se arrastra sin esperar; un tirón rápido a la derecha pasa de tema (los 4 toques siguen). El tirón también anda en el disquito de arriba, y con el touchpad se pasa deslizando dos dedos;
  - un solo play por disco, con dos llaves: al azar y solo los temas del amanecer;
  - contador del amanecer arriba de la columna (todos, y de nuevo como estaba);
  - tarjeta *Lista de fondo*;
  - parar siempre con el botón rojo del cuadrado;
  - el disquito de arriba está siempre, y el disco flotante es un estado;
  - lo último que sonó cuando la música está parada;
  - la flechita de volver lleva al paso anterior o a la ficha del juego;
  - los discos ya no giran sin música.

- **09/12:**
  - **Música:**
    - el disquito de arriba, la ficha de música con lista de álbum (duración de cada tema y total), MP3 o FLAC;
    - reproductor con azar y volumen, que se minimiza en un disco (arrastrable) o se oculta, y se minimiza solo al tocar afuera o desplazarse;
    - "Parar la música" en rojo en la ficha.
  - **Skyrim:** se copiaron las 8 partidas de Microsoft Store a la carpeta de Steam, después de hacer el respaldo `Respaldos\Partidas\Skyrim\2026-12-09 12-28-15 antes de copiar a Steam.zip`. Las de Prisionero se mandaron a la Papelera. Las horas no se duplican.
  - **Portadas:** `app\arte.py` bajó el arte que faltaba de 11 juegos.
  - **Visor de capturas:** se cierra con un toque, tiene zoom, muestra videos y la barra se esconde sola. En la ficha, las capturas salen al azar.
  - **Ficha:** pestañas *Logs* y *Configuración* (tienda, abrir directo, fondo, portada y carpetas de partidas), y botón de Instalar para cualquier tienda.
  - **GTA SA:** se abre con su propio `.exe` y sus horas salen de las partidas.
  - **Minecraft:** "Revisar si sirven para" muestra solo las versiones de tus perfiles, y lo que no sirve queda escondido detrás de un botón. La pestaña de mods abre en 0,2 s (antes tardaba 1,4 s), gracias a `datos\cache_jars.json`.
