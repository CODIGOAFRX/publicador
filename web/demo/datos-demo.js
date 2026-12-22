// La demo: proyectos inventados y una publicación simulada. No sale nada de esta página.
import { agrupar, CSS_TARJETAS, dibujar } from './tarjeta.js';

const DIA = 864e5, PASOS = ['repo', 'demo', 'capturas', 'ficha', 'tarjeta'];
const H = 'hecho', F = 'falta', N = 'noaplica';
const NOTA = {
  repo: { hecho: 'Público', falta: 'Sin Git ni repositorio' }, demo: { falta: 'Tiene una web sin desplegar', noaplica: 'No tiene una web que desplegar' },
  capturas: { hecho: '5 imágenes', falta: 'Ninguna en el portfolio' }, ficha: { hecho: 'Texto y 2 datos', falta: 'Sin textos' }, tarjeta: { hecho: 'En la portada', falta: 'No sale en el portfolio' },
};
const FICHAS = {
  marea: { titulo: 'Marea', categoria: 'Tablas de mareas', sub: 'Sabe a qué hora se queda sin playa', texto: 'Dibuja la marea del día en tu cala y avisa cuándo empieza a subir. Los cálculos se hacen en el navegador, también sin cobertura.', datos: [{ nombre: 'Cálculo', valor: 'Suma 37 componentes armónicas por puerto.' }, { nombre: 'Sistema', valor: 'Un service worker guarda el año entero de cada cala.' }], stack: 'TypeScript · Canvas · Service Worker · Vite', repo: 'Tablas de mareas que funcionan sin cobertura.', alts: ['Curva de la marea de hoy'], colores: { fondo: '#06262b', tinta: '#eefaf6', acento: '#7be0c3' }, seccion: 'productos' },
  taller: { titulo: 'Taller', categoria: 'Agenda para un taller de bicis', sub: 'Cada bici, con su avería y su fecha', texto: 'Reúne las reparaciones de la semana en un tablero y avisa al cliente cuando la bici está lista.', datos: [{ nombre: 'Sistema', valor: 'Un Worker con D1 y avisos por correo.' }], stack: 'JavaScript · Cloudflare Workers · D1', repo: 'Agenda de reparaciones para talleres de bicicletas.', alts: ['Tablero de reparaciones'], colores: { fondo: '#f2efe6', tinta: '#1c1b18', acento: '#b8431f' }, seccion: 'productos' },
};
const generica = (n) => ({ ...FICHAS.marea, titulo: n, categoria: 'Proyecto de ejemplo', sub: 'Textos de muestra', texto: 'En la aplicación, aquí van los textos que redacta Claude después de leer el proyecto.', datos: [], stack: 'JavaScript · HTML · CSS', repo: 'Proyecto de ejemplo.' });
const fichas = new Map();

function crear(nombre, dias, estados, resumen, extra = {}) {
  const slug = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
  const p = { carpeta: slug, slug, nombre, resumen, fecha: Date.now() - dias * DIA, mensaje: 'Últimos retoques', fuera: false, privado: false, noAplica: [], captura: '', imagenes: [], og: null, git: { rama: 'main', sinGuardar: 0 }, pasos: {}, ...extra };
  PASOS.forEach((k, i) => { const e = estados[i]; p.pasos[k] = { estado: e, nota: k === 'demo' && e === H ? `ejemplo.dev/${slug}` : NOTA[k][e], avisos: [], url: null, posible: true }; });
  return repasar(p);
}
function repasar(p) {
  p.faltan = PASOS.filter((k) => p.pasos[k].estado === F);
  p.redactada = p.pasos.ficha.estado === H; p.gestionada = true;
  if (p.redactada && !fichas.has(p.carpeta)) fichas.set(p.carpeta, FICHAS[p.slug] ?? generica(p.nombre));
  if (p.pasos.capturas.estado === H) p.imagenes = [FICHAS[p.slug] ? `media/${p.slug}/vista.webp` : 'media/muestra/vista.webp'];
  return p;
}
const proyectos = [
  crear('Marea', 0.02, [F, F, F, F, F], 'La marea del día en tu cala, también sin cobertura.'),
  crear('Taller', 2, [H, H, F, F, F], 'Agenda de reparaciones para un taller de bicis.'),
  crear('Eco', 5, [F, N, F, F, F], 'Grabadora de voz para Windows que transcribe sin conexión.'),
  crear('Bitácora', 9, [F, H, H, H, H], 'Diario de a bordo con mapa y partes del tiempo.'),
  crear('Umbral', 14, [H, F, F, F, F], 'Simulador de luz natural para habitaciones.'),
  ...['Abaco', 'Brújula', 'Cantera', 'Dársena', 'Espiga', 'Fanal', 'Glaciar', 'Hangar', 'Istmo', 'Jarcia', 'Kiosco', 'Lienzo', 'Molino', 'Nómada', 'Olivar', 'Pértiga', 'Quilla', 'Rosca', 'Salina', 'Trama', 'Urdimbre', 'Vereda', 'Yunque', 'Zaguán']
    .map((n, i) => crear(n, 20 + i * 9, [H, i % 7 === 3 ? N : H, H, H, H], 'Proyecto de ejemplo, ya publicado.')),
];

const eventos = new EventTarget();
const emite = (tipo, datos) => eventos.dispatchEvent(new MessageEvent(tipo, { data: JSON.stringify(datos) }));
const busca = (c) => { const p = proyectos.find((x) => x.carpeta === c); if (!p) throw new Error('Ese proyecto no está en la demo.'); return p; };
let trabajo = null, parado = false;
const GUION = {
  repo: (p) => ['git init', 'Busca claves y archivos demasiado grandes', 'Guarda los archivos en un commit', `Crea ejemplo/${p.slug}, público, y sube el código`],
  demo: (p) => ['npm run build', '18 archivos preparados para Cloudflare', 'wrangler deploy', `Espera a que responda ejemplo.dev/${p.slug}`, 'La demo responde'],
  capturas: () => ['Abre la demo en Chrome', 'Escritorio, primera pantalla', 'Escritorio, al 38 % de la página', 'Móvil', 'Imagen para compartir'],
  ficha: (p) => ['Claude está leyendo el proyecto', `«${p.nombre}»: ${(FICHAS[p.slug] ?? generica(p.nombre)).sub}`],
  tarjeta: () => ['Pone el portfolio al día', 'Tarjeta colocada en la portada', 'Sube el portfolio: Vercel lo publica solo', 'Publicada'],
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function correr(p, lista) {
  for (const [i, paso] of lista.entries()) {
    Object.assign(trabajo.pasos[i], { estado: 'en marcha', inicio: Date.now() }); emite('trabajo', trabajo);
    for (const texto of GUION[paso](p)) {
      await espera(paso === 'ficha' ? 1500 : 620);
      if (parado) { Object.assign(trabajo, { estado: 'parado', fin: Date.now(), error: 'Parado por ti. Lo que ya estaba hecho se queda hecho.' }); emite('trabajo', trabajo); return; }
      const l = { t: Date.now(), paso, texto }; trabajo.lineas.push(l); emite('linea', l);
    }
    await espera(500);
    p.pasos[paso] = { ...p.pasos[paso], estado: H, nota: paso === 'demo' ? `ejemplo.dev/${p.slug}` : NOTA[paso].hecho };
    repasar(p);
    trabajo.pasos[i].estado = 'hecho'; emite('proyecto', p); emite('trabajo', trabajo);
  }
  Object.assign(trabajo, { estado: 'hecho', fin: Date.now() }); emite('trabajo', trabajo);
}

const api = {
  '/api/estado': () => ({ revision: { proyectos, cuando: Date.now(), avisoGithub: null }, trabajo: null, cuenta: 'ejemplo', dominio: 'https://ejemplo.dev' }),
  '/api/revisar': async () => { await espera(1400); return { proyectos, cuando: Date.now(), avisoGithub: null }; },
  '/api/publicar': ({ carpeta, pasos }) => {
    if (trabajo?.estado === 'en marcha') throw new Error(`Se está publicando ${trabajo.nombre}. Espera a que termine.`);
    const p = busca(carpeta), lista = PASOS.filter((k) => (pasos ?? p.faltan).includes(k));
    parado = false; trabajo = { carpeta, nombre: p.nombre, estado: 'en marcha', inicio: Date.now(), fin: null, error: null, lineas: [], pasos: lista.map((paso) => ({ paso, estado: 'espera' })) };
    correr(p, lista); return trabajo;
  },
  '/api/parar': () => { parado = true; return {}; },
  '/api/proyecto': ({ carpeta, cambios }) => {
    const p = Object.assign(busca(carpeta), cambios);
    for (const k of PASOS) if (p.noAplica.includes(k) && p.pasos[k].estado === F) p.pasos[k] = { ...p.pasos[k], estado: N, nota: 'No aplica', antes: p.pasos[k].nota }; else if (!p.noAplica.includes(k) && p.pasos[k].antes) p.pasos[k] = { ...p.pasos[k], estado: F, nota: p.pasos[k].antes, antes: undefined };
    return repasar(p);
  },
  '/api/ficha': ({ carpeta, ficha }) => { fichas.set(carpeta, ficha); return { ficha, proyecto: Object.assign(busca(carpeta), { redactada: true }) }; },
};
const copia = (v) => JSON.parse(JSON.stringify(v));

window.publicadorDemo = {
  eventos,
  async pide(ruta, cuerpo) {
    const u = new URL(ruta, location.href);
    if (!cuerpo && u.pathname.endsWith('/api/ficha')) return copia(fichas.get(u.searchParams.get('carpeta')) ?? null);
    return copia(await api[ruta](cuerpo ?? {}));
  },
  previa(p) {
    const base = new URL('.', location.href).href, d = dibujar({ slug: p.slug, ficha: { ...fichas.get(p.carpeta), seccion: 'productos' }, imagenes: p.imagenes.map((i) => base + i), demo: 'https://ejemplo.dev/', repo: 'https://ejemplo.dev/' });
    return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Vista previa</title><link rel="stylesheet" href="/styles.css"><style>${CSS_TARJETAS} html,body{background:#fff;overflow:hidden} .pareja-pc{margin:0} .hidden-element{opacity:1!important;transform:none!important} a{pointer-events:none}</style><main>${agrupar([d])}</main></html>`;
  },
};
