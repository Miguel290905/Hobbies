// Cafetera de bar (espresso de dos grupos) con molinillo, en 3D, para la sección "Café".
// - "Preparar café": se enciende la botonera, la aguja del manómetro sube a 9 bares,
//   caen dos chorros por cada portafiltros, se llenan las tazas y la lanza suelta vapor.
// - "Desmontar": la máquina se separa en todas sus piezas, como el PC.
// Todo está hecho con formas básicas de Three.js: no se descarga ningún modelo.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three';
import { createStage, contactShadow, radialTexture, readPartTexts, ease, reduceMotion } from './stage.js';
import { loadCount, saveCount, showCount } from '../store.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const span = (t, a, b) => smooth(clamp01((t - a) / (b - a)));

/* ---------- Materiales (una función por material: cada pieza tiene el suyo) ---------- */
const steel = () => new THREE.MeshStandardMaterial({ color: 0xd9dde3, metalness: 1, roughness: 0.22 });
const brushed = () => new THREE.MeshStandardMaterial({ color: 0xb9bec7, metalness: 1, roughness: 0.38 });
const chrome = () => new THREE.MeshStandardMaterial({ color: 0xf2f4f7, metalness: 1, roughness: 0.08 });
const paint = () =>
  new THREE.MeshPhysicalMaterial({ color: 0x8c1d2c, metalness: 0.25, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12 });
const black = () => new THREE.MeshStandardMaterial({ color: 0x15161b, metalness: 0.1, roughness: 0.5 });
const copper = () => new THREE.MeshStandardMaterial({ color: 0xc97b4a, metalness: 1, roughness: 0.3 });
const ceramic = () =>
  new THREE.MeshPhysicalMaterial({ color: 0xf5f2ec, roughness: 0.2, metalness: 0, clearcoat: 0.8, side: THREE.DoubleSide });

function box(w, h, d, mat, x = 0, y = 0, z = 0, r = 0) {
  const geo = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

function cyl(rt, rb, h, mat, seg = 32) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
}

/** Taza de espresso (con plato). Devuelve el grupo y la superficie del café para llenarla. */
function makeCup() {
  const g = new THREE.Group();
  const mat = ceramic();
  const body = new THREE.Mesh(
    new THREE.LatheGeometry([V2(0, 0.012), V2(0.065, 0.012), V2(0.075, 0.025), V2(0.095, 0.13), V2(0.1, 0.14), V2(0.088, 0.14), V2(0.084, 0.128), V2(0.066, 0.03), V2(0, 0.03)], 32),
    mat
  );
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.009, 8, 16, Math.PI * 1.2), mat);
  handle.position.set(0.105, 0.085, 0);
  handle.rotation.z = -Math.PI * 0.6;
  const saucer = new THREE.Mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.15, 0), V2(0.17, 0.014), V2(0.16, 0.018), V2(0.13, 0.01), V2(0, 0.01)], 32), mat);
  const coffee = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 0.006, 32),
    new THREE.MeshStandardMaterial({ color: 0x6b3f1f, roughness: 0.55, envMapIntensity: 0.25 })
  );
  coffee.visible = false;
  g.add(saucer, body, handle, coffee);
  return { group: g, coffee, radiusAt: (y) => 0.066 + ((y - 0.03) / (0.128 - 0.03)) * 0.018 };
}

/** Portafiltros: cacillo cromado, mango negro y dos caños por debajo. */
function makePortafilter() {
  const g = new THREE.Group();
  const basket = cyl(0.13, 0.12, 0.09, chrome());
  const lug = box(0.3, 0.02, 0.05, chrome(), 0, 0.03, 0);
  const neck = cyl(0.025, 0.03, 0.14, chrome(), 16);
  neck.rotation.x = Math.PI / 2;
  neck.position.set(0, 0, 0.18);
  const grip = cyl(0.035, 0.03, 0.3, black(), 20);
  grip.rotation.x = Math.PI / 2;
  grip.position.set(0, -0.01, 0.39);
  const spoutBody = cyl(0.04, 0.03, 0.05, chrome(), 16);
  spoutBody.position.y = -0.07;
  g.add(basket, lug, neck, grip, spoutBody);
  const tips = [-0.025, 0.025].map((x) => {
    const tip = cyl(0.012, 0.01, 0.05, chrome(), 12);
    tip.position.set(x, -0.11, 0);
    g.add(tip);
    const marker = new THREE.Object3D();
    marker.position.set(x, -0.14, 0);
    g.add(marker);
    return marker;
  });
  return { group: g, tips };
}

function buildMachine(stage, texts) {
  const root = new THREE.Group();
  stage.pivot.add(root);
  const explodable = [];
  const add = (id, object, offset, opts = {}) => {
    root.add(object);
    if (id) stage.addPart(id, object, texts[id], opts);
    explodable.push({ object, home: object.position.clone(), offset: new THREE.Vector3(...offset), spin: opts.spin || 0, homeRot: object.rotation.y });
  };

  // Medidas: la máquina mide 2,4 de ancho (x), ~1,3 de alto y 1,3 de fondo; el frente mira a +z.
  const W = 2.4;

  /* --- Chasis (no se mueve) --- */
  const chassis = new THREE.Group();
  chassis.add(box(W, 0.06, 1.3, brushed(), 0, 0.15, 0, 0.02)); // base
  chassis.add(box(W, 1.0, 0.06, brushed(), 0, 0.7, -0.62, 0.02)); // trasera
  chassis.add(box(W - 0.1, 0.62, 0.04, steel(), 0, 0.5, 0.08, 0.015)); // frente del cuerpo, detrás del hueco de las tazas
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const leg = cyl(0.05, 0.06, 0.12, black(), 16);
    leg.position.set(sx * 1.05, 0.06, sz * 0.5);
    chassis.add(leg);
  });
  root.add(chassis);
  stage.addOccluder(chassis);

  /* --- Barra de grupos (frontal superior, con la botonera) --- */
  const bar = new THREE.Group();
  bar.add(box(W, 0.36, 0.46, steel(), 0, 1.03, 0.25, 0.03));
  root.add(bar);
  stage.addOccluder(bar);

  /* --- Paneles laterales pintados --- */
  const panels = new THREE.Group();
  const panelL = box(0.05, 1.08, 1.3, paint(), -W / 2 - 0.025, 0.7, 0, 0.02);
  const panelR = box(0.05, 1.08, 1.3, paint(), W / 2 + 0.025, 0.7, 0, 0.02);
  // Los dos paneles son una sola "pieza" para la explicación, pero se separan hacia lados opuestos.
  const panelGroupL = new THREE.Group();
  panelGroupL.add(panelL);
  const panelGroupR = new THREE.Group();
  panelGroupR.add(panelR);
  panels.add(panelGroupL, panelGroupR);
  root.add(panels);
  stage.addPart('paneles', panels, texts.paneles);
  explodable.push({ object: panelGroupL, home: new THREE.Vector3(), offset: new THREE.Vector3(-0.75, 0.05, 0.1), spin: 0, homeRot: 0 });
  explodable.push({ object: panelGroupR, home: new THREE.Vector3(), offset: new THREE.Vector3(0.75, 0.05, 0.1), spin: 0, homeRot: 0 });

  /* --- Tapa superior con calientatazas y tazas boca abajo --- */
  const top = new THREE.Group();
  top.add(box(W, 0.04, 1.3, brushed(), 0, 1.23, 0, 0.015));
  const railMat = chrome();
  const rail = (len, x, z, rotY) => {
    const r = cyl(0.012, 0.012, len, railMat, 10);
    r.rotation.z = Math.PI / 2;
    r.rotation.y = rotY;
    r.position.set(x, 1.33, z);
    top.add(r);
  };
  rail(W - 0.2, 0, 0.55, 0);
  rail(W - 0.2, 0, -0.55, 0);
  rail(1.1, -(W - 0.2) / 2, 0, Math.PI / 2);
  rail(1.1, (W - 0.2) / 2, 0, Math.PI / 2);
  [[-0.7, 0.15], [-0.4, -0.2], [-0.1, 0.18], [0.3, -0.15], [0.65, 0.2]].forEach(([x, z]) => {
    const c = makeCup().group;
    c.rotation.x = Math.PI; // boca abajo
    c.position.set(x, 1.4, z);
    top.add(c);
  });
  add('calientatazas', top, [0, 1.25, -0.1]);

  /* --- Caldera (dentro) --- */
  const boiler = new THREE.Group();
  const tank = cyl(0.3, 0.3, 1.7, copper(), 40);
  tank.rotation.z = Math.PI / 2;
  const capL = new THREE.Mesh(new THREE.SphereGeometry(0.3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), copper());
  capL.scale.y = 0.35;
  capL.rotation.z = Math.PI / 2;
  capL.position.x = -0.85;
  const capR = capL.clone();
  capR.rotation.z = -Math.PI / 2;
  capR.position.x = 0.85;
  boiler.add(tank, capL, capR);
  [-0.55, 0.55].forEach((x) => {
    const pipe = cyl(0.03, 0.03, 0.42, copper(), 12);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(x, 0.05, 0.3);
    boiler.add(pipe);
  });
  const resistance = box(0.2, 0.08, 0.12, black(), -0.92, -0.12, 0);
  boiler.add(resistance);
  boiler.position.set(0, 0.86, -0.25);
  add('caldera', boiler, [0, 0.75, -0.75]);

  /* --- Bomba (dentro, abajo) --- */
  const pump = new THREE.Group();
  const motor = cyl(0.13, 0.13, 0.3, black(), 24);
  motor.rotation.z = Math.PI / 2;
  const head = box(0.16, 0.2, 0.2, brushed(), 0.22, 0, 0, 0.02);
  const fins = cyl(0.135, 0.135, 0.02, brushed(), 24);
  fins.rotation.z = Math.PI / 2;
  fins.position.x = -0.12;
  pump.add(motor, head, fins);
  pump.position.set(0.55, 0.32, -0.3);
  add('bomba', pump, [0.95, 0.95, -0.2], { spin: 0.4 });

  /* --- Centralita --- */
  const board = new THREE.Group();
  board.add(box(0.42, 0.04, 0.3, new THREE.MeshStandardMaterial({ color: 0x1f6b45, roughness: 0.6 }), 0, 0, 0));
  [[-0.1, 0.06], [0.08, -0.06], [0.12, 0.08]].forEach(([x, z]) => board.add(box(0.08, 0.05, 0.06, black(), x, 0.04, z)));
  const led = box(0.03, 0.02, 0.03, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x39ff88, emissiveIntensity: 2 }), -0.16, 0.03, -0.1);
  led.material.userData.noHighlight = true;
  board.add(led);
  board.position.set(-0.6, 0.22, -0.3);
  add('centralita', board, [-0.95, 1.05, -0.2], { spin: -0.4 });

  /* --- Grupos y portafiltros --- */
  const groups = new THREE.Group();
  const portafilters = [];
  const allTips = [];
  [-0.6, 0.6].forEach((x) => {
    const gh = new THREE.Group();
    const collar = cyl(0.15, 0.17, 0.1, chrome(), 40);
    collar.position.y = 0.8;
    const bell = cyl(0.12, 0.15, 0.08, chrome(), 40);
    bell.position.y = 0.73;
    gh.add(collar, bell);
    gh.position.x = x;
    gh.position.z = 0.28;
    groups.add(gh);

    const pf = makePortafilter();
    pf.group.position.set(x, 0.645, 0.28);
    pf.group.rotation.y = x < 0 ? 0.25 : -0.25;
    portafilters.push(pf.group);
    allTips.push(...pf.tips);
  });
  root.add(groups);
  stage.addPart('grupo', groups, texts.grupo);
  explodable.push({ object: groups, home: groups.position.clone(), offset: new THREE.Vector3(0, -0.05, 0.6), spin: 0, homeRot: 0 });
  const pfGroup = new THREE.Group();
  portafilters.forEach((p) => pfGroup.add(p));
  root.add(pfGroup);
  stage.addPart('portafiltro', pfGroup, texts.portafiltro);
  explodable.push({ object: pfGroup, home: pfGroup.position.clone(), offset: new THREE.Vector3(0, -0.3, 1.25), spin: 0, homeRot: 0 });

  /* --- Botoneras con luces --- */
  const keypads = new THREE.Group();
  const keyLeds = [];
  [-0.6, 0.6].forEach((x) => {
    const pad = box(0.36, 0.13, 0.03, black(), x, 1.06, 0.49, 0.01);
    keypads.add(pad);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.MeshStandardMaterial({ color: 0x2a2d36, emissive: 0xffb347, emissiveIntensity: 0.15, roughness: 0.4 });
      m.userData.noHighlight = true;
      const k = box(0.055, 0.055, 0.02, m, x - 0.12 + i * 0.08, 1.06, 0.51, 0.008);
      keypads.add(k);
      keyLeds.push(m);
    }
  });
  add('botonera', keypads, [0, 0.35, 0.55]);

  /* --- Manómetro --- */
  const gauge = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.018, 12, 40), chrome());
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.12, 40), new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.6 }));
  face.position.z = -0.005;
  const ticks = new THREE.Group();
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * 1.25 - (i / 12) * Math.PI * 1.5;
    const t = box(0.006, i % 3 === 0 ? 0.03 : 0.018, 0.002, black(), Math.cos(a) * 0.095, Math.sin(a) * 0.095, 0.001);
    t.rotation.z = a - Math.PI / 2;
    ticks.add(t);
  }
  const redZone = new THREE.Mesh(new THREE.RingGeometry(0.098, 0.108, 24, 1, Math.PI * 0.05, Math.PI * 0.25), new THREE.MeshBasicMaterial({ color: 0xd2352f }));
  redZone.position.z = 0.001;
  const needlePivot = new THREE.Group();
  const needle = box(0.008, 0.09, 0.004, new THREE.MeshStandardMaterial({ color: 0xc0262d }), 0, 0.04, 0.004);
  needlePivot.add(needle);
  needlePivot.position.z = 0.004;
  gauge.add(face, ticks, redZone, needlePivot, rim);
  gauge.position.set(0, 1.04, 0.49);
  add('manometro', gauge, [0, 0.55, 0.75]);
  const NEEDLE_ZERO = Math.PI * 0.75; // la aguja "en 0" apunta abajo a la izquierda
  const NEEDLE_SPAN = Math.PI * 1.5; // recorrido total de la escala (0 a 16 bares)
  needlePivot.rotation.z = NEEDLE_ZERO;

  /* --- Lanzas de vapor y agua caliente --- */
  const wand = (x, side) => {
    const g = new THREE.Group();
    const knob = cyl(0.05, 0.05, 0.06, black(), 20);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(x, 1.1, 0.5);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 0.85, 0.36),
      new THREE.Vector3(x + side * 0.08, 0.72, 0.45),
      new THREE.Vector3(x + side * 0.1, 0.45, 0.5),
      new THREE.Vector3(x + side * 0.1, 0.32, 0.5),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.018, 10, false), chrome());
    const tip = new THREE.Object3D();
    tip.position.set(x + side * 0.1, 0.3, 0.5);
    // El tubo es muy fino para apuntarle con el ratón: un cilindro invisible más gordo hace de "zona de hover".
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(x + side * 0.08, 0.6, 0.46);
    g.add(knob, tube, tip, hit);
    return { g, tip };
  };
  const steamWand = wand(1.02, 1);
  add('vapor', steamWand.g, [0.65, 0, 0.55]);
  const waterWand = wand(-1.02, -1);
  add('aguacaliente', waterWand.g, [-0.65, 0, 0.55]);

  /* --- Bandeja de goteo y rejilla --- */
  const tray = new THREE.Group();
  tray.add(box(W - 0.12, 0.07, 0.56, brushed(), 0, 0.21, 0.33, 0.02));
  const grate = new THREE.Group();
  for (let i = 0; i < 14; i++) grate.add(box(0.03, 0.012, 0.5, steel(), -1.05 + i * 0.162, 0.255, 0.33));
  tray.add(grate);
  add('bandeja', tray, [0, -0.15, 0.9]);

  /* --- Tazas bajo los grupos --- */
  const cups = new THREE.Group();
  const cupData = [-0.6, 0.6].map((x) => {
    const c = makeCup();
    c.group.position.set(x, 0.262, 0.28);
    c.group.rotation.y = x < 0 ? -0.5 : 0.5 + Math.PI;
    cups.add(c.group);
    return c;
  });
  add('tazas', cups, [0, -0.1, 1.85]);

  /* --- Molinillo (a la derecha) --- */
  const grinder = new THREE.Group();
  grinder.add(box(0.48, 0.12, 0.6, black(), 0, 0.06, 0, 0.03)); // base
  grinder.add(box(0.42, 0.62, 0.48, paint(), 0, 0.43, -0.03, 0.06)); // cuerpo
  const chute = box(0.1, 0.08, 0.14, chrome(), 0, 0.5, 0.25, 0.02);
  const fork = box(0.22, 0.02, 0.06, chrome(), 0, 0.3, 0.26, 0.006);
  const grinderTop = cyl(0.17, 0.2, 0.08, chrome(), 32);
  grinderTop.position.y = 0.78;
  grinder.add(chute, fork, grinderTop);
  grinder.position.set(1.95, 0, 0.05);
  add('molinillo', grinder, [1.0, 0, 0.2], { spin: -0.3 });

  const hopper = new THREE.Group();
  const glass = new THREE.Mesh(
    new THREE.LatheGeometry([V2(0.09, 0), V2(0.2, 0.28), V2(0.24, 0.42), V2(0.22, 0.43), V2(0.18, 0.3), V2(0.08, 0.02)], 32),
    new THREE.MeshPhysicalMaterial({ color: 0xffe2c0, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false })
  );
  const lid = cyl(0.245, 0.245, 0.03, black(), 32);
  lid.position.y = 0.44;
  hopper.add(glass, lid);
  // Granos de café dentro de la tolva
  const beanGeo = new THREE.SphereGeometry(0.022, 8, 6);
  const beanMat = new THREE.MeshStandardMaterial({ color: 0x3b2214, roughness: 0.45 });
  const beans = new THREE.InstancedMesh(beanGeo, beanMat, 90);
  const dummy = new THREE.Object3D();
  let n = 0;
  for (let i = 0; n < 90 && i < 600; i++) {
    const y = 0.03 + Math.random() * 0.25;
    const maxR = 0.09 + (y / 0.28) * 0.1;
    const r = Math.sqrt(Math.random()) * (maxR - 0.025);
    const a = Math.random() * Math.PI * 2;
    dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    dummy.scale.set(1, 0.7, 1.3);
    dummy.updateMatrix();
    beans.setMatrixAt(n++, dummy.matrix);
  }
  hopper.add(beans);
  hopper.position.set(1.95, 0.82, 0.05);
  add('tolva', hopper, [1.0, 0.95, 0.2]);

  /* --- Suelo y sombra --- */
  const shadow = contactShadow(4.6, 2.2, 0.6);
  shadow.position.set(0.3, 0.002, 0);
  root.add(shadow);

  return { root, explodable, needlePivot, NEEDLE_ZERO, NEEDLE_SPAN, keyLeds, allTips, cupData, steamTip: steamWand.tip, cups };
}

export function init(stageEl) {
  const section = stageEl.closest('section');
  const texts = readPartTexts(section);
  const target = new THREE.Vector3(0.3, 0.7, 0);
  const targetHome = target.clone();
  const targetExploded = new THREE.Vector3(0.3, 0.95, 0.35);
  const stage = createStage(stageEl, { distance: 7.2, fov: 30, yaw: 0.42, pitch: 0.24, target, autoRotate: 0.07, maxPitch: 0.8 });
  const { scene } = stage;

  const key = new THREE.DirectionalLight(0xfff1df, 1.8);
  key.position.set(3, 5, 4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x8fa0ff, 0.55);
  fill.position.set(-4, 2, 2);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffd9b0, 1.0);
  rim.position.set(-1, 3, -5);
  scene.add(rim);
  scene.add(new THREE.AmbientLight(0x50456a, 0.35));

  const m = buildMachine(stage, texts);

  /* --- Chorros de café --- */
  const streamMat = new THREE.MeshStandardMaterial({ color: 0x4a2814, roughness: 0.4, transparent: true, opacity: 0.95 });
  const streams = m.allTips.map(() => {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.004, 1, 8), streamMat);
    s.visible = false;
    m.root.add(s);
    return s;
  });

  /* --- Vapor --- */
  const steamTex = radialTexture('rgba(255,255,255,0.6)', 'rgba(255,255,255,0)');
  const puffs = Array.from({ length: 30 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0, depthWrite: false }));
    s.userData = { life: 0, max: 1, vel: new THREE.Vector3(), alive: false };
    s.visible = false;
    m.root.add(s);
    return s;
  });
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  function emit(from, spread, up = 0.35) {
    const p = puffs.find((q) => !q.userData.alive);
    if (!p) return;
    p.userData.alive = true;
    p.userData.life = 0;
    p.userData.max = 1.2 + Math.random() * 1.0;
    p.position.copy(from).add(tmp.set((Math.random() - 0.5) * spread, 0, (Math.random() - 0.5) * spread));
    p.userData.vel.set((Math.random() - 0.5) * 0.1, up + Math.random() * 0.2, (Math.random() - 0.5) * 0.1);
    p.visible = true;
  }
  function updateSteam(dt) {
    puffs.forEach((p) => {
      if (!p.userData.alive) return;
      p.userData.life += dt;
      const k = p.userData.life / p.userData.max;
      if (k >= 1) {
        p.userData.alive = false;
        p.visible = false;
        return;
      }
      p.position.addScaledVector(p.userData.vel, dt);
      p.scale.setScalar(0.08 + k * 0.3);
      p.material.opacity = Math.sin(k * Math.PI) * 0.45;
    });
  }

  /* --- Botones --- */
  const brewBtn = stageEl.querySelector('[data-action="brew"]');
  const explodeBtn = stageEl.querySelector('[data-action="explode"]');
  const counter = section.querySelector('.coffee-count');
  const KEY = 'hobbies.cafes';
  let count = loadCount(KEY);
  counter.textContent = count;

  // Desmontar
  let explodeT = 0;
  let explodeTarget = 0;
  // Preparar
  const DURATION = 7.2;
  let brewing = false;
  let t = 0;
  let level = 0; // nivel de las tazas 0..1
  let startLevel = 0;
  let cupSteam = 0;

  const setBusy = (btn, busy) => (busy ? btn.setAttribute('aria-disabled', 'true') : btn.removeAttribute('aria-disabled'));

  explodeBtn.addEventListener('click', () => {
    if (brewing) return; // mientras sale el café, mejor no desmontar nada
    explodeTarget = explodeTarget ? 0 : 1;
    explodeBtn.textContent = explodeTarget ? 'Montar' : 'Desmontar';
    explodeBtn.setAttribute('aria-pressed', String(!!explodeTarget));
    setBusy(brewBtn, !!explodeTarget);
    if (explodeTarget) stage.lookFrom(0.55);
    stage.state.autoRotatePaused = !!explodeTarget;
    stage.interacted();
  });

  brewBtn.addEventListener('click', () => {
    if (brewing || explodeTarget || explodeT > 0) return; // desmontada no se puede hacer café
    brewing = true;
    t = 0;
    startLevel = level;
    setBusy(brewBtn, true);
    setBusy(explodeBtn, true);
    brewBtn.textContent = 'Preparando…';
    stage.interacted();
  });

  function setLevel(v) {
    m.cupData.forEach((c) => {
      c.coffee.visible = v > 0.01;
      const y = 0.035 + v * 0.085;
      const r = c.radiusAt(y) - 0.004;
      c.coffee.position.y = y;
      c.coffee.scale.set(r, 1, r);
    });
  }

  function brewStep(dt, now) {
    const T = t;
    // 0–0.4 se encienden las teclas · 0.4–1.0 sube la presión · 1.0–4.2 caen los chorros
    // 4.2–4.8 baja la presión · 4.8–6.4 la lanza suelta vapor
    const keys = span(T, 0, 0.3) * (1 - span(T, 4.2, 4.6));
    m.keyLeds.forEach((mat, i) => {
      // Se ilumina el botón de "dos cafés" de cada grupo (el tercero)
      mat.emissiveIntensity = 0.15 + (i % 4 === 2 ? keys * 2.6 : 0);
    });
    const pressure = span(T, 0.4, 1.0) * (1 - span(T, 4.2, 4.8));
    const wobble = reduceMotion ? 0 : Math.sin(now / 60) * 0.015 * pressure;
    m.needlePivot.rotation.z = m.NEEDLE_ZERO - (9 / 16) * m.NEEDLE_SPAN * pressure + wobble;

    // Si las tazas ya tenían café, primero "alguien se lo bebe".
    const before = startLevel * (1 - span(T, 0, 0.6));
    const pour = span(T, 1.2, 4.2);
    level = Math.max(before, pour);
    setLevel(level);

    const flowing = T > 1.0 && T < 4.2;
    m.allTips.forEach((tip, i) => {
      const s = streams[i];
      s.visible = flowing;
      if (!flowing) return;
      tip.getWorldPosition(tmp);
      m.root.worldToLocal(tmp);
      const cup = m.cupData[i < 2 ? 0 : 1];
      cup.coffee.getWorldPosition(tmp2);
      m.root.worldToLocal(tmp2);
      tmp2.x = tmp.x; // el chorro cae recto
      tmp2.z = tmp.z;
      const len = Math.max(0.01, tmp.y - tmp2.y);
      s.position.set(tmp.x, tmp.y - len / 2, tmp.z);
      // Al empezar y al acabar, el chorro es un hilo más fino
      const thin = span(T, 1.0, 1.4) * (1 - span(T, 3.8, 4.2));
      s.scale.set(0.4 + thin * 0.6, len, 0.4 + thin * 0.6);
    });

    if (!reduceMotion && T > 4.8 && T < 6.4 && Math.random() < dt * 22) {
      m.steamTip.getWorldPosition(tmp);
      m.root.worldToLocal(tmp);
      emit(tmp, 0.05, -0.1);
    }

    if (T >= DURATION) {
      brewing = false;
      cupSteam = 15;
      count += 1;
      saveCount(KEY, count);
      showCount(counter, count);
      setBusy(brewBtn, false);
      setBusy(explodeBtn, false);
      brewBtn.textContent = 'Otro café';
    }
  }

  stage.onFrame((dt, now) => {
    if (brewing) {
      t += dt * (reduceMotion ? 2 : 1);
      brewStep(dt, now);
    }

    if (explodeT !== explodeTarget) {
      const speed = reduceMotion ? 10 : 0.8;
      explodeT = explodeTarget > explodeT ? Math.min(1, explodeT + dt * speed) : Math.max(0, explodeT - dt * speed);
      const k = ease(explodeT);
      m.explodable.forEach((p, i) => {
        // Cada pieza sale con un pequeño retraso; la misma curva al ir y al volver (sin saltos).
        const delay = (i / m.explodable.length) * 0.35;
        const kk = ease(clamp01((explodeT - delay) / (1 - delay)));
        p.object.position.copy(p.home).addScaledVector(p.offset, kk);
        p.object.rotation.y = p.homeRot + p.spin * kk;
      });
      stage.state.zoom = 1 + 0.45 * k;
      target.lerpVectors(targetHome, targetExploded, k);
      if (explodeT === 0 && explodeTarget === 0) setBusy(brewBtn, false);
    }
    if (explodeT > 0 && explodeT === explodeTarget && !reduceMotion) {
      m.explodable.forEach((p, i) => {
        p.object.position.y = p.home.y + p.offset.y + Math.sin(now / 900 + i) * 0.02;
      });
    }

    if (cupSteam > 0 && !reduceMotion) {
      cupSteam -= dt;
      if (Math.random() < dt * 6) {
        const c = m.cupData[Math.random() < 0.5 ? 0 : 1];
        c.coffee.getWorldPosition(tmp);
        m.root.worldToLocal(tmp);
        emit(tmp, 0.05, 0.25);
      }
    }
    updateSteam(dt);
  });

  setLevel(0);
  stage.resize();
}
