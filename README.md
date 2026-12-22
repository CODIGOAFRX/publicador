# Publicador

Programa para Windows que te dice qué le falta a cada proyecto para estar publicado y lo publica con un botón: repositorio, demo, capturas, textos y tarjeta en el portfolio.

[Página y demo](https://www.pedrogomez.dev/proyecto/publicador/) · [Descargar el instalador](https://github.com/CODIGOAFRX/publicador/releases/latest/download/Instalar-Publicador.exe)

## Qué hace «Publicar»

1. **Repo**: busca claves y archivos demasiado grandes, crea el repositorio en GitHub y sube el código.
2. **Demo**: despliega en Cloudflare con el Worker del proyecto. Si es una web estática sin configurar, le monta uno, en tu dominio (`/proyecto/<nombre>`) o en `workers.dev`.
3. **Capturas**: escritorio, móvil e imagen para compartir, hechas con el Chrome o el Edge del equipo.
4. **Ficha**: los textos. Los redacta Claude Code leyendo el proyecto, sin poder modificarlo, o salen del README.
5. **Tarjeta**: la coloca en tu portfolio y hace el push.

Se detiene si encuentra claves, si el portfolio tiene cambios sin guardar o si algo falla. Lo hecho se queda hecho, y al repetir sigue por donde iba.

## Tu portfolio

Sirve cualquier portfolio en HTML con repositorio. Escribe esta línea en su `index.html`, donde quieras las tarjetas:

```html
<!-- publicador -->
```

Las tarjetas traen sus estilos en `publicador.css` y no dependen de los tuyos.

## Necesita

Windows 10 u 11, Git, GitHub CLI y Node.js. El programa avisa de lo que falte y conecta las cuentas de GitHub y Cloudflare con sus herramientas oficiales. No guarda contraseñas. Los ajustes viven en `~/.publicador`.

## Cómo está hecho

| Carpeta | Qué hay |
|---|---|
| `app/src` | El motor, en Rust, y la ventana (Tauri) en `main.rs` |
| `app/plantillas` | Estilos de las tarjetas y el encargo que recibe Claude |
| `ui/src` | La interfaz, en TypeScript sin frameworks |
| `ui/src/demo` | La demo de la web: la misma interfaz con datos inventados |
| `web` | La página pública |

## Compilarlo

Con Rust y Node instalados:

```
npm install
npx tauri build
```

Con el toolchain GNU de Rust, mira antes `scripts/entorno.sh`.

## Pruebas

- `cargo build --example motor` y `node tests/motor.test.js`: publica proyectos inventados en una carpeta temporal, con sustitutos de GitHub, Cloudflare y Claude.
- `node tests/ventana.js`: abre la aplicación de verdad sobre ese escenario y la maneja.

Licencia MIT.
