# Publicador

[Página y demo](https://www.pedrogomez.dev/proyecto/publicador/)

Panel local que dice qué le falta a cada proyecto de `Documents/code` para estar publicado (repo, demo, capturas, ficha y tarjeta en el portfolio) y hace esos pasos con un botón.

## Abrirlo

Doble clic en `Publicador.cmd`. Abre http://127.0.0.1:4747 en el navegador. Para apagarlo, cierra la ventana negra. No hay nada que instalar: usa Node, `gh`, `wrangler` (con `npx`), Claude Code (con `npx`) y el Chrome del equipo.

## Qué hace «Publicar»

Encadena los pasos que falten, sin preguntar entre uno y otro:

1. **Repo**: guarda un commit, crea el repositorio en GitHub y sube el código. Antes busca claves y archivos demasiado grandes.
2. **Demo**: `npm run deploy` si el proyecto tiene Worker. Si es una web estática, le monta uno en `/proyecto/<dirección>`.
3. **Capturas**: tres de escritorio, una de móvil y la imagen para compartir, en `portfolio/media/<dirección>`.
4. **Ficha**: Claude redacta los textos leyendo el proyecto, sin poder modificarlo. Gasta de la suscripción. Se corrigen en la pestaña Ficha.
5. **Tarjeta**: la añade a la portada, en Productos o en Juegos según la ficha, hace commit y sube `main`, que es lo que publica en Vercel.

Se detiene si encuentra claves, si el portfolio tiene cambios sin guardar o commits sin subir, o si algo falla. Lo ya hecho se queda hecho y al repetir sigue por donde iba.

## Lo que no toca

- Las tarjetas hechas a mano. Las suyas van en una zona marcada con `publicador:inicio` y `publicador:fin`.
- Tus cambios sin guardar en proyectos que ya tienen repositorio.

## La web

`web/` es la página pública. `node scripts/monta-web.mjs` copia en `web/demo` la interfaz de verdad, que allí usa los datos inventados de `web/datos-demo.js`. `node scripts/muestras.mjs` rehace sus imágenes.

## Pruebas

- `node tests/motor.test.js`: publica proyectos inventados en una carpeta temporal, con dobles de GitHub, Cloudflare y Claude.
- `node tests/interfaz.js`: contraste, nombres accesibles, desbordes y movimiento en tres tamaños.
- `node tests/escenario.js`: abre el panel sobre datos inventados en el puerto 4748. Con `LENTO=1`, los pasos tardan y se ve la animación.
