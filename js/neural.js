// Red neuronal de juguete de la sección "Inteligencia artificial".
// Es una red real (pequeña): multiplica entradas por pesos, aplica activaciones y elige la salida
// con más probabilidad. Los pesos son fijos (generados con una semilla) y las entradas salen de la hora y del azar.

import { getHue } from './rgb.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const INPUTS = ['Hora', 'Sueño', 'Ganas', 'Azar'];
const OUTPUTS = [
  { emoji: '🖥️', name: 'Hardware', href: '#hardware' },
  { emoji: '☕', name: 'Café', href: '#cafe' },
  { emoji: '🐧', name: 'Linux', href: '#linux' },
  { emoji: '🧠', name: 'IA', href: '#ia' },
  { emoji: '🐾', name: 'Animales', href: '#animales' },
];
const SIZES = [INPUTS.length, 6, 6, OUTPUTS.length];

// Generador pseudoaleatorio con semilla: los pesos son siempre los mismos.
function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildWeights() {
  const rand = mulberry32(2005);
  const weights = [];
  for (let l = 0; l < SIZES.length - 1; l++) {
    weights.push(
      Array.from({ length: SIZES[l + 1] }, () => Array.from({ length: SIZES[l] }, () => rand() * 2 - 1))
    );
  }
  return weights;
}

function forward(weights, input, outBias) {
  const acts = [input];
  let a = input;
  weights.forEach((layer, l) => {
    const isLast = l === weights.length - 1;
    const z = layer.map((row, j) => row.reduce((sum, w, i) => sum + w * a[i], 0) + (isLast ? outBias[j] : 0));
    if (isLast) {
      const m = Math.max(...z);
      const e = z.map((v) => Math.exp((v - m) * 2.2));
      const s = e.reduce((x, y) => x + y, 0);
      a = e.map((v) => v / s);
    } else {
      a = z.map(Math.tanh);
    }
    acts.push(a);
  });
  return acts;
}

function makeInput() {
  const now = new Date();
  const h = now.getHours() + now.getMinutes() / 60;
  const hora = h / 24;
  // "Sueño": alto de madrugada y a primera hora, bajo a media tarde.
  const sueno = (Math.cos(((h - 4) / 24) * Math.PI * 2) + 1) / 2;
  const ganas = Math.random();
  const azar = Math.random();
  // Un empujón con sentido común: por la mañana el café sale favorecido.
  const outBias = OUTPUTS.map((o) => (o.name === 'Café' && h >= 6 && h < 11 ? 0.6 : 0));
  return { input: [hora, sueno, ganas, azar].map((v) => v * 2 - 1), outBias };
}

export function initNeural(stage) {
  if (!stage) return;
  const canvas = stage.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const result = stage.querySelector('.net-result');
  const button = stage.querySelector('[data-action="think"]');
  const weights = buildWeights();

  let W = 0;
  let H = 0;
  let nodes = []; // nodes[l][j] = { x, y }
  let acts = SIZES.map((n) => new Array(n).fill(0));
  let probs = null;
  let winner = -1;
  let hover = null; // { l, j }
  let wave = -1; // capa hasta la que ha llegado la señal (decimal durante la animación)
  let visible = false;
  let raf = 0;
  const sparks = []; // chispas de ambiente que recorren conexiones

  function layout() {
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width;
    H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const compact = W < 520;
    const left = compact ? 64 : 96;
    const right = W - (compact ? 108 : 150);
    const top = 70;
    const bottom = H - 76;
    nodes = SIZES.map((n, l) => {
      const x = left + ((right - left) * l) / (SIZES.length - 1);
      return Array.from({ length: n }, (_, j) => ({ x, y: top + ((bottom - top) * (j + 0.5)) / n }));
    });
  }

  function color(alpha, warm) {
    const h = warm ? 30 : getHue();
    return `hsla(${h}, 100%, 72%, ${alpha})`;
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    const compact = W < 520;

    // Conexiones
    for (let l = 0; l < weights.length; l++) {
      const reached = wave >= l + 1 ? 1 : wave > l ? wave - l : 0;
      weights[l].forEach((row, j) => {
        row.forEach((w, i) => {
          const a = nodes[l][i];
          const b = nodes[l + 1][j];
          const strength = Math.abs(w * acts[l][i]);
          const isHover = hover && ((hover.l === l && hover.j === i) || (hover.l === l + 1 && hover.j === j));
          let alpha = 0.07 + Math.abs(w) * 0.08;
          if (reached > 0) alpha += strength * 0.55 * Math.min(1, reached);
          if (isHover) alpha = 0.35 + Math.abs(w) * 0.5;
          ctx.strokeStyle = color(alpha, w < 0);
          ctx.lineWidth = isHover ? 1.6 : 1 + strength * (reached > 0 ? 1.5 : 0);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();

          // Pulso que viaja por la conexión mientras pasa la señal
          if (reached > 0 && reached < 1 && strength > 0.15) {
            const p = reached;
            ctx.fillStyle = color(0.9, w < 0);
            ctx.beginPath();
            ctx.arc(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p, 2 + strength * 2, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      });
    }

    // Chispas de ambiente
    for (const s of sparks) {
      const a = nodes[s.l][s.i];
      const b = nodes[s.l + 1][s.j];
      ctx.fillStyle = color(0.6 * (1 - Math.abs(s.p - 0.5) * 2), false);
      ctx.beginPath();
      ctx.arc(a.x + (b.x - a.x) * s.p, a.y + (b.y - a.y) * s.p, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Neuronas
    nodes.forEach((layer, l) => {
      layer.forEach((n, j) => {
        const lit = wave >= l ? Math.abs(acts[l][j]) : 0;
        const isHover = hover && hover.l === l && hover.j === j;
        const isWinner = l === SIZES.length - 1 && j === winner && wave >= l;
        const breathe = reduceMotion ? 0 : Math.sin(t / 700 + l * 1.3 + j) * 0.6;
        const r = (l === 0 || l === SIZES.length - 1 ? 9 : 7) + lit * 3 + breathe + (isWinner ? 3 : 0);

        if (lit > 0.05 || isHover || isWinner) {
          const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, r * 3.2);
          g.addColorStop(0, color(0.35 * Math.max(lit, isHover ? 0.8 : 0, isWinner ? 1 : 0), false));
          g.addColorStop(1, color(0, false));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(n.x, n.y, r * 3.2, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = lit > 0.05 || isWinner ? color(0.25 + lit * 0.75, acts[l][j] < 0) : '#1a2453';
        ctx.strokeStyle = isHover || isWinner ? '#ffffff' : color(0.6, false);
        ctx.lineWidth = isHover || isWinner ? 2 : 1.2;
        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
    });

    // Etiquetas
    ctx.textBaseline = 'middle';
    ctx.font = `500 ${compact ? 12 : 13}px "Bricolage Grotesque", system-ui, sans-serif`;
    ctx.textAlign = 'right';
    nodes[0].forEach((n, j) => {
      ctx.fillStyle = hover && hover.l === 0 && hover.j === j ? '#fff' : '#a3abd6';
      ctx.fillText(INPUTS[j], n.x - 16, n.y);
    });
    ctx.textAlign = 'left';
    const last = SIZES.length - 1;
    nodes[last].forEach((n, j) => {
      const o = OUTPUTS[j];
      const isWinner = j === winner && wave >= last;
      ctx.font = `${isWinner ? 700 : 500} ${compact ? 12 : 14}px "Bricolage Grotesque", system-ui, sans-serif`;
      ctx.fillStyle = isWinner ? '#fff' : '#a3abd6';
      const label = compact ? o.emoji : `${o.emoji} ${o.name}`;
      ctx.fillText(label, n.x + 16, n.y - (probs && wave >= last ? 6 : 0));
      if (probs && wave >= last) {
        const p = probs[j];
        const bw = (compact ? 60 : 90) * p * Math.min(1, wave - last + 1);
        ctx.fillStyle = color(isWinner ? 0.95 : 0.4, false);
        ctx.fillRect(n.x + 16, n.y + 6, bw, 4);
        ctx.font = `500 11px "JetBrains Mono", ui-monospace, monospace`;
        ctx.fillStyle = '#a3abd6';
        ctx.fillText(`${Math.round(p * 100)} %`, n.x + 20 + bw, n.y + 8);
      }
    });

    // Etiqueta de la neurona bajo el ratón (capas ocultas)
    if (hover && hover.l > 0 && hover.l < last) {
      const n = nodes[hover.l][hover.j];
      const txt = `capa oculta ${hover.l} · activación ${acts[hover.l][hover.j].toFixed(2)}`;
      ctx.font = `500 12px "Bricolage Grotesque", system-ui, sans-serif`;
      const w = ctx.measureText(txt).width + 16;
      const x = Math.min(Math.max(8, n.x - w / 2), W - w - 8);
      ctx.fillStyle = 'rgba(10, 15, 38, 0.92)';
      ctx.fillRect(x, n.y - 38, w, 24);
      ctx.fillStyle = '#eceffd';
      ctx.textAlign = 'left';
      ctx.fillText(txt, x + 8, n.y - 26);
    }
  }

  let lastT = performance.now();
  function frame(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    if (!reduceMotion) {
      if (Math.random() < dt * 5 && sparks.length < 12) {
        const l = Math.floor(Math.random() * (SIZES.length - 1));
        sparks.push({ l, i: Math.floor(Math.random() * SIZES[l]), j: Math.floor(Math.random() * SIZES[l + 1]), p: 0 });
      }
      for (let k = sparks.length - 1; k >= 0; k--) {
        sparks[k].p += dt * 0.8;
        if (sparks[k].p >= 1) sparks.splice(k, 1);
      }
    }
    draw(t);
    raf = visible ? requestAnimationFrame(frame) : 0;
  }

  function start() {
    // Con "menos movimiento" no hay animación de ambiente: se dibuja solo cuando algo cambia.
    if (reduceMotion) {
      redraw();
      return;
    }
    if (!raf && visible) {
      lastT = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  function redraw() {
    if (!raf) draw(performance.now());
  }

  // Ratón / dedo: resaltar la neurona más cercana
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    let best = null;
    let bestD = 26;
    nodes.forEach((layer, l) =>
      layer.forEach((n, j) => {
        const d = Math.hypot(n.x - x, n.y - y);
        if (d < bestD) {
          bestD = d;
          best = { l, j };
        }
      })
    );
    hover = best;
    redraw();
  }
  canvas.addEventListener('pointermove', pick);
  canvas.addEventListener('pointerdown', pick);
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    redraw();
  });

  function think() {
    const { input, outBias } = makeInput();
    const all = forward(weights, input, outBias);
    acts = all;
    probs = all[all.length - 1];
    winner = probs.indexOf(Math.max(...probs));
    if (button.getAttribute('aria-disabled') === 'true') return;
    result.textContent = '';
    // aria-disabled en vez de disabled: así el foco del teclado no se pierde.
    button.setAttribute('aria-disabled', 'true');

    const finish = () => {
      wave = SIZES.length;
      const o = OUTPUTS[winner];
      const here = stage.closest('section').id === o.href.slice(1);
      const link = here ? '¡Ya estás aquí! 😄' : `<a href="${o.href}">Ir a ${o.name}</a>`;
      result.innerHTML = `La red dice: <strong>${o.emoji} ${o.name}</strong> (${Math.round(probs[winner] * 100)} %). ${link}`;
      button.removeAttribute('aria-disabled');
      button.textContent = 'Preguntar otra vez';
      redraw();
    };

    if (reduceMotion) {
      finish();
      return;
    }
    const t0 = performance.now();
    const total = 1800;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / total);
      wave = p * (SIZES.length - 1);
      redraw();
      if (p < 1) requestAnimationFrame(step);
      else finish();
    };
    requestAnimationFrame(step);
  }
  button.addEventListener('click', think);

  new ResizeObserver(() => {
    layout();
    redraw();
  }).observe(stage);

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) start();
  }).observe(stage);

  // Las fuentes llegan después del primer dibujo: volver a pintar cuando estén.
  document.fonts?.ready.then(redraw);
  layout();
  draw(performance.now());
}
