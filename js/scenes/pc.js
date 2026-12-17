// PC 3D de la sección "Hardware": torre con cristal, ventiladores RGB que giran,
// botón para desmontarlo pieza a pieza y explicación de cada pieza al pasar el ratón.
// Todo está hecho con formas básicas de Three.js: no se descarga ningún modelo.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three';
import { createStage, contactShadow, radialTexture, readPartTexts, ease, reduceMotion } from './stage.js';
import { getHue, isRainbow, nextMode } from '../rgb.js';

const metal = (color, rough = 0.45, metalness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness });

/** Material que brilla con luz propia (tiras y anillos RGB). */
function rgbMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.4 });
  m.userData.noHighlight = true;
  return m;
}

const glowTexture = radialTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');

/** Serigrafía de la tapa del procesador (texto oscuro sobre fondo transparente). */
function cpuLabelTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(30, 34, 48, 0.85)';
  g.textAlign = 'center';
  g.font = '700 44px system-ui, sans-serif';
  g.fillText('MIGUEL', 128, 92);
  g.font = '600 30px system-ui, sans-serif';
  g.fillText('CORE M8', 128, 140);
  g.font = '22px monospace';
  g.fillText('8C/16T 4.8GHz', 128, 186);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Ventilador con aspas que giran. Mira hacia +Z. */
function makeFan(size, ringMat) {
  const fan = new THREE.Group();
  const frameMat = metal(0x10131f, 0.6, 0.2);
  const t = size * 0.08;
  const frame = [
    [size, t, t, 0, size / 2 - t / 2],
    [size, t, t, 0, -size / 2 + t / 2],
    [t, size, t, size / 2 - t / 2, 0],
    [t, size, t, -size / 2 + t / 2, 0],
  ];
  frame.forEach(([w, h, d, x, y]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d * 1.6), frameMat);
    m.position.set(x, y, 0);
    fan.add(m);
  });

  const ring = new THREE.Mesh(new THREE.TorusGeometry(size * 0.43, size * 0.022, 8, 48), ringMat);
  fan.add(ring);

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(size * 1.5);
  halo.material.userData.noHighlight = true;
  halo.userData.ignoreRay = true;
  fan.add(halo);

  const rotor = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.13, size * 0.13, size * 0.1, 24), metal(0x1b2030, 0.5, 0.3));
  hub.rotation.x = Math.PI / 2;
  rotor.add(hub);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ff, roughness: 0.35, metalness: 0, transparent: true, opacity: 0.55 });
  const bladeGeo = new THREE.BoxGeometry(size * 0.3, size * 0.12, size * 0.01);
  for (let i = 0; i < 7; i++) {
    const holder = new THREE.Group();
    holder.rotation.z = (i / 7) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.x = size * 0.26;
    blade.rotation.x = 0.55;
    holder.add(blade);
    rotor.add(holder);
  }
  fan.add(rotor);
  fan.userData = { rotor, ring, halo, speed: 9 + Math.random() * 3 };
  return fan;
}

function buildPC(stage, texts) {
  const root = new THREE.Group();
  stage.pivot.add(root);

  const rgbMats = [];
  const newRgb = () => {
    const m = rgbMaterial();
    rgbMats.push(m);
    return m;
  };
  const fans = [];
  const explodable = []; // { object, home: Vector3, offset: Vector3, spin }

  // grow: cuánto crece la pieza al desmontar (para que las muy pequeñas se vean bien).
  const addExplodable = (object, offset, spin = 0, grow = 0) => {
    explodable.push({ object, home: object.position.clone(), offset: new THREE.Vector3(...offset), spin, grow, homeRot: object.rotation.y });
  };

  /* --- Caja --- */
  const caseMat = metal(0x161a2c, 0.42, 0.65);
  const caseGroup = new THREE.Group();
  const panel = (w, h, d, x, y, z, mat = caseMat) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) / 2.2), mat);
    m.position.set(x, y, z);
    caseGroup.add(m);
    return m;
  };
  panel(0.04, 2.1, 2.0, -0.48, 0, 0); // bandeja de la placa (detrás)
  panel(1.0, 0.05, 2.0, 0, 1.03, 0); // techo
  panel(1.0, 0.05, 2.0, 0, -1.03, 0); // suelo
  panel(1.0, 2.1, 0.04, 0, 0, -0.98); // trasera
  panel(1.0, 2.1, 0.05, 0, 0, 0.98, metal(0x0f1222, 0.5, 0.5)); // frontal
  // Patas
  [[-0.38, -0.8], [0.38, -0.8], [-0.38, 0.8], [0.38, 0.8]].forEach(([x, z]) => panel(0.16, 0.05, 0.16, x, -1.08, z, metal(0x0b0d18, 0.6, 0.3)));
  // Tira RGB vertical en el frontal
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.025, 1.7, 0.02), newRgb());
  strip.position.set(0.32, 0, 1.01);
  caseGroup.add(strip);
  // Botón de encendido
  const power = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 20), newRgb());
  power.position.set(0.32, 0.96, 0.6);
  caseGroup.add(power);
  root.add(caseGroup);
  stage.addOccluder(caseGroup);

  /* --- Panel de cristal --- */
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xaab8ff,
    metalness: 0,
    roughness: 0.04,
    transparent: true,
    opacity: 0.14,
    envMapIntensity: 2.2,
    clearcoat: 1,
    depthWrite: false,
  });
  const glass = new THREE.Mesh(new RoundedBoxGeometry(0.02, 2.04, 1.94, 2, 0.008), glassMat);
  glass.position.set(0.5, 0, 0);
  glass.renderOrder = 2;
  root.add(glass);
  stage.addPart('cristal', glass, texts.cristal, { lowPriority: true });
  addExplodable(glass, [1.3, 0.05, -0.7]);

  /* --- Placa base --- */
  const board = new THREE.Group();
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.35, 1.25), metal(0x1a2233, 0.55, 0.35));
  board.add(pcb);
  const detailMat = metal(0x2b3550, 0.35, 0.8);
  [[0.05, 0.12, 0.5, 0.04, 0.58, -0.05], [0.05, 0.4, 0.12, 0.04, 0.2, -0.5], [0.04, 0.22, 0.22, 0.04, -0.4, 0.3]].forEach(([w, h, d, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), detailMat);
    m.position.set(x, y, z);
    board.add(m);
  });
  // Ranuras PCIe
  for (let i = 0; i < 3; i++) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.7), metal(0x0b0e18, 0.7, 0.1));
    slot.position.set(0.03, -0.25 - i * 0.18, -0.1);
    board.add(slot);
  }
  // Zócalo del procesador (forma parte de la placa: se queda en ella al desmontar)
  const socket = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.27, 0.27), metal(0x8a93a8, 0.4, 0.85));
  socket.position.set(0.02, 0.3, -0.1);
  board.add(socket);
  const socketBed = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.21, 0.21), metal(0x14182a, 0.8, 0.1));
  socketBed.position.set(0.022, 0.3, -0.1);
  board.add(socketBed);
  board.position.set(-0.445, 0.25, -0.25);
  root.add(board);
  stage.addPart('placa', board, texts.placa);
  addExplodable(board, [0.12, 0, 0]);

  /* --- Procesador: sustrato verde, tapa metálica (IHS) con su serigrafía y el triangulito dorado --- */
  const cpu = new THREE.Group();
  const substrate = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.2, 0.2), metal(0x1f6b45, 0.6, 0.2));
  cpu.add(substrate);
  const ihs = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.16), metal(0xc3c9d6, 0.28, 0.95));
  ihs.position.x = 0.016;
  cpu.add(ihs);
  const label = new THREE.Mesh(
    new THREE.BoxGeometry(0.001, 0.13, 0.13),
    new THREE.MeshStandardMaterial({ map: cpuLabelTexture(), transparent: true, roughness: 0.5, metalness: 0.3 }),
  );
  label.position.x = 0.0265;
  cpu.add(label);
  const pin1 = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.022, 0.022), metal(0xd4a83a, 0.3, 1));
  pin1.position.set(0.008, -0.085, 0.085);
  pin1.rotation.x = Math.PI / 4;
  cpu.add(pin1);
  // Encajado en el zócalo, justo debajo de la base del disipador
  cpu.position.set(-0.414, 0.55, -0.35);
  root.add(cpu);
  stage.addPart('cpu', cpu, texts.cpu);
  addExplodable(cpu, [1.2, -0.05, -1.75], 0, 0.7);

  /* --- Disipador de torre con su ventilador --- */
  const cooler = new THREE.Group();
  const finMat = metal(0xb9c2d6, 0.3, 0.95);
  for (let i = 0; i < 16; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.012, 0.36), finMat);
    fin.position.set(0.25, -0.22 + i * 0.03, 0);
    cooler.add(fin);
  }
  const pipeMat = metal(0xc98a52, 0.25, 1);
  [-0.09, 0, 0.09].forEach((z) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.55, 10), pipeMat);
    pipe.position.set(0.25, 0, z);
    cooler.add(pipe);
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.2), metal(0x9aa3b5, 0.3, 0.9));
  base.position.set(0.072, 0, 0); // apoyada sobre la tapa del procesador
  cooler.add(base);
  const coolerFan = makeFan(0.46, newRgb());
  coolerFan.position.set(0.25, 0, 0.21);
  cooler.add(coolerFan);
  fans.push(coolerFan);
  cooler.position.set(-0.43, 0.55, -0.35);
  root.add(cooler);
  stage.addPart('disipador', cooler, texts.disipador);
  addExplodable(cooler, [0.75, 0.55, -1.25], 0.6);

  /* --- Memoria RAM --- */
  const ram = new THREE.Group();
  [0, 0.07].forEach((z) => {
    const stick = new THREE.Group();
    const pcbRam = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.6, 0.025), metal(0x23293d, 0.4, 0.7));
    stick.add(pcbRam);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.6, 0.03), newRgb());
    top.position.x = 0.15;
    stick.add(top);
    stick.position.z = z;
    ram.add(stick);
  });
  ram.position.set(-0.3, 0.55, 0.07);
  root.add(ram);
  stage.addPart('ram', ram, texts.ram);
  addExplodable(ram, [1.0, 0.6, -0.45], -0.5);

  /* --- Tarjeta gráfica --- */
  const gpu = new THREE.Group();
  const shroud = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.15, 1.15, 2, 0.03), metal(0x1d2236, 0.35, 0.7));
  gpu.add(shroud);
  const backplate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.012, 1.15), metal(0x2c3450, 0.3, 0.9));
  backplate.position.y = 0.085;
  gpu.add(backplate);
  const gpuStrip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, 0.9), newRgb());
  gpuStrip.position.set(0.255, 0.02, 0);
  gpu.add(gpuStrip);
  [-0.37, 0, 0.37].forEach((z) => {
    const f = makeFan(0.33, newRgb());
    f.rotation.x = Math.PI / 2;
    f.position.set(0, -0.085, z);
    f.userData.halo.visible = false;
    gpu.add(f);
    fans.push(f);
  });
  gpu.position.set(-0.18, -0.23, -0.12);
  root.add(gpu);
  stage.addPart('gpu', gpu, texts.gpu);
  addExplodable(gpu, [0.95, -0.05, -1.45], 0.35);

  /* --- SSD M.2 --- */
  const ssd = new THREE.Group();
  const ssdBody = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.07, 0.3), metal(0x3a4566, 0.3, 0.9));
  ssd.add(ssdBody);
  const ssdLabel = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.05, 0.2), newRgb());
  ssdLabel.position.x = 0.017;
  ssd.add(ssdLabel);
  ssd.position.set(-0.41, 0.05, -0.05);
  root.add(ssd);
  stage.addPart('ssd', ssd, texts.ssd);
  addExplodable(ssd, [0.55, 0.3, -0.35], 0.8);

  /* --- Fuente de alimentación --- */
  const psu = new THREE.Group();
  const psuBox = new THREE.Mesh(new RoundedBoxGeometry(0.8, 0.36, 0.72, 2, 0.02), metal(0x0e1120, 0.5, 0.6));
  psu.add(psuBox);
  const psuLabel = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.2, 0.4), metal(0x3c4566, 0.4, 0.7));
  psuLabel.position.x = 0.402;
  psu.add(psuLabel);
  const psuGlow = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.02, 0.4), newRgb());
  psuGlow.position.set(0.404, -0.12, 0);
  psu.add(psuGlow);
  psu.position.set(0, -0.8, -0.56);
  root.add(psu);
  stage.addPart('psu', psu, texts.psu);
  addExplodable(psu, [0.75, -0.35, -1.65]);

  /* --- Ventiladores de la caja --- */
  const caseFans = new THREE.Group();
  [0.62, 0, -0.62].forEach((y) => {
    const f = makeFan(0.56, newRgb());
    f.position.set(0, y, 0.9);
    f.rotation.y = Math.PI;
    caseFans.add(f);
    fans.push(f);
  });
  const rear = makeFan(0.5, newRgb());
  rear.position.set(-0.05, 0.6, -0.9);
  caseFans.add(rear);
  fans.push(rear);
  root.add(caseFans);
  stage.addPart('fans', caseFans, texts.fans);
  // Los ventiladores se separan por partes: los de delante hacia delante, el de atrás hacia atrás.
  caseFans.children.forEach((f, i) => addExplodable(f, i < 3 ? [0.1, 0, 0.7] : [0.1, 0.25, -0.75]));

  /* --- Luz interior que toma el color RGB --- */
  const inner = new THREE.PointLight(0xffffff, 2.2, 3.2, 1.6);
  inner.position.set(0.15, 0.1, 0.2);
  root.add(inner);

  /* --- Suelo --- */
  const shadow = contactShadow(2.6, 3.0, 0.6);
  shadow.position.y = -1.11;
  root.add(shadow);

  return { root, rgbMats, fans, explodable, inner, glass };
}

export function init(stageEl) {
  const section = stageEl.closest('section');
  const texts = readPartTexts(section);
  // Punto al que mira la cámara: al desmontar se desplaza hacia donde quedan las piezas.
  const target = new THREE.Vector3(0, -0.05, 0);
  const targetHome = target.clone();
  const targetExploded = new THREE.Vector3(0.35, 0.05, -0.65);
  const stage = createStage(stageEl, { distance: 7.4, fov: 30, yaw: 0.75, pitch: 0.28, target });
  const { scene } = stage;

  // Luces de estudio: principal cálida, relleno frío y contraluz para el borde.
  const key = new THREE.DirectionalLight(0xfff1e0, 1.6);
  key.position.set(4, 5, 3);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x8090ff, 0.6);
  fill.position.set(-4, 2, -2);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.9);
  rim.position.set(-2, 3, -5);
  scene.add(rim);
  scene.add(new THREE.AmbientLight(0x404a80, 0.35));

  const pc = buildPC(stage, texts);
  const color = new THREE.Color();

  function paintRgb(t) {
    const base = getHue();
    pc.rgbMats.forEach((m, i) => {
      // En arcoíris cada pieza va un poco desfasada; con color fijo todas iguales.
      const h = isRainbow() ? (base + i * 22 + t * 0.02) % 360 : base;
      color.setHSL(h / 360, 1, 0.5);
      m.emissive.copy(color);
    });
    pc.fans.forEach((f) => {
      f.userData.halo.material.color.copy(f.userData.ring.material.emissive);
    });
    color.setHSL(base / 360, 1, 0.6);
    pc.inner.color.copy(color);
  }

  /* --- Desmontar / montar --- */
  let explodeT = 0; // 0 montado, 1 desmontado
  let explodeTarget = 0;
  const btnExplode = stageEl.querySelector('[data-action="explode"]');
  btnExplode.addEventListener('click', () => {
    explodeTarget = explodeTarget ? 0 : 1;
    // Desmontado se ve mejor de lado (por el cristal) y quieto; al montar vuelve a girar solo.
    if (explodeTarget) stage.lookFrom(1.05);
    stage.state.autoRotatePaused = !!explodeTarget;
    btnExplode.textContent = explodeTarget ? 'Montar' : 'Desmontar';
    btnExplode.setAttribute('aria-pressed', String(!!explodeTarget));
    stage.interacted();
  });

  const btnRgb = stageEl.querySelector('[data-action="rgb"]');
  btnRgb.addEventListener('click', () => {
    const name = nextMode();
    btnRgb.textContent = `Luces: ${name}`;
    stage.interacted();
  });

  stage.onFrame((dt, t) => {
    // Las aspas giran; con "menos movimiento" se quedan quietas.
    if (!reduceMotion) pc.fans.forEach((f) => (f.userData.rotor.rotation.z -= f.userData.speed * dt));

    if (explodeT !== explodeTarget) {
      const speed = reduceMotion ? 10 : 0.9;
      explodeT = explodeTarget > explodeT ? Math.min(1, explodeT + dt * speed) : Math.max(0, explodeT - dt * speed);
      const k = ease(explodeT);
      pc.explodable.forEach((p, i) => {
        // Cada pieza sale con un pequeño retraso respecto a la anterior.
        const delay = i * 0.04;
        const kk = ease(THREE.MathUtils.clamp((explodeT - delay) / (1 - delay), 0, 1));
        // La misma curva al ir y al volver: si se pulsa a mitad, ninguna pieza salta.
        p.object.position.copy(p.home).addScaledVector(p.offset, kk);
        p.object.rotation.y = p.homeRot + p.spin * kk;
        if (p.grow) p.object.scale.setScalar(1 + p.grow * kk);
      });
      stage.state.zoom = 1 + 0.32 * k;
      pc.glass.material.opacity = 0.14 * (1 - 0.65 * k);
      target.lerpVectors(targetHome, targetExploded, k);
    }
    // Al desmontar, las piezas flotan un poco.
    if (explodeT > 0 && explodeT === explodeTarget && !reduceMotion) {
      pc.explodable.forEach((p, i) => {
        p.object.position.y = p.home.y + p.offset.y * ease(explodeT) + Math.sin(t / 900 + i) * 0.02 * explodeT;
      });
    }
    paintRgb(t);
  });

  paintRgb(0);
  stage.resize();
}
