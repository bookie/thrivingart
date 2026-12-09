import * as THREE from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { RoomEnvironment } from './vendor/environments/RoomEnvironment.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('scene');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- Renderer & Scene ---------------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (err) {
  stage.classList.add('no-webgl');
  throw err;
}

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.72;

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);
const DEFAULT_AZIMUTH = 0.22;
const DEFAULT_POLAR = Math.PI * 0.485;

function baseDistForAspect(aspect) {
  return aspect < 0.9 ? 7.65 : 6.05;
}

function positionCameraFromSpherical(radius, theta, phi) {
  const sinPhi = Math.sin(phi);
  camera.position.set(
    radius * sinPhi * Math.sin(theta),
    radius * Math.cos(phi),
    radius * sinPhi * Math.cos(theta)
  );
  camera.lookAt(0, 0, 0);
}
positionCameraFromSpherical(6.05, DEFAULT_AZIMUTH, DEFAULT_POLAR);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enableZoom = false; // never hijack page scroll
controls.enablePan = false;
controls.minAzimuthAngle = -Math.PI * 0.36;
controls.maxAzimuthAngle = Math.PI * 0.36;
controls.minPolarAngle = Math.PI * 0.30;
controls.maxPolarAngle = Math.PI * 0.70;
controls.target.set(0, 0.04, 0);

let targetDist = 6.05;
let zoomAnimating = false;
let resetAnimating = false;

controls.addEventListener('start', () => {
  stage.classList.add('touched');
  resetAnimating = false;
  zoomAnimating = false;
});

/* ---------------- Lighting & Modes ---------------- */
const hemi = new THREE.HemisphereLight(0xfff4e6, 0x3a2e25, 0.56);
scene.add(hemi);

const key = new THREE.DirectionalLight(0xfff1de, 2.35);
key.position.set(-2.4, 3.8, 4.4);
key.castShadow = true;
key.shadow.mapSize.set(512, 512);
key.shadow.radius = 5;
key.shadow.bias = -0.0005;
Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 18 });
scene.add(key);

const rim = new THREE.DirectionalLight(0xd9e4ff, 0.75);
rim.position.set(3.8, 1.8, -2.5);
scene.add(rim);

const MODES = {
  gallery: {
    keyPos: new THREE.Vector3(-2.4, 3.8, 4.4),
    keyIntensity: 2.35,
    hemiIntensity: 0.56,
    rimIntensity: 0.75,
    envIntensity: 0.72,
  },
  raking: {
    keyPos: new THREE.Vector3(-5.2, 1.05, 1.25),
    keyIntensity: 4.15,
    hemiIntensity: 0.14,
    rimIntensity: 0.35,
    envIntensity: 0.28,
  },
  sculpt: {
    keyPos: new THREE.Vector3(-5.0, 2.2, 1.75),
    keyIntensity: 3.35,
    hemiIntensity: 0.22,
    rimIntensity: 0.65,
    envIntensity: 0.18,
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

const materialRecords = [];
const instancedRecords = [];
const colorOnlyObjects = [];

function registerMaterial(mat, sculptOverrides) {
  materialRecords.push({
    mat,
    orig: {
      color: mat.color.clone(),
      map: mat.map || null,
      metalnessMap: mat.metalnessMap || null,
      roughnessMap: mat.roughnessMap || null,
      metalness: mat.metalness,
      roughness: mat.roughness,
      clearcoat: mat.clearcoat ?? 0,
      clearcoatRoughness: mat.clearcoatRoughness ?? 0,
      sheen: mat.sheen ?? 0,
      iridescence: mat.iridescence ?? 0,
    },
    sculpt: sculptOverrides,
  });
}

function registerInstanced(mesh) {
  instancedRecords.push({ mesh, savedColor: mesh.instanceColor });
}

function applySculptMaterials(isSculpt) {
  for (const rec of materialRecords) {
    const { mat, orig, sculpt } = rec;
    if (isSculpt) {
      mat.color.set(sculpt.color || '#e5ddd0');
      mat.map = null;
      mat.metalnessMap = null;
      mat.roughnessMap = null;
      mat.metalness = sculpt.metalness ?? 0.03;
      mat.roughness = sculpt.roughness ?? 0.68;
      if ('clearcoat' in mat) mat.clearcoat = sculpt.clearcoat ?? 0;
      if ('sheen' in mat) mat.sheen = 0;
      if ('iridescence' in mat) mat.iridescence = 0;
    } else {
      mat.color.copy(orig.color);
      mat.map = orig.map;
      mat.metalnessMap = orig.metalnessMap;
      mat.roughnessMap = orig.roughnessMap;
      mat.metalness = orig.metalness;
      mat.roughness = orig.roughness;
      if ('clearcoat' in mat) mat.clearcoat = orig.clearcoat;
      if ('sheen' in mat) mat.sheen = orig.sheen;
      if ('iridescence' in mat) mat.iridescence = orig.iridescence;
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

function setMode(mode) {
  if (!MODES[mode]) return;
  currentMode = mode;
  const cfg = MODES[mode];
  lightTarget.keyPos.copy(cfg.keyPos);
  lightTarget.keyIntensity = cfg.keyIntensity;
  lightTarget.hemiIntensity = cfg.hemiIntensity;
  lightTarget.rimIntensity = cfg.rimIntensity;
  lightTarget.envIntensity = cfg.envIntensity;
  applySculptMaterials(mode === 'sculpt');
  document.querySelectorAll('[data-mode]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  });
}

/* ---------------- Asset Loaders ---------------- */
const texLoader = new THREE.TextureLoader();
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

function loadTexture(url, { srgb = false } = {}) {
  return new Promise((resolve, reject) => {
    texLoader.load(
      url,
      (tex) => {
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = maxAniso;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        resolve(tex);
      },
      undefined,
      reject
    );
  });
}

function loadSampler(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      const w = c.width;
      const h = c.height;
      resolve({
        width: w,
        height: h,
        gray(u, v) {
          const x = Math.min(w - 1, Math.max(0, Math.round(u * (w - 1))));
          const y = Math.min(h - 1, Math.max(0, Math.round((1 - v) * (h - 1))));
          return data[(y * w + x) * 4] / 255;
        },
        rgb(u, v) {
          const x = Math.min(w - 1, Math.max(0, Math.round(u * (w - 1))));
          const y = Math.min(h - 1, Math.max(0, Math.round((1 - v) * (h - 1))));
          const i = (y * w + x) * 4;
          return [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
        },
      });
    };
    img.onerror = reject;
    img.src = url;
  });
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0.0, 'rgba(255, 246, 200, 1.0)');
  grad.addColorStop(0.28, 'rgba(255, 224, 128, 0.55)');
  grad.addColorStop(0.65, 'rgba(195, 210, 255, 0.14)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const glowTex = makeGlowTexture();

/* ---------------- Ornate 3D Museum Frame Builder ---------------- */
const FRAME_THEMES = {
  vanGogh: {
    outer: { color: '#4d331d', roughness: 0.42, metalness: 0.25 },
    step:  { color: '#b48a3e', roughness: 0.30, metalness: 0.85 },
    depth: 0.29,
    border: 0.16,
  },
  klimt: {
    outer: { color: '#bd923a', roughness: 0.26, metalness: 0.90 },
    step:  { color: '#8a6522', roughness: 0.34, metalness: 0.82 },
    depth: 0.30,
    border: 0.17,
  },
  vermeer: {
    outer: { color: '#1b1815', roughness: 0.34, metalness: 0.12 },
    step:  { color: '#b68c3c', roughness: 0.28, metalness: 0.88 },
    depth: 0.28,
    border: 0.15,
  },
};

function createGalleryFrame(w, h, themeKey) {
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
  const d = t.depth;
  const lip = 0.025; // slight overlap over canvas perimeter so displacement never shows a gap
  const innerW = w - lip * 2;
  const innerH = h - lip * 2;

  // Backing panel behind displaced canvas
  const back = new THREE.Mesh(new THREE.BoxGeometry(w + b * 1.8, h + b * 1.8, 0.06), backMat);
  back.position.z = -0.08;
  back.castShadow = true;
  back.receiveShadow = true;
  group.add(back);

  // Inner stepped gilt fillet
  const fw = 0.045;
  const fd = 0.14;
  const filletZ = 0.04;
  const fTop = new THREE.Mesh(new THREE.BoxGeometry(innerW + fw * 2, fw, fd), stepMat);
  fTop.position.set(0, innerH / 2 + fw / 2, filletZ);
  const fBot = new THREE.Mesh(new THREE.BoxGeometry(innerW + fw * 2, fw, fd), stepMat);
  fBot.position.set(0, -innerH / 2 - fw / 2, filletZ);
  const fLeft = new THREE.Mesh(new THREE.BoxGeometry(fw, innerH, fd), stepMat);
  fLeft.position.set(-innerW / 2 - fw / 2, 0, filletZ);
  const fRight = new THREE.Mesh(new THREE.BoxGeometry(fw, innerH, fd), stepMat);
  fRight.position.set(innerW / 2 + fw / 2, 0, filletZ);

  // Outer stepped shadowbox frame rails
  const ow = b - fw * 0.5;
  const outerZ = d * 0.5 - 0.07;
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

  // Subtle decorative front ridge molding
  const ridgeW = ow * 0.42;
  const ridgeD = 0.04;
  const rZ = outerZ + d / 2 + ridgeD / 2 - 0.005;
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

/* ---------------- Piece 01: Starry Night ---------------- */
function starryFlowAngle(u, v) {
  // Double-vortex curl matching paint_starry_night.py in UV space
  let vx = 1.0;
  let vy = 0.36 * Math.cos(u * 8.7 + (1 - v) * 3.3) - 0.18 * Math.sin((1 - v) * 9.8);

  const dx1 = u - 0.457;
  const dy1 = v - 0.675;
  const r1 = Math.sqrt(dx1 * dx1 + dy1 * dy1 + 0.0022);
  const w1 = Math.exp(-r1 / 0.20) * 3.5;
  vx += w1 * (-dy1 / r1 - 0.14 * dx1 / r1);
  vy += w1 * (dx1 / r1 - 0.14 * dy1 / r1);

  const dx2 = u - 0.609;
  const dy2 = v - 0.624;
  const r2 = Math.sqrt(dx2 * dx2 + dy2 * dy2 + 0.0016);
  const w2 = Math.exp(-r2 / 0.125) * 2.9;
  vx += w2 * (dy2 / r2 - 0.12 * dx2 / r2);
  vy += w2 * (-dx2 / r2 - 0.12 * dy2 / r2);

  return Math.atan2(vy, vx);
}

function createStarryNight() {
  const W = 3.10;
  const H = 2.48;
  const dispScale = 0.24;
  const group = new THREE.Group();
  group.add(createGalleryFrame(W, H, 'vanGogh'));

  const canvasGeo = new THREE.PlaneGeometry(W, H, 160, 128);
  const canvasMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.84,
    metalness: 0.02,
    displacementScale: dispScale,
    normalScale: new THREE.Vector2(1.7, 1.7),
  });
  registerMaterial(canvasMat, { color: '#e5ddd0', metalness: 0.03, roughness: 0.68 });

  const canvasMesh = new THREE.Mesh(canvasGeo, canvasMat);
  canvasMesh.castShadow = true;
  canvasMesh.receiveShadow = true;
  group.add(canvasMesh);

  // Twinkling glow sprites at verified crescent moon & major stars
  const starSpots = [
    [0.861, 0.827, 0.34, 1.0],
    [0.334, 0.497, 0.28, 0.9],
    [0.111, 0.861, 0.17, 0.7],
    [0.291, 0.897, 0.16, 0.7],
    [0.436, 0.917, 0.17, 0.75],
    [0.555, 0.775, 0.17, 0.75],
    [0.666, 0.851, 0.19, 0.8],
    [0.756, 0.651, 0.18, 0.75],
    [0.912, 0.580, 0.16, 0.7],
    [0.771, 0.485, 0.15, 0.65],
    [0.096, 0.580, 0.15, 0.65],
  ];
  const sprites = [];
  for (let i = 0; i < starSpots.length; i++) {
    const [su, sv, sz, op] = starSpots[i];
    const sm = new THREE.SpriteMaterial({
      map: glowTex,
      color: i === 0 ? 0xffd67a : 0xfff0b2,
      transparent: true,
      opacity: op * 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(sm);
    sp.position.set((su - 0.5) * W, (sv - 0.5) * H, 0.14);
    sp.scale.set(sz, sz, 1);
    group.add(sp);
    colorOnlyObjects.push(sp);
    sprites.push({ sp, baseOp: op * 0.45, baseScale: sz, phase: i * 1.1 });
  }

  let brushData = null;

  const ready = Promise.all([
    loadTexture('assets/starry-night.jpg', { srgb: true }),
    loadTexture('assets/starry-night-depth.png'),
    loadTexture('assets/starry-night-normal.png'),
    loadTexture('assets/starry-night-rough.png'),
    loadSampler('assets/starry-night-depth.png'),
    loadSampler('assets/starry-night.jpg'),
  ]).then(([colTex, depTex, normTex, roughTex, depthSamp, colorSamp]) => {
    canvasMat.map = colTex;
    canvasMat.displacementMap = depTex;
    canvasMat.normalMap = normTex;
    canvasMat.roughnessMap = roughTex;
    // Update stored original maps for sculpt toggle
    const rec = materialRecords.find((r) => r.mat === canvasMat);
    if (rec) {
      rec.orig.map = colTex;
      rec.orig.roughnessMap = roughTex;
    }
    canvasMat.needsUpdate = true;

    // Position star sprites right above displaced stars
    for (let i = 0; i < starSpots.length; i++) {
      const [su, sv] = starSpots[i];
      sprites[i].sp.position.z = depthSamp.gray(su, sv) * dispScale + 0.045;
    }

    // Build ~550 3D curved impasto brushstroke ribbons across sky swirls, halos & cypress
    const COUNT = 550;
    const daubGeo = new THREE.BoxGeometry(0.088, 0.022, 0.024, 3, 1, 1);
    // Taper ends slightly into painterly bristle pill
    const posAttr = daubGeo.attributes.position;
    for (let vi = 0; vi < posAttr.count; vi++) {
      const vx = posAttr.getX(vi);
      const t = Math.abs(vx) / 0.044;
      const arch = (1 - t * t) * 0.008;
      posAttr.setY(vi, posAttr.getY(vi) * (1 - 0.35 * t));
      posAttr.setZ(vi, posAttr.getZ(vi) + arch);
    }
    daubGeo.computeVertexNormals();

    const brushMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.56,
      metalness: 0.04,
    });
    registerMaterial(brushMat, { color: '#ede5d8', metalness: 0.03, roughness: 0.66 });

    const inst = new THREE.InstancedMesh(daubGeo, brushMat, COUNT);
    inst.castShadow = false;
    inst.receiveShadow = true;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const rng = makeRng(1889);
    const items = [];
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();

    for (let i = 0; i < COUNT; i++) {
      let u, v, ang, sx, sy;
      if (i < 130) {
        // Vertical sinuous impasto tufts on foreground cypress (u: 0.09..0.27, v: 0.04..0.90)
        v = 0.04 + rng() * 0.86;
        const cx = 0.200 - 0.024 * Math.sin(v * Math.PI * 1.9);
        const hw = Math.max(0.015, 0.075 * ((1 - v) ** 0.72));
        u = cx + (rng() * 2 - 1) * hw;
        ang = Math.PI * 0.5 + Math.sin(v * 14) * 0.22 + (rng() - 0.5) * 0.16;
        sx = 0.9 + rng() * 0.65;
        sy = 0.95 + rng() * 0.5;
      } else if (i < 245) {
        // Concentric rings around moon & stars
        const st = starSpots[i % starSpots.length];
        const a = rng() * Math.PI * 2;
        const r = 0.022 + rng() * (st[2] * 0.26);
        u = Math.min(0.97, Math.max(0.03, st[0] + Math.cos(a) * r));
        v = Math.min(0.97, Math.max(0.03, st[1] + Math.sin(a) * r * (W / H)));
        ang = a + Math.PI * 0.5;
        sx = 0.75 + rng() * 0.55;
        sy = 0.85 + rng() * 0.45;
      } else {
        // Swirling sky vortex currents
        u = 0.04 + rng() * 0.92;
        v = 0.34 + rng() * 0.62;
        ang = starryFlowAngle(u, v) + (rng() - 0.5) * 0.15;
        sx = 0.85 + rng() * 0.7;
        sy = 0.85 + rng() * 0.45;
      }

      const px = (u - 0.5) * W;
      const py = (v - 0.5) * H;
      const pz = depthSamp.gray(u, v) * dispScale + 0.014;
      const [cr, cg, cb] = colorSamp.rgb(u, v);
      c.setRGB(cr, cg, cb, THREE.SRGBColorSpace);
      inst.setColorAt(i, c);

      items.push({ px, py, pz, ang, sx, sy, phase: rng() * Math.PI * 2, isCypress: i < 130 });
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, 0, ang);
      dummy.scale.set(sx, sy, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }

    inst.instanceColor.needsUpdate = true;
    inst.instanceMatrix.needsUpdate = true;
    registerInstanced(inst);
    group.add(inst);

    if (currentMode === 'sculpt') applySculptMaterials(true);
    brushData = { inst, items, dummy };
  });

  const update = (t) => {
    for (const s of sprites) {
      const tw = 1 + 0.14 * Math.sin(t * 1.9 + s.phase);
      s.sp.material.opacity = s.baseOp * tw;
      s.sp.scale.setScalar(s.baseScale * (0.94 + 0.08 * tw));
    }
    if (brushData) {
      const { inst, items, dummy } = brushData;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const drift = it.isCypress ? 0.004 : 0.014;
        const slide = Math.sin(t * 1.15 + it.phase) * drift;
        dummy.position.set(
          it.px + Math.cos(it.ang) * slide,
          it.py + Math.sin(it.ang) * slide,
          it.pz + Math.sin(t * 1.6 + it.phase) * 0.004
        );
        dummy.rotation.set(Math.sin(t * 0.9 + it.phase) * 0.05, 0, it.ang);
        dummy.scale.set(it.sx, it.sy, 1 + 0.14 * Math.sin(t * 1.4 + it.phase));
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
    }
  };

  return { group, update, ready };
}

/* ---------------- Piece 02: The Kiss ---------------- */
function createTheKiss() {
  const W = 2.70;
  const H = 2.70;
  const dispScale = 0.22;
  const group = new THREE.Group();
  group.add(createGalleryFrame(W, H, 'klimt'));

  const canvasGeo = new THREE.PlaneGeometry(W, H, 160, 160);
  const canvasMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    metalness: 0.94,
    roughness: 0.85,
    displacementScale: dispScale,
    normalScale: new THREE.Vector2(1.35, 1.35),
  });
  registerMaterial(canvasMat, { color: '#e5ddd0', metalness: 0.03, roughness: 0.68 });

  const canvasMesh = new THREE.Mesh(canvasGeo, canvasMat);
  canvasMesh.castShadow = false;
  canvasMesh.receiveShadow = true;
  group.add(canvasMesh);

  // Drifting golden dust motes in front of the golden aura
  const DUST_COUNT = 110;
  const dustGeo = new THREE.BufferGeometry();
  const dustBase = new Float32Array(DUST_COUNT * 3);
  const dustPos = new Float32Array(DUST_COUNT * 3);
  const dustPhase = new Float32Array(DUST_COUNT);
  const rng = makeRng(1908);
  for (let i = 0; i < DUST_COUNT; i++) {
    const x = (rng() - 0.5) * W * 0.88;
    const y = (rng() - 0.45) * H * 0.84;
    const z = 0.16 + rng() * 0.22;
    dustBase[i * 3] = dustPos[i * 3] = x;
    dustBase[i * 3 + 1] = dustPos[i * 3 + 1] = y;
    dustBase[i * 3 + 2] = dustPos[i * 3 + 2] = z;
    dustPhase[i] = rng() * Math.PI * 2;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    map: glowTex,
    color: 0xffe296,
    size: 0.055,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  group.add(dust);
  colorOnlyObjects.push(dust);

  let tilesData = null;

  const ready = Promise.all([
    loadTexture('assets/the-kiss.jpg', { srgb: true }),
    loadTexture('assets/the-kiss-depth.png'),
    loadTexture('assets/the-kiss-normal.png'),
    loadTexture('assets/the-kiss-metal.png'),
    loadTexture('assets/the-kiss-rough.png'),
    loadSampler('assets/the-kiss-depth.png'),
    loadSampler('assets/the-kiss-metal.png'),
    loadSampler('assets/the-kiss.jpg'),
  ]).then(([colTex, depTex, normTex, metTex, roughTex, depthSamp, metalSamp, colorSamp]) => {
    canvasMat.map = colTex;
    canvasMat.displacementMap = depTex;
    canvasMat.normalMap = normTex;
    canvasMat.metalnessMap = metTex;
    canvasMat.roughnessMap = roughTex;
    const rec = materialRecords.find((r) => r.mat === canvasMat);
    if (rec) {
      rec.orig.map = colTex;
      rec.orig.metalnessMap = metTex;
      rec.orig.roughnessMap = roughTex;
    }
    canvasMat.needsUpdate = true;

    // Sample verified gold-leaf positions outside skin/hair/feet for 360 3D bevelled gold mosaic tiles
    const TILE_COUNT = 360;
    const tileGeo = new THREE.BoxGeometry(0.058, 0.088, 0.015);
    const tileMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      metalness: 0.92,
      roughness: 0.24,
    });
    registerMaterial(tileMat, { color: '#ece4d7', metalness: 0.03, roughness: 0.64 });

    const tileMesh = new THREE.InstancedMesh(tileGeo, tileMat, TILE_COUNT);
    tileMesh.castShadow = false;
    tileMesh.receiveShadow = true;

    const candidates = [];
    for (let attempt = 0; attempt < 4000 && candidates.length < TILE_COUNT; attempt++) {
      const u = 0.25 + rng() * 0.50;
      const v = 0.21 + rng() * 0.77;
      // Extra skin/face/arm/feet safeguard matching build_maps.py
      const inFaces = ((u - 0.535) / 0.165) ** 2 + ((v - 0.885) / 0.12) ** 2 <= 1.0;
      const inArm = ((u - 0.515) / 0.07) ** 2 + ((v - 0.715) / 0.095) ** 2 <= 1.0;
      const inFeet = ((u - 0.73) / 0.10) ** 2 + ((v - 0.28) / 0.07) ** 2 <= 1.0;
      if (inFaces || inArm || inFeet) continue;
      if (metalSamp.gray(u, v) > 0.56) {
        candidates.push([u, v]);
      }
    }

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const tileItems = [];

    for (let i = 0; i < candidates.length; i++) {
      const [u, v] = candidates[i];
      const px = (u - 0.5) * W;
      const py = (v - 0.5) * H;
      const pz = depthSamp.gray(u, v) * dispScale + 0.010;
      const sx = 0.55 + rng() * 0.75;
      const sy = 0.55 + rng() * 0.85;
      const rx = (rng() - 0.5) * 0.16;
      const ry = (rng() - 0.5) * 0.18;
      const rz = (rng() - 0.5) * 0.10;

      const [cr, cg, cb] = colorSamp.rgb(u, v);
      col.setRGB(
        Math.min(1, cr * 1.06),
        Math.min(1, cg * 1.04),
        Math.min(1, cb * 0.96),
        THREE.SRGBColorSpace
      );
      tileMesh.setColorAt(i, col);

      dummy.position.set(px, py, pz);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(sx, sy, 1);
      dummy.updateMatrix();
      tileMesh.setMatrixAt(i, dummy.matrix);
      tileItems.push({ px, py, pz, rx, ry, rz, sx, sy, phase: rng() * Math.PI * 2 });
    }
    tileMesh.count = candidates.length;
    if (tileMesh.instanceColor) tileMesh.instanceColor.needsUpdate = true;
    tileMesh.instanceMatrix.needsUpdate = true;
    registerInstanced(tileMesh);
    group.add(tileMesh);

    // ~80 tiny sculpted 3D wildflower buds along the verified meadow bank
    const BUD_COUNT = 80;
    const budGeo = new THREE.IcosahedronGeometry(0.017, 1);
    const budMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.72,
      metalness: 0.02,
    });
    registerMaterial(budMat, { color: '#ece4d7', metalness: 0.03, roughness: 0.68 });
    const budMesh = new THREE.InstancedMesh(budGeo, budMat, BUD_COUNT);
    budMesh.castShadow = false;
    budMesh.receiveShadow = true;

    for (let i = 0; i < BUD_COUNT; i++) {
      const u = 0.04 + rng() * 0.74;
      const vTop = 0.24 + 0.065 * Math.sin(u * 3.1 + 0.2);
      const v = 0.04 + rng() * (vTop - 0.05);
      const px = (u - 0.5) * W;
      const py = (v - 0.5) * H;
      const pz = depthSamp.gray(u, v) * dispScale + 0.014;
      const [cr, cg, cb] = colorSamp.rgb(u, v);
      col.setRGB(cr, cg, cb, THREE.SRGBColorSpace);
      budMesh.setColorAt(i, col);
      dummy.position.set(px, py, pz);
      dummy.rotation.set(rng() * 2, rng() * 2, rng() * 2);
      dummy.scale.setScalar(0.75 + rng() * 0.65);
      dummy.updateMatrix();
      budMesh.setMatrixAt(i, dummy.matrix);
    }
    if (budMesh.instanceColor) budMesh.instanceColor.needsUpdate = true;
    budMesh.instanceMatrix.needsUpdate = true;
    registerInstanced(budMesh);
    group.add(budMesh);

    if (currentMode === 'sculpt') applySculptMaterials(true);
    tilesData = { tileMesh, tileItems, dummy };
  });

  const update = (t) => {
    const pos = dustGeo.attributes.position.array;
    for (let i = 0; i < DUST_COUNT; i++) {
      const ph = dustPhase[i];
      pos[i * 3] = dustBase[i * 3] + Math.sin(t * 0.45 + ph) * 0.04;
      pos[i * 3 + 1] = dustBase[i * 3 + 1] + Math.cos(t * 0.35 + ph) * 0.05;
      pos[i * 3 + 2] = dustBase[i * 3 + 2] + Math.sin(t * 0.6 + ph) * 0.018;
    }
    dustGeo.attributes.position.needsUpdate = true;

    if (tilesData) {
      const { tileMesh, tileItems, dummy } = tilesData;
      for (let i = 0; i < tileItems.length; i++) {
        const it = tileItems[i];
        dummy.position.set(it.px, it.py, it.pz);
        dummy.rotation.set(
          it.rx + Math.sin(t * 0.8 + it.phase) * 0.04,
          it.ry + Math.cos(t * 0.7 + it.phase) * 0.04,
          it.rz
        );
        dummy.scale.set(it.sx, it.sy, 1);
        dummy.updateMatrix();
        tileMesh.setMatrixAt(i, dummy.matrix);
      }
      tileMesh.instanceMatrix.needsUpdate = true;
    }
  };

  return { group, update, ready };
}

/* ---------------- Piece 03: Girl with a Pearl Earring ---------------- */
function createPearlGeometry() {
  // Baroque teardrop pearl profile revolved cleanly around Y axis
  const pts = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = bottom, 1 = top hook tip
    const y = (t - 0.46) * 0.156;
    // Plump rounded bottom tapering softly toward top suspension point
    const bulb = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const r = Math.max(0.0005, 0.055 * bulb * (1.12 - 0.42 * t));
    pts.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(pts, 36);
}

function createPearlEarring() {
  const W = 2.36;
  const H = 2.81;
  const dispScale = 0.25;
  const group = new THREE.Group();
  group.add(createGalleryFrame(W, H, 'vermeer'));

  const canvasGeo = new THREE.PlaneGeometry(W, H, 144, 172);
  const canvasMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.72,
    metalness: 0.02,
    clearcoat: 0.35,
    clearcoatRoughness: 0.24,
    displacementScale: dispScale,
    normalScale: new THREE.Vector2(1.2, 1.2),
  });
  registerMaterial(canvasMat, { color: '#e5ddd0', metalness: 0.03, roughness: 0.68, clearcoat: 0 });

  const canvasMesh = new THREE.Mesh(canvasGeo, canvasMat);
  canvasMesh.castShadow = false;
  canvasMesh.receiveShadow = true;
  group.add(canvasMesh);

  // Sculpted 3D Baroque Teardrop Pearl Earring at exact pixel-verified UV (0.623, 0.453)
  const PEARL_U = 0.623;
  const PEARL_V = 0.453;
  const pearlGroup = new THREE.Group();
  pearlGroup.position.set((PEARL_U - 0.5) * W, (PEARL_V - 0.5) * H, 0.16);

  const pearlMat = new THREE.MeshPhysicalMaterial({
    color: '#dcd4c8',
    roughness: 0.08,
    metalness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    iridescence: 0.85,
    iridescenceIOR: 1.35,
  });
  registerMaterial(pearlMat, { color: '#efe7da', metalness: 0.03, roughness: 0.60, clearcoat: 0 });

  const pearlMesh = new THREE.Mesh(createPearlGeometry(), pearlMat);
  pearlMesh.castShadow = true;
  pearlMesh.receiveShadow = true;
  pearlGroup.add(pearlMesh);

  // Delicate antique silver ear wire hook joining pearl apex to earlobe shadow (0.626, 0.494)
  const hookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.080, 0.0),
    new THREE.Vector3(0.004, 0.105, 0.004),
    new THREE.Vector3(0.007, 0.118, -0.024),
  ]);
  const hookMat = new THREE.MeshStandardMaterial({
    color: '#cfc9bf',
    metalness: 0.88,
    roughness: 0.28,
  });
  registerMaterial(hookMat, { color: '#dfd7ca', metalness: 0.03, roughness: 0.65 });
  const hookMesh = new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 12, 0.0045, 8, false), hookMat);
  hookMesh.castShadow = true;
  pearlGroup.add(hookMesh);

  group.add(pearlGroup);

  const ready = Promise.all([
    loadTexture('assets/pearl-earring.jpg', { srgb: true }),
    loadTexture('assets/pearl-earring-depth.png'),
    loadTexture('assets/pearl-earring-normal.png'),
    loadTexture('assets/pearl-earring-rough.png'),
    loadSampler('assets/pearl-earring-depth.png'),
  ]).then(([colTex, depTex, normTex, roughTex, depthSamp]) => {
    canvasMat.map = colTex;
    canvasMat.displacementMap = depTex;
    canvasMat.normalMap = normTex;
    canvasMat.roughnessMap = roughTex;
    const rec = materialRecords.find((r) => r.mat === canvasMat);
    if (rec) {
      rec.orig.map = colTex;
      rec.orig.roughnessMap = roughTex;
    }
    canvasMat.needsUpdate = true;

    // Seat the 3D pearl accurately in front of the displaced neck/ear shadow surface
    const baseZ = depthSamp.gray(PEARL_U, PEARL_V) * dispScale;
    pearlGroup.position.z = baseZ + 0.056;
    if (currentMode === 'sculpt') applySculptMaterials(true);
  });

  const update = (t) => {
    // Subtle micro-pendulum sway on the suspended pearl
    pearlGroup.rotation.z = Math.sin(t * 1.1) * 0.022;
    pearlGroup.rotation.x = Math.cos(t * 0.85) * 0.015;
  };

  return { group, update, ready };
}

/* ---------------- Assemble Gallery Trio ---------------- */
const PIECES = [
  {
    title: 'Starry Night',
    meta: 'Vincent van Gogh, 1889 · Oil Impasto 3D',
    make: createStarryNight,
  },
  {
    title: 'The Kiss',
    meta: 'Gustav Klimt, 1907–1908 · 24k Gold-Leaf Relief',
    make: createTheKiss,
  },
  {
    title: 'Girl with a Pearl Earring',
    meta: 'Johannes Vermeer, c. 1665 · Chiaroscuro & 3D Pearl',
    make: createPearlEarring,
  },
];

const pedestal = new THREE.Group();
scene.add(pedestal);

const pieces = PIECES.map((p, idx) => {
  const built = p.make();
  const holder = new THREE.Group();
  holder.add(built.group);
  holder.scale.setScalar(idx === 0 ? 1 : 0.0001);
  holder.visible = idx === 0;
  pedestal.add(holder);
  return { ...p, ...built, holder, s: idx === 0 ? 1 : 0, target: idx === 0 ? 1 : 0 };
});

let current = 0;
const captionEl = document.querySelector('.stage-caption');

function showPiece(index) {
  current = ((index % pieces.length) + pieces.length) % pieces.length;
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
  targetDist = Math.min(7.6, Math.max(2.75, targetDist + delta));
  zoomAnimating = true;
}
document.getElementById('zoom-in').addEventListener('click', () => zoomBy(-0.85));
document.getElementById('zoom-out').addEventListener('click', () => zoomBy(0.85));
document.getElementById('reset-view').addEventListener('click', () => {
  targetDist = baseDistForAspect(camera.aspect);
  zoomAnimating = false;
  resetAnimating = true;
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

/* ---------------- Sizing & Visibility ---------------- */
function resize() {
  const { width, height } = stage.getBoundingClientRect();
  if (!width || !height) return;
  const prevBase = baseDistForAspect(camera.aspect);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  const nextBase = baseDistForAspect(camera.aspect);
  if (Math.abs(prevBase - nextBase) > 0.2 && !zoomAnimating) {
    targetDist = nextBase;
    const dir = camera.position.clone().normalize();
    camera.position.copy(dir.multiplyScalar(nextBase));
  }
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);

let onScreen = true;
new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting)).observe(stage);

/* ---------------- Render Loop ---------------- */
let last = performance.now();
let elapsed = 0;
const tmpLightTarget = new THREE.Vector3();
const tmpOffset = new THREE.Vector3();
const resetGoal = new THREE.Vector3();

function frame(now = performance.now()) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!onScreen || document.hidden) return;
  elapsed += reduceMotion ? dt * 0.22 : dt;

  // Smoothly transition lighting between Gallery, Raking Light, and 3D Sculpt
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

  // Smooth painting transitions
  for (const p of pieces) {
    const k = 1 - Math.exp(-dt * (p.target ? 5.5 : 8.5));
    p.s += (p.target - p.s) * k;
    p.holder.visible = p.s > 0.004;
    if (!p.holder.visible) continue;
    const eased = p.s * p.s * (3 - 2 * p.s);
    p.holder.scale.setScalar(Math.max(eased, 0.0001));
    p.holder.rotation.y = (1 - eased) * 0.45;
    p.update(elapsed);
  }

  // Gentle breathing sway so 3D frame and impasto catch light before user drags
  if (!reduceMotion) {
    pedestal.rotation.y = Math.sin(elapsed * 0.35) * 0.06;
    pedestal.position.y = Math.sin(elapsed * 0.7) * 0.025;
  }

  // Button zoom & reset view easing
  if (resetAnimating) {
    const sinPhi = Math.sin(DEFAULT_POLAR);
    resetGoal.set(
      targetDist * sinPhi * Math.sin(DEFAULT_AZIMUTH),
      targetDist * Math.cos(DEFAULT_POLAR),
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
  renderer.render(scene, camera);
}

resize();
targetDist = baseDistForAspect(camera.aspect);
positionCameraFromSpherical(targetDist, DEFAULT_AZIMUTH, DEFAULT_POLAR);
setMode('gallery');
showPiece(0);

// Reveal stage smoothly once Starry Night textures are ready (with 2.5s safety cap)
const readyReveal = () => stage.classList.add('ready');
Promise.race([
  pieces[0].ready,
  new Promise((res) => setTimeout(res, 2500)),
]).finally(() => {
  renderer.compile(scene, camera);
  requestAnimationFrame(readyReveal);
});

frame();
