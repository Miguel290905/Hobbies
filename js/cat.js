// Gato de la sección "Animales": sigue el cursor con los ojos, parpadea y ronronea al acariciarlo.

import { loadCount, saveCount, showCount } from './store.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const FACTS = [
  'Los gatos pasan dormidos entre 12 y 16 horas al día.',
  'El ronroneo de un gato vibra más o menos entre 25 y 150 hercios.',
  'Los pulpos tienen tres corazones y la sangre azul.',
  'La huella de la nariz de cada perro es única, como nuestras huellas dactilares.',
  'Los cuervos reconocen caras humanas y las recuerdan durante años.',
  'Los gatos no notan el sabor dulce: no tienen el receptor que lo detecta.',
  'Las nutrias marinas a veces se dan la mano al dormir para que la corriente no las separe.',
  'Los elefantes son de los pocos animales que se reconocen a sí mismos en un espejo.',
];

const PURRS = ['Rrrrrr…', 'Purrrr 💕', 'Miau 😺', 'Rrrr… más, más', '¡Prrrrr!'];
const HEARTS = ['💖', '💕', '🧡', '💗', '✨'];

export function initCat(stage) {
  if (!stage) return;
  const button = stage.querySelector('.cat-button');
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
      const white = eye.querySelector('ellipse');
      const r = white.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = target.x - cx;
      const dy = target.y - cy;
      const dist = Math.hypot(dx, dy) || 1;
      // Hasta 8 unidades del SVG de desplazamiento; más cerca del ratón, menos se mueve.
      const amount = Math.min(8, dist / 25);
      const tx = (dx / dist) * amount;
      const ty = (dy / dist) * amount * 0.7;
      eye.querySelectorAll('.cat-pupil, .cat-glint').forEach((p) => {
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
    // Con teclado no hay coordenadas: los corazones salen de la cabeza del gato.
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
    }, 1600);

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

