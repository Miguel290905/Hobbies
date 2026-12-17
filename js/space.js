// Fondo de la página: el espacio. Negro, con estrellas que titilan.
// El cielo está quieto (la página se desplaza por encima).
// - Las estrellas se colocan directamente en coordenadas de pantalla: así la densidad es la misma
//   en un móvil que en un monitor grande.
// - Solo se anima cuando hace falta: si la pestaña está oculta se para, y con
//   "menos movimiento" se queda en una imagen fija.

import * as THREE from 'three';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Estrellas que titilan ---------- */
const starVertex = /* glsl */ `
  attribute float size;
  attribute float phase;
  attribute vec3 tint;
  uniform float time;
  uniform float pixelRatio;
  varying vec3 vTint;
  varying float vAlpha;
  varying float vSpike;
  void main() {
    vTint = tint;
    // Las grandes titilan más despacio y más; las pequeñas apenas.
    float amount = size > 3.0 ? 0.35 : 0.22;
    vAlpha = 1.0 - amount + amount * sin(time * (0.5 + phase * 1.6) + phase * 40.0);
    vSpike = size > 3.0 ? 1.0 : 0.0;
    // Las estrellas con destello necesitan más sitio para los rayos.
    gl_PointSize = size * pixelRatio * (size > 3.0 ? 4.0 : 1.0);
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;
const starFragment = /* glsl */ `
  uniform float fade;
  varying vec3 vTint;
  varying float vAlpha;
  varying float vSpike;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float a;
    if (vSpike > 0.5) {
      // Núcleo pequeño + halo + rayos en cruz
      float core = smoothstep(0.125, 0.0, d);
      float halo = exp(-d * 18.0) * 0.5;
      float rays = (exp(-abs(c.x) * 90.0) + exp(-abs(c.y) * 90.0)) * smoothstep(0.5, 0.0, d) * 0.55;
      a = core + halo + rays;
    } else {
      float core = smoothstep(0.5, 0.0, d);
      a = core * core;
    }
    gl_FragColor = vec4(vTint * a * vAlpha * fade, 1.0);
    #include <colorspace_fragment>
  }
`;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function initSpace(layer) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  layer.append(canvas);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'low-power' });
  } catch (err) {
    canvas.remove();
    throw err;
  }
  renderer.setClearColor(0x000000, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Las estrellas se colocan ya en coordenadas de pantalla: la cámara no interviene.
  const camera = new THREE.Camera();
  const scene = new THREE.Scene();

  /* --- Estrellas: tantas como pida el tamaño de la pantalla --- */
  const w0 = layer.clientWidth || innerWidth;
  const h0 = layer.clientHeight || innerHeight;
  const STARS = Math.round(Math.min(1500, Math.max(400, (w0 * h0) / 1100)));
  const pos = new Float32Array(STARS * 3);
  const size = new Float32Array(STARS);
  const phase = new Float32Array(STARS);
  const tint = new Float32Array(STARS * 3);
  for (let i = 0; i < STARS; i++) {
    pos.set([Math.random() * 2 - 1, Math.random() * 2 - 1, 0], i * 3);
    const r = Math.random();
    // Muchas diminutas, algunas medianas y muy pocas brillantes con destello.
    size[i] = r < 0.78 ? 0.9 + Math.random() * 0.9 : r < 0.985 ? 1.9 + Math.random() * 1.0 : 3.4 + Math.random() * 1.6;
    phase[i] = Math.random();
    const temp = Math.random();
    const c = temp < 0.12 ? [1.0, 0.82, 0.62] : temp < 0.4 ? [0.72, 0.83, 1.0] : [1, 1, 1];
    const bright = size[i] > 3 ? 1 : r < 0.78 ? 0.35 + Math.random() * 0.45 : 0.6 + Math.random() * 0.4;
    tint.set(c.map((x) => x * bright), i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  starGeo.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
  starGeo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  const starMat = new THREE.ShaderMaterial({
    vertexShader: starVertex,
    fragmentShader: starFragment,
    uniforms: { time: { value: 0 }, pixelRatio: { value: 1 }, fade: { value: 0 } },
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  /* --- Tamaño --- */
  function layout() {
    // Tamaño de la capa (100lvh): no cambia al aparecer o esconderse la barra del navegador del móvil.
    const w = layer.clientWidth || innerWidth;
    const h = layer.clientHeight || innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, Math.min(w, h) < 700 ? 1.5 : 1.25));
    renderer.setSize(w, h, false);
    starMat.uniforms.pixelRatio.value = renderer.getPixelRatio();
    requestRender();
  }

  /* --- Bucle: solo el brillo de las estrellas, a ~30 fps --- */
  let time = 0;
  let last = performance.now();
  let raf = 0;
  let visible = !document.hidden;
  let intro = reduceMotion ? 1 : 0;
  let shown = false;

  function frame(now) {
    raf = 0;
    if (!reduceMotion && now - last < 30) {
      requestRender();
      return;
    }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!reduceMotion) {
      time += dt;
      intro = Math.min(1, intro + dt / 2.2);
    }
    starMat.uniforms.fade.value = smooth(0, 1, intro);
    starMat.uniforms.time.value = time;
    renderer.render(scene, camera);
    if (!shown) {
      shown = true;
      layer.classList.add('is-ready');
    }
    if (!reduceMotion) requestRender();
  }

  function requestRender() {
    if (!raf && visible) raf = requestAnimationFrame(frame);
  }

  addEventListener('resize', layout);
  document.addEventListener('visibilitychange', () => {
    visible = !document.hidden;
    last = performance.now();
    requestRender();
  });

  layout();
}
