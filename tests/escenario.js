// Escenario de pruebas: una carpeta temporal con proyectos inventados, un portfolio copiado y dobles de GitHub, Cloudflare y Claude.
// Nada sale a internet. Lo usan los tests; `node tests/escenario.js` abre el panel sobre él, con datos feos y pasos lentos.
import { execFile, execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PAUSA = process.env.LENTO ? 'await new Promise((r) => setTimeout(r, 5000));' : '';
const base = mkdtempSync(join(tmpdir(), 'publicador-test-'));
const raiz = join(base, 'code'), portfolio = join(raiz, 'portfolio'), nube = join(base, 'nube'), datos = join(base, 'datos');
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const escribe = (r, t) => { mkdirSync(resolve(r, '..'), { recursive: true }); writeFileSync(r, t); };
const real = resolve(import.meta.dirname, '..', '..', 'portfolio');
mkdirSync(portfolio, { recursive: true }); mkdirSync(nube); mkdirSync(datos);

// Web de mentira: sirve lo «desplegado» y la portada según el último push.
const web = createServer((req, res) => {
  const ruta = new URL(req.url, 'http://x').pathname;
  try {
    if (ruta === '/') return res.setHeader('content-type', 'text/html').end(execFileSync('git', ['show', 'main:index.html'], { cwd: join(base, 'portfolio.git'), maxBuffer: 1e8 }));
    const f = join(nube, ruta.endsWith('/') ? `${ruta}index.html` : ruta);
    res.setHeader('content-type', 'text/html').end(readFileSync(f));
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const dominio = `http://127.0.0.1:${web.address().port}`;

for (const f of ['index.html', 'styles.css', 'script.js', 'vercel.json']) cpSync(join(real, f), join(portfolio, f));
// Sin las tarjetas que el panel haya publicado de verdad: el escenario empieza de cero.
writeFileSync(join(portfolio, 'index.html'), readFileSync(join(real, 'index.html'), 'utf8').replace(/\s*<!-- publicador(:juegos)?:inicio[\s\S]*?<!-- publicador(:juegos)?:fin -->/g, ''));
export const TARJETAS = readFileSync(join(portfolio, 'index.html'), 'utf8').match(/<article\b/g).length;
git(portfolio, 'init', '-q', '-b', 'main'); git(portfolio, 'add', '-A'); git(portfolio, 'commit', '-qm', 'copia');
git(base, 'clone', '-q', '--bare', portfolio, 'portfolio.git');
git(portfolio, 'remote', 'add', 'origin', join(base, 'portfolio.git')); git(portfolio, 'fetch', '-q'); git(portfolio, 'branch', '-q', '-u', 'origin/main');

const PAGINA = '<!doctype html><meta charset=utf-8><title>Faro</title><style>body{margin:0;background:linear-gradient(#123,#e84);height:3000px;font:80px Georgia;color:#fff}</style><h1>Faro</h1><p>Una web de prueba con sitio de sobra para bajar.</p>';
escribe(join(raiz, 'faro', 'index.html'), PAGINA);
escribe(join(raiz, 'faro', 'README.md'), '# Faro\n\nUna web de prueba para el panel.\n');
escribe(join(raiz, 'faro', 'notas.md'), 'esto no se despliega');
escribe(join(raiz, 'boya', 'index.html'), PAGINA.replaceAll('Faro', 'Boya'));
escribe(join(raiz, 'secreta', 'index.html'), PAGINA);
escribe(join(raiz, 'programa', 'dist', 'index.html'), '<p>interfaz</p>'); escribe(join(raiz, 'programa', 'web', 'index.html'), PAGINA);
escribe(join(raiz, 'cuesta', 'Cuesta.html'), `${PAGINA}<a href="/#cuesta">Portada</a>`);
escribe(join(raiz, 'rota', 'index.html'), `${PAGINA}<script src="/assets/app.js"></script>`);
escribe(join(raiz, 'secreta', 'config.js'), `const k = '${'ghp_'}${'a1B2c3D4e5'.repeat(4)}';`);
escribe(join(raiz, 'consola', 'README.md'), '# Consola\n\nPrograma sin web.\n');

escribe(join(base, 'gh.mjs'), `
import { execFile, execFileSync } from 'node:child_process'; import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
const a = process.argv.slice(2), dir = ${JSON.stringify(base)} + '/hub-'; const lee = () => { try { return JSON.parse(readFileSync(dir + 'lista.json', 'utf8')); } catch { return []; } }; const guarda = (l) => writeFileSync(dir + 'lista.json', JSON.stringify(l));
if (a[1] === 'list') console.log(JSON.stringify(lee()));
else if (a[1] === 'view') { const r = lee().find((x) => 'PRUEBA/' + x.name === a[2]); if (!r) { console.error('no existe'); process.exit(1); } console.log(JSON.stringify(r)); }
else if (a[1] === 'create') { const name = a[2].split('/')[1], bare = dir + 'github.com/PRUEBA/' + name + '.git'; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]); execFileSync('git', ['remote', 'add', 'origin', bare]); execFileSync('git', ['push', '-q', '-u', 'origin', 'main']); guarda([...lee(), { name, visibility: a.includes('--public') ? 'PUBLIC' : 'PRIVATE', description: '', homepageUrl: '', url: 'https://github.com/PRUEBA/' + name }]); }
else if (a[1] === 'edit') { const l = lee(), r = l.find((x) => 'PRUEBA/' + x.name === a[2]); r.description = a[a.indexOf('--description') + 1]; r.homepageUrl = a[a.indexOf('--homepage') + 1]; guarda(l); }`);
escribe(join(base, 'wrangler.mjs'), `import { cpSync, readFileSync } from 'node:fs'; cpSync('sitio', ${JSON.stringify(nube)}, { recursive: true }); ${PAUSA} console.log('Deployed\\n  https://' + JSON.parse(readFileSync('wrangler.json', 'utf8')).name + '.prueba.workers.dev');`);
escribe(join(base, 'claude.mjs'), `${PAUSA} let t=''; for await (const x of process.stdin) t+=x; const n=/carpeta «([^»]+)»/.exec(t)[1]; const f={titulo:n[0].toUpperCase()+n.slice(1),categoria:'Web de prueba',sub:'Alumbra <la> costa & el puerto.',texto:'Hace de proyecto en los tests. No existe fuera de ellos.',datos:[{nombre:'Probado',valor:'En una carpeta temporal.'}],stack:'HTML · CSS',repo:'Proyecto de prueba',alts:['Portada'],colores:{fondo:'#113355',tinta:'#224466',acento:'#ee8844'}}; console.log(JSON.stringify({is_error:false,result:'Aquí va: '+JSON.stringify(f)}));`);
const nodo = (f) => [process.execPath, join(base, f)];
escribe(join(datos, 'ajustes.json'), JSON.stringify({ raiz, portfolio, listo: true, cuenta: 'PRUEBA', dominio, zona: dominio.slice(7), textos: 'claude', programas: { gh: nodo('gh.mjs'), wrangler: nodo('wrangler.mjs'), claude: nodo('claude.mjs') }, proyectos: {} }));
process.env.PUBLICADOR_DATOS = datos;

// El motor en Rust, compilado con «cargo build --example motor».
const MOTOR = join(process.env.CARGO_TARGET_DIR ?? resolve(import.meta.dirname, '..', 'app', 'target'), 'debug', 'examples', 'motor.exe');
/** Lanza una orden al motor y devuelve { bien } o { mal }. No bloquea: la web de mentira vive en este proceso. */
export const motor = (args, env = {}) => new Promise((r, x) => execFile(MOTOR, args, { env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 1e8 }, (e, fuera) => { try { r(JSON.parse(fuera.trim().split('\n').pop())); } catch { x(e ?? new Error(fuera)); } }));
export const cambiarAjustes = (c) => { const f = join(datos, 'ajustes.json'); writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), ...c })); };


export { base, raiz, portfolio, nube, datos, dominio, git, escribe };
export function recoger() { web.closeAllConnections(); web.close(); rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }

// Datos feos para mirar la interfaz: nombres larguísimos, una letra, emoji, otros alfabetos y muchos proyectos.
export function rellenar() {
  const largo = 'Plataforma-de-gestion-integral-de-reservas-y-expedientes-del-ayuntamiento-2027';
  for (const [n, t] of [[largo, `# ${largo}\n\n${'Una descripción larguísima que no termina nunca. '.repeat(12)}`], ['x', '# x\n'], ['Año nuevo 🎉', '# Año nuevo 🎉\n\nقائمة المهام 日本語 y emoji 🧨.\n'], ['sin-nada', '']]) escribe(join(raiz, n, 'README.md'), t);
  for (let i = 1; i <= 40; i++) escribe(join(raiz, `relleno-${i}`, 'README.md'), `# Relleno ${i}\n`);
}
// `node tests/escenario.js` lo deja montado y dice con qué variable abrir la aplicación sobre él.
if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  rellenar();
  console.log(`PUBLICADOR_DATOS=${datos}`);
  process.on('SIGINT', () => { recoger(); process.exit(0); });
}
