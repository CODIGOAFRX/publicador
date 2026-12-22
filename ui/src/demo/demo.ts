// La demo: proyectos inventados y una publicación simulada. No sale nada de esta página.
import { arrancar } from '../app';
import { CLAVES, type Avisos, type Clave, type Estado, type Ficha, type Proyecto, type Puente, type Trabajo } from '../tipos';
import fichasDeMuestra from './fichas.json';
import previas from './previas.json';

const DIA = 864e5;
const H = 'hecho', F = 'falta', N = 'noaplica';
const NOTA: Record<Clave, Partial<Record<Estado, string>>> = {
  repo: { hecho: 'Público', falta: 'Sin Git ni repositorio' }, demo: { falta: 'Tiene una web sin desplegar', noaplica: 'No tiene una web que desplegar' },
  capturas: { hecho: '5 imágenes', falta: 'Ninguna en el portfolio' }, ficha: { hecho: 'Texto y 2 datos', falta: 'Sin textos' }, tarjeta: { hecho: 'En la portada', falta: 'No sale en el portfolio' },
};
const FICHAS = fichasDeMuestra as Record<string, Ficha>;
const generica = (n: string): Ficha => ({ ...FICHAS.muestra!, titulo: n });
const fichas = new Map<string, Ficha>();

function crear(nombre: string, dias: number, estados: Estado[], resumen: string): Proyecto {
  const slug = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
  const paso = (k: Clave) => { const e = estados[CLAVES.indexOf(k)] ?? F; return { estado: e, nota: k === 'demo' && e === H ? `ejemplo.dev/${slug}` : NOTA[k][e] ?? '', avisos: [], url: null }; };
  return repasar({ carpeta: slug, slug, nombre, resumen, fecha: Date.now() - dias * DIA, mensaje: 'Últimos retoques', fuera: false, privado: false, noAplica: [], captura: '', imagenes: [], git: { rama: 'main', sinGuardar: 0 }, faltan: [], redactada: false, gestionada: true,
    pasos: { repo: paso('repo'), demo: paso('demo'), capturas: paso('capturas'), ficha: paso('ficha'), tarjeta: paso('tarjeta') } });
}
function repasar(p: Proyecto): Proyecto {
  p.faltan = CLAVES.filter((k) => p.pasos[k].estado === F);
  p.redactada = p.pasos.ficha.estado === H;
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

const oyentes: { [K in keyof Avisos]?: (v: Avisos[K]) => void } = {};
const copia = <T>(v: T): T => structuredClone(v);
const busca = (c: string) => { const p = proyectos.find((x) => x.carpeta === c); if (!p) throw new Error('Ese proyecto no está en la demo.'); return p; };
let trabajo: Trabajo | null = null, parado = false;
const GUION: Record<Clave, (p: Proyecto) => string[]> = {
  repo: (p) => ['git init', 'Busca claves y archivos demasiado grandes', 'Guarda los archivos en un commit', `Crea ejemplo/${p.slug}, público, y sube el código`],
  demo: (p) => ['npm run build', '18 archivos preparados para Cloudflare', 'wrangler deploy', `Espera a que responda ejemplo.dev/${p.slug}`, 'La demo responde'],
  capturas: () => ['Abre la demo en Chrome', 'Escritorio, primera pantalla', 'Escritorio, al 38 % de la página', 'Móvil', 'Imagen para compartir'],
  ficha: (p) => ['Claude está leyendo el proyecto', `«${p.nombre}»: ${(FICHAS[p.slug] ?? generica(p.nombre)).sub}`],
  tarjeta: () => ['Pone el portfolio al día', 'Tarjeta colocada en la portada', 'Sube el portfolio', 'Publicada'],
};
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function correr(t: Trabajo, p: Proyecto) {
  const cuenta = () => oyentes.trabajo?.(copia(t));
  for (const paso of t.pasos) {
    paso.estado = 'en marcha'; cuenta();
    for (const texto of GUION[paso.paso](p)) {
      await espera(paso.paso === 'ficha' ? 1500 : 620);
      if (parado) { Object.assign(t, { estado: 'parado', fin: Date.now(), error: 'Parado por ti. Lo que ya estaba hecho se queda hecho.' }); cuenta(); return; }
      const l = { t: Date.now(), paso: paso.paso, texto }; t.lineas.push(l); oyentes.linea?.(l);
    }
    await espera(500);
    p.pasos[paso.paso] = { ...p.pasos[paso.paso], estado: H, nota: paso.paso === 'demo' ? `ejemplo.dev/${p.slug}` : NOTA[paso.paso].hecho ?? '' };
    repasar(p);
    paso.estado = 'hecho'; oyentes.proyecto?.(copia(p)); cuenta();
  }
  Object.assign(t, { estado: 'hecho', fin: Date.now() }); cuenta();
}

const nada = async () => { /* La demo no toca nada. */ };
const puente: Puente = {
  demo: true,
  estado: async () => ({ revision: copia({ proyectos, cuando: Date.now(), avisoGithub: null }), trabajo: null, version: 'demo', ajustes: { listo: true, raiz: 'C:\\proyectos', cuenta: 'ejemplo', portfolio: 'C:\\proyectos\\portfolio', dominio: 'https://ejemplo.dev', zona: 'ejemplo.dev', textos: 'claude' } }),
  revisar: async () => { await espera(900); return copia({ proyectos, cuando: Date.now(), avisoGithub: null }); },
  publicar: async (carpeta, pasos) => {
    if (trabajo?.estado === 'en marcha') throw new Error(`Se está publicando ${trabajo.nombre}. Espera a que termine.`);
    const p = busca(carpeta), lista = CLAVES.filter((k) => (pasos.length ? pasos : p.faltan).includes(k));
    parado = false;
    trabajo = { carpeta, nombre: p.nombre, estado: 'en marcha', inicio: Date.now(), fin: null, error: null, lineas: [], pasos: lista.map((paso) => ({ paso, estado: 'espera' })) };
    void correr(trabajo, p);
    return copia(trabajo);
  },
  parar: async () => { parado = true; },
  cambiarProyecto: async (carpeta, cambios) => {
    const p = Object.assign(busca(carpeta), cambios);
    for (const k of CLAVES) { const x = p.pasos[k]; if (p.noAplica.includes(k) && x.estado === F) p.pasos[k] = { ...x, estado: N, nota: 'No aplica' }; else if (!p.noAplica.includes(k) && x.nota === 'No aplica') p.pasos[k] = { ...x, estado: F, nota: NOTA[k].falta ?? '' }; }
    return copia(repasar(p));
  },
  leerFicha: async (c) => copia(fichas.get(c) ?? null),
  guardarFicha: async (c, ficha) => { fichas.set(c, ficha); return { ficha: copia(ficha), proyecto: copia(Object.assign(busca(c), { redactada: true })) }; },
  // Las tarjetas las ha dibujado de antemano el motor de verdad (scripts/muestras.mjs).
  previa: async (p) => ((previas as Record<string, string>)[p.slug] ?? previas.muestra).replaceAll('%BASE%', new URL('.', location.href).href.replace(/\/$/, '')),
  imagen: (r) => r,
  abrir: () => {},
  guardarAjustes: async (a) => a, entorno: async () => ({ git: '2', gh: '2', node: '26', navegador: true, github: 'ejemplo' }), cloudflare: async () => true, mirarPortfolio: async () => 'propio', conectar: nada, elegirCarpeta: async () => null,
  al: (tipo, fn) => { oyentes[tipo] = fn as never; },
};
void arrancar(puente);
