// Gestor de biblioteca: la app en su propia ventana (WebView2, sin Brave).
// El exe prende el servidor de Python de siempre (app\servidor.py) sin ventana de consola, muestra una pantalla
// de carga hasta que responde y lo apaga al salir. Si ya habia un servidor prendido, lo usa.
// Ademas: icono junto al reloj (la ventana se esconde ahi al cerrarla y la musica sigue), atajo global
// Ctrl+Alt+J para traerla, avisos de Windows y arranque con Windows (opcional, desde el menu del icono).
// Ctrl+Alt+M (22/12): el overlay de la musica, una ventanita encima del juego (ver overlay()).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Listener, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder, WindowEvent};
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

/// Prende o apaga "Repetir la intro al volver" (el menu del icono y la Configuracion de la pagina)
fn poner_intro(app: &tauri::AppHandle, si: bool) {
    app.state::<IntroAlVolver>().0.store(si, Ordering::Relaxed);
    let f = archivo_intro();
    let _ = if si {
        std::fs::create_dir_all(f.parent().unwrap()).and_then(|_| std::fs::write(&f, b"1"))
    } else {
        std::fs::remove_file(&f)
    };
}

/// El overlay de la musica (Ctrl+Alt+M) se puede apagar desde la Configuracion de la pagina (23/12): ni el atajo ni
/// el aviso al cambiar de tema lo abren. Se guarda en datos\overlay-apagado (si el archivo existe, esta apagado)
struct OverlayApagado(AtomicBool);
fn archivo_sin_overlay() -> PathBuf {
    carpeta_datos().join("datos").join("overlay-apagado")
}
fn poner_overlay(app: &tauri::AppHandle, prendido: bool) {
    app.state::<OverlayApagado>().0.store(!prendido, Ordering::Relaxed);
    let f = archivo_sin_overlay();
    let _ = if prendido {
        std::fs::remove_file(&f)
    } else {
        std::fs::create_dir_all(f.parent().unwrap()).and_then(|_| std::fs::write(&f, b"1"))
    };
    if !prendido {
        if let Some(v) = app.get_webview_window("overlay") {
            let _ = v.hide();
        }
    }
}
/// Lo que la Configuracion de la pagina muestra de la app de escritorio
fn estado_config(h: &tauri::AppHandle) -> serde_json::Value {
    serde_json::json!({
        "arranque": h.autolaunch().is_enabled().unwrap_or(false),
        "intro": h.state::<IntroAlVolver>().0.load(Ordering::Relaxed),
        "overlay": !h.state::<OverlayApagado>().0.load(Ordering::Relaxed),
    })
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
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    // Windows (NSIS): al lado del exe. Linux (.deb y AppImage): Tauri pone los recursos en
    // <prefijo>/lib/<producto>/ (el exe esta en <prefijo>/bin), y en una AppImage todo cuelga de $APPDIR
    let mut lugares = vec![dir.join("paquete")];
    if let Some(lib) = dir.parent().map(|p| p.join("lib")) {
        lugares.push(lib.join("Save Room").join("paquete"));
        lugares.push(lib.join("save-room").join("paquete"));
        if let Ok(rd) = std::fs::read_dir(&lib) {
            lugares.extend(rd.flatten().map(|e| e.path().join("paquete")));
        }
    }
    if let Some(a) = std::env::var_os("APPDIR") {
        let a = PathBuf::from(a).join("usr").join("lib");
        lugares.push(a.join("Save Room").join("paquete"));
        lugares.push(a.join("save-room").join("paquete"));
    }
    lugares.into_iter().find(|d| d.join("app").join("servidor.py").is_file())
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
        #[cfg(windows)]
        if let Some(a) = std::env::var_os("APPDATA") {
            return PathBuf::from(a).join("Save Room");
        }
        // Linux: $XDG_DATA_HOME/Save Room o ~/.local/share/Save Room
        #[cfg(not(windows))]
        {
            let x = std::env::var_os("XDG_DATA_HOME").filter(|v| !v.is_empty()).map(PathBuf::from).or_else(|| {
                std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share"))
            });
            if let Some(x) = x {
                return x.join("Save Room");
            }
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

/// Linux: no hay consola que esconder ni Python propio en el paquete; el python3 del sistema
#[cfg(not(windows))]
fn pythonw() -> PathBuf {
    let appdir = std::env::var_os("APPDIR").map(PathBuf::from);
    if let Ok(path) = std::env::var("PATH") {
        for d in std::env::split_paths(&path) {
            let p = d.join("python3");
            if p.is_file() && !appdir.as_ref().is_some_and(|a| d.starts_with(a)) {
                return p;
            }
        }
    }
    PathBuf::from("/usr/bin/python3")
}

/// pythonw (sin consola): el que trae el instalador, el del PATH, o el de la instalacion de siempre
#[cfg(windows)]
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
    #[cfg(not(windows))]
    limpiar_entorno_appimage(&mut c);
    c.spawn().ok()
}

/// En una AppImage, el lanzador apunta PYTHONHOME, PYTHONPATH, LD_LIBRARY_PATH, PATH y las de GTK adentro de la
/// AppImage: el python3 del sistema no arranca asi ("No module named 'encodings'"), y lo que abra el servidor
/// (juegos, xdg-open) tampoco tiene por que heredarlas. Se sacan esas rutas; APPIMAGE queda (la usan las actualizaciones)
#[cfg(not(windows))]
fn limpiar_entorno_appimage(c: &mut Command) {
    let Some(appdir) = std::env::var_os("APPDIR") else { return };
    let a = appdir.to_string_lossy().into_owned();
    if a.is_empty() {
        return;
    }
    for (k, v) in std::env::vars_os() {
        let (k, v) = (k.to_string_lossy().into_owned(), v.to_string_lossy().into_owned());
        if k == "APPIMAGE" || !v.contains(&a) {
            continue;
        }
        let resto: Vec<&str> = v.split(':').filter(|p| !p.is_empty() && !p.contains(&a)).collect();
        if resto.is_empty() || k.starts_with("PYTHON") || k == "APPDIR" {
            c.env_remove(&k);
        } else {
            c.env(&k, resto.join(":"));
        }
    }
    c.env_remove("PYTHONDONTWRITEBYTECODE");
}

/// Trae la ventana al frente (desde el icono, el atajo o al abrir el Gestor de nuevo)
fn mostrar(app: &AppHandle) {
    if let Some(v) = app.get_webview_window("main") {
        // estaba escondida junto al reloj y la intro al volver esta prendida: la pagina la repite
        let escondida = !v.is_visible().unwrap_or(true);
        if escondida && app.state::<IntroAlVolver>().0.load(Ordering::Relaxed) {
            let _ = app.emit("mostrada", ());
        }
        let _ = v.show();
        let _ = v.unminimize();
        let _ = v.set_focus();
        // y si no, la entrada corta (WebView2 no siempre avisa a la pagina que estuvo oculta)
        if escondida {
            let _ = app.emit("vuelta", ());
        }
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

/// El overlay de la musica (Ctrl+Alt+M): una ventanita transparente arriba a la derecha del monitor principal,
/// siempre encima y sin tomar el foco (el juego sigue al frente y no se minimiza). Anda con juegos en ventana o en
/// pantalla completa sin bordes; en pantalla completa exclusiva Windows no deja dibujar encima.
/// La pagina (web/overlay.html, servida por Python) no reproduce nada: habla con la ventana principal por eventos.
/// `auto`: se abrio solo porque cambio el tema mientras jugas (si ya estaba a la vista, no se esconde).
// la ventana deja 18 px de aire alrededor de la tarjeta para la sombra (overlay.html)
const OVERLAY_ANCHO: f64 = 490.0;
const OVERLAY_ALTO: f64 = 164.0;
fn overlay(app: &AppHandle, auto: bool) {
    if app.state::<OverlayApagado>().0.load(Ordering::Relaxed) {
        return;
    }
    let v = match app.get_webview_window("overlay") {
        Some(v) => {
            if v.is_visible().unwrap_or(false) {
                if !auto {
                    let _ = v.hide(); // el atajo otra vez: se va
                } else {
                    let _ = app.emit_to("overlay", "overlay-mostrar", auto);
                }
                return;
            }
            v
        }
        None => {
            let Ok(url) = "http://127.0.0.1:47820/overlay".parse() else { return };
            match WebviewWindowBuilder::new(app, "overlay", WebviewUrl::External(url))
                .title("Save Room: música")
                .inner_size(OVERLAY_ANCHO, OVERLAY_ALTO)
                .decorations(false)
                .transparent(true)
                .shadow(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .resizable(false)
                .focusable(false)
                .focused(false)
                .visible(false)
                .build()
            {
                Ok(v) => v,
                Err(_) => return,
            }
        }
    };
    if let Ok(Some(m)) = v.primary_monitor() {
        let esc = m.scale_factor();
        let (p, t) = (m.position(), m.size());
        let x = p.x + t.width as i32 - ((OVERLAY_ANCHO + 2.0) * esc) as i32;
        let y = p.y + (2.0 * esc) as i32;
        let _ = v.set_position(PhysicalPosition::new(x, y));
    }
    let _ = v.set_always_on_top(true); // de nuevo: algunos juegos sin bordes tambien se ponen encima de todo
    let _ = v.show();
    let _ = app.emit_to("overlay", "overlay-mostrar", auto);
}

/// NetGaming: un juego web en una ventana propia de Save Room, maximizada. La pagina avisa con el evento
/// "netgaming-abrir" y {url, titulo}; solo se aceptan direcciones https. La ventana no figura en capabilities, asi que
/// la pagina del juego no puede llamar a nada de Tauri. Si ya estaba abierta, cambia de juego en la misma.
fn netgaming(app: &AppHandle, url: &str, titulo: &str) {
    let Ok(url) = url.parse::<tauri::Url>() else { return };
    if url.scheme() != "https" {
        return;
    }
    let titulo = format!("NetGaming · {}", titulo.chars().take(80).collect::<String>());
    if let Some(v) = app.get_webview_window("netgaming") {
        let _ = v.navigate(url);
        let _ = v.set_title(&titulo);
        let _ = v.show();
        let _ = v.unminimize();
        let _ = v.set_focus();
        return;
    }
    let _ = WebviewWindowBuilder::new(app, "netgaming", WebviewUrl::External(url))
        .title(&titulo)
        .inner_size(1280.0, 800.0)
        .min_inner_size(640.0, 400.0)
        .center()
        .maximized(true)
        .focused(true)
        .build();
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
                .with_handler(|app, atajo, ev| {
                    if ev.state() == ShortcutState::Pressed {
                        if atajo.key == Code::KeyM {
                            let h = app.clone();
                            let _ = app.run_on_main_thread(move || overlay(&h, false));
                        } else {
                            alternar(app);
                        }
                    }
                })
                .build(),
        )
        .manage(Servidor(Mutex::new(prender_servidor())))
        .manage(IntroAlVolver(AtomicBool::new(archivo_intro().is_file())))
        .manage(OverlayApagado(AtomicBool::new(archivo_sin_overlay().is_file())))
        .setup(move |app| {
            // Ctrl+Alt+J: trae el Gestor desde cualquier lado (o lo esconde si ya esta al frente)
            // dos toques en la X de la ventana: la pagina avisa "salir" y se sale del todo, como "Salir" en el menu
            // del icono (es un evento y no un comando: a la pagina, que viene del servidor local, Tauri no le deja
            // llamar comandos propios sin un permiso aparte)
            let h = app.handle().clone();
            app.listen_any("salir", move |_| h.exit(0));
            let _ = app.global_shortcut().register(Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyJ));
            // Ctrl+Alt+M: el overlay de la musica. La pagina del overlay pide esconderse sola; la principal lo abre
            // sola un momento cuando cambia el tema mientras jugas
            let _ = app.global_shortcut().register(Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyM));
            let h = app.handle().clone();
            app.listen_any("overlay-esconder", move |_| {
                if let Some(v) = h.get_webview_window("overlay") {
                    let _ = v.hide();
                }
            });
            let h = app.handle().clone();
            app.listen_any("overlay-auto", move |_| {
                let h2 = h.clone();
                let _ = h.run_on_main_thread(move || overlay(&h2, true)); // las ventanas se crean en el hilo principal
            });

            let h = app.handle().clone();
            app.listen_any("netgaming-abrir", move |ev| {
                let Ok(d) = serde_json::from_str::<serde_json::Value>(ev.payload()) else { return };
                let url = d["url"].as_str().unwrap_or("").to_string();
                let titulo = d["titulo"].as_str().unwrap_or("").to_string();
                let h2 = h.clone();
                let _ = h.run_on_main_thread(move || netgaming(&h2, &url, &titulo));
            });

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

            // la Configuracion de la pagina (22/12): pide como estan "Abrir con Windows" y "Repetir la intro" y los
            // cambia; el menu del icono se tilda igual. Eventos y no comandos, como "salir" (ver arriba)
            let h = app.handle().clone();
            app.listen_any("config-pedir", move |_| {
                let _ = h.emit("config-estado", estado_config(&h));
            });
            let h = app.handle().clone();
            app.listen_any("config-overlay", move |ev| {
                poner_overlay(&h, ev.payload().trim() == "true");
                let _ = h.emit("config-estado", estado_config(&h));
            });
            let (h, item) = (app.handle().clone(), arranque.clone());
            app.listen_any("config-arranque", move |ev| {
                let si = ev.payload().trim() == "true";
                let al = h.autolaunch();
                let _ = if si { al.enable() } else { al.disable() };
                let ahora = al.is_enabled().unwrap_or(si);
                let item = item.clone();
                let _ = h.run_on_main_thread(move || { let _ = item.set_checked(ahora); });
                let _ = h.emit("config-estado", estado_config(&h));
            });
            let (h, item) = (app.handle().clone(), intro.clone());
            app.listen_any("config-intro", move |ev| {
                let si = ev.payload().trim() == "true";
                poner_intro(&h, si);
                let item = item.clone();
                let _ = h.run_on_main_thread(move || { let _ = item.set_checked(si); });
                let _ = h.emit("config-estado", estado_config(&h));
            });
            TrayIconBuilder::with_id("gestor")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Save Room")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, ev| match ev.id().as_ref() {
                    "abrir" => mostrar(app),
                    // con la ventana a la vista, la pagina hace su despedida (1,2 s) y avisa "salir"; si no contesta en
                    // 2,5 s se sale igual. Escondida, se sale de una
                    "salir" => {
                        let visible = app.get_webview_window("main").and_then(|v| v.is_visible().ok()).unwrap_or(false);
                        if !visible {
                            app.exit(0);
                        } else {
                            let _ = app.emit_to("main", "despedir", ());
                            let h = app.clone();
                            std::thread::spawn(move || {
                                std::thread::sleep(std::time::Duration::from_millis(2500));
                                h.exit(0);
                            });
                        }
                    }
                    "arranque" => {
                        let al = app.autolaunch();
                        let si = !al.is_enabled().unwrap_or(false);
                        let _ = if si { al.enable() } else { al.disable() };
                        let _ = arranque_item.set_checked(al.is_enabled().unwrap_or(si));
                    }
                    "intro" => {
                        let si = !app.state::<IntroAlVolver>().0.load(Ordering::Relaxed);
                        poner_intro(app, si);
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
