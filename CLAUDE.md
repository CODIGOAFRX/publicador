# Publicador

Aplicación de Windows: motor en Rust, interfaz en TypeScript y ventana Tauri. Producto: [PRODUCT.md](PRODUCT.md). Aspecto: [DESIGN.md](DESIGN.md). Estructura: [README.md](README.md).

- **Nunca pulses «Publicar» en la aplicación instalada para probar**: crea repos públicos y sube el portfolio. Las pruebas usan `PUBLICADOR_DATOS` con el escenario de `tests/escenario.js`.
- Compilar aquí: `source scripts/entorno.sh` (la ruta del usuario tiene un espacio y el enlazador no lo admite). Instalador: `npx tauri build`, tarda unos 8 minutos. Sale en `$CARGO_TARGET_DIR/release/bundle/nsis`.
- Tras cambiar el motor: `cargo build --example motor` y `node tests/motor.test.js`. Tras cambiar la interfaz: `npm run tipos`, `npm run interfaz`, `cargo build` y `node tests/ventana.js`.
- `web/demo` se genera. Si cambia el dibujo de la tarjeta, ejecuta `node scripts/muestras.mjs`.
- Los programas externos se lanzan con `orden()` y argumentos en lista. No montes órdenes con texto.
- El archivo de la versión publicada tiene que llamarse siempre `Instalar-Publicador.exe`: la web enlaza a `releases/latest/download`.
- Sube la versión en `app/Cargo.toml`, `app/tauri.conf.json` y `package.json` a la vez.
