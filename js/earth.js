// Fondo de la página: la Tierra vista desde la órbita.
// Al bajar por la página el Sol se mueve: arriba es de día; a mitad la noche cruza el planeta
// (se encienden las ciudades y aparece una aurora en el polo norte); al llegar a Contacto amanece
// por detrás del horizonte.
// - Texturas: NASA Blue Marble y Earth's City Lights (dominio público, ver img/tierra/CREDITOS.txt).
// - Nubes, aurora, estrellas y Vía Láctea se generan con código (shaders), sin imágenes.
// - Solo se dibuja cuando hace falta: si la pestaña está oculta se para, y con "menos movimiento"
//   se queda en una imagen fija.

import * as THREE from 'three';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Ruido 3D (para nubes, aurora y Vía Láctea) ---------- */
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

/* ---------- Superficie: día, noche, océano que brilla, nubes con sombra ---------- */
const earthVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vPosObj;
  void main() {
    vUv = uv;
    vPosObj = position;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const earthFragment = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D dataMap;
  uniform vec3 sunDir;      // hacia el Sol, en el mundo
  uniform vec3 sunDirObj;   // lo mismo, en coordenadas del planeta (para la sombra de las nubes)
  uniform float time;
  uniform float exposure;
  uniform int octaves;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vPosObj;
  ${NOISE}

  // Nubes: ruido deformado, con más nubes en las latitudes medias y en el ecuador.
  float clouds(vec3 p) {
    vec3 q = p * 2.2 + vec3(time * 0.004, 0.0, time * 0.002);
    vec3 warp = vec3(fbm(q + 3.1, 2), fbm(q + 7.7, 2), fbm(q + 1.3, 2));
    float n = fbm(q * 1.7 + warp * 1.6, octaves);
    float lat = abs(p.y);
    float bands = 0.55 + 0.25 * smoothstep(0.35, 0.7, lat) + 0.12 * (1.0 - smoothstep(0.0, 0.18, lat));
    return smoothstep(0.58 - bands * 0.18, 0.84, n * bands + 0.22);
  }

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    vec3 L = normalize(sunDir);
    float ndl = dot(N, L);

    vec3 day = texture2D(dayMap, vUv).rgb;
    vec2 data = texture2D(dataMap, vUv).rg;
    float lights = data.r;
    float water = data.g;

    vec3 p = normalize(vPosObj);
    float c = clouds(p);
    float cShadow = clouds(normalize(p + normalize(sunDirObj) * 0.02));

    float lit = smoothstep(-0.06, 0.3, ndl);
    float twilight = exp(-pow(ndl * 5.0, 2.0));

    // Suelo: luz difusa suave y un poco de luz ambiente para que la noche no sea negro puro
    vec3 col = day * (max(ndl, 0.0) * 1.15 + 0.012);
    col *= 1.0 - 0.5 * cShadow * lit;

    // Océano: reflejo del Sol (el "brillo especular") y brillo rasante
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 0.0);
    float glint = pow(nh, 600.0) * 1.6 + pow(nh, 60.0) * 0.08;
    col += vec3(1.0, 0.9, 0.75) * glint * water * lit * (1.0 - c);

    // Nubes iluminadas, rosadas en el atardecer
    vec3 cloudCol = vec3(1.0) * (max(ndl, 0.0) * 1.05 + 0.015) + vec3(1.0, 0.45, 0.25) * twilight * 0.35 * lit;
    col = mix(col, cloudCol, c * 0.92);

    // Luces de las ciudades: solo de noche y algo tapadas por las nubes
    float night = 1.0 - smoothstep(-0.22, 0.04, ndl);
    col += vec3(1.0, 0.7, 0.38) * lights * lights * night * (1.0 - 0.75 * c) * 1.5;

    // Atmósfera vista sobre el planeta: neblina azul en el borde y franja cálida en el atardecer
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.5);
    vec3 atmo = mix(vec3(0.25, 0.55, 1.0), vec3(1.0, 0.42, 0.18), twilight * 0.8);
    col += atmo * fres * smoothstep(-0.25, 0.35, ndl) * 0.85;
    col += vec3(0.6, 0.22, 0.06) * twilight * 0.05;

    gl_FragColor = vec4(col * exposure, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ---------- Halo de la atmósfera (por fuera del planeta) ---------- */
const atmoVertex = /* glsl */ `
  varying vec3 vPosW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const atmoFragment = /* glsl */ `
  uniform vec3 center;
  uniform float radius;
  uniform float thickness;
  uniform vec3 sunDir;
  uniform float exposure;
  varying vec3 vPosW;
  void main() {
    vec3 rd = normalize(vPosW - cameraPosition);
    float t = dot(center - cameraPosition, rd);
    vec3 closest = cameraPosition + rd * t;
    float d = length(closest - center);
    float h = clamp((d - radius) / thickness, 0.0, 1.0);
    float glow = pow(1.0 - h, 3.0) * smoothstep(0.0, 0.02, h + 0.02);
    vec3 n = normalize(closest - center);
    float sf = dot(n, normalize(sunDir));
    float day = smoothstep(-0.25, 0.4, sf);
    float twilight = exp(-pow(sf * 3.5, 2.0));
    vec3 col = mix(vec3(0.02, 0.05, 0.14), vec3(0.3, 0.6, 1.0), day);
    col = mix(col, vec3(1.0, 0.45, 0.16), twilight * 0.75);

    // Cuando el Sol está detrás del planeta, el borde se enciende (dispersión hacia delante)
    float forward = pow(max(dot(rd, normalize(sunDir)), 0.0), 10.0);
    col += vec3(1.0, 0.75, 0.45) * forward * 1.4;
    float sunSide = 0.25 + 0.75 * pow(max(dot(rd, normalize(sunDir)) * 0.5 + 0.5, 0.0), 6.0);
    float a = glow * (0.1 + 0.8 * max(day, twilight * 0.9 * sunSide) + forward);
    gl_FragColor = vec4(col * a * exposure, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ---------- Aurora boreal: cortinas de luz alrededor del polo norte ---------- */
const auroraVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const auroraFragment = /* glsl */ `
  uniform float time;
  uniform vec3 sunDir;
  uniform vec3 center;
  uniform float strength;
  varying vec2 vUv;
  varying vec3 vPosW;
  ${NOISE}
  void main() {
    float u = vUv.x * 6.2831853;
    // Pliegues de la cortina: varias ondas que se mueven despacio
    float folds = fbm(vec3(cos(u) * 2.5, sin(u) * 2.5, time * 0.04), 4);
    float rays = noise3(vec3(vUv.x * 420.0, time * 0.3, 0.0)) * 0.6 + noise3(vec3(vUv.x * 140.0, time * 0.15, 3.0)) * 0.4;
    float curtain = smoothstep(0.3, 0.8, folds) * pow(rays, 1.6);
    float y = vUv.y;
    float vertical = smoothstep(0.0, 0.08, y) * pow(1.0 - y, 2.2);
    vec3 green = vec3(0.2, 1.0, 0.55);
    vec3 violet = vec3(0.7, 0.3, 1.0);
    vec3 col = mix(green, violet, smoothstep(0.35, 0.95, y));
    float night = smoothstep(0.1, -0.3, dot(normalize(vPosW - center), normalize(sunDir)));
    float a = curtain * vertical * night * strength * 0.9;
    gl_FragColor = vec4(col * a, 1.0);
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
  void main() {
    vTint = tint;
    float tw = 0.75 + 0.25 * sin(time * (0.6 + phase * 1.7) + phase * 40.0);
    vAlpha = tw;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * pixelRatio;
    gl_Position = projectionMatrix * mv;
  }
`;
const starFragment = /* glsl */ `
  uniform float fade;
  varying vec3 vTint;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float core = smoothstep(0.5, 0.0, d);
    float a = core * core * vAlpha * fade;
    gl_FragColor = vec4(vTint * a, 1.0);
    #include <colorspace_fragment>
  }
`;

/* ---------- Vía Láctea muy suave al fondo ---------- */
const skyFragment = /* glsl */ `
  uniform float fade;
  varying vec3 vDir;
  ${NOISE}
  void main() {
    vec3 d = normalize(vDir);
    vec3 bandNormal = normalize(vec3(0.35, 0.85, 0.4));
    float b = dot(d, bandNormal);
    float band = exp(-pow(b / 0.2, 2.0));
    float n = fbm(d * 4.0, 5);
    float dust = smoothstep(0.45, 0.8, fbm(d * 9.0 + 4.0, 4));
    vec3 col = mix(vec3(0.16, 0.12, 0.35), vec3(0.32, 0.36, 0.62), n);
    float a = band * (0.25 + 0.75 * n) * (1.0 - 0.6 * dust);
    gl_FragColor = vec4(col * a * 0.32 * fade, 1.0);
    #include <colorspace_fragment>
  }
`;
const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/* ---------- Sol (con destello) ---------- */
const sunFragment = /* glsl */ `
  uniform float intensity;
  varying vec2 vUv;
  void main() {
    vec2 c = vUv - 0.5;
    float d = length(c);
    float core = smoothstep(0.06, 0.0, d);
    float glow = exp(-d * 9.0) * 0.8 + exp(-d * 30.0);
    float ang = atan(c.y, c.x);
    float rays = pow(abs(cos(ang * 3.0)), 80.0) * exp(-d * 7.0) * 0.35 + pow(abs(cos(ang * 2.0 + 0.4)), 160.0) * exp(-d * 6.0) * 0.25;
    vec3 col = vec3(1.0, 0.86, 0.62) * (glow + rays) + vec3(1.0) * core * 2.0;
    // Se apaga antes del borde del plano: si no, se ve un cuadrado alrededor del Sol.
    col *= smoothstep(0.5, 0.32, d);
    gl_FragColor = vec4(col * intensity, 1.0);
    #include <colorspace_fragment>
  }
`;
const uvVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function initEarth(layer) {
  const small = Math.min(innerWidth, innerHeight) < 700;
  const big = Math.max(innerWidth, innerHeight) * Math.min(devicePixelRatio, 2) > 2200;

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
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);

  /* --- Cielo --- */
  const sky = new THREE.Group();
  scene.add(sky);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    uniforms: { fade: { value: 0 } },
    side: THREE.BackSide,
    depthWrite: false,
  });
  sky.add(new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), skyMat));

  const STARS = small ? 1400 : 2600;
  const pos = new Float32Array(STARS * 3);
  const size = new Float32Array(STARS);
  const phase = new Float32Array(STARS);
  const tint = new Float32Array(STARS * 3);
  const bandNormal = new THREE.Vector3(0.35, 0.85, 0.4).normalize();
  const v = new THREE.Vector3();
  for (let i = 0; i < STARS; i++) {
    // Un tercio de las estrellas se agrupa cerca de la Vía Láctea
    for (let tries = 0; tries < 8; tries++) {
      v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
      if (v.lengthSq() > 1 || v.lengthSq() < 0.01) continue;
      v.normalize();
      if (i % 3 !== 0 || Math.abs(v.dot(bandNormal)) < 0.25) break;
    }
    v.multiplyScalar(250);
    pos.set([v.x, v.y, v.z], i * 3);
    const r = Math.random();
    size[i] = r < 0.9 ? 1.2 + Math.random() * 1.6 : 3 + Math.random() * 2.5;
    phase[i] = Math.random();
    const temp = Math.random();
    const c = temp < 0.15 ? [1.0, 0.8, 0.6] : temp < 0.4 ? [0.75, 0.85, 1.0] : [1, 1, 1];
    const bright = 0.5 + Math.random() * 0.5;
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
    depthWrite: false,
  });
  sky.add(new THREE.Points(starGeo, starMat));

  /* --- Planeta --- */
  const earth = new THREE.Group(); // inclinado: el polo norte mira un poco hacia nosotros
  scene.add(earth);
  const spin = new THREE.Group(); // rotación sobre su eje
  earth.add(spin);
  earth.rotation.set(0.42, 0, -0.32);

  const loader = new THREE.TextureLoader();
  const dayMap = loader.load(`img/tierra/dia-${big ? 4096 : 2048}.webp`);
  dayMap.colorSpace = THREE.SRGBColorSpace;
  dayMap.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const dataMap = loader.load(`img/tierra/datos-${big ? 4096 : 2048}.webp`);
  dataMap.anisotropy = dayMap.anisotropy;
  let loaded = 0;
  const onTex = () => {
    loaded += 1;
    if (loaded === 2) {
      layer.classList.add('is-ready');
      requestRender();
    }
  };
  // TextureLoader no avisa si ya estaba cargada en caché, así que se comprueba la imagen.
  [dayMap, dataMap].forEach((t) => {
    const check = () => (t.image && t.image.complete !== false && t.image.width ? onTex() : setTimeout(check, 100));
    check();
  });

  const sunDir = new THREE.Vector3(0, 0, 1);
  const sunDirObj = new THREE.Vector3();
  const earthMat = new THREE.ShaderMaterial({
    vertexShader: earthVertex,
    fragmentShader: earthFragment,
    uniforms: {
      dayMap: { value: dayMap },
      dataMap: { value: dataMap },
      sunDir: { value: sunDir },
      sunDirObj: { value: sunDirObj },
      time: { value: 0 },
      exposure: { value: 1 },
      octaves: { value: small ? 4 : 5 },
    },
  });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, small ? 96 : 160, small ? 64 : 112), earthMat);
  spin.add(sphere);

  const atmoMat = new THREE.ShaderMaterial({
    vertexShader: atmoVertex,
    fragmentShader: atmoFragment,
    uniforms: {
      center: { value: new THREE.Vector3() },
      radius: { value: 1 },
      thickness: { value: 0.08 },
      sunDir: { value: sunDir },
      exposure: { value: 1 },
    },
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.09, 96, 64), atmoMat);
  earth.add(atmo);

  // Aurora: una cortina circular a unos 67° de latitud (el óvalo auroral), algo desplazada del polo.
  const lat = THREE.MathUtils.degToRad(68);
  const auroraMat = new THREE.ShaderMaterial({
    vertexShader: auroraVertex,
    fragmentShader: auroraFragment,
    uniforms: { time: { value: 0 }, sunDir: { value: sunDir }, center: { value: new THREE.Vector3() }, strength: { value: 0 } },
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const auroraGeo = new THREE.CylinderGeometry(Math.cos(lat) * 1.01, Math.cos(lat) * 1.08, 0.11, 256, 1, true);
  auroraGeo.translate(0, Math.sin(lat) * 1.0 + 0.06, 0);
  const aurora = new THREE.Mesh(auroraGeo, auroraMat);
  aurora.rotation.set(0.12, 0, 0.08);
  earth.add(aurora);

  /* --- Sol --- */
  const sunMat = new THREE.ShaderMaterial({
    vertexShader: uvVertex,
    fragmentShader: sunFragment,
    uniforms: { intensity: { value: 0 } },
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sunMat);
  scene.add(sun);

  /* --- Encuadre: el planeta asoma por la esquina inferior derecha (abajo en el móvil) --- */
  let earthR = 1;
  const center = new THREE.Vector3();
  function layout() {
    // Tamaño de la capa (100lvh): no cambia al aparecer o esconderse la barra del navegador del móvil.
    const w = layer.clientWidth || innerWidth;
    const h = layer.clientHeight || innerHeight;
    // Es un fondo suave (y con sombras encima del texto): no hace falta resolución completa.
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1 : 1.25));
    renderer.setSize(w, h, false);
    starMat.uniforms.pixelRatio.value = renderer.getPixelRatio();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    portrait = w / h < 0.9;
    // Radio en unidades de "media altura de pantalla"
    const rNdc = portrait ? Math.min(0.95, 1.25 * camera.aspect) : 1.12;
    earthR = rNdc * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 10;
    earth.scale.setScalar(earthR);
    atmoMat.uniforms.radius.value = earthR;
    atmoMat.uniforms.thickness.value = earthR * 0.06;
    requestRender();
  }

  // Al final de la página el planeta se aparta un poco a la derecha, para que su borde no cruce Contacto.
  let portrait = false;
  function placeEarth(p) {
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const D = 10;
    const away = smooth(0.72, 1, p);
    const ndcX = portrait ? 0.25 + 0.2 * away : 0.62 + 0.24 * away;
    const ndcY = portrait ? -0.95 - 0.1 * away : -1.08 - 0.06 * away;
    center.set(ndcX * tanH * camera.aspect * D, ndcY * tanH * D, -D);
    earth.position.copy(center);
    atmoMat.uniforms.center.value.copy(center);
    auroraMat.uniforms.center.value.copy(center);
  }

  /* --- Recorrido del Sol según el scroll --- */
  const f = new THREE.Vector3();
  const up = new THREE.Vector3();
  const right = new THREE.Vector3();
  const key = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const tmpQ = new THREE.Quaternion();
  const tmpV = new THREE.Vector3();

  function sunAt(p, out) {
    f.copy(camera.position).sub(center).normalize(); // del planeta hacia nosotros
    up.set(0, 1, 0).addScaledVector(f, -f.y).normalize();
    right.crossVectors(up, f).normalize();
    // Ángulo del borde del planeta visto desde la cámara: el Sol "sale" cuando lo supera.
    const limb = Math.asin(Math.min(0.999, earthR / camera.position.distanceTo(center)));
    // 0: día, luz desde delante a la izquierda · 1: atardecer (luz de lado)
    // 2: noche cerrada (Sol detrás, por debajo del borde) · 3: amanece por arriba a la derecha,
    //    donde no hay texto
    key[0].copy(f).multiplyScalar(0.55).addScaledVector(right, -0.7).addScaledVector(up, 0.45).normalize();
    key[1].copy(f).multiplyScalar(-0.15).addScaledVector(right, -1).addScaledVector(up, 0.2).normalize();
    // Dirección "detrás del planeta", inclinada un ángulo a hacia arriba-derecha: con a > limb ya se ve.
    const towards = tmpV.copy(up).multiplyScalar(Math.cos(0.1)).addScaledVector(right, Math.sin(0.1));
    const behindAt = (a, out) => out.copy(f).multiplyScalar(-Math.cos(a)).addScaledVector(towards, Math.sin(a)).normalize();
    behindAt(limb - 0.38, key[2]);
    behindAt(limb + 0.05, key[3]);
    // Tramos: día en la cabecera y Hardware; atardecer en Café y Linux; noche en IA y Animales; amanecer en Contacto.
    const stops = [0.1, 0.4, 0.66, 0.99];
    if (p <= stops[0]) return out.copy(key[0]);
    for (let i = 0; i < 3; i++) {
      if (p <= stops[i + 1]) {
        const t = smooth(stops[i], stops[i + 1], p);
        tmpQ.setFromUnitVectors(key[i], key[i + 1]);
        return out.copy(key[i]).applyQuaternion(new THREE.Quaternion().slerp(tmpQ, t)).normalize();
      }
    }
    return out.copy(key[3]);
  }

  /* --- Bucle --- */
  let target = 0;
  // Con "menos movimiento" el fondo es una imagen fija (atardecer con las primeras luces), sin seguir al scroll.
  const STILL = 0.5;
  let progress = reduceMotion ? STILL : 0;
  let time = 0;
  let last = performance.now();
  let raf = 0;
  let visible = !document.hidden;
  let lastScrollAt = 0;
  let intro = reduceMotion ? 1 : 0;

  const readScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    target = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
  };

  function frame(now) {
    raf = 0;
    const dt = Math.min(0.1, (now - last) / 1000);
    // Sin prisas: en reposo basta con ~30 fps; mientras se baja por la página, a tope.
    const busy = now - lastScrollAt < 600 || Math.abs(target - progress) > 0.0005 || intro < 1;
    if (!busy && now - last < 30 && !reduceMotion) {
      requestRender();
      return;
    }
    last = now;
    if (!reduceMotion) {
      time += dt;
      progress += (target - progress) * (1 - Math.exp(-dt * 3.5));
      if (layer.classList.contains('is-ready')) intro = Math.min(1, intro + dt / 2.2);
    }
    draw();
    if (!reduceMotion && visible) requestRender();
  }

  function draw() {
    const p = progress;
    placeEarth(p);
    sunAt(p, sunDir);
    // El planeta gira despacio con el scroll (y un poquito con el tiempo).
    spin.rotation.y = -1.9 + p * 1.15 + time * 0.0035;
    earth.updateMatrixWorld(true);
    sunDirObj.copy(sunDir).transformDirection(new THREE.Matrix4().copy(spin.matrixWorld).invert());

    const e = 0.35 + 0.65 * smooth(0, 1, intro);
    earthMat.uniforms.exposure.value = e * 0.72;
    earthMat.uniforms.time.value = time;
    atmoMat.uniforms.exposure.value = e;
    skyMat.uniforms.fade.value = smooth(0, 1, intro);
    starMat.uniforms.fade.value = smooth(0, 1, intro) * (0.55 + 0.45 * smooth(0.35, 0.7, p));
    starMat.uniforms.time.value = time;
    auroraMat.uniforms.time.value = time;
    auroraMat.uniforms.strength.value = smooth(0.45, 0.66, p) * (1 - 0.6 * smooth(0.92, 1, p)) * 1.25;
    sky.rotation.y = p * 0.25;
    sky.rotation.x = p * 0.08;

    // El Sol, muy lejos en su dirección: el planeta lo tapa hasta que "sale" por el borde.
    sun.position.copy(sunDir).multiplyScalar(150).add(camera.position);
    sun.quaternion.copy(camera.quaternion);
    sun.scale.setScalar(16);
    sunMat.uniforms.intensity.value = smooth(0.93, 0.995, p) * 1.1;
    sun.visible = p > 0.92;

    renderer.render(scene, camera);
  }

  function requestRender() {
    if (!raf && visible) raf = requestAnimationFrame(frame);
  }

  addEventListener('scroll', () => {
    if (reduceMotion) return;
    lastScrollAt = performance.now();
    readScroll();
    requestRender();
  }, { passive: true });
  addEventListener('resize', () => {
    readScroll();
    layout();
  });
  document.addEventListener('visibilitychange', () => {
    visible = !document.hidden;
    last = performance.now();
    requestRender();
  });
  // La página cambia de alto al abrir/cerrar los desplegables: recalcular el recorrido.
  if (!reduceMotion) {
    new ResizeObserver(() => {
      readScroll();
      requestRender();
    }).observe(document.body);
  }

  readScroll();
  layout();
}
