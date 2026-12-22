# Publicador

Panel local en Node sin dependencias. Producto: [PRODUCT.md](PRODUCT.md). Aspecto: [DESIGN.md](DESIGN.md). Uso: [README.md](README.md).

- **Nunca pulses «Publicar» ni llames a `/api/publicar` en el panel real (4747) para probar**: crea repos públicos y sube el portfolio. Usa `node tests/escenario.js` (4748).
- `src/revisar.js` averigua el estado; `src/pasos.js` hace cada paso; `src/trabajo.js` los encadena; `src/tarjeta.js` dibuja la tarjeta; `src/capturas.js` maneja Chrome.
- Los programas externos se lanzan con `orden()` y argumentos en lista. No montes órdenes con texto.
- `datos/` (ajustes, fichas y demos montadas) no va a Git.
- `web/demo` es una copia de `ui/`: si cambias la interfaz, ejecuta `node scripts/monta-web.mjs`.
- Tras cambiar algo: `node tests/motor.test.js` y `node tests/interfaz.js`.
