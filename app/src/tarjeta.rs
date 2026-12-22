//! Dibuja la tarjeta y la coloca en la portada del portfolio, dentro de una zona propia.
use crate::{re, util::slug_de_url};
use serde_json::Value;

const NOTA: &str = "Tarjetas generadas: no editar a mano, se cambian desde el Publicador.";
/// Un portfolio cualquiera sólo necesita esta marca donde quiera las tarjetas.
pub const MARCA: &str = "<!-- publicador -->";
pub const CSS_PROPIA: &str = include_str!("../plantillas/propia.css");
pub const CSS_SUELTAS: &str = include_str!("../plantillas/sueltas.css");
const CSS_ABRE: &str = "/* Publicador: tarjetas generadas";
const CSS_CIERRA: &str = "/* Publicador: fin */";

/// Las dos zonas de mi portada: su marca, el bloque del que cuelgan la primera vez y su sangría.
struct Zona { marca: &'static str, tras: &'static str, etiqueta: &'static str, donde: &'static str, sangria: usize }
const PRODUCTOS: Zona = Zona { marca: "publicador", tras: "<div class=\"pareja-pc\">", etiqueta: "div", donde: "el bloque de Cuadro y Caudal", sangria: 24 };
const JUEGOS: Zona = Zona { marca: "publicador:juegos", tras: "<article id=\"rafaga\"", etiqueta: "article", donde: "la ficha de Ráfaga", sangria: 20 };

pub type Tarjetas = Vec<(String, String)>;
#[derive(Default)]
pub struct Zonas { pub productos: Tarjetas, pub juegos: Tarjetas }

/// Mi portfolio tiene sus propias tarjetas a media página; los demás usan la tarjeta suelta.
pub fn es_propio(html: &str) -> bool { html.contains("class=\"pareja-pc\"") }

/// (inicio, fin) de una zona, marcas incluidas.
fn tramo(html: &str, marca: &str) -> Option<(usize, usize)> {
    let cierre = format!("<!-- {marca}:fin -->");
    let a = html.find(&format!("<!-- {marca}:inicio"))?;
    Some((a, a + html[a..].find(&cierre)? + cierre.len()))
}

fn esc(t: &str) -> String { t.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;") }

// ---------------------------------------------------------------- Colores

type Rgb = [u8; 3];
fn rgb(h: &str) -> Option<Rgb> {
    if !re!(r"^#[0-9a-fA-F]{6}$").is_match(h) { return None; }
    let n = u32::from_str_radix(&h[1..], 16).ok()?;
    Some([(n >> 16) as u8, (n >> 8) as u8, n as u8])
}
fn hex(c: Rgb) -> String { format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2]) }
fn luz(c: Rgb) -> f64 {
    let l = |v: u8| { let v = f64::from(v) / 255.0; if v <= 0.04045 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) } };
    0.2126 * l(c[0]) + 0.7152 * l(c[1]) + 0.0722 * l(c[2])
}
fn contraste(a: Rgb, b: Rgb) -> f64 { let (x, y) = (luz(a).max(luz(b)), luz(a).min(luz(b))); (x + 0.05) / (y + 0.05) }
fn mezcla(a: Rgb, b: Rgb, t: f64) -> Rgb { std::array::from_fn(|i| (f64::from(a[i]) + (f64::from(b[i]) - f64::from(a[i])) * t).round() as u8) }

pub struct Paleta { pub fondo: String, pub tinta: String, pub suave: String, pub linea: String, pub acento: String }
/// Claude propone tres colores y aquí se comprueba que se leen.
pub fn paleta(c: &Value) -> Paleta {
    let da = |k: &str| c[k].as_str().and_then(rgb);
    let f = da("fondo").unwrap_or([16, 17, 20]);
    let mut t = da("tinta").unwrap_or([241, 241, 239]);
    if contraste(f, t) < 7.0 { t = if luz(f) > 0.18 { [18, 18, 18] } else { [244, 244, 242] }; }
    let suave = [0.35, 0.28, 0.2, 0.1].into_iter().map(|p| mezcla(t, f, p)).find(|m| contraste(*m, f) >= 4.6).unwrap_or(t);
    let acento = da("acento").filter(|a| contraste(*a, f) >= 3.0).unwrap_or(t);
    Paleta { fondo: hex(f), tinta: hex(t), suave: hex(suave), linea: hex(mezcla(t, f, 0.8)), acento: hex(acento) }
}

// ---------------------------------------------------------------- Dibujo

pub struct Datos<'a> { pub slug: &'a str, pub ficha: &'a Value, pub imagenes: &'a [String], pub demo: Option<&'a str>, pub repo: Option<&'a str> }

fn ruta_local(demo: &str) -> String {
    match (slug_de_url(demo), demo.split_once("://").and_then(|(_, r)| r.find('/').map(|i| r[i..].to_string()))) { (Some(_), Some(r)) => r, _ => demo.into() }
}
fn externo(u: &str) -> &'static str { if u.starts_with('/') { "" } else { " target=\"_blank\" rel=\"noopener noreferrer\"" } }
fn uno<'a>(v: &'a Value, k: &str) -> &'a str { v[k].as_str().unwrap_or("") }
fn alt(f: &Value, i: usize, si_no: String) -> String { esc(&f["alts"][i].as_str().filter(|t| !t.is_empty()).map_or(si_no, String::from)) }
fn junta(v: Vec<Option<String>>) -> String { v.into_iter().flatten().collect::<Vec<_>>().join("\n") }

/// Tarjeta de Productos de mi portfolio, con la construcción de Cuadro y Caudal.
fn dibujar_producto(p: &Datos) -> String {
    let (f, c) = (p.ficha, paleta(&p.ficha["colores"]));
    let (slug, titulo) = (esc(p.slug), esc(uno(f, "titulo")));
    let local = p.demo.map(ruta_local);
    let destino = local.clone().or(p.repo.map(String::from));
    let vistas: Vec<&String> = p.imagenes.iter().filter(|i| re!(r"/vista(-\d)?\.webp$").is_match(i)).take(3).collect();
    // El relevo de pantallas del portfolio dura tres turnos: con menos de tres imágenes habría huecos vacíos.
    let fotos = if vistas.len() == 3 { &vistas[..] } else { &vistas[..vistas.len().min(1)] };
    let quieta = if fotos.len() == 1 { " style=\"opacity:1;animation:none\"" } else { "" };
    let img: Vec<String> = fotos.iter().enumerate().map(|(i, s)| format!("<img src=\"{}\" width=\"2160\" height=\"1350\" loading=\"lazy\"{quieta} alt=\"{}\">", esc(s), alt(f, i, format!("Captura de {}", uno(f, "titulo"))))).collect();
    let (abre, cierra) = destino.map_or(("<div class=\"pc-ventana\">".into(), "</div>"), |d| (format!("<a class=\"pc-ventana\" href=\"{}\"{} aria-label=\"Ver {titulo}\">", esc(&d), externo(&d)), "</a>"));
    let mut hechos: Vec<(&str, &str)> = f["datos"].as_array().into_iter().flatten().take(3).map(|d| (uno(d, "nombre"), uno(d, "valor"))).collect();
    hechos.push(("Stack", uno(f, "stack")));
    let hechos: Vec<String> = hechos.iter().filter(|(n, v)| !n.is_empty() && !v.is_empty()).map(|(n, v)| format!("        <div><dt>{}</dt><dd>{}</dd></div>", esc(n), esc(v))).collect();
    let enlaces = junta(vec![
        Some(uno(f, "descarga")).filter(|d| d.starts_with("https://")).map(|d| format!("        <a href=\"{}\">Descargar para Windows</a>", esc(d))),
        local.map(|l| format!("        <a href=\"{}\"{}>{}</a>", esc(&l), externo(&l), if f["app"] == true { "Ver cómo funciona" } else { "Probar la demo" })),
        p.repo.map(|r| format!("        <a href=\"{}\" target=\"_blank\" rel=\"noopener noreferrer\">Ver código</a>", esc(r))),
    ]);
    format!("<article id=\"{slug}\" class=\"gen hidden-element\" style=\"--pc-fondo:{};--pc-tinta:{};--pc-suave:{};--pc-linea:{};--pc-acento:{}\" aria-labelledby=\"{slug}-title\">
    <div class=\"pc-cabeza\">
        <p class=\"case-index\">{}</p>
        <h3 id=\"{slug}-title\" class=\"pc-titulo\">{titulo}</h3>
    </div>
    <div class=\"pc-texto\">
        <p class=\"pc-sub\">{}</p>
        <p>{}</p>
    </div>
    {abre}
        {}
    {cierra}
    <dl class=\"case-facts\">
{}
    </dl>
    <div class=\"case-links\">
{enlaces}
    </div>
</article>", c.fondo, c.tinta, c.suave, c.linea, c.acento, esc(uno(f, "categoria")), esc(uno(f, "sub")), esc(uno(f, "texto")), img.join("\n        "), hechos.join("\n"))
}

/// Ficha de la sección Juegos. Usa «escena.webp» si la hay: una imagen de la partida, sin el menú.
fn dibujar_juego(p: &Datos) -> String {
    let (f, c) = (p.ficha, paleta(&p.ficha["colores"]));
    let (slug, n) = (esc(p.slug), esc(uno(f, "titulo")));
    let busca = |fin: &str| p.imagenes.iter().find(|i| i.ends_with(fin));
    let escena = busca("/escena.webp").or_else(|| busca("/vista.webp")).map(|e| format!("<img class=\"gambit-escena\" src=\"{}\" width=\"2160\" height=\"1350\" alt=\"{}\" loading=\"lazy\" decoding=\"async\">", esc(e), alt(f, 1, f["alts"][0].as_str().map_or(format!("Una partida de {}", uno(f, "titulo")), String::from))));
    let enlaces = junta(vec![
        p.demo.map(|d| format!("            <a class=\"gambit-jugar\" href=\"{}\" aria-label=\"Jugar a {n}\">Jugar ahora</a>", esc(&ruta_local(d)))),
        p.repo.map(|r| format!("            <a href=\"{}\" target=\"_blank\" rel=\"noopener noreferrer\" aria-label=\"Ver código de {n} en GitHub\">Ver código</a>", esc(r))),
    ]);
    format!("<article id=\"{slug}\" class=\"gambit gen-juego\" style=\"--pc-fondo:{};--pc-tinta:{};--pc-acento:{}\" aria-labelledby=\"{slug}-title\">
    {}
    <div class=\"gambit-ficha\">
        <p class=\"gambit-genero\">{}</p>
        <h3 id=\"{slug}-title\">{n}</h3>
        <p class=\"gambit-texto\">{}</p>
        <div class=\"gambit-enlaces\">
{enlaces}
        </div>
        <p class=\"gambit-stack\">{}</p>
    </div>
</article>", c.fondo, c.tinta, c.acento, escena.unwrap_or_default(), esc(uno(f, "categoria")), esc(uno(f, "texto")), esc(uno(f, "stack")))
}

/// Tarjeta para un portfolio cualquiera: trae todos sus estilos y no depende de los de la página.
fn dibujar_suelta(p: &Datos) -> String {
    let (f, c) = (p.ficha, paleta(&p.ficha["colores"]));
    let foto = p.imagenes.iter().find(|i| i.ends_with("/vista.webp")).map(|i| format!("<img src=\"{}\" width=\"2160\" height=\"1350\" loading=\"lazy\" alt=\"{}\">", esc(i.trim_start_matches('/')), alt(f, 0, format!("Captura de {}", uno(f, "titulo")))));
    let enlace = |u: &str, t: &str| format!("<a href=\"{}\" target=\"_blank\" rel=\"noopener noreferrer\">{t}</a>", esc(u));
    let enlaces: Vec<String> = [Some(uno(f, "descarga")).filter(|d| d.starts_with("https://")).map(|d| enlace(d, "Descargar")), p.demo.map(|d| enlace(d, "Probar la demo")), p.repo.map(|r| enlace(r, "Ver código"))].into_iter().flatten().collect();
    format!("<article id=\"{}\" class=\"pub-tarjeta\" style=\"--pub-fondo:{};--pub-tinta:{};--pub-suave:{};--pub-linea:{};--pub-acento:{}\">
    {}
    <div>
        <h3>{}</h3>
        <p class=\"pub-sub\">{}</p>
        <p>{}</p>
        <p class=\"pub-stack\">{}</p>
        <p class=\"pub-enlaces\">{}</p>
    </div>
</article>", esc(p.slug), c.fondo, c.tinta, c.suave, c.linea, c.acento, foto.unwrap_or_default(), esc(uno(f, "titulo")), esc(uno(f, "sub")), esc(uno(f, "texto")), esc(uno(f, "stack")), enlaces.join(" "))
}

pub fn dibujar(p: &Datos, propio: bool) -> String {
    if !propio { dibujar_suelta(p) } else if p.ficha["seccion"] == "juegos" { dibujar_juego(p) } else { dibujar_producto(p) }
}

// ---------------------------------------------------------------- Colocación

/// De dos en dos, como Cuadro y Caudal. Si queda una suelta, va la primera y a fila entera.
fn agrupar(t: &[String]) -> String {
    let (sola, resto) = t.split_at(t.len() % 2);
    let grupo = |g: &[String], extra: &str| format!("<div class=\"pareja-pc{extra}\">\n{}\n</div>", g.join("\n\n"));
    sola.iter().map(|x| grupo(std::slice::from_ref(x), " pareja-pc--sola")).chain(resto.chunks(2).map(|g| grupo(g, ""))).collect::<Vec<_>>().join("\n\n")
}

pub fn leer_zonas(html: &str) -> Zonas {
    let html = html.replace("\r\n", "\n");
    let lee = |z: &Zona| tramo(&html, z.marca).map(|(a, b)| re!(r#"(?s)<article id="([^"]+)".*?</article>"#).captures_iter(&html[a..b])
        .map(|c| (c[1].to_string(), re!(r"\n( {24}| {20})").replace_all(&c[0], "\n").into_owned())).collect()).unwrap_or_default();
    Zonas { productos: lee(&PRODUCTOS), juegos: lee(&JUEGOS) }
}
pub fn en_zona(html: &str) -> Vec<String> { let z = leer_zonas(html); z.productos.into_iter().chain(z.juegos).map(|(s, _)| s).collect() }

fn fin_de_bloque(html: &str, desde: usize, etiqueta: &str) -> Option<usize> {
    let (abre, cierra) = (format!("<{etiqueta}"), format!("</{etiqueta}>"));
    let (mut i, mut hondo) = (desde, 0);
    loop {
        let c = html[i..].find(&cierra)? + i;
        match html[i..].find(&abre) { Some(a) if a + i < c => { hondo += 1; i += a + abre.len(); } _ => { hondo -= 1; i = c + cierra.len(); if hondo == 0 { return Some(i); } } }
    }
}

/// Rehace las zonas de la portada. Una zona vacía desaparece; una nueva se pone tras su bloque de referencia.
pub fn colocar(html: &str, zonas: &Zonas) -> Result<String, String> {
    let solo = |t: &Tarjetas| t.iter().map(|(_, h)| h.clone()).collect::<Vec<_>>();
    if !es_propio(html) {
        let t = [solo(&zonas.productos), solo(&zonas.juegos)].concat();
        let zona = format!("<!-- publicador:inicio. {NOTA} -->\n<div class=\"pub-tarjetas\">\n{}\n</div>\n<!-- publicador:fin -->", t.join("\n\n"));
        let mut h = if let Some((a, b)) = tramo(html, "publicador") { format!("{}{zona}{}", &html[..a], &html[b..]) }
            else if html.contains(MARCA) { html.replacen(MARCA, &zona, 1) }
            else { return Err(format!("Tu portfolio no dice dónde van las tarjetas. Escribe {MARCA} en su index.html, en el sitio que quieras.")) };
        if !h.contains("publicador.css") { if let Some(m) = re!(r"(?i)</head>").find(&h).map(|m| m.start()) { h.insert_str(m, "  <link rel=\"stylesheet\" href=\"publicador.css?v=0\">\n"); } }
        return Ok(h);
    }
    let mut html = html.to_string();
    for (z, t) in [(&PRODUCTOS, solo(&zonas.productos)), (&JUEGOS, solo(&zonas.juegos))] {
        let hay = tramo(&html, z.marca);
        if t.is_empty() { if let Some((a, b)) = hay { html = format!("{}{}", html[..a].trim_end_matches([' ', '\n', '\r']), &html[b..]); } continue; }
        let sangria = " ".repeat(z.sangria);
        let cuerpo = if z.etiqueta == "div" { agrupar(&t) } else { t.join("\n\n") };
        let zona = format!("<!-- {m}:inicio. {NOTA} -->\n{cuerpo}\n<!-- {m}:fin -->", m = z.marca).lines().enumerate().map(|(i, l)| if i > 0 && !l.is_empty() { format!("{sangria}{l}") } else { l.into() }).collect::<Vec<_>>().join("\n");
        html = if let Some((a, b)) = hay { format!("{}{zona}{}", &html[..a], &html[b..]) } else {
            let fin = html.find(z.tras).and_then(|i| fin_de_bloque(&html, i, z.etiqueta)).ok_or(format!("No encuentro {} en la portada, y es donde van las tarjetas nuevas.", z.donde))?;
            format!("{}\n\n{sangria}{zona}{}", &html[..fin], &html[fin..])
        };
    }
    Ok(html)
}

/// Pone los estilos de las tarjetas o los cambia por los de esta versión.
pub fn poner_estilos(css: &str) -> String {
    match (css.find(CSS_ABRE), css.find(CSS_CIERRA)) {
        (Some(a), Some(b)) if b > a => format!("{}{CSS_PROPIA}{}", &css[..a], &css[b + CSS_CIERRA.len()..]),
        _ => format!("{}\n\n{CSS_PROPIA}\n", css.trim_end()),
    }
}
pub fn subir_version(html: &str, sello: &str) -> String {
    let r = if es_propio(html) { re!(r#"(href="/?styles\.css\?v=)[^"]*""#) } else { re!(r#"(href="publicador\.css\?v=)[^"]*""#) };
    r.replace(html, format!("${{1}}{sello}\"")).into_owned()
}

/// Página suelta con una sola tarjeta, para verla antes de publicarla. `base` es de donde salen sus imágenes y estilos.
pub fn previa(p: &Datos, propio: bool, base: &str) -> String {
    let t = dibujar(p, propio);
    let (hoja, css, cuerpo) = match (propio, p.ficha["seccion"] == "juegos") {
        (true, true) => ("<link rel=\"stylesheet\" href=\"/styles.css\">", CSS_PROPIA, t),
        (true, false) => ("<link rel=\"stylesheet\" href=\"/styles.css\">", CSS_PROPIA, agrupar(&[t])),
        _ => ("", CSS_SUELTAS, format!("<div class=\"pub-tarjetas\" style=\"max-width:620px;margin:auto;font-family:system-ui\">{t}</div>")),
    };
    format!("<!doctype html><html lang=\"es\"><meta charset=\"utf-8\"><title>Vista previa</title><base href=\"{base}/\">{hoja}<style>{css} html,body{{margin:0;background:#fff;overflow:hidden!important}} .pareja-pc{{margin:0}} .hidden-element{{opacity:1!important;transform:none!important}} a{{pointer-events:none}}</style><main>{cuerpo}</main></html>")
}
