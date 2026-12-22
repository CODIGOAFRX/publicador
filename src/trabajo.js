// Una publicación cada vez: encadena los pasos y va contando lo que pasa.
import { PASOS } from './ajustes.js';
import { hacerPaso } from './pasos.js';
import { revisarProyecto } from './revisar.js';

const oyentes = new Set();
let actual = null, freno = null;
export const trabajo = () => actual;
export const escuchar = (fn) => { oyentes.add(fn); return () => oyentes.delete(fn); };
const avisa = (tipo, datos) => { for (const fn of oyentes) fn(tipo, datos); };

export async function publicar(carpeta, pedidos) {
  if (actual?.estado === 'en marcha') throw new Error(`Se está publicando ${actual.nombre}. Espera a que termine.`);
  freno = new AbortController();
  actual = { carpeta, nombre: carpeta, estado: 'en marcha', inicio: Date.now(), fin: null, error: null, pasos: [], lineas: [] };
  try {
    let p = await revisarProyecto(carpeta);
    const lista = PASOS.filter((x) => (pedidos?.length ? pedidos : p.faltan).includes(x));
    if (!lista.length) throw new Error('No le falta ningún paso.');
    if (!p.gestionada && lista.some((x) => x === 'capturas' || x === 'ficha' || x === 'tarjeta')) throw new Error('Su tarjeta está hecha a mano: el panel no la cambia.');
    Object.assign(actual, { nombre: p.nombre, pasos: lista.map((paso) => ({ paso, estado: 'espera' })) });
    avisa('trabajo', actual);
    correr(p, lista);
    return actual;
  } catch (e) { actual = null; throw e; }
}

async function correr(p, lista) {
  const linea = (texto, paso) => { const l = { t: Date.now(), paso, texto: String(texto).slice(0, 400) }; actual.lineas.push(l); if (actual.lineas.length > 600) actual.lineas.shift(); avisa('linea', l); };
  try {
    for (const [i, paso] of lista.entries()) {
      Object.assign(actual.pasos[i], { estado: 'en marcha', inicio: Date.now() });
      avisa('trabajo', actual);
      try {
        await hacerPaso(paso, { p, senal: freno.signal, linea: (t) => linea(t, paso) });
      } catch (e) { Object.assign(actual.pasos[i], { estado: 'fallo', fin: Date.now() }); throw e; }
      Object.assign(actual.pasos[i], { estado: 'hecho', fin: Date.now() });
      p = await revisarProyecto(p.carpeta); // Cada paso parte de lo que hay de verdad, no de lo que se supone.
      avisa('proyecto', p);
      avisa('trabajo', actual);
    }
    actual.estado = 'hecho';
  } catch (e) {
    actual.estado = freno.signal.aborted ? 'parado' : 'fallo';
    actual.error = freno.signal.aborted ? 'Parado por ti. Lo que ya estaba hecho se queda hecho.' : e.message;
    linea(actual.error, 'error');
  }
  actual.fin = Date.now();
  avisa('trabajo', actual);
  revisarProyecto(p.carpeta).then((x) => avisa('proyecto', x), () => {});
}

export function parar() { if (actual?.estado === 'en marcha') freno.abort(); }
