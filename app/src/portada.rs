//! Lee las tarjetas que ya hay en el portfolio: las del HTML y las de la lista de script.js.
use crate::{re, util::{json, largo, lee, nombres, normaliza, repo_de_url, slug_de_url}};
use std::{collections::HashSet, path::Path};

pub fn a_texto(html: &str) -> String {
    let t = re!(r"(?s)<script.*?</script>|<style.*?</style>|<svg.*?</svg>|<[^>]+>").replace_all(html, " ");
    let t = t.replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'").replace("&amp;", "&");
    t.split_whitespace().collect::<Vec<_>>().join(" ")
}
/// En los titulares, las etiquetas parten palabras («Saga<b>AF</b>»): se quitan sin dejar hueco.
fn a_titular(html: &str) -> String {
    let t = re!(r"<br[^>]*>").replace_all(html, " ");
    a_texto(&re!(r"<[^>]+>").replace_all(&t, "")).trim_end_matches('.').trim_end().to_string()
}

#[derive(Default, Clone)]
pub struct Tarjeta {
    pub id: Option<String>, pub titulo: String, pub en_lista: bool, pub juego: bool,
    pub textos: Vec<String>, pub datos: usize, pub imagenes: Vec<String>, pub web: Option<String>,
    pub slugs: Vec<String>, pub repos: Vec<String>,
}
fn con_enlaces(mut t: Tarjeta, enlaces: &[String]) -> Tarjeta {
    t.slugs = enlaces.iter().filter_map(|e| slug_de_url(e)).map(|s| s.to_lowercase()).collect();
    t.repos = enlaces.iter().filter(|e| !re!(r"/(releases|blob|tree)/").is_match(e)).filter_map(|e| repo_de_url(e)).map(|s| s.to_lowercase()).collect();
    t.web = enlaces.iter().find(|e| !e.contains("github.com") && !re!(r"\.(exe|msi|mp4|pdf|zip)$").is_match(e)).cloned();
    t
}

#[derive(Default)]
pub struct Portada { pub html: String, pub tarjetas: Vec<Tarjeta>, pub reescrituras: HashSet<String>, pub paginas: Vec<String> }

pub fn leer_portada(portfolio: Option<&Path>) -> Portada {
    let Some(dir) = portfolio else { return Portada::default() };
    let html = lee(&dir.join("index.html"));
    let todas = |r: &regex::Regex, t: &str| r.captures_iter(t).map(|c| c[1].to_string()).collect::<Vec<_>>();
    let mut bloques: Vec<(String, String)> = re!(r"(?s)<article\b([^>]*)>(.*?)</article>").captures_iter(&html).map(|c| (c[1].into(), c[2].into())).collect();
    // Hay piezas que son una sección entera, sin <article>: valen las que enlazan a un repositorio propio.
    bloques.extend(re!(r#"(?s)<section\b([^>]*\bid="[^"]+"[^>]*)>(.*?)</section>"#).captures_iter(&html).map(|c| (c[1].to_string(), c[2].to_string()))
        .filter(|(_, c)| !c.contains("<article") && re!(r#"github\.com/[^/"]+/[^/"]+""#).is_match(c)));
    let mut tarjetas: Vec<Tarjeta> = bloques.iter().map(|(at, cuerpo)| con_enlaces(Tarjeta {
        id: re!(r#"\bid="([^"]+)""#).captures(at).map(|c| c[1].to_string()),
        juego: re!(r#"\bclass="(gambit|polo)\b"#).is_match(at),
        titulo: re!(r"(?s)<h[2-4][^>]*>(.*?)</h[2-4]>").captures(cuerpo).map(|c| a_titular(&c[1])).unwrap_or_default(),
        textos: todas(re!(r"(?s)<p\b[^>]*>(.*?)</p>"), cuerpo).iter().map(|p| a_texto(p)).filter(|t| largo(t) > 40).collect(),
        datos: re!(r"(?s)<dt>.*?</dt>\s*<dd>").find_iter(cuerpo).count(),
        imagenes: todas(re!(r#"<img\b[^>]*src="([^"]+)""#), cuerpo),
        ..Default::default()
    }, &todas(re!(r#"href="([^"]+)""#), cuerpo))).collect();

    let guion = lee(&dir.join("script.js"));
    if let Some(c) = re!(r"(?s)const projects = \[(.*?)\n\s*\];").captures(&guion) {
        for bloque in re!(r"\n\s*\},?\s*\n").split(&c[1]) {
            let campo = |n: &str| re!(r"\b(name|description|goal|tech|href|codeHref): '((?:[^'\\]|\\.)*)'").captures_iter(bloque).find(|c| &c[1] == n).map(|c| c[2].replace("\\'", "'"));
            let Some(titulo) = campo("name") else { continue };
            let enlaces: Vec<String> = [campo("href"), campo("codeHref")].into_iter().flatten().collect();
            tarjetas.push(con_enlaces(Tarjeta { titulo, en_lista: true, textos: [campo("description"), campo("goal")].into_iter().flatten().collect(), datos: usize::from(campo("tech").is_some()), ..Default::default() }, &enlaces));
        }
    }
    let reescrituras = json(&dir.join("vercel.json"))["rewrites"].as_array().into_iter().flatten()
        .filter(|r| r["destination"].as_str().is_some_and(|d| d.starts_with("https:")))
        .filter_map(|r| slug_de_url(r["source"].as_str()?)).map(|s| s.to_lowercase()).collect();
    Portada { html, tarjetas, reescrituras, paginas: nombres(&dir.join("proyecto")) }
}

/// La tarjeta de un proyecto: primero por su repo, luego por su id y luego por su ruta.
pub fn buscar_tarjeta<'a>(p: &'a Portada, repo: Option<&str>, slug: Option<&str>, carpeta: &str) -> Option<&'a Tarjeta> {
    let (r, s, c, sn) = (repo.map(str::to_lowercase), slug.map(str::to_lowercase), normaliza(carpeta), normaliza(slug.unwrap_or("")));
    let busca = |f: &dyn Fn(&Tarjeta) -> bool| p.tarjetas.iter().find(|t| f(t));
    r.and_then(|r| busca(&|t| t.repos.contains(&r)))
        .or_else(|| busca(&|t| t.id.as_deref().map(normaliza).is_some_and(|i| i == c || i == sn)))
        .or_else(|| s.and_then(|s| busca(&|t| t.slugs.contains(&s))))
        .or_else(|| busca(&|t| normaliza(&t.titulo) == c))
        // «Biblioteca · Estación Diseño» es la carpeta bibliotecaAPI: vale una primera palabra larga.
        .or_else(|| busca(&|t| { let p1 = normaliza(t.titulo.split(' ').next().unwrap_or("")); p1.len() >= 8 && c.starts_with(&p1) }))
}
