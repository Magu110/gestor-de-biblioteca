# Arma el instalador de Save Room (src-tauri\target\release\bundle\nsis\Save Room_<version>_x64-setup.exe).
# Necesita lo mismo que compilar la app (Rust, las Build Tools de Visual Studio con C++ y Node para npx).
# 1) copia el codigo de la app a src-tauri\paquete\app (solo lo que esta en git: nada de datos personales)
# 2) le suma un Python portable de python.org (el "embeddable", unos 12 MB), asi quien instala no necesita Python
# 3) compila y arma el instalador con Tauri (NSIS, se instala para el usuario, sin pedir administrador)
# Instalada, la app guarda sus datos en %APPDATA%\Save Room.
# -Version 1.2.0 le pone ese numero al instalador (lo usa .github/workflows/instalador.yml); sin -Version, el de tauri.conf.json.
param([string]$Version = '')
$ErrorActionPreference = 'Stop'
$aqui = $PSScriptRoot
$tauri = Join-Path $aqui 'src-tauri'
$paquete = Join-Path $tauri 'paquete'
$pyVersion = '3.14.5'

if (Test-Path $paquete) { Remove-Item $paquete -Recurse -Force }
New-Item -ItemType Directory -Path $paquete | Out-Null

# 1) el codigo
Push-Location $aqui
try { $archivos = git ls-files app } finally { Pop-Location }
foreach ($a in $archivos) {
    $origen = Join-Path $aqui $a
    if (-not (Test-Path -LiteralPath $origen)) { continue }
    $destino = Join-Path $paquete $a
    New-Item -ItemType Directory -Path (Split-Path $destino) -Force | Out-Null
    Copy-Item -LiteralPath $origen -Destination $destino
}
"Codigo: $($archivos.Count) archivos"
# la version, para que la app instalada sepa cual es y avise cuando haya una mas nueva en GitHub
$numero = if ($Version) { $Version } else { (Get-Content (Join-Path $tauri 'tauri.conf.json') -Raw | ConvertFrom-Json).version }
[IO.File]::WriteAllText((Join-Path $paquete 'app\VERSION'), $numero)

# 2) Python portable (se baja una vez y queda guardado en target\descargas)
$descargas = Join-Path $tauri 'target\descargas'
New-Item -ItemType Directory -Path $descargas -Force | Out-Null
$zip = Join-Path $descargas "python-$pyVersion-embed-amd64.zip"
if (-not (Test-Path $zip)) {
    $url = "https://www.python.org/ftp/python/$pyVersion/python-$pyVersion-embed-amd64.zip"
    "Bajando $url"
    Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
}
$py = Join-Path $paquete 'python'
Expand-Archive -LiteralPath $zip -DestinationPath $py -Force
# el Python portable solo busca modulos donde dice su archivo ._pth: se le suma la carpeta de la app
$pth = Get-ChildItem $py -Filter 'python*._pth' | Select-Object -First 1
Add-Content -LiteralPath $pth.FullName -Value '..\app'
"Python $pyVersion listo"

# 2b) lo opcional de requirements.txt (YouTube Music): en app\vendor, bajado para ese mismo Python y Windows de 64 bits
$vendor = Join-Path $paquete 'app\vendor'
$pyCorto = ($pyVersion -split '\.')[0..1] -join '.'
python -m pip install --quiet --disable-pip-version-check --no-compile --target $vendor --python-version $pyCorto --platform win_amd64 --only-binary=:all: -r (Join-Path $aqui 'requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'No se pudo bajar lo de requirements.txt.' }
"Librerias opcionales listas"

# 3) compilar y armar el instalador
Push-Location $tauri
$extra = @()
if ($Version) {
    $cfg = Join-Path $descargas 'version.json'
    [IO.File]::WriteAllText($cfg, '{"version": "' + $Version + '"}')   # sin BOM: Tauri no lee JSON con BOM
    $extra = @('--config', $cfg)
    "Version $Version"
}
try { npx --yes @tauri-apps/cli build @extra } finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { throw 'La compilacion fallo.' }
$setup = Get-ChildItem (Join-Path $tauri 'target\release\bundle\nsis') -Filter '*-setup.exe' | Sort-Object LastWriteTime | Select-Object -Last 1
# Tauri tambien copia el paquete al lado del exe de target\release: se borra (ese exe es el de uso diario)
$copia = Join-Path $tauri 'target\release\paquete'
if (Test-Path $copia) { Remove-Item $copia -Recurse -Force -ErrorAction SilentlyContinue }
"Instalador: $($setup.FullName) ($([math]::Round($setup.Length / 1MB, 1)) MB)"
