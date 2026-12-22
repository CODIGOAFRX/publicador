// Abre la aplicación de verdad sobre el escenario inventado y la maneja: bienvenida, publicación entera, auditoría y consumo.
// Uso: node tests/ventana.js [ejecutable] [carpeta de capturas]
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
process.env.LENTO = '1';
const { datos, raiz, recoger, rellenar } = await import('./escenario.js');
const EXE = process.argv[2] || join(process.env.CARGO_TARGET_DIR ?? resolve(import.meta.dirname, '..', 'app', 'target'), 'debug', 'publicador.exe'), salida = process.argv[3];
const pausa = (ms) => new Promise((r) => setTimeout(r, ms)), nueva = mkdtempSync(join(tmpdir(), 'publicador-nueva-'));
let mal = 0;
const dice = (ok, t) => { if (!ok) mal++; console.log(`${ok ? 'ok  ' : 'MAL '} ${t}`); };

async function abrir(carpetaDatos, puerto) {
  const t0 = performance.now();
  const hijo = spawn(EXE, [], { env: { ...process.env, PUBLICADOR_DATOS: carpetaDatos, WEBVIEW2_USER_DATA_FOLDER: join(carpetaDatos, 'webview'), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${puerto} --remote-allow-origins=*` }, stdio: ['ignore', 'inherit', 'inherit'] });
  let pagina;
  for (let i = 0; i < 100 && !pagina; i++) { await pausa(100); pagina = await fetch(`http://127.0.0.1:${puerto}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page' && /tauri\.localhost/.test(x.url)), () => null); }
  if (!pagina) { hijo.kill(); throw new Error('La ventana no se ha abierto.'); }
  const ws = new WebSocket(pagina.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let n = 0; const espera = new Map(), errores = [];
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { espera.get(m.id)?.(m.result); espera.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errores.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errores.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`); };
  const di = (method, params = {}) => new Promise((r) => { espera.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  await di('Runtime.enable'); await di('Log.enable');
  const js = async (e) => (await di('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }))?.result?.value;
  const hasta = async (e, ms = 15000) => { const fin = Date.now() + ms; while (Date.now() < fin) { if (await js(e)) return true; await pausa(120); } return false; };
  const foto = async (nombre) => { if (salida) writeFileSync(join(salida, `${nombre}.png`), Buffer.from((await di('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
  return { hijo, di, js, hasta, foto, errores, ms: () => Math.round(performance.now() - t0), cerrar: async () => { ws.close(); try { execFileSync('taskkill', ['/PID', String(hijo.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* ya cerrada */ } await pausa(500); } };
}
const REPASO = `(()=>{const L=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b},P=s=>(s.match(/[\\d.]+/g)||[]).map(Number);
const F=e=>{for(;e;e=e.parentElement){const c=P(getComputedStyle(e).backgroundColor);if(c.length===3||c[3]>.99)return c.slice(0,3)}return[10,12,16]},ve=e=>e.getClientRects().length&&!e.closest('.oculto,.salto,noscript,:disabled,iframe');
const contraste=[...document.querySelectorAll('body *')].filter(e=>ve(e)&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>{const a=L(P(getComputedStyle(e).color)),b=L(F(e));return[(Math.max(a,b)+.05)/(Math.min(a,b)+.05),e.textContent.slice(0,30)]}).filter(x=>x[0]<4.5);
const m=[...document.querySelectorAll('button,a,input,textarea,summary,iframe,img')].filter(ve);
const r={contraste,sinNombre:m.filter(e=>!(e.textContent.trim()||e.getAttribute('aria-label')||e.title||e.alt||e.labels?.length)).map(e=>e.outerHTML.slice(0,90)),chicos:m.filter(e=>/BUTTON|INPUT|SUMMARY/.test(e.tagName)&&!/checkbox|radio/.test(e.type)&&!e.closest('label')&&e.getBoundingClientRect().height<24).map(e=>e.outerHTML.slice(0,80)),desborde:document.documentElement.scrollWidth-innerWidth};
return r.contraste.length||r.sinNombre.length||r.chicos.length||r.desborde>0?JSON.stringify(r):''})()`;
const repasa = async (v, t) => { const r = await v.js(REPASO); dice(r === '', `${t}: contraste, nombres, tamaños y desbordes ${r ?? 'sin respuesta'}`); };

try {
  // La primera vez, sin ajustes.
  let v = await abrir(nueva, 9341);
  dice(await v.hasta("!document.querySelector('#ajustes').hidden"), 'la primera vez pide los ajustes');
  await v.hasta("document.querySelector('#con-github').dataset.si !== undefined && !/Comprobando/.test(document.querySelector('#con-github').textContent)");
  await v.foto('bienvenida'); await repasa(v, 'bienvenida');
  await v.js("document.querySelector('#ajustes [name=raiz]').value='Z:/nada';document.querySelector('#ajustes form').requestSubmit()");
  dice(await v.hasta("document.querySelector('[name=raiz]').getAttribute('aria-invalid')==='true' && document.activeElement.name==='raiz'"), 'un campo malo se marca y recibe el foco');
  await v.js(`document.querySelector('#ajustes [name=raiz]').value=${JSON.stringify(raiz)};document.querySelector('#ajustes [name=cuenta]').value='PRUEBA';document.querySelector('#ajustes form').requestSubmit()`);
  dice(await v.hasta("document.querySelectorAll('#lista li').length>=6", 30000), 'al guardar enseña los proyectos');
  dice(!v.errores.length, `sin errores en consola ${v.errores.join(' | ')}`);
  await v.cerrar();

  // Una publicación entera, con muchos proyectos y datos feos.
  rellenar();
  v = await abrir(datos, 9342);
  dice(await v.hasta("document.querySelectorAll('#lista li').length>40", 30000), 'enseña los 50 proyectos');
  await v.js("[...document.querySelectorAll('#lista button')].find(b=>b.dataset.id==='faro').click()"); await pausa(500);
  await v.js("document.querySelector('#principal').click()");
  dice(await v.hasta("/wrangler deploy/.test(document.querySelector('.registro')?.textContent)", 30000), 'publica y va contando los pasos'); await pausa(900);
  await v.foto('publicando');
  const mem = execFileSync('powershell', ['-NoProfile', '-Command', `$p=${v.hijo.pid};$t=Get-CimInstance Win32_Process;$ids=@($p);do{$n=@($t|?{$_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids -and $_.Name -eq 'msedgewebview2.exe'}|%{$_.ProcessId});$ids+=$n}while($n);'{0:n0} MB el motor, {1:n0} MB con la vista web' -f ((Get-Process -Id $p).PrivateMemorySize64/1MB),((Get-Process -Id $ids|measure PrivateMemorySize64 -Sum).Sum/1MB)`], { encoding: 'utf8' }).trim();
  dice(await v.hasta("/^Hecho en/m.test(document.querySelector('.registro .final')?.textContent)", 90000), 'termina la publicación');
  if (mal) console.log(await v.js("document.querySelector('.mando')?.innerText + '\\n' + [...document.querySelectorAll('.registro p')].map(p=>p.innerText.replace(/\\s+/g,' ')).join('\\n')"));
  await v.js("document.querySelector('#tab-tarjeta').click()"); await pausa(2500);
  dice(await v.js("(()=>{const f=document.querySelector('.previa iframe');return f.contentDocument.querySelector('.gen .pc-titulo')?.textContent==='Faro' && getComputedStyle(f.contentDocument.querySelector('.gen')).backgroundColor==='rgb(17, 51, 85)' && [...document.querySelectorAll('.vistas img')].every(i=>i.naturalWidth>0||!i.complete)})()"), 'enseña la tarjeta con sus estilos y las capturas');
  await v.foto('tarjeta');
  for (const p of ['consola', 'ficha', 'tarjeta']) { await v.js(`document.querySelector('#tab-${p}').click()`); await pausa(300); await repasa(v, p); }
  await v.js("document.querySelector('#ajustar').click()"); await pausa(1500); await repasa(v, 'ajustes'); await v.foto('ajustes');
  dice(!v.errores.length, `sin errores en consola ${v.errores.join(' | ')}`);
  console.log(`     ${mem}`);
  await v.cerrar();
  // Arranque en frío hasta ver la lista. Windows tarda un poco en soltar la vista web anterior.
  await pausa(4000);
  v = await abrir(datos, 9343); await v.hasta("document.querySelectorAll('#lista li').length>40", 20000); console.log(`     ${v.ms()} ms desde abrir hasta ver los proyectos`); await v.cerrar();
} catch (e) { dice(false, e.message); }
finally { recoger(); for (let i = 0; i < 5; i++) { try { rmSync(nueva, { recursive: true, force: true }); break; } catch { await pausa(400); } } }
process.exit(mal ? 1 : 0);
