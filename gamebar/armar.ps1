# Arma el widget de Save Room para la Xbox Game Bar: gamebar\obra\SaveRoomGameBar.msix, firmado.
#
# Necesita lo mismo que Tauri: las Build Tools de Visual Studio (C++) y el SDK de Windows 10/11. El SDK de la
# Game Bar (NuGet Microsoft.Gaming.XboxGameBar) se baja solo la primera vez a gamebar\obra\sdk: no va en el repo.
# El certificado es propio ("CN=Save Room"), se crea una sola vez en tu usuario. Para instalar: instalar.ps1.
param([string]$Version = '1.0.0.0')
$ErrorActionPreference = 'Stop'
$aqui = $PSScriptRoot
$obra = Join-Path $aqui 'obra'
New-Item -ItemType Directory -Force $obra | Out-Null

# --- herramientas ---
$kits = 'C:\Program Files (x86)\Windows Kits\10'
$sdkv = (Get-ChildItem "$kits\bin" -Directory | Where-Object { $_.Name -match '^10\.' -and (Test-Path "$($_.FullName)\x64\makeappx.exe") } | Sort-Object { [version]$_.Name } | Select-Object -Last 1).Name
if (-not $sdkv) { throw 'No encontré el SDK de Windows (makeappx.exe).' }
$bin = "$kits\bin\$sdkv\x64"
$vs = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -products * -latest -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $vs) { throw 'No encontré las Build Tools de C++ de Visual Studio.' }
$vcvars = "$vs\VC\Auxiliary\Build\vcvars64.bat"
$msvc = (Get-ChildItem "$vs\VC\Tools\MSVC" -Directory | Sort-Object { [version]$_.Name } | Select-Object -Last 1).FullName
Write-Host "SDK $sdkv · MSVC $(Split-Path $msvc -Leaf)"

# --- SDK de la Game Bar ---
$xgb = Join-Path $obra 'sdk'
if (-not (Test-Path "$xgb\lib\uap10.0\Microsoft.Gaming.XboxGameBar.winmd")) {
  Write-Host 'Bajando el SDK de la Game Bar (NuGet)...'
  $zip = Join-Path $obra 'xgb.zip'
  Invoke-WebRequest 'https://www.nuget.org/api/v2/package/Microsoft.Gaming.XboxGameBar' -OutFile $zip -UseBasicParsing
  Expand-Archive $zip $xgb -Force
  Remove-Item $zip
}

# --- C++/WinRT: los encabezados de Windows y de la Game Bar (una vez) ---
$gen = Join-Path $obra 'gen'
if (-not (Test-Path "$gen\winrt\Microsoft.Gaming.XboxGameBar.h")) {
  Write-Host 'Generando encabezados de C++/WinRT (tarda un minuto la primera vez)...'
  & "$bin\cppwinrt.exe" -in local -in "$xgb\lib\uap10.0\Microsoft.Gaming.XboxGameBar.winmd" -out $gen
  if ($LASTEXITCODE) { throw 'cppwinrt falló' }
}

# --- compilar ---
$paq = Join-Path $obra 'paquete'
if (Test-Path $paq) { Remove-Item $paq -Recurse -Force }
New-Item -ItemType Directory -Force $paq, "$paq\Assets", "$paq\GameBar" | Out-Null
$cl = "cl /nologo /std:c++20 /EHsc /O2 /MD /bigobj /utf-8 /DUNICODE /D_UNICODE /DWIN32_LEAN_AND_MEAN /I`"$gen`" `"$aqui\widget.cpp`" /Fo`"$obra\\`" " +
      "/link /APPCONTAINER /SUBSYSTEM:WINDOWS /LIBPATH:`"$msvc\lib\x64\store`" WindowsApp.lib /OUT:`"$paq\SaveRoomGameBar.exe`""
cmd /c "`"$vcvars`" >nul && $cl"
if ($LASTEXITCODE) { throw 'La compilación falló' }

# --- armar el paquete ---
Copy-Item "$xgb\runtimes\win10-x64\native\Microsoft.Gaming.XboxGameBar.dll", "$xgb\runtimes\win10-x64\native\Microsoft.Gaming.XboxGameBar.pri" $paq
# los .winmd van en el paquete: Windows los usa para pasar las llamadas entre la Game Bar y el widget (son dos procesos)
Copy-Item "$xgb\lib\uap10.0\Microsoft.Gaming.XboxGameBar.winmd", "$xgb\private\Microsoft.Gaming.XboxGameBar.Private.winmd" $paq
$iconos = Join-Path (Split-Path $aqui) 'src-tauri\icons'
foreach ($n in 'Square150x150Logo', 'Square44x44Logo', 'StoreLogo') { Copy-Item "$iconos\$n.png" "$paq\Assets\$n.png" }
Copy-Item "$iconos\128x128.png" "$paq\GameBar\icono.png"

# el certificado propio (en tu usuario; el editor del paquete tiene que ser igual a su "Subject")
$sujeto = 'CN=Save Room'
$cert = Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Subject -eq $sujeto -and $_.FriendlyName -eq 'Save Room (widget de la Game Bar)' -and $_.NotAfter -gt (Get-Date) } | Select-Object -First 1
if (-not $cert) {
  Write-Host 'Creando el certificado propio...'
  $cert = New-SelfSignedCertificate -Type Custom -Subject $sujeto -KeyUsage DigitalSignature -FriendlyName 'Save Room (widget de la Game Bar)' `
    -CertStoreLocation Cert:\CurrentUser\My -NotAfter (Get-Date).AddYears(5) -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
}
Export-Certificate -Cert $cert -FilePath (Join-Path $obra 'SaveRoom.cer') | Out-Null

(Get-Content "$aqui\AppxManifest.xml" -Raw -Encoding UTF8).Replace('{VERSION}', $Version).Replace('{EDITOR}', $sujeto) |
  Set-Content "$paq\AppxManifest.xml" -Encoding UTF8

Push-Location $obra
& "$bin\makepri.exe" createconfig /cf priconfig.xml /dq es-AR /o | Out-Null
& "$bin\makepri.exe" new /pr $paq /cf priconfig.xml /mn "$paq\AppxManifest.xml" /of "$paq\resources.pri" /o | Out-Null
if ($LASTEXITCODE) { Pop-Location; throw 'makepri falló' }
Pop-Location

$msix = Join-Path $obra 'SaveRoomGameBar.msix'
& "$bin\makeappx.exe" pack /d $paq /p $msix /o | Out-Null
if ($LASTEXITCODE) { throw 'makeappx falló' }
& "$bin\signtool.exe" sign /fd SHA256 /sha1 $cert.Thumbprint /s My $msix | Out-Null
if ($LASTEXITCODE) { throw 'signtool falló' }
Write-Host "Listo: $msix"
