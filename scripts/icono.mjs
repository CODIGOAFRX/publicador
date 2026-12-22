// Dibuja el icono de la aplicación con Chrome: un .ico con siete tamaños y el .png grande. Uso: node scripts/icono.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { abrirNavegador } from './capturas.mjs';
const base = resolve(import.meta.dirname, '..');
const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${n}" height="${n}" style="display:block"><rect width="32" height="32" rx="7" fill="#0a0c10"/><path d="M4 16h7M21 16h7" stroke="#56e3c4" stroke-width="3" stroke-linecap="round"/><circle cx="16" cy="16" r="4" fill="none" stroke="#ff7a5c" stroke-width="3"/></svg>`;
const c = await abrirNavegador();
try {
  const fotos = {};
  for (const n of [16, 24, 32, 48, 64, 128, 256, 512]) {
    const p = await c.pagina({ ancho: Math.max(n, 64), alto: Math.max(n, 64), html: `<style>*{margin:0}</style>${svg(n)}` });
    await p.di('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    fotos[n] = Buffer.from((await p.di('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: n, height: n, scale: 1 } })).data, 'base64'); await p.cerrar();
  }
  const t = [16, 24, 32, 48, 64, 128, 256], cab = Buffer.alloc(6 + 16 * t.length); cab.writeUInt16LE(1, 2); cab.writeUInt16LE(t.length, 4);
  let pos = cab.length;
  t.forEach((n, i) => { const o = 6 + i * 16; cab[o] = n % 256; cab[o + 1] = n % 256; cab.writeUInt16LE(1, o + 4); cab.writeUInt16LE(32, o + 6); cab.writeUInt32LE(fotos[n].length, o + 8); cab.writeUInt32LE(pos, o + 12); pos += fotos[n].length; });
  mkdirSync(`${base}/app/icons`, { recursive: true });
  writeFileSync(`${base}/app/icons/icon.ico`, Buffer.concat([cab, ...t.map((n) => fotos[n])])); writeFileSync(`${base}/app/icons/icon.png`, fotos[512]);
} finally { await c.cerrar(); }
