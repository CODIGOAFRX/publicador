// Los cinco pasos de una publicación. Cada uno recibe { p, linea, senal } y falla con un mensaje que dice qué hacer.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative } from 'node:path';
import { ajustes, cambiarProyecto, DATOS, guardarFicha, leerFicha } from './ajustes.js';
import { convertirImagenes, fotografiarWeb } from './capturas.js';
import { redactar } from './ficha.js';
import { orden } from './ordenes.js';
import { repoDeUrl } from './enlaces.js';
import { buscarWorker, imagenesDelPortfolio, mirarWeb, olvidar, webLocal } from './revisar.js';
import { colocar, dibujar, leerZonas, ponerEstilos, subirVersion } from './tarjeta.js';

const MB = 1024 * 1024;
const git = (cwd, args, o = {}) => orden('git', args, { cwd, ...o }).then((r) => r.salida.trim());
const pausa = (ms, senal) => new Promise((bien, mal) => {
  const t = setTimeout(bien, ms);
  senal?.addEventListener('abort', () => { clearTimeout(t); mal(new Error('Parado.')); }, { once: true });
});

// ---------------------------------------------------------------- Repo

const NOMBRE_DELICADO = /(^|\/)(\.env(?!\.example|\.sample|\.ejemplo)[^/]*|\.dev\.vars|id_(rsa|ed25519)|credentials\.json|[^/]*\.(pem|p12|pfx|key)|[^/]*\.local\.json)$/i;
const CLAVE = 'sk-ant-[A-Za-z0-9_-]{20}|gh[pousr]_[A-Za-z0-9]{30}|github_pat_[A-Za-z0-9_]{30}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[A-Za-z0-9-]{12}|sk_live_[A-Za-z0-9]{16}|GOCSPX-[A-Za-z0-9_-]{20}|-----BEGIN [A-Z ]*PRIVATE KEY-----';

/** Lo que no debería acabar en GitHub. Devuelve una lista de motivos. */
export async function riesgos(ruta) {
  const lista = (await git(ruta, ['ls-files', '-co', '--exclude-standard', '-z'])).split('\0').filter(Boolean);
  const malos = [], busca = new RegExp(CLAVE);
  for (const f of lista) {
    let tamano;
    try { tamano = statSync(join(ruta, f)).size; } catch { continue; }
    if (NOMBRE_DELICADO.test(f)) malos.push(`${f} puede llevar claves`);
    else if (tamano > 95 * MB) malos.push(`${f} pesa ${Math.round(tamano / MB)} MB y GitHub no lo admite`);
    else if (tamano < 2 * MB && busca.test(readFileSync(join(ruta, f), 'latin1'))) malos.push(`${f} contiene algo que parece una clave`);
  }
  // Una clave borrada sigue en el historial y se publicaría igual.
  const viejos = await git(ruta, ['log', '--all', '-E', `-G${CLAVE}`, '--format=%h', '-n', '5'], { tolera: true });
  if (viejos && !malos.length) malos.push(`el historial tiene algo que parece una clave (commit ${viejos.split('\n').join(', ')})`);
  return malos;
}

async function repo({ p, ruta, linea, senal }) {
  const { cuenta } = ajustes();
  const remoto = existsSync(join(ruta, '.git')) ? await git(ruta, ['remote', 'get-url', 'origin'], { tolera: true }) : '';
  if (remoto) {
    linea('Sube los commits pendientes');
    await orden('git', ['push', '-u', 'origin', 'HEAD'], { cwd: ruta, linea, senal, limite: 10 * 60_000 });
    return;
  }
  const nombre = p.carpeta.normalize('NFD').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  const ocupado = await orden('gh', ['repo', 'view', `${cuenta}/${nombre}`, '--json', 'name'], { tolera: true });
  if (ocupado.codigo === 0) throw new Error(`Ya existe ${cuenta}/${nombre} en GitHub. Enlázalo a esta carpeta con «git remote add origin» o cámbiale el nombre.`);
  if (!existsSync(join(ruta, '.git'))) { linea('git init'); await git(ruta, ['init', '-b', 'main']); }
  if (!existsSync(join(ruta, '.gitignore'))) {
    linea('Crea un .gitignore básico');
    writeFileSync(join(ruta, '.gitignore'), 'node_modules/\ndist/\nbuild/\ntarget/\n.wrangler/\n.env*\n!.env.example\n.dev.vars\n*.log\n.claude/settings.local.json\n');
  }
  linea('Busca claves y archivos demasiado grandes');
  const malos = await riesgos(ruta);
  if (malos.length) throw new Error(`No subo nada: ${malos.slice(0, 4).join('; ')}${malos.length > 4 ? ` y ${malos.length - 4} más` : ''}. Añádelo a .gitignore o quítalo, y vuelve a publicar.`);
  await git(ruta, ['add', '-A']);
  if (await git(ruta, ['status', '--porcelain'])) { linea('Guarda los archivos en un commit'); await git(ruta, ['commit', '-m', `${p.nombre}: primera publicación`]); }
  linea(`Crea ${cuenta}/${nombre}, ${p.privado ? 'privado' : 'público'}, y sube el código`);
  await orden('gh', ['repo', 'create', `${cuenta}/${nombre}`, p.privado ? '--private' : '--public', '--source', '.', '--remote', 'origin', '--push'], { cwd: ruta, linea, senal, limite: 10 * 60_000 });
}

// ---------------------------------------------------------------- Demo

const paquete = (ruta) => { try { return JSON.parse(readFileSync(join(ruta, 'package.json'), 'utf8')); } catch { return {}; } };

async function preparar(ruta, { linea, senal }) {
  const { dependencies = {}, devDependencies = {} } = paquete(ruta);
  if (Object.keys({ ...dependencies, ...devDependencies }).length && !existsSync(join(ruta, 'node_modules'))) {
    linea('Instala las dependencias');
    await orden('npm', ['install', '--no-audit', '--no-fund'], { cwd: ruta, linea, senal, limite: 10 * 60_000 });
  }
}

const SOBRA = /^(\..*|node_modules|src|tests?|docs|captures|capturas|mediciones|original|scripts|tools|qa|.*\.(md|zip|map|mjs|cmd|bat|ps1|log)|package(-lock)?\.json|tsconfig.*)$/i;

/** Monta un Worker de solo archivos para un proyecto que no tiene el suyo. */
function montarEstatico(p, local, linea) {
  const base = join(DATOS, 'demos', p.slug), destino = join(base, 'sitio', 'proyecto', p.slug), esRaiz = local.carpeta === join(ajustes().raiz, p.carpeta);
  rmSync(base, { recursive: true, force: true }); // Copia propia del panel: se rehace en cada despliegue.
  mkdirSync(destino, { recursive: true });
  let archivos = 0;
  cpSync(local.carpeta, destino, { recursive: true, filter: (f) => {
    const dentro = relative(local.carpeta, f);
    if (!dentro) return true;
    if (basename(f).startsWith('.') || basename(f) === 'node_modules' || (esRaiz && !/[\\/]/.test(dentro) && SOBRA.test(dentro))) return false;
    const s = statSync(f);
    if (s.isFile()) {
      archivos++;
      if (s.size > 25 * MB) throw new Error(`${dentro} pesa ${Math.round(s.size / MB)} MB y Cloudflare admite 25 MB por archivo.`);
      if (NOMBRE_DELICADO.test(dentro.replaceAll('\\', '/'))) throw new Error(`No despliego: ${dentro} puede llevar claves.`);
    }
    return true;
  } });
  if (local.entrada) renameSync(join(destino, local.entrada), join(destino, 'index.html'));
  const html = readFileSync(join(destino, 'index.html'), 'utf8');
  // Sólo archivos: un <a> que lleva a la portada del dominio es un enlace normal.
  const absoluta = /(?:\ssrc|<link\b[^>]*\shref)=["'](\/(?!\/|proyecto\/)[^"']+)/.exec(html)?.[1];
  if (absoluta) throw new Error(`La web pide «${absoluta}» desde la raíz del dominio y en /proyecto/${p.slug}/ no lo encontraría. Usa rutas relativas (en Vite, base: './').`);
  const rutas = ['pedrogomez.dev', 'www.pedrogomez.dev'].flatMap((h) => ['', '/*'].map((f) => ({ pattern: `${h}/proyecto/${p.slug}${f}`, zone_name: 'pedrogomez.dev' })));
  writeFileSync(join(base, 'wrangler.json'), JSON.stringify({ name: p.slug.toLowerCase(), compatibility_date: '2026-11-02', workers_dev: true, assets: { directory: './sitio', html_handling: 'auto-trailing-slash', not_found_handling: 'none' }, routes: rutas }, null, 2));
  linea(`${archivos === 1 ? '1 archivo preparado' : `${archivos} archivos preparados`} para Cloudflare`);
  return base;
}

async function demo({ p, ruta, linea, senal }) {
  const { dominio, raiz } = ajustes();
  const worker = buscarWorker(ruta);
  let url = worker?.url;
  if (worker) {
    const sitio = existsSync(join(worker.carpeta, 'package.json')) ? worker.carpeta : ruta;
    await preparar(sitio, { linea, senal });
    const { scripts = {} } = paquete(sitio);
    if (scripts.deploy) { linea('npm run deploy'); await orden('npm', ['run', 'deploy'], { cwd: sitio, linea, senal, limite: 15 * 60_000 }); }
    else {
      if (scripts.build) { linea('npm run build'); await orden('npm', ['run', 'build'], { cwd: sitio, linea, senal, limite: 10 * 60_000 }); }
      linea('wrangler deploy');
      await orden('wrangler', ['deploy'], { cwd: worker.carpeta, linea, senal, limite: 10 * 60_000 });
    }
    if (!url) throw new Error('Desplegado, pero su wrangler no tiene ninguna ruta en pedrogomez.dev. Añádela en «routes».');
  } else {
    const local = webLocal(ruta);
    if (!local) throw new Error('No tiene una web que desplegar.');
    url = `${dominio}/proyecto/${p.slug}/`;
    const mia = existsSync(join(DATOS, 'demos', p.slug)) || ajustes().proyectos[p.carpeta]?.demo === url;
    if (!mia && (await mirarWeb(url, { fresco: true })).viva) throw new Error(`En ${url} ya hay otra web. Cambia la dirección de este proyecto.`);
    if (local.construir) { await preparar(ruta, { linea, senal }); linea('npm run build'); await orden('npm', ['run', 'build'], { cwd: ruta, linea, senal, limite: 10 * 60_000 }); }
    // Hay proyectos que compilan sobre su propio index.html, sin carpeta dist.
    if (local.construir && !existsSync(join(local.carpeta, 'index.html')) && existsSync(join(ruta, 'index.html'))) local.carpeta = ruta;
    if (!existsSync(join(local.carpeta, local.entrada ?? 'index.html'))) throw new Error(`La compilación no ha dejado un index.html en ${relative(raiz, local.carpeta)}.`);
    const base = montarEstatico(p, local, linea);
    linea('wrangler deploy');
    await orden('wrangler', ['deploy'], { cwd: base, linea, senal, limite: 10 * 60_000 });
    cambiarProyecto(p.carpeta, { demo: url });
  }
  linea(`Espera a que responda ${url}`);
  // Una ruta nueva tarda en llegar a todos los servidores de Cloudflare: una sola respuesta buena no basta.
  for (let i = 0, buenas = 0; i < 40; i++) {
    buenas = (await mirarWeb(url, { fresco: true })).viva ? buenas + 1 : 0;
    if (buenas === 3) { linea('La demo responde'); return; }
    await pausa(buenas ? 700 : 3000, senal);
  }
  throw new Error(`Desplegada, pero ${url} no responde todavía. Espera un minuto y vuelve a publicar.`);
}

// ---------------------------------------------------------------- Capturas

const TIPO = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
function imagenesLocales(ruta) {
  const sitios = ['captures', 'capturas', 'docs', 'docs/capturas', 'docs/media', 'media', 'assets', ''].map((d) => join(ruta, d)).filter((d) => existsSync(d));
  for (const d of sitios) {
    const buenas = readdirSync(d).filter((f) => TIPO[extname(f).toLowerCase()] && !/icon|logo|favicon|^og\./i.test(f) && statSync(join(d, f)).size > 25_000);
    if (buenas.length) return buenas.slice(0, 3).map((f) => ({ nombre: f, tipo: TIPO[extname(f).toLowerCase()], datos: readFileSync(join(d, f)) }));
  }
  return [];
}

async function capturas({ p, ruta, linea, senal }) {
  const { portfolio } = ajustes();
  // Hay páginas cuya primera pantalla es una presentación: se puede fotografiar otra ruta, por ejemplo «demo/».
  const url = p.pasos.demo.url && new URL(p.captura || '', p.pasos.demo.url).href;
  let fotos;
  if (url) { linea(`Abre ${url} en Chrome`); fotos = await fotografiarWeb(url, { dice: linea, senal }); }
  else {
    const locales = imagenesLocales(ruta);
    if (!locales.length) throw new Error('No hay demo ni imágenes que usar. Deja una captura en la carpeta «docs» del proyecto y vuelve a publicar.');
    fotos = await convertirImagenes(locales, { dice: linea });
  }
  const destino = join(portfolio, 'media', p.slug);
  mkdirSync(destino, { recursive: true });
  // Un color liso pesa muy poco: es una página que no ha llegado a dibujarse.
  if (fotos[0].datos.length < 6000) throw new Error('La captura ha salido vacía. Comprueba que la demo se ve bien y repite el paso.');
  for (const f of fotos) writeFileSync(join(destino, f.nombre), f.datos);
  linea(`${fotos.length} imágenes en media/${p.slug}`);
}

// ---------------------------------------------------------------- Ficha

async function ficha({ p, ruta, linea, senal }) {
  const f = await redactar(p, { ruta, linea, senal });
  guardarFicha(p.slug, f);
  linea(`«${f.titulo}»: ${f.sub}`);
}

// ---------------------------------------------------------------- Tarjeta

async function repoPublico(ruta) {
  const remoto = existsSync(join(ruta, '.git')) ? await git(ruta, ['remote', 'get-url', 'origin'], { tolera: true }) : '';
  if (!remoto) return null;
  const nombre = `${ajustes().cuenta}/${repoDeUrl(remoto)}`;
  const r = await orden('gh', ['repo', 'view', nombre, '--json', 'visibility,url,description,homepageUrl'], { tolera: true });
  return r.codigo === 0 ? { nombre, ...JSON.parse(r.salida) } : null;
}

export const datosTarjeta = (p) => ({ slug: p.slug, ficha: leerFicha(p.slug), imagenes: imagenesDelPortfolio(ajustes().portfolio, p.slug), demo: p.pasos.demo.url, repo: p.privado ? null : p.pasos.repo.url });

async function tarjeta({ p, ruta, linea, senal }) {
  const { portfolio, dominio } = ajustes();
  const mia = leerFicha(p.slug);
  if (!mia) throw new Error('Falta la ficha: redáctala antes de crear la tarjeta.');
  const suyos = ['index.html', 'styles.css', `media/${p.slug}`];
  const rama = await git(portfolio, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (rama !== 'main') throw new Error(`El portfolio está en la rama «${rama}». Vuelve a main para publicar.`);
  if (await git(portfolio, ['status', '--porcelain', '--', 'index.html', 'styles.css'])) throw new Error('El portfolio tiene cambios sin guardar en index.html o styles.css. Guárdalos o descártalos: no los mezclo con los míos.');
  linea('Pone el portfolio al día');
  await orden('git', ['pull', '--ff-only'], { cwd: portfolio, senal, limite: 120_000 });
  if (Number(await git(portfolio, ['rev-list', '--count', '@{u}..HEAD']))) throw new Error('El portfolio tiene commits sin subir. Súbelos tú primero: publicarían algo más que esta tarjeta.');

  const enGithub = await repoPublico(ruta);
  const rutaHtml = join(portfolio, 'index.html'), rutaCss = join(portfolio, 'styles.css');
  const antes = { html: readFileSync(rutaHtml, 'utf8'), css: readFileSync(rutaCss, 'utf8') };
  const zonas = leerZonas(antes.html), destino = mia.seccion === 'juegos' ? 'juegos' : 'productos';
  const ya = Object.values(zonas).some((z) => z.has(p.slug));
  if (!ya && antes.html.includes(`id="${p.slug}"`)) throw new Error('Ese proyecto ya tiene una tarjeta hecha a mano. No la toco.');
  const nueva = dibujar({ slug: p.slug, ficha: mia, imagenes: imagenesDelPortfolio(portfolio, p.slug), demo: p.pasos.demo.url, repo: enGithub?.visibility === 'PUBLIC' ? enGithub.url : null });
  for (const [nombre, zona] of Object.entries(zonas)) if (nombre !== destino) zona.delete(p.slug); // Si cambia de sección, se muda.
  zonas[destino] = zonas[destino].has(p.slug) ? zonas[destino].set(p.slug, nueva) : new Map([[p.slug, nueva], ...zonas[destino]]);
  const sello = `${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}-${p.slug}`;
  try {
    writeFileSync(rutaHtml, subirVersion(colocar(antes.html, zonas), sello));
    writeFileSync(rutaCss, ponerEstilos(antes.css));
    linea('Tarjeta colocada en la portada');
    await git(portfolio, ['add', '--', ...suyos.filter((s) => existsSync(join(portfolio, s)))]);
    await git(portfolio, ['commit', '-m', `${ya ? 'Actualiza' : 'Publica'} ${mia.titulo} en la portada`, '--', ...suyos.filter((s) => existsSync(join(portfolio, s)))]);
  } catch (e) { // Nada a medias: la portada vuelve a como estaba.
    writeFileSync(rutaHtml, antes.html); writeFileSync(rutaCss, antes.css);
    await git(portfolio, ['reset', '-q', '--', 'index.html', 'styles.css'], { tolera: true });
    throw e;
  }
  linea('Sube el portfolio: Vercel lo publica solo');
  await orden('git', ['push', 'origin', 'main'], { cwd: portfolio, linea, senal, limite: 5 * 60_000 });
  if (enGithub && (!enGithub.description || !enGithub.homepageUrl)) {
    const cambios = [...(!enGithub.description && mia.repo ? ['--description', mia.repo] : []), ...(!enGithub.homepageUrl && p.pasos.demo.url ? ['--homepage', p.pasos.demo.url] : [])];
    if (cambios.length) { linea('Completa la descripción y el enlace en GitHub'); await orden('gh', ['repo', 'edit', enGithub.nombre, ...cambios], { senal, tolera: true }); }
  }
  linea('Espera a verla publicada');
  for (let i = 0; i < 36; i++) {
    const vivo = await fetch(`${dominio}/?publicador=${Date.now()}`, { signal: AbortSignal.timeout(9000) }).then((r) => r.text(), () => '');
    if (vivo.includes(sello)) { linea(`Publicada en ${dominio}/#${p.slug}`); return; }
    await pausa(5000, senal);
  }
  linea('Subida, pero Vercel aún no la enseña. Suele tardar uno o dos minutos.');
}

const HACE = { repo, demo, capturas, ficha, tarjeta };
export async function hacerPaso(paso, contexto) {
  await HACE[paso]({ ...contexto, ruta: join(ajustes().raiz, contexto.p.carpeta) });
  olvidar();
}
