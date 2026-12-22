import { crearTelar } from './telar.js';

const $ = (s, d = document) => d.querySelector(s);
const DEMO = window.publicadorDemo; // Sólo en la web: datos inventados y ningún servidor.
const LLAVE = $('meta[name=llave]').content;
const PASOS = { repo: 'Repo', demo: 'Demo', capturas: 'Capturas', ficha: 'Ficha', tarjeta: 'Tarjeta' };
const CLAVES = Object.keys(PASOS);
const DICE = { hecho: 'hecho', medias: 'a medias', falta: 'falta', noaplica: 'no aplica' };
const calma = matchMedia('(prefers-reduced-motion: reduce)');
const estado = { proyectos: [], cuando: 0, trabajo: null, elegido: null, filtro: 'faltan', busca: '', panel: 'consola', cuenta: '', dominio: '', fichas: new Map(), revisando: false, avisoGithub: null };

// h('p.clase', { attr }, hijos…): todo entra como texto, nunca como HTML.
function h(que, atributos = {}, ...hijos) {
  const [etiqueta, ...clases] = que.split('.'), e = document.createElement(etiqueta);
  if (clases.length) e.className = clases.join(' ');
  for (const [k, v] of Object.entries(atributos)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...hijos.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const TRAZOS = { hecho: 'm3 8.5 3.2 3.2L13 5', falta: 'M8 4v5M8 11.8v.2', medias: 'M4 8h8', noaplica: 'M5 11 11 5', marcha: 'M8 2a6 6 0 1 1-6 6', espera: 'M8 8h.01' };
function icono(nombre) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', TRAZOS[nombre]); s.append(p);
  return s;
}

async function pide(ruta, cuerpo) {
  if (DEMO) return DEMO.pide(ruta, cuerpo);
  const r = await fetch(ruta, { method: cuerpo ? 'POST' : 'GET', headers: { 'x-publicador': LLAVE, 'content-type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo) })
    .catch(() => { throw new Error('El Publicador está apagado. Ábrelo de nuevo con Publicador.cmd.'); });
  const v = await r.json();
  if (!r.ok) throw new Error(v.error);
  return v;
}
let relojAviso;
function avisar(texto) {
  const a = $('#aviso');
  a.replaceChildren(h('p', {}, texto), h('button', { type: 'button', onclick: () => { a.hidden = true; } }, 'Cerrar'));
  a.hidden = false; clearTimeout(relojAviso); relojAviso = setTimeout(() => { a.hidden = true; }, 9000);
}
const intenta = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { avisar(e.message); } };

function hace(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'ahora mismo';
  if (m < 60) return `hace ${m} min`;
  const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  if (d < 1) return `hace ${Math.round(m / 60)} h`;
  if (d === 1) return 'ayer';
  return d < 60 ? `hace ${d} días` : `hace ${Math.round(d / 30)} meses`;
}
const plano = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const enumera = (l) => new Intl.ListFormat('es', { type: 'conjunction' }).format(l);
const grupo = (p) => (p.fuera ? 'fuera' : p.faltan.length ? 'faltan' : 'hechos');
const visibles = () => estado.proyectos.filter((p) => grupo(p) === estado.filtro && plano(`${p.nombre} ${p.carpeta}`).includes(plano(estado.busca)));
const elegido = () => estado.proyectos.find((p) => p.carpeta === estado.elegido) ?? null;
const enMarcha = () => estado.trabajo?.estado === 'en marcha';
const suTrabajo = (p) => (estado.trabajo?.carpeta === p.carpeta ? estado.trabajo : null);

const telar = crearTelar($('#lienzo'), {
  alElegir: (id) => { const p = estado.proyectos.find((x) => x.carpeta === id); if (grupo(p) !== estado.filtro) { estado.filtro = grupo(p); estado.busca = $('#buscar').value = ''; } elegir(id, { raton: true }); },
  alSenalar: (s) => { const e = $('#etiqueta'); e.hidden = !s; if (s) { e.textContent = s.nombre; e.style.translate = `0 ${Math.max(0, s.y - 26)}px`; } },
});

// ---------------------------------------------------------------- Pintar

function pintarCabeza() {
  const n = { faltan: 0, hechos: 0, fuera: 0 };
  for (const p of estado.proyectos) n[grupo(p)]++;
  for (const b of document.querySelectorAll('[data-filtro]')) { b.setAttribute('aria-pressed', b.dataset.filtro === estado.filtro); $('b', b).textContent = n[b.dataset.filtro]; }
  $('#revisado').textContent = estado.revisando ? 'Revisando…' : estado.avisoGithub ? 'GitHub no responde' : estado.cuando ? `Revisado ${hace(estado.cuando)}` : '';
  $('#revisar').disabled = estado.revisando;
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

const traza = (p) => h('span.traza', { 'aria-hidden': true }, CLAVES.map((k) => h('i', { 'data-e': suTrabajo(p)?.pasos.find((x) => x.paso === k)?.estado === 'en marcha' ? 'marcha' : p.pasos[k].estado })));
function resumen(p) {
  if (suTrabajo(p)?.estado === 'en marcha') return 'publicando';
  if (!p.faltan.length) return 'completo';
  return p.faltan.length === CLAVES.filter((k) => p.pasos[k].estado !== 'noaplica').length ? 'falta todo' : `falta ${enumera(p.faltan.map((k) => PASOS[k].toLowerCase()))}`;
}

function pintarLista() {
  const l = visibles(), foco = document.activeElement?.closest?.('#lista button')?.dataset.id;
  $('#lista').replaceChildren(...l.map((p) => h('li', {}, h('button', { type: 'button', 'data-id': p.carpeta, 'aria-current': p.carpeta === estado.elegido ? 'true' : null, onclick: (e) => elegir(p.carpeta, { raton: e.detail > 0, abrir: true }) },
    h('b', {}, p.nombre), h('time', {}, hace(p.fecha)), traza(p), h('small', {}, resumen(p))))));
  if (foco) $(`#lista [data-id="${CSS.escape(foco)}"]`)?.focus();
  const v = $('#vacia');
  v.hidden = l.length > 0;
  v.textContent = !estado.proyectos.length ? 'Leyendo tus proyectos…' : estado.busca ? `Nada con «${estado.busca}» en esta lista.` : estado.filtro === 'faltan' ? 'Todo publicado. No queda ningún hilo suelto.' : estado.filtro === 'fuera' ? 'No has apartado ningún proyecto.' : 'Todavía no hay ninguno completo.';
}

function hara(p, paso) {
  const { pasos } = p;
  return {
    repo: pasos.repo.estado === 'medias' ? 'Subir a GitHub los commits pendientes' : `Crear ${estado.cuenta}/${p.carpeta}, ${p.privado ? 'privado' : 'público'}, y subir el código`,
    demo: `Desplegar en ${(pasos.demo.url ?? `${estado.dominio}/proyecto/${p.slug}`).replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}`,
    capturas: pasos.demo.estado === 'noaplica' ? 'Preparar las imágenes que haya en su carpeta' : 'Fotografiar la demo en escritorio y móvil',
    ficha: 'Redactar los textos con Claude (gasta de tu suscripción)',
    tarjeta: 'Añadirla a la portada y subir el portfolio',
  }[paso];
}

function filaPaso(p, k) {
  const x = p.pasos[k], t = suTrabajo(p)?.pasos.find((y) => y.paso === k), corre = t && estado.trabajo.estado === 'en marcha' && t.estado !== 'hecho';
  const e = corre ? { 'en marcha': 'marcha', espera: 'espera' }[t.estado] ?? x.estado : x.estado;
  const pend = p.faltan.includes(k), manual = !p.gestionada && !['repo', 'demo'].includes(k);
  const marca = (v) => intenta(() => cambiar(p, { noAplica: v ? [...p.noAplica, k] : p.noAplica.filter((y) => y !== k) }));
  return h('li', { 'data-e': e },
    h('span.estado', {}, icono(e)),
    h('div', {}, h('h3', {}, PASOS[k], h('span.oculto', {}, `, ${corre ? (e === 'marcha' ? 'en marcha' : 'en espera') : DICE[x.estado]}`)),
      h('p', {}, x.url && x.estado !== 'falta' ? h('a', { href: x.url, target: '_blank', rel: 'noreferrer' }, x.nota) : x.nota),
      (x.avisos ?? []).map((a) => h('p.nota', {}, a))),
    h('div.acciones', {},
      !enMarcha() && !manual && (pend ? h('button.chico', { type: 'button', 'aria-label': `Hacer sólo ${PASOS[k]}`, onclick: () => publicar(p, [k]) }, 'Sólo este')
        : p.gestionada && x.estado === 'hecho' && ['capturas', 'tarjeta'].includes(k) && h('button.chico', { type: 'button', 'aria-label': `Repetir ${PASOS[k]}`, onclick: () => publicar(p, [k]) }, 'Repetir')),
      !enMarcha() && pend && h('button.chico', { type: 'button', 'aria-label': `${PASOS[k]} no aplica`, onclick: marca(true) }, 'No aplica'),
      !enMarcha() && p.noAplica.includes(k) && x.estado === 'noaplica' && h('button.chico', { type: 'button', 'aria-label': `${PASOS[k]} sí aplica`, onclick: marca(false) }, 'Sí aplica')));
}

const hora = (t) => new Date(t).toLocaleTimeString('es-ES');
const filaLinea = (l) => h('p', { 'data-paso': l.paso }, h('time', {}, hora(l.t)), h('b', {}, l.paso), h('span', {}, l.texto));

function panelConsola(p) {
  const t = suTrabajo(p);
  if (t) return h('div.registro', { role: 'log', 'aria-label': 'Registro de la publicación', tabindex: 0 }, t.lineas.map(filaLinea), t.estado === 'hecho' && h('p.final', {}, `Hecho en ${Math.max(1, Math.round((t.fin - t.inicio) / 1000))} s.`));
  if (!p.faltan.length) return h('div.plan', {}, h('p', {}, 'No le falta nada. Si algo se cae o se queda sin subir, volverá a salir en «Por publicar».'), p.mensaje && h('p.nota', {}, `Último commit: ${p.mensaje}`));
  return h('div.plan', {}, h('p', {}, 'Al publicar, sin más preguntas:'), h('ol', {}, p.faltan.map((k) => h('li', {}, h('b', {}, PASOS[k]), h('span', {}, hara(p, k))))),
    p.git.sinGuardar > 0 && p.pasos.repo.estado === 'hecho' && h('p.nota', {}, 'Tus cambios sin guardar no se tocan: haz tú el commit cuando quieras.'));
}

function panelFicha(p) {
  if (!p.gestionada) return h('div.plan', {}, h('p', {}, 'Su tarjeta está hecha a mano en el portfolio. Los textos se cambian allí.'));
  const f = estado.fichas.get(p.carpeta);
  if (f === undefined) { pide(`/api/ficha?carpeta=${encodeURIComponent(p.carpeta)}`).then((v) => { estado.fichas.set(p.carpeta, v); if (estado.elegido === p.carpeta && estado.panel === 'ficha') pintarPanel(); }, (e) => avisar(e.message)); return h('div.plan', {}, h('p', {}, 'Abriendo la ficha…')); }
  const v = f ?? { datos: [], colores: {}, alts: [] };
  const campo = (n, rotulo, valor, tope, largo) => h('label', {}, h('span', {}, rotulo), h(largo ? 'textarea' : 'input', { name: n, value: valor ?? '', maxlength: tope, rows: largo ? 4 : null, spellcheck: 'true', lang: 'es', required: ['titulo', 'sub', 'texto', 'stack'].includes(n) }));
  const datos = [0, 1, 2].map((i) => v.datos?.[i] ?? { nombre: '', valor: '' });
  const color = (n, r) => h('label.color', {}, h('span', {}, r), h('input', { type: 'color', name: n, value: v.colores?.[n] || { fondo: '#101114', tinta: '#f1f1ef', acento: '#56e3c4' }[n] }));
  return h('form.ficha', { autocomplete: 'off', oninput: () => { tocada = true; }, onsubmit: intenta(async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const r = await pide('/api/ficha', { carpeta: p.carpeta, ficha: { ...v, ...d, app: Boolean(d.app), seccion: d.juego ? 'juegos' : 'productos', datos: [0, 1, 2].map((i) => ({ nombre: d[`dn${i}`], valor: d[`dv${i}`] })), colores: { fondo: d.fondo, tinta: d.tinta, acento: d.acento } } });
    estado.fichas.set(p.carpeta, r.ficha); ponerProyecto(r.proyecto); estado.panel = 'tarjeta'; pintarDetalle();
  }) },
  !f && h('p', {}, 'Todavía no hay textos. Claude los redacta al publicar, o puedes escribirlos tú.'),
  h('div.dos', {}, campo('titulo', 'Título', v.titulo, 32), campo('categoria', 'Qué es', v.categoria, 48)),
  campo('sub', 'Titular', v.sub, 70), campo('texto', 'Descripción', v.texto, 320, true),
  h('fieldset', {}, h('legend', {}, 'Datos'), datos.map((d, i) => h('div.dato', {}, h('input', { name: `dn${i}`, value: d.nombre, 'aria-label': `Nombre del dato ${i + 1}`, maxlength: 20 }), h('input', { name: `dv${i}`, value: d.valor, 'aria-label': `Valor del dato ${i + 1}`, maxlength: 180 })))),
  campo('stack', 'Stack', v.stack, 130), campo('repo', 'Descripción en GitHub', v.repo, 180),
  h('div.colores', {}, color('fondo', 'Fondo'), color('tinta', 'Tinta'), color('acento', 'Acento'), h('label.marca', {}, h('input', { type: 'checkbox', name: 'app', value: '1', checked: v.app }), h('span', {}, 'Es una app de escritorio')),
    h('label.marca', {}, h('input', { type: 'checkbox', name: 'juego', value: '1', checked: v.seccion === 'juegos' }), h('span', {}, 'Va en Juegos'))),
  h('div.pie', {}, h('button.boton.fuerte', { type: 'submit' }, 'Guardar y ver la tarjeta'), !enMarcha() && h('button.boton', { type: 'button', onclick: () => publicar(p, ['ficha']) }, f ? 'Volver a redactar con Claude' : 'Redactar con Claude')));
}

function panelTarjeta(p) {
  const con = h('div.vistas');
  if (p.gestionada && p.redactada) {
    const marco = h('iframe', { ...(DEMO ? { srcdoc: DEMO.previa(p) } : { src: `/previa?carpeta=${encodeURIComponent(p.carpeta)}&v=${Date.now()}` }), title: `Vista previa de la tarjeta de ${p.nombre}`, tabindex: -1 });
    const caja = h('div.previa', {}, marco);
    new ResizeObserver(([e]) => { const k = e.contentRect.width / 1240; marco.style.transform = `scale(${k})`; caja.style.height = `${Math.round((marco.dataset.alto || 700) * k)}px`; }).observe(caja);
    marco.addEventListener('load', () => { const a = marco.contentDocument?.querySelector('main')?.offsetHeight; if (a) { marco.dataset.alto = a; marco.style.height = `${a}px`; caja.style.height = `${Math.round(a * caja.clientWidth / 1240)}px`; } });
    con.append(caja, h('p.nota', {}, p.pasos.tarjeta.estado === 'hecho' ? 'Así queda con los textos guardados. «Repetir» en Tarjeta la actualiza en el portfolio.' : 'Así saldrá en la portada.'));
  }
  const fotos = p.imagenes.map((s) => (/^https?:/.test(s) ? s : s.startsWith('/') || DEMO ? s : `/portfolio/${s}`));
  con.append(...fotos.map((s, i) => h('img', { src: s, alt: `Captura ${i + 1} de ${p.nombre}`, loading: 'lazy', style: `--i:${i}` })));
  if (!con.childElementCount) con.append(h('p', {}, p.pasos.tarjeta.estado === 'hecho' ? 'La tarjeta ya está en el portfolio y no lleva capturas.' : 'Aquí verás la tarjeta y las capturas en cuanto existan.'));
  return con;
}

function pintarPanel() {
  const p = elegido(), sitio = $('#panel');
  if (!p || !sitio) return;
  for (const b of document.querySelectorAll('[data-panel]')) b.setAttribute('aria-selected', b.dataset.panel === estado.panel), b.tabIndex = b.dataset.panel === estado.panel ? 0 : -1;
  sitio.setAttribute('aria-labelledby', `tab-${estado.panel}`);
  sitio.replaceChildren({ consola: panelConsola, ficha: panelFicha, tarjeta: panelTarjeta }[estado.panel](p));
  if (estado.panel === 'consola') { const r = $('.registro', sitio); if (r) r.scrollTop = r.scrollHeight; }
}

// El nombre se descifra al elegirlo con el ratón. Con teclado cambia al instante.
function descifrar(e, texto) {
  if (calma.matches) { e.textContent = texto; return; }
  const signos = '/\\|-_=+*<>[]', inicio = performance.now(), dura = 280;
  (function paso(t) {
    if (!e.isConnected) return;
    const n = Math.floor(Math.min(1, (t - inicio) / dura) * texto.length);
    e.textContent = texto.slice(0, n) + [...texto.slice(n)].map((x) => (x === ' ' ? ' ' : signos[Math.floor(Math.random() * signos.length)])).join('');
    if (n < texto.length) requestAnimationFrame(paso);
  })(inicio);
}

function pintarDetalle({ raton } = {}) {
  tocada = false;
  const p = elegido(), d = $('#detalle');
  if (!p) { d.replaceChildren(); return; }
  const t = suTrabajo(p), corre = t?.estado === 'en marcha', otro = enMarcha() && !corre, activo = document.activeElement, llave = d.contains(activo) ? activo.getAttribute('aria-label') ?? activo.id : null;
  const nombre = h('span', { 'aria-hidden': true }, p.nombre);
  const pestana = (k, r) => h('button', { type: 'button', role: 'tab', id: `tab-${k}`, 'data-panel': k, 'aria-controls': 'panel', onclick: () => { estado.panel = k; pintarPanel(); }, onkeydown: (e) => {
    const o = ['consola', 'ficha', 'tarjeta'], i = o.indexOf(k) + ({ ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0);
    if (o[i] !== k) { e.preventDefault(); estado.panel = o[(i + 3) % 3]; pintarPanel(); $(`#tab-${estado.panel}`).focus(); }
  } }, r);
  d.replaceChildren(
    h('div.ficha-proyecto', {},
      h('button.volver', { type: 'button', onclick: () => { document.body.classList.remove('abierto'); $(`#lista [aria-current]`)?.focus(); } }, 'Volver a la lista'),
      h('h2', {}, h('span.oculto', {}, p.nombre), nombre),
      h('p.resumen', {}, p.resumen || 'Sin descripción todavía.'),
      h('div.mando', {},
        corre ? h('button.boton.parar', { type: 'button', id: 'principal', onclick: intenta(() => pide('/api/parar', {})) }, 'Parar')
          : p.faltan.length && !p.fuera ? h('button.boton.fuerte', { type: 'button', id: 'principal', disabled: otro, onclick: () => publicar(p) }, 'Publicar') : h('p.listo', {}, icono(p.fuera ? 'noaplica' : 'hecho'), p.fuera ? 'Apartado' : 'Publicado'),
        corre ? h('p', { role: 'status' }, `${PASOS[t.pasos.find((x) => x.estado === 'en marcha')?.paso] ?? 'Preparando'}: paso ${Math.min(t.pasos.length, t.pasos.filter((x) => x.estado === 'hecho').length + 1)} de ${t.pasos.length}`)
          : otro ? h('p', {}, `Se está publicando ${estado.trabajo.nombre}.`)
            : t?.error ? h('p.error', { role: 'alert' }, t.error)
              : p.faltan.length && !p.fuera ? h('p', {}, p.faltan.length === 1 ? 'Le falta un paso.' : `Le faltan ${p.faltan.length} pasos.`) : null),
      h('ol.pasos', {}, CLAVES.map((k) => filaPaso(p, k))),
      h('details.opciones', {}, h('summary', {}, 'Opciones del proyecto'),
        h('form', { onsubmit: (e) => { e.preventDefault(); intenta(() => cambiar(p, { slug: e.target.slug.value.trim() }))(); } }, h('label', {}, h('span', {}, 'Dirección: /proyecto/'), h('input', { name: 'slug', value: p.slug, spellcheck: 'false', maxlength: 49 })), h('button.chico', { type: 'submit' }, 'Guardar')),
        p.gestionada && h('form', { onsubmit: (e) => { e.preventDefault(); intenta(() => cambiar(p, { captura: e.target.captura.value.trim() }))(); } }, h('label', {}, h('span', {}, 'Capturar desde: …/'), h('input', { name: 'captura', value: p.captura, placeholder: 'la portada', spellcheck: 'false', maxlength: 80 })), h('button.chico', { type: 'submit', 'aria-label': 'Guardar la ruta de las capturas' }, 'Guardar')),
        p.pasos.repo.estado === 'falta' && h('label.marca', {}, h('input', { type: 'checkbox', checked: p.privado, onchange: (e) => intenta(() => cambiar(p, { privado: e.target.checked }))() }), h('span', {}, 'Crear el repositorio privado')),
        h('button.chico', { type: 'button', onclick: intenta(() => cambiar(p, { fuera: !p.fuera })) }, p.fuera ? 'Devolver a la lista' : 'Apartar: no es para el portfolio'))),
    h('div.salida', {}, h('div.pestanas', { role: 'tablist', 'aria-label': 'Detalle' }, pestana('consola', 'Consola'), pestana('ficha', 'Ficha'), pestana('tarjeta', 'Tarjeta')), h('div.panel', { id: 'panel', role: 'tabpanel' })));
  pintarPanel();
  if (llave) (d.querySelector(`[aria-label="${CSS.escape(llave)}"]`) ?? document.getElementById(llave))?.focus();
  if (raton) descifrar(nombre, p.nombre);
}

// Mientras hay algo escrito sin guardar, lo que llega del servidor no rehace el formulario.
let tocada = false;
function pintarTodo() { pintarCabeza(); pintarTelar(); pintarLista(); pintarDetalle(); }

// ---------------------------------------------------------------- Acciones

function elegir(id, { raton, abrir } = {}) {
  const abiertas = $('.opciones')?.open;
  estado.elegido = id; estado.panel = 'consola';
  telar.elegir(id); pintarCabeza(); pintarTelar(); pintarLista(); pintarDetalle({ raton });
  if (abiertas) $('.opciones').open = false;
  $(`#lista [data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
  if (abrir) { document.body.classList.add('abierto'); if (matchMedia('(max-width: 820px)').matches) { $('#detalle').focus({ preventScroll: true }); scrollTo(0, 0); } }
  if (!DEMO) history.replaceState(null, '', `#${encodeURIComponent(id)}`);
}
function ponerProyecto(p) {
  const i = estado.proyectos.findIndex((x) => x.carpeta === p.carpeta);
  if (i >= 0) estado.proyectos[i] = p;
  pintarCabeza(); pintarTelar(); pintarLista();
}
async function cambiar(p, cambios) { const n = await pide('/api/proyecto', { carpeta: p.carpeta, cambios }); ponerProyecto(n); if ('fuera' in cambios) asegurar(); pintarDetalle(); }
const publicar = intenta(async (p, pasos) => { estado.panel = 'consola'; estado.trabajo = await pide('/api/publicar', { carpeta: p.carpeta, pasos }); pintarTodo(); });
function asegurar() { const l = visibles(); if (!l.some((p) => p.carpeta === estado.elegido)) { estado.elegido = l[0]?.carpeta ?? null; telar.elegir(estado.elegido); } }
const revisar = intenta(async (fresco) => {
  estado.revisando = true; pintarCabeza();
  try { recibir(await pide('/api/revisar', { fresco })); } finally { estado.revisando = false; pintarCabeza(); }
});
function recibir(r) {
  Object.assign(estado, { proyectos: r.proyectos, cuando: r.cuando, avisoGithub: r.avisoGithub });
  if (!elegido()) { const pedido = decodeURIComponent(location.hash.slice(1)), p = r.proyectos.find((x) => x.carpeta === pedido); if (p) { estado.elegido = p.carpeta; estado.filtro = grupo(p); } else asegurar(); telar.elegir(estado.elegido); requestAnimationFrame(() => $('#lista [aria-current]')?.scrollIntoView({ block: 'nearest' })); }
  pintarCabeza(); pintarTelar(); pintarLista(); if (!tocada) pintarDetalle();
}

for (const b of document.querySelectorAll('[data-filtro]')) b.addEventListener('click', () => { estado.filtro = b.dataset.filtro; asegurar(); pintarTodo(); $('.lista').scrollTop = 0; });
$('#buscar').addEventListener('input', (e) => { estado.busca = e.target.value; asegurar(); pintarTodo(); });
$('#revisar').addEventListener('click', () => revisar(true));
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('#buscar').focus(); }
  const b = document.activeElement?.closest?.('#lista button');
  if (b && ['ArrowDown', 'ArrowUp'].includes(e.key)) { const o = (e.key === 'ArrowDown' ? b.parentElement.nextElementSibling : b.parentElement.previousElementSibling)?.firstElementChild; if (o) { e.preventDefault(); o.focus(); } }
});
let enPausa = false;
const pausar = (v) => { enPausa = v; telar.pausar(v); $('#pausa span').textContent = v ? 'Reanudar' : 'Pausar'; $('#pausa path').setAttribute('d', v ? 'M5 3v10l8-5z' : 'M5 3v10M11 3v10'); try { localStorage.pausa = v ? '1' : ''; } catch { /* sin almacenamiento */ } };
$('#pausa').addEventListener('click', () => pausar(!enPausa));
try { if (localStorage.pausa) pausar(true); } catch { /* sin almacenamiento */ }

function ponerTrabajo(t) {
  const antes = estado.trabajo, p = estado.proyectos.find((x) => x.carpeta === t.carpeta);
  if (antes?.carpeta === t.carpeta) t.pasos.forEach((x) => { if (x.estado === 'hecho' && antes.pasos.find((y) => y.paso === x.paso)?.estado !== 'hecho') telar.cerrar(t.carpeta, CLAVES.indexOf(x.paso)); });
  estado.trabajo = t;
  const vivo = t.estado === 'en marcha' && t.pasos.find((x) => x.estado === 'en marcha');
  telar.trabajar(vivo ? { id: t.carpeta, paso: CLAVES.indexOf(vivo.paso) } : null);
  document.title = t.estado === 'en marcha' ? `Publicando ${t.nombre}` : 'Publicador';
  if (t.pasos.some((x) => x.paso === 'ficha' && x.estado === 'hecho')) estado.fichas.delete(t.carpeta);
  if (p) { pintarLista(); if (!tocada || estado.elegido === t.carpeta) pintarDetalle(); }
}
addEventListener('hashchange', () => { const p = estado.proyectos.find((x) => x.carpeta === decodeURIComponent(location.hash.slice(1))); if (p && p.carpeta !== estado.elegido) { estado.filtro = grupo(p); elegir(p.carpeta); } });
const eventos = DEMO?.eventos ?? new EventSource('/api/eventos');
eventos.addEventListener('trabajo', (e) => ponerTrabajo(JSON.parse(e.data)));
eventos.addEventListener('proyecto', (e) => { ponerProyecto(JSON.parse(e.data)); });
eventos.addEventListener('linea', (e) => {
  const l = JSON.parse(e.data), r = estado.elegido === estado.trabajo?.carpeta && $('.registro');
  if (estado.trabajo) estado.trabajo.lineas.push(l);
  if (r) { const abajo = r.scrollHeight - r.scrollTop - r.clientHeight < 60; r.append(filaLinea(l)); if (abajo) r.scrollTop = r.scrollHeight; }
});

intenta(async () => {
  const e = await pide('/api/estado');
  Object.assign(estado, { cuenta: e.cuenta, dominio: e.dominio });
  if (e.revision) recibir(e.revision); else pintarTodo();
  if (e.trabajo) { if (e.trabajo.estado === 'en marcha') estado.elegido = e.trabajo.carpeta; ponerTrabajo(e.trabajo); telar.elegir(estado.elegido); }
  await revisar(false);
})();
setInterval(pintarCabeza, 60_000);
addEventListener('beforeunload', (e) => { if (tocada) e.preventDefault(); });
