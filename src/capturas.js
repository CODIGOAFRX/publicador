// Capturas con el Chrome instalado, por su protocolo de depuración. Sin dependencias.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NAVEGADORES = [
  process.env.PUBLICADOR_CHROME,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

export async function abrirNavegador() {
  const exe = NAVEGADORES.find((r) => existsSync(r));
  if (!exe) throw new Error('No encuentro Chrome ni Edge para hacer las capturas.');
  const perfil = mkdtempSync(join(tmpdir(), 'publicador-'));
  const hijo = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--lang=es-ES', 'about:blank'], { windowsHide: true });
  const cerrar = async () => {
    if (hijo.exitCode === null) {
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(hijo.pid), '/T', '/F'], { windowsHide: true }); else hijo.kill();
    }
    await pausa(300);
    try { rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows aún lo tiene abierto: es la carpeta temporal. */ }
  };
  try {
    const direccion = await new Promise((bien, mal) => {
      let texto = '';
      const reloj = setTimeout(() => mal(new Error('Chrome no ha arrancado a tiempo.')), 15_000);
      hijo.stderr.setEncoding('utf8').on('data', (t) => {
        texto += t;
        const m = /DevTools listening on (ws:\S+)/.exec(texto);
        if (m) { clearTimeout(reloj); bien(m[1]); }
      });
      hijo.on('error', mal);
    });
    const ws = new WebSocket(direccion);
    await new Promise((bien, mal) => { ws.onopen = bien; ws.onerror = () => mal(new Error('No se puede hablar con Chrome.')); });
    let n = 0;
    const espera = new Map(), oyentes = new Set();
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id && espera.has(m.id)) { const [b, x] = espera.get(m.id); espera.delete(m.id); m.error ? x(new Error(m.error.message)) : b(m.result); }
      else for (const o of oyentes) o(m);
    };
    ws.onclose = () => { for (const [, mal] of espera.values()) mal(new Error('Chrome se ha cerrado.')); espera.clear(); };
    const pide = (method, params = {}, sessionId) => new Promise((b, x) => { const id = ++n; espera.set(id, [b, x]); ws.send(JSON.stringify({ id, method, params, sessionId })); });

    async function pagina({ url, ancho, alto, escala = 1, movil = false, html }) {
      const { targetId } = await pide('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await pide('Target.attachToTarget', { targetId, flatten: true });
      const di = (m, p) => pide(m, p, sessionId);
      await di('Page.enable');
      await di('Emulation.setDeviceMetricsOverride', { width: ancho, height: alto, deviceScaleFactor: escala, mobile: movil });
      if (movil) await di('Emulation.setTouchEmulationEnabled', { enabled: true });
      if (html) {
        const { frameTree } = await di('Page.getFrameTree');
        await di('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
      } else {
        const cargada = new Promise((b) => { const o = (m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') { oyentes.delete(o); b(); } }; oyentes.add(o); });
        const { errorText } = await di('Page.navigate', { url });
        if (errorText) throw new Error(`No se puede abrir ${url}: ${errorText}`);
        await Promise.race([cargada, pausa(20_000)]);
      }
      const evalua = async (expression) => (await di('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
      await Promise.race([evalua('Promise.all([document.fonts.ready, ...[...document.images].filter(i=>i.loading!=="lazy"&&!i.complete).map(i=>new Promise(r=>{i.onload=i.onerror=r}))]).then(()=>1)'), pausa(8000)]);
      return {
        evalua, di,
        foto: async (format = 'webp', quality = 86) => Buffer.from((await di('Page.captureScreenshot', { format, ...(format === 'png' ? {} : { quality }) })).data, 'base64'),
        cerrar: () => pide('Target.closeTarget', { targetId }),
      };
    }
    return { pagina, cerrar: async () => { ws.close(); await cerrar(); } };
  } catch (e) { await cerrar(); throw e; }
}

/** Las cinco imágenes de una publicación, sacadas de su web. Devuelve [{ nombre, datos }]. */
export async function fotografiarWeb(url, { espera = 2500, dice = () => {}, senal } = {}) {
  const chrome = await abrirNavegador();
  const parar = () => { chrome.cerrar(); };
  senal?.addEventListener('abort', parar, { once: true });
  try {
    const fotos = [];
    const pc = await chrome.pagina({ url, ancho: 1440, alto: 900, escala: 1.5 });
    await pausa(espera);
    fotos.push({ nombre: 'vista.webp', datos: await pc.foto() });
    dice('Escritorio, primera pantalla');
    const largo = await pc.evalua('document.documentElement.scrollHeight - innerHeight');
    if (largo > 700) for (const [i, parte] of [[2, 0.38], [3, 0.72]]) {
      // Por tramos, para que las escenas que dependen del scroll lleguen a dibujarse.
      await pc.evalua(`(async()=>{const a=scrollY,b=${Math.round(largo * parte)};for(let k=1;k<=12;k++){scrollTo({top:a+(b-a)*k/12,behavior:'instant'});await new Promise(r=>setTimeout(r,60))}})()`);
      await pausa(1400);
      fotos.push({ nombre: `vista-${i}.webp`, datos: await pc.foto() });
      dice(`Escritorio, al ${Math.round(parte * 100)} % de la página`);
    }
    await pc.cerrar();
    const movil = await chrome.pagina({ url, ancho: 390, alto: 844, escala: 2, movil: true });
    await pausa(espera);
    fotos.push({ nombre: 'movil.webp', datos: await movil.foto() });
    dice('Móvil');
    await movil.cerrar();
    const og = await chrome.pagina({ url, ancho: 1200, alto: 630 });
    await pausa(espera);
    fotos.push({ nombre: 'og.jpg', datos: await og.foto('jpeg', 84) });
    dice('Imagen para compartir');
    return fotos;
  } finally { senal?.removeEventListener('abort', parar); await chrome.cerrar(); }
}

/** Para apps de escritorio: pasa a .webp las capturas que ya hay en la carpeta del proyecto. */
export async function convertirImagenes(imagenes, { dice = () => {} } = {}) {
  const chrome = await abrirNavegador();
  try {
    const fotos = [];
    const pinta = async (img, ancho, alto, escala, formato) => {
      const p = await chrome.pagina({ ancho, alto, escala, html: `<style>*{margin:0}body{background:#131518}img{display:block;width:100vw;height:100vh;object-fit:cover;object-position:left top}</style><img src="data:${img.tipo};base64,${img.datos.toString('base64')}">` });
      const datos = await p.foto(formato, 86);
      await p.cerrar();
      return datos;
    };
    for (const [i, img] of imagenes.slice(0, 3).entries()) {
      fotos.push({ nombre: i ? `vista-${i + 1}.webp` : 'vista.webp', datos: await pinta(img, 1440, 900, 1.5, 'webp') });
      dice(`Convertida ${img.nombre}`);
    }
    fotos.push({ nombre: 'og.jpg', datos: await pinta(imagenes[0], 1200, 630, 1, 'jpeg') });
    return fotos;
  } finally { await chrome.cerrar(); }
}
