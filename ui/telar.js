// El telar: cada proyecto es un hilo que cruza cinco puertas. La señal corre por él y se corta donde falta algo.
const TAU = Math.PI * 2;
const COLOR = { senal: '86,227,196', falta: '255,122,92', marcha: '255,209,102', gris: '122,134,152', tinta: '231,236,243' };
const c = (n, a) => `rgba(${COLOR[n]},${a})`;
const azar = (t) => { let h = 2166136261; for (const x of t) h = Math.imul(h ^ x.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000; };

export function crearTelar(lienzo, { alElegir, alSenalar }) {
  const ctx = lienzo.getContext('2d');
  const calma = matchMedia('(prefers-reduced-motion: reduce)');
  let ancho = 0, alto = 0, hilos = [], elegido = -1, senalado = -1, parado = false, anterior = 0, cuadro = 0, inicio = 0;
  let puertas = [], energia = [0, 0, 0, 0, 0], ondas = [], obra = null;
  const quieto = () => parado || calma.matches;

  function medir() {
    const r = lienzo.getBoundingClientRect(), e = Math.min(devicePixelRatio || 1, 2);
    ancho = r.width; alto = r.height;
    lienzo.width = Math.round(ancho * e); lienzo.height = Math.round(alto * e);
    ctx.setTransform(e, 0, 0, e, 0, 0);
    puertas = [0, 1, 2, 3, 4].map((i) => ancho * (i + 0.5) / 5);
    colocar(true); pedir();
  }

  // Lente: el hilo que miras se separa de los demás y el resto se aprieta.
  function colocar(yaMismo) {
    const foco = senalado >= 0 ? senalado : elegido, n = hilos.length;
    if (!n) return;
    const hueco = hilos.map((_, i) => 1 + (foco < 0 ? 0 : 5 * Math.exp(-((i - foco) ** 2) / 1.6)));
    const total = hueco.reduce((a, b) => a + b, 0), margen = 14, util = alto - margen * 2;
    let y = margen;
    hilos.forEach((h, i) => { h.meta = y + (hueco[i] / total) * util / 2; y += (hueco[i] / total) * util; if (yaMismo || h.y === undefined) h.y = h.meta; });
  }

  const corte = (h) => h.estados.findIndex((e) => e === 'falta' || e === 'medias');
  // Un tramo vivo ondula como un tejido; uno cortado se queda plano. En las puertas la onda vale cero.
  let reloj = 0;
  function onda(h, k, t, cerca) {
    if (k < 5 && h.estados[k] !== 'hecho') return 0;
    if (k === 5) t *= 0.5; // La salida queda suelta por el extremo derecho.
    const amplitud = cerca ? 7 : 11, fase = h.n * 0.16;
    return Math.sin(t * Math.PI) * amplitud * (Math.sin(t * 5.2 - reloj * 0.85 + fase + k * 1.7) * 0.7 + Math.sin(t * 2.1 + reloj * 0.43 - fase * 1.9 + k) * 0.5);
  }
  function alturaEn(h, x, cerca) {
    const k = puertas.findIndex((p) => x < p), i = k < 0 ? 5 : k, a = i ? puertas[i - 1] : 0, b = i < 5 ? puertas[i] : ancho;
    return h.y + onda(h, i, (x - a) / (b - a), cerca);
  }
  const tramo = (i) => [i ? puertas[i - 1] : 0, puertas[i]];

  function pintar(ahora) {
    cuadro = 0;
    const dt = Math.min(48, ahora - anterior || 16) / 1000, seg = ahora / 1000;
    anterior = ahora;
    if (!quieto()) reloj += dt;
    const entrada = quieto() ? 1 : Math.min(1, (ahora - inicio) / 1100), avance = 1 - (1 - entrada) ** 4;
    const foco = senalado >= 0 ? senalado : elegido;
    ctx.clearRect(0, 0, ancho, alto);

    puertas.forEach((x, i) => {
      energia[i] *= Math.exp(-dt * 5);
      const g = ctx.createLinearGradient(0, 0, 0, alto), luz = 0.1 + Math.min(0.32, energia[i] * 0.09);
      g.addColorStop(0, c('tinta', 0)); g.addColorStop(0.12, c('tinta', luz)); g.addColorStop(0.88, c('tinta', luz)); g.addColorStop(1, c('tinta', 0));
      ctx.fillStyle = g; ctx.fillRect(x - 0.5, 0, 1, alto);
    });

    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, ancho * avance, alto); ctx.clip();
    let vivo = false;
    hilos.forEach((h, i) => {
      const dy = h.meta - h.y;
      if (Math.abs(dy) > 0.1 && !quieto()) { h.y += dy * (1 - Math.exp(-dt * 14)); vivo = true; } else h.y = h.meta;
      const cerca = i === foco, fuerza = cerca ? 1 : h.apagado ? 0.3 : 0.55, y = h.y;
      h.estados.forEach((estado, k) => {
        const [a, b] = tramo(k), enObra = obra?.id === h.id && obra.paso === k;
        ctx.lineWidth = cerca ? 2 : 1;
        ctx.setLineDash(estado === 'hecho' || enObra ? [] : estado === 'noaplica' ? [1, 5] : [3, 6]);
        ctx.strokeStyle = enObra ? c('marcha', 1) : estado === 'hecho' ? c('senal', fuerza * 0.72) : estado === 'noaplica' ? c('gris', fuerza) : c('falta', fuerza * 0.62);
        ctx.beginPath();
        if (enObra) for (let x = a; x <= b; x += 3) { // El tramo en el que se trabaja vibra como una onda.
          const t = (x - a) / (b - a), s = Math.sin(t * Math.PI) * 9, v = Math.sin(t * 34 - seg * 13) * Math.sin(t * 7 + seg * 3);
          x === a ? ctx.moveTo(x, y) : ctx.lineTo(x, y + s * v);
        } else if (estado === 'hecho') { ctx.moveTo(a, y); for (let j = 1; j <= 18; j++) ctx.lineTo(a + (b - a) * j / 18, y + onda(h, k, j / 18, cerca)); } else { ctx.moveTo(a, y); ctx.lineTo(b, y); }
        ctx.stroke();
      });
      if (corte(h) < 0) { ctx.setLineDash([]); ctx.strokeStyle = c('senal', fuerza * 0.72); ctx.beginPath(); ctx.moveTo(puertas[4], y); for (let j = 1; j <= 10; j++) ctx.lineTo(puertas[4] + (ancho - puertas[4]) * j / 10, y + onda(h, 5, j / 10, cerca)); ctx.stroke(); }
      ctx.setLineDash([]);
      h.estados.forEach((estado, k) => {
        const x = puertas[k], r = cerca ? 5 : 1.7;
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
        if (estado === 'hecho') { ctx.fillStyle = c('senal', Math.min(1, fuerza + 0.25)); ctx.fill(); }
        else {
          ctx.fillStyle = '#0a0c10'; ctx.fill();
          ctx.lineWidth = cerca ? 2 : 1.1; ctx.strokeStyle = estado === 'noaplica' ? c('gris', fuerza) : c('falta', Math.min(1, fuerza + 0.3)); ctx.stroke();
        }
      });
    });

    // Paquetes de señal.
    if (!quieto()) {
      ctx.globalCompositeOperation = 'lighter';
      for (const [i, h] of hilos.entries()) {
        const cerca = i === foco, hasta = corte(h) < 0 ? ancho : puertas[corte(h)];
        for (const p of cerca ? h.paquetes : h.paquetes.slice(0, 1)) {
          if (p.choque > 0) {
            p.choque -= dt * 2.4;
            ctx.strokeStyle = c('falta', Math.max(0, p.choque) * (cerca ? 0.9 : 0.5)); ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(hasta, h.y, (1 - p.choque) * (cerca ? 18 : 7) + 2, 0, TAU); ctx.stroke();
            if (p.choque <= 0) p.x = -40 - 260 * Math.random();
            continue;
          }
          const antes = p.x;
          p.x += p.v * dt * (cerca ? 1.5 : 1);
          puertas.forEach((x, k) => { if (antes < x && p.x >= x && x < hasta) energia[k] += 0.6; });
          if (p.x >= hasta) { if (hasta === ancho) p.x = -40 - 300 * Math.random(); else p.choque = 1; continue; }
          if (p.x < 0) continue;
          const largo = cerca ? 70 : 34, g = ctx.createLinearGradient(p.x - largo, 0, p.x, 0);
          g.addColorStop(0, c('senal', 0)); g.addColorStop(1, c('tinta', cerca ? 1 : h.apagado ? 0.5 : 0.85));
          ctx.strokeStyle = g; ctx.lineWidth = cerca ? 2.6 : 1.3;
          ctx.beginPath(); for (let j = 0; j <= 6; j++) { const x = Math.max(0, p.x - largo + (largo * j) / 6); ctx.lineTo(x, alturaEn(h, x, cerca)); } ctx.stroke();
        }
      }
      ondas = ondas.filter((o) => (o.t += dt / 0.9) < 1);
      for (const o of ondas) {
        const h = hilos.find((x) => x.id === o.id); if (!h) continue;
        const s = 1 - (1 - o.t) ** 3;
        ctx.strokeStyle = c('senal', 1 - o.t); ctx.lineWidth = 2 * (1 - o.t) + 0.5;
        ctx.beginPath(); ctx.arc(puertas[o.paso], h.y, 5 + s * 90, 0, TAU); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
    if ((!quieto() || vivo) && !document.hidden && ancho) pedir();
  }
  const pedir = () => { cuadro ||= requestAnimationFrame(pintar); };

  const cual = (e) => { const y = e.clientY - lienzo.getBoundingClientRect().top; let m = -1, d = 1e9; hilos.forEach((h, i) => { const k = Math.abs(h.y - y); if (k < d) { d = k; m = i; } }); return m; };
  const senalar = (i) => { if (i === senalado) return; senalado = i; colocar(); pedir(); const h = hilos[i]; alSenalar(h ? { id: h.id, nombre: h.nombre, y: h.meta } : null); };
  lienzo.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') senalar(cual(e)); });
  lienzo.addEventListener('pointerleave', () => senalar(-1));
  lienzo.addEventListener('click', (e) => { const h = hilos[cual(e)]; if (h) alElegir(h.id); });
  document.addEventListener('visibilitychange', () => { anterior = 0; if (!document.hidden) pedir(); });
  calma.addEventListener('change', pedir);
  new ResizeObserver(medir).observe(lienzo);

  return {
    poner(proyectos, visibles) {
      if (!hilos.length && proyectos.length) inicio = performance.now();
      const antes = new Map(hilos.map((h) => [h.id, h]));
      hilos = proyectos.map((p, n) => {
        const s = azar(p.carpeta), v = antes.get(p.carpeta);
        return { n, id: p.carpeta, nombre: p.nombre, y: v?.y, estados: Object.values(p.pasos).map((x) => x.estado), apagado: !visibles.has(p.carpeta),
          paquetes: v?.paquetes ?? [0, 1, 2, 3].map((k) => ({ x: ((s + k * 0.27) % 1) * (ancho || 1400) - 60, v: 90 + 130 * ((s * 7 + k * 0.31) % 1), choque: 0 })) };
      });
      elegido = hilos.findIndex((h) => h.id === this.id); senalado = -1;
      colocar(); pedir();
    },
    elegir(id) { this.id = id; elegido = hilos.findIndex((h) => h.id === id); colocar(); pedir(); },
    trabajar(o) { obra = o; pedir(); },
    cerrar(id, paso) { if (!quieto()) { ondas.push({ id, paso, t: 0 }); pedir(); } },
    pausar(v) { parado = v; anterior = 0; pedir(); },
  };
}
