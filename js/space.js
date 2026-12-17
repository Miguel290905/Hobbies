// Fondo de la página: un cielo estrellado con la Vía Láctea.
// El cielo está quieto (la página se desplaza por encima); solo titilan las estrellas y,
// de vez en cuando, cruza una estrella fugaz.
// - Todo se coloca directamente en coordenadas de pantalla: así la densidad de estrellas es la misma
//   en un móvil que en un monitor grande.
// - La Vía Láctea se calcula una vez (ruido en un shader) y se guarda en una textura;
//   en cada fotograma solo se dibujan esa textura, las estrellas y la estrella fugaz.
// - Solo se anima cuando hace falta: si la pestaña está oculta se para, y con
//   "menos movimiento" se queda en una imagen fija (sin estrellas fugaces).

import * as THREE from 'three';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- La franja de la Vía Láctea (la misma en JS y en el shader) ----------
   Recta que cruza la pantalla en diagonal, de abajo a la izquierda hacia arriba a la derecha.
   Se mide en unidades de "alto de pantalla" para que no se deforme con la proporción. */
const BAND = { ax: 0.0, ay: 0.12, bx: 1.0, by: 0.98, width: 0.2 };

function bandDistance(u, v, aspect) {
  const px = u * aspect, py = v;
  const ax = BAND.ax * aspect, ay = BAND.ay;
  const dx = (BAND.bx - BAND.ax) * aspect, dy = BAND.by - BAND.ay;
  const len = Math.hypot(dx, dy);
  return Math.abs((px - ax) * dy - (py - ay) * dx) / len;
}

/* ---------- Ruido (para la Vía Láctea) ---------- */
const NOISE = /* glsl */ `
  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i + vec3(0, 0, 0)), hash3(i + vec3(1, 0, 0)), f.x),
                   mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
                   mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p, int octaves) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 6; i++) {
      if (i >= octaves) break;
      v += a * noise3(p);
      p = p * 2.03 + vec3(1.7, 9.2, 3.1);
      a *= 0.5;
    }
    return v;
  }
`;

const fullscreenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/* ---------- Vía Láctea (se dibuja una vez en una textura) ---------- */
const skyFragment = /* glsl */ `
  uniform float aspect;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vec2(vUv.x * aspect, vUv.y);
    vec2 a = vec2(${BAND.ax.toFixed(3)} * aspect, ${BAND.ay.toFixed(3)});
    vec2 dir = normalize(vec2(${(BAND.bx - BAND.ax).toFixed(3)} * aspect, ${(BAND.by - BAND.ay).toFixed(3)}));
    vec2 rel = p - a;
    float along = dot(rel, dir);
    float across = dot(rel, vec2(-dir.y, dir.x));

    // La franja ondula un poco y cambia de grosor a lo largo de su recorrido.
    float wobble = (fbm(vec3(along * 1.3, 0.0, 2.0), 3) - 0.5) * 0.12;
    float w = ${BAND.width.toFixed(3)} * (0.75 + 0.5 * fbm(vec3(along * 0.9, 5.0, 1.0), 3));
    float d = (across - wobble) / w;

    vec3 q = vec3(p * 3.2, 0.5);
    float n = fbm(q, 5);                         // nubes de estrellas
    float fine = fbm(q * 3.5 + 7.0, 4);           // grano fino
    float core = exp(-d * d * 1.6);
    float glow = exp(-d * d * 0.18);
    // Polvo oscuro: filamentos a lo largo del centro de la franja
    float lane = smoothstep(0.5, 0.75, fbm(vec3(along * 2.4, across * 9.0, 3.0), 5)) * exp(-pow((d + 0.15) / 0.55, 2.0));

    // Nubes grumosas: zonas densas y huecos, no una niebla uniforme.
    float clumps = smoothstep(0.32, 0.78, n);
    float body = core * (0.12 + 1.1 * clumps) * (0.6 + 0.8 * fine);
    body *= 1.0 - 0.9 * lane;

    vec3 deep = vec3(0.10, 0.11, 0.30);           // azul profundo del halo
    vec3 lavender = vec3(0.50, 0.44, 0.78);       // centro de la franja
    vec3 rose = vec3(0.62, 0.30, 0.55);           // nubes rosadas sueltas
    float roseMask = smoothstep(0.58, 0.78, fbm(q * 0.8 + 11.0, 4)) * core;

    vec3 col = deep * glow * 0.35 + lavender * body + rose * roseMask * 0.5;
    // Un leve tono violeta en la esquina contraria, para que el cielo no quede plano.
    float corner = exp(-length((vUv - vec2(0.05, 1.0)) * vec2(aspect, 1.0) * 1.6));
    col += vec3(0.20, 0.10, 0.35) * corner * 0.25;

    gl_FragColor = vec4(col * 0.17, 1.0);
  }
`;

/* ---------- La textura de la Vía Láctea, a pantalla completa ---------- */
const bakedFragment = /* glsl */ `
  uniform sampler2D map;
  uniform float fade;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(texture2D(map, vUv).rgb * fade, 1.0);
    #include <colorspace_fragment>
  }
`;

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

/* ---------- Estrella fugaz ---------- */
const meteorVertex = /* glsl */ `
  uniform vec2 start;     // en coordenadas de pantalla (-1..1)
  uniform vec2 dir;       // dirección (corregida por la proporción)
  uniform float aspect;
  uniform float headAt;   // distancia recorrida por la cabeza
  uniform float tail;     // largo de la estela
  uniform float thickness;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // x del plano: 0 = final de la estela, 1 = cabeza. y: grosor.
    float along = headAt - tail + uv.x * tail;
    vec2 side = vec2(-dir.y, dir.x);
    vec2 p = vec2(start.x * aspect, start.y) + dir * along + side * (uv.y - 0.5) * thickness;
    gl_Position = vec4(p.x / aspect, p.y, 0.0, 1.0);
  }
`;
const meteorFragment = /* glsl */ `
  uniform float alpha;
  varying vec2 vUv;
  void main() {
    float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
    float a = pow(vUv.x, 2.2) * across * across * alpha;
    vec3 col = mix(vec3(0.55, 0.65, 1.0), vec3(1.0), vUv.x);
    gl_FragColor = vec4(col * a, 1.0);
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
  renderer.setClearColor(0x03050d, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Todo se coloca ya en coordenadas de pantalla: la cámara no interviene.
  const camera = new THREE.Camera();
  const quad = new THREE.PlaneGeometry(2, 2);

  /* --- Vía Láctea: escena aparte que se dibuja en una textura --- */
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: skyFragment,
    uniforms: { aspect: { value: 1 } },
    depthTest: false,
    depthWrite: false,
  });
  const skyScene = new THREE.Scene();
  const skyMesh = new THREE.Mesh(quad, skyMat);
  skyMesh.frustumCulled = false;
  skyScene.add(skyMesh);
  // En media precisión para que un degradado tan oscuro no salga a escalones.
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });

  /* --- Escena que se dibuja en cada fotograma --- */
  const scene = new THREE.Scene();
  const bakedMat = new THREE.ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: bakedFragment,
    uniforms: { map: { value: target.texture }, fade: { value: 0 } },
    depthTest: false,
    depthWrite: false,
  });
  const backdrop = new THREE.Mesh(quad, bakedMat);
  backdrop.frustumCulled = false;
  backdrop.renderOrder = 0;
  scene.add(backdrop);

  /* --- Estrellas: tantas como pida el tamaño de la pantalla --- */
  const w0 = layer.clientWidth || innerWidth;
  const h0 = layer.clientHeight || innerHeight;
  const aspect0 = w0 / h0;
  const STARS = Math.round(Math.min(1800, Math.max(450, (w0 * h0) / 1000)));
  const pos = new Float32Array(STARS * 3);
  const size = new Float32Array(STARS);
  const phase = new Float32Array(STARS);
  const tint = new Float32Array(STARS * 3);
  for (let i = 0; i < STARS; i++) {
    // Más estrellas cerca de la Vía Láctea: se descartan algunas lejos de ella.
    let u, v;
    for (let tries = 0; tries < 6; tries++) {
      u = Math.random();
      v = Math.random();
      const d = bandDistance(u, v, aspect0) / BAND.width;
      if (Math.random() < 0.35 + 0.65 * Math.exp(-d * d * 0.8)) break;
    }
    pos.set([u * 2 - 1, v * 2 - 1, 0], i * 3);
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
  stars.renderOrder = 1;
  scene.add(stars);

  /* --- Estrella fugaz --- */
  const meteorMat = new THREE.ShaderMaterial({
    vertexShader: meteorVertex,
    fragmentShader: meteorFragment,
    uniforms: {
      start: { value: new THREE.Vector2() },
      dir: { value: new THREE.Vector2(1, 0) },
      aspect: { value: 1 },
      headAt: { value: 0 },
      tail: { value: 0.3 },
      thickness: { value: 0.004 },
      alpha: { value: 0 },
    },
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const meteor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), meteorMat);
  meteor.frustumCulled = false;
  meteor.renderOrder = 2;
  meteor.visible = false;
  scene.add(meteor);

  // La primera a los pocos segundos; luego cada 9–20 s.
  let nextMeteor = 4 + Math.random() * 4;
  let meteorT = -1;
  const METEOR_TIME = 0.9;
  function launchMeteor() {
    const m = meteorMat.uniforms;
    // Empieza en la mitad de arriba y cae en diagonal (hacia la izquierda o la derecha).
    const goRight = Math.random() < 0.5;
    m.start.value.set(goRight ? -0.6 + Math.random() * 0.9 : -0.3 + Math.random() * 0.9, 0.25 + Math.random() * 0.65);
    const ang = THREE.MathUtils.degToRad(goRight ? -(20 + Math.random() * 20) : 180 + 20 + Math.random() * 20);
    m.dir.value.set(Math.cos(ang), Math.sin(ang));
    m.tail.value = 0.22 + Math.random() * 0.12;
    meteorT = 0;
    meteor.visible = true;
  }
  function updateMeteor(dt) {
    if (meteorT < 0) {
      nextMeteor -= dt;
      if (nextMeteor <= 0) launchMeteor();
      return;
    }
    meteorT += dt;
    const t = meteorT / METEOR_TIME;
    const m = meteorMat.uniforms;
    m.headAt.value = 0.05 + t * 0.9;
    m.alpha.value = smooth(0, 0.15, t) * (1 - smooth(0.6, 1, t)) * 0.9;
    if (t >= 1) {
      meteorT = -1;
      meteor.visible = false;
      nextMeteor = 9 + Math.random() * 11;
    }
  }

  /* --- Tamaño --- */
  function layout() {
    // Tamaño de la capa (100lvh): no cambia al aparecer o esconderse la barra del navegador del móvil.
    const w = layer.clientWidth || innerWidth;
    const h = layer.clientHeight || innerHeight;
    const small = Math.min(w, h) < 700;
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.25));
    renderer.setSize(w, h, false);
    const pr = renderer.getPixelRatio();
    starMat.uniforms.pixelRatio.value = pr;
    meteorMat.uniforms.aspect.value = w / h;
    meteorMat.uniforms.thickness.value = (2.2 * 2) / h; // ~2 px CSS de grosor
    // Volver a calcular la Vía Láctea al nuevo tamaño (solo pasa al cambiar el tamaño de la ventana).
    skyMat.uniforms.aspect.value = w / h;
    const buf = renderer.getDrawingBufferSize(new THREE.Vector2());
    target.setSize(buf.x, buf.y);
    renderer.setRenderTarget(target);
    renderer.render(skyScene, camera);
    renderer.setRenderTarget(null);
    requestRender();
  }

  /* --- Bucle: brillo de las estrellas y estrella fugaz, a ~30 fps --- */
  let time = 0;
  let last = performance.now();
  let raf = 0;
  let visible = !document.hidden;
  let intro = reduceMotion ? 1 : 0;
  let shown = false;

  function frame(now) {
    raf = 0;
    // A ~30 fps basta, salvo mientras cruza una estrella fugaz (que se vea fluida).
    if (!reduceMotion && meteorT < 0 && now - last < 30) {
      requestRender();
      return;
    }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!reduceMotion) {
      time += dt;
      intro = Math.min(1, intro + dt / 2.2);
      if (intro >= 1) updateMeteor(dt);
    }
    const f = smooth(0, 1, intro);
    bakedMat.uniforms.fade.value = f;
    starMat.uniforms.fade.value = f;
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
