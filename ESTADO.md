# Administrador de juegos: estado del proyecto

Página local para ver, abrir, respaldar y modear los juegos de la PC. Empezado el 08/12/2026.

## Qué hay en esta carpeta

| Archivo o carpeta | Para qué es |
|---|---|
| `catalogo.json` | La lista de juegos con sus carpetas de partidas y de mods. Los juegos instalados se detectan solos: acá va solo lo que no se puede adivinar. |
| `app\servidor.py` | El programa que sirve la página. Funciona solo en esta PC y se apaga solo al cerrar la ventana. |
| `app\detector.py` | Busca juegos en Steam, Xbox, GOG y Epic, y las partidas en Documentos, Saved Games y AppData. |
| `app\steam.py` | Lee de Steam la última vez que jugaste, las horas jugadas y las portadas. Solo lee. |
| `app\mods.py` | Activa y desactiva mods (con copia .zip antes) y lee los `.jar` de Minecraft. |
| `app\minecraft.py` | Versiones, perfiles del launcher y si cada mod sirve para una versión. |
| `app\respaldos.py` | Respaldos de partidas en `MaguFiles\Juegos\Respaldos`, registro de cambios y Papelera. |
| `app\web\` | La página: `index.html`, `estilo.css` y 11 scripts (`base.js`, `juegos.js`, `ficha.js`, `acciones.js`, `musica.js`, `reproductor.js`, `youtube.js`, `spotify.js`, `fondos.js`, `encabezado.js`, `app.js`). |
| `datos\` | Caché de tamaños y registro de errores del servidor. Se puede borrar. |

## Hecho

- Detección de juegos instalados y desinstalados con partidas, restos de instalación, peso y última vez jugado.
- Portadas, logos y fondos sacados del caché de Steam, sin usar internet.
- Mods por juego: dónde están, dónde irían si todavía no existen, copiar la ruta, abrir la carpeta, activar y desactivar con respaldo, deshacer, instalar arrastrando un archivo.
- Minecraft: nombre, versión e ícono de cada mod, si sirve para la versión elegida y aviso de mods repetidos.
- Respaldos de partidas: hacer uno, restaurar (antes guarda una copia de cómo están las partidas ahora) y mandar a la Papelera, con confirmación.

## Hecho el 08/12 a la noche

- Probado: activar y desactivar mods (ida y vuelta), restaurar con carpetas de prueba, protecciones, y capturas de pantalla de la página.
- `armar-juegos.ps1` usa el detector, y se recuperó la parte de **Capturas de juegos**, que ahora está en `catalogo.json`.
- Accesos directos (`instalar-accesos.ps1`), ícono de la carpeta, `LEEME.md` e informe `Informes\2026-12-08 Administrador de juegos.md`, con su fila en el índice.

## Hecho después (portadas y colores)

- Portadas para todos los juegos. Las de Steam se bajaron una sola vez a `datos\arte`. Minecraft, Hytale y Fortnite tienen portadas armadas con `app\armar_portadas.py`. Si un juego no tiene fondo, usa tu última captura.
- The Witcher 2 y Fallout 3 ahora están anotados como juegos de Steam, y se sumó Jackbox Party Starter.
- Colores del modo oscuro: azul, violeta y verde.
- Un solo botón, **Actualizar**. La supercarpeta `MaguFiles\Juegos` se rehace sola cuando cambia algo (huella en `datos\supercarpeta.json`), avisa qué se sumó o quitó y lo anota en el registro. Probado.

**La lista completa de lo que falta revisar y las ideas está en `PENDIENTES.md` (solo local, no se sube a GitHub).**

## Falta (resumen)

1. **Generar el PDF del informe.** Se dejó para después porque la compu estaba recalentando.
2. **Más adelante:** conjuntos de mods de Minecraft por versión, para cambiar de 26.2 a otra versión con un clic.
3. **Más adelante:** copia de los respaldos en la nube (Google Drive).
4. **Para mejorar:** la pestaña de mods de Minecraft tarda unos 3 segundos en abrir, porque lee los 51 `.jar` cada vez. Se puede guardar lo que ya leyó.

## Reglas

- No se mueven las carpetas de instalación, partidas ni mods: los juegos y los launchers las buscan en su ruta exacta.
- Nada que borre archivos de juegos sin preguntar. Lo único que se borra son respaldos propios, y van a la Papelera.
