//! Capturas con el Chrome o el Edge instalado, por su protocolo de depuración.
use crate::{ordenes::{callado, matar, Freno, PARADO}, util::ahora};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::{env, fs, io::{BufRead, BufReader}, net::TcpStream, path::{Path, PathBuf}, process::{Child, Stdio}, sync::{atomic::Ordering, mpsc}, thread, time::Duration};
use tungstenite::{stream::MaybeTlsStream, Message, WebSocket};

pub fn navegador() -> Option<PathBuf> {
    let base = |v: &str| env::var(v).unwrap_or_default();
    let (pf, pf86, local) = (base("ProgramFiles"), base("ProgramFiles(x86)"), base("LOCALAPPDATA"));
    let chrome = r"Google\Chrome\Application\chrome.exe";
    [Path::new(&pf).join(chrome), Path::new(&pf86).join(chrome), Path::new(&local).join(chrome), Path::new(&pf86).join(r"Microsoft\Edge\Application\msedge.exe"), Path::new(&pf).join(r"Microsoft\Edge\Application\msedge.exe")]
        .into_iter().find(|r| r.is_file())
}

pub struct Foto { pub nombre: String, pub datos: Vec<u8> }

struct Chrome { hijo: Child, perfil: PathBuf, ws: WebSocket<MaybeTlsStream<TcpStream>>, n: u64, cargadas: Vec<String>, freno: Freno }
impl Drop for Chrome {
    fn drop(&mut self) {
        matar(&mut self.hijo);
        // Carpeta temporal propia. Windows tarda un poco en soltarla.
        for _ in 0..10 { if fs::remove_dir_all(&self.perfil).is_ok() { break; } thread::sleep(Duration::from_millis(150)); }
    }
}
struct Pagina { ancho: u32, alto: u32, escala: f64, movil: bool }

impl Chrome {
    fn abrir(freno: Freno) -> Result<Self, String> {
        let exe = navegador().ok_or("No encuentro Chrome ni Edge para hacer las capturas.")?;
        let perfil = env::temp_dir().join(format!("publicador-{}-{}", std::process::id(), ahora()));
        let mut hijo = callado(&exe.to_string_lossy())
            .args(["--headless=new", "--remote-debugging-port=0", "--hide-scrollbars", "--mute-audio", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--lang=es-ES"])
            .arg(format!("--user-data-dir={}", perfil.display())).arg("about:blank").stdout(Stdio::null()).stderr(Stdio::piped()).spawn().map_err(|e| format!("No se puede abrir el navegador: {e}"))?;
        let (tx, rx) = mpsc::channel();
        let errores = BufReader::new(hijo.stderr.take().expect("stderr"));
        thread::spawn(move || for l in errores.lines().map_while(Result::ok) { if let Some((_, u)) = l.split_once("DevTools listening on ") { let _ = tx.send(u.trim().to_string()); } });
        let falla = |mut h: Child, m: &str| { matar(&mut h); Err(m.to_string()) };
        let Ok(url) = rx.recv_timeout(Duration::from_secs(15)) else { return falla(hijo, "El navegador no ha arrancado a tiempo.") };
        let Ok((ws, _)) = tungstenite::connect(&url) else { return falla(hijo, "No se puede hablar con el navegador.") };
        if let MaybeTlsStream::Plain(s) = ws.get_ref() { let _ = s.set_read_timeout(Some(Duration::from_millis(200))); }
        Ok(Self { hijo, perfil, ws, n: 0, cargadas: vec![], freno })
    }
    /// Lee un mensaje; None si no llega nada en 200 ms.
    fn escucha(&mut self) -> Result<Option<Value>, String> {
        if self.freno.load(Ordering::Relaxed) { return Err(PARADO.into()); }
        match self.ws.read() {
            Ok(Message::Text(t)) => {
                let v: Value = serde_json::from_str(&t).unwrap_or_default();
                if v["method"] == "Page.loadEventFired" { self.cargadas.push(v["sessionId"].as_str().unwrap_or("").into()); }
                Ok(Some(v))
            }
            Ok(_) => Ok(None),
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => Ok(None),
            Err(_) => Err("El navegador se ha cerrado.".into()),
        }
    }
    fn pide(&mut self, sesion: &str, metodo: &str, params: Value, limite: u64) -> Result<Value, String> {
        self.n += 1;
        let id = self.n;
        let mut m = json!({ "id": id, "method": metodo, "params": params });
        if !sesion.is_empty() { m["sessionId"] = sesion.into(); }
        self.ws.send(Message::text(m.to_string())).map_err(|_| "El navegador se ha cerrado.".to_string())?;
        let fin = ahora() + limite;
        while ahora() < fin {
            if let Some(v) = self.escucha()? { if v["id"] == id { return if v["error"].is_null() { Ok(v["result"].clone()) } else { Err(v["error"]["message"].as_str().unwrap_or("Fallo del navegador").into()) }; } }
        }
        Err(format!("El navegador no responde ({metodo})."))
    }
    fn espera(&mut self, ms: u64) -> Result<(), String> { let fin = ahora() + ms; while ahora() < fin { self.escucha()?; } Ok(()) }
    fn evalua(&mut self, s: &str, js: &str, limite: u64) -> Value {
        self.pide(s, "Runtime.evaluate", json!({ "expression": js, "awaitPromise": true, "returnByValue": true }), limite).map(|v| v["result"]["value"].clone()).unwrap_or_default()
    }
    fn pagina(&mut self, p: &Pagina, url: Option<&str>, html: Option<&str>) -> Result<(String, String), String> {
        let destino = self.pide("", "Target.createTarget", json!({ "url": "about:blank" }), 10_000)?["targetId"].as_str().unwrap_or("").to_string();
        let s = self.pide("", "Target.attachToTarget", json!({ "targetId": destino, "flatten": true }), 10_000)?["sessionId"].as_str().unwrap_or("").to_string();
        self.pide(&s, "Page.enable", json!({}), 10_000)?;
        self.pide(&s, "Emulation.setDeviceMetricsOverride", json!({ "width": p.ancho, "height": p.alto, "deviceScaleFactor": p.escala, "mobile": p.movil }), 10_000)?;
        if p.movil { self.pide(&s, "Emulation.setTouchEmulationEnabled", json!({ "enabled": true }), 10_000)?; }
        if let Some(h) = html {
            let marco = self.pide(&s, "Page.getFrameTree", json!({}), 10_000)?["frameTree"]["frame"]["id"].clone();
            self.pide(&s, "Page.setDocumentContent", json!({ "frameId": marco, "html": h }), 20_000)?;
        } else if let Some(u) = url {
            self.cargadas.retain(|x| *x != s);
            let r = self.pide(&s, "Page.navigate", json!({ "url": u }), 30_000)?;
            if let Some(e) = r["errorText"].as_str() { return Err(format!("No se puede abrir {u}: {e}")); }
            let fin = ahora() + 20_000;
            while ahora() < fin && !self.cargadas.contains(&s) { self.escucha()?; }
        }
        self.evalua(&s, "Promise.all([document.fonts.ready, ...[...document.images].filter(i=>i.loading!=='lazy'&&!i.complete).map(i=>new Promise(r=>{i.onload=i.onerror=r}))]).then(()=>1)", 8000);
        Ok((s, destino))
    }
    fn foto(&mut self, s: &str, formato: &str, calidad: u32) -> Result<Vec<u8>, String> {
        let r = self.pide(s, "Page.captureScreenshot", json!({ "format": formato, "quality": calidad }), 30_000)?;
        B64.decode(r["data"].as_str().unwrap_or("")).map_err(|e| e.to_string())
    }
    fn cierra(&mut self, destino: &str) { let _ = self.pide("", "Target.closeTarget", json!({ "targetId": destino }), 5000); }
}

/// Las imágenes de una publicación, sacadas de su web.
pub fn fotografiar_web(url: &str, dice: &dyn Fn(&str), freno: Freno) -> Result<Vec<Foto>, String> {
    let mut c = Chrome::abrir(freno)?;
    let mut fotos = vec![];
    let (s, d) = c.pagina(&Pagina { ancho: 1440, alto: 900, escala: 1.5, movil: false }, Some(url), None)?;
    c.espera(2500)?;
    fotos.push(Foto { nombre: "vista.webp".into(), datos: c.foto(&s, "webp", 86)? });
    dice("Escritorio, primera pantalla");
    let alto = c.evalua(&s, "document.documentElement.scrollHeight - innerHeight", 5000).as_f64().unwrap_or(0.0);
    if alto > 700.0 {
        for (i, parte) in [(2, 0.38), (3, 0.72)] {
            // Por tramos, para que las escenas que dependen del scroll lleguen a dibujarse.
            c.evalua(&s, &format!("(async()=>{{const a=scrollY,b={};for(let k=1;k<=12;k++){{scrollTo({{top:a+(b-a)*k/12,behavior:'instant'}});await new Promise(r=>setTimeout(r,60))}}}})()", (alto * parte).round()), 8000);
            c.espera(1400)?;
            fotos.push(Foto { nombre: format!("vista-{i}.webp"), datos: c.foto(&s, "webp", 86)? });
            dice(&format!("Escritorio, al {} % de la página", (parte * 100.0) as u32));
        }
    }
    c.cierra(&d);
    let (s, d) = c.pagina(&Pagina { ancho: 390, alto: 844, escala: 2.0, movil: true }, Some(url), None)?;
    c.espera(2500)?;
    fotos.push(Foto { nombre: "movil.webp".into(), datos: c.foto(&s, "webp", 86)? });
    dice("Móvil");
    c.cierra(&d);
    let (s, _) = c.pagina(&Pagina { ancho: 1200, alto: 630, escala: 1.0, movil: false }, Some(url), None)?;
    c.espera(2500)?;
    fotos.push(Foto { nombre: "og.jpg".into(), datos: c.foto(&s, "jpeg", 84)? });
    dice("Imagen para compartir");
    Ok(fotos)
}

/// Para apps de escritorio: pasa a .webp las capturas que ya hay en la carpeta del proyecto. (nombre, tipo, datos)
pub fn convertir_imagenes(imagenes: &[(String, &str, Vec<u8>)], dice: &dyn Fn(&str), freno: Freno) -> Result<Vec<Foto>, String> {
    let mut c = Chrome::abrir(freno)?;
    let mut pinta = |i: &(String, &str, Vec<u8>), p: Pagina, formato: &str| -> Result<Vec<u8>, String> {
        let html = format!("<style>*{{margin:0}}body{{background:#131518}}img{{display:block;width:100vw;height:100vh;object-fit:cover;object-position:left top}}</style><img src=\"data:{};base64,{}\">", i.1, B64.encode(&i.2));
        let (s, d) = c.pagina(&p, None, Some(&html))?;
        let f = c.foto(&s, formato, 86)?;
        c.cierra(&d);
        Ok(f)
    };
    let mut fotos = vec![];
    for (n, i) in imagenes.iter().take(3).enumerate() {
        fotos.push(Foto { nombre: if n == 0 { "vista.webp".into() } else { format!("vista-{}.webp", n + 1) }, datos: pinta(i, Pagina { ancho: 1440, alto: 900, escala: 1.5, movil: false }, "webp")? });
        dice(&format!("Convertida {}", i.0));
    }
    fotos.push(Foto { nombre: "og.jpg".into(), datos: pinta(&imagenes[0], Pagina { ancho: 1200, alto: 630, escala: 1.0, movil: false }, "jpeg")? });
    Ok(fotos)
}
