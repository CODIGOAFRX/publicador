// Lee las tarjetas que ya hay en el portfolio: las del HTML y las de la lista de script.js.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoDeUrl, slugDeUrl } from './enlaces.js';

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" };
export const aTexto = (html) => html.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&([a-z]+|#39);/g, (t, n) => ENTIDADES[n] ?? t).replace(/\s+/g, ' ').trim();
export const normaliza = (t) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');


// En los titulares, las etiquetas parten palabras («Saga<b>AF</b>»): se quitan sin dejar hueco.
const aTitular = (html) => aTexto(html.replace(/<br[^>]*>/g, ' ').replace(/<[^>]+>/g, '')).replace(/\s*\.$/, '');

function tarjeta({ id, titulo, textos, enlaces, imagenes, origen, datos, juego = false }) {
  return {
    id, titulo, origen, juego, textos, imagenes, datos,
    slugs: [...new Set(enlaces.map(slugDeUrl).filter(Boolean).map((s) => s.toLowerCase()))],
    repos: [...new Set(enlaces.filter((e) => !/\/(releases|blob|tree)\//.test(e)).map(repoDeUrl).filter(Boolean).map((s) => s.toLowerCase()))],
    web: enlaces.find((e) => !/github\.com/.test(e) && !/\.(exe|msi|mp4|pdf|zip)$/.test(e)) ?? null,
  };
}

export function leerPortada(portfolio) {
  const html = readFileSync(join(portfolio, 'index.html'), 'utf8');
  // Horizonte y AFR-MIND son secciones enteras, sin <article>: valen las que enlazan a un repositorio propio.
  const secciones = [...html.matchAll(/<section\b([^>]*\bid="[^"]+"[^>]*)>([\s\S]*?)<\/section>/g)]
    .filter((m) => !/<article\b/.test(m[2]) && /github\.com\/[^/"]+\/[^/"]+"/.test(m[2]));
  const tarjetas = [...html.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/g), ...secciones].map(([, atributos, cuerpo]) => tarjeta({
    origen: 'portada', juego: /\bclass="(gambit|polo)\b/.test(atributos),
    id: /\bid="([^"]+)"/.exec(atributos)?.[1] ?? null,
    titulo: aTitular(/<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/.exec(cuerpo)?.[1] ?? ''),
    textos: [...cuerpo.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => aTexto(m[1])).filter((t) => t.length > 40),
    datos: [...cuerpo.matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)].map((m) => [aTexto(m[1]), aTexto(m[2])]),
    enlaces: [...cuerpo.matchAll(/href="([^"]+)"/g)].map((m) => m[1]),
    imagenes: [...cuerpo.matchAll(/<img\b[^>]*src="([^"]+)"/g)].map((m) => m[1]),
  }));
  const guion = existsSync(join(portfolio, 'script.js')) ? readFileSync(join(portfolio, 'script.js'), 'utf8') : '';
  const lista = /const projects = \[([\s\S]*?)\n\s*\];/.exec(guion)?.[1] ?? '';
  for (const bloque of lista.split(/\n\s*\},?\s*\n/)) {
    const campo = (n) => new RegExp(`\\b${n}: '((?:[^'\\\\]|\\\\.)*)'`).exec(bloque)?.[1]?.replace(/\\'/g, "'") ?? null;
    if (!campo('name')) continue;
    tarjetas.push(tarjeta({
      origen: 'lista', id: null, titulo: campo('name'), textos: [campo('description'), campo('goal')].filter(Boolean),
      datos: campo('tech') ? [['Stack', campo('tech')]] : [], enlaces: [campo('href'), campo('codeHref')].filter(Boolean), imagenes: [],
    }));
  }
  const leer = (f) => { try { return JSON.parse(readFileSync(join(portfolio, f), 'utf8')); } catch { return {}; } };
  const reescrituras = new Set((leer('vercel.json').rewrites ?? []).filter((r) => /^https:/.test(r.destination)).map((r) => slugDeUrl(r.source)?.toLowerCase()).filter(Boolean));
  const paginas = existsSync(join(portfolio, 'proyecto')) ? readdirSync(join(portfolio, 'proyecto')) : [];
  return { tarjetas, reescrituras, paginas };
}

/** La tarjeta de un proyecto: primero por su repo, luego por su id y luego por su ruta. */
export function buscarTarjeta(portada, { repo, slug, carpeta }) {
  const r = repo?.toLowerCase(), s = slug?.toLowerCase(), c = normaliza(carpeta);
  return portada.tarjetas.find((t) => r && t.repos.includes(r))
    ?? portada.tarjetas.find((t) => t.id && (normaliza(t.id) === c || normaliza(t.id) === normaliza(slug ?? '')))
    ?? portada.tarjetas.find((t) => s && t.slugs.includes(s))
    ?? portada.tarjetas.find((t) => normaliza(t.titulo) === c)
    // «Biblioteca · Estación Diseño» es la carpeta bibliotecaAPI: vale una primera palabra larga.
    ?? portada.tarjetas.find((t) => { const p1 = normaliza(t.titulo.split(' ')[0]); return p1.length >= 8 && c.startsWith(p1); }) ?? null;
}
