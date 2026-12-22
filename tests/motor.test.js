// Prueba el motor entero sobre el escenario temporal. Uso: node tests/motor.test.js (antes: cargo build --example motor)
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { base, cambiarAjustes, datos, dominio, escribe, git, motor, nube, portfolio, raiz, recoger, TARJETAS } from './escenario.js';

const bienDe = async (...a) => { const r = await motor(a); assert.ok(!r.mal, r.mal); return r.bien; };
const publica = (carpeta, pasos = [], env) => motor(['publicar', carpeta, pasos.join(',')], env).then((r) => { assert.ok(!r.mal, r.mal); return r.bien; });
const portada = () => readFileSync(join(portfolio, 'index.html'), 'utf8');
const zona = (marca) => [...(new RegExp(`<!-- ${marca}:inicio[\\s\\S]*?${marca}:fin -->`).exec(portada())?.[0] ?? '').matchAll(/<article id="([^"]+)"/g)].map((m) => m[1]);
const color = (h, n) => new RegExp(`${n}:(#[0-9a-f]{6})`).exec(h)[1];
const luz = (h) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

let bien = 0, mal = 0;
async function prueba(nombre, fn) { const t = Date.now(); try { await fn(); bien++; console.log(`ok   ${nombre} (${Date.now() - t} ms)`); } catch (e) { mal++; console.log(`MAL  ${nombre}\n     ${e.message.split('\n').slice(0, 8).join('\n     ')}`); } }

try {
  await prueba('ve lo que falta y no cuenta el portfolio como proyecto', async () => {
    const { proyectos } = await bienDe('revisar');
    assert.deepEqual(proyectos.map((p) => p.carpeta).sort(), ['boya', 'consola', 'cuesta', 'faro', 'programa', 'rota', 'secreta']);
    assert.equal(proyectos.find((p) => p.carpeta === 'faro').faltan.length, 5);
    assert.equal(proyectos.find((p) => p.carpeta === 'consola').pasos.demo.estado, 'noaplica');
  });
  await prueba('publica un proyecto entero de una vez', async () => {
    const t = await publica('faro');
    assert.equal(t.estado, 'hecho', t.error);
    assert.deepEqual((await bienDe('proyecto', 'faro')).faltan, []);
    assert.deepEqual(readdirSync(join(portfolio, 'media', 'faro')).sort(), ['movil.webp', 'og.jpg', 'vista-2.webp', 'vista-3.webp', 'vista.webp']);
    assert.ok(!existsSync(join(nube, 'proyecto', 'faro', 'notas.md')), 'no despliega las notas');
    assert.equal(git(portfolio, 'status', '--porcelain'), '');
    assert.equal(git(portfolio, 'rev-list', '--count', '@{u}..HEAD'), '0');
  });
  await prueba('la tarjeta escapa el texto, se lee y no toca las demás', () => {
    const html = portada(), t = /<article id="faro"[\s\S]*?<\/article>/.exec(html)[0];
    assert.ok(t.includes('Alumbra &lt;la&gt; costa &amp; el puerto.'));
    assert.equal(html.match(/<article\b/g).length, TARJETAS + 1);
    assert.ok(t.includes('href="https://github.com/PRUEBA/faro"'));
    assert.ok(contraste(color(t, 'tinta'), color(t, 'fondo')) >= 7 && contraste(color(t, 'suave'), color(t, 'fondo')) >= 4.5);
    assert.match(/<img src="([^"]+)"/.exec(t)[1], /\/vista\.webp$/);
  });
  await prueba('la segunda tarjeta se empareja y repetir no duplica', async () => {
    assert.equal((await publica('boya')).estado, 'hecho');
    assert.deepEqual(zona('publicador'), ['boya', 'faro']);
    assert.ok(!portada().includes('pareja-pc--sola'));
    await publica('boya', ['tarjeta']);
    assert.deepEqual(zona('publicador'), ['boya', 'faro']);
    assert.equal(readFileSync(join(portfolio, 'styles.css'), 'utf8').split('Publicador: tarjetas generadas').length, 2);
  });
  await prueba('un juego se muda a su sección y deja la otra', async () => {
    await bienDe('ficha', 'boya', JSON.stringify({ ...(await bienDe('leer-ficha', 'boya')), seccion: 'juegos' }));
    const t = await publica('boya', ['tarjeta']); assert.equal(t.estado, 'hecho', t.error);
    assert.deepEqual([zona('publicador'), zona('publicador:juegos')], [['faro'], ['boya']]);
    assert.ok(portada().includes('pareja-pc--sola'));
    assert.equal((await bienDe('proyecto', 'boya')).pasos.tarjeta.nota, 'En «Juegos»');
  });
  await prueba('no sube un proyecto con claves', async () => {
    const t = await publica('secreta');
    assert.equal(t.estado, 'fallo'); assert.match(t.error, /config\.js contiene algo que parece una clave/);
    assert.equal(git(join(raiz, 'secreta'), 'log', '--oneline', '--all'), '');
  });
  await prueba('no mezcla cambios ajenos del portfolio', async () => {
    const antes = portada(); writeFileSync(join(portfolio, 'index.html'), `${antes}\n<!-- a medias -->`);
    const t = await publica('faro', ['tarjeta']);
    assert.match(t.error, /cambios sin guardar/); assert.ok(portada().endsWith('<!-- a medias -->'));
    writeFileSync(join(portfolio, 'index.html'), antes);
  });
  await prueba('sin web ni imágenes, para y dice qué hacer', async () => assert.match((await publica('consola')).error, /Deja una captura/));
  await prueba('despliega un único HTML con otro nombre', async () => {
    const t = await publica('cuesta', ['demo']); assert.equal(t.estado, 'hecho', t.error);
    assert.ok(existsSync(join(nube, 'proyecto', 'cuesta', 'index.html')));
  });
  await prueba('entre la página y la interfaz de un programa, despliega la página', async () => {
    const t = await publica('programa', ['demo']); assert.equal(t.estado, 'hecho', t.error);
    assert.match(readFileSync(join(nube, 'proyecto', 'programa', 'index.html'), 'utf8'), /<h1>Faro/);
  });
  await prueba('avisa si la web pide archivos a la raíz del dominio', async () => assert.match((await publica('rota', ['demo'])).error, /«\/assets\/app\.js»/));
  await prueba('se puede parar a mitad', async () => {
    const t = await publica('faro', ['capturas'], { PARAR_A: '1500' });
    assert.equal(t.estado, 'parado'); assert.ok(t.fin - t.inicio < 9000, `ha tardado ${t.fin - t.inicio} ms en parar`);
  });
  await prueba('rechaza fichas incompletas', async () => assert.match((await motor(['limpiar', '{"titulo":"x"}'])).mal, /Falta el campo/));
  await prueba('no enseña archivos de fuera ni de .git', async () => {
    assert.ok(await bienDe('archivo', '/media/faro/vista.webp'));
    for (const r of ['/../faro/README.md', '/.git/config.css', '/../../datos/ajustes.json', '/capturas/../portfolio/index.css']) assert.equal(await bienDe('archivo', r), null, r);
  });
  await prueba('guarda los ajustes y dice qué campo falla', async () => {
    const mal1 = JSON.parse((await motor(['ajustar', JSON.stringify({ raiz: 'Z:\\no-existe', cuenta: 'x' })])).mal);
    assert.equal(mal1.campo, 'raiz');
    assert.equal(JSON.parse((await motor(['ajustar', JSON.stringify({ raiz, cuenta: 'x', portfolio: join(raiz, 'cuesta') })])).mal).campo, 'portfolio');
    assert.equal((await bienDe('ajustar', JSON.stringify({ raiz, cuenta: 'PRUEBA', zona: 'https://www.MiDominio.com/x' }))).zona, 'midominio.com');
  });

  // Alguien con un portfolio sencillo, sin mi plantilla.
  const otro = join(base, 'otro'); escribe(join(otro, 'index.html'), '<!doctype html><html><head><title>Yo</title></head><body><h1>Yo</h1><!-- publicador --><p>Fin</p></body></html>');
  git(otro, 'init', '-q', '-b', 'main'); git(otro, 'add', '-A'); git(otro, 'commit', '-qm', 'yo'); git(base, 'clone', '-q', '--bare', otro, 'otro.git');
  git(otro, 'remote', 'add', 'origin', join(base, 'otro.git')); git(otro, 'fetch', '-q'); git(otro, 'branch', '-q', '-u', 'origin/main');
  await prueba('sirve para un portfolio cualquiera, con sólo una marca', async () => {
    cambiarAjustes({ portfolio: otro, dominio: '', zona: dominio.slice(7) });
    const t = await publica('faro', ['capturas', 'tarjeta']); assert.equal(t.estado, 'hecho', t.error);
    const html = readFileSync(join(otro, 'index.html'), 'utf8');
    assert.match(html, /<h1>Yo<\/h1><!-- publicador:inicio[\s\S]*class="pub-tarjeta"[\s\S]*src="media\/faro\/vista\.webp"[\s\S]*publicador:fin --><p>Fin/);
    assert.match(html, /<link rel="stylesheet" href="publicador\.css\?v=\d{12}-faro">\n<\/head>/);
    assert.ok(existsSync(join(otro, 'publicador.css'))); assert.equal(git(otro, 'status', '--porcelain'), '');
  });
  await prueba('sin portfolio, sin dominio y sin Claude también publica', async () => {
    cambiarAjustes({ portfolio: '', zona: '', textos: 'leeme', proyectos: {} });
    const p = await bienDe('proyecto', 'boya');
    assert.equal(p.pasos.tarjeta.estado, 'noaplica');
    await publica('boya', ['demo'], { PARAR_A: '3000' });
    assert.equal(JSON.parse(readFileSync(join(datos, 'ajustes.json'), 'utf8')).proyectos.boya.demo, 'https://boya.prueba.workers.dev/');
    const t = await publica('boya', ['ficha']); assert.equal(t.estado, 'hecho', t.error);
    assert.equal((await bienDe('leer-ficha', 'boya')).stack, 'HTML');
  });
} finally { if (process.env.CONSERVAR) console.log(base); else recoger(); }
console.log(`\n${bien} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
