// Lanza programas externos y recoge su salida.
import { spawn, spawnSync } from 'node:child_process';
import { ajustes } from './ajustes.js';

const COLOR = /\x1b\[[0-9;?]*[A-Za-z]/g;

export class FalloOrden extends Error {
  constructor(mensaje, salida, codigo) { super(mensaje); this.salida = salida; this.codigo = codigo; }
}

/**
 * Ejecuta un programa de `ajustes.programas`. `linea` recibe cada línea según sale; `senal` permite pararlo.
 * Los argumentos van en lista: nunca se monta una orden con texto escrito por nadie.
 */
export function orden(programa, args, { cwd, linea, senal, entrada, limite = 120_000, tolera = false } = {}) {
  const [exe, ...previos] = ajustes().programas[programa];
  return new Promise((bien, mal) => {
    if (senal?.aborted) return mal(new FalloOrden('Parado.', '', null));
    const hijo = spawn(exe, [...previos, ...args], {
      cwd, windowsHide: true, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', GIT_TERMINAL_PROMPT: '0', CI: '1' },
    });
    let salida = '', errores = '', resto = '';
    const matar = () => {
      // En Windows, matar cmd.exe deja vivo a npm: se cierra el árbol que ha abierto este proceso.
      if (process.platform === 'win32' && hijo.pid) spawnSync('taskkill', ['/PID', String(hijo.pid), '/T', '/F'], { windowsHide: true });
      else hijo.kill();
    };
    const reloj = setTimeout(() => { matar(); mal(new FalloOrden(`${programa} no ha terminado a tiempo.`, salida + errores, null)); }, limite);
    senal?.addEventListener('abort', matar, { once: true });
    const recibe = (trozo) => {
      if (!linea) return;
      resto += trozo.replace(COLOR, '');
      const lineas = resto.split(/\r?\n|\r/);
      resto = lineas.pop();
      for (const l of lineas) if (l.trim()) linea(l.trimEnd());
    };
    hijo.stdout.setEncoding('utf8').on('data', (t) => { salida += t; recibe(t); });
    hijo.stderr.setEncoding('utf8').on('data', (t) => { errores += t; recibe(t); });
    hijo.on('error', (e) => { clearTimeout(reloj); mal(new FalloOrden(`No se puede abrir ${programa}: ${e.message}`, '', null)); });
    hijo.on('close', (codigo) => {
      clearTimeout(reloj);
      senal?.removeEventListener('abort', matar);
      if (linea && resto.trim()) linea(resto.trimEnd());
      if (senal?.aborted) return mal(new FalloOrden('Parado.', salida, codigo));
      if (codigo !== 0 && !tolera) {
        const ultima = (errores || salida).replace(COLOR, '').trim().split(/\r?\n/).slice(-3).join(' ');
        return mal(new FalloOrden(ultima || `${programa} ha fallado (código ${codigo}).`, salida + errores, codigo));
      }
      bien({ codigo, salida: salida.replace(COLOR, ''), errores });
    });
    hijo.stdin.on('error', () => {});
    hijo.stdin.end(entrada ?? '');
  });
}

/** Aplica `fn` a cada elemento con un máximo de `tope` a la vez. */
export async function enTandas(lista, tope, fn) {
  const salida = new Array(lista.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(tope, lista.length) }, async () => {
    while (i < lista.length) { const n = i++; salida[n] = await fn(lista[n], n); }
  }));
  return salida;
}
