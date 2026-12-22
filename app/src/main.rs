//! La ventana del Publicador. Todo lo que hace está en el motor; aquí sólo se le pone cara.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use motor::{ajustes, entorno, ficha, pasos, revisar, trabajo, util::json as leer_json};
use serde_json::{json, Value};
use std::sync::Mutex;
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

type R<T> = Result<T, String>;
fn ruta_revision() -> std::path::PathBuf { ajustes::datos().join("revision.json") }

#[tauri::command(async)]
fn estado() -> Value {
    let mut a = ajustes::ajustes();
    a.programas.clear(); a.proyectos.clear();
    json!({ "revision": Some(leer_json(&ruta_revision())).filter(Value::is_object), "trabajo": trabajo::actual(), "ajustes": a, "version": env!("CARGO_PKG_VERSION") })
}
#[tauri::command(async)]
fn revisar(fresco: bool) -> R<Value> {
    static UNA: Mutex<()> = Mutex::new(()); // Dos revisiones a la vez harían el trabajo dos veces.
    let _u = UNA.lock().unwrap_or_else(|e| e.into_inner());
    if fresco { revisar::olvidar(); }
    let r = json!(revisar::revisar_todo()?);
    ajustes::guardar_json(&ruta_revision(), &r)?;
    Ok(r)
}
#[tauri::command(async)]
fn publicar(carpeta: String, pasos: Vec<String>) -> R<Value> { trabajo::publicar(&carpeta, &pasos).map(|t| json!(t)) }
#[tauri::command(async)]
fn parar() { trabajo::parar(); }
#[tauri::command(async)]
fn cambiar_proyecto(carpeta: String, cambios: Value) -> R<Value> {
    revisar::revisar_proyecto(&carpeta)?; // Comprueba que existe antes de guardar nada.
    let texto = |k: &str| cambios[k].as_str().map(str::to_string);
    if let Some(s) = texto("slug") { if s.len() > 49 || s.is_empty() || !s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') || s.starts_with('-') { return Err("La dirección sólo admite letras, números y guiones.".into()); } }
    if let Some(s) = texto("captura") { if s.len() > 80 || s.starts_with('/') || s.contains("..") || !s.chars().all(|c| c.is_ascii_alphanumeric() || "/_.#?=-".contains(c)) { return Err("Escribe una ruta dentro de la demo, por ejemplo «demo/».".into()); } }
    ajustes::cambiar_proyecto(&carpeta, |p| {
        if let Some(v) = cambios["fuera"].as_bool() { p.fuera = v; }
        if let Some(v) = cambios["privado"].as_bool() { p.privado = Some(v); }
        if let Some(s) = texto("slug") { p.slug = Some(s); }
        if let Some(s) = texto("captura") { p.captura = s; }
        if let Some(l) = cambios["noAplica"].as_array() { p.no_aplica = l.iter().filter_map(Value::as_str).filter(|k| ajustes::PASOS.contains(k)).map(String::from).collect(); }
    })?;
    revisar::revisar_proyecto(&carpeta).map(|p| json!(p))
}
#[tauri::command(async)]
fn leer_ficha(carpeta: String) -> R<Option<Value>> { Ok(ajustes::leer_ficha(&revisar::revisar_proyecto(&carpeta)?.slug)) }
#[tauri::command(async)]
fn guardar_ficha(carpeta: String, ficha: Value) -> R<Value> {
    let f = ficha::limpiar(&ficha)?;
    ajustes::guardar_ficha(&revisar::revisar_proyecto(&carpeta)?.slug, &f)?;
    Ok(json!({ "ficha": f, "proyecto": revisar::revisar_proyecto(&carpeta)? }))
}
#[tauri::command(async)]
fn previa(carpeta: String) -> R<Option<String>> { Ok(pasos::previa(&revisar::revisar_proyecto(&carpeta)?, "http://archivos.localhost")) }
#[tauri::command(async)]
fn guardar_ajustes(valores: Value) -> Result<Value, Value> { revisar::olvidar(); ajustes::guardar_ajustes(&valores).map(|mut a| { a.programas.clear(); a.proyectos.clear(); json!(a) }) }
#[tauri::command(async)]
fn ver_entorno() -> Value { entorno::entorno() }
#[tauri::command(async)]
fn ver_cloudflare() -> bool { entorno::cloudflare() }
#[tauri::command(async)]
fn mirar_portfolio(dir: String) -> &'static str { entorno::mirar_portfolio(&dir) }
#[tauri::command(async)]
fn conectar(servicio: String) -> R<()> { entorno::conectar(&servicio) }
#[tauri::command(async)]
fn elegir_carpeta(app: tauri::AppHandle, titulo: String) -> Option<String> {
    app.dialog().file().set_title(titulo).blocking_pick_folder().and_then(|p| p.into_path().ok()).map(|p| p.to_string_lossy().into_owned())
}
/// Abre un enlace en el navegador de siempre. Sólo webs.
#[tauri::command(async)]
fn abrir(url: String) -> R<()> {
    let buena = url.strip_prefix("https://").or(url.strip_prefix("http://")).is_some_and(|r| !r.is_empty() && !url.contains(|c: char| c.is_whitespace() || c.is_control() || c == '"'));
    if !buena { return Err("Ese enlace no es una web.".into()); }
    motor::ordenes::callado("rundll32.exe").args(["url.dll,FileProtocolHandler", &url]).spawn().map(drop).map_err(|e| e.to_string())
}

/// Pinta la barra de título del mismo color que la aplicación (Windows 11; en Windows 10 se queda oscura).
#[cfg(windows)]
fn pintar_barra(v: &tauri::WebviewWindow) {
    use windows_sys::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_CAPTION_COLOR};
    if let Ok(h) = v.hwnd() {
        for (que, color) in [(DWMWA_CAPTION_COLOR, 0x0010_0c0au32), (DWMWA_BORDER_COLOR, 0x0036_2a23)] { unsafe { DwmSetWindowAttribute(h.0 as _, que as u32, std::ptr::from_ref(&color).cast(), 4); } }
    }
}

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| if let Some(v) = app.get_webview_window("main") { let _ = v.unminimize(); let _ = v.set_focus(); }))
        .plugin(tauri_plugin_dialog::init())
        .register_uri_scheme_protocol("archivos", |_, pide| {
            let ruta = percent(pide.uri().path());
            let (codigo, tipo, cuerpo) = entorno::archivo(&ruta).map_or((404, "text/plain", vec![]), |(t, b)| (200, t, b));
            tauri::http::Response::builder().status(codigo).header("content-type", tipo).header("access-control-allow-origin", "*").header("cache-control", "no-cache").body(cuerpo).unwrap_or_default()
        })
        .invoke_handler(tauri::generate_handler![estado, revisar, publicar, parar, cambiar_proyecto, leer_ficha, guardar_ficha, previa, guardar_ajustes, ver_entorno, ver_cloudflare, mirar_portfolio, conectar, elegir_carpeta, abrir])
        .setup(|app| {
            let a = app.handle().clone();
            trabajo::escuchar(move |tipo, v| { let _ = a.emit(tipo, v); });
            #[cfg(windows)]
            if let Some(v) = app.get_webview_window("main") { pintar_barra(&v); }
            Ok(())
        })
        .on_window_event(|v, e| if let WindowEvent::CloseRequested { api, .. } = e {
            if !trabajo::ocupado() { return; }
            // Cerrar a mitad de una publicación la cortaría sin avisar.
            api.prevent_close();
            let app = v.app_handle().clone();
            let nombre = trabajo::actual().map_or_else(String::new, |t| t.nombre);
            v.dialog().message(format!("Se está publicando {nombre}. Si cierras ahora, se queda a medias.")).title("Publicador").buttons(MessageDialogButtons::OkCancelCustom("Parar y cerrar".into(), "Seguir publicando".into()))
                .show(move |si| if si { std::thread::spawn(move || { trabajo::parar(); while trabajo::ocupado() { std::thread::sleep(std::time::Duration::from_millis(50)); } app.exit(0); }); });
        })
        .run(tauri::generate_context!());
    if let Err(e) = app { eprintln!("No se puede abrir la ventana: {e}"); std::process::exit(1); }
}

/// Deshace el %XX de una dirección.
fn percent(t: &str) -> String {
    let (b, mut v, mut i) = (t.as_bytes(), Vec::with_capacity(t.len()), 0);
    while i < b.len() {
        if b[i] == b'%' { if let Some(n) = t.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok()) { v.push(n); i += 3; continue; } }
        v.push(b[i]); i += 1;
    }
    String::from_utf8_lossy(&v).into_owned()
}
