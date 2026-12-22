# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Panel local en el navegador, elegido por Pedro. Node sin dependencias (servidor HTTP propio en 127.0.0.1) y HTML, CSS y JS sin frameworks. Se abre con doble clic en `Publicador.cmd`. Las capturas las hace el Chrome instalado, por su protocolo de depuración.

## Users

- **Pedro**, único usuario. Tiene unas 45 carpetas en `Documents/code` y publica varias por semana. Abre el panel al terminar un proyecto, en el portátil, para dejarlo publicado y seguir con otra cosa.

## Product Purpose

Que ningún proyecto terminado se quede a medio publicar. Dice qué le falta a cada uno (repo, demo, capturas, ficha y tarjeta en el portfolio) y hace los pasos repetitivos con un solo botón.

## Positioning

El estado no se apunta a mano: se lee de Git, GitHub, los Workers de Cloudflare, la web publicada y el código del portfolio. Si algo se rompe después, el panel lo vuelve a marcar.

## Operating Context

- **Repo**: github.com/CODIGOAFRX, con la CLI `gh` ya conectada.
- **Demo**: un Worker con ruta en la zona, `pedrogomez.dev/proyecto/<nombre>`.
- **Capturas**: `.webp` de escritorio y móvil y un `og.jpg`, en `portfolio/media/<nombre>/`.
- **Ficha**: los textos (titular, descripción, datos y stack). Los redacta Claude Code leyendo el proyecto y Pedro los puede corregir.
- **Tarjeta**: el bloque de `portfolio/index.html`. Subir `main` publica en Vercel.

## Capabilities and Constraints

- «Publicar» encadena todos los pasos que falten sin parar, por decisión de Pedro. Se detiene solo ante un fallo o un riesgo real: claves en los archivos, archivos demasiado grandes o cambios ajenos sin guardar en el portfolio.
- Un paso se puede marcar como «no aplica» (una app de escritorio no tiene demo) y un proyecto entero como «fuera del portfolio».
- La tarjeta que genera es la estándar del portfolio. Las tarjetas con dirección de arte propia se siguen haciendo a mano.
- Redactar con Claude gasta de su suscripción: se dice en la interfaz.
- El servidor ejecuta órdenes: sólo escucha en 127.0.0.1 y rechaza peticiones de otras webs.

## Brand Commitments

- Se llama **Publicador**.
- Preferencia ya expresada por Pedro para sus apps de producto: moderna y limpia, con el pulido de las webs de empresas tecnológicas y un gesto propio. Nada de mundos retro o artesanales.

## Evidence on Hand

Todos los datos son reales y salen de su disco. No se inventan cifras.

## Product Principles

1. Lo que falta se ve antes que lo que está hecho.
2. El panel comprueba; no pregunta.
3. Un botón, y se ve qué está haciendo en cada momento.
4. Parar es mejor que publicar algo que no se puede retirar.

## Accessibility & Inclusion

WCAG 2.2 AA, manejo completo con teclado, estados que no dependen sólo del color y `prefers-reduced-motion`.
