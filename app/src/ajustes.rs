//! Ajustes de la aplicación. Viven en ~/.publicador, fuera del programa. PUBLICADOR_DATOS cambia la carpeta (tests).
use crate::{re, util::{json, lee}};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::{collections::HashMap, env, fs, path::{Path, PathBuf}, sync::Mutex};

pub const PASOS: [&str; 5] = ["repo", "demo", "capturas", "ficha", "tarjeta"];

pub fn datos() -> PathBuf {
    env::var_os("PUBLICADOR_DATOS").map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env::var_os("USERPROFILE").or_else(|| env::var_os("HOME")).unwrap_or_default()).join(".publicador"))
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct DeProyecto {
    pub fuera: bool,
    #[serde(skip_serializing_if = "Option::is_none")] pub privado: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")] pub slug: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub demo: Option<String>,
    pub captura: String,
    pub no_aplica: Vec<String>,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Ajustes {
    /// Pasa a true al guardar la primera configuración.
    pub listo: bool,
    pub raiz: String,
    pub cuenta: String,
    /// Carpeta con el index.html del portfolio. Vacía: no hay paso Tarjeta.
    pub portfolio: String,
    /// Dirección pública del portfolio.
    pub dominio: String,
    /// Dominio en Cloudflare para las demos. Vacío: la dirección gratuita de workers.dev.
    pub zona: String,
    /// «claude» o «leeme».
    pub textos: String,
    /// Programas externos que sustituyen a los normales. Sólo lo usan los tests.
    #[serde(skip_serializing_if = "HashMap::is_empty")] pub programas: HashMap<String, Vec<String>>,
    pub proyectos: HashMap<String, DeProyecto>,
}

impl Ajustes {
    pub fn raiz(&self) -> PathBuf { PathBuf::from(&self.raiz) }
    pub fn portfolio(&self) -> Option<PathBuf> { (!self.portfolio.is_empty()).then(|| PathBuf::from(&self.portfolio)) }
}

static CERROJO: Mutex<()> = Mutex::new(());
fn ruta() -> PathBuf { datos().join("ajustes.json") }

pub fn ajustes() -> Ajustes {
    let mut a: Ajustes = serde_json::from_str(&lee(&ruta())).unwrap_or_default();
    if a.textos.is_empty() { a.textos = "claude".into(); }
    a
}

/// Escribe en un temporal y renombra: un corte a mitad no deja el archivo roto.
pub fn guardar_json<T: Serialize>(ruta: &Path, valor: &T) -> Result<(), String> {
    let falla = |e: std::io::Error| format!("No se puede guardar {}: {e}", ruta.display());
    if let Some(d) = ruta.parent() { fs::create_dir_all(d).map_err(falla)?; }
    let temporal = ruta.with_extension("json.tmp");
    fs::write(&temporal, serde_json::to_string_pretty(valor).map_err(|e| e.to_string())?).map_err(falla)?;
    fs::rename(&temporal, ruta).map_err(falla)
}

pub fn cambiar_proyecto(carpeta: &str, cambia: impl FnOnce(&mut DeProyecto)) -> Result<(), String> {
    let _c = CERROJO.lock().unwrap_or_else(|e| e.into_inner());
    let mut a = ajustes();
    cambia(a.proyectos.entry(carpeta.to_string()).or_default());
    guardar_json(&ruta(), &a)
}

/// Comprueba y guarda la configuración general. El fallo es { campo, error }.
pub fn guardar_ajustes(n: &Value) -> Result<Ajustes, Value> {
    let t = |k: &str| n[k].as_str().unwrap_or("").trim().to_string();
    let falla = |campo: &str, m: &str| Err(json!({ "campo": campo, "error": m }));
    let (raiz, portfolio, cuenta) = (t("raiz"), t("portfolio"), t("cuenta"));
    if raiz.is_empty() || !Path::new(&raiz).is_dir() { return falla("raiz", "Elige la carpeta donde guardas tus proyectos."); }
    if !re!(r"^[A-Za-z0-9][A-Za-z0-9-]{0,38}$").is_match(&cuenta) { return falla("cuenta", "Conecta tu cuenta de GitHub o escribe su nombre."); }
    let escrita = t("zona").to_lowercase();
    let zona = crate::util::dominio_de(&escrita).to_string();
    if !zona.is_empty() && !re!(r"^([a-z0-9-]+\.)+[a-z]{2,}$").is_match(&zona) { return falla("zona", "Escribe sólo el dominio, por ejemplo midominio.com."); }
    let mut dominio = t("dominio").trim_end_matches('/').to_string();
    if portfolio.is_empty() { dominio.clear(); } else {
        let p = Path::new(&portfolio);
        if !p.join("index.html").is_file() { return falla("portfolio", "En esa carpeta no hay un index.html. Por ahora sólo sirven los portfolios hechos en HTML."); }
        if !p.join(".git").exists() { return falla("portfolio", "Esa carpeta no tiene Git, y la tarjeta se publica con un push."); }
        if !dominio.is_empty() && !dominio.contains("://") { dominio = format!("https://{dominio}"); }
        if !dominio.is_empty() && !re!(r"^https?://[^\s/]+(/\S*)?$").is_match(&dominio) { return falla("dominio", "Escribe la dirección completa, por ejemplo https://midominio.com."); }
    }
    let _c = CERROJO.lock().unwrap_or_else(|e| e.into_inner());
    let mut a = ajustes();
    a.listo = true; a.raiz = raiz; a.portfolio = portfolio; a.cuenta = cuenta; a.zona = zona; a.dominio = dominio;
    a.textos = if n["textos"] == "leeme" { "leeme" } else { "claude" }.into();
    guardar_json(&ruta(), &a).map_err(|e| json!({ "campo": "", "error": e }))?;
    Ok(a)
}

fn ruta_ficha(slug: &str) -> PathBuf { datos().join("fichas").join(format!("{slug}.json")) }
pub fn leer_ficha(slug: &str) -> Option<Value> { Some(json(&ruta_ficha(slug))).filter(Value::is_object) }
pub fn guardar_ficha(slug: &str, f: &Map<String, Value>) -> Result<(), String> { guardar_json(&ruta_ficha(slug), f) }
