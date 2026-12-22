export const $ = <T extends Element = HTMLElement>(s: string, d: ParentNode = document): T => { const e = d.querySelector<T>(s); if (!e) throw new Error(`Falta ${s}`); return e; };
export const quiza = <T extends Element = HTMLElement>(s: string, d: ParentNode = document): T | null => d.querySelector<T>(s);

type Hijo = Node | string | null | undefined | false;
type Atributos = Record<string, string | number | boolean | null | undefined | ((e: never) => unknown)>;
/** h('p.clase', { attr }, hijos…): todo entra como texto, nunca como HTML. */
export function h(que: string, atributos: Atributos = {}, ...hijos: (Hijo | Hijo[])[]): HTMLElement {
  const [etiqueta = 'div', ...clases] = que.split('.'), e = document.createElement(etiqueta);
  if (clases.length) e.className = clases.join(' ');
  for (const [k, v] of Object.entries(atributos)) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'value') (e as HTMLInputElement).value = String(v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  e.append(...hijos.flat().filter((x): x is Node | string => x !== null && x !== undefined && x !== false));
  return e;
}
const TRAZOS = { hecho: 'm3 8.5 3.2 3.2L13 5', falta: 'M8 4v5M8 11.8v.2', medias: 'M4 8h8', noaplica: 'M5 11 11 5', marcha: 'M8 2a6 6 0 1 1-6 6', espera: 'M8 8h.01' };
export type Icono = keyof typeof TRAZOS;
export function icono(nombre: Icono): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', TRAZOS[nombre]); s.append(p);
  return s;
}
export const mensaje = (e: unknown): string => (typeof e === 'string' ? e : e instanceof Error ? e.message : ((e as { error?: string } | null)?.error ?? 'Ha fallado algo y no sé qué.'));
