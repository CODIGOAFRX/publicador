//! Los cinco pasos de una publicación. Cada uno falla con un mensaje que dice qué hacer.
use crate::{ajustes::{ajustes, cambiar_proyecto, datos, guardar_ficha, leer_ficha}, capturas::{convertir_imagenes, fotografiar_web}, ficha, ordenes::{git, git_o_nada, orden, Freno, Orden, PARADO}, re,
    revisar::{buscar_worker, capturas_de, mirar_web, olvidar, pedir, web_local, Proyecto, Repo, WebLocal}, tarjeta::{self, Datos}, util::{ahora, dominio_de, json, lee, nombres, repo_de_url, sello, sin_tildes}};
use serde_json::{json, Value};
use std::{fs, path::{Path, PathBuf}, sync::atomic::Ordering, thread, time::Duration};

const MB: u64 = 1024 * 1024;
const MINUTO: u64 = 60;

pub struct Contexto<'a> { pub p: &'a Proyecto, pub linea: &'a (dyn Fn(&str) + Sync), pub freno: Freno }
impl Contexto<'_> {
    fn ruta(&self) -> PathBuf { ajustes().raiz().join(&self.p.carpeta) }
    fn di(&self, t: impl AsRef<str>) { (self.linea)(t.as_ref()); }
    fn lanza(&self, programa: &str, args: &[&str], cwd: &Path, minutos: u64) -> Result<String, String> {
        orden(programa, args, Orden { cwd: Some(cwd.into()), linea: Some(self.linea), freno: Some(self.freno.clone()), limite: Some(Duration::from_secs(minutos * MINUTO)), ..Default::default() }).map(|s| s.salida)
    }
    fn pausa(&self, ms: u64) -> Result<(), String> {
        let fin = ahora() + ms;
        while ahora() < fin { if self.freno.load(Ordering::Relaxed) { return Err(PARADO.into()); } thread::sleep(Duration::from_millis(40)); }
        Ok(())
    }
}
fn falla<T>(m: impl Into<String>) -> Result<T, String> { Err(m.into()) }
fn escribe(r: &Path, d: impl AsRef<[u8]>) -> Result<(), String> { fs::write(r, d).map_err(|e| format!("No se puede escribir {}: {e}", r.display())) }
fn crea(r: &Path) -> Result<(), String> { fs::create_dir_all(r).map_err(|e| format!("No se puede crear {}: {e}", r.display())) }
fn remoto(ruta: &Path) -> String { if ruta.join(".git").exists() { git_o_nada(ruta, &["remote", "get-url", "origin"]) } else { String::new() } }

// ---------------------------------------------------------------- Repo

fn delicado(f: &str) -> bool {
    let n = f.rsplit('/').next().unwrap_or(f).to_lowercase();
    let env = n.starts_with(".env") && !n.starts_with(".env.example") && !n.starts_with(".env.sample") && !n.starts_with(".env.ejemplo");
    env || re!(r"^(\.dev\.vars|id_(rsa|ed25519)|credentials\.json|.*\.(pem|p12|pfx|key)|.*\.local\.json)$").is_match(&n)
}
const CLAVE: &str = "sk-ant-[A-Za-z0-9_-]{20}|gh[pousr]_[A-Za-z0-9]{30}|github_pat_[A-Za-z0-9_]{30}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[A-Za-z0-9-]{12}|sk_live_[A-Za-z0-9]{16}|GOCSPX-[A-Za-z0-9_-]{20}|-----BEGIN [A-Z ]*PRIVATE KEY-----";

/// Lo que no debería acabar en GitHub.
fn riesgos(ruta: &Path) -> Result<Vec<String>, String> {
    let busca = regex::bytes::Regex::new(CLAVE).expect("patrón de claves");
    let lista = orden("git", &["ls-files", "-co", "--exclude-standard", "-z"], Orden { cwd: Some(ruta.into()), ..Default::default() })?.salida;
    let mut malos = vec![];
    for f in lista.split('\0').filter(|f| !f.is_empty()) {
        let Ok(m) = fs::metadata(ruta.join(f)) else { continue };
        if delicado(f) { malos.push(format!("{f} puede llevar claves")); }
        else if m.len() > 95 * MB { malos.push(format!("{f} pesa {} MB y GitHub no lo admite", m.len() / MB)); }
        else if m.len() < 2 * MB && fs::read(ruta.join(f)).is_ok_and(|b| busca.is_match(&b)) { malos.push(format!("{f} contiene algo que parece una clave")); }
    }
    // Una clave borrada sigue en el historial y se publicaría igual.
    let viejos = git_o_nada(ruta, &["log", "--all", "-E", &format!("-G{CLAVE}"), "--format=%h", "-n", "5"]);
    if !viejos.is_empty() && malos.is_empty() { malos.push(format!("el historial tiene algo que parece una clave (commit {})", viejos.lines().collect::<Vec<_>>().join(", "))); }
    Ok(malos)
}

fn repo(c: &Contexto) -> Result<(), String> {
    let (ruta, cuenta) = (c.ruta(), ajustes().cuenta);
    if !remoto(&ruta).is_empty() { c.di("Sube los commits pendientes"); return c.lanza("git", &["push", "-u", "origin", "HEAD"], &ruta, 10).map(drop); }
    let limpio = sin_tildes(&c.p.carpeta);
    let nombre = re!(r"[^A-Za-z0-9._-]+").replace_all(&limpio, "-").trim_matches('-').to_string();
    if nombre.is_empty() { return falla("El nombre de la carpeta no sirve para un repositorio. Ponle letras o números."); }
    let completo = format!("{cuenta}/{nombre}");
    if orden("gh", &["repo", "view", &completo, "--json", "name"], Orden { tolera: true, ..Default::default() })?.codigo == 0 { return falla(format!("Ya existe {completo} en GitHub. Enlázalo a esta carpeta con «git remote add origin» o cámbiale el nombre.")); }
    if !ruta.join(".git").exists() { c.di("git init"); git(&ruta, &["init", "-b", "main"])?; }
    if !ruta.join(".gitignore").exists() { c.di("Crea un .gitignore básico"); escribe(&ruta.join(".gitignore"), "node_modules/\ndist/\nbuild/\ntarget/\n.wrangler/\n.env*\n!.env.example\n.dev.vars\n*.log\n.claude/settings.local.json\n")?; }
    c.di("Busca claves y archivos demasiado grandes");
    let malos = riesgos(&ruta)?;
    if !malos.is_empty() { return falla(format!("No subo nada: {}{}. Añádelo a .gitignore o quítalo, y vuelve a publicar.", malos.iter().take(4).cloned().collect::<Vec<_>>().join("; "), if malos.len() > 4 { format!(" y {} más", malos.len() - 4) } else { String::new() })); }
    git(&ruta, &["add", "-A"])?;
    if !git(&ruta, &["status", "--porcelain"])?.is_empty() { c.di("Guarda los archivos en un commit"); git(&ruta, &["commit", "-m", &format!("{}: primera publicación", c.p.nombre)])?; }
    c.di(format!("Crea {completo}, {}, y sube el código", if c.p.privado { "privado" } else { "público" }));
    c.lanza("gh", &["repo", "create", &completo, if c.p.privado { "--private" } else { "--public" }, "--source", ".", "--remote", "origin", "--push"], &ruta, 10).map(drop)
}

// ---------------------------------------------------------------- Demo

fn preparar(c: &Contexto, sitio: &Path) -> Result<(), String> {
    let p = json(&sitio.join("package.json"));
    let hay = ["dependencies", "devDependencies"].iter().any(|k| p[k].as_object().is_some_and(|d| !d.is_empty()));
    if hay && !sitio.join("node_modules").exists() { c.di("Instala las dependencias"); c.lanza("npm", &["install", "--no-audit", "--no-fund"], sitio, 10)?; }
    Ok(())
}

/// Copia lo que se va a desplegar. En la raíz de un proyecto deja fuera código, pruebas y papeles.
fn copiar(de: &Path, a: &Path, dentro: &str, raiz: bool, n: &mut usize) -> Result<(), String> {
    crea(a)?;
    for f in nombres(de) {
        if f.starts_with('.') || f == "node_modules" { continue; }
        if raiz && re!(r"(?i)^(src|tests?|docs|captures|capturas|mediciones|original|scripts|tools|qa|target|.*\.(md|zip|map|mjs|cmd|bat|ps1|log)|package(-lock)?\.json|tsconfig.*)$").is_match(&f) { continue; }
        let (origen, rel) = (de.join(&f), if dentro.is_empty() { f.clone() } else { format!("{dentro}/{f}") });
        if origen.is_dir() { copiar(&origen, &a.join(&f), &rel, false, n)?; continue; }
        let peso = fs::metadata(&origen).map_or(0, |m| m.len());
        if peso > 25 * MB { return falla(format!("{rel} pesa {} MB y Cloudflare admite 25 MB por archivo.", peso / MB)); }
        if delicado(&rel) { return falla(format!("No despliego: {rel} puede llevar claves.")); }
        fs::copy(&origen, a.join(&f)).map_err(|e| format!("No se puede copiar {rel}: {e}"))?;
        *n += 1;
    }
    Ok(())
}

/// Monta un Worker de solo archivos para un proyecto que no tiene el suyo.
fn montar_estatico(c: &Contexto, local: &WebLocal) -> Result<PathBuf, String> {
    let zona = ajustes().zona; // Con dominio propio va en /proyecto/<nombre>; sin él, en la raíz de su workers.dev.
    let slug = &c.p.slug;
    let base = datos().join("demos").join(slug);
    let destino = if zona.is_empty() { base.join("sitio") } else { base.join("sitio").join("proyecto").join(slug) };
    if base.exists() { fs::remove_dir_all(&base).map_err(|e| format!("No se puede rehacer {}: {e}", base.display()))?; } // Copia propia: se rehace en cada despliegue.
    let mut n = 0;
    copiar(&local.carpeta, &destino, "", local.carpeta == c.ruta(), &mut n)?;
    if local.entrada != "index.html" { fs::rename(destino.join(&local.entrada), destino.join("index.html")).map_err(|e| e.to_string())?; }
    let html = lee(&destino.join("index.html"));
    // Sólo archivos: un <a> que lleva a la portada del dominio es un enlace normal.
    let mala = re!(r#"(?:\ssrc|<link\b[^>]*\shref)=["'](/[^"']+)"#).captures_iter(&html).map(|c| c[1].to_string()).find(|u| !u.starts_with("//") && !u.starts_with("/proyecto/"));
    if let Some(u) = mala.filter(|_| !zona.is_empty()) { return falla(format!("La web pide «{u}» desde la raíz del dominio y en /proyecto/{slug}/ no lo encontraría. Usa rutas relativas (en Vite, base: './').")); }
    let mut w = json!({ "name": slug.to_lowercase(), "compatibility_date": "2026-11-02", "workers_dev": true, "assets": { "directory": "./sitio", "html_handling": "auto-trailing-slash", "not_found_handling": "none" } });
    if !zona.is_empty() { w["routes"] = [zona.clone(), format!("www.{zona}")].iter().flat_map(|h| ["", "/*"].map(|f| json!({ "pattern": format!("{h}/proyecto/{slug}{f}"), "zone_name": zona }))).collect(); }
    escribe(&base.join("wrangler.json"), serde_json::to_string_pretty(&w).unwrap_or_default())?;
    c.di(format!("{} para Cloudflare", if n == 1 { "1 archivo preparado".into() } else { format!("{n} archivos preparados") }));
    Ok(base)
}
fn en_workers_dev(salida: &str) -> Option<String> { re!(r"https://[\w.-]+\.workers\.dev").find(salida).map(|m| format!("{}/", m.as_str())) }

fn demo(c: &Contexto) -> Result<(), String> {
    let (a, ruta) = (ajustes(), c.ruta());
    let recuerda = |u: &str| cambiar_proyecto(&c.p.carpeta, |p| p.demo = Some(u.into()));
    let url = if let Some(w) = buscar_worker(&ruta) {
        let sitio = if w.carpeta.join("package.json").exists() { w.carpeta.clone() } else { ruta.clone() };
        preparar(c, &sitio)?;
        let guiones = json(&sitio.join("package.json"))["scripts"].clone();
        let salida = if guiones["deploy"].is_string() { c.di("npm run deploy"); c.lanza("npm", &["run", "deploy"], &sitio, 15)? } else {
            if guiones["build"].is_string() { c.di("npm run build"); c.lanza("npm", &["run", "build"], &sitio, 10)?; }
            c.di("wrangler deploy"); c.lanza("wrangler", &["deploy"], &w.carpeta, 10)?
        };
        match w.url { Some(u) => u, None => { let u = en_workers_dev(&salida).ok_or("Desplegado, pero no sé en qué dirección. Añade una ruta en su archivo de wrangler, en «routes».")?; recuerda(&u)?; u } }
    } else {
        let mut local = web_local(&ruta).ok_or("No tiene una web que desplegar.")?;
        // Si el portfolio está en el mismo dominio, se usa su dirección (con www o sin ella).
        let casa = if !a.dominio.is_empty() && dominio_de(&a.dominio) == a.zona { crate::util::origen_de(&a.dominio) } else { format!("https://{}", a.zona) };
        let prevista = (!a.zona.is_empty()).then(|| format!("{casa}/proyecto/{}/", c.p.slug));
        if let Some(u) = &prevista {
            let mia = datos().join("demos").join(&c.p.slug).exists() || a.proyectos.get(&c.p.carpeta).and_then(|p| p.demo.as_ref()) == Some(u);
            if !mia && mirar_web(u, true).viva { return falla(format!("En {u} ya hay otra web. Cambia la dirección de este proyecto.")); }
        }
        if local.construir {
            preparar(c, &ruta)?; c.di("npm run build"); c.lanza("npm", &["run", "build"], &ruta, 10)?;
            // Hay proyectos que compilan sobre su propio index.html, sin carpeta dist.
            if !local.carpeta.join("index.html").exists() && ruta.join("index.html").exists() { local.carpeta = ruta.clone(); }
        }
        if !local.carpeta.join(&local.entrada).exists() { return falla(format!("La compilación no ha dejado un index.html en {}.", local.carpeta.display())); }
        let base = montar_estatico(c, &local)?;
        c.di("wrangler deploy");
        let salida = c.lanza("wrangler", &["deploy"], &base, 10)?;
        let u = prevista.or_else(|| en_workers_dev(&salida)).ok_or("Cloudflare no ha dicho en qué dirección ha dejado la demo. Repite el paso.")?;
        recuerda(&u)?;
        u
    };
    c.di(format!("Espera a que responda {url}"));
    // Una ruta nueva tarda en llegar a todos los servidores de Cloudflare: una sola respuesta buena no basta.
    let mut buenas = 0;
    for _ in 0..40 {
        buenas = if mirar_web(&url, true).viva { buenas + 1 } else { 0 };
        if buenas == 3 { c.di("La demo responde"); return Ok(()); }
        c.pausa(if buenas > 0 { 700 } else { 3000 })?;
    }
    falla(format!("Desplegada, pero {url} no responde todavía. Espera un minuto y vuelve a publicar."))
}

// ---------------------------------------------------------------- Capturas

fn imagenes_locales(ruta: &Path) -> Vec<(String, &'static str, Vec<u8>)> {
    for d in ["captures", "capturas", "docs", "docs/capturas", "docs/media", "media", "assets", ""] {
        let dir = ruta.join(d);
        let v: Vec<_> = nombres(&dir).into_iter().filter_map(|f| {
            let n = f.to_lowercase();
            let tipo = match n.rsplit_once('.')?.1 { "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "webp" => "image/webp", _ => return None };
            if re!(r"icon|logo|^og\.").is_match(&n) || fs::metadata(dir.join(&f)).ok()?.len() < 25_000 { return None; }
            Some((f, tipo))
        }).take(3).collect();
        if !v.is_empty() { return v.into_iter().filter_map(|(f, t)| fs::read(dir.join(&f)).ok().map(|b| (f, t, b))).collect(); }
    }
    vec![]
}

fn capturas(c: &Contexto) -> Result<(), String> {
    let (a, ruta) = (ajustes(), c.ruta());
    let fotos = if let Some(demo) = c.p.demo() {
        // Hay páginas cuya primera pantalla es una presentación: se puede fotografiar otra ruta, por ejemplo «demo/».
        let url = if c.p.captura.is_empty() { demo.to_string() } else { format!("{}/{}", demo.trim_end_matches('/'), c.p.captura) };
        c.di(format!("Abre {url} en el navegador"));
        fotografiar_web(&url, &|t| c.di(t), c.freno.clone())?
    } else {
        let v = imagenes_locales(&ruta);
        if v.is_empty() { return falla("No hay demo ni imágenes que usar. Deja una captura en la carpeta «docs» del proyecto y vuelve a publicar."); }
        convertir_imagenes(&v, &|t| c.di(t), c.freno.clone())?
    };
    // Un color liso pesa muy poco: es una página que no ha llegado a dibujarse.
    if fotos[0].datos.len() < 6000 { return falla("La captura ha salido vacía. Comprueba que la demo se ve bien y repite el paso."); }
    let destino = a.portfolio().map_or_else(|| ruta.join("docs").join("capturas"), |p| p.join("media").join(&c.p.slug));
    crea(&destino)?;
    for f in &fotos { escribe(&destino.join(&f.nombre), &f.datos)?; }
    c.di(format!("{} imágenes en {}", fotos.len(), if a.portfolio.is_empty() { "docs/capturas".into() } else { format!("media/{}", c.p.slug) }));
    // Sin portfolio las capturas viven con el proyecto: se suben ellas solas, sin tocar otros cambios.
    if a.portfolio.is_empty() && !remoto(&ruta).is_empty() {
        git(&ruta, &["add", "-f", "--", "docs/capturas"])?;
        if !git(&ruta, &["status", "--porcelain", "--", "docs/capturas"])?.is_empty() {
            git(&ruta, &["commit", "-m", "Capturas de la demo", "--", "docs/capturas"])?;
            c.di("Sube las capturas al repositorio");
            c.lanza("git", &["push", "origin", "HEAD"], &ruta, 5)?;
        }
    }
    Ok(())
}

// ---------------------------------------------------------------- Ficha y tarjeta

fn en_github(ruta: &Path) -> Option<(String, Repo)> {
    let nombre = format!("{}/{}", ajustes().cuenta, repo_de_url(&remoto(ruta))?);
    let s = orden("gh", &["repo", "view", &nombre, "--json", "name,visibility,url,description,homepageUrl"], Orden { tolera: true, ..Default::default() }).ok()?;
    if s.codigo != 0 { return None; }
    serde_json::from_str(&s.salida).ok().map(|r| (nombre, r))
}
fn completar_github(c: &Contexto, gh: Option<&(String, Repo)>, f: &Value) {
    let Some((nombre, r)) = gh else { return };
    let vacio = |o: &Option<String>| o.as_deref().unwrap_or("").is_empty();
    let mut args = vec!["repo", "edit", nombre];
    if vacio(&r.description) { if let Some(d) = f["repo"].as_str().filter(|d| !d.is_empty()) { args.extend(["--description", d]); } }
    if vacio(&r.homepage_url) { if let Some(u) = c.p.demo() { args.extend(["--homepage", u]); } }
    if args.len() > 3 { c.di("Completa la descripción y el enlace en GitHub"); let _ = orden("gh", &args, Orden { tolera: true, ..Default::default() }); }
}

fn redactar(c: &Contexto) -> Result<(), String> {
    let ruta = c.ruta();
    let con_claude = ajustes().textos != "leeme";
    let f = if con_claude { ficha::redactar(&c.p.carpeta, &ruta, &|t| c.di(t), c.freno.clone())? } else { ficha::borrador(&c.p.nombre, &c.p.resumen, &ruta)? };
    guardar_ficha(&c.p.slug, &f)?;
    if !con_claude { c.di("Borrador sacado del README. Repásalo en la pestaña Ficha"); }
    c.di(format!("«{}»: {}", f["titulo"].as_str().unwrap_or(""), f["sub"].as_str().unwrap_or("")));
    completar_github(c, en_github(&ruta).as_ref(), &Value::Object(f));
    Ok(())
}

/// La tarjeta de un proyecto, lista para enseñarla antes de publicarla.
pub fn previa(p: &Proyecto, base: &str) -> Option<String> {
    let a = ajustes();
    let f = leer_ficha(&p.slug)?;
    let propio = a.portfolio().is_some_and(|d| tarjeta::es_propio(&lee(&d.join("index.html"))));
    let imagenes = capturas_de(&a, &p.carpeta, &p.slug);
    let repo = p.pasos["repo"].url.as_deref().filter(|_| !p.privado);
    Some(tarjeta::previa(&Datos { slug: &p.slug, ficha: &f, imagenes: &imagenes, demo: p.demo(), repo }, propio, base))
}

fn poner_tarjeta(c: &Contexto) -> Result<(), String> {
    let (a, p) = (ajustes(), c.p);
    let dir = a.portfolio().ok_or("No has configurado un portfolio. Elígelo en Ajustes.")?;
    let f = leer_ficha(&p.slug).ok_or("Falta la ficha: redáctala antes de crear la tarjeta.")?;
    let ruta_html = dir.join("index.html");
    let propio = tarjeta::es_propio(&lee(&ruta_html));
    let hoja = if propio { "styles.css" } else { "publicador.css" };
    let ruta_css = dir.join(hoja);
    let rama = git(&dir, &["rev-parse", "--abbrev-ref", "HEAD"])?;
    let principal = git_o_nada(&dir, &["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
    let principal = principal.strip_prefix("origin/").filter(|b| !b.is_empty()).unwrap_or("main");
    if rama != principal { return falla(format!("El portfolio está en la rama «{rama}». Vuelve a {principal} para publicar.")); }
    if !git(&dir, &["status", "--porcelain", "--", "index.html", hoja])?.is_empty() { return falla(format!("El portfolio tiene cambios sin guardar en index.html o {hoja}. Guárdalos o descártalos: no los mezclo con los míos.")); }
    c.di("Pone el portfolio al día");
    c.lanza("git", &["pull", "--ff-only", "-q"], &dir, 2)?;
    if git(&dir, &["rev-list", "--count", "@{u}..HEAD"])? != "0" { return falla("El portfolio tiene commits sin subir. Súbelos tú primero: publicarían algo más que esta tarjeta."); }

    let gh = en_github(&c.ruta());
    let (html, css) = (lee(&ruta_html), fs::read(&ruta_css).ok());
    let mut zonas = tarjeta::leer_zonas(&html);
    let ya = zonas.productos.iter().chain(&zonas.juegos).any(|(s, _)| *s == p.slug);
    if !ya && html.contains(&format!("id=\"{}\"", p.slug)) { return falla("Ese proyecto ya tiene una tarjeta hecha a mano. No la toco."); }
    let imagenes = capturas_de(&a, &p.carpeta, &p.slug);
    let nueva = tarjeta::dibujar(&Datos { slug: &p.slug, ficha: &f, imagenes: &imagenes, demo: p.demo(), repo: gh.as_ref().filter(|(_, r)| r.visibility == "PUBLIC").map(|(_, r)| r.url.as_str()) }, propio);
    let (suya, otra) = if propio && f["seccion"] == "juegos" { (&mut zonas.juegos, &mut zonas.productos) } else { (&mut zonas.productos, &mut zonas.juegos) };
    otra.retain(|(s, _)| *s != p.slug); // Si cambia de sección, se muda.
    match suya.iter_mut().find(|(s, _)| *s == p.slug) { Some(t) => t.1 = nueva, None => suya.insert(0, (p.slug.clone(), nueva)) }

    let marca = format!("{}-{}", sello(), p.slug);
    let titulo = f["titulo"].as_str().unwrap_or(&p.nombre);
    let media = format!("media/{}", p.slug);
    let suyos: Vec<&str> = ["index.html", hoja, &media].into_iter().collect();
    let hecho = (|| {
        escribe(&ruta_html, tarjeta::subir_version(&tarjeta::colocar(&html, &zonas)?, &marca))?;
        escribe(&ruta_css, if propio { tarjeta::poner_estilos(&String::from_utf8_lossy(css.as_deref().unwrap_or_default())) } else { tarjeta::CSS_SUELTAS.into() })?;
        c.di("Tarjeta colocada en la portada");
        let hay: Vec<&str> = suyos.iter().filter(|s| dir.join(s).exists()).copied().collect();
        git(&dir, &[&["add", "--"], &hay[..]].concat())?;
        git(&dir, &[&["commit", "-m", &format!("{} {titulo} en la portada", if ya { "Actualiza" } else { "Publica" }), "--"], &hay[..]].concat())
    })();
    if let Err(e) = hecho { // Nada a medias: la portada vuelve a como estaba.
        escribe(&ruta_html, &html)?;
        match &css { Some(b) => escribe(&ruta_css, b)?, None => { let _ = fs::remove_file(&ruta_css); } }
        git_o_nada(&dir, &["reset", "-q", "--", "index.html", hoja]);
        return Err(e);
    }
    c.di("Sube el portfolio");
    c.lanza("git", &["push", "origin", &rama], &dir, 5)?;
    completar_github(c, gh.as_ref(), &f);
    if a.dominio.is_empty() { return Ok(()); }
    c.di("Espera a verla publicada");
    for _ in 0..36 {
        if pedir(&format!("{}/?publicador={}", a.dominio, ahora())).1.contains(&marca) { c.di(format!("Publicada en {}/#{}", a.dominio, p.slug)); return Ok(()); }
        c.pausa(5000)?;
    }
    c.di("Subida, pero la web aún no la enseña. Suele tardar uno o dos minutos.");
    Ok(())
}

pub fn hacer(paso: &str, c: &Contexto) -> Result<(), String> {
    let r = match paso { "repo" => repo(c), "demo" => demo(c), "capturas" => capturas(c), "ficha" => redactar(c), _ => poner_tarjeta(c) };
    olvidar();
    r
}
