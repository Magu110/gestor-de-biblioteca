#!/usr/bin/env bash
# lanzador para Linux: levanta el servidor y abre la pagina en el navegador.
# si ya estaba abierto, solo vuelve a abrir la pagina. se apaga solo al rato de cerrar la pestaña.
set -e
cd "$(dirname "$(readlink -f "$0")")"
if ! command -v python3 >/dev/null 2>&1; then
    echo "Falta Python 3 (3.10 o más nuevo). Instalalo con el gestor de paquetes de tu sistema." >&2
    exit 1
fi
exec python3 app/servidor.py "$@"
