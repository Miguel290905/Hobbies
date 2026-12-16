// Cafetera moka 3D de la sección "Café".
// "Preparar café": se enciende el fuego, se abre la tapa, el café sube, la moka sirve en la taza
// y vuelve al fogón. Todo con formas básicas de Three.js, sin modelos descargados.

import * as THREE from 'three';
import { createStage, contactShadow, radialTexture, readPartTexts, reduceMotion } from './stage.js';
import { loadCount, saveCount, showCount } from '../store.js';

const SEG = 8; // la moka clásica es octogonal
const V = (x, y) => new THREE.Vector2(x, y);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
/** Progreso 0→1 de un tramo [a, b] de la línea de tiempo. */
const span = (t, a, b) => smooth(clamp01((t - a) / (b - a)));

// Radio interior de la parte de arriba a una altura dada (para que el café "llene" la forma octogonal).
const upperRadius = (y) => 0.33 + ((y - 1.08) / (1.88 - 1.08)) * 0.2;

function buildScene(stage, texts) {
  const root = new THREE.Group();
  stage.pivot.add(root);

  const alu = new THREE.MeshStandardMaterial({ color: 0xd4d8de, metalness: 1, roughness: 0.3, side: THREE.DoubleSide });
  // El depósito "se calienta" cambiando su brillo: se fija el brillo base (negro) para que
  // el resaltado al pasar el ratón no se quede con el tono caliente.
  alu.userData.baseEmissive = new THREE.Color(0x000000);
  alu.userData.baseEmissiveIntensity = 1;
  const aluUpper = alu.clone();
  const aluLid = alu.clone();
  const aluJoint = new THREE.MeshStandardMaterial({ color: 0xa9aeb8, metalness: 1, roughness: 0.42 });
  const bakelite = new THREE.MeshStandardMaterial({ color: 0x15161c, metalness: 0, roughness: 0.55 });
  const coffeeMat = new THREE.MeshStandardMaterial({ color: 0x3a2112, roughness: 0.25, metalness: 0 });
  const cremaMat = new THREE.MeshStandardMaterial({ color: 0x4a2a14, roughness: 0.55, metalness: 0, envMapIntensity: 0.25 });

  /* --- Moka --- */
  // La moka gira alrededor de su centro (no de la base) para servir: "mokaPivot" es ese punto.
  const mokaPivot = new THREE.Group();
  const moka = new THREE.Group();
  moka.position.y = -1.0;
  mokaPivot.add(moka);
  root.add(mokaPivot);

  const boiler = new THREE.Mesh(
    new THREE.LatheGeometry([V(0, 0), V(0.52, 0), V(0.545, 0.03), V(0.47, 0.86), V(0.44, 0.9), V(0, 0.9)], SEG),
    alu
  );
  // Válvula de seguridad
  const valve = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshStandardMaterial({ color: 0xc9a25b, metalness: 1, roughness: 0.3 }));
  valve.position.set(0.47 * Math.sin(Math.PI / 8), 0.55, 0.47 * Math.cos(Math.PI / 8));
  const boilerGroup = new THREE.Group();
  boilerGroup.add(boiler, valve);
  moka.add(boilerGroup);

  const joint = new THREE.Mesh(
    new THREE.LatheGeometry([V(0.44, 0.9), V(0.37, 0.92), V(0.37, 1.04), V(0.4, 1.06), V(0, 1.06)], SEG),
    aluJoint
  );
  moka.add(joint);

  // Colector: hueco por dentro (pared exterior y pared interior) para que se vea el café subir.
  const upperGeo = new THREE.LatheGeometry(
    [V(0, 1.08), V(0.4, 1.06), V(0.42, 1.09), V(0.56, 1.87), V(0.58, 1.9), V(0.55, 1.9), V(0.53, 1.87), V(0.35, 1.1), V(0, 1.1)],
    SEG
  );
  const upper = new THREE.Mesh(upperGeo, aluUpper);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.48, 12), aluJoint.clone());
  column.position.y = 1.34;
  const spout = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 4), aluUpper);
  spout.rotation.z = -Math.PI / 2 - 0.35;
  spout.rotation.y = Math.PI / 4;
  spout.scale.set(1, 1, 0.5);
  spout.position.set(0.62, 1.86, 0);
  const spoutTip = new THREE.Object3D();
  spoutTip.position.set(0.72, 1.86, 0);

  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.54, 1.72, 0),
    new THREE.Vector3(-0.86, 1.7, 0),
    new THREE.Vector3(-0.96, 1.42, 0),
    new THREE.Vector3(-0.84, 1.18, 0),
    new THREE.Vector3(-0.44, 1.16, 0),
  ]);
  const handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 32, 0.055, 10, false), bakelite);
  const handleGroup = new THREE.Group();
  handleGroup.add(handle);

  // Café dentro del colector: un octógono que sube.
  const upperCoffee = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.02, SEG), cremaMat);
  upperCoffee.visible = false;

  // Tapa con bisagra en el lado del asa
  const lidHinge = new THREE.Group();
  lidHinge.position.set(-0.57, 1.9, 0);
  const lid = new THREE.Mesh(new THREE.LatheGeometry([V(0.6, 0), V(0.58, 0.02), V(0.48, 0.1), V(0.18, 0.16), V(0, 0.17)], SEG), aluLid);
  lid.position.x = 0.57;
  // Material propio (no compartido con el asa) para que al señalar una pieza no se ilumine la otra.
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.1, 12), bakelite.clone());
  knob.position.set(0.57, 0.21, 0);
  lidHinge.add(lid, knob);

  const collector = new THREE.Group();
  collector.add(upper, column, spout, spoutTip, upperCoffee, lidHinge);
  moka.add(collector, handleGroup);

  mokaPivot.position.set(-0.75, 1.02, 0);
  const mokaHome = mokaPivot.position.clone();

  /* --- Fogón --- */
  const stove = new THREE.Group();
  const stoveBase = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.14, 40), new THREE.MeshStandardMaterial({ color: 0x1a1c24, metalness: 0.6, roughness: 0.5 }));
  stoveBase.position.y = -0.09;
  const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.06, 32), new THREE.MeshStandardMaterial({ color: 0x2b2e38, metalness: 0.8, roughness: 0.35 }));
  burner.position.y = -0.0;
  const grate = new THREE.Group();
  const grateMat = new THREE.MeshStandardMaterial({ color: 0x0c0d12, metalness: 0.4, roughness: 0.7 });
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.05), grateMat);
    bar.position.set(Math.cos((i * Math.PI) / 2) * 0.36, 0.0, Math.sin((i * Math.PI) / 2) * 0.36);
    bar.rotation.y = (-i * Math.PI) / 2;
    grate.add(bar);
  }
  const flames = new THREE.Group();
  const flameMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x3d7bff, emissiveIntensity: 3, transparent: true, opacity: 0.9, depthWrite: false });
  flameMat.userData.noHighlight = true;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.14, 6), flameMat);
    f.position.set(Math.cos(a) * 0.25, 0.07, Math.sin(a) * 0.25);
    f.rotation.z = -Math.cos(a) * 0.35;
    f.rotation.x = Math.sin(a) * 0.35;
    flames.add(f);
  }
  flames.scale.setScalar(0.001);
  flames.visible = false;
  const flameGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture('rgba(120,170,255,0.9)', 'rgba(120,170,255,0)'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  flameGlow.scale.set(1.4, 0.7, 1);
  flameGlow.position.y = 0.1;
  flameGlow.userData.ignoreRay = true;
  stove.add(stoveBase, burner, grate, flames, flameGlow);
  stove.position.set(-0.75, -0.02, 0);
  root.add(stove);
  const fireLight = new THREE.PointLight(0x5a8cff, 0, 2.5, 1.5);
  fireLight.position.set(-0.75, 0.25, 0.4);
  root.add(fireLight);

  /* --- Taza y plato --- */
  const cup = new THREE.Group();
  const ceramic = new THREE.MeshPhysicalMaterial({ color: 0xf4f1ec, roughness: 0.22, metalness: 0, clearcoat: 0.8, side: THREE.DoubleSide });
  const cupBody = new THREE.Mesh(
    new THREE.LatheGeometry([V(0, 0.04), V(0.24, 0.04), V(0.27, 0.07), V(0.34, 0.46), V(0.35, 0.48), V(0.32, 0.48), V(0.31, 0.45), V(0.24, 0.1), V(0, 0.1)], 40),
    ceramic
  );
  const cupHandle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 10, 24, Math.PI * 1.2), ceramic);
  cupHandle.position.set(0.36, 0.28, 0);
  cupHandle.rotation.z = -Math.PI * 0.6;
  const saucer = new THREE.Mesh(
    new THREE.LatheGeometry([V(0, 0), V(0.5, 0.0), V(0.56, 0.04), V(0.54, 0.05), V(0.46, 0.03), V(0, 0.03)], 40),
    ceramic
  );
  const cupCoffee = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.015, 40), cremaMat);
  cupCoffee.visible = false;
  cup.add(saucer, cupBody, cupHandle, cupCoffee);
  cup.position.set(1.15, -0.02, 0.15);
  root.add(cup);
  const cupRadius = (y) => 0.24 + ((y - 0.1) / (0.45 - 0.1)) * 0.07;

  /* --- Chorro de café al servir --- */
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.016, 1, 10), coffeeMat);
  stream.visible = false;
  root.add(stream);

  /* --- Vapor --- */
  const steamTex = radialTexture('rgba(255,255,255,0.55)', 'rgba(255,255,255,0)');
  const puffs = Array.from({ length: 26 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0, depthWrite: false }));
    s.userData = { life: 0, max: 1, vel: new THREE.Vector3(), alive: false };
    s.visible = false;
    root.add(s);
    return s;
  });

  const shadow = contactShadow(3.6, 2.0, 0.55);
  shadow.position.set(0.15, -0.16, 0.05);
  root.add(shadow);

  stage.addPart('deposito', boilerGroup, texts.deposito);
  stage.addPart('filtro', joint, texts.filtro);
  stage.addPart('colector', collector, texts.colector);
  stage.addPart('asa', handleGroup, texts.asa);
  stage.addPart('taza', cup, texts.taza);
  stage.addPart('fogon', stove, texts.fogon);

  return {
    root, moka: mokaPivot, mokaHome, lidHinge, upperCoffee, cupCoffee, cupRadius, cup, stream, spoutTip,
    flames, flameGlow, fireLight, puffs, alu,
  };
}

export function init(stageEl) {
  const section = stageEl.closest('section');
  const texts = readPartTexts(section);
  const stage = createStage(stageEl, {
    distance: 7.1,
    fov: 30,
    yaw: 0.3,
    pitch: 0.3,
    target: new THREE.Vector3(0.15, 0.95, 0),
    autoRotate: 0.08,
  });
  const { scene } = stage;

  const key = new THREE.DirectionalLight(0xffefd8, 1.7);
  key.position.set(3, 5, 4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x8fa0ff, 0.5);
  fill.position.set(-4, 2, 2);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffd9b0, 1.0);
  rim.position.set(-1, 3, -5);
  scene.add(rim);
  scene.add(new THREE.AmbientLight(0x50456a, 0.4));

  const s = buildScene(stage, texts);
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  // Calculado para que, con la moka inclinada 1 rad, el pico quede justo encima de la taza.
  const pourPos = new THREE.Vector3(0.0, 1.1, 0.12);

  /* --- Vapor --- */
  function emit(from, spread = 0.08) {
    const p = s.puffs.find((q) => !q.userData.alive);
    if (!p) return;
    p.userData.alive = true;
    p.userData.life = 0;
    p.userData.max = 1.6 + Math.random() * 1.2;
    p.position.copy(from).add(tmpA.set((Math.random() - 0.5) * spread, 0, (Math.random() - 0.5) * spread));
    p.userData.vel.set((Math.random() - 0.5) * 0.08, 0.35 + Math.random() * 0.2, (Math.random() - 0.5) * 0.08);
    p.visible = true;
  }
  function updateSteam(dt) {
    s.puffs.forEach((p) => {
      if (!p.userData.alive) return;
      p.userData.life += dt;
      const k = p.userData.life / p.userData.max;
      if (k >= 1) {
        p.userData.alive = false;
        p.visible = false;
        return;
      }
      p.position.addScaledVector(p.userData.vel, dt);
      p.position.x += Math.sin(p.userData.life * 3 + p.id) * dt * 0.05;
      p.scale.setScalar(0.18 + k * 0.5);
      p.material.opacity = Math.sin(k * Math.PI) * 0.4;
    });
  }

  /* --- Preparar café --- */
  const button = stageEl.querySelector('[data-action="brew"]');
  const counter = section.querySelector('.coffee-count');
  const KEY = 'hobbies.cafes';
  let count = loadCount(KEY);
  counter.textContent = count;

  const DURATION = 8.2;
  let brewing = false;
  let t = 0; // segundos desde que empezó la preparación
  let cupLevel = 0; // 0 vacía, 1 llena
  let cupSteam = 0; // segundos de vapor que le quedan a la taza
  let cupStart = 0; // nivel de la taza al empezar (si ya tenía café, se "bebe" primero)

  button.addEventListener('click', () => {
    if (brewing) return;
    brewing = true;
    t = 0;
    cupStart = cupLevel;
    // aria-disabled en vez de disabled: así el foco del teclado no se pierde.
    button.setAttribute('aria-disabled', 'true');
    button.textContent = 'Preparando…';
    stage.interacted();
  });

  function setUpperCoffee(level) {
    // level 0 → no se ve; 1 → colector casi lleno
    s.upperCoffee.visible = level > 0.01;
    const y = 1.12 + level * 0.5;
    const r = upperRadius(y) - 0.015;
    s.upperCoffee.position.y = y;
    s.upperCoffee.scale.set(r, 1, r);
  }

  function setCupCoffee(level) {
    s.cupCoffee.visible = level > 0.01;
    const y = 0.11 + level * 0.28;
    const r = s.cupRadius(y) - 0.012;
    s.cupCoffee.position.y = y;
    s.cupCoffee.scale.set(r, 1, r);
  }

  const heatColor = new THREE.Color();
  function step(dt, now) {
    const T = t;
    // 0.0–0.6 tapa se abre y fuego se enciende · 0.6–3.2 calienta y sube el café
    // 3.2–3.8 fuego fuera, tapa cerrada · 3.8–4.9 va a la taza · 4.9–6.6 sirve · 6.6–7.8 vuelve
    const fire = span(T, 0, 0.5) * (1 - span(T, 3.1, 3.6));
    s.flames.visible = fire > 0.01;
    const flicker = reduceMotion ? 1 : 0.85 + Math.sin(now / 40) * 0.08 + Math.random() * 0.07;
    s.flames.scale.set(1, Math.max(0.001, fire * flicker), 1);
    s.flameGlow.material.opacity = fire * 0.55;
    s.fireLight.intensity = fire * 3;
    // La base de la moka "se calienta" un poco
    heatColor.setRGB(0.05 * span(T, 0.6, 3), 0.012 * span(T, 0.6, 3), 0).multiplyScalar(1 - span(T, 3.2, 6));
    s.alu.emissive.copy(heatColor);

    // Con "menos movimiento" la moka no se mueve (ni tapa, ni viaje, ni inclinación): solo se llena la taza.
    const motion = reduceMotion ? 0 : 1;
    s.lidHinge.rotation.z = motion * 1.15 * (span(T, 0.1, 0.7) - span(T, 3.2, 3.8));

    const rise = span(T, 1.4, 3.2);
    const drain = span(T, 4.9, 6.6);
    setUpperCoffee(rise * (1 - drain * 0.85));

    // Borboteo: vibración y vapor saliendo del colector
    if (!reduceMotion && T > 2.2 && T < 3.3) {
      s.moka.position.x = s.mokaHome.x + Math.sin(now / 18) * 0.006;
      if (Math.random() < dt * 14) emit(tmpB.set(s.moka.position.x, 1.95, 0), 0.25);
    }

    // Ir a la taza, inclinarse, servir y volver
    const go = span(T, 3.8, 4.9);
    const back = span(T, 6.6, 7.8);
    const k = motion * go * (1 - back);
    s.moka.position.lerpVectors(s.mokaHome, pourPos, k);
    s.moka.rotation.z = motion * -1.0 * span(T, 4.4, 5.1) * (1 - span(T, 6.4, 7.1));

    // Si la taza ya tenía café, primero "se lo bebe" alguien.
    const before = cupStart * (1 - span(T, 0, 0.8));
    const pour = span(T, 5.0, 6.7);
    cupLevel = Math.max(before, pour);
    setCupCoffee(cupLevel);

    const pouring = !reduceMotion && T > 5.0 && T < 6.6;
    s.stream.visible = pouring;
    if (pouring) {
      s.spoutTip.getWorldPosition(tmpA);
      s.root.worldToLocal(tmpA);
      tmpB.set(s.cup.position.x, s.cup.position.y + 0.12 + cupLevel * 0.28, s.cup.position.z);
      const dir = tmpB.clone().sub(tmpA);
      const len = dir.length();
      s.stream.position.copy(tmpA).addScaledVector(dir, 0.5);
      s.stream.scale.set(1, len, 1);
      s.stream.quaternion.setFromUnitVectors(up, dir.normalize());
    }

    if (T >= DURATION) {
      brewing = false;
      s.moka.position.copy(s.mokaHome);
      s.moka.rotation.z = 0;
      cupSteam = 18;
      count += 1;
      saveCount(KEY, count);
      showCount(counter, count);
      button.removeAttribute('aria-disabled');
      button.textContent = 'Otro café';
    }
  }

  stage.onFrame((dt, now) => {
    if (brewing) {
      t += dt * (reduceMotion ? 3 : 1);
      step(dt, now);
    }
    if (cupSteam > 0 && !reduceMotion) {
      cupSteam -= dt;
      if (Math.random() < dt * 5) emit(tmpB.set(s.cup.position.x, 0.55, s.cup.position.z), 0.2);
    }
    updateSteam(dt);
  });

  stage.resize();
}
