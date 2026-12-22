// Prepara web/demo: la misma interfaz del panel con datos inventados. Uso: node scripts/monta-web.mjs
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const base = resolve(import.meta.dirname, '..'), demo = `${base}/web/demo`;
mkdirSync(demo, { recursive: true });
for (const f of ['app.js', 'telar.js', 'estilo.css', 'icono.svg', 'fuentes']) cpSync(`${base}/ui/${f}`, `${demo}/${f}`, { recursive: true });
for (const f of ['tarjeta.js', 'enlaces.js']) cpSync(`${base}/src/${f}`, `${demo}/${f}`);
cpSync(`${base}/web/datos-demo.js`, `${demo}/datos-demo.js`);
cpSync(`${base}/ui/icono.svg`, `${base}/web/icono.svg`);
const html = readFileSync(`${base}/ui/index.html`, 'utf8').replaceAll('href="/', 'href="').replace('%LLAVE%', 'demo')
  .replace('<title>Publicador</title>', '<title>Publicador · Demo con proyectos inventados</title>\n  <meta name="robots" content="noindex">')
  // Dos módulos en orden: primero los datos, después la aplicación.
  .replace('<script type="module" src="/app.js"></script>', '<script type="module" src="datos-demo.js"></script>\n  <script type="module" src="app.js"></script>');
writeFileSync(`${demo}/index.html`, html);
console.log('web/demo lista');
