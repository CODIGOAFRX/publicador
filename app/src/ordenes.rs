//! Lanza programas externos, recoge su salida y sabe pararlos.
use crate::{ajustes::ajustes, re, util::ahora};
use std::{io::{Read, Write}, path::{Path, PathBuf}, process::{Child, Command, Stdio}, sync::{atomic::{AtomicBool, Ordering}, mpsc, Arc, Mutex}, thread, time::Duration};

pub type Freno = Arc<AtomicBool>;
pub const PARADO: &str = "Parado.";
const GH: &str = r"C:\Program Files\GitHub CLI\gh.exe";

fn programa(nombre: &str) -> Vec<String> {
    if let Some(p) = ajustes().programas.remove(nombre) { return p; }
    let v: &[&str] = match nombre {
        "gh" if Path::new(GH).exists() => &[GH],
        "npm" => &["cmd.exe", "/d", "/c", "npm"],
        "wrangler" => &["cmd.exe", "/d", "/c", "npx", "--yes", "wrangler"],
        "claude" => &["cmd.exe", "/d", "/c", "npx", "-y", "@anthropic-ai/claude-code@latest"],
        otro => return vec![otro.to_string()],
    };
    v.iter().map(ToString::to_string).collect()
}

/// Un proceso sin ventana negra.
pub fn callado(exe: &str) -> Command {
    let mut c = Command::new(exe);
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
    c
}

/// Matar cmd.exe deja vivo a npm: se cierra el árbol que ha abierto este proceso.
pub fn matar(h: &mut Child) {
    let _ = callado("taskkill").args(["/PID", &h.id().to_string(), "/T", "/F"]).stdout(Stdio::null()).stderr(Stdio::null()).status();
    let _ = h.kill();
    let _ = h.wait();
}

pub struct Salida { pub codigo: i32, pub salida: String, pub errores: String }

#[derive(Default)]
pub struct Orden<'a> {
    pub cwd: Option<PathBuf>,
    pub linea: Option<&'a (dyn Fn(&str) + Sync)>,
    pub freno: Option<Freno>,
    pub entrada: Option<String>,
    pub limite: Option<Duration>,
    pub tolera: bool,
}

/// Ejecuta un programa. Los argumentos van en lista: nunca se monta una orden con texto escrito por nadie.
pub fn orden(nombre: &str, args: &[&str], o: Orden) -> Result<Salida, String> {
    let quiere_parar = || o.freno.as_ref().is_some_and(|f| f.load(Ordering::Relaxed));
    if quiere_parar() { return Err(PARADO.into()); }
    let p = programa(nombre);
    let mut c = callado(&p[0]);
    c.args(&p[1..]).args(args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped())
        .env("NO_COLOR", "1").env("FORCE_COLOR", "0").env("GIT_TERMINAL_PROMPT", "0").env("CI", "1");
    if let Some(d) = &o.cwd { c.current_dir(d); }
    let mut h = c.spawn().map_err(|e| if e.kind() == std::io::ErrorKind::NotFound { format!("Falta {nombre}. Mira en Ajustes qué hay que instalar.") } else { format!("No se puede abrir {nombre}: {e}") })?;
    let mut entra = h.stdin.take();
    let texto = o.entrada.clone().unwrap_or_default();
    thread::spawn(move || { if let Some(e) = entra.as_mut() { let _ = e.write_all(texto.as_bytes()); } });

    let (tx, rx) = mpsc::channel::<(bool, Vec<u8>)>();
    let lector = |mut f: Box<dyn Read + Send>, error: bool| { let tx = tx.clone(); thread::spawn(move || { let mut b = [0u8; 8192]; while let Ok(n) = f.read(&mut b) { if n == 0 || tx.send((error, b[..n].to_vec())).is_err() { break; } } }) };
    lector(Box::new(h.stdout.take().expect("stdout")), false);
    lector(Box::new(h.stderr.take().expect("stderr")), true);
    drop(tx);

    let (mut fuera, mut errores, mut restos) = (Vec::new(), Vec::new(), [Vec::new(), Vec::new()]);
    let fin = ahora() + o.limite.unwrap_or(Duration::from_secs(120)).as_millis() as u64;
    let limpia = |b: &[u8]| re!(r"\x1b\[[0-9;?]*[A-Za-z]").replace_all(&String::from_utf8_lossy(b), "").into_owned();
    let suelta = |b: &[u8]| if let Some(f) = o.linea { let t = limpia(b); if !t.trim().is_empty() { f(t.trim_end()); } };
    let mut acabado: Option<u64> = None;
    loop {
        match rx.recv_timeout(Duration::from_millis(30)) {
            Ok((error, trozo)) => {
                if error { errores.extend_from_slice(&trozo) } else { fuera.extend_from_slice(&trozo) }
                if o.linea.is_some() {
                    let r: &mut Vec<u8> = &mut restos[usize::from(error)];
                    r.extend_from_slice(&trozo);
                    while let Some(i) = r.iter().position(|b| *b == b'\n' || *b == b'\r') { let l: Vec<u8> = r.drain(..=i).collect(); suelta(&l[..i]); }
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
            // Un nieto puede quedarse con la tubería abierta: si el programa ya ha acabado, no se le espera más de un segundo.
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if acabado.is_none() && matches!(h.try_wait(), Ok(Some(_))) { acabado = Some(ahora()); }
                if acabado.is_some_and(|t| ahora() > t + 1000) { break; }
            }
        }
        if quiere_parar() { matar(&mut h); return Err(PARADO.into()); }
        if ahora() > fin { matar(&mut h); return Err(format!("{nombre} no ha terminado a tiempo.")); }
    }
    for r in &restos { suelta(r); }
    let codigo = h.wait().map_err(|e| e.to_string())?.code().unwrap_or(-1);
    let (salida, errores) = (limpia(&fuera), limpia(&errores));
    if codigo != 0 && !o.tolera {
        let t = if errores.trim().is_empty() { &salida } else { &errores };
        let v: Vec<&str> = t.trim().lines().map(str::trim).filter(|l| !l.is_empty()).collect();
        let ultimas = v[v.len().saturating_sub(3)..].join(" ");
        return Err(if ultimas.is_empty() { format!("{nombre} ha fallado (código {codigo}).") } else { ultimas });
    }
    Ok(Salida { codigo, salida, errores })
}

/// Git, con la salida recortada.
pub fn git(cwd: &Path, args: &[&str]) -> Result<String, String> {
    orden("git", args, Orden { cwd: Some(cwd.into()), ..Default::default() }).map(|s| s.salida.trim().to_string())
}
pub fn git_o_nada(cwd: &Path, args: &[&str]) -> String {
    orden("git", args, Orden { cwd: Some(cwd.into()), tolera: true, limite: Some(Duration::from_secs(15)), ..Default::default() }).map(|s| s.salida.trim().to_string()).unwrap_or_default()
}

/// Aplica `f` a cada elemento con `tope` hilos, conservando el orden.
pub fn en_tandas<T: Sync, R: Send>(lista: &[T], tope: usize, f: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let (sig, salida) = (std::sync::atomic::AtomicUsize::new(0), Mutex::new(Vec::with_capacity(lista.len())));
    thread::scope(|s| for _ in 0..tope.min(lista.len()) {
        s.spawn(|| loop {
            let i = sig.fetch_add(1, Ordering::Relaxed);
            let Some(x) = lista.get(i) else { break };
            let r = f(x);
            salida.lock().unwrap().push((i, r));
        });
    });
    let mut v = salida.into_inner().unwrap();
    v.sort_by_key(|(i, _)| *i);
    v.into_iter().map(|(_, r)| r).collect()
}
