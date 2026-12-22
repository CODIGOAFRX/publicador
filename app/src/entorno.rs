//! Qué hay instalado en el equipo y con qué cuentas está conectado.
use crate::{ajustes::ajustes, capturas::navegador, ordenes::{orden, Freno, Orden}, re, tarjeta, trabajo::emitir, util::lee};
use serde_json::{json, Value};
use std::{path::Path, sync::Mutex, thread, time::Duration};

fn version(programa: &str) -> Option<String> {
    let s = orden(programa, &["--version"], Orden { limite: Some(Duration::from_secs(10)), ..Default::default() }).ok()?.salida;
    re!(r"\d+\.\d+(\.\d+)?").find(&s).map(|m| m.as_str().into())
}
/// Lo que se sabe al momento: programas y cuenta de GitHub.
pub fn entorno() -> Value {
    let (git, gh, node) = thread::scope(|s| { let (a, b, c) = (s.spawn(|| version("git")), s.spawn(|| version("gh")), s.spawn(|| version("node"))); (a.join().ok().flatten(), b.join().ok().flatten(), c.join().ok().flatten()) });
    let cuenta = gh.as_ref().and_then(|_| orden("gh", &["api", "user", "--jq", ".login"], Orden { limite: Some(Duration::from_secs(12)), ..Default::default() }).ok()).map(|s| s.salida.trim().to_string()).filter(|c| !c.is_empty());
    json!({ "git": git, "gh": gh, "node": node, "navegador": navegador().is_some(), "github": cuenta })
}
/// Wrangler tarda unos segundos en contestar: se pregunta aparte.
pub fn cloudflare() -> bool {
    orden("wrangler", &["whoami"], Orden { tolera: true, limite: Some(Duration::from_secs(60)), ..Default::default() }).is_ok_and(|s| s.codigo == 0 && !format!("{}{}", s.salida, s.errores).contains("not authenticated"))
}
/// Si un portfolio dice dónde van las tarjetas: «propio», «marca», «falta» o «no».
pub fn mirar_portfolio(dir: &str) -> &'static str {
    let h = lee(&Path::new(dir).join("index.html"));
    if h.is_empty() { "no" } else if tarjeta::es_propio(&h) { "propio" } else if h.contains(tarjeta::MARCA) || h.contains("<!-- publicador:inicio") { "marca" } else { "falta" }
}

static CONEXION: Mutex<Option<Freno>> = Mutex::new(None);
/// Inicia sesión en GitHub o en Cloudflare con su propio programa. Va contando el avance con el evento «conexion».
pub fn conectar(servicio: &str) -> Result<(), String> {
    let (programa, args): (&'static str, &'static [&'static str]) = match servicio {
        "github" => ("gh", &["auth", "login", "--hostname", "github.com", "--git-protocol", "https", "--web"]),
        "cloudflare" => ("wrangler", &["login"]),
        _ => return Err("No conozco ese servicio.".into()),
    };
    let servicio = servicio.to_string();
    let freno = Freno::default();
    if let Some(viejo) = CONEXION.lock().unwrap_or_else(|e| e.into_inner()).replace(freno.clone()) { viejo.store(true, std::sync::atomic::Ordering::Relaxed); }
    thread::spawn(move || {
        let cuenta = |l: &str| {
            let codigo = re!(r"\b[A-Z0-9]{4}-[A-Z0-9]{4}\b").find(l).map(|m| m.as_str());
            let url = re!(r"https://\S+").find(l).map(|m| m.as_str());
            if codigo.is_some() || url.is_some() { emitir("conexion", json!({ "servicio": servicio, "codigo": codigo, "url": url })); }
        };
        let r = orden(programa, args, Orden { linea: Some(&cuenta), freno: Some(freno), limite: Some(Duration::from_secs(300)), ..Default::default() });
        if programa == "gh" && r.is_ok() { let _ = orden("gh", &["auth", "setup-git"], Orden { tolera: true, ..Default::default() }); }
        emitir("conexion", json!({ "servicio": servicio, "fin": true, "error": r.err() }));
    });
    Ok(())
}

/// Un archivo del portfolio o de las capturas de un proyecto, para enseñarlo en la ventana. Nunca sale de esas carpetas.
pub fn archivo(ruta: &str) -> Option<(&'static str, Vec<u8>)> {
    let a = ajustes();
    let r = ruta.trim_start_matches('/');
    let (base, dentro) = match r.strip_prefix("capturas/").and_then(|x| x.split_once('/')) {
        Some((carpeta, f)) if !carpeta.contains("..") => (a.raiz().join(carpeta).join("docs").join("capturas"), f),
        _ => (a.portfolio()?, r),
    };
    let tipo = match dentro.rsplit_once('.')?.1.to_lowercase().as_str() { "webp" => "image/webp", "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "avif" => "image/avif", "svg" => "image/svg+xml", "css" => "text/css; charset=utf-8", "woff2" => "font/woff2", _ => return None };
    let (base, f) = (base.canonicalize().ok()?, base.join(dentro).canonicalize().ok()?);
    if !f.starts_with(&base) || f.components().any(|c| c.as_os_str() == ".git") { return None; }
    std::fs::read(f).ok().map(|b| (tipo, b))
}
