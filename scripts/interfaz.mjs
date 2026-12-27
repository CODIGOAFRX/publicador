// Compila la interfaz de TypeScript a dist/ (la aplicación) y a web/demo (la demostración). Uso: npm run interfaz
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
const base = resolve(import.meta.dirname, '..');
const html = readFileSync(`${base}/ui/index.html`, 'utf8');
for (const [entrada, destino] of [['ui/src/principal.ts', 'dist'], ['ui/src/demo/demo.ts', 'web/demo']]) {
  const d = `${base}/${destino}`, demo = destino !== 'dist';
  if (!demo) rmSync(d, { recursive: true, force: true });
  mkdirSync(d, { recursive: true });
  await build({ entryPoints: [`${base}/${entrada}`], outfile: `${d}/app.js`, bundle: true, minify: true, format: 'esm', target: 'es2023', logLevel: 'warning' });
  for (const f of ['estilo.css', 'transiciones.css', 'icono.svg', 'fuentes']) cpSync(`${base}/ui/${f}`, `${d}/${f}`, { recursive: true });
  writeFileSync(`${d}/index.html`, demo ? html.replace('<title>Publicador</title>', '<title>Publicador · Demo con proyectos inventados</title>\n  <meta name="robots" content="noindex">') : html);
}
cpSync(`${base}/ui/icono.svg`, `${base}/web/icono.svg`);
console.log('Interfaz lista en dist/ y web/demo/');
