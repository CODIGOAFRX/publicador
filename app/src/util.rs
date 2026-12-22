//! Piezas pequeñas que usan todos los módulos.
use std::{fs, path::Path, time::{SystemTime, UNIX_EPOCH}};

/// Expresión regular compilada una sola vez.
#[macro_export]
macro_rules! re {
    ($e:expr) => {{
        static R: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
        R.get_or_init(|| regex::Regex::new($e).expect("expresión válida"))
    }};
}

pub fn ahora() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

/// AAAAMMDDHHMM en hora universal: marca de versión para romper la caché.
pub fn sello() -> String {
    let s = ahora() / 1000;
    let (dias, resto) = ((s / 86_400) as i64, s % 86_400);
    // Días desde 1970 a fecha civil (algoritmo de Howard Hinnant).
    let z = dias + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}{m:02}{d:02}{:02}{:02}", resto / 3600, resto % 3600 / 60)
}

pub fn lee(ruta: &Path) -> String {
    fs::read(ruta).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default()
}

pub fn json(ruta: &Path) -> serde_json::Value {
    serde_json::from_str(&lee(ruta)).unwrap_or_default()
}

/// Nombres de una carpeta, en orden alfabético.
pub fn nombres(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> = fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    v.sort_by_key(|n| n.to_lowercase());
    v
}

pub fn sin_tildes(t: &str) -> String {
    t.chars().filter(|c| !('\u{300}'..='\u{36f}').contains(c)).map(|c| match c {
        'á' | 'à' | 'ä' | 'â' | 'ã' | 'å' => 'a', 'é' | 'è' | 'ë' | 'ê' => 'e', 'í' | 'ì' | 'ï' | 'î' => 'i',
        'ó' | 'ò' | 'ö' | 'ô' | 'õ' => 'o', 'ú' | 'ù' | 'ü' | 'û' => 'u', 'ñ' => 'n', 'ç' => 'c',
        'Á' | 'À' | 'Ä' | 'Â' => 'A', 'É' | 'È' | 'Ë' | 'Ê' => 'E', 'Í' | 'Ì' | 'Ï' | 'Î' => 'I',
        'Ó' | 'Ò' | 'Ö' | 'Ô' => 'O', 'Ú' | 'Ù' | 'Ü' | 'Û' => 'U', 'Ñ' => 'N', 'Ç' => 'C', otro => otro,
    }).collect()
}

/// Sólo letras y cifras, en minúscula: para comparar nombres.
pub fn normaliza(t: &str) -> String {
    sin_tildes(t).to_lowercase().chars().filter(char::is_ascii_alphanumeric).collect()
}

pub fn largo(t: &str) -> usize { t.chars().count() }

/// Recorta por palabras y añade puntos suspensivos.
pub fn recorta(t: &str, n: usize) -> String {
    if largo(t) <= n { return t.to_string(); }
    let corto: String = t.chars().take(n - 1).collect();
    format!("{}…", corto.rsplit_once(char::is_whitespace).map_or(corto.as_str(), |(a, _)| a).trim_end())
}

pub fn slug_de_url(url: &str) -> Option<String> {
    re!(r"/proyectos?/([^/#?]+)").captures(url).map(|c| c[1].to_string())
}

pub fn repo_de_url(url: &str) -> Option<String> {
    re!(r"github\.com[/:][^/]+/([^/#?]+)").captures(url).map(|c| c[1].trim_end_matches(".git").to_string())
}

/// El dominio de una dirección, sin «www.».
pub fn dominio_de(url: &str) -> &str {
    let sin = url.split_once("://").map_or(url, |(_, r)| r);
    let casa = sin.split(['/', '?', '#']).next().unwrap_or("");
    casa.strip_prefix("www.").unwrap_or(casa)
}

pub fn origen_de(url: &str) -> String {
    url.split_once("://").map_or(String::new(), |(e, r)| format!("{e}://{}", r.split(['/', '?', '#']).next().unwrap_or("")))
}
