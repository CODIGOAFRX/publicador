// Dibuja la tarjeta y la coloca en la portada del portfolio, dentro de una zona propia.
import { slugDeUrl } from './enlaces.js';

const NOTA = 'Tarjetas generadas: no editar a mano, se cambian desde el Publicador.';
/** Las dos zonas de la portada: dónde van, cómo se agrupan y de qué bloque cuelgan la primera vez. */
export const ZONAS = {
  productos: { marca: 'publicador', envuelve: (t) => agrupar(t), tras: ['<div class="pareja-pc">', 'div'], donde: 'el bloque de Cuadro y Caudal' },
  juegos: { marca: 'publicador:juegos', envuelve: (t) => t.join('\n\n'), tras: ['<article id="rafaga"', 'article'], donde: 'la ficha de Ráfaga' },
};
const patron = (z) => new RegExp(`<!-- ${z.marca}:inicio[^>]*-->([\\s\\S]*?)<!-- ${z.marca}:fin -->`);
const CSS_ABRE = '/* Publicador: tarjetas generadas', CSS_CIERRA = '/* Publicador: fin */';
export const CSS_TARJETAS = `${CSS_ABRE} por el panel. Las de Productos comparten la construcción de Cuadro y Caudal;
   las de Juegos, la de las fichas de su sección. Los colores vienen en el atributo style. */
.gen { --pc-letra: Georgia, 'Times New Roman', serif; }
.gen .pc-titulo { font-size: clamp(2.6rem, 5vw, 5rem); line-height: 1; overflow-wrap: anywhere; }
.gen-juego { background: var(--pc-fondo); }
.gen-juego .gambit-escena { object-position: center 40%; }
.gen-juego h3 { margin: 1.4rem 0 1.6rem; font: 700 clamp(2.6rem, 5vw, 5rem)/1 var(--font-body); letter-spacing: -.045em; overflow-wrap: anywhere; }
.gen-juego .gambit-genero { color: var(--pc-acento); }
.gen-juego .gambit-jugar { background: var(--pc-acento); color: var(--pc-fondo); }
.gen-juego .gambit-jugar:hover { background: var(--pc-tinta); }
.gen-juego .gambit-enlaces a:hover { text-decoration-color: var(--pc-acento); }
.gen-juego .gambit-enlaces a:focus-visible { outline-color: var(--pc-acento); }

@media (min-width: 900px) {
    .pareja-pc--sola { grid-template-columns: minmax(0, 1fr); }
    .pareja-pc--sola > article {
        grid-row: auto;
        grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
        grid-template-rows: auto 1fr auto auto;
        column-gap: clamp(2rem, 4vw, 4.5rem);
    }
    .pareja-pc--sola > article > * { grid-column: 1; }
    .pareja-pc--sola > article > .pc-cabeza { justify-content: flex-start; }
    .pareja-pc--sola > article > .pc-ventana { grid-column: 2; grid-row: 1 / 3; }
    .pareja-pc--sola > article > :is(.case-facts, .case-links) { grid-column: 1 / -1; }
    .pareja-pc--sola .case-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); column-gap: clamp(1.5rem, 3vw, 3rem); border-bottom: 0; }
    .pareja-pc--sola .case-facts div { display: block; }
    .pareja-pc--sola .case-facts dt { margin-bottom: .4rem; }
}
${CSS_CIERRA}`;

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Colores: Claude propone tres y aquí se comprueba que se leen.
const HEX = /^#[0-9a-f]{6}$/i;
const partes = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const luz = (h) => { const [r, g, b] = partes(h).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const mezcla = (a, b, t) => `#${partes(a).map((v, i) => Math.round(v + (partes(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
export function paleta({ fondo, tinta, acento } = {}) {
  const f = HEX.test(fondo) ? fondo : '#101114';
  let t = HEX.test(tinta) ? tinta : '#f1f1ef';
  if (contraste(f, t) < 7) t = luz(f) > 0.18 ? '#121212' : '#f4f4f2';
  let suave = t;
  for (const parte of [0.35, 0.28, 0.2, 0.1]) { const m = mezcla(t, f, parte); if (contraste(m, f) >= 4.6) { suave = m; break; } }
  return { fondo: f, tinta: t, suave, linea: mezcla(t, f, 0.8), acento: HEX.test(acento) && contraste(acento, f) >= 3 ? acento : t };
}

/** `p` = { slug, ficha, imagenes: ['/media/x/vista.webp'], demo, repo }. `repo` es null si es privado. */
export function dibujar(p) {
  if (p.ficha.seccion === 'juegos') return dibujarJuego(p);
  const { ficha } = p, c = paleta(ficha.colores);
  const local = p.demo && slugDeUrl(p.demo) ? new URL(p.demo).pathname : p.demo;
  const externo = (u) => (u.startsWith('/') ? '' : ' target="_blank" rel="noopener noreferrer"');
  const destino = local ?? p.repo;
  const vistas = p.imagenes.filter((i) => /\/vista(-\d)?\.webp$/.test(i)).slice(0, 3);
  // El relevo de pantallas del portfolio dura tres turnos: con menos de tres imágenes habría huecos vacíos.
  const fotos = vistas.length === 3 ? vistas : vistas.slice(0, 1);
  const quieta = fotos.length === 1 ? ' style="opacity:1;animation:none"' : '';
  const img = fotos.map((s, i) => `<img src="${esc(s)}" width="2160" height="1350" loading="lazy"${quieta} alt="${esc(ficha.alts?.[i] || `Captura de ${ficha.titulo}`)}">`).join('\n        ');
  return `<article id="${esc(p.slug)}" class="gen hidden-element" style="--pc-fondo:${c.fondo};--pc-tinta:${c.tinta};--pc-suave:${c.suave};--pc-linea:${c.linea};--pc-acento:${c.acento}" aria-labelledby="${esc(p.slug)}-title">
    <div class="pc-cabeza">
        <p class="case-index">${esc(ficha.categoria)}</p>
        <h3 id="${esc(p.slug)}-title" class="pc-titulo">${esc(ficha.titulo)}</h3>
    </div>
    <div class="pc-texto">
        <p class="pc-sub">${esc(ficha.sub)}</p>
        <p>${esc(ficha.texto)}</p>
    </div>
    ${destino ? `<a class="pc-ventana" href="${esc(destino)}"${externo(destino)} aria-label="Ver ${esc(ficha.titulo)}">` : '<div class="pc-ventana">'}
        ${img}
    ${destino ? '</a>' : '</div>'}
    <dl class="case-facts">
${[...(ficha.datos ?? []).slice(0, 3), { nombre: 'Stack', valor: ficha.stack }].filter((d) => d.nombre && d.valor).map((d) => `        <div><dt>${esc(d.nombre)}</dt><dd>${esc(d.valor)}</dd></div>`).join('\n')}
    </dl>
    <div class="case-links">
${[local && `        <a href="${esc(local)}"${externo(local)}>${ficha.app ? 'Ver la página' : 'Probar la demo'}</a>`, p.repo && `        <a href="${esc(p.repo)}" target="_blank" rel="noopener noreferrer">Ver código</a>`].filter(Boolean).join('\n')}
    </div>
</article>`;
}

/** Ficha de la sección Juegos. Usa «escena.webp» si la hay: una imagen de la partida, sin el menú. */
function dibujarJuego({ slug, ficha, imagenes, demo, repo }) {
  const c = paleta(ficha.colores), local = demo && slugDeUrl(demo) ? new URL(demo).pathname : demo;
  const escena = imagenes.find((i) => i.endsWith('/escena.webp')) ?? imagenes.find((i) => i.endsWith('/vista.webp'));
  const n = esc(ficha.titulo);
  return `<article id="${esc(slug)}" class="gambit gen-juego" style="--pc-fondo:${c.fondo};--pc-tinta:${c.tinta};--pc-acento:${c.acento}" aria-labelledby="${esc(slug)}-title">
    ${escena ? `<img class="gambit-escena" src="${esc(escena)}" width="2160" height="1350" alt="${esc(ficha.alts?.[1] || ficha.alts?.[0] || `Una partida de ${ficha.titulo}`)}" loading="lazy" decoding="async">` : ''}
    <div class="gambit-ficha">
        <p class="gambit-genero">${esc(ficha.categoria)}</p>
        <h3 id="${esc(slug)}-title">${n}</h3>
        <p class="gambit-texto">${esc(ficha.texto)}</p>
        <div class="gambit-enlaces">
${[local && `            <a class="gambit-jugar" href="${esc(local)}" aria-label="Jugar a ${n}">Jugar ahora</a>`, repo && `            <a href="${esc(repo)}" target="_blank" rel="noopener noreferrer" aria-label="Ver código de ${n} en GitHub">Ver código</a>`].filter(Boolean).join('\n')}
        </div>
        <p class="gambit-stack">${esc(ficha.stack)}</p>
    </div>
</article>`;
}

/** De dos en dos, como Cuadro y Caudal. Si queda una suelta, va la primera y a fila entera. */
export function agrupar(tarjetas) {
  const grupos = [], cola = [...tarjetas];
  if (cola.length % 2) grupos.push([cola.shift()]);
  while (cola.length) grupos.push(cola.splice(0, 2));
  return grupos.map((g) => `<div class="pareja-pc${g.length === 1 ? ' pareja-pc--sola' : ''}">\n${g.join('\n\n')}\n</div>`).join('\n\n');
}

/** Las tarjetas que hay ahora en cada zona: { productos: Map(slug → html), juegos: Map }. */
export const leerZonas = (html) => Object.fromEntries(Object.entries(ZONAS).map(([nombre, z]) => [nombre,
  new Map([...(patron(z).exec(html)?.[1] ?? '').matchAll(/<article id="([^"]+)"[\s\S]*?<\/article>/g)].map((m) => [m[1], m[0].replace(/\n {24}/g, '\n').replace(/\n {20}/g, '\n')]))]));
export const enZona = (html) => Object.values(leerZonas(html)).flatMap((z) => [...z.keys()]);

function finDeBloque(html, desde, etiqueta) {
  const marca = new RegExp(`<${etiqueta}\\b|</${etiqueta}>`, 'g');
  marca.lastIndex = desde;
  let hondo = 0, m;
  while ((m = marca.exec(html))) { hondo += m[0][1] === '/' ? -1 : 1; if (!hondo) return marca.lastIndex; }
  return -1;
}

/** Rehace las zonas de la portada. Una zona vacía desaparece; una nueva se pone tras su bloque de referencia. */
export function colocar(html, zonas) {
  for (const [nombre, z] of Object.entries(ZONAS)) {
    const tarjetas = [...zonas[nombre].values()], hay = patron(z).test(html);
    if (!tarjetas.length) { html = html.replace(new RegExp(`\\n*[ ]*${patron(z).source}`), ''); continue; }
    const sangria = ' '.repeat(nombre === 'juegos' ? 20 : 24);
    const zona = `<!-- ${z.marca}:inicio. ${NOTA} -->\n${z.envuelve(tarjetas)}\n<!-- ${z.marca}:fin -->`.split('\n').map((l, i) => (l && i ? sangria + l : l)).join('\n');
    if (hay) { html = html.replace(patron(z), () => zona); continue; }
    const inicio = html.indexOf(z.tras[0]), fin = inicio < 0 ? -1 : finDeBloque(html, inicio, z.tras[1]);
    if (fin < 0) throw new Error(`No encuentro ${z.donde} en la portada, y es donde van las tarjetas nuevas.`);
    html = `${html.slice(0, fin)}\n\n${sangria}${zona}${html.slice(fin)}`;
  }
  return html;
}

/** Pone los estilos de las tarjetas o los cambia por los de esta versión. */
export function ponerEstilos(css) {
  const a = css.indexOf(CSS_ABRE), b = css.indexOf(CSS_CIERRA);
  if (a >= 0 && b > a) return css.slice(0, a) + CSS_TARJETAS + css.slice(b + CSS_CIERRA.length);
  return `${css.trimEnd()}\n\n${CSS_TARJETAS}\n`;
}
export const subirVersion = (html, sello) => html.replace(/(href="\/?styles\.css\?v=)[^"]*"/, `$1${sello}"`);
