# Instala el widget de Save Room para la Xbox Game Bar (lo que arma armar.ps1). Pide permiso de administrador una vez:
#   1. confia en el certificado propio de Save Room (va a "Personas de confianza" de la PC, no a las raices);
#   2. instala el paquete;
#   3. le deja al widget hablar con Save Room en 127.0.0.1 (las apps de la Store no pueden por defecto: CheckNetIsolation).
# Para sacarlo: Configuracion > Aplicaciones > "Save Room para la Game Bar" > Desinstalar.
$ErrorActionPreference = 'Stop'
$obra = Join-Path $PSScriptRoot 'obra'
$msix = Join-Path $obra 'SaveRoomGameBar.msix'
$cer = Join-Path $obra 'SaveRoom.cer'
if (-not (Test-Path $msix)) { throw 'Primero armalo con armar.ps1.' }

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  Start-Process powershell -Verb RunAs -Wait -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`""
  exit
}

Import-Certificate -FilePath $cer -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
Add-AppxPackage -Path $msix -ForceApplicationShutdown
$pfn = (Get-AppxPackage SaveRoom.GameBar).PackageFamilyName
CheckNetIsolation.exe LoopbackExempt -a -n="$pfn" | Out-Null
Write-Host "Listo ($pfn). Abrí la Game Bar con Win + G y buscá 'Música' (con el logo de Save Room) en el menú de widgets."
Start-Sleep 4
