// Gestor de biblioteca: la app en su propia ventana (WebView2, sin Brave).
// El exe prende el servidor de Python de siempre (app\servidor.py) sin ventana de consola, muestra una pantalla
// de carga hasta que responde y lo apaga al salir. Si ya habia un servidor prendido, lo usa.
// Ademas: icono junto al reloj (la ventana se esconde ahi al cerrarla y la musica sigue), atajo global
// Ctrl+Alt+J para traerla, avisos de Windows y arranque con Windows (opcional, desde el menu del icono).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Listener, Manager, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const SIN_VENTANA: u32 = 0x0800_0000; // CREATE_NO_WINDOW

struct Servidor(Mutex<Option<Child>>);

/// "Repetir la intro al volver" (menu del icono): apagado de entrada. Se guarda en datos\intro-al-volver
/// (si el archivo existe, esta prendido)
struct IntroAlVolver(AtomicBool);
fn archivo_intro() -> PathBuf {
    carpeta_datos().join("datos").join("intro-al-volver")
}

/// El identificador de la app para Windows: el mismo que tienen los accesos directos (instalar-accesos.ps1),
/// asi la ventana se junta con el icono fijado en la barra de tareas en vez de aparecer aparte
pub const AUMID: &str = "Magu.GestorDeBiblioteca";

#[cfg(windows)]
#[link(name = "shell32")]
extern "system" {
    fn SetCurrentProcessExplicitAppUserModelID(id: *const u16) -> i32;
}

/// Instalada (con el instalador): el codigo y un Python propio van al lado del exe, en paquete\
/// (los arma armar-instalador.ps1)
/// Ojo: al compilar, Tauri tambien copia paquete\ al lado del exe de target\release. Por eso manda el proyecto:
/// si el exe esta adentro de la carpeta del proyecto, se usan los datos de siempre aunque haya un paquete al lado.
fn paquete() -> Option<PathBuf> {
    if proyecto().is_some() {
        return None;
    }
    let d = std::env::current_exe().ok()?.parent()?.join("paquete");
    d.join("app").join("servidor.py").is_file().then_some(d)
}

/// La carpeta del proyecto (la que tiene app\servidor.py), subiendo desde el exe: target\debug o target\release
fn proyecto() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    exe.ancestors().skip(1).find(|d| d.join("app").join("servidor.py").is_file()).map(Path::to_path_buf)
}

/// Donde se guardan los datos: instalada, en %APPDATA%\Save Room (asi actualizar o desinstalar no los borra);
/// si no, en la carpeta del proyecto como siempre
fn carpeta_datos() -> PathBuf {
    if paquete().is_some() {
        if let Some(a) = std::env::var_os("APPDATA") {
            return PathBuf::from(a).join("Save Room");
        }
    }
    carpeta_proyecto()
}

/// La carpeta del codigo: el paquete si esta instalada; si no, la que tiene app\servidor.py subiendo desde
/// el exe (sirve en target\debug y target\release). Si no aparece, la del codigo fuente.
fn carpeta_proyecto() -> PathBuf {
    if let Some(p) = proyecto().or_else(paquete) {
        return p;
    }
    Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf()
}

/// pythonw (sin consola): el que trae el instalador, el del PATH, o el de la instalacion de siempre
fn pythonw() -> PathBuf {
    if let Some(p) = paquete() {
        let x = p.join("python").join("pythonw.exe");
        if x.is_file() {
            return x;
        }
    }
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
    if paquete().is_some() {
        c.env("SAVE_ROOM_DATOS", carpeta_datos());
    }
    #[cfg(windows)]
    c.creation_flags(SIN_VENTANA);
    c.spawn().ok()
}

/// Trae la ventana al frente (desde el icono, el atajo o al abrir el Gestor de nuevo)
fn mostrar(app: &AppHandle) {
    if let Some(v) = app.get_webview_window("main") {
        // estaba escondida junto al reloj y la intro al volver esta prendida: la pagina la repite
        if !v.is_visible().unwrap_or(true) && app.state::<IntroAlVolver>().0.load(Ordering::Relaxed) {
            let _ = app.emit("mostrada", ());
        }
        let _ = v.show();
        let _ = v.unminimize();
        let _ = v.set_focus();
    }
}

/// La ventana esta a la vista: si esta, el atajo la esconde; si no, la trae
fn alternar(app: &AppHandle) {
    if let Some(v) = app.get_webview_window("main") {
        if v.is_visible().unwrap_or(false) && v.is_focused().unwrap_or(false) {
            let _ = v.hide();
        } else {
            mostrar(app);
        }
    }
}

fn main() {
    #[cfg(windows)]
    unsafe {
        let id: Vec<u16> = AUMID.encode_utf16().chain(std::iter::once(0)).collect();
        SetCurrentProcessExplicitAppUserModelID(id.as_ptr());
    }
    let minimizado = std::env::args().any(|a| a == "--minimizado");
    tauri::Builder::default()
        // un solo Gestor: si se abre de nuevo, se trae al frente la ventana que ya estaba
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| mostrar(app)))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--minimizado"])))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _atajo, ev| {
                    if ev.state() == ShortcutState::Pressed {
                        alternar(app);
                    }
                })
                .build(),
        )
        .manage(Servidor(Mutex::new(prender_servidor())))
        .manage(IntroAlVolver(AtomicBool::new(archivo_intro().is_file())))
        .setup(move |app| {
            // Ctrl+Alt+J: trae el Gestor desde cualquier lado (o lo esconde si ya esta al frente)
            // dos toques en la X de la ventana: la pagina avisa "salir" y se sale del todo, como "Salir" en el menu
            // del icono (es un evento y no un comando: a la pagina, que viene del servidor local, Tauri no le deja
            // llamar comandos propios sin un permiso aparte)
            let h = app.handle().clone();
            app.listen_any("salir", move |_| h.exit(0));
            let _ = app.global_shortcut().register(Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyJ));

            // el icono junto al reloj, con su menu
            let auto = app.autolaunch().is_enabled().unwrap_or(false);
            if auto {
                // se anota de nuevo: si el exe cambio de lugar o de nombre, Windows abre el de ahora
                let _ = app.autolaunch().enable();
            }
            let abrir = MenuItem::with_id(app, "abrir", "Abrir Save Room", true, None::<&str>)?;
            let play = MenuItem::with_id(app, "play", "Pausar o seguir la música", true, None::<&str>)?;
            let sig = MenuItem::with_id(app, "sig", "Siguiente tema", true, None::<&str>)?;
            let jugar = MenuItem::with_id(app, "jugar", "Jugar a lo último", true, None::<&str>)?;
            let arranque = CheckMenuItem::with_id(app, "arranque", "Abrir con Windows (minimizado)", true, auto, None::<&str>)?;
            let con_intro = archivo_intro().is_file();
            let intro = CheckMenuItem::with_id(app, "intro", "Repetir la intro al volver", true, con_intro, None::<&str>)?;
            let salir = MenuItem::with_id(app, "salir", "Salir", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let sep3 = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(app, &[&abrir, &sep1, &play, &sig, &jugar, &sep2, &arranque, &intro, &sep3, &salir])?;
            let arranque_item = arranque.clone();
            let intro_item = intro.clone();
            TrayIconBuilder::with_id("gestor")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Save Room")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, ev| match ev.id().as_ref() {
                    "abrir" => mostrar(app),
                    "salir" => app.exit(0),
                    "arranque" => {
                        let al = app.autolaunch();
                        let si = !al.is_enabled().unwrap_or(false);
                        let _ = if si { al.enable() } else { al.disable() };
                        let _ = arranque_item.set_checked(al.is_enabled().unwrap_or(si));
                    }
                    "intro" => {
                        let si = !app.state::<IntroAlVolver>().0.load(Ordering::Relaxed);
                        app.state::<IntroAlVolver>().0.store(si, Ordering::Relaxed);
                        let f = archivo_intro();
                        let _ = if si {
                            std::fs::create_dir_all(f.parent().unwrap()).and_then(|_| std::fs::write(&f, b"1"))
                        } else {
                            std::fs::remove_file(&f)
                        };
                        let _ = intro_item.set_checked(si);
                    }
                    // lo de la musica y Jugar lo hace la pagina
                    otro => {
                        let _ = app.emit("bandeja", otro.to_string());
                    }
                })
                .on_tray_icon_event(|icono, ev| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                        mostrar(icono.app_handle());
                    }
                })
                .build(app)?;

            if minimizado {
                // abierto con Windows: queda junto al reloj, sin ventana (la musica de fondo arranca igual)
                if let Some(v) = app.get_webview_window("main") {
                    let _ = v.hide();
                }
            }
            Ok(())
        })
        // cerrar la ventana la esconde junto al reloj (la musica sigue); "Salir" del menu la cierra de verdad
        .on_window_event(|v, ev| {
            if let WindowEvent::CloseRequested { api, .. } = ev {
                api.prevent_close();
                let _ = v.hide();
            }
        })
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
