export const CLAVES = ['repo', 'demo', 'capturas', 'ficha', 'tarjeta'] as const;
export type Clave = (typeof CLAVES)[number];
export const PASOS: Record<Clave, string> = { repo: 'Repo', demo: 'Demo', capturas: 'Capturas', ficha: 'Ficha', tarjeta: 'Tarjeta' };
export type Estado = 'hecho' | 'medias' | 'falta' | 'noaplica';

export interface Paso { estado: Estado; nota: string; url: string | null; avisos: string[] }
export interface Proyecto {
  carpeta: string; slug: string; nombre: string; resumen: string; fecha: number; mensaje: string;
  fuera: boolean; privado: boolean; captura: string; noAplica: Clave[];
  pasos: Record<Clave, Paso>; faltan: Clave[]; imagenes: string[]; redactada: boolean; gestionada: boolean;
  git: { rama: string; sinGuardar: number };
}
export interface Revision { cuando: number; avisoGithub: string | null; proyectos: Proyecto[] }
export interface Linea { t: number; paso: string; texto: string }
export interface Trabajo {
  carpeta: string; nombre: string; estado: 'en marcha' | 'hecho' | 'fallo' | 'parado'; inicio: number; fin: number | null; error: string | null;
  pasos: { paso: Clave; estado: 'espera' | 'en marcha' | 'hecho' | 'fallo' }[]; lineas: Linea[];
}
export interface Ficha {
  titulo: string; categoria: string; sub: string; texto: string; stack: string; repo: string; app: boolean; seccion: 'productos' | 'juegos';
  datos: { nombre: string; valor: string }[]; alts: string[]; colores: { fondo: string; tinta: string; acento: string }; descarga?: string;
}
export interface Ajustes { listo: boolean; raiz: string; cuenta: string; portfolio: string; dominio: string; zona: string; textos: 'claude' | 'leeme' }
export interface Entorno { git: string | null; gh: string | null; node: string | null; navegador: boolean; github: string | null }
export interface Conexion { servicio: 'github' | 'cloudflare'; codigo?: string | null; url?: string | null; fin?: boolean; error?: string | null }
export type Cambios = Partial<Pick<Proyecto, 'fuera' | 'privado' | 'slug' | 'captura' | 'noAplica'>>;

/** Con quién habla la interfaz: el motor en Rust o, en la web, una demostración con datos inventados. */
export interface Puente {
  demo: boolean;
  estado(): Promise<{ revision: Revision | null; trabajo: Trabajo | null; ajustes: Ajustes; version: string }>;
  revisar(fresco: boolean): Promise<Revision>;
  publicar(carpeta: string, pasos: Clave[]): Promise<Trabajo>;
  parar(): Promise<void>;
  cambiarProyecto(carpeta: string, cambios: Cambios): Promise<Proyecto>;
  leerFicha(carpeta: string): Promise<Ficha | null>;
  guardarFicha(carpeta: string, ficha: Ficha): Promise<{ ficha: Ficha; proyecto: Proyecto }>;
  previa(p: Proyecto): Promise<string | null>;
  imagen(ruta: string): string;
  abrir(url: string): void;
  guardarAjustes(a: Ajustes): Promise<Ajustes>;
  entorno(): Promise<Entorno>;
  cloudflare(): Promise<boolean>;
  mirarPortfolio(dir: string): Promise<'propio' | 'marca' | 'falta' | 'no'>;
  conectar(servicio: 'github' | 'cloudflare'): Promise<void>;
  elegirCarpeta(titulo: string): Promise<string | null>;
  al<K extends keyof Avisos>(tipo: K, fn: (v: Avisos[K]) => void): void;
}
export interface Avisos { trabajo: Trabajo; linea: Linea; proyecto: Proyecto; conexion: Conexion }
