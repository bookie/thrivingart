import * as THREE from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { RoomEnvironment } from './vendor/environments/RoomEnvironment.js';
import { createStarryNight } from './paintings/starryNight.js';
import { createTheKiss } from './paintings/theKiss.js';
import { createPearlEarring } from './paintings/pearlEarring.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('scene');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- Core Three.js State (Deferred WebGL Creation) ---------------- */
let renderer = null;
let pmrem = null;
let controls = null;
let isSoftware = false;
let onDemandMode = reduceMotion;
let renderQueued = false;
let rafId = 0;

const scene = new THREE.Scene();
scene.environmentIntensity = 0.75;

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);
const DEFAULT_AZIMUTH = 0.22;
const DEFAULT_POLAR = Math.PI * 0.485;
const TARGET_Y = 0.05;

function baseDistForAspect(aspect) {
  return aspect < 0.9 ? 7.85 : 6.15;
}

function positionCameraFromSpherical(radius, theta, phi) {
  const sinPhi = Math.sin(phi);
  camera.position.set(
    radius * sinPhi * Math.sin(theta),
    TARGET_Y + radius * Math.cos(phi),
    radius * sinPhi * Math.cos(theta)
  );
  camera.lookAt(0, TARGET_Y, 0);
}
positionCameraFromSpherical(6.15, DEFAULT_AZIMUTH, DEFAULT_POLAR);

let targetDist = 6.15;
let customTargetDist = false;
let zoomAnimating = false;
let resetAnimating = false;
let isOrbiting = false;
let lastWireRender = 0;
let nextRenderAt = 0;
let onScreen = true;
let initialized = false;

/* ---------------- Lighting & Modes ---------------- */
const hemi = new THREE.HemisphereLight(0xfff4e6, 0x3a2e25, 0.58);
scene.add(hemi);

const key = new THREE.DirectionalLight(0xfff1de, 2.35);
key.position.set(-2.4, 3.8, 4.4);
key.castShadow = true;
key.shadow.mapSize.set(512, 512);
key.shadow.radius = 5;
key.shadow.bias = -0.0005;
Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 18 });
scene.add(key);

const rim = new THREE.DirectionalLight(0xd9e4ff, 0.80);
rim.position.set(3.8, 1.8, -2.5);
scene.add(rim);

const MODES = {
  gallery: {
    keyPos: new THREE.Vector3(-2.4, 3.8, 4.4),
    keyIntensity: 2.35,
    hemiIntensity: 0.58,
    rimIntensity: 0.80,
    envIntensity: 0.75,
  },
  raking: {
    keyPos: new THREE.Vector3(-5.4, 1.05, 1.20),
    keyIntensity: 4.15,
    hemiIntensity: 0.16,
    rimIntensity: 0.38,
    envIntensity: 0.28,
  },
  sculpt: {
    keyPos: new THREE.Vector3(-5.0, 2.2, 1.75),
    keyIntensity: 3.35,
    hemiIntensity: 0.24,
    rimIntensity: 0.65,
    envIntensity: 0.18,
  },
  wireframe: {
    keyPos: new THREE.Vector3(-2.0, 3.2, 4.5),
    keyIntensity: 1.95,
    hemiIntensity: 1.05,
    rimIntensity: 0.90,
    envIntensity: 0.55,
  },
};

let currentMode = 'gallery';
const lightTarget = {
  keyPos: MODES.gallery.keyPos.clone(),
  keyIntensity: MODES.gallery.keyIntensity,
  hemiIntensity: MODES.gallery.hemiIntensity,
  rimIntensity: MODES.gallery.rimIntensity,
  envIntensity: MODES.gallery.envIntensity,
};

function snapLightsToMode(mode) {
  const cfg = MODES[mode] || MODES.gallery;
  key.position.copy(cfg.keyPos);
  key.intensity = cfg.keyIntensity;
  hemi.intensity = cfg.hemiIntensity;
  rim.intensity = cfg.rimIntensity;
  scene.environmentIntensity = cfg.envIntensity;
  key.castShadow = mode !== 'wireframe';
}

/* ---------------- Material & Mode Registry ---------------- */
const materialRecords = [];
const instancedRecords = [];
const colorOnlyObjects = [];

function registerMaterial(mat, sculptOverrides = {}) {
  materialRecords.push({
    mat,
    orig: {
      color: mat.color ? mat.color.clone() : null,
      emissive: mat.emissive ? mat.emissive.clone() : null,
      emissiveIntensity: mat.emissiveIntensity ?? 0,
      metalness: mat.metalness ?? 0,
      roughness: mat.roughness ?? 0.6,
      clearcoat: mat.clearcoat ?? 0,
      clearcoatRoughness: mat.clearcoatRoughness ?? 0,
      sheen: mat.sheen ?? 0,
      iridescence: mat.iridescence ?? 0,
      vertexColors: Boolean(mat.vertexColors),
    },
    sculpt: sculptOverrides,
  });
}

function registerInstanced(mesh) {
  instancedRecords.push({ mesh, savedColor: mesh.instanceColor });
}

function registerColorOnly(obj) {
  colorOnlyObjects.push(obj);
}

function applyModeMaterials(mode) {
  const isSculpt = mode === 'sculpt';
  const isWire = mode === 'wireframe';

  for (const rec of materialRecords) {
    const { mat, orig, sculpt } = rec;
    if (isSculpt) {
      if (mat.color) mat.color.set(sculpt.color || '#e5ddd0');
      if (mat.emissive) {
        mat.emissive.set(0x000000);
        mat.emissiveIntensity = 0;
      }
      mat.vertexColors = false;
      if ('metalness' in mat) mat.metalness = sculpt.metalness ?? 0.04;
      if ('roughness' in mat) mat.roughness = sculpt.roughness ?? 0.68;
      if ('clearcoat' in mat) mat.clearcoat = sculpt.clearcoat ?? 0;
      if ('sheen' in mat) mat.sheen = 0;
      if ('iridescence' in mat) mat.iridescence = 0;
      mat.wireframe = false;
    } else {
      if (mat.color && orig.color) mat.color.copy(orig.color);
      if (mat.emissive && orig.emissive) {
        mat.emissive.copy(orig.emissive);
        mat.emissiveIntensity = orig.emissiveIntensity;
      }
      mat.vertexColors = orig.vertexColors;
      if ('metalness' in mat) mat.metalness = orig.metalness;
      if ('roughness' in mat) mat.roughness = orig.roughness;
      if ('clearcoat' in mat) mat.clearcoat = orig.clearcoat;
      if ('sheen' in mat) mat.sheen = orig.sheen;
      if ('iridescence' in mat) mat.iridescence = orig.iridescence;
      mat.wireframe = isWire;
    }
    mat.needsUpdate = true;
  }

  for (const rec of instancedRecords) {
    rec.mesh.instanceColor = isSculpt ? null : rec.savedColor;
    rec.mesh.material.needsUpdate = true;
  }

  for (const obj of colorOnlyObjects) {
    obj.visible = !isSculpt;
  }
}

/* ---------------- Ornate 3D Museum Frame Builder ---------------- */
const FRAME_THEMES = {
  vanGogh: {
    outer: { color: '#4d331d', roughness: 0.42, metalness: 0.25 },
    step:  { color: '#b48a3e', roughness: 0.30, metalness: 0.85 },
    border: 0.16,
  },
  klimt: {
    outer: { color: '#bd923a', roughness: 0.26, metalness: 0.90 },
    step:  { color: '#8a6522', roughness: 0.34, metalness: 0.82 },
    border: 0.17,
  },
  vermeer: {
    outer: { color: '#1b1815', roughness: 0.34, metalness: 0.12 },
    step:  { color: '#b68c3c', roughness: 0.28, metalness: 0.88 },
    border: 0.15,
  },
};

function createGalleryFrame(w, h, themeKey, backZ = -0.24, frontZ = 0.30) {
  const t = FRAME_THEMES[themeKey];
  const group = new THREE.Group();

  const outerMat = new THREE.MeshStandardMaterial({
    color: t.outer.color,
    roughness: t.outer.roughness,
    metalness: t.outer.metalness,
  });
  const stepMat = new THREE.MeshStandardMaterial({
    color: t.step.color,
    roughness: t.step.roughness,
    metalness: t.step.metalness,
  });
  const backMat = new THREE.MeshStandardMaterial({
    color: '#171412',
    roughness: 0.92,
    metalness: 0.02,
  });

  registerMaterial(outerMat, { color: '#cfc6b8', metalness: 0.02, roughness: 0.72 });
  registerMaterial(stepMat,  { color: '#dcd4c6', metalness: 0.02, roughness: 0.68 });
  registerMaterial(backMat,  { color: '#bfb6a8', metalness: 0.02, roughness: 0.80 });

  const b = t.border;
  const d = frontZ - backZ;
  const lip = 0.024;
  const innerW = w - lip * 2;
  const innerH = h - lip * 2;

  const back = new THREE.Mesh(new THREE.BoxGeometry(w + b * 1.8, h + b * 1.8, 0.06), backMat);
  back.position.z = backZ - 0.03;
  back.castShadow = true;
  back.receiveShadow = true;
  group.add(back);

  const fw = 0.045;
  const fd = d * 0.56;
  const filletZ = backZ + fd * 0.5;
  const fTop = new THREE.Mesh(new THREE.BoxGeometry(innerW + fw * 2, fw, fd), stepMat);
  fTop.position.set(0, innerH / 2 + fw / 2, filletZ);
  const fBot = new THREE.Mesh(new THREE.BoxGeometry(innerW + fw * 2, fw, fd), stepMat);
  fBot.position.set(0, -innerH / 2 - fw / 2, filletZ);
  const fLeft = new THREE.Mesh(new THREE.BoxGeometry(fw, innerH, fd), stepMat);
  fLeft.position.set(-innerW / 2 - fw / 2, 0, filletZ);
  const fRight = new THREE.Mesh(new THREE.BoxGeometry(fw, innerH, fd), stepMat);
  fRight.position.set(innerW / 2 + fw / 2, 0, filletZ);

  const ow = b - fw * 0.5;
  const outerZ = backZ + d * 0.5;
  const spanX = innerW + fw * 2 + ow * 2;
  const spanY = innerH + fw * 2;

  const oTop = new THREE.Mesh(new THREE.BoxGeometry(spanX, ow, d), outerMat);
  oTop.position.set(0, innerH / 2 + fw + ow / 2, outerZ);
  const oBot = new THREE.Mesh(new THREE.BoxGeometry(spanX, ow, d), outerMat);
  oBot.position.set(0, -innerH / 2 - fw - ow / 2, outerZ);
  const oLeft = new THREE.Mesh(new THREE.BoxGeometry(ow, spanY, d), outerMat);
  oLeft.position.set(-innerW / 2 - fw - ow / 2, 0, outerZ);
  const oRight = new THREE.Mesh(new THREE.BoxGeometry(ow, spanY, d), outerMat);
  oRight.position.set(innerW / 2 + fw + ow / 2, 0, outerZ);

  const ridgeW = ow * 0.42;
  const ridgeD = 0.036;
  const rZ = frontZ + ridgeD * 0.4;
  const rTop = new THREE.Mesh(new THREE.BoxGeometry(spanX - ow * 0.4, ridgeW, ridgeD), outerMat);
  rTop.position.set(0, innerH / 2 + fw + ow * 0.55, rZ);
  const rBot = new THREE.Mesh(new THREE.BoxGeometry(spanX - ow * 0.4, ridgeW, ridgeD), outerMat);
  rBot.position.set(0, -innerH / 2 - fw - ow * 0.55, rZ);
  const rLeft = new THREE.Mesh(new THREE.BoxGeometry(ridgeW, spanY + ow * 0.1, ridgeD), outerMat);
  rLeft.position.set(-innerW / 2 - fw - ow * 0.55, 0, rZ);
  const rRight = new THREE.Mesh(new THREE.BoxGeometry(ridgeW, spanY + ow * 0.1, ridgeD), outerMat);
  rRight.position.set(innerW / 2 + fw + ow * 0.55, 0, rZ);

  for (const part of [fTop, fBot, fLeft, fRight, oTop, oBot, oLeft, oRight, rTop, rBot, rLeft, rRight]) {
    part.castShadow = true;
    part.receiveShadow = true;
    group.add(part);
  }
  return group;
}

/* ---------------- Seeded RNG ---------------- */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ---------------- Lazy Painting Registry & Thumbnails ---------------- */
const ctx = {
  THREE,
  registerMaterial,
  registerInstanced,
  registerColorOnly,
  createGalleryFrame,
  makeRng,
};

const PIECES = [
  {
    title: 'Starry Night',
    meta: 'Vincent van Gogh, 1889 · Pure 3D Impasto Synthesis',
    make: createStarryNight,
  },
  {
    title: 'The Kiss',
    meta: 'Gustav Klimt, 1907–1908 · Pure 3D Gold-Leaf & Mosaic',
    make: createTheKiss,
  },
  {
    title: 'Girl with a Pearl Earring',
    meta: 'Johannes Vermeer, c. 1665 · Pure 3D Bust & Baroque Pearl',
    make: createPearlEarring,
  },
];

const pedestal = new THREE.Group();
scene.add(pedestal);

const pieces = PIECES.map((p) => ({
  ...p,
  built: null,
  holder: null,
  update: null,
  s: 0,
  target: 0,
}));

const THUMB_DISTS = [4.55, 4.10, 4.18];

let last = 0;
let elapsed = 0;
let lastRenderedAt = 0;
let slowFrameStreak = 0;
const tmpLightTarget = new THREE.Vector3();
const tmpOffset = new THREE.Vector3();
const resetGoal = new THREE.Vector3();

function renderDemandFrame() {
  renderQueued = false;
  if (!initialized || !renderer || !controls || !onScreen || document.hidden) return;
  const active = pieces[current];
  if (active && active.update) active.update(elapsed);
  controls.update();
  renderer.render(scene, camera);
}

function scheduleRender() {
  if (!initialized || !onDemandMode || renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(renderDemandFrame);
}

function captureSingleThumbnail(idx) {
  const thumb = document.getElementById(`thumb-${idx}`);
  const p = pieces[idx];
  if (!thumb || !p || !p.holder || !renderer) return;

  const pr = renderer.getPixelRatio();
  const savedW = canvas.width;
  const savedH = canvas.height;
  const savedAspect = camera.aspect;
  const savedCamPos = camera.position.clone();
  const savedTarget = controls ? controls.target.clone() : new THREE.Vector3(0, TARGET_Y, 0);
  const savedPedRot = pedestal.rotation.y;
  const savedPedY = pedestal.position.y;
  const savedMode = currentMode;

  const savedKeyPos = key.position.clone();
  const savedKeyI = key.intensity;
  const savedHemiI = hemi.intensity;
  const savedRimI = rim.intensity;
  const savedEnvI = scene.environmentIntensity;
  const savedCastShadow = key.castShadow;

  if (savedMode !== 'gallery') applyModeMaterials('gallery');
  snapLightsToMode('gallery');
  renderer.shadowMap.needsUpdate = true;

  const prevVis = pieces.map((item) => (item.holder ? item.holder.visible : false));
  const prevScale = pieces.map((item) => (item.holder ? item.holder.scale.x : 0.0001));
  const prevRot = pieces.map((item) => (item.holder ? item.holder.rotation.y : 0));

  renderer.setSize(384, 288, false);
  camera.aspect = 384 / 288;
  camera.updateProjectionMatrix();
  if (controls) controls.target.set(0, TARGET_Y, 0);
  positionCameraFromSpherical(THUMB_DISTS[idx], 0.12, Math.PI * 0.49);
  pedestal.rotation.set(0, 0, 0);
  pedestal.position.set(0, 0, 0);

  pieces.forEach((item, i) => {
    if (!item.holder) return;
    item.holder.visible = i === idx;
    item.holder.scale.setScalar(i === idx ? 1 : 0.0001);
    item.holder.rotation.set(0, 0, 0);
  });
  if (p.update) p.update(0);

  renderer.render(scene, camera);
  thumb.src = canvas.toDataURL('image/jpeg', 0.88);

  // Restore stage dimensions, mode, lights, and camera
  if (savedW && savedH) {
    renderer.setSize(savedW / pr, savedH / pr, false);
  }
  camera.aspect = savedAspect;
  camera.position.copy(savedCamPos);
  if (controls) controls.target.copy(savedTarget);
  camera.lookAt(savedTarget);
  camera.updateProjectionMatrix();
  pedestal.rotation.y = savedPedRot;
  pedestal.position.y = savedPedY;

  pieces.forEach((item, i) => {
    if (!item.holder) return;
    item.holder.visible = prevVis[i];
    item.holder.scale.setScalar(prevScale[i]);
    item.holder.rotation.y = prevRot[i];
  });
  if (savedMode !== 'gallery') applyModeMaterials(savedMode);
  key.position.copy(savedKeyPos);
  key.intensity = savedKeyI;
  hemi.intensity = savedHemiI;
  rim.intensity = savedRimI;
  scene.environmentIntensity = savedEnvI;
  key.castShadow = savedCastShadow;

  if (prevVis.some(Boolean)) {
    const activeItem = pieces[current];
    if (activeItem && activeItem.update) activeItem.update(elapsed);
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  }
}

function ensurePiece(idx) {
  const p = pieces[idx];
  if (!p || p.built) return p;

  const built = p.make(ctx);
  const holder = new THREE.Group();
  holder.add(built.group);
  holder.scale.setScalar(0.0001);
  holder.visible = false;
  pedestal.add(holder);

  p.built = built;
  p.holder = holder;
  p.update = built.update;

  if (currentMode !== 'gallery') {
    applyModeMaterials(currentMode);
  }
  captureSingleThumbnail(idx);
  return p;
}

let current = 0;
const captionEl = document.querySelector('.stage-caption');

function setMode(mode) {
  if (!MODES[mode]) return;
  currentMode = mode;
  lastWireRender = 0;
  nextRenderAt = 0;
  const cfg = MODES[mode];
  lightTarget.keyPos.copy(cfg.keyPos);
  lightTarget.keyIntensity = cfg.keyIntensity;
  lightTarget.hemiIntensity = cfg.hemiIntensity;
  lightTarget.rimIntensity = cfg.rimIntensity;
  lightTarget.envIntensity = cfg.envIntensity;
  key.castShadow = mode !== 'wireframe';
  applyModeMaterials(mode);
  document.querySelectorAll('[data-mode]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  });
  if (!initialized) return;
  if (onDemandMode) {
    snapLightsToMode(mode);
    if (renderer) renderer.shadowMap.needsUpdate = true;
    scheduleRender();
  } else if (renderer) {
    renderer.shadowMap.needsUpdate = true;
  }
}

function showPiece(index) {
  current = ((index % pieces.length) + pieces.length) % pieces.length;
  lastWireRender = 0;
  nextRenderAt = 0;
  if (initialized) ensurePiece(current);
  pieces.forEach((p, i) => (p.target = i === current ? 1 : 0));
  document.getElementById('piece-no').textContent = String(current + 1).padStart(2, '0');
  document.getElementById('piece-title').textContent = PIECES[current].title;
  document.getElementById('piece-meta').textContent = PIECES[current].meta;
  captionEl.classList.remove('swap');
  void captionEl.offsetWidth;
  captionEl.classList.add('swap');
  document.querySelectorAll('[data-piece]').forEach((b) => {
    b.setAttribute('aria-pressed', String(Number(b.dataset.piece) === current));
  });
  if (initialized && onDemandMode) {
    pieces.forEach((p, i) => {
      const isCur = i === current;
      p.s = isCur ? 1 : 0;
      p.target = p.s;
      if (p.holder) {
        p.holder.visible = isCur;
        p.holder.scale.setScalar(isCur ? 1 : 0.0001);
        p.holder.rotation.y = 0;
      }
    });
    if (renderer) renderer.shadowMap.needsUpdate = true;
    scheduleRender();
  } else if (initialized && renderer) {
    renderer.shadowMap.needsUpdate = true;
  }
}

/* ---------------- UI Wiring ---------------- */
document.querySelectorAll('[data-mode]').forEach((btn) =>
  btn.addEventListener('click', () => setMode(btn.dataset.mode))
);

document.querySelectorAll('[data-piece]').forEach((btn) =>
  btn.addEventListener('click', () => {
    showPiece(Number(btn.dataset.piece));
    stage.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  })
);

document.getElementById('prev-piece').addEventListener('click', () => showPiece(current - 1));
document.getElementById('next-piece').addEventListener('click', () => showPiece(current + 1));

function zoomBy(delta) {
  targetDist = Math.min(7.9, Math.max(2.65, targetDist + delta));
  customTargetDist = true;
  if (!initialized) return;
  if (onDemandMode && controls) {
    zoomAnimating = false;
    tmpOffset.copy(camera.position).sub(controls.target);
    if (tmpOffset.lengthSq() > 1e-6) {
      tmpOffset.setLength(targetDist);
      camera.position.copy(controls.target).add(tmpOffset);
    } else {
      positionCameraFromSpherical(targetDist, DEFAULT_AZIMUTH, DEFAULT_POLAR);
    }
    controls.update();
    scheduleRender();
    return;
  }
  zoomAnimating = true;
  nextRenderAt = 0;
}
document.getElementById('zoom-in').addEventListener('click', () => zoomBy(-0.85));
document.getElementById('zoom-out').addEventListener('click', () => zoomBy(0.85));
document.getElementById('reset-view').addEventListener('click', () => {
  targetDist = baseDistForAspect(camera.aspect);
  customTargetDist = false;
  if (!initialized) return;
  if (onDemandMode && controls) {
    zoomAnimating = false;
    resetAnimating = false;
    controls.target.set(0, TARGET_Y, 0);
    positionCameraFromSpherical(targetDist, DEFAULT_AZIMUTH, DEFAULT_POLAR);
    controls.update();
    scheduleRender();
    return;
  }
  zoomAnimating = false;
  resetAnimating = true;
  nextRenderAt = 0;
});

window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  if (e.key === 'ArrowLeft') showPiece(current - 1);
  if (e.key === 'ArrowRight') showPiece(current + 1);
});

const pointer = new THREE.Vector2();
window.addEventListener(
  'pointermove',
  (e) => {
    pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  },
  { passive: true }
);

/* ---------------- Sizing & Software GPU Detection ---------------- */
function resize() {
  if (!renderer) return;
  const { width, height } = stage.getBoundingClientRect();
  if (!width || !height) return;
  const prevBase = baseDistForAspect(camera.aspect);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  const nextBase = baseDistForAspect(camera.aspect);
  if (Math.abs(prevBase - nextBase) > 0.2 && !zoomAnimating && !customTargetDist) {
    targetDist = nextBase;
    const anchor = controls ? controls.target : resetGoal.set(0, TARGET_Y, 0);
    const dir = camera.position.clone().sub(anchor).normalize();
    camera.position.copy(anchor).add(dir.multiplyScalar(nextBase));
  }
  camera.updateProjectionMatrix();
  if (onDemandMode) scheduleRender();
}

function isSoftwareRenderer(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const unmasked = ext
      ? `${gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)} ${gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)}`
      : '';
    const base = `${gl.getParameter(gl.RENDERER)} ${gl.getParameter(gl.VENDOR)}`;
    return /swiftshader|llvmpipe|software|mesa offscreen|basic render driver|subzero/i.test(`${unmasked} ${base}`);
  } catch {
    return false;
  }
}

function enterOnDemandMode() {
  if (onDemandMode) return;
  onDemandMode = true;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (controls) controls.enableDamping = false;
  if (renderer) renderer.shadowMap.autoUpdate = false;
  snapLightsToMode(currentMode);
  pieces.forEach((p, i) => {
    const isCur = i === current;
    p.s = isCur ? 1 : 0;
    p.target = p.s;
    if (p.holder) {
      p.holder.visible = isCur;
      p.holder.scale.setScalar(isCur ? 1 : 0.0001);
      p.holder.rotation.y = 0;
    }
  });
  if (renderer) renderer.shadowMap.needsUpdate = true;
  scheduleRender();
}

/* ---------------- Render Loop (Hardware 60fps / Slow-GPU Fallback) ---------------- */
function frame(now = performance.now()) {
  if (onDemandMode) {
    rafId = 0;
    return;
  }
  rafId = requestAnimationFrame(frame);

  const dt = Math.min((now - last) / 1000, 0.05);
  if (!onScreen || document.hidden) {
    last = now;
    lastRenderedAt = 0;
    slowFrameStreak = 0;
    return;
  }
  const transitioning = pieces.some((p) => p.holder && Math.abs(p.s - p.target) > 0.01);
  if (now < nextRenderAt && !isOrbiting && !zoomAnimating && !resetAnimating && !transitioning) {
    return;
  }
  if (
    currentMode === 'wireframe' &&
    !isOrbiting &&
    !zoomAnimating &&
    !resetAnimating &&
    !transitioning &&
    now - lastWireRender < 240
  ) {
    lastRenderedAt = 0;
    return;
  }

  if (lastRenderedAt > 0) {
    const gap = now - lastRenderedAt;
    if (gap > 90 && gap < 1000) {
      slowFrameStreak += 1;
    } else {
      slowFrameStreak = 0;
    }
    if (slowFrameStreak >= 4) {
      enterOnDemandMode();
      return;
    }
  }

  last = now;
  lastWireRender = now;
  elapsed += reduceMotion ? dt * 0.22 : dt;

  const lk = 1 - Math.exp(-dt * 5.5);
  tmpLightTarget.copy(lightTarget.keyPos);
  if (currentMode !== 'raking') {
    tmpLightTarget.x += pointer.x * 0.9;
    tmpLightTarget.y -= pointer.y * 0.6;
  }
  key.position.lerp(tmpLightTarget, lk);
  key.intensity += (lightTarget.keyIntensity - key.intensity) * lk;
  hemi.intensity += (lightTarget.hemiIntensity - hemi.intensity) * lk;
  rim.intensity += (lightTarget.rimIntensity - rim.intensity) * lk;
  scene.environmentIntensity += (lightTarget.envIntensity - scene.environmentIntensity) * lk;

  for (const p of pieces) {
    if (!p.holder) continue;
    const k = 1 - Math.exp(-dt * (p.target ? 5.5 : 8.5));
    p.s += (p.target - p.s) * k;
    p.holder.visible = p.s > 0.004;
    if (!p.holder.visible) continue;
    const eased = p.s * p.s * (3 - 2 * p.s);
    p.holder.scale.setScalar(Math.max(eased, 0.0001));
    p.holder.rotation.y = (1 - eased) * 0.45;
    p.update(elapsed);
  }

  if (!reduceMotion) {
    pedestal.rotation.y = Math.sin(elapsed * 0.35) * 0.06;
    pedestal.position.y = Math.sin(elapsed * 0.7) * 0.025;
  }

  if (resetAnimating) {
    const sinPhi = Math.sin(DEFAULT_POLAR);
    resetGoal.set(
      targetDist * sinPhi * Math.sin(DEFAULT_AZIMUTH),
      TARGET_Y + targetDist * Math.cos(DEFAULT_POLAR),
      targetDist * sinPhi * Math.cos(DEFAULT_AZIMUTH)
    );
    camera.position.lerp(resetGoal, 1 - Math.exp(-dt * 6));
    if (camera.position.distanceTo(resetGoal) < 0.01) {
      camera.position.copy(resetGoal);
      resetAnimating = false;
    }
  } else if (zoomAnimating) {
    tmpOffset.copy(camera.position).sub(controls.target);
    const curLen = tmpOffset.length();
    const nextLen = curLen + (targetDist - curLen) * (1 - Math.exp(-dt * 8));
    tmpOffset.setLength(nextLen);
    camera.position.copy(controls.target).add(tmpOffset);
    if (Math.abs(targetDist - nextLen) < 0.005) {
      zoomAnimating = false;
    }
  }

  controls.update(dt);
  const t0 = performance.now();
  renderer.render(scene, camera);
  lastRenderedAt = performance.now();
  const renderMs = lastRenderedAt - t0;
  nextRenderAt = renderMs > 22 ? lastRenderedAt + Math.min(320, renderMs * 2.2) : 0;
}

/* ---------------- Deferred Non-Blocking Startup ---------------- */
function initGallery() {
  if (initialized) return;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    stage.classList.add('no-webgl');
    throw err;
  }

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  isSoftware = isSoftwareRenderer(renderer.getContext());
  onDemandMode = isSoftware || reduceMotion;

  renderer.setPixelRatio(isSoftware ? 1 : Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.autoUpdate = !isSoftware;
  if (isSoftware) renderer.shadowMap.needsUpdate = true;

  pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !onDemandMode;
  controls.dampingFactor = 0.06;
  controls.enableZoom = false; // never hijack page scroll
  controls.enablePan = false;
  controls.minAzimuthAngle = -Math.PI * 0.36;
  controls.maxAzimuthAngle = Math.PI * 0.36;
  controls.minPolarAngle = Math.PI * 0.30;
  controls.maxPolarAngle = Math.PI * 0.70;
  controls.target.set(0, TARGET_Y, 0);

  controls.addEventListener('start', () => {
    stage.classList.add('touched');
    resetAnimating = false;
    zoomAnimating = false;
    isOrbiting = true;
    lastWireRender = 0;
    nextRenderAt = 0;
  });
  controls.addEventListener('end', () => {
    isOrbiting = false;
  });
  controls.addEventListener('change', () => {
    if (onDemandMode) scheduleRender();
  });

  initialized = true;
  resize();
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(([entry]) => {
    const wasOff = !onScreen;
    onScreen = entry.isIntersecting;
    if (wasOff && onScreen && onDemandMode) scheduleRender();
  }).observe(stage);

  if (!customTargetDist) {
    targetDist = baseDistForAspect(camera.aspect);
  }
  positionCameraFromSpherical(targetDist, DEFAULT_AZIMUTH, DEFAULT_POLAR);

  ensurePiece(current);
  pieces[current].s = 1;
  pieces[current].target = 1;
  pieces[current].holder.visible = true;
  pieces[current].holder.scale.setScalar(1);
  pieces[current].holder.rotation.set(0, 0, 0);

  setMode(currentMode);
  snapLightsToMode(currentMode);
  showPiece(current);

  if (pieces[current]?.update) pieces[current].update(0);
  controls.update();
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  stage.classList.add('ready');

  if (!onDemandMode) {
    last = performance.now();
    lastRenderedAt = last;
    frame(last);
  }

  setTimeout(() => ensurePiece(0), 150);
  setTimeout(() => ensurePiece(1), 250);
  setTimeout(() => ensurePiece(2), 550);
}

function scheduleBoot() {
  setTimeout(initGallery, 30);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', scheduleBoot, { once: true });
} else {
  scheduleBoot();
}
