//! Averigua en qué punto está cada proyecto mirando Git, GitHub, la web publicada y el portfolio.
use crate::{ajustes::{ajustes, leer_ficha, Ajustes, PASOS}, ordenes::{en_tandas, git_o_nada, orden, Orden}, portada::{a_texto, buscar_tarjeta, leer_portada, Portada}, re, tarjeta, util::{ahora, dominio_de, json, largo, lee, nombres, repo_de_url, sin_tildes, slug_de_url}};
use serde::{Deserialize, Serialize};
use std::{collections::{BTreeMap, HashMap}, fs, path::{Path, PathBuf}, sync::{Mutex, OnceLock}, time::Duration};

const VIGENCIA: u64 = 5 * 60_000;

#[derive(Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Repo { pub name: String, pub visibility: String, pub description: Option<String>, pub homepage_url: Option<String>, pub url: String }

#[derive(Clone, Default)]
pub struct Web { pub viva: bool, pub codigo: u16, pub og: bool, cuando: u64 }

#[derive(Default)]
struct Memoria { github: Option<(u64, HashMap<String, Repo>)>, webs: HashMap<String, Web> }
static MEMORIA: OnceLock<Mutex<Memoria>> = OnceLock::new();
fn memoria() -> std::sync::MutexGuard<'static, Memoria> { MEMORIA.get_or_init(Default::default).lock().unwrap_or_else(|e| e.into_inner()) }
pub fn olvidar() { *memoria() = Memoria::default(); }

#[derive(Clone, Default, Serialize)]
pub struct Paso { pub estado: &'static str, pub nota: String, pub url: Option<String>, pub avisos: Vec<String> }
fn paso(estado: &'static str, nota: impl Into<String>) -> Paso { Paso { estado, nota: nota.into(), ..Default::default() } }

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitDe { pub rama: String, pub sin_guardar: usize }

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Proyecto {
    pub carpeta: String, pub slug: String, pub nombre: String, pub resumen: String, pub fecha: u64, pub mensaje: String,
    pub fuera: bool, pub privado: bool, pub captura: String, pub no_aplica: Vec<String>, pub pasos: BTreeMap<&'static str, Paso>, pub faltan: Vec<&'static str>,
    pub imagenes: Vec<String>, pub redactada: bool, pub gestionada: bool, pub git: GitDe,
}
impl Proyecto { pub fn demo(&self) -> Option<&str> { self.pasos["demo"].url.as_deref() } }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Revision { pub cuando: u64, pub aviso_github: Option<String>, pub proyectos: Vec<Proyecto> }

fn repos(cuenta: &str) -> (HashMap<String, Repo>, Option<String>) {
    if let Some((t, l)) = &memoria().github { if ahora() - t < VIGENCIA { return (l.clone(), None); } }
    let r = orden("gh", &["repo", "list", cuenta, "--limit", "300", "--json", "name,visibility,description,homepageUrl,url"], Orden { limite: Some(Duration::from_secs(25)), ..Default::default() })
        .and_then(|s| serde_json::from_str::<Vec<Repo>>(&s.salida).map_err(|e| e.to_string()));
    match r {
        Ok(l) => { let m: HashMap<String, Repo> = l.into_iter().map(|r| (r.name.to_lowercase(), r)).collect(); memoria().github = Some((ahora(), m.clone())); (m, None) }
        Err(e) => (HashMap::new(), Some(e)), // Sin guardar: a la siguiente se vuelve a preguntar.
    }
}

fn agente() -> &'static ureq::Agent {
    static A: OnceLock<ureq::Agent> = OnceLock::new();
    A.get_or_init(|| ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(9))).http_status_as_error(false)
        .tls_config(ureq::tls::TlsConfig::builder().provider(ureq::tls::TlsProvider::NativeTls).root_certs(ureq::tls::RootCerts::PlatformVerifier).build())
        .build().into())
}
/// Código y cuerpo de una página. El cuerpo sólo se lee si es HTML.
pub fn pedir(url: &str) -> (u16, String) {
    let Ok(mut r) = agente().get(url).header("accept", "text/html").call() else { return (0, String::new()) };
    let html = r.headers().get("content-type").and_then(|v| v.to_str().ok()).is_some_and(|t| t.contains("html"));
    (r.status().as_u16(), if html && r.status().is_success() { r.body_mut().read_to_string().unwrap_or_default() } else { String::new() })
}
pub fn mirar_web(url: &str, fresco: bool) -> Web {
    if !fresco { if let Some(w) = memoria().webs.get(url) { if ahora() - w.cuando < VIGENCIA { return w.clone(); } } }
    let (codigo, html) = pedir(url);
    let w = Web { viva: (200..300).contains(&codigo), codigo, og: re!(r#"(?i)<meta[^>]+property=["']og:image["']"#).is_match(&html), cuando: ahora() };
    memoria().webs.insert(url.into(), w.clone());
    w
}

#[derive(Default)]
struct EstadoGit { hay: bool, remoto: String, rama: String, sigue: bool, sin_subir: u32, sin_guardar: usize, fecha: u64, mensaje: String }
fn mirar_git(ruta: &Path) -> EstadoGit {
    if !ruta.join(".git").exists() { return EstadoGit::default(); }
    let estado = git_o_nada(ruta, &["--no-optional-locks", "status", "--porcelain=v2", "--branch"]);
    // El remoto y el último movimiento se leen de sus archivos: abrir git tres veces por proyecto es lo que más tarda.
    let carpeta = if ruta.join(".git").is_dir() { ruta.join(".git") } else { ruta.join(lee(&ruta.join(".git")).trim().trim_start_matches("gitdir: ")) };
    let config = lee(&carpeta.join("config"));
    let remoto = re!(r#"(?s)\[remote "origin"\](.*?)(\n\[|$)"#).captures(&config).and_then(|c| re!(r"(?m)^\s*url\s*=\s*(.+)$").captures(&c[1]).map(|u| u[1].trim().to_string())).unwrap_or_default();
    let diario = lee(&carpeta.join("logs").join("HEAD"));
    let commit = diario.lines().rev().find(|l| re!(r"\tcommit").is_match(l));
    let fecha = commit.and_then(|l| re!(r"> (\d+) [+-]\d{4}\t").captures(l)).map_or(String::new(), |c| c[1].into());
    let mensaje = commit.and_then(|l| l.split_once("\tcommit")?.1.split_once(": ")).map_or("", |(_, m)| m);
    let (fecha, mensaje) = if fecha.is_empty() { git_o_nada(ruta, &["log", "-1", "--format=%ct%x09%s"]).split_once('\t').map_or((String::new(), String::new()), |(a, b)| (a.into(), b.into())) } else { (fecha, mensaje.to_string()) };
    EstadoGit {
        hay: true, remoto,
        rama: re!(r"(?m)^# branch\.head (.+)").captures(&estado).map(|c| c[1].trim().into()).unwrap_or_default(),
        sigue: estado.contains("# branch.upstream"),
        sin_subir: re!(r"(?m)^# branch\.ab \+(\d+)").captures(&estado).and_then(|c| c[1].parse().ok()).unwrap_or(0),
        sin_guardar: estado.lines().filter(|l| !l.is_empty() && !l.starts_with('#')).count(),
        fecha: fecha.parse::<u64>().unwrap_or(0) * 1000, mensaje,
    }
}

pub struct Worker { pub carpeta: PathBuf, pub url: Option<String> }
/// Configuración del Worker, en la carpeta o un nivel por debajo.
pub fn buscar_worker(ruta: &Path) -> Option<Worker> {
    let mut sitios = vec![ruta.to_path_buf()];
    sitios.extend(nombres(ruta).iter().filter(|d| !re!(r"^(\.|node_modules|dist|build|target)").is_match(d)).map(|d| ruta.join(d)).filter(|d| d.is_dir()));
    for sitio in sitios {
        for f in ["wrangler.jsonc", "wrangler.json", "wrangler.toml"] {
            let texto = lee(&sitio.join(f));
            if texto.is_empty() { continue; }
            let patrones: Vec<String> = re!(r#"["']?pattern["']?\s*[:=]\s*["']([^"']+)["']"#).captures_iter(&texto).map(|c| c[1].split('*').next().unwrap_or("").to_string()).collect();
            let url = patrones.iter().find(|p| p.starts_with("www.") && slug_de_url(p).is_some()).or(patrones.first()).map(|p| format!("https://{}/", p.trim_end_matches('/')));
            return Some(Worker { carpeta: sitio, url });
        }
    }
    None
}

#[derive(Clone)]
pub struct WebLocal { pub carpeta: PathBuf, pub construir: bool, pub entrada: String }
/// Una web que se podría desplegar aunque el proyecto no tenga Worker.
pub fn web_local(ruta: &Path) -> Option<WebLocal> {
    let compila = json(&ruta.join("package.json"))["scripts"]["build"].is_string();
    let da = |carpeta: PathBuf, construir: bool, entrada: &str| Some(WebLocal { carpeta, construir, entrada: entrada.into() });
    // «web» y «site» se hacen a propósito; «dist» puede ser la interfaz de un programa.
    for d in ["web", "site", "dist", "public"] { if ruta.join(d).join("index.html").is_file() { return da(ruta.join(d), d == "dist" && compila, "index.html"); } }
    if ruta.join("index.html").is_file() { return if compila { da(ruta.join("dist"), true, "index.html") } else { da(ruta.into(), false, "index.html") }; }
    let paginas: Vec<String> = nombres(ruta).into_iter().filter(|f| f.to_lowercase().ends_with(".html")).collect();
    if paginas.len() == 1 { da(ruta.into(), false, &paginas[0]) } else { None }
}

fn presentacion(ruta: &Path) -> (bool, String) {
    let leeme = lee(&ruta.join("README.md")).replace("\r\n", "\n");
    if let Some(d) = json(&ruta.join("package.json"))["description"].as_str().filter(|d| !d.is_empty()) { return (!leeme.is_empty(), d.into()); }
    let parrafo = re!(r"\n\s*\n").split(&leeme).map(str::trim).find(|p| !p.is_empty() && !re!(r"^(#|!|\[!|<|```|\||>|-|\*|\d)").is_match(p)).unwrap_or("");
    (!leeme.is_empty(), a_texto(&re!(r"[*`_]|\]\([^)]*\)|\[").replace_all(parrafo, "")).chars().take(220).collect())
}

/// La portada va primero y el móvil, al final: por nombre, «vista-2» iría antes que «vista».
fn imagenes_en(dir: &Path, web: &str) -> Vec<String> {
    let mut v: Vec<String> = nombres(dir).into_iter().filter(|f| re!(r"(?i)\.(webp|png|jpe?g|avif)$").is_match(f)).collect();
    v.sort_by_key(|f| if f.starts_with("vista.") { 0 } else if f.starts_with("vista-") { 1 } else if f.starts_with("movil") { 3 } else { 2 });
    v.into_iter().map(|f| format!("{web}{f}")).collect()
}
/// Las capturas de un proyecto: en el portfolio o, si no hay, en su propia carpeta docs/capturas.
pub fn capturas_de(a: &Ajustes, carpeta: &str, slug: &str) -> Vec<String> {
    let Some(p) = a.portfolio() else { return imagenes_en(&a.raiz().join(carpeta).join("docs").join("capturas"), &format!("/capturas/{carpeta}/")) };
    let mut v = imagenes_en(&p.join("media").join(slug), &format!("/media/{slug}/"));
    v.extend(imagenes_en(&p.join("proyecto").join(slug).join("media"), &format!("/proyecto/{slug}/media/")));
    v
}

struct Comun { a: Ajustes, portada: Portada, zona: Vec<String>, repos: HashMap<String, Repo>, error: Option<String> }
fn comun() -> Comun {
    let a = ajustes();
    let (portada, (repos, error)) = std::thread::scope(|s| { let g = s.spawn(|| repos(&a.cuenta)); (leer_portada(a.portfolio().as_deref()), g.join().unwrap_or_else(|_| (HashMap::new(), Some("GitHub no responde".into())))) });
    let zona = tarjeta::en_zona(&portada.html);
    Comun { a, portada, zona, repos, error }
}
fn cuantos(n: usize, uno: &str, varios: &str) -> String { if n == 1 { format!("1 {uno}") } else { format!("{n} {varios}") } }

fn revisar_uno(carpeta: &str, c: &Comun) -> Proyecto {
    let ruta = c.a.raiz().join(carpeta);
    let suyo = c.a.proyectos.get(carpeta).cloned().unwrap_or_default();
    let (git, worker, (leeme, resumen)) = (mirar_git(&ruta), buscar_worker(&ruta), presentacion(&ruta));
    let con_portfolio = !c.a.portfolio.is_empty();
    let nombre_repo = repo_de_url(&git.remoto);
    let fijado = suyo.slug.clone().or_else(|| worker.as_ref()?.url.as_deref().and_then(slug_de_url));
    let mut t = buscar_tarjeta(&c.portada, nombre_repo.as_deref(), fijado.as_deref(), carpeta);
    let slug = fijado.or_else(|| t?.slugs.first().cloned()).unwrap_or_else(|| re!(r"[^a-z0-9]+").replace_all(&sin_tildes(carpeta).to_lowercase(), "-").trim_matches('-').to_string());
    let slug = if slug.is_empty() { "proyecto".into() } else { slug };
    if t.is_none() { t = buscar_tarjeta(&c.portada, None, Some(&slug), carpeta); }
    let en_github = nombre_repo.as_ref().and_then(|n| c.repos.get(&n.to_lowercase()));
    let descripcion = en_github.and_then(|r| r.description.clone()).filter(|d| !d.is_empty());
    let ficha = leer_ficha(&slug);
    let mut pasos = BTreeMap::new();

    // Repo
    let mut p = if git.remoto.is_empty() { paso("falta", if git.hay { "Tiene Git, pero no está en GitHub" } else { "Sin Git ni repositorio" }) }
        else if c.error.is_none() && en_github.is_none() { paso("falta", "El repositorio al que apunta no está en tu cuenta") }
        else if git.sin_subir > 0 { paso("medias", cuantos(git.sin_subir as usize, "commit sin subir", "commits sin subir")) }
        else if !git.sigue { paso("medias", format!("La rama {} no está subida", git.rama)) }
        else { paso("hecho", match en_github { Some(r) if r.visibility == "PRIVATE" => "Privado", Some(_) => "Público", None => "En GitHub" }) };
    if git.sin_guardar > 0 { p.avisos.push(cuantos(git.sin_guardar, "archivo con cambios sin guardar", "archivos con cambios sin guardar")); }
    if !leeme { p.avisos.push("No tiene README".into()); }
    if en_github.is_some() && descripcion.is_none() { p.avisos.push("Sin descripción en GitHub".into()); }
    p.url = en_github.map(|r| r.url.clone());
    pasos.insert("repo", p);

    // Demo
    let baja = slug.to_lowercase();
    let pagina = c.portada.paginas.iter().find(|p| p.to_lowercase() == baja);
    let url = suyo.demo.clone().or_else(|| worker.as_ref()?.url.clone())
        .or_else(|| t?.web.as_ref().map(|u| if u.starts_with('/') { format!("{}{u}", c.a.dominio) } else { u.clone() }))
        .or_else(|| (c.portada.reescrituras.contains(&baja) || pagina.is_some()).then(|| format!("{}/proyecto/{}", c.a.dominio, pagina.unwrap_or(&slug))))
        .or_else(|| en_github?.homepage_url.clone()).filter(|u| u.starts_with("http"));
    let web = url.as_deref().map(|u| mirar_web(u, false));
    let mut p = match (&url, &web) {
        (Some(u), Some(w)) if w.viva => paso("hecho", format!("{}{}", dominio_de(u), u.split_once("://").and_then(|(_, r)| r.find('/').map(|i| &r[i..])).unwrap_or("").trim_end_matches('/'))),
        (Some(_), Some(w)) if t.is_some() || suyo.demo.is_some() || w.codigo != 404 => paso("medias", if w.codigo > 0 { format!("La web responde {}", w.codigo) } else { "La web no responde".into() }),
        _ if worker.is_some() => paso("falta", "Listo para desplegar en Cloudflare"),
        (None, _) if web_local(&ruta).is_some() => paso("falta", "Tiene una web sin desplegar"),
        (Some(_), _) => paso("falta", "La dirección que tenía ya no existe"),
        _ => paso("noaplica", "No tiene una web que desplegar"),
    };
    if matches!(p.estado, "hecho" | "medias") { p.url = url; }
    pasos.insert("demo", p);

    // Capturas
    let mut suyas = capturas_de(&c.a, carpeta, &slug);
    for i in t.map(|t| t.imagenes.clone()).unwrap_or_default() { let i = if i.starts_with("media/") { format!("/{i}") } else { i }; if !suyas.contains(&i) { suyas.push(i); } }
    let mut p = if !suyas.is_empty() { paso("hecho", cuantos(suyas.len(), "imagen", "imágenes")) } else { match t {
        Some(t) if t.en_lista => paso("noaplica", "«Otros proyectos» va sin imágenes"),
        Some(_) => paso("hecho", "La tarjeta lleva su propio dibujo"),
        None => paso("falta", if con_portfolio { "Ninguna en el portfolio" } else { "Ninguna todavía" }),
    } };
    if web.is_some_and(|w| w.viva && !w.og) { p.avisos.push("La demo no tiene imagen para compartir".into()); }
    pasos.insert("capturas", p);

    // Ficha y tarjeta
    pasos.insert("ficha", match t {
        Some(t) if !t.textos.is_empty() => paso("hecho", if t.datos > 0 { format!("Texto y {}", cuantos(t.datos, "dato", "datos")) } else { "Texto en la tarjeta".into() }),
        _ if ficha.is_some() => paso("hecho", if con_portfolio { "Redactada, sin publicar" } else { "Redactada" }),
        _ => paso("falta", "Sin textos"),
    });
    let mut p = match t { Some(t) => paso("hecho", if t.en_lista { "En «Otros proyectos»" } else if t.juego { "En «Juegos»" } else { "En la portada" }), None if con_portfolio => paso("falta", "No sale en el portfolio"), None => paso("noaplica", "No has configurado un portfolio") };
    if t.is_some() && !c.a.dominio.is_empty() { p.url = Some(t.and_then(|t| t.id.as_ref()).map_or(c.a.dominio.clone(), |i| format!("{}/#{i}", c.a.dominio))); }
    pasos.insert("tarjeta", p);

    for k in &suyo.no_aplica { if let Some(p) = pasos.get_mut(k.as_str()) { if p.estado != "hecho" { p.estado = "noaplica"; p.nota = "No aplica".into(); } } }
    let faltan = PASOS.into_iter().filter(|k| matches!(pasos[k].estado, "falta" | "medias")).collect();
    // Hay titulares con una letra dibujada («rnamentos»): si es un trozo del nombre de la carpeta, manda la carpeta.
    let titular = t.map(|t| t.titulo.clone()).filter(|x| !x.is_empty() && largo(x) < 32 && !x.starts_with(|c: char| c.is_ascii_digit()) && !(carpeta.to_lowercase().ends_with(&x.to_lowercase()) && largo(carpeta) > largo(x)));
    let nombre = ficha.as_ref().and_then(|f| f["titulo"].as_str().map(str::to_string)).or(titular).unwrap_or_else(|| { let mut l = carpeta.chars(); l.next().map_or(String::new(), |c| c.to_uppercase().collect::<String>() + l.as_str()) });
    let tocado = || fs::metadata(&ruta).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
    Proyecto {
        carpeta: carpeta.into(), nombre, resumen: descripcion.unwrap_or(if resumen.is_empty() { t.and_then(|t| t.textos.first().cloned()).unwrap_or_default() } else { resumen }),
        fecha: if git.fecha > 0 { git.fecha } else { tocado() }, mensaje: git.mensaje, fuera: suyo.fuera, privado: suyo.privado.unwrap_or(en_github.is_some_and(|r| r.visibility == "PRIVATE")),
        captura: suyo.captura, no_aplica: suyo.no_aplica, pasos, faltan, imagenes: suyas.into_iter().filter(|i| !i.contains("/og.")).take(6).collect(),
        redactada: ficha.is_some(), gestionada: t.is_none_or(|t| t.id.as_ref().is_some_and(|i| c.zona.contains(i))), git: GitDe { rama: git.rama, sin_guardar: git.sin_guardar }, slug,
    }
}

fn carpetas(a: &Ajustes) -> Vec<String> {
    let raiz = a.raiz();
    let casa = a.portfolio().and_then(|p| p.canonicalize().ok());
    nombres(&raiz).into_iter().filter(|d| !d.starts_with('.') && d != "node_modules").filter(|d| { let r = raiz.join(d); r.is_dir() && (casa.is_none() || r.canonicalize().ok() != casa) }).collect()
}
pub fn revisar_todo() -> Result<Revision, String> {
    let c = comun();
    if !c.a.raiz().is_dir() { return Err(format!("No encuentro la carpeta {}. Elige otra en Ajustes.", c.a.raiz)); }
    let mut proyectos = en_tandas(&carpetas(&c.a), 24, |d| revisar_uno(d, &c));
    proyectos.sort_by_key(|p| std::cmp::Reverse(p.fecha));
    Ok(Revision { cuando: ahora(), aviso_github: c.error, proyectos })
}
pub fn revisar_proyecto(carpeta: &str) -> Result<Proyecto, String> {
    let c = comun();
    if !carpetas(&c.a).iter().any(|d| d == carpeta) { return Err("Ese proyecto no está en la carpeta.".into()); }
    Ok(revisar_uno(carpeta, &c))
}
