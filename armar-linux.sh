#!/usr/bin/env bash
# Arma Save Room para Linux: un .deb y una AppImage (en src-tauri/target/release/bundle/{deb,appimage}).
# Lo mismo que armar-instalador.ps1 pero sin Python propio: en Linux se usa el python3 del sistema (3.10 o mas nuevo).
# Necesita Rust, Node (para npx) y las librerias de desarrollo de Tauri, por ejemplo en Ubuntu/Debian:
#   sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev build-essential curl file patchelf
# 1) copia el codigo de la app a src-tauri/paquete/app (solo lo que esta en git: nada de datos personales)
# 2) le suma lo opcional de requirements.txt (YouTube Music) en app/vendor
# 3) compila y arma los paquetes con Tauri
# Instalada, la app guarda sus datos en ~/.local/share/Save Room.
# ./armar-linux.sh 1.2.0 le pone ese numero (lo usa .github/workflows/instalador.yml); sin numero, el de tauri.conf.json.
set -euo pipefail
aqui="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
tauri="$aqui/src-tauri"
paquete="$tauri/paquete"
version="${1:-}"

rm -rf "$paquete"
mkdir -p "$paquete"

# 1) el codigo
n=0
while IFS= read -r a; do
    [ -f "$aqui/$a" ] || continue
    mkdir -p "$paquete/$(dirname "$a")"
    cp "$aqui/$a" "$paquete/$a"
    n=$((n + 1))
done < <(cd "$aqui" && git ls-files app)
echo "Codigo: $n archivos"
numero="${version:-$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$tauri/tauri.conf.json")}"
printf '%s' "$numero" > "$paquete/app/VERSION"

# 2) lo opcional (es Python puro: sirve para cualquier python3)
python3 -m pip install --quiet --disable-pip-version-check --no-compile --target "$paquete/app/vendor" -r "$aqui/requirements.txt"
echo "Librerias opcionales listas"

# 3) compilar y armar
extra=()
if [ -n "$version" ]; then
    mkdir -p "$tauri/target/descargas"
    printf '{"version": "%s"}' "$version" > "$tauri/target/descargas/version.json"
    extra=(--config "$tauri/target/descargas/version.json")
    echo "Version $version"
fi
(cd "$tauri" && npx --yes @tauri-apps/cli build --bundles deb,appimage "${extra[@]}")
rm -rf "$tauri/target/release/paquete"
ls -la "$tauri"/target/release/bundle/deb/*.deb "$tauri"/target/release/bundle/appimage/*.AppImage
