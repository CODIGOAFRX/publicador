# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Motor en **Rust** (obligatorio, por decisión de Pedro: que consuma poco y vaya rápido), interfaz en TypeScript sin frameworks y ventana Tauri con instalador. La primera versión fue un panel de Node que se abría con un CMD, y Pedro la rechazó.

## Users

- **Pedro**, que tiene unas 50 carpetas de proyectos y publica varias por semana.
- **Cualquier desarrollador con proyectos a medio publicar**, que lo descarga desde el portfolio de Pedro. No conoce su estructura de carpetas ni su dominio: todo se configura en la primera pantalla.

## Product Purpose

Que ningún proyecto terminado se quede a medio publicar. Dice qué le falta a cada uno (repo, demo, capturas, ficha y tarjeta en el portfolio) y hace los pasos repetitivos con un solo botón.

## Positioning

El estado no se apunta a mano: se lee de Git, GitHub, los Workers de Cloudflare, la web publicada y el código del portfolio. Si algo se rompe después, el panel lo vuelve a marcar.

## Operating Context

- **Repo**: en la cuenta de GitHub elegida, con la CLI `gh`.
- **Demo**: un Worker de Cloudflare, en `<dominio>/proyecto/<nombre>` o en `workers.dev`.
- **Capturas**: `.webp` de escritorio y móvil y un `og.jpg`, en `media/<nombre>/` del portfolio, o en `docs/capturas` del proyecto si no hay portfolio.
- **Ficha**: los textos (titular, descripción, datos y stack). Los redacta Claude Code leyendo el proyecto y Pedro los puede corregir. Sin Claude, salen del README.
- **Tarjeta**: un bloque en el `index.html` del portfolio, que se publica con un push. Otros portfolios marcan el sitio con `<!-- publicador -->`.

## Capabilities and Constraints

- «Publicar» encadena todos los pasos que falten sin parar, por decisión de Pedro. Se detiene solo ante un fallo o un riesgo real: claves en los archivos, archivos demasiado grandes o cambios ajenos sin guardar en el portfolio.
- Un paso se puede marcar como «no aplica» (una app de escritorio no tiene demo) y un proyecto entero como «fuera del portfolio».
- La tarjeta que genera es la estándar del portfolio. Las tarjetas con dirección de arte propia se siguen haciendo a mano.
- Redactar con Claude gasta de su suscripción: se dice en la interfaz.
- No ve ni guarda contraseñas: las sesiones son de `gh`, `wrangler` y Claude Code.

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
