# Crea los accesos directos "Administrador de juegos" (escritorio y MaguFiles\Juegos) y le pone su
# icono a la carpeta del proyecto. Se puede correr de nuevo sin problema (por ejemplo si cambia Python).
$aqui     = $PSScriptRoot
$servidor = Join-Path $aqui 'app\servidor.py'
$iconos   = "$env:USERPROFILE\Atención del dispositivo\Personalización del dispositivo\Iconización"
$poner    = Join-Path $iconos 'Scripts\poner-icono.ps1'

$pythonw = (Get-Command pythonw -ErrorAction SilentlyContinue).Source
if (-not $pythonw) { $pythonw = 'C:\Python314\pythonw.exe' }
if (-not (Test-Path -LiteralPath $pythonw)) { throw 'No encuentro pythonw.exe: instalá Python o corregí la ruta en este script.' }

# 16/12: si esta compilada la app propia (src-tauri, ventana sin Brave), los accesos la abren a ella;
# si no, como antes: pythonw con el servidor, que abre la ventana de Brave.
$exe = Join-Path $aqui 'src-tauri\target\release\gestor-de-biblioteca.exe'
$conTauri = Test-Path -LiteralPath $exe

$ws = New-Object -ComObject WScript.Shell
$destinos = @([Environment]::GetFolderPath('Desktop'), "$env:USERPROFILE\MaguFiles\Juegos")
foreach ($d in $destinos) {
    $s = $ws.CreateShortcut((Join-Path $d 'Administrador de juegos.lnk'))
    if ($conTauri) { $s.TargetPath = $exe; $s.Arguments = ''; $s.WorkingDirectory = $aqui }
    else { $s.TargetPath = $pythonw; $s.Arguments = '"' + $servidor + '"'; $s.WorkingDirectory = Join-Path $aqui 'app' }
    $s.IconLocation     = (Join-Path $iconos 'Iconos\administrador-juegos.ico') + ',0'
    $s.Description      = 'Ver, abrir, respaldar y modear tus juegos'
    $s.Save()
}

# La ventana del administrador es una ventana de Brave con el identificador "Brave.127.0.0.1_/". Si los accesos tienen el
# mismo identificador, Windows junta la ventana con el acceso fijado en la barra de tareas (y usa su icono, no el chiquito de la pagina).
$aumid = 'Brave.127.0.0.1_/'
# Si la pagina esta instalada como app de Brave (sin la barra de Windows), su ventana tiene otro identificador:
# se copia del acceso que Brave creo al instalarla ("Juegos" en el menu Inicio).
$deBrave = @('Brave Apps', 'Aplicaciones de Brave') | ForEach-Object { "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\$_\Juegos.lnk" } |
    Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Runtime.InteropServices.ComTypes;
[StructLayout(LayoutKind.Sequential, Pack=4)] public struct PKEY { public Guid fmtid; public uint pid; }
[StructLayout(LayoutKind.Sequential)] public struct PVAR { public ushort vt; ushort r1, r2, r3; public IntPtr p; public IntPtr p2; }
[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPropStore { int GetCount(out uint c); int GetAt(uint i, out PKEY k); int GetValue(ref PKEY k, out PVAR v); int SetValue(ref PKEY k, ref PVAR v); int Commit(); }
[ComImport, Guid("00021401-0000-0000-C000-000000000046")] public class CShellLink { }
public static class Acceso {
  public static void PonerId(string ruta, string id) {
    var link = new CShellLink();
    ((IPersistFile)link).Load(ruta, 2);
    var k = new PKEY { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };
    var v = new PVAR { vt = 31, p = Marshal.StringToCoTaskMemUni(id) };
    var ps = (IPropStore)link;
    Marshal.ThrowExceptionForHR(ps.SetValue(ref k, ref v)); Marshal.ThrowExceptionForHR(ps.Commit());
    ((IPersistFile)link).Save(ruta, true);
    Marshal.FreeCoTaskMem(v.p);
  }
  public static string LeerId(string ruta) {
    var link = new CShellLink();
    ((IPersistFile)link).Load(ruta, 0);
    var k = new PKEY { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };
    PVAR v; ((IPropStore)link).GetValue(ref k, out v);
    return v.vt == 31 ? Marshal.PtrToStringUni(v.p) : null;
  }
}
"@
if ($deBrave) { $id = [Acceso]::LeerId($deBrave); if ($id) { $aumid = $id } }
# la app propia se presenta a Windows con su identificador (AUMID en src-tauri\src\main.rs)
if ($conTauri) { $aumid = 'Magu.GestorDeBiblioteca' }
$fijado = "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\Administrador de juegos.lnk"
# el fijado en la barra de tareas tambien pasa a abrir lo mismo que los otros dos
if (Test-Path -LiteralPath $fijado) {
    $s = $ws.CreateShortcut($fijado)
    if ($conTauri) { $s.TargetPath = $exe; $s.Arguments = ''; $s.WorkingDirectory = $aqui }
    else { $s.TargetPath = $pythonw; $s.Arguments = '"' + $servidor + '"'; $s.WorkingDirectory = Join-Path $aqui 'app' }
    $s.Save()
}
foreach ($l in @($destinos | ForEach-Object { Join-Path $_ 'Administrador de juegos.lnk' }) + $fijado) {
    if (Test-Path -LiteralPath $l) { [Acceso]::PonerId($l, $aumid) }
}

& $poner -Carpeta $aqui -Icono proyectos -Descripcion 'Administrador de juegos: página local para ver, respaldar y modear los juegos' | Out-Null
if ($conTauri) { "Accesos directos listos (abren $exe)." } else { "Accesos directos listos (usa $pythonw)." }
