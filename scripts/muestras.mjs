// Prepara las imágenes y las tarjetas de la demo, y la imagen para compartir. Antes: cargo build --example motor.
// Uso: node scripts/muestras.mjs [carpeta de capturas de repaso]
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirNavegador } from './capturas.mjs';
const web = resolve(import.meta.dirname, '../web');
const curva = Array.from({ length: 145 }, (_, i) => `${i * 10},${(430 - Math.sin(i / 23) * 150 - Math.sin(i / 11.5 + 1) * 46).toFixed(1)}`).join(' ');
const base = '<style>*{margin:0;box-sizing:border-box}body{width:1440px;height:900px;overflow:hidden;font-family:Georgia,serif}</style>';
const PAGINAS = {
  marea: `${base}<body style="background:#06262b;color:#eefaf6"><div style="padding:70px 90px;display:flex;justify-content:space-between;align-items:start"><div><p style="font-size:30px;color:#a9d6cb">Cala del Peñón Partido</p><h1 style="font-size:120px;font-weight:400;line-height:1.1">Sube hasta las 18:42</h1></div><p style="font-size:34px;text-align:right">1,24 m<br><span style="color:#a9d6cb">pleamar</span></p></div><svg viewBox="0 0 1440 620" style="position:absolute;bottom:0;left:0;width:1440px"><polygon points="0,620 ${curva} 1440,620" fill="#0d4a4c"/><polyline points="${curva}" fill="none" stroke="#7be0c3" stroke-width="5"/><line x1="560" x2="560" y1="180" y2="620" stroke="#eefaf6" stroke-width="2" stroke-dasharray="4 9"/><g fill="#a9d6cb" font-size="24" font-family="Georgia"><text x="90" y="590">06:00</text><text x="520" y="590">ahora</text><text x="960" y="590">18:00</text><text x="1290" y="590">00:00</text></g></svg>`,
  taller: `${base}<body style="background:#f2efe6;color:#1c1b18;padding:60px 70px"><h1 style="font-size:84px;font-weight:400;margin-bottom:40px">Semana 12</h1><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:26px;font-size:25px;line-height:1.35">${[['Recibidas', ['Gravel azul · frenos', 'Plegable · radio roto']], ['En el potro', ['Paseo verde · centrado', 'Carretera · cambio']], ['Esperan pieza', ['Eléctrica · batería']], ['Listas', ['Infantil roja · ruedines', 'Montaña · suspensión', 'Paseo negra · luces']]].map(([t, l], i) => `<section><h2 style="font-size:30px;font-weight:400;border-bottom:4px solid ${i === 3 ? '#b8431f' : '#1c1b18'};padding-bottom:12px;margin-bottom:20px">${t}</h2>${l.map((x) => `<p style="background:#fff;padding:24px;margin-bottom:16px;min-height:130px">${x.replace(' · ', '<br><span style="color:#6a655a">')}</span></p>`).join('')}</section>`).join('')}</div>`,
  muestra: `${base}<body style="background:#1a1f2b;color:#e7ecf3;display:grid;place-content:center;text-align:center"><p style="font-size:84px">Proyecto de ejemplo</p><p style="font-size:34px;color:#9aa6b8;margin-top:20px">Aquí iría la captura de su demo</p>`,
};
const TIPO = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const srv = createServer(async (q, r) => { let u = new URL(q.url, 'http://x').pathname.replace(/^\/proyecto\/publicador/, ''); if (u.endsWith('/')) u += 'index.html'; try { r.setHeader('content-type', TIPO[extname(u)] ?? 'text/plain'); r.end(await readFile(web + u)); } catch { r.writeHead(404).end(); } });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const c = await abrirNavegador();
try {
  for (const [n, html] of Object.entries(PAGINAS)) {
    const p = await c.pagina({ ancho: 1440, alto: 900, html }); mkdirSync(`${web}/demo/media/${n}`, { recursive: true });
    writeFileSync(`${web}/demo/media/${n}/vista.webp`, await p.foto('webp', 84)); await p.cerrar();
  }
  // Las tarjetas de la demo las dibuja el motor de verdad, sobre un portfolio de mentira.
  const t = mkdtempSync(join(tmpdir(), 'publicador-muestras-')), fichas = JSON.parse(await readFile(`${web}/../ui/src/demo/fichas.json`, 'utf8')), previas = {};
  mkdirSync(join(t, 'datos', 'fichas'), { recursive: true }); mkdirSync(join(t, 'portfolio'), { recursive: true });
  writeFileSync(join(t, 'portfolio', 'index.html'), '<div class="pareja-pc"></div>');
  writeFileSync(join(t, 'datos', 'ajustes.json'), JSON.stringify({ raiz: join(t, 'code'), portfolio: join(t, 'portfolio'), cuenta: 'ejemplo', programas: { gh: [process.execPath, '-e', 'console.log("[]")'] } }));
  for (const [n, f] of Object.entries(fichas)) {
    mkdirSync(join(t, 'code', n), { recursive: true }); cpSync(`${web}/demo/media/${n}`, join(t, 'portfolio', 'media', n), { recursive: true }); writeFileSync(join(t, 'datos', 'fichas', `${n}.json`), JSON.stringify(f));
    const s = execFileSync(join(process.env.CARGO_TARGET_DIR ?? resolve(web, '../app/target'), 'debug', 'examples', 'motor.exe'), ['previa', n], { env: { ...process.env, PUBLICADOR_DATOS: join(t, 'datos') }, encoding: 'utf8' });
    previas[n] = JSON.parse(s).bien.replaceAll('http://base', '%BASE%').replaceAll('src="/media/', 'src="media/');
  }
  rmSync(t, { recursive: true, force: true });
  writeFileSync(`${web}/../ui/src/demo/previas.json`, JSON.stringify(previas));
  execFileSync(process.execPath, [resolve(web, '../scripts/interfaz.mjs')]);
  // Publica Marea en la demo y retrata el momento en que trabaja en las capturas.
  const p = await c.pagina({ url: `http://127.0.0.1:${srv.address().port}/proyecto/publicador/demo/`, ancho: 1200, alto: 630 });
  await new Promise((r) => setTimeout(r, 2500));
  await p.evalua("document.querySelector('#principal').click()");
  await new Promise((r) => setTimeout(r, 9000));
  mkdirSync(`${web}/media`, { recursive: true }); writeFileSync(`${web}/media/og.jpg`, await p.foto('jpeg', 84));
  if (process.argv[2]) {
    await new Promise((r) => setTimeout(r, 11000));
    await p.di('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await p.evalua("document.querySelector('#tab-tarjeta').click()"); await new Promise((r) => setTimeout(r, 1500));
    writeFileSync(`${process.argv[2]}/demo-fin.png`, await p.foto('png')); await p.cerrar();
    for (const [n, w, h] of [['pc', 1440, 900], ['mv', 390, 844]]) {
      const q = await c.pagina({ url: `http://127.0.0.1:${srv.address().port}/proyecto/publicador/`, ancho: w, alto: h, movil: w < 500 }); await new Promise((r) => setTimeout(r, 2500));
      const alto = await q.evalua('document.documentElement.scrollHeight'); console.log(n, alto, await q.evalua('document.documentElement.scrollWidth-innerWidth'));
      await q.di('Emulation.setDeviceMetricsOverride', { width: w, height: alto, deviceScaleFactor: 1, mobile: w < 500 }); await new Promise((r) => setTimeout(r, 600));
      writeFileSync(`${process.argv[2]}/pub-${n}.png`, await q.foto('png'));
    }
  }
} finally { await c.cerrar(); srv.closeAllConnections(); srv.close(); }
