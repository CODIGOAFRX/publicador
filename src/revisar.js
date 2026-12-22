// Averigua en qué punto está cada proyecto mirando Git, GitHub, la web publicada y el portfolio.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ajustes, leerFicha, PASOS } from './ajustes.js';
import { enTandas, orden } from './ordenes.js';
import { enZona } from './tarjeta.js';
import { repoDeUrl, slugDeUrl } from './enlaces.js';
import { aTexto, buscarTarjeta, leerPortada } from './portada.js';

const VIGENCIA = 5 * 60_000;
const memoria = { github: null, webs: new Map() };
export const olvidar = () => { memoria.github = null; memoria.webs.clear(); };

const lee = (ruta) => { try { return readFileSync(ruta, 'utf8'); } catch { return ''; } };
const esCarpeta = (ruta) => { try { return statSync(ruta).isDirectory(); } catch { return false; } };

async function repos() {
  if (memoria.github && Date.now() - memoria.github.cuando < VIGENCIA) return memoria.github;
  const campos = 'name,visibility,description,homepageUrl,url';
  try {
    const { salida } = await orden('gh', ['repo', 'list', ajustes().cuenta, '--limit', '300', '--json', campos], { limite: 25_000 });
    memoria.github = { cuando: Date.now(), error: null, lista: new Map(JSON.parse(salida).map((r) => [r.name.toLowerCase(), r])) };
    return memoria.github;
  } catch (e) {
    return { error: e.message, lista: new Map() }; // Sin guardar: a la siguiente se vuelve a preguntar.
  }
}

export async function mirarWeb(url, { fresco = false } = {}) {
  const guardada = memoria.webs.get(url);
  if (!fresco && guardada && Date.now() - guardada.cuando < VIGENCIA) return guardada;
  let r;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { accept: 'text/html' } });
    const html = res.ok && /html/.test(res.headers.get('content-type') ?? '') ? await res.text() : '';
    const og = /<meta[^>]+property=["']og:image["'][^>]*>/i.exec(html)?.[0];
    r = { viva: res.ok, codigo: res.status, og: /content=["']([^"']+)/i.exec(og ?? '')?.[1] ?? null };
  } catch { r = { viva: false, codigo: 0, og: null }; }
  r.cuando = Date.now();
  memoria.webs.set(url, r);
  return r;
}

async function mirarGit(ruta) {
  if (!existsSync(join(ruta, '.git'))) return { hay: false };
  const g = (...a) => orden('git', a, { cwd: ruta, tolera: true, limite: 15_000 }).then((r) => r.salida.trim(), () => '');
  const [estado, remoto, ultimo] = await Promise.all([
    g('status', '--porcelain=v2', '--branch'), g('remote', 'get-url', 'origin'), g('log', '-1', '--format=%ct%x09%s')]);
  const lineas = estado.split('\n');
  const [fecha, mensaje] = ultimo.split('\t');
  return {
    hay: true, remoto: remoto || null, commits: Boolean(ultimo),
    rama: /^# branch\.head (.+)/m.exec(estado)?.[1] ?? null, sigue: /^# branch\.upstream/m.test(estado),
    sinSubir: Number(/^# branch\.ab \+(\d+)/m.exec(estado)?.[1] ?? 0),
    sinGuardar: lineas.filter((l) => l && !l.startsWith('#')).length,
    fecha: fecha ? Number(fecha) * 1000 : null, mensaje: mensaje ?? null,
  };
}

/** Configuración del Worker, en la carpeta o un nivel por debajo. */
export function buscarWorker(ruta) {
  const sitios = [ruta, ...readdirSync(ruta).filter((d) => !/^(\.|node_modules|dist|build|target)/.test(d)).map((d) => join(ruta, d)).filter(esCarpeta)];
  for (const sitio of sitios) for (const f of ['wrangler.jsonc', 'wrangler.json', 'wrangler.toml']) {
    const texto = lee(join(sitio, f));
    if (!texto) continue;
    const patrones = [...texto.matchAll(/["']?pattern["']?\s*[:=]\s*["']([^"']+)["']/g)].map((m) => m[1].replace(/\*.*$/, ''));
    const patron = patrones.find((p) => p.startsWith('www.') && slugDeUrl(p)) ?? patrones[0] ?? null;
    return { carpeta: sitio, archivo: f, url: patron ? `https://${patron}`.replace(/([^/])$/, '$1/') : null };
  }
  return null;
}

/** Una web que se podría desplegar aunque el proyecto no tenga Worker. */
export function webLocal(ruta) {
  const paquete = JSON.parse(lee(join(ruta, 'package.json')) || '{}');
  for (const d of ['dist', 'web', 'public', 'site']) if (existsSync(join(ruta, d, 'index.html'))) return { carpeta: join(ruta, d), construir: d === 'dist' && Boolean(paquete.scripts?.build) };
  if (paquete.scripts?.build && existsSync(join(ruta, 'index.html'))) return { carpeta: join(ruta, 'dist'), construir: true };
  if (existsSync(join(ruta, 'index.html'))) return { carpeta: ruta, construir: false };
  const paginas = readdirSync(ruta).filter((f) => /\.html$/i.test(f));
  if (paginas.length === 1) return { carpeta: ruta, construir: false, entrada: paginas[0] };
  return null;
}

function presentacion(ruta) {
  const paquete = (() => { try { return JSON.parse(lee(join(ruta, 'package.json')) || '{}'); } catch { return {}; } })();
  const leeme = lee(join(ruta, 'README.md'));
  const titulo = /^#\s+(.+)$/m.exec(leeme)?.[1]?.replace(/[*_`]|<[^>]+>/g, '').trim();
  const parrafo = leeme.split(/\r?\n\s*\r?\n/).map((p) => p.trim()).find((p) => p && !/^(#|!|\[!|<|```|\||>|-|\*|\d)/.test(p));
  return { titulo, leeme: Boolean(leeme), resumen: paquete.description || (parrafo ? aTexto(parrafo.replace(/[*`_]|\]\([^)]*\)|\[/g, '')).slice(0, 220) : '') };
}

const ficheros = (dir, patron) => { try { return readdirSync(dir).filter((f) => patron.test(f)); } catch { return []; } };
const IMAGEN = /\.(webp|png|jpe?g|avif)$/i;

// Por nombre, «vista-2» iría antes que «vista»: la portada va primero y el móvil, al final.
const orden_ = (f) => (/^vista\./.test(f) ? 0 : /^vista-/.test(f) ? 1 : /^movil/.test(f) ? 3 : 2);
export function imagenesDelPortfolio(portfolio, slug) {
  return [[join(portfolio, 'media', slug), `/media/${slug}/`], [join(portfolio, 'proyecto', slug, 'media'), `/proyecto/${slug}/media/`]]
    .flatMap(([dir, web]) => ficheros(dir, IMAGEN).sort((a, b) => orden_(a) - orden_(b)).map((f) => web + f));
}

async function revisarUno(carpeta, comun) {
  const { conf, portada, github, zona } = comun;
  const ruta = join(conf.raiz, carpeta), suyo = conf.proyectos[carpeta] ?? {};
  const git = await mirarGit(ruta), worker = buscarWorker(ruta), dice = presentacion(ruta);
  const nombreRepo = git.remoto ? repoDeUrl(git.remoto) : null;
  const slugWorker = worker?.url ? slugDeUrl(worker.url) : null;
  let tarjeta = buscarTarjeta(portada, { repo: nombreRepo, slug: suyo.slug ?? slugWorker, carpeta });
  const slug = suyo.slug ?? slugWorker ?? tarjeta?.slugs[0] ?? carpeta.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  tarjeta ??= buscarTarjeta(portada, { slug, carpeta });
  const enGithub = nombreRepo ? github.lista.get(nombreRepo.toLowerCase()) : null;
  const ficha = leerFicha(slug);
  const pasos = {};

  // Repo
  const avisosRepo = [];
  if (git.sinGuardar) avisosRepo.push(git.sinGuardar === 1 ? '1 archivo con cambios sin guardar' : `${git.sinGuardar} archivos con cambios sin guardar`);
  if (!dice.leeme) avisosRepo.push('No tiene README');
  if (enGithub && !enGithub.description) avisosRepo.push('Sin descripción en GitHub');
  if (!git.remoto) pasos.repo = { estado: 'falta', nota: git.hay ? 'Tiene Git, pero no está en GitHub' : 'Sin Git ni repositorio' };
  else if (!github.error && !enGithub) pasos.repo = { estado: 'falta', nota: 'El repositorio al que apunta no está en tu cuenta' };
  else if (git.sinSubir || !git.sigue) pasos.repo = { estado: 'medias', nota: git.sinSubir === 1 ? '1 commit sin subir' : git.sinSubir ? `${git.sinSubir} commits sin subir` : `La rama ${git.rama} no está subida` };
  else pasos.repo = { estado: 'hecho', nota: enGithub ? (enGithub.visibility === 'PRIVATE' ? 'Privado' : 'Público') : 'En GitHub' };
  Object.assign(pasos.repo, { avisos: avisosRepo, url: enGithub?.url ?? null });

  // Demo
  const enPortfolio = portada.paginas.find((p) => p.toLowerCase() === slug.toLowerCase());
  const absoluta = (u) => (u?.startsWith('/') ? conf.dominio + u : u);
  const url = suyo.demo ?? worker?.url ?? absoluta(tarjeta?.web)
    ?? (portada.reescrituras.has(slug.toLowerCase()) || enPortfolio ? `${conf.dominio}/proyecto/${enPortfolio ?? slug}` : null)
    ?? (enGithub?.homepageUrl || null);
  const web = url ? await mirarWeb(url) : null;
  const local = !worker && !url ? webLocal(ruta) : null;
  pasos.demo = web?.viva ? { estado: 'hecho', nota: url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, ''), url }
    : url && (tarjeta || suyo.demo || web.codigo !== 404) ? { estado: 'medias', nota: web.codigo ? `La web responde ${web.codigo}` : 'La web no responde', url }
      : { estado: 'falta', nota: worker ? 'Listo para desplegar en Cloudflare' : local ? 'Tiene una web sin desplegar' : 'Sin web que desplegar', url: null };
  pasos.demo.posible = Boolean(worker || local || url);
  if (!pasos.demo.posible) pasos.demo = { estado: 'noaplica', nota: 'No tiene una web que desplegar', url: null, posible: false };

  // Capturas
  const imagenes = imagenesDelPortfolio(conf.portfolio, slug);
  const suyas = [...new Set([...imagenes, ...(tarjeta?.imagenes ?? [])])];
  pasos.capturas = suyas.length ? { estado: 'hecho', nota: suyas.length === 1 ? '1 imagen' : `${suyas.length} imágenes` }
    : tarjeta?.origen === 'portada' ? { estado: 'hecho', nota: 'La tarjeta lleva su propio dibujo' }
      : tarjeta ? { estado: 'noaplica', nota: '«Otros proyectos» va sin imágenes' } : { estado: 'falta', nota: 'Ninguna en el portfolio' };
  pasos.capturas.avisos = web?.viva && !web.og ? ['La demo no tiene imagen para compartir'] : [];

  // Ficha y tarjeta
  pasos.ficha = tarjeta?.textos.length ? { estado: 'hecho', nota: tarjeta.datos.length ? `Texto y ${tarjeta.datos.length} datos` : 'Texto en la tarjeta' }
    : ficha ? { estado: 'hecho', nota: 'Redactada, sin publicar' } : { estado: 'falta', nota: 'Sin textos' };
  pasos.tarjeta = tarjeta ? { estado: 'hecho', nota: tarjeta.origen === 'lista' ? 'En «Otros proyectos»' : tarjeta.juego ? 'En «Juegos»' : 'En la portada', url: tarjeta.id ? `${conf.dominio}/#${tarjeta.id}` : conf.dominio }
    : { estado: 'falta', nota: 'No sale en el portfolio' };

  for (const p of suyo.noAplica ?? []) if (pasos[p] && pasos[p].estado !== 'hecho') pasos[p] = { ...pasos[p], estado: 'noaplica', nota: 'No aplica' };
  const faltan = PASOS.filter((p) => pasos[p].estado === 'falta' || pasos[p].estado === 'medias');
  // Hay titulares con una letra dibujada («rnamentos»): si es un trozo del nombre de la carpeta, manda la carpeta.
  const titular = tarjeta?.titulo && tarjeta.titulo.length < 32 && !/^\d/.test(tarjeta.titulo) && !(carpeta.toLowerCase().endsWith(tarjeta.titulo.toLowerCase()) && carpeta.length > tarjeta.titulo.length) ? tarjeta.titulo : null;
  const nombre = ficha?.titulo ?? titular ?? (/^[a-z]/.test(carpeta) ? carpeta[0].toUpperCase() + carpeta.slice(1) : carpeta);
  return {
    carpeta, slug, nombre, resumen: enGithub?.description || dice.resumen || tarjeta?.textos[0] || '',
    fecha: git.fecha ?? statSync(ruta).mtimeMs, mensaje: git.mensaje, fuera: Boolean(suyo.fuera), privado: suyo.privado ?? enGithub?.visibility === 'PRIVATE',
    captura: suyo.captura ?? '', noAplica: suyo.noAplica ?? [], pasos, faltan, imagenes: suyas.filter((i) => !/og\./.test(i)).slice(0, 6), og: web?.og ? new URL(web.og, url).href : null,
    redactada: Boolean(ficha), gestionada: !tarjeta || zona.includes(tarjeta.id), git: { rama: git.rama, sinGuardar: git.sinGuardar ?? 0 },
  };
}

async function comun() {
  const conf = ajustes();
  return { conf, portada: leerPortada(conf.portfolio), zona: enZona(lee(join(conf.portfolio, 'index.html'))), github: await repos() };
}

export async function revisarTodo() {
  const c = await comun();
  const noSon = new Set([c.conf.portfolio.split(/[\\/]/).pop()]);
  const carpetas = readdirSync(c.conf.raiz).filter((d) => !d.startsWith('.') && !noSon.has(d) && esCarpeta(join(c.conf.raiz, d)));
  const proyectos = await enTandas(carpetas, 10, (d) => revisarUno(d, c));
  proyectos.sort((a, b) => b.fecha - a.fecha);
  return { cuando: Date.now(), avisoGithub: c.github.error, proyectos };
}

export async function revisarProyecto(carpeta) {
  const c = await comun();
  if (!readdirSync(c.conf.raiz).includes(carpeta)) throw new Error('Ese proyecto no está en la carpeta.');
  return revisarUno(carpeta, c);
}
