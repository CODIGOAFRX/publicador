// Servidor del panel. Sólo escucha en este equipo y sólo obedece a su propia página.
import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { ajustes, cambiarProyecto, DATOS, guardarFicha, guardarJson, leerFicha, leerJson, PASOS } from './ajustes.js';
import { limpiar } from './ficha.js';
import { datosTarjeta } from './pasos.js';
import { olvidar, revisarProyecto, revisarTodo } from './revisar.js';
import { CSS_TARJETAS, dibujar, ZONAS } from './tarjeta.js';
import { escuchar, parar, publicar, trabajo } from './trabajo.js';

const PUERTO = Number(process.env.PUBLICADOR_PUERTO ?? 4747);
const UI = resolve(import.meta.dirname, '..', 'ui');
const LLAVE = randomBytes(24).toString('hex');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' };
const RUTA_REVISION = join(DATOS, 'revision.json');
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

function archivo(res, base, ruta, cabeceras = {}) {
  const f = resolve(base, `.${decodeURIComponent(ruta)}`);
  if (!(f + sep).startsWith(resolve(base) + sep) || !TIPOS[extname(f).toLowerCase()] || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': `${TIPOS[extname(f).toLowerCase()]}; charset=utf-8`, 'cache-control': 'no-cache', ...cabeceras });
  createReadStream(f).pipe(res);
}
const json = (res, valor, codigo = 200) => res.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(valor));
async function cuerpo(req) {
  let t = '';
  for await (const trozo of req) { t += trozo; if (t.length > 100_000) throw new Error('Petición demasiado grande.'); }
  return JSON.parse(t || '{}');
}

let enCurso = null;
const revisar = () => (enCurso ??= revisarTodo().then((r) => { guardarJson(RUTA_REVISION, r); return r; }).finally(() => { enCurso = null; }));

async function previa(res, carpeta) {
  const p = await revisarProyecto(carpeta), d = datosTarjeta(p);
  const cuerpoHtml = d.ficha ? ZONAS[d.ficha.seccion === 'juegos' ? 'juegos' : 'productos'].envuelve([dibujar(d)]) : '';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; frame-ancestors 'self'" });
  res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><title>Vista previa</title><link rel="stylesheet" href="/portfolio/styles.css"><style>${CSS_TARJETAS} html,body{background:#fff;overflow:auto!important} .pareja-pc{margin:0} .hidden-element{opacity:1!important;transform:none!important} a{pointer-events:none}</style><main>${cuerpoHtml}</main></html>`);
}

const api = {
  'GET /api/estado': async () => ({ revision: leerJson(RUTA_REVISION, null), trabajo: trabajo(), cuenta: ajustes().cuenta, dominio: ajustes().dominio }),
  'POST /api/revisar': async ({ fresco }) => { if (fresco) olvidar(); return revisar(); },
  'POST /api/publicar': async ({ carpeta, pasos }) => publicar(String(carpeta), Array.isArray(pasos) ? pasos.filter((x) => PASOS.includes(x)) : null),
  'POST /api/parar': async () => { parar(); return { ok: true }; },
  'POST /api/proyecto': async ({ carpeta, cambios = {} }) => {
    await revisarProyecto(String(carpeta)); // Comprueba que existe antes de guardar nada.
    const c = {};
    if ('fuera' in cambios) c.fuera = Boolean(cambios.fuera);
    if ('privado' in cambios) c.privado = Boolean(cambios.privado);
    if ('captura' in cambios) {
      if (!/^[A-Za-z0-9/_.#?=-]{0,80}$/.test(cambios.captura) || /^\/|\.\./.test(cambios.captura)) throw new Error('Escribe una ruta dentro de la demo, por ejemplo «demo/».');
      c.captura = cambios.captura;
    }
    if (Array.isArray(cambios.noAplica)) c.noAplica = cambios.noAplica.filter((x) => PASOS.includes(x));
    if ('slug' in cambios) {
      if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,48}$/.test(cambios.slug)) throw new Error('La dirección sólo admite letras, números y guiones.');
      c.slug = cambios.slug;
    }
    cambiarProyecto(carpeta, c);
    return revisarProyecto(carpeta);
  },
  'POST /api/ficha': async ({ carpeta, ficha }) => {
    const p = await revisarProyecto(String(carpeta));
    guardarFicha(p.slug, limpiar(ficha ?? {}));
    return { ficha: leerFicha(p.slug), proyecto: await revisarProyecto(carpeta) };
  },
};

export const servidor = createServer(async (req, res) => {
  const puerto = servidor.address().port;
  // Una web cualquiera puede apuntar un dominio suyo a 127.0.0.1: sólo valen estos dos nombres.
  if (![`127.0.0.1:${puerto}`, `localhost:${puerto}`].includes(req.headers.host)) { res.writeHead(403).end(); return; }
  const url = new URL(req.url, `http://${req.headers.host}`), via = `${req.method} ${url.pathname}`;
  try {
    if (api[via]) {
      if (req.headers['x-publicador'] !== LLAVE) return json(res, { error: 'La página es antigua. Recárgala.' }, 403);
      return json(res, await api[via](req.method === 'POST' ? await cuerpo(req) : {}));
    }
    if (req.method !== 'GET') { res.writeHead(405).end(); return; }
    if (url.pathname === '/api/ficha') { const p = await revisarProyecto(url.searchParams.get('carpeta')); return json(res, leerFicha(p.slug)); }
    if (url.pathname === '/api/eventos') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }).write(': hola\n\n');
      const dejar = escuchar((tipo, datos) => res.write(`event: ${tipo}\ndata: ${JSON.stringify(datos)}\n\n`));
      const latido = setInterval(() => res.write(': sigo\n\n'), 20_000);
      req.on('close', () => { dejar(); clearInterval(latido); });
      return;
    }
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
      return res.end(readFileSync(join(UI, 'index.html'), 'utf8').replace('%LLAVE%', LLAVE));
    }
    if (url.pathname === '/previa') return await previa(res, url.searchParams.get('carpeta'));
    // Capturas y estilos del portfolio, para las miniaturas y la vista previa.
    if (url.pathname.startsWith('/portfolio/')) return archivo(res, ajustes().portfolio, url.pathname.slice(10));
    if (/^\/(media|proyecto)\//.test(url.pathname)) return archivo(res, ajustes().portfolio, url.pathname);
    archivo(res, UI, url.pathname);
  } catch (e) { if (!res.headersSent) json(res, { error: e.message }, 400); else res.end(); }
});

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const direccion = `http://127.0.0.1:${PUERTO}`;
  const abrir = () => process.argv.includes('--abrir') && spawn('cmd.exe', ['/d', '/c', 'start', '', direccion], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
  servidor.on('error', (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    console.log(`El Publicador ya está abierto en ${direccion}`); abrir(); setTimeout(() => process.exit(0), 500);
  });
  servidor.listen(PUERTO, '127.0.0.1', () => { console.log(`Publicador en ${direccion}\nCierra esta ventana para apagarlo.`); abrir(); });
}
