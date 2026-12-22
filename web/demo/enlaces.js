// Qué proyecto o repositorio hay en un enlace. Sin nada de Node: también lo usa la demo del navegador.
export const slugDeUrl = (url) => /\/proyectos?\/([^/#?]+)/.exec(url)?.[1] ?? null;
export const repoDeUrl = (url) => /github\.com[/:][^/]+\/([^/#?]+?)(?:\.git)?(?:[/#?]|$)/.exec(url)?.[1] ?? null;
