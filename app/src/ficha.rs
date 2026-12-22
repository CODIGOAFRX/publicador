//! Los textos de la ficha: los redacta Claude Code leyendo el proyecto, sin poder tocar nada, o salen del README.
use crate::{ordenes::{orden, Freno, Orden}, re, util::{json, largo, nombres, recorta}};
use serde_json::{json, Map, Value};
use std::{path::Path, time::Duration};

const LIMITES: [(&str, usize); 6] = [("titulo", 32), ("categoria", 48), ("sub", 70), ("texto", 320), ("stack", 130), ("repo", 180)];

/// Deja sólo los campos conocidos, con su tipo y su tamaño.
pub fn limpiar(cruda: &Value) -> Result<Map<String, Value>, String> {
    let texto = |v: &Value| v.as_str().unwrap_or("").split_whitespace().collect::<Vec<_>>().join(" ");
    let mut f = Map::new();
    let juegos = cruda["seccion"].as_str().map_or(cruda["juego"] == true, |s| s == "juegos");
    f.insert("app".into(), json!(cruda["app"] == true));
    f.insert("seccion".into(), json!(if juegos { "juegos" } else { "productos" }));
    for (campo, tope) in LIMITES {
        let t = texto(&cruda[campo]);
        if largo(&t) > tope * 7 / 5 { return Err(format!("El campo «{campo}» es demasiado largo ({} caracteres; el máximo cómodo es {tope}).", largo(&t))); }
        if t.is_empty() && matches!(campo, "titulo" | "sub" | "texto" | "stack") { return Err(format!("Falta el campo «{campo}» de la ficha.")); }
        f.insert(campo.into(), t.into());
    }
    let lista = |k: &str| cruda[k].as_array().cloned().unwrap_or_default();
    f.insert("datos".into(), lista("datos").iter().map(|d| (texto(&d["nombre"]), texto(&d["valor"]))).filter(|(n, v)| !n.is_empty() && !v.is_empty()).take(3).map(|(n, v)| json!({ "nombre": n, "valor": v })).collect());
    f.insert("alts".into(), lista("alts").iter().map(texto).take(3).collect::<Vec<_>>().into());
    if let Some(d) = cruda["descarga"].as_str().filter(|d| re!(r#"^https://[^\s"<>]+$"#).is_match(d)) { f.insert("descarga".into(), d.into()); }
    let color = |k: &str| cruda["colores"][k].as_str().filter(|c| re!(r"^#[0-9a-fA-F]{6}$").is_match(c)).unwrap_or("").to_lowercase();
    f.insert("colores".into(), json!({ "fondo": color("fondo"), "tinta": color("tinta"), "acento": color("acento") }));
    Ok(f)
}

/// Sin Claude: un borrador con lo que ya dicen el README y el package.json.
pub fn borrador(nombre: &str, resumen: &str, ruta: &Path) -> Result<Map<String, Value>, String> {
    let resumen = if resumen.is_empty() { nombre } else { resumen };
    let mut stack: Vec<String> = vec![];
    let archivos = nombres(ruta).into_iter().chain(nombres(&ruta.join("src")));
    for f in archivos {
        let l = match f.rsplit_once('.').map(|(_, e)| e) { Some("ts" | "tsx") => "TypeScript", Some("js" | "mjs" | "jsx") => "JavaScript", Some("py") => "Python", Some("java") => "Java", Some("rs") => "Rust", Some("php") => "PHP", Some("cs") => "C#", Some("go") => "Go", Some("html") => "HTML", Some("css") => "CSS", _ => continue };
        if !stack.iter().any(|s| s == l) { stack.push(l.into()); }
    }
    stack.extend(json(&ruta.join("package.json"))["dependencies"].as_object().into_iter().flat_map(|d| d.keys().take(3).cloned()));
    stack.truncate(6);
    let frase = re!(r"[.!?]\s").find(resumen).map_or(resumen, |m| &resumen[..m.start()]);
    limpiar(&json!({ "titulo": recorta(nombre, 32), "categoria": "Proyecto", "sub": recorta(frase.trim_end_matches('.'), 70), "texto": recorta(resumen, 320), "repo": recorta(resumen, 180), "stack": if stack.is_empty() { "Código".into() } else { recorta(&stack.join(" · "), 130) } }))
}

pub fn redactar(carpeta: &str, ruta: &Path, linea: &dyn Fn(&str), freno: Freno) -> Result<Map<String, Value>, String> {
    linea("Claude está leyendo el proyecto. Gasta de tu suscripción y suele tardar uno o dos minutos.");
    let encargo = include_str!("../plantillas/encargo.txt").replace("{carpeta}", carpeta);
    let s = orden("claude", &["-p", "--output-format", "json", "--model", "sonnet", "--tools", "Read,Glob,Grep", "--restricted", "--no-session-persistence"],
        Orden { cwd: Some(ruta.into()), entrada: Some(encargo), freno: Some(freno), limite: Some(Duration::from_secs(360)), ..Default::default() })?;
    let r: Value = serde_json::from_str(s.salida.trim()).map_err(|e| format!("Claude no ha respondido bien: {e}"))?;
    let texto = r["result"].as_str().unwrap_or("");
    if r["is_error"] == true { return Err(format!("Claude no ha podido: {texto}")); }
    let j = texto.find('{').zip(texto.rfind('}')).filter(|(a, b)| a < b).and_then(|(a, b)| serde_json::from_str::<Value>(&texto[a..=b]).ok())
        .ok_or("Claude no ha devuelto la ficha. Vuelve a intentarlo o escríbela a mano.")?;
    limpiar(&j)
}
