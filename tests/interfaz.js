// Repasa la interfaz en Chrome, sólo mirando: contraste, nombres accesibles, desbordes y fluidez. Uso: node tests/interfaz.js [carpeta de capturas]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirNavegador } from '../src/capturas.js';
import { servidor } from '../src/servidor.js';

await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${servidor.address().port}/`, salida = process.argv[2], pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const REPASO = `(()=>{const L=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b},P=s=>(s.match(/[\\d.]+/g)||[]).map(Number);
const F=e=>{for(;e;e=e.parentElement){const c=P(getComputedStyle(e).backgroundColor);if(c.length===3||c[3]>.99)return c.slice(0,3)}return[10,12,16]},ve=e=>e.getClientRects().length&&!e.closest('.oculto,.salto,noscript,:disabled,iframe');
const contraste=[...document.querySelectorAll('body *')].filter(e=>ve(e)&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>{const a=L(P(getComputedStyle(e).color)),b=L(F(e));return[(Math.max(a,b)+.05)/(Math.min(a,b)+.05),e.textContent.slice(0,30)]}).filter(x=>x[0]<4.5);
const mandos=[...document.querySelectorAll('button,a,input,textarea,summary,iframe,img')].filter(ve);
return{contraste,sinNombre:mandos.filter(e=>!(e.textContent.trim()||e.getAttribute('aria-label')||e.title||e.alt||e.labels?.length)).map(e=>e.outerHTML.slice(0,90)),
chicos:mandos.filter(e=>/BUTTON|INPUT|SUMMARY/.test(e.tagName)&&e.type!=='checkbox'&&!e.closest('label')&&e.getBoundingClientRect().height<24).map(e=>e.outerHTML.slice(0,80)),desborde:document.documentElement.scrollWidth-innerWidth}})()`;
const chrome = await abrirNavegador();
let mal = 0;
try {
  await Promise.all([['escritorio', 1440, 900], ['portatil', 1024, 700], ['movil', 390, 844]].map(async ([nombre, ancho, alto]) => {
    const p = await chrome.pagina({ url, ancho, alto, movil: ancho < 500 });
    await pausa(6000);
    if (ancho < 500) await p.evalua("document.querySelector('#lista button').click()");
    for (const panel of ['consola', 'ficha', 'tarjeta']) {
      await p.evalua(`document.querySelector('#tab-${panel}').click()`); await pausa(500);
      const r = await p.evalua(REPASO), ok = !r.contraste.length && !r.sinNombre.length && !r.chicos.length && r.desborde <= 0;
      if (!ok) mal++;
      console.log(`${ok ? 'ok  ' : 'MAL '} ${nombre} / ${panel}${ok ? '' : ` ${JSON.stringify(r)}`}`);
    }
    if (nombre === 'escritorio') {
      await p.di('Page.bringToFront');
      const f = await Promise.race([p.evalua('new Promise(r=>{let n=0,t0=performance.now();(function f(){n++;performance.now()-t0<2000?requestAnimationFrame(f):r(Math.round(n/2))})()})'), pausa(6000)]);
      console.log(`     ${f} cuadros por segundo con el telar en marcha`);
    }
    await p.evalua("document.querySelector('#tab-consola').click()");
    if (salida) writeFileSync(join(salida, `${nombre}.png`), await p.foto('png'));
    await p.di('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await pausa(300);
    const quieto = await p.evalua("(async()=>{const c=document.querySelector('#lienzo');const a=c.toDataURL();await new Promise(r=>setTimeout(r,500));return a===c.toDataURL()})()");
    if (!quieto) mal++;
    console.log(`${quieto ? 'ok  ' : 'MAL '} ${nombre} / movimiento reducido: el telar se queda quieto`);
  }));
} finally { await chrome.cerrar(); servidor.closeAllConnections(); servidor.close(); }
process.exit(mal ? 1 : 0);
