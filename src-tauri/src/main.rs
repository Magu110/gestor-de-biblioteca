// Gestor de biblioteca: la app en su propia ventana (WebView2, sin Brave).
// El exe prende el servidor de Python de siempre (app\servidor.py) sin ventana de consola, muestra una pantalla
// de carga hasta que responde y lo apaga al cerrarse. Si ya habia un servidor prendido, lo usa.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::Manager;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const SIN_VENTANA: u32 = 0x0800_0000; // CREATE_NO_WINDOW

struct Servidor(Mutex<Option<Child>>);

/// La carpeta del proyecto: la que tiene app\servidor.py, subiendo desde el exe (sirve en target\debug y
/// target\release). Si no aparece, la del codigo fuente.
fn carpeta_proyecto() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        for d in exe.ancestors() {
            if d.join("app").join("servidor.py").is_file() {
                return d.to_path_buf();
            }
        }
    }
    Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf()
}

/// pythonw (sin consola): el del PATH, o el de la instalacion de siempre
fn pythonw() -> PathBuf {
    if let Ok(path) = std::env::var("PATH") {
        for d in std::env::split_paths(&path) {
            let p = d.join("pythonw.exe");
            if p.is_file() && !d.to_string_lossy().contains("WindowsApps") {
                return p;
            }
        }
    }
    PathBuf::from(r"C:\Python314\pythonw.exe")
}

fn prender_servidor() -> Option<Child> {
    let app = carpeta_proyecto().join("app");
    let mut c = Command::new(pythonw());
    c.arg(app.join("servidor.py")).arg("--sin-ventana").current_dir(&app);
    #[cfg(windows)]
    c.creation_flags(SIN_VENTANA);
    c.spawn().ok()
}

/// El identificador de la app para Windows: el mismo que tienen los accesos directos (instalar-accesos.ps1),
/// asi la ventana se junta con el icono fijado en la barra de tareas en vez de aparecer aparte
pub const AUMID: &str = "Magu.GestorDeBiblioteca";

#[cfg(windows)]
#[link(name = "shell32")]
extern "system" {
    fn SetCurrentProcessExplicitAppUserModelID(id: *const u16) -> i32;
}

fn main() {
    #[cfg(windows)]
    unsafe {
        let id: Vec<u16> = AUMID.encode_utf16().chain(std::iter::once(0)).collect();
        SetCurrentProcessExplicitAppUserModelID(id.as_ptr());
    }
    tauri::Builder::default()
        // un solo Gestor: si se abre de nuevo, se trae al frente la ventana que ya estaba
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(v) = app.get_webview_window("main") {
                let _ = v.unminimize();
                let _ = v.set_focus();
            }
        }))
        .manage(Servidor(Mutex::new(prender_servidor())))
        .build(tauri::generate_context!())
        .expect("no se pudo abrir la ventana")
        .run(|app, ev| {
            if let tauri::RunEvent::Exit = ev {
                // el servidor se apaga solo al perder la pagina, pero asi no queda ni un instante de mas
                if let Some(mut c) = app.state::<Servidor>().0.lock().unwrap().take() {
                    let _ = c.kill();
                }
            }
        });
}
