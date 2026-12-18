// Punto de entrada: animación de la cabecera, navegación y carga perezosa de cada sección.
import './rgb.js';
import { initTerminal } from './terminal.js';
import { initNeural } from './neural.js';
import { initContact } from './contact.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Cabecera ---------- */

function splitTitle(title) {
  // Envuelve cada letra en un <span> para animarlas. El texto real queda en aria-label.
  const text = title.textContent.replace(/\s+/g, ' ').trim();
  title.setAttribute('aria-label', text);
  let i = 0;
  const wrap = (node) => {
    const frag = document.createDocumentFragment();
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        for (const ch of child.textContent) {
          if (ch === ' ') {
            frag.append(' ');
            continue;
          }
          const span = document.createElement('span');
          span.className = 'ch';
          span.textContent = ch;
          span.style.setProperty('--i', i++);
          span.setAttribute('aria-hidden', 'true');
          frag.append(span);
        }
      } else {
        const clone = child.cloneNode(false);
        clone.append(wrap(child));
        frag.append(clone);
      }
    });
    return frag;
  };
  const content = wrap(title);
  title.textContent = '';
  title.append(content);
  return [...title.querySelectorAll('.ch')];
}

function typeText(el, text, speed) {
  return new Promise((resolve) => {
    if (reduceMotion) {
      el.textContent = text;
      resolve();
      return;
    }
    let n = 0;
    const step = () => {
      el.textContent = text.slice(0, ++n);
      if (n < text.length) setTimeout(step, speed + Math.random() * speed);
      else resolve();
    };
    setTimeout(step, 350);
  });
}

function initHero() {
  const hero = document.querySelector('.hero');
  const title = hero.querySelector('.hero-title');
  const cmd = hero.querySelector('.boot-cmd');
  const letters = splitTitle(title);
  new IntersectionObserver(([entry]) => hero.classList.toggle('is-offscreen', !entry.isIntersecting)).observe(hero);

  // El titular no espera a que termine de escribirse el comando: aparece a la vez, para no tener
  // la página "vacía" más de un instante.
  typeText(cmd, cmd.dataset.text, 40);
  setTimeout(() => title.classList.add('is-in'), reduceMotion ? 0 : 500);
  setTimeout(() => hero.classList.add('is-ready'), reduceMotion ? 0 : 1000);

  // Las letras se iluminan con el color RGB al pasar el ratón cerca.
  if (!reduceMotion && window.matchMedia('(hover: hover)').matches) {
    title.addEventListener('pointermove', (e) => {
      letters.forEach((span) => {
        const r = span.getBoundingClientRect();
        const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
        span.classList.toggle('is-lit', d < 70);
      });
    });
    title.addEventListener('pointerleave', () => letters.forEach((s) => s.classList.remove('is-lit')));
  }
}

/* ---------- Navegación: sección activa y barra de progreso ---------- */

function initNav() {
  const nav = document.querySelector('.topnav');
  const links = [...nav.querySelectorAll('ul a')];
  const sections = links.map((a) => document.querySelector(a.getAttribute('href')));

  const hero = document.querySelector('.hero');
  const contact = document.querySelector('#contacto');
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        links.forEach((a) => a.removeAttribute('aria-current'));
        // En la cabecera o en contacto no hay ningún hobby activo.
        if (entry.target === hero || entry.target === contact) return;
        const link = links[sections.indexOf(entry.target)];
        link.setAttribute('aria-current', 'true');
        // En móvil la lista se desplaza: que el enlace activo quede a la vista.
        const ul = link.closest('ul');
        if (ul.scrollWidth > ul.clientWidth) {
          ul.scrollTo({ left: link.offsetLeft - ul.clientWidth / 2 + link.offsetWidth / 2, behavior: reduceMotion ? 'auto' : 'smooth' });
        }
      });
    },
    { rootMargin: '-45% 0px -50% 0px' }
  );
  [hero, ...sections, contact].forEach((s) => io.observe(s));

  let ticking = false;
  const update = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    nav.style.setProperty('--progress', max > 0 ? (scrollY / max).toFixed(4) : 0);
    ticking = false;
  };
  addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });
  update();
}

/* ---------- Luz que sigue al cursor dentro de las vitrinas ---------- */

function initSpotlights() {
  document.querySelectorAll('.stage').forEach((stage) => {
    stage.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect();
      stage.style.setProperty('--mx', `${e.clientX - r.left}px`);
      stage.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
    stage.addEventListener('pointerdown', () => stage.classList.add('was-touched'), { once: true });
  });
}

/* ---------- Escenas 3D: se cargan solo cuando se acercan a la pantalla ---------- */

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // solo era una prueba: liberar el contexto
    return !!gl;
  } catch {
    return false;
  }
}

const webgl = hasWebGL();

function initScenes() {
  const stages = document.querySelectorAll('[data-scene]');
  if (!webgl) {
    stages.forEach((s) => s.classList.add('no-webgl'));
    return;
  }
  const loaders = {
    pc: () => import('./scenes/pc.js'),
    espresso: () => import('./scenes/espresso.js'),
  };
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        const stage = entry.target;
        loaders[stage.dataset.scene]()
          .then((mod) => mod.init(stage))
          .catch((err) => {
            console.error(err);
            stage.classList.add('no-webgl');
          });
      });
    },
    { rootMargin: '400px 0px' }
  );
  stages.forEach((s) => io.observe(s));
}

/* ---------- Fondo: cielo estrellado ---------- */

function initSpace() {
  const layer = document.querySelector('.space');
  if (!layer || !webgl) return; // se queda el cielo de CSS
  // Se carga cuando la página ya está lista, para no retrasar lo primero que se ve.
  const start = () =>
    import('./space.js')
      .then((mod) => mod.initSpace(layer))
      .catch((err) => console.error(err));
  const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 200));
  if (document.readyState === 'complete') idle(start);
  else addEventListener('load', () => idle(start), { once: true });
}

/* ---------- Arranque ---------- */

initHero();
initNav();
initSpotlights();
initScenes();
initSpace();
initTerminal(document.querySelector('[data-terminal]'));
initNeural(document.querySelector('[data-neural]'));
initContact(document.querySelector('[data-contact]'));
