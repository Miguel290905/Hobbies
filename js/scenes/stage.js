// Base común de las escenas 3D: renderer, cámara, giro arrastrando, piezas que se iluminan
// al pasar el ratón con su explicación, y bucle de dibujo que solo corre cuando la escena se ve.

import * as THREE from 'three';
import { RoomEnvironment } from 'three';

export const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Curva suave para las animaciones (entra y sale despacio). */
export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Textura de brillo redondo (para halos y sombras falsas), generada sin imágenes. */
export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sombra suave bajo el objeto: un plano con degradado, mucho más barato que sombras reales. */
export function contactShadow(width, depth, opacity = 0.55) {
  const mat = new THREE.MeshBasicMaterial({
    map: radialTexture('rgba(0,0,0,1)', 'rgba(0,0,0,0)'),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = -1;
  return mesh;
}

/** Lee las explicaciones de las piezas del HTML (<dl data-parts>): así el texto vive en un solo sitio. */
export function readPartTexts(section) {
  const texts = {};
  section.querySelectorAll('[data-parts] dt[data-part]').forEach((dt) => {
    texts[dt.dataset.part] = { title: dt.textContent.trim(), text: dt.nextElementSibling?.textContent.trim() || '' };
  });
  return texts;
}

export function createStage(stageEl, opts = {}) {
  const {
    fov = 32,
    distance = 7,
    target = new THREE.Vector3(0, 0, 0),
    pitch = 0.32,
    yaw = 0.7,
    minPitch = 0.05,
    maxPitch = 0.9,
    autoRotate = 0.12,
  } = opts;

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  stageEl.prepend(canvas);
  const tip = stageEl.querySelector('.stage-tip');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
  const pivot = new THREE.Group(); // lo que se gira al arrastrar
  scene.add(pivot);

  const state = {
    yaw,
    pitch,
    yawVel: 0,
    zoom: 1, // >1 aleja la cámara (p. ej. al desmontar el PC)
    fitScale: 1,
    dragging: false,
    lastInteraction: -1e9,
    yawTarget: null, // si tiene valor, la cámara gira sola hasta ese ángulo
    autoRotatePaused: false,
  };

  /** Gira la vista hasta un ángulo por el camino más corto (p. ej. para enseñar el PC desmontado de lado). */
  function lookFrom(angle) {
    const full = Math.PI * 2;
    let diff = (angle - state.yaw) % full;
    if (diff > Math.PI) diff -= full;
    if (diff < -Math.PI) diff += full;
    state.yawTarget = state.yaw + diff;
    state.yawVel = 0;
  }

  function placeCamera() {
    const d = distance * state.zoom * state.fitScale;
    camera.position.set(
      target.x + d * Math.cos(state.pitch) * Math.sin(state.yaw),
      target.y + d * Math.sin(state.pitch),
      target.z + d * Math.cos(state.pitch) * Math.cos(state.yaw)
    );
    camera.lookAt(target);
  }

  function resize() {
    const w = stageEl.clientWidth;
    const h = stageEl.clientHeight;
    if (!w || !h) return;
    const small = Math.min(w, h) < 500;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // En pantallas estrechas se aleja la cámara para que el objeto quepa entero.
    state.fitScale = Math.max(1, 1.12 / camera.aspect);
    camera.updateProjectionMatrix();
    placeCamera();
    renderOnce();
  }

  /* --- Arrastrar para girar --- */
  let lastX = 0;
  let lastY = 0;
  let downX = 0;
  let downY = 0;
  let pointerId = null;

  canvas.addEventListener('pointerdown', (e) => {
    pointerId = e.pointerId;
    lastX = downX = e.clientX;
    lastY = downY = e.clientY;
    state.dragging = true;
    state.yawVel = 0;
    state.yawTarget = null;
    state.lastInteraction = performance.now();
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('is-dragging');
    stageEl.classList.add('was-touched');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (state.dragging && e.pointerId === pointerId) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      state.yaw -= dx * 0.008;
      state.yawVel = -dx * 0.008;
      // En táctil, el movimiento vertical es para hacer scroll: solo el ratón cambia la inclinación.
      if (e.pointerType === 'mouse') state.pitch = THREE.MathUtils.clamp(state.pitch + dy * 0.005, minPitch, maxPitch);
      state.lastInteraction = performance.now();
      hideTip();
    } else if (e.pointerType === 'mouse') {
      hoverAt(e.clientX, e.clientY, false);
    }
  });
  const endDrag = (e) => {
    if (e.pointerId !== pointerId) return;
    state.dragging = false;
    pointerId = null;
    canvas.classList.remove('is-dragging');
    // Un toque sin arrastrar es "señalar una pieza" (en táctil no hay hover).
    if (e.type === 'pointerup' && Math.hypot(e.clientX - downX, e.clientY - downY) < 6) {
      hoverAt(e.clientX, e.clientY, e.pointerType !== 'mouse');
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', (e) => {
    // Con el dedo, el navegador lanza "pointerleave" justo al levantarlo: ahí no se debe cerrar la explicación.
    if (e.pointerType === 'mouse' && !state.dragging) {
      setHover(null);
      hideTip();
    }
  });

  /* --- Piezas con explicación --- */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hoverables = []; // meshes
  let hovered = null; // { id, meshes, info }
  let tipTimer = 0;
  let hoverEnabled = () => true;

  /**
   * Registra una pieza: todos sus meshes se iluminan juntos y muestran el mismo texto.
   * Los materiales que brillan por sí mismos (RGB, fuego…) se marcan con userData.noHighlight.
   */
  function addPart(id, object, info, { lowPriority = false } = {}) {
    const meshes = [];
    object.traverse((o) => {
      if (o.isMesh) {
        o.userData.partId = id;
        meshes.push(o);
        hoverables.push(o);
      }
    });
    parts.set(id, { id, object, meshes, info, lowPriority });
  }
  const parts = new Map();

  /** Objetos que no son piezas pero tapan a las que hay detrás (p. ej. los paneles de la caja). */
  function addOccluder(object) {
    object.traverse((o) => {
      if (o.isMesh) {
        o.userData.partId = null;
        hoverables.push(o);
      }
    });
  }

  function setHover(part) {
    if (hovered === part) return;
    const paint = (p, on) =>
      p?.meshes.forEach((m) => {
        const mat = m.material;
        if (!mat || mat.userData.noHighlight || !('emissive' in mat)) return;
        if (on) {
          mat.userData.baseEmissive ??= mat.emissive.clone();
          mat.userData.baseEmissiveIntensity ??= mat.emissiveIntensity;
          mat.emissive.set(0x5a6cff);
          mat.emissiveIntensity = 0.35;
        } else if (mat.userData.baseEmissive) {
          mat.emissive.copy(mat.userData.baseEmissive);
          mat.emissiveIntensity = mat.userData.baseEmissiveIntensity;
        }
      });
    paint(hovered, false);
    hovered = part;
    paint(hovered, true);
    canvas.classList.toggle('is-hovering', !!part);
    renderOnce();
  }

  function hoverAt(clientX, clientY, sticky) {
    if (!hoverEnabled()) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(hoverables, false).filter((h) => h.object.visible && !h.object.userData.ignoreRay);
    // Recorre lo que hay bajo el puntero de delante hacia atrás:
    // - una pieza normal gana;
    // - una pieza "de poca prioridad" (el cristal) deja ver lo que hay detrás;
    // - algo que tapa (la caja) corta la búsqueda.
    let part = null;
    let low = null;
    for (const h of hits) {
      const p = parts.get(h.object.userData.partId);
      if (!p) break;
      if (p.lowPriority) {
        low ??= p;
        continue;
      }
      part = p;
      break;
    }
    part ??= low;
    setHover(part);
    if (part && part.info) showTip(part.info, clientX - r.left, clientY - r.top, sticky);
    else hideTip();
  }

  function showTip(info, x, y, sticky) {
    if (!tip) return;
    // Solo se reescribe el texto si cambia de pieza; si no, solo se mueve.
    if (tip.dataset.title !== info.title) {
      const strong = document.createElement('strong');
      strong.textContent = info.title;
      tip.replaceChildren(strong, info.text);
      tip.dataset.title = info.title;
    }
    const w = stageEl.clientWidth;
    const h = stageEl.clientHeight;
    const tw = tip.offsetWidth || 240;
    const th = tip.offsetHeight || 60;
    const tx = Math.min(Math.max(8, x + 16), w - tw - 8);
    const ty = Math.min(Math.max(8, y - th - 12), h - th - 8);
    tip.style.setProperty('--tx', `${tx}px`);
    tip.style.setProperty('--ty', `${ty}px`);
    tip.classList.add('is-on');
    clearTimeout(tipTimer);
    if (sticky) {
      tipTimer = setTimeout(() => {
        hideTip();
        setHover(null);
      }, 3500);
    }
  }

  function hideTip() {
    tip?.classList.remove('is-on');
  }

  /* --- Bucle de dibujo --- */
  const updaters = new Set();
  let visible = false;
  let raf = 0;
  let lastT = performance.now();
  let firstFrame = true;

  function renderOnce() {
    renderer.render(scene, camera);
    if (firstFrame) {
      firstFrame = false;
      stageEl.classList.add('is-ready');
    }
  }

  function frame(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    if (!state.dragging) {
      // Inercia al soltar y giro automático lento cuando nadie toca la escena.
      if (state.yawTarget !== null) {
        const k = reduceMotion ? 1 : 1 - Math.pow(0.02, dt);
        state.yaw += (state.yawTarget - state.yaw) * k;
        if (Math.abs(state.yawTarget - state.yaw) < 0.001) state.yawTarget = null;
      } else {
        state.yaw += state.yawVel;
        state.yawVel *= 0.92;
        if (!reduceMotion && autoRotate && !state.autoRotatePaused && t - state.lastInteraction > 4000) state.yaw += autoRotate * dt;
      }
    }
    updaters.forEach((fn) => fn(dt, t));
    placeCamera();
    renderOnce();
    raf = visible && !document.hidden ? requestAnimationFrame(frame) : 0;
  }

  function start() {
    if (!raf && visible && !document.hidden) {
      lastT = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    start();
  }).observe(stageEl);
  document.addEventListener('visibilitychange', start);
  new ResizeObserver(resize).observe(stageEl);

  return {
    THREE,
    scene,
    camera,
    renderer,
    pivot,
    state,
    canvas,
    addPart,
    addOccluder,
    parts,
    onFrame: (fn) => updaters.add(fn),
    lookFrom,
    renderOnce,
    resize,
    setHoverEnabled: (fn) => (hoverEnabled = fn),
    clearHover: () => {
      setHover(null);
      hideTip();
    },
    interacted: () => (state.lastInteraction = performance.now()),
  };
}
