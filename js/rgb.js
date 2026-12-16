// Color "RGB" compartido por toda la página.
// El PC 3D y los detalles de la web (cursor, bordes, barra de progreso) usan el mismo tono,
// así que al pulsar "Cambiar luces" en el PC cambia el acento de toda la página.

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Modos: null = arcoíris; un número = tono fijo (0-360).
const MODES = [null, 190, 300, 28, 140];
const MODE_NAMES = ['Arcoíris', 'Cian', 'Magenta', 'Naranja', 'Verde'];

const state = {
  hue: 232,
  modeIndex: 0,
  listeners: new Set(),
};

export function getHue() {
  return state.hue;
}

export function isRainbow() {
  return MODES[state.modeIndex] === null;
}

/** Pasa al siguiente modo de luces y devuelve su nombre. */
export function nextMode() {
  state.modeIndex = (state.modeIndex + 1) % MODES.length;
  const fixed = MODES[state.modeIndex];
  if (fixed !== null) state.hue = fixed;
  applyCss();
  startLoop();
  state.listeners.forEach((fn) => fn(state.hue));
  return MODE_NAMES[state.modeIndex];
}

export function onChange(fn) {
  state.listeners.add(fn);
  return () => state.listeners.delete(fn);
}

function applyCss() {
  document.documentElement.style.setProperty('--rgb-h', state.hue.toFixed(1));
}

let last = 0;
let lastCss = 0;
let running = false;

// En arcoíris el tono gira despacio. Con color fijo o con "menos movimiento" no hay bucle:
// el color solo cambia al pulsar el botón.
function tick(now) {
  if (!isRainbow() || reduceMotion.matches) {
    running = false;
    return;
  }
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  state.hue = (state.hue + dt * 14) % 360;
  // Cambiar la variable CSS obliga al navegador a recalcular estilos: ~6 veces por segundo basta
  // (son saltos de 2°, imperceptibles).
  if (now - lastCss > 160) {
    applyCss();
    lastCss = now;
  }
  requestAnimationFrame(tick);
}

function startLoop() {
  if (running || !isRainbow() || reduceMotion.matches) return;
  running = true;
  last = performance.now();
  requestAnimationFrame(tick);
}

applyCss();
startLoop();
