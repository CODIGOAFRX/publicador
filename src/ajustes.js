// Ajustes del panel: dónde están los proyectos y qué ha decidido Pedro sobre cada uno.
// Se guardan en datos/ajustes.json, fuera de Git. PUBLICADOR_DATOS cambia la carpeta (lo usan los tests).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const RAIZ_APP = resolve(import.meta.dirname, '..');
export const DATOS = process.env.PUBLICADOR_DATOS ? resolve(process.env.PUBLICADOR_DATOS) : join(RAIZ_APP, 'datos');
export const PASOS = ['repo', 'demo', 'capturas', 'ficha', 'tarjeta'];

const GH = 'C:\\Program Files\\GitHub CLI\\gh.exe';
const DE_FABRICA = {
  raiz: resolve(RAIZ_APP, '..'),
  portfolio: resolve(RAIZ_APP, '..', 'portfolio'),
  cuenta: 'CODIGOAFRX',
  dominio: 'https://www.pedrogomez.dev',
  // Programas externos. Los tests los sustituyen por dobles que no salen a internet.
  programas: {
    git: ['git'],
    gh: [existsSync(GH) ? GH : 'gh'],
    npm: ['cmd.exe', '/d', '/c', 'npm'],
    wrangler: ['cmd.exe', '/d', '/c', 'npx', '--yes', 'wrangler'],
    claude: ['cmd.exe', '/d', '/c', 'npx', '-y', '@anthropic-ai/claude-code@latest'],
  },
  proyectos: {},
};

export function leerJson(ruta, porDefecto) {
  try { return JSON.parse(readFileSync(ruta, 'utf8')); } catch { return porDefecto; }
}

// Escribe en un temporal y renombra: un corte a mitad no deja el archivo roto.
export function guardarJson(ruta, valor) {
  mkdirSync(resolve(ruta, '..'), { recursive: true });
  writeFileSync(`${ruta}.tmp`, JSON.stringify(valor, null, 2));
  renameSync(`${ruta}.tmp`, ruta);
}

const RUTA = join(DATOS, 'ajustes.json');
export function ajustes() {
  const propios = leerJson(RUTA, {});
  return { ...DE_FABRICA, ...propios, programas: { ...DE_FABRICA.programas, ...propios.programas } };
}

export function cambiarProyecto(carpeta, cambios) {
  const propios = leerJson(RUTA, {});
  propios.proyectos ??= {};
  propios.proyectos[carpeta] = { ...propios.proyectos[carpeta], ...cambios };
  guardarJson(RUTA, propios);
  return propios.proyectos[carpeta];
}

export const rutaFicha = (slug) => join(DATOS, 'fichas', `${slug}.json`);
export const leerFicha = (slug) => leerJson(rutaFicha(slug), null);
export const guardarFicha = (slug, ficha) => guardarJson(rutaFicha(slug), ficha);
