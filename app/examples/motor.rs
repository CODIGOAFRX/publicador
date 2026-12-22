//! El motor sin ventana, para las pruebas: cada orden contesta con una línea de JSON.
use motor::{ajustes, entorno, ficha, pasos, revisar, trabajo};
use serde_json::{json, Value};
use std::{env, thread, time::Duration};

fn main() {
    let a: Vec<String> = env::args().skip(1).collect();
    let x = |i: usize| a.get(i).map_or("", String::as_str);
    trabajo::escuchar(|t, v| if t == "linea" { eprintln!("{} | {}", v["paso"].as_str().unwrap_or(""), v["texto"].as_str().unwrap_or("")) });
    let r: Result<Value, String> = match x(0) {
        "revisar" => revisar::revisar_todo().map(|r| json!(r)),
        "proyecto" => revisar::revisar_proyecto(x(1)).map(|p| json!(p)),
        "publicar" => trabajo::publicar(x(1), &x(2).split(',').filter(|s| !s.is_empty()).map(String::from).collect::<Vec<_>>()).map(|_| {
            let tope: Option<u64> = env::var("PARAR_A").ok().and_then(|s| s.parse().ok());
            let mut ms = 0;
            while trabajo::ocupado() { thread::sleep(Duration::from_millis(50)); ms += 50; if tope.is_some_and(|t| ms >= t) { trabajo::parar(); } }
            json!(trabajo::actual())
        }),
        "limpiar" => ficha::limpiar(&serde_json::from_str(x(1)).unwrap_or_default()).map(Value::Object),
        "ficha" => ficha::limpiar(&serde_json::from_str(x(2)).unwrap_or_default()).and_then(|f| ajustes::guardar_ficha(x(1), &f)).map(|()| json!(true)),
        "leer-ficha" => Ok(json!(ajustes::leer_ficha(x(1)))),
        "previa" => revisar::revisar_proyecto(x(1)).map(|p| json!(pasos::previa(&p, "http://base"))),
        "ajustar" => ajustes::guardar_ajustes(&serde_json::from_str(x(1)).unwrap_or_default()).map(|a| json!(a)).map_err(|e| e.to_string()),
        "archivo" => Ok(json!(entorno::archivo(x(1)).map(|(t, b)| json!([t, b.len()])))),
        "entorno" => Ok(entorno::entorno()),
        _ => Err("orden desconocida".into()),
    };
    println!("{}", match r { Ok(v) => json!({ "bien": v }), Err(e) => json!({ "mal": e }) });
}
