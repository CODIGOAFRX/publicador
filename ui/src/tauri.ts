// El puente con el motor en Rust.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Puente } from './tipos';

export const puente: Puente = {
  demo: false,
  estado: () => invoke('estado'),
  revisar: (fresco) => invoke('revisar', { fresco }),
  publicar: (carpeta, pasos) => invoke('publicar', { carpeta, pasos }),
  parar: () => invoke('parar'),
  cambiarProyecto: (carpeta, cambios) => invoke('cambiar_proyecto', { carpeta, cambios }),
  leerFicha: (carpeta) => invoke('leer_ficha', { carpeta }),
  guardarFicha: (carpeta, ficha) => invoke('guardar_ficha', { carpeta, ficha }),
  previa: (p) => invoke('previa', { carpeta: p.carpeta }),
  imagen: (r) => (/^https?:/.test(r) ? r : `http://archivos.localhost${encodeURI(r.startsWith('/') ? r : `/${r}`)}`),
  abrir: (url) => { void invoke('abrir', { url }); },
  guardarAjustes: (valores) => invoke('guardar_ajustes', { valores }),
  entorno: () => invoke('ver_entorno'),
  cloudflare: () => invoke('ver_cloudflare'),
  mirarPortfolio: (dir) => invoke('mirar_portfolio', { dir }),
  conectar: (servicio) => invoke('conectar', { servicio }),
  elegirCarpeta: (titulo) => invoke('elegir_carpeta', { titulo }),
  al: (tipo, fn) => { void listen(tipo, (e) => fn(e.payload as never)); },
};
