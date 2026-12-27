import { abrirAjustes, cerrarAjustes, alConectar } from './ajustes';
import { $, h, icono, mensaje, quiza, type Icono } from './dom';
import { crearTelar } from './telar';
import { CLAVES, PASOS, type Ajustes, type Cambios, type Clave, type Ficha, type Linea, type Proyecto, type Puente, type Revision, type Trabajo } from './tipos';
import { mirar } from './transiciones';

const DICE = { hecho: 'hecho', medias: 'a medias', falta: 'falta', noaplica: 'no aplica' };
type Filtro = 'faltan' | 'hechos' | 'fuera';
type Panel = 'consola' | 'ficha' | 'tarjeta';
const VACIOS: Ajustes = { listo: false, raiz: '', cuenta: '', portfolio: '', dominio: '', zona: '', textos: 'claude' };
let puente: Puente;
const calma = matchMedia('(prefers-reduced-motion: reduce)');
const estado = { proyectos: [] as Proyecto[], cuando: 0, trabajo: null as Trabajo | null, elegido: null as string | null, filtro: 'faltan' as Filtro, busca: '', panel: 'consola' as Panel, ajustes: VACIOS, version: '', fichas: new Map<string, Ficha | null>(), revisando: false, avisoGithub: null as string | null };

let relojAviso: ReturnType<typeof setTimeout>;
function avisar(texto: string) {
  const a = $('#aviso');
  a.replaceChildren(h('p', {}, texto), h('button', { type: 'button', onclick: () => { a.hidden = true; } }, 'Cerrar'));
  a.hidden = false; clearTimeout(relojAviso); relojAviso = setTimeout(() => { a.hidden = true; }, 9000);
}
const intenta = <A extends unknown[]>(fn: (...a: A) => unknown) => async (...a: A): Promise<void> => { try { await fn(...a); } catch (e) { avisar(mensaje(e)); } };

function hace(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'ahora mismo';
  if (m < 60) return `hace ${m} min`;
  const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  if (d < 1) return `hace ${Math.round(m / 60)} h`;
  if (d === 1) return 'ayer';
  return d < 60 ? `hace ${d} días` : `hace ${Math.round(d / 30)} meses`;
}
const plano = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const enumera = (l: string[]) => new Intl.ListFormat('es', { type: 'conjunction' }).format(l);
const grupo = (p: Proyecto): Filtro => (p.fuera ? 'fuera' : p.faltan.length ? 'faltan' : 'hechos');
const visibles = () => estado.proyectos.filter((p) => grupo(p) === estado.filtro && plano(`${p.nombre} ${p.carpeta}`).includes(plano(estado.busca)));
const elegido = () => estado.proyectos.find((p) => p.carpeta === estado.elegido) ?? null;
const enMarcha = () => estado.trabajo?.estado === 'en marcha';
const suTrabajo = (p: Proyecto) => (estado.trabajo?.carpeta === p.carpeta ? estado.trabajo : null);

let telar: ReturnType<typeof crearTelar>;
const ponerTelar = () => crearTelar($<HTMLCanvasElement>('#lienzo'), {
  alElegir: (id) => { const p = estado.proyectos.find((x) => x.carpeta === id); if (!p) return; if (grupo(p) !== estado.filtro) { estado.filtro = grupo(p); estado.busca = $<HTMLInputElement>('#buscar').value = ''; } elegir(id, { raton: true }); },
  alSenalar: (s) => { const e = $('#etiqueta'); e.hidden = !s; if (s) { e.textContent = s.nombre; e.style.translate = `0 ${Math.max(0, s.y - 26)}px`; } },
});

// ---------------------------------------------------------------- Pintar

const botonesFiltro = () => document.querySelectorAll<HTMLButtonElement>('[data-filtro]');
function pintarCabeza() {
  const n = { faltan: 0, hechos: 0, fuera: 0 };
  for (const p of estado.proyectos) n[grupo(p)]++;
  for (const b of botonesFiltro()) { const f = b.dataset.filtro as Filtro; b.setAttribute('aria-pressed', String(f === estado.filtro)); $('b', b).textContent = String(n[f]); }
  $('#revisado').textContent = estado.revisando ? 'Revisando…' : estado.avisoGithub ? 'GitHub no responde' : estado.cuando ? `Revisado ${hace(estado.cuando)}` : '';
  $<HTMLButtonElement>('#revisar').disabled = estado.revisando;
  document.body.classList.toggle('revisando', estado.revisando);
}

function pintarTelar() {
  const dentro = estado.proyectos.filter((p) => !p.fuera), ven = new Set(estado.filtro === 'fuera' && !estado.busca ? [] : visibles().map((p) => p.carpeta));
  // Los que tienen algo pendiente, juntos arriba: el corte de la señal dibuja lo que queda por hacer.
  const orden = [...dentro].sort((a, b) => b.faltan.length - a.faltan.length || b.fecha - a.fecha);
  telar.poner(orden, ven);
  $('#puertas').replaceChildren(...CLAVES.map((k) => {
    const faltan = dentro.filter((p) => p.faltan.includes(k)).length;
    return h('li', {}, h('b', {}, PASOS[k]), h(faltan ? 'span.pend' : 'span', {}, faltan ? (faltan === 1 ? 'falta en 1' : `falta en ${faltan}`) : 'completo'));
  }));
  $('#telar-resumen').textContent = `${dentro.length} proyectos. ${CLAVES.map((k) => `${PASOS[k]}: falta en ${dentro.filter((p) => p.faltan.includes(k)).length}`).join('. ')}.`;
}

const traza = (p: Proyecto) => h('span.traza', { 'aria-hidden': true }, CLAVES.map((k) => h('i', { 'data-e': suTrabajo(p)?.pasos.find((x) => x.paso === k)?.estado === 'en marcha' ? 'marcha' : p.pasos[k].estado })));
function resumen(p: Proyecto) {
  if (suTrabajo(p)?.estado === 'en marcha') return 'publicando';
  if (!p.faltan.length) return 'completo';
  return p.faltan.length === CLAVES.filter((k) => p.pasos[k].estado !== 'noaplica').length ? 'falta todo' : `falta ${enumera(p.faltan.map((k) => PASOS[k].toLowerCase()))}`;
}

function pintarLista() {
  const l = visibles(), foco = document.activeElement?.closest<HTMLElement>('#lista button')?.dataset.id;
  $('#lista').replaceChildren(...l.map((p) => h('li', {}, h('button', { type: 'button', 'data-id': p.carpeta, 'aria-current': p.carpeta === estado.elegido ? 'true' : null, onclick: (e: MouseEvent) => elegir(p.carpeta, { raton: e.detail > 0, abrir: true }) },
    h('b', {}, p.nombre), h('time', {}, hace(p.fecha)), traza(p), h('small', {}, resumen(p))))));
  if (foco) quiza(`#lista [data-id="${CSS.escape(foco)}"]`)?.focus();
  const v = $('#vacia');
  v.hidden = l.length > 0;
  v.textContent = !estado.proyectos.length ? (estado.revisando ? 'Leyendo tus proyectos…' : 'No hay carpetas de proyectos en la que has elegido. Puedes cambiarla en Ajustes.') : estado.busca ? `Nada con «${estado.busca}» en esta lista.` : estado.filtro === 'faltan' ? 'Todo publicado. No queda ningún hilo suelto.' : estado.filtro === 'fuera' ? 'No has apartado ningún proyecto.' : 'Todavía no hay ninguno completo.';
}

function hara(p: Proyecto, paso: Clave): string {
  const { pasos } = p, a = estado.ajustes;
  const donde = pasos.demo.url ?? (a.zona ? `${a.zona}/proyecto/${p.slug}` : `${p.slug}, en workers.dev`);
  return {
    repo: pasos.repo.estado === 'medias' ? 'Subir a GitHub los commits pendientes' : `Crear ${a.cuenta}/${p.carpeta}, ${p.privado ? 'privado' : 'público'}, y subir el código`,
    demo: `Desplegar en ${donde.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}`,
    capturas: pasos.demo.estado === 'noaplica' ? 'Preparar las imágenes que haya en su carpeta' : 'Fotografiar la demo en escritorio y móvil',
    ficha: a.textos === 'claude' ? 'Redactar los textos con Claude (gasta de tu suscripción)' : 'Preparar un borrador con lo que dice el README',
    tarjeta: 'Añadirla a la portada y subir el portfolio',
  }[paso];
}

function enlace(url: string, texto: string) { return h('a', { href: url, onclick: (e: Event) => { e.preventDefault(); puente.abrir(url); } }, texto); }

function filaPaso(p: Proyecto, k: Clave) {
  const x = p.pasos[k], t = suTrabajo(p)?.pasos.find((y) => y.paso === k), corre = t && enMarcha() && t.estado !== 'hecho';
  const e: Icono = corre ? (t.estado === 'en marcha' ? 'marcha' : t.estado === 'espera' ? 'espera' : x.estado) : x.estado;
  const pend = p.faltan.includes(k), manual = !p.gestionada && !['repo', 'demo'].includes(k);
  const marca = (v: boolean) => intenta(() => cambiar(p, { noAplica: v ? [...p.noAplica, k] : p.noAplica.filter((y) => y !== k) }));
  return h('li', { 'data-e': e },
    h('span.estado', {}, icono(e)),
    h('div', {}, h('h3', {}, PASOS[k], h('span.oculto', {}, `, ${corre ? (e === 'marcha' ? 'en marcha' : 'en espera') : DICE[x.estado]}`)),
      h('p', {}, x.url && x.estado !== 'falta' ? enlace(x.url, x.nota) : x.nota),
      x.avisos.map((a) => h('p.nota', {}, a))),
    h('div.acciones', {},
      !enMarcha() && !manual && (pend ? h('button.chico', { type: 'button', 'aria-label': `Sólo este paso: ${PASOS[k]}`, onclick: () => publicar(p, [k]) }, 'Sólo este')
        : p.gestionada && x.estado === 'hecho' && ['capturas', 'tarjeta'].includes(k) && h('button.chico', { type: 'button', 'aria-label': `Repetir ${PASOS[k]}`, onclick: () => publicar(p, [k]) }, 'Repetir')),
      !enMarcha() && pend && h('button.chico', { type: 'button', 'aria-label': `${PASOS[k]} no aplica`, onclick: marca(true) }, 'No aplica'),
      !enMarcha() && p.noAplica.includes(k) && x.estado === 'noaplica' && h('button.chico', { type: 'button', 'aria-label': `${PASOS[k]} sí aplica`, onclick: marca(false) }, 'Sí aplica')));
}

const hora = (t: number) => new Date(t).toLocaleTimeString('es-ES');
const filaLinea = (l: Linea) => h('p', { 'data-paso': l.paso }, h('time', {}, hora(l.t)), h('b', {}, l.paso), h('span', {}, l.texto));

function panelConsola(p: Proyecto) {
  const t = suTrabajo(p);
  if (t) return h('div.registro', { role: 'log', 'aria-label': 'Registro de la publicación', tabindex: 0 }, t.lineas.map(filaLinea), t.estado === 'hecho' && h('p.final', {}, `Hecho en ${Math.max(1, Math.round(((t.fin ?? 0) - t.inicio) / 1000))} s.`));
  if (!p.faltan.length) return h('div.plan', {}, h('p', {}, 'No le falta nada. Si algo se cae o se queda sin subir, volverá a salir en «Por publicar».'), p.mensaje && h('p.nota', {}, `Último commit: ${p.mensaje}`));
  return h('div.plan', {}, h('p', {}, 'Al publicar, sin más preguntas:'), h('ol', {}, p.faltan.map((k) => h('li', {}, h('b', {}, PASOS[k]), h('span', {}, hara(p, k))))),
    p.git.sinGuardar > 0 && p.pasos.repo.estado === 'hecho' && h('p.nota', {}, 'Tus cambios sin guardar no se tocan: haz tú el commit cuando quieras.'));
}

function panelFicha(p: Proyecto) {
  if (!p.gestionada) return h('div.plan', {}, h('p', {}, 'Su tarjeta está hecha a mano en el portfolio. Los textos se cambian allí.'));
  const f = estado.fichas.get(p.carpeta);
  if (f === undefined) { puente.leerFicha(p.carpeta).then((v) => { estado.fichas.set(p.carpeta, v); if (estado.elegido === p.carpeta && estado.panel === 'ficha') pintarPanel(); }, (e) => avisar(mensaje(e))); return h('div.plan', {}, h('p', {}, 'Abriendo la ficha…')); }
  const v: Partial<Ficha> = f ?? {}, claude = estado.ajustes.textos === 'claude';
  const campo = (n: string, rotulo: string, valor: string | undefined, tope: number, largo = false) => h('label', {}, h('span', {}, rotulo), h(largo ? 'textarea' : 'input', { name: n, value: valor ?? '', maxlength: tope, rows: largo ? 4 : null, spellcheck: 'true', lang: 'es', required: ['titulo', 'sub', 'texto', 'stack'].includes(n) }));
  const datos = [0, 1, 2].map((i) => v.datos?.[i] ?? { nombre: '', valor: '' });
  const color = (n: 'fondo' | 'tinta' | 'acento', r: string) => h('label.color', {}, h('span', {}, r), h('input', { type: 'color', name: n, value: v.colores?.[n] || { fondo: '#101114', tinta: '#f1f1ef', acento: '#56e3c4' }[n] }));
  return h('form.ficha', { autocomplete: 'off', oninput: () => { tocada = true; }, onsubmit: intenta(async (e: SubmitEvent) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement), d = (k: string) => String(f.get(k) ?? '');
    const r = await puente.guardarFicha(p.carpeta, { ...v, titulo: d('titulo'), categoria: d('categoria'), sub: d('sub'), texto: d('texto'), stack: d('stack'), repo: d('repo'), app: f.has('app'), seccion: f.has('juego') ? 'juegos' : 'productos', alts: v.alts ?? [],
      datos: [0, 1, 2].map((i) => ({ nombre: d(`dn${i}`), valor: d(`dv${i}`) })), colores: { fondo: d('fondo'), tinta: d('tinta'), acento: d('acento') }, ...(d('descarga') ? { descarga: d('descarga') } : { descarga: undefined }) });
    estado.fichas.set(p.carpeta, r.ficha); ponerProyecto(r.proyecto); estado.panel = 'tarjeta'; pintarDetalle();
  }) },
  !f && h('p', {}, claude ? 'Todavía no hay textos. Claude los redacta al publicar, o puedes escribirlos tú.' : 'Todavía no hay textos. Al publicar se saca un borrador del README, o puedes escribirlos tú.'),
  h('div.dos', {}, campo('titulo', 'Título', v.titulo, 32), campo('categoria', 'Qué es', v.categoria, 48)),
  campo('sub', 'Titular', v.sub, 70), campo('texto', 'Descripción', v.texto, 320, true),
  h('fieldset', {}, h('legend', {}, 'Datos'), datos.map((d, i) => h('div.dato', {}, h('input', { name: `dn${i}`, value: d.nombre, 'aria-label': `Nombre del dato ${i + 1}`, maxlength: 20 }), h('input', { name: `dv${i}`, value: d.valor, 'aria-label': `Valor del dato ${i + 1}`, maxlength: 180 })))),
  campo('stack', 'Stack', v.stack, 130), campo('repo', 'Descripción en GitHub', v.repo, 180), campo('descarga', 'Enlace de descarga (si es un programa)', v.descarga, 300),
  h('div.colores', {}, color('fondo', 'Fondo'), color('tinta', 'Tinta'), color('acento', 'Acento'), h('label.marca', {}, h('input', { type: 'checkbox', name: 'app', value: '1', checked: v.app }), h('span', {}, 'Es una app de escritorio')),
    h('label.marca', {}, h('input', { type: 'checkbox', name: 'juego', value: '1', checked: v.seccion === 'juegos' }), h('span', {}, 'Va en Juegos'))),
  h('div.pie', {}, h('button.boton.fuerte', { type: 'submit' }, 'Guardar y ver la tarjeta'), !enMarcha() && h('button.boton', { type: 'button', onclick: () => publicar(p, ['ficha']) }, claude ? (f ? 'Volver a redactar con Claude' : 'Redactar con Claude') : (f ? 'Volver a sacarla del README' : 'Sacar un borrador del README'))));
}

function panelTarjeta(p: Proyecto) {
  const con = h('div.vistas');
  if (p.gestionada && p.redactada) {
    const marco = h('iframe', { title: `Vista previa de la tarjeta de ${p.nombre}`, tabindex: -1 }) as HTMLIFrameElement;
    const caja = h('div.previa', {}, marco), ANCHO = estado.ajustes.portfolio ? 1240 : 660;
    marco.style.width = `${ANCHO}px`;
    const medir = () => { const alto = marco.contentDocument?.querySelector<HTMLElement>('main')?.offsetHeight || 700, k = caja.clientWidth / ANCHO; if (!k) return; marco.style.height = `${alto}px`; marco.style.transform = `scale(${k})`; caja.style.height = `${Math.round(alto * k)}px`; };
    new ResizeObserver(medir).observe(caja); marco.addEventListener('load', medir);
    puente.previa(p).then((t) => { if (t) marco.srcdoc = t; }, (e) => avisar(mensaje(e)));
    con.append(caja, h('p.nota', {}, !estado.ajustes.portfolio ? 'Así quedaría en un portfolio. Elige el tuyo en Ajustes para publicarla.' : p.pasos.tarjeta.estado === 'hecho' ? 'Así queda con los textos guardados. «Repetir» en Tarjeta la actualiza en el portfolio.' : 'Así saldrá en la portada.'));
  }
  con.append(...p.imagenes.map((s, i) => h('img', { src: puente.imagen(s), alt: `Captura ${i + 1} de ${p.nombre}`, loading: 'lazy', style: `--i:${i}` })));
  if (!con.childElementCount) con.append(h('p', {}, p.pasos.tarjeta.estado === 'hecho' ? 'La tarjeta ya está en el portfolio y no lleva capturas.' : 'Aquí verás la tarjeta y las capturas en cuanto existan.'));
  return con;
}

function pintarPanel() {
  const p = elegido(), sitio = quiza('#panel');
  if (!p || !sitio) return;
  for (const b of document.querySelectorAll<HTMLElement>('[data-panel]')) { const si = b.dataset.panel === estado.panel; b.setAttribute('aria-selected', String(si)); b.tabIndex = si ? 0 : -1; }
  sitio.setAttribute('aria-labelledby', `tab-${estado.panel}`);
  sitio.replaceChildren({ consola: panelConsola, ficha: panelFicha, tarjeta: panelTarjeta }[estado.panel](p));
  if (estado.panel === 'consola') { const r = quiza('.registro', sitio); if (r) r.scrollTop = r.scrollHeight; }
}

// El nombre se descifra al elegirlo con el ratón. Con teclado cambia al instante.
function descifrar(e: HTMLElement, texto: string) {
  if (calma.matches) { e.textContent = texto; return; }
  const signos = '/\\|-_=+*<>[]', inicio = performance.now(), dura = 280;
  (function paso(t: number) {
    if (!e.isConnected) return;
    const n = Math.floor(Math.min(1, (t - inicio) / dura) * texto.length);
    e.textContent = texto.slice(0, n) + [...texto.slice(n)].map((x) => (x === ' ' ? ' ' : signos[Math.floor(Math.random() * signos.length)])).join('');
    if (n < texto.length) requestAnimationFrame(paso);
  })(inicio);
}

const valorDe = (e: SubmitEvent, n: string) => String(new FormData(e.target as HTMLFormElement).get(n) ?? '').trim();
const etapa = (t: Trabajo) => { const x = t.pasos.find((y) => y.estado === 'en marcha'); return x ? PASOS[x.paso] : 'Preparando'; };
function pintarDetalle({ raton = false } = {}) {
  tocada = false;
  const p = elegido(), d = $('#detalle');
  if (!p) { d.replaceChildren(); return; }
  const t = suTrabajo(p), corre = t?.estado === 'en marcha', otro = enMarcha() && !corre, activo = document.activeElement, llave = activo && d.contains(activo) ? activo.getAttribute('aria-label') ?? activo.id : null;
  const nombre = h('span', { 'aria-hidden': true }, p.nombre);
  const pestana = (k: Panel, r: string) => h('button', { type: 'button', role: 'tab', id: `tab-${k}`, 'data-panel': k, 'aria-controls': 'panel', onclick: () => { estado.panel = k; pintarPanel(); }, onkeydown: (e: KeyboardEvent) => {
    const o: Panel[] = ['consola', 'ficha', 'tarjeta'], paso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (paso) { e.preventDefault(); estado.panel = o[(o.indexOf(k) + paso + 3) % 3] ?? k; pintarPanel(); $(`#tab-${estado.panel}`).focus(); }
  } }, r);
  d.replaceChildren(
    h('div.ficha-proyecto', {},
      h('button.volver', { type: 'button', onclick: () => { document.body.classList.remove('abierto'); quiza('#lista [aria-current]')?.focus(); } }, 'Volver a la lista'),
      h('h2', {}, h('span.oculto', {}, p.nombre), nombre),
      h('p.resumen', {}, p.resumen || 'Sin descripción todavía.'),
      h('div.mando', {},
        corre && t ? h('button.boton.parar', { type: 'button', id: 'principal', onclick: intenta(() => puente.parar()) }, 'Parar')
          : p.faltan.length && !p.fuera ? h('button.boton.fuerte', { type: 'button', id: 'principal', disabled: otro, onclick: () => publicar(p) }, 'Publicar') : h('p.listo', {}, icono(p.fuera ? 'noaplica' : 'hecho'), p.fuera ? 'Apartado' : 'Publicado'),
        corre && t ? h('p', { role: 'status' }, `${etapa(t)}: paso ${Math.min(t.pasos.length, t.pasos.filter((x) => x.estado === 'hecho').length + 1)} de ${t.pasos.length}`)
          : otro ? h('p', {}, `Se está publicando ${estado.trabajo?.nombre ?? 'otro proyecto'}.`)
            : t?.error ? h('p.error', { role: 'alert' }, t.error)
              : p.faltan.length && !p.fuera ? h('p', {}, p.faltan.length === 1 ? 'Le falta un paso.' : `Le faltan ${p.faltan.length} pasos.`) : null),
      h('ol.pasos', {}, CLAVES.map((k) => filaPaso(p, k))),
      h('details.opciones', {}, h('summary', {}, 'Opciones del proyecto'),
        h('form', { onsubmit: (e: SubmitEvent) => { e.preventDefault(); void intenta(() => cambiar(p, { slug: valorDe(e, 'slug') }))(); } }, h('label', {}, h('span', {}, 'Dirección: /proyecto/'), h('input', { name: 'slug', value: p.slug, spellcheck: 'false', maxlength: 49 })), h('button.chico', { type: 'submit' }, 'Guardar')),
        p.gestionada && h('form', { onsubmit: (e: SubmitEvent) => { e.preventDefault(); void intenta(() => cambiar(p, { captura: valorDe(e, 'captura') }))(); } }, h('label', {}, h('span', {}, 'Capturar desde: …/'), h('input', { name: 'captura', value: p.captura, placeholder: 'la portada', spellcheck: 'false', maxlength: 80 })), h('button.chico', { type: 'submit', 'aria-label': 'Guardar la ruta de las capturas' }, 'Guardar')),
        p.pasos.repo.estado === 'falta' && h('label.marca', {}, h('input', { type: 'checkbox', checked: p.privado, onchange: (e: Event) => void intenta(() => cambiar(p, { privado: (e.target as HTMLInputElement).checked }))() }), h('span', {}, 'Crear el repositorio privado')),
        h('button.chico', { type: 'button', onclick: intenta(() => cambiar(p, { fuera: !p.fuera })) }, p.fuera ? 'Devolver a la lista' : 'Apartar: no es para el portfolio'))),
    h('div.salida', {}, h('div.pestanas', { 'data-barra': 'pestanas', role: 'tablist', 'aria-label': 'Detalle' }, pestana('consola', 'Consola'), pestana('ficha', 'Ficha'), pestana('tarjeta', 'Tarjeta')), h('div.panel', { id: 'panel', role: 'tabpanel' })));
  pintarPanel();
  if (llave) (d.querySelector<HTMLElement>(`[aria-label="${CSS.escape(llave)}"]`) ?? document.getElementById(llave))?.focus();
  if (raton) descifrar(nombre, p.nombre);
}

// Mientras hay algo escrito sin guardar, lo que llega del servidor no rehace el formulario.
let tocada = false;
function pintarTodo() { pintarCabeza(); pintarTelar(); pintarLista(); pintarDetalle(); }

// ---------------------------------------------------------------- Acciones

function elegir(id: string, { raton = false, abrir = false } = {}) {
  estado.elegido = id; estado.panel = 'consola';
  telar.elegir(id); pintarCabeza(); pintarTelar(); pintarLista(); pintarDetalle({ raton });
  quiza(`#lista [data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
  if (abrir) { document.body.classList.add('abierto'); if (matchMedia('(max-width: 820px)').matches) { $('#detalle').focus({ preventScroll: true }); scrollTo(0, 0); } }
}
function ponerProyecto(p: Proyecto) {
  const i = estado.proyectos.findIndex((x) => x.carpeta === p.carpeta);
  if (i >= 0) estado.proyectos[i] = p;
  pintarCabeza(); pintarTelar(); pintarLista();
}
async function cambiar(p: Proyecto, cambios: Cambios) { const n = await puente.cambiarProyecto(p.carpeta, cambios); ponerProyecto(n); if ('fuera' in cambios) asegurar(); pintarDetalle(); }
const publicar = intenta(async (p: Proyecto, pasos: Clave[] = []) => { estado.panel = 'consola'; estado.trabajo = await puente.publicar(p.carpeta, pasos); pintarTodo(); });
function asegurar() { const l = visibles(); if (!l.some((p) => p.carpeta === estado.elegido)) { estado.elegido = l[0]?.carpeta ?? null; telar.elegir(estado.elegido); } }
const revisar = intenta(async (fresco: boolean) => {
  if (estado.revisando) return;
  estado.revisando = true; pintarCabeza();
  try { recibir(await puente.revisar(fresco)); } finally { estado.revisando = false; pintarCabeza(); if (!estado.proyectos.length) pintarLista(); }
});
function recibir(r: Revision) {
  Object.assign(estado, { proyectos: r.proyectos, cuando: r.cuando, avisoGithub: r.avisoGithub });
  if (!elegido()) { asegurar(); telar.elegir(estado.elegido); }
  pintarCabeza(); pintarTelar(); pintarLista(); if (!tocada) pintarDetalle();
}

function ponerTrabajo(t: Trabajo) {
  const antes = estado.trabajo, p = estado.proyectos.find((x) => x.carpeta === t.carpeta);
  if (antes?.carpeta === t.carpeta) for (const x of t.pasos) if (x.estado === 'hecho' && antes.pasos.find((y) => y.paso === x.paso)?.estado !== 'hecho') telar.cerrar(t.carpeta, CLAVES.indexOf(x.paso));
  estado.trabajo = t;
  const vivo = t.estado === 'en marcha' ? t.pasos.find((x) => x.estado === 'en marcha') : undefined;
  telar.trabajar(vivo ? { id: t.carpeta, paso: CLAVES.indexOf(vivo.paso) } : null);
  document.title = t.estado === 'en marcha' ? `Publicando ${t.nombre}` : 'Publicador';
  if (t.pasos.some((x) => x.paso === 'ficha' && x.estado === 'hecho')) estado.fichas.delete(t.carpeta);
  if (p) { pintarLista(); if (!tocada || estado.elegido === t.carpeta) pintarDetalle(); }
  if (t.estado !== 'en marcha' && !document.hasFocus()) dispatchEvent(new Event('blur'));
}
function ponerLinea(l: Linea) {
  const r = estado.elegido === estado.trabajo?.carpeta ? quiza('.registro') : null;
  estado.trabajo?.lineas.push(l);
  if (r) { const abajo = r.scrollHeight - r.scrollTop - r.clientHeight < 60; r.append(filaLinea(l)); if (abajo) r.scrollTop = r.scrollHeight; }
}

function verAjustes() {
  abrirAjustes(puente, estado.ajustes, estado.version, (a) => {
    const otra = a.raiz !== estado.ajustes.raiz;
    estado.ajustes = a;
    if (otra) { estado.proyectos = []; estado.elegido = null; estado.fichas.clear(); }
    pintarTodo(); void revisar(true);
  });
}

function escucharMandos() {
  for (const b of botonesFiltro()) b.addEventListener('click', () => { estado.filtro = b.dataset.filtro as Filtro; asegurar(); pintarTodo(); $('.lista').scrollTop = 0; });
  const buscar = $<HTMLInputElement>('#buscar');
  buscar.addEventListener('input', () => { estado.busca = buscar.value; asegurar(); pintarTodo(); });
  $('#revisar').addEventListener('click', () => void revisar(true));
  $('#ajustar').addEventListener('click', verAjustes);
  document.addEventListener('keydown', (e) => {
    const en = document.activeElement;
    if (e.key === 'Escape' && document.body.classList.contains('ajustando') && estado.ajustes.listo) cerrarAjustes();
    if (e.key === '/' && !/INPUT|TEXTAREA/.test(en?.tagName ?? '') && !document.body.classList.contains('ajustando')) { e.preventDefault(); buscar.focus(); }
    const b = en?.closest<HTMLElement>('#lista button');
    if (b && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { const o = (e.key === 'ArrowDown' ? b.parentElement?.nextElementSibling : b.parentElement?.previousElementSibling)?.firstElementChild; if (o instanceof HTMLElement) { e.preventDefault(); o.focus(); } }
  });
  // Sin nadie mirando y sin nada en marcha, el telar no gasta.
  let enPausa = false;
  const alFondo = () => telar.pausar(enPausa || (!puente.demo && !document.hasFocus() && !enMarcha()));
  addEventListener('blur', alFondo); addEventListener('focus', alFondo);
  const pausar = (v: boolean) => { enPausa = v; telar.pausar(v); $('#pausa span').textContent = v ? 'Reanudar' : 'Pausar'; $('#pausa path').setAttribute('d', v ? 'M5 3v10l8-5z' : 'M5 3v10M11 3v10'); try { localStorage.setItem('pausa', v ? '1' : ''); } catch { /* sin almacenamiento */ } };
  $('#pausa').addEventListener('click', () => pausar(!enPausa));
  try { if (localStorage.getItem('pausa')) pausar(true); } catch { /* sin almacenamiento */ }
  // Al volver a la ventana, lo que se ve puede haberse quedado viejo.
  addEventListener('focus', () => { if (estado.ajustes.listo && Date.now() - estado.cuando > 120_000) void revisar(false); });
}

export async function arrancar(p: Puente) {
  puente = p;
  telar = ponerTelar();
  document.documentElement.classList.toggle('demo', p.demo);
  escucharMandos();
  p.al('trabajo', ponerTrabajo); p.al('proyecto', ponerProyecto); p.al('linea', ponerLinea); p.al('conexion', alConectar);
  await intenta(async () => {
    const e = await p.estado();
    Object.assign(estado, { ajustes: e.ajustes, version: e.version });
    if (!e.ajustes.listo) { verAjustes(); return; }
    if (e.revision) recibir(e.revision); else pintarTodo();
    if (e.trabajo) ponerTrabajo(e.trabajo);
    await revisar(false);
  })();
  mirar($('.filtros'));
  mirar($('#detalle'));
  setInterval(pintarCabeza, 60_000);
}
