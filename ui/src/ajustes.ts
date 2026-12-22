// La pantalla de Ajustes, que también es la bienvenida la primera vez.
import { $, h, icono, mensaje, quiza } from './dom';
import type { Ajustes, Conexion, Entorno, Puente } from './tipos';

const DONDE: Record<'git' | 'gh' | 'node', { nombre: string; para: string; url: string }> = {
  git: { nombre: 'Git', para: 'guarda y sube el código', url: 'https://git-scm.com/download/win' },
  gh: { nombre: 'GitHub CLI', para: 'crea los repositorios', url: 'https://cli.github.com' },
  node: { nombre: 'Node.js', para: 'compila y despliega las demos', url: 'https://nodejs.org/es/download' },
};
let puente: Puente, alGuardar: (a: Ajustes) => void, entorno: Entorno | null = null, nube: boolean | null = null;

export function cerrarAjustes() { document.body.classList.remove('ajustando'); $('#ajustes').hidden = true; $('#ajustar').focus(); }

const valor = (n: string) => $<HTMLInputElement>(`#ajustes [name=${n}]`).value.trim();
const poner = (n: string, v: string) => { $<HTMLInputElement>(`#ajustes [name=${n}]`).value = v; };
function campo(n: keyof Ajustes, rotulo: string, ayuda: string, v: string, extra?: HTMLElement, marcador = '') {
  return h('div.campo', {}, h('label', { for: `aj-${n}` }, rotulo), h('div.junto', {}, h('input', { id: `aj-${n}`, name: n, value: v, placeholder: marcador, spellcheck: 'false', autocomplete: 'off', 'aria-describedby': `ay-${n}` }), extra), h('p.ayuda', { id: `ay-${n}` }, ayuda));
}
function elegirCarpeta(n: 'raiz' | 'portfolio', titulo: string) {
  return h('button.boton', { type: 'button', 'aria-label': titulo, onclick: async () => { const r = await puente.elegirCarpeta(titulo).catch(() => null); if (r) { poner(n, r); if (n === 'portfolio') void mirarPortfolio(); } } }, 'Elegir…');
}

function conexion(servicio: 'github' | 'cloudflare') {
  const listo = servicio === 'github' ? entorno && entorno.github : nube;
  const sabe = servicio === 'github' ? entorno !== null : nube !== null;
  const falta = entorno && (servicio === 'github' ? !entorno.gh : !entorno.node);
  return h('div.conexion', { id: `con-${servicio}`, 'data-si': Boolean(listo) },
    listo ? h('p.bien', {}, icono('hecho'), servicio === 'github' ? `Conectado como ${entorno?.github ?? ''}` : 'Conectado')
      : !sabe ? h('p', {}, 'Comprobando…')
        : falta ? h('p', {}, servicio === 'github' ? 'Instala antes GitHub CLI.' : 'Instala antes Node.js.')
          : h('button.boton', { type: 'button', onclick: async (e: Event) => { (e.currentTarget as HTMLButtonElement).disabled = true; try { await puente.conectar(servicio); decir(servicio, 'Abriendo el navegador…'); } catch (x) { decir(servicio, mensaje(x)); } } }, servicio === 'github' ? 'Conectar GitHub' : 'Conectar Cloudflare'),
    h('div.paso-a-paso', { role: 'status' }));
}
const decir = (s: 'github' | 'cloudflare', ...que: (string | HTMLElement)[]) => quiza(`#con-${s} .paso-a-paso`)?.replaceChildren(...que);
export function alConectar(c: Conexion) {
  if (c.fin) {
    if (c.error && c.error !== 'Parado.') decir(c.servicio, `No se ha podido conectar: ${c.error}`);
    else if (!c.error) void (c.servicio === 'github' ? verEntorno() : verNube());
  } else if (c.codigo) decir(c.servicio, h('p', {}, 'Escribe este código en la página de GitHub:'), h('p.codigo', {}, c.codigo), h('button.boton', { type: 'button', onclick: () => { void navigator.clipboard.writeText(c.codigo ?? '').catch(() => {}); puente.abrir('https://github.com/login/device'); } }, 'Copiar y abrir GitHub'));
  else if (c.url && c.servicio === 'cloudflare') decir(c.servicio, h('p', {}, 'Acepta el permiso en el navegador. ', h('a', { href: c.url, onclick: (e: Event) => { e.preventDefault(); if (c.url) puente.abrir(c.url); } }, 'Abrir la página')));
}
async function verEntorno() {
  entorno = await puente.entorno().catch(() => null);
  if (!quiza('#ajustes form')) return;
  $('#con-github').replaceWith(conexion('github')); $('#con-cloudflare').replaceWith(conexion('cloudflare')); $('#programas').replaceWith(programas());
  if (entorno?.github && !valor('cuenta')) poner('cuenta', entorno.github);
}
async function verNube() { nube = await puente.cloudflare().catch(() => false); if (quiza('#con-cloudflare')) $('#con-cloudflare').replaceWith(conexion('cloudflare')); }
function programas() {
  const falta = entorno ? (['git', 'gh', 'node'] as const).filter((k) => !entorno?.[k]) : [];
  const enlace = (url: string, t: string) => h('a', { href: url, onclick: (e: Event) => { e.preventDefault(); puente.abrir(url); } }, t);
  return h('div', { id: 'programas' }, !entorno ? null : !falta.length && entorno.navegador ? null : h('div.faltan', { role: 'status' }, h('p', {}, 'Para publicar te falta instalar:'),
    h('ul', {}, falta.map((k) => h('li', {}, enlace(DONDE[k].url, DONDE[k].nombre), `, que ${DONDE[k].para}.`)), !entorno.navegador && h('li', {}, enlace('https://www.google.com/chrome/', 'Chrome'), ', que hace las capturas.')),
    h('button.boton', { type: 'button', onclick: () => void verEntorno() }, 'Ya está, comprobar')));
}
async function mirarPortfolio() {
  const v = valor('portfolio'), sitio = $('#ay-marca');
  if (!v) { sitio.replaceChildren(); return; }
  const r = await puente.mirarPortfolio(v).catch(() => 'no' as const), MARCA = '<!-- publicador -->';
  if (r === 'falta') sitio.replaceChildren('Escribe esta línea en su index.html, donde quieras las tarjetas: ', h('code', {}, MARCA), ' ', h('button.chico', { type: 'button', onclick: (e: Event) => { void navigator.clipboard.writeText(MARCA).then(() => { (e.target as HTMLElement).textContent = 'Copiada'; }).catch(() => {}); } }, 'Copiar'));
  else sitio.replaceChildren(r === 'no' ? 'En esa carpeta no hay un index.html. Por ahora sólo sirven los portfolios hechos en HTML.' : 'Portfolio reconocido: las tarjetas ya tienen su sitio.');
}

export function abrirAjustes(p: Puente, a: Ajustes, version: string, fn: (a: Ajustes) => void) {
  puente = p; alGuardar = fn; entorno = null; nube = null;
  const nueva = !a.listo, sitio = $('#ajustes');
  const opcion = (v: 'claude' | 'leeme', t: string, d: string) => h('label.opcion', {}, h('input', { type: 'radio', name: 'textos', value: v, checked: a.textos === v }), h('span', {}, h('b', {}, t), d));
  sitio.replaceChildren(h('form', { novalidate: true, onsubmit: guardar },
    h('div.cima', {}, h('h2', { id: 'ajustes-titulo' }, nueva ? 'Dime dónde están tus proyectos y dónde se publican.' : 'Ajustes'), nueva && h('p', {}, 'Se hace una vez. Sólo son obligatorias la carpeta y la cuenta de GitHub.')),
    programas(),
    h('fieldset', {}, h('legend', {}, 'Proyectos'), campo('raiz', 'Carpeta de tus proyectos', 'La que tiene dentro una carpeta por proyecto.', a.raiz, elegirCarpeta('raiz', 'Elegir la carpeta de tus proyectos'))),
    h('fieldset', {}, h('legend', {}, 'Código'), conexion('github'), campo('cuenta', 'Cuenta de GitHub', 'Donde se crean los repositorios: tu usuario o una organización tuya.', a.cuenta)),
    h('fieldset', {}, h('legend', {}, 'Demos'), conexion('cloudflare'), campo('zona', 'Tu dominio en Cloudflare', 'Opcional. Sin dominio, cada demo tiene su dirección gratuita en workers.dev.', a.zona, undefined, 'midominio.com')),
    h('fieldset', {}, h('legend', {}, 'Portfolio'), campo('portfolio', 'Carpeta de tu portfolio', 'Opcional. Tiene que ser una web en HTML con su repositorio, de las que se publican al subir los cambios.', a.portfolio, elegirCarpeta('portfolio', 'Elegir la carpeta de tu portfolio')), h('p.ayuda', { id: 'ay-marca', role: 'status' }), campo('dominio', 'Dirección de tu portfolio', 'Para comprobar que la tarjeta ha salido publicada.', a.dominio, undefined, 'https://midominio.com')),
    h('fieldset', {}, h('legend', {}, 'Textos de cada ficha'), opcion('claude', 'Los redacta Claude', 'Lee el proyecto y escribe los textos. Necesita Claude Code con tu sesión y gasta de tu suscripción.'), opcion('leeme', 'Salen del README', 'Un borrador sencillo que luego corriges tú. No gasta nada.')),
    h('p.fallo', { id: 'aj-fallo', role: 'alert' }),
    h('div.pie', {}, h('button.boton.fuerte', { type: 'submit' }, nueva ? 'Empezar' : 'Guardar'), !nueva && h('button.boton', { type: 'button', onclick: cerrarAjustes }, 'Cancelar'), h('span.version', {}, `Publicador ${version}`))));
  document.body.classList.add('ajustando'); sitio.hidden = false; sitio.scrollTop = 0;
  $<HTMLInputElement>('#ajustes [name=raiz]').focus({ preventScroll: true });
  $('#ajustes [name=portfolio]').addEventListener('change', () => void mirarPortfolio());
  void verEntorno(); void verNube(); if (a.portfolio) void mirarPortfolio();
}
async function guardar(e: SubmitEvent) {
  e.preventDefault();
  const f = new FormData(e.target as HTMLFormElement), t = (k: string) => String(f.get(k) ?? '');
  for (const i of document.querySelectorAll('#ajustes [aria-invalid]')) i.removeAttribute('aria-invalid');
  $('#aj-fallo').textContent = '';
  try {
    const a = await puente.guardarAjustes({ listo: true, raiz: t('raiz'), cuenta: t('cuenta'), portfolio: t('portfolio'), dominio: t('dominio'), zona: t('zona'), textos: t('textos') === 'leeme' ? 'leeme' : 'claude' });
    cerrarAjustes(); alGuardar(a);
  } catch (x) {
    $('#aj-fallo').textContent = mensaje(x);
    const c = (x as { campo?: string } | null)?.campo, i = c ? quiza(`#ajustes [name=${c}]`) : null;
    if (i) { i.setAttribute('aria-invalid', 'true'); i.focus(); }
  }
}
