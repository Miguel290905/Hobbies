// Hurón de la sección "Animales": sigue el cursor con los ojos, parpadea y, si lo acaricias,
// da saltitos de contento (el "baile de guerra" de los hurones) y hace "dook dook".

import { loadCount, saveCount, showCount } from './store.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Datos comprobados (diciembre de 2026): Fermilab, RAE, manual veterinario MSD y tablas veterinarias.
const FACTS = [
  'En 1971 una hurona llamada Felicia trabajó en Fermilab, un laboratorio de física de partículas de EE. UU.: recorría con un cordel atado las tuberías del acelerador para poder limpiarlas por dentro.',
  'Cuando están contentos dan saltitos de lado y hacen un ruidito que en inglés se llama «dooking».',
  'La palabra «hurón» viene del latín «fur», que significa ladrón. Les pega: les encanta llevarse y esconder cosas.',
  'Pueden dormir hasta 18 horas al día, repartidas en muchas siestas.',
  'Son mustélidos, de la misma familia que las nutrias, los tejones y las comadrejas.',
  'Al nacer, un hurón pesa entre 6 y 12 gramos, más o menos lo que una moneda de 2 €.',
  'Se domesticaron hace más de 2000 años y durante siglos se usaron para cazar conejos.',
  'En inglés, a un grupo de hurones se le llama «business».',
];

const PURRS = ['*dook dook dook*', '¡Saltitos de felicidad! 🐾', 'Dook… dook 💕', '*se hace una rosquilla*', '¡Más, más!'];
const HEARTS = ['💖', '💕', '🧡', '💗', '✨'];

export function initPet(stage) {
  if (!stage) return;
  const button = stage.querySelector('.pet-button');
  const eyes = [...stage.querySelectorAll('[data-eye]')];
  const hearts = stage.querySelector('.hearts');
  const purr = stage.querySelector('.purr');
  const section = stage.closest('section');
  const counter = section.querySelector('.pet-count');
  const factText = section.querySelector('.fact-text');
  const factBtn = section.querySelector('[data-action="fact"]');

  /* --- Ojos que siguen al cursor --- */
  let visible = false;
  let target = null;
  let rafPending = false;

  function lookAt() {
    rafPending = false;
    if (!target) return;
    eyes.forEach((eye) => {
      const ball = eye.querySelector('ellipse');
      const r = ball.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = target.x - cx;
      const dy = target.y - cy;
      const dist = Math.hypot(dx, dy) || 1;
      // El brillo del ojo se desplaza hacia el cursor (hasta 5 unidades del SVG): parece que mira.
      const amount = Math.min(5, dist / 30);
      const tx = (dx / dist) * amount;
      const ty = (dy / dist) * amount * 0.7;
      eye.querySelectorAll('.pet-glint').forEach((p) => {
        p.style.transform = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px)`;
      });
    });
  }

  window.addEventListener(
    'pointermove',
    (e) => {
      if (!visible) return;
      target = { x: e.clientX, y: e.clientY };
      if (!rafPending) {
        rafPending = true;
        requestAnimationFrame(lookAt);
      }
    },
    { passive: true }
  );

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    stage.classList.toggle('is-offscreen', !visible);
  }).observe(stage);

  /* --- Parpadeo --- */
  function blink() {
    if (visible && !stage.classList.contains('is-petted')) {
      eyes.forEach((eye) => {
        eye.classList.remove('is-blinking');
        void eye.getBBox();
        eye.classList.add('is-blinking');
      });
    }
    setTimeout(blink, 2500 + Math.random() * 3500);
  }
  if (!reduceMotion) setTimeout(blink, 2000);

  /* --- Caricias --- */
  const KEY = 'hobbies.caricias';
  let count = loadCount(KEY);
  counter.textContent = count;
  let pettedTimer = 0;

  function spawnHearts(x, y) {
    if (reduceMotion) return;
    for (let k = 0; k < 5; k++) {
      const h = document.createElement('span');
      h.className = 'heart';
      h.textContent = HEARTS[Math.floor(Math.random() * HEARTS.length)];
      h.style.left = `${x + (Math.random() - 0.5) * 60}px`;
      h.style.top = `${y + (Math.random() - 0.5) * 30}px`;
      h.style.setProperty('--dx', `${(Math.random() - 0.5) * 90}px`);
      h.style.setProperty('--rot', `${(Math.random() - 0.5) * 50}deg`);
      h.style.animationDelay = `${k * 70}ms`;
      h.addEventListener('animationend', () => h.remove());
      hearts.append(h);
    }
  }

  button.addEventListener('click', (e) => {
    const r = stage.getBoundingClientRect();
    // Con teclado no hay coordenadas: los corazones salen de la cabeza del hurón.
    const fromKeyboard = e.detail === 0;
    const x = fromKeyboard ? r.width / 2 : e.clientX - r.left;
    const y = fromKeyboard ? r.height * 0.35 : e.clientY - r.top;
    spawnHearts(x, y);

    stage.classList.add('is-petted');
    purr.textContent = PURRS[Math.floor(Math.random() * PURRS.length)];
    clearTimeout(pettedTimer);
    pettedTimer = setTimeout(() => {
      stage.classList.remove('is-petted');
      purr.textContent = '';
    }, 1700);

    count += 1;
    saveCount(KEY, count);
    showCount(counter, count);
    stage.classList.add('was-touched');
  });

  /* --- Datos curiosos --- */
  let factIndex = 0;
  factBtn.addEventListener('click', () => {
    factIndex = (factIndex + 1) % FACTS.length;
    factText.textContent = FACTS[factIndex];
  });
}

