//! Una publicación cada vez: encadena los pasos y va contando lo que pasa.
use crate::{ajustes::PASOS, ordenes::{Freno, PARADO}, pasos::{hacer, Contexto}, revisar::{revisar_proyecto, Proyecto}, util::ahora};
use serde::Serialize;
use serde_json::{json, Value};
use std::{sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex, OnceLock}, thread};

#[derive(Clone, Serialize)]
pub struct PasoHecho { pub paso: &'static str, pub estado: &'static str }
#[derive(Clone, Serialize)]
pub struct Linea { t: u64, paso: String, texto: String }
#[derive(Clone, Serialize)]
pub struct Trabajo { pub carpeta: String, pub nombre: String, pub estado: &'static str, pub inicio: u64, pub fin: Option<u64>, pub error: Option<String>, pub pasos: Vec<PasoHecho>, pub lineas: Vec<Linea> }

type Emisor = Box<dyn Fn(&str, Value) + Send + Sync>;
static EMISOR: OnceLock<Emisor> = OnceLock::new();
static ACTUAL: Mutex<Option<Trabajo>> = Mutex::new(None);
static FRENO: Mutex<Option<Freno>> = Mutex::new(None);
const EN_MARCHA: &str = "en marcha";

/// A quién se cuenta lo que pasa. Se pone una vez, al arrancar.
pub fn escuchar(f: impl Fn(&str, Value) + Send + Sync + 'static) { let _ = EMISOR.set(Box::new(f)); }
pub fn emitir(tipo: &str, v: Value) { if let Some(f) = EMISOR.get() { f(tipo, v); } }
pub fn actual() -> Option<Trabajo> { ACTUAL.lock().unwrap_or_else(|e| e.into_inner()).clone() }
pub fn ocupado() -> bool { actual().is_some_and(|t| t.estado == EN_MARCHA) }
pub fn parar() { if let Some(f) = FRENO.lock().unwrap_or_else(|e| e.into_inner()).as_ref() { f.store(true, Ordering::Relaxed); } }

/// Cambia el trabajo en curso y, si se pide, lo cuenta.
fn cambia(avisa: bool, f: impl FnOnce(&mut Trabajo)) {
    let mut g = ACTUAL.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(t) = g.as_mut() { f(t); if avisa { let v = json!(t); drop(g); emitir("trabajo", v); } }
}
fn linea(paso: &str, texto: &str) {
    let l = Linea { t: ahora(), paso: paso.into(), texto: texto.chars().take(400).collect() };
    let v = json!(l);
    cambia(false, |t| { if t.lineas.len() >= 600 { t.lineas.remove(0); } t.lineas.push(l); });
    emitir("linea", v);
}

pub fn publicar(carpeta: &str, pedidos: &[String]) -> Result<Trabajo, String> {
    if let Some(t) = actual().filter(|t| t.estado == EN_MARCHA) { return Err(format!("Se está publicando {}. Espera a que termine.", t.nombre)); }
    let p = revisar_proyecto(carpeta)?;
    let lista: Vec<&'static str> = PASOS.into_iter().filter(|k| if pedidos.is_empty() { p.faltan.contains(k) } else { pedidos.iter().any(|x| x == k) }).collect();
    if lista.is_empty() { return Err("No le falta ningún paso.".into()); }
    if !p.gestionada && lista.iter().any(|k| matches!(*k, "capturas" | "ficha" | "tarjeta")) { return Err("Su tarjeta está hecha a mano: el Publicador no la cambia.".into()); }
    let t = Trabajo { carpeta: carpeta.into(), nombre: p.nombre.clone(), estado: EN_MARCHA, inicio: ahora(), fin: None, error: None, pasos: lista.iter().map(|k| PasoHecho { paso: k, estado: "espera" }).collect(), lineas: vec![] };
    {
        let mut g = ACTUAL.lock().unwrap_or_else(|e| e.into_inner());
        if g.as_ref().is_some_and(|x| x.estado == EN_MARCHA) { return Err("Ya hay una publicación en marcha.".into()); }
        *g = Some(t.clone());
    }
    let freno: Freno = Arc::new(AtomicBool::new(false));
    *FRENO.lock().unwrap_or_else(|e| e.into_inner()) = Some(freno.clone());
    emitir("trabajo", json!(t));
    thread::spawn(move || correr(p, &lista, &freno));
    Ok(t)
}

fn correr(mut p: Proyecto, lista: &[&'static str], freno: &Freno) {
    let carpeta = p.carpeta.clone();
    let r = (|| -> Result<(), String> {
        for (i, paso) in lista.iter().enumerate() {
            cambia(true, |t| t.pasos[i].estado = EN_MARCHA);
            if let Err(e) = hacer(paso, &Contexto { p: &p, linea: &|t| linea(paso, t), freno: freno.clone() }) { cambia(false, |t| t.pasos[i].estado = "fallo"); return Err(e); }
            p = revisar_proyecto(&carpeta)?; // Cada paso parte de lo que hay de verdad, no de lo que se supone.
            emitir("proyecto", json!(p));
            cambia(true, |t| t.pasos[i].estado = "hecho");
        }
        Ok(())
    })();
    let (estado, error) = match r {
        Ok(()) => ("hecho", None),
        Err(e) if e == PARADO || freno.load(Ordering::Relaxed) => ("parado", Some("Parado por ti. Lo que ya estaba hecho se queda hecho.".to_string())),
        Err(e) => ("fallo", Some(e)),
    };
    if let Some(e) = &error { linea("error", e); }
    if let Ok(p) = revisar_proyecto(&carpeta) { emitir("proyecto", json!(p)); }
    cambia(true, |t| { t.estado = estado; t.error = error; t.fin = Some(ahora()); });
}
