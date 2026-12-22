// Prueba el motor entero sobre el escenario temporal. Uso: node tests/motor.test.js
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { git, nube, portfolio, raiz, recoger, TARJETAS } from './escenario.js';

const { revisarTodo, revisarProyecto } = await import('../src/revisar.js');
const { publicar, trabajo } = await import('../src/trabajo.js');
const { enZona, paleta, contraste } = await import('../src/tarjeta.js');
const { limpiar } = await import('../src/ficha.js');
const fin = async () => { while (trabajo()?.estado === 'en marcha') await new Promise((r) => setTimeout(r, 60)); return trabajo(); };
const portada = () => readFileSync(join(portfolio, 'index.html'), 'utf8');

let bien = 0, mal = 0;
async function prueba(nombre, fn) { try { await fn(); bien++; console.log(`ok   ${nombre}`); } catch (e) { mal++; console.log(`MAL  ${nombre}\n     ${e.message.split('\n').slice(0, 6).join('\n     ')}`); } }

try {
  await prueba('ve lo que falta y no cuenta el portfolio como proyecto', async () => {
    const { proyectos } = await revisarTodo();
    assert.deepEqual(proyectos.map((p) => p.carpeta).sort(), ['boya', 'consola', 'cuesta', 'faro', 'rota', 'secreta']);
    assert.equal(proyectos.find((p) => p.carpeta === 'faro').faltan.length, 5);
    assert.equal(proyectos.find((p) => p.carpeta === 'consola').pasos.demo.estado, 'noaplica');
  });
  await prueba('publica un proyecto entero de una vez', async () => {
    await publicar('faro');
    const t = await fin();
    assert.equal(t.estado, 'hecho', t.error);
    const p = await revisarProyecto('faro');
    assert.deepEqual(p.faltan, []);
    assert.deepEqual(readdirSync(join(portfolio, 'media', 'faro')).sort(), ['movil.webp', 'og.jpg', 'vista-2.webp', 'vista-3.webp', 'vista.webp']);
    assert.ok(!existsSync(join(nube, 'proyecto', 'faro', 'notas.md')), 'no despliega las notas');
    assert.equal(git(portfolio, 'status', '--porcelain'), '');
    assert.equal(git(portfolio, 'rev-list', '--count', '@{u}..HEAD'), '0');
  });
  await prueba('la tarjeta escapa el texto, se lee y no toca las demás', async () => {
    const html = portada();
    assert.ok(html.includes('Alumbra &lt;la&gt; costa &amp; el puerto.'));
    assert.equal((html.match(/<article\b/g)).length, TARJETAS + 1);
    assert.ok(html.includes('href="https://github.com/PRUEBA/faro"'));
    const c = paleta({ fondo: '#113355', tinta: '#224466', acento: '#ee8844' });
    assert.ok(contraste(c.tinta, c.fondo) >= 7 && contraste(c.suave, c.fondo) >= 4.5);
  });
  await prueba('la segunda tarjeta se empareja y repetir no duplica', async () => {
    await publicar('boya'); assert.equal((await fin()).estado, 'hecho', trabajo().error);
    assert.deepEqual(enZona(portada()), ['boya', 'faro']);
    assert.ok(!portada().includes('pareja-pc--sola'));
    await publicar('boya', ['tarjeta']); await fin();
    assert.deepEqual(enZona(portada()), ['boya', 'faro']);
    assert.equal(readFileSync(join(portfolio, 'styles.css'), 'utf8').split('Publicador: tarjetas generadas').length, 2);
  });
  await prueba('un juego se muda a su sección y deja la otra', async () => {
    const { leerFicha, guardarFicha } = await import('../src/ajustes.js');
    const { leerZonas } = await import('../src/tarjeta.js');
    guardarFicha('boya', { ...leerFicha('boya'), seccion: 'juegos' });
    await publicar('boya', ['tarjeta']); assert.equal((await fin()).estado, 'hecho', trabajo().error);
    const z = leerZonas(portada());
    assert.deepEqual([[...z.productos.keys()], [...z.juegos.keys()]], [['faro'], ['boya']]);
    assert.ok(portada().includes('pareja-pc--sola'));
    assert.ok(portada().indexOf('id="boya"') > portada().indexOf('id="juegos"'));
    assert.equal((await revisarProyecto('boya')).pasos.tarjeta.nota, 'En «Juegos»');
  });
  await prueba('no sube un proyecto con claves', async () => {
    await publicar('secreta'); const t = await fin();
    assert.equal(t.estado, 'fallo'); assert.match(t.error, /config\.js contiene algo que parece una clave/);
    assert.equal(git(join(raiz, 'secreta'), 'log', '--oneline', '--all'), '');
  });
  await prueba('no mezcla cambios ajenos del portfolio', async () => {
    const antes = portada(); writeFileSync(join(portfolio, 'index.html'), `${antes}\n<!-- a medias -->`);
    await publicar('faro', ['tarjeta']); const t = await fin();
    assert.equal(t.estado, 'fallo'); assert.match(t.error, /cambios sin guardar/);
    assert.ok(portada().endsWith('<!-- a medias -->'));
    writeFileSync(join(portfolio, 'index.html'), antes);
  });
  await prueba('sin web ni imágenes, para y dice qué hacer', async () => {
    await publicar('consola'); const t = await fin();
    assert.equal(t.estado, 'fallo'); assert.match(t.error, /Deja una captura/);
  });
  await prueba('la portada va primero entre las capturas', async () => {
    const { imagenesDelPortfolio } = await import('../src/revisar.js');
    assert.deepEqual(imagenesDelPortfolio(portfolio, 'faro').map((i) => i.split('/').pop()).filter((i) => /^(vista|movil)/.test(i)), ['vista.webp', 'vista-2.webp', 'vista-3.webp', 'movil.webp']);
    assert.match(/<article id="faro"[\s\S]*?<img src="([^"]+)"/.exec(portada())[1], /\/vista\.webp$/);
  });
  await prueba('despliega un único HTML con otro nombre', async () => {
    await publicar('cuesta', ['demo']); assert.equal((await fin()).estado, 'hecho', trabajo().error);
    assert.ok(existsSync(join(nube, 'proyecto', 'cuesta', 'index.html')));
  });
  await prueba('avisa si la web pide archivos a la raíz del dominio', async () => {
    await publicar('rota', ['demo']); const t = await fin();
    assert.equal(t.estado, 'fallo'); assert.match(t.error, /«\/assets\/app\.js»/);
  });
  await prueba('rechaza fichas incompletas', () => assert.throws(() => limpiar({ titulo: 'x' }), /Falta el campo/));
  await prueba('el servidor sólo obedece a su página', async () => {
    const { servidor } = await import('../src/servidor.js');
    await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
    const u = `http://127.0.0.1:${servidor.address().port}`;
    assert.equal((await fetch(`${u}/api/publicar`, { method: 'POST', body: '{"carpeta":"faro"}' })).status, 403);
    assert.equal((await fetch(`${u}/..%2f..%2fsrc%2fajustes.js`)).status, 404);
    assert.equal((await fetch(`${u}/portfolio/.git/config`)).status, 404);
    servidor.closeAllConnections(); servidor.close();
  });
} finally {
  recoger();
}
console.log(`\n${bien} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
