import * as THREE from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { RoomEnvironment } from './vendor/environments/RoomEnvironment.js';
import { mergeVertices } from './vendor/utils/BufferGeometryUtils.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('scene');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- Renderer ---------------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (err) {
  stage.classList.add('no-webgl');
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.85;

const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0, 0.7, 7);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enableZoom = false;
controls.enablePan = false;
controls.autoRotate = !reduceMotion;
controls.autoRotateSpeed = 0.7;
controls.minPolarAngle = Math.PI * 0.22;
controls.maxPolarAngle = Math.PI * 0.58;
controls.target.set(0, 0.05, 0);
controls.addEventListener('start', () => stage.classList.add('touched'));

/* ---------------- Lighting ---------------- */
scene.add(new THREE.HemisphereLight(0xfff6ec, 0xc9a98c, 0.55));

const key = new THREE.DirectionalLight(0xfff0de, 2.4);
key.position.set(3, 5.5, 4);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.radius = 8;
key.shadow.bias = -0.0005;
Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 16 });
scene.add(key);

const rim = new THREE.DirectionalLight(0xffc9a3, 1.6);
rim.position.set(-4, 2.5, -3.5);
scene.add(rim);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.ShadowMaterial({ opacity: 0.14 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -1.55;
ground.receiveShadow = true;
scene.add(ground);

/* ---------------- Material & finishes ---------------- */
const FINISHES = {
  terracotta: { color: '#a8482a', metalness: 0.0, roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.4, sheen: 0.25 },
  gilded:     { color: '#d9a64e', metalness: 1.0, roughness: 0.24, clearcoat: 0.25, clearcoatRoughness: 0.2, sheen: 0.0 },
  porcelain:  { color: '#f2ece3', metalness: 0.0, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.04, sheen: 0.2 },
};

const material = new THREE.MeshPhysicalMaterial({ sheenColor: new THREE.Color('#ffc2a0'), sheenRoughness: 0.6 });
const finishTarget = { color: new THREE.Color() };

function setFinish(name, instant = false) {
  const f = FINISHES[name];
  finishTarget.color.set(f.color);
  Object.assign(finishTarget, { metalness: f.metalness, roughness: f.roughness, clearcoat: f.clearcoat, clearcoatRoughness: f.clearcoatRoughness, sheen: f.sheen });
  if (instant) {
    material.color.copy(finishTarget.color);
    ['metalness', 'roughness', 'clearcoat', 'clearcoatRoughness', 'sheen'].forEach((k) => (material[k] = finishTarget[k]));
  }
  document.querySelectorAll('[data-finish]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.finish === name)));
}

function stepFinish(dt) {
  const a = 1 - Math.exp(-dt * 5);
  material.color.lerp(finishTarget.color, a);
  for (const k of ['metalness', 'roughness', 'clearcoat', 'clearcoatRoughness', 'sheen']) {
    material[k] += (finishTarget[k] - material[k]) * a;
  }
}

/* ---------------- Piece 1: Bloom (breathing organic form) ---------------- */
function createBloom() {
  let geo = new THREE.IcosahedronGeometry(1, 56);
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  geo = mergeVertices(geo);
  const base = geo.attributes.position.array.slice();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.scale.setScalar(1.08);

  const update = (t) => {
    const p = geo.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) {
      const x = base[i], y = base[i + 1], z = base[i + 2];
      const d =
        0.17 * Math.sin(3.0 * x + t * 0.8) * Math.sin(2.6 * y + t * 0.6) +
        0.11 * Math.sin(4.2 * z + 2.0 * y - t * 1.0) +
        0.045 * Math.sin(7.5 * x + 5.5 * z + t * 1.4) +
        0.06 * Math.cos(5.0 * y - t * 0.5);
      const s = 1 + d;
      p[i] = x * s; p[i + 1] = y * s; p[i + 2] = z * s;
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  };
  update(0);
  return { object: mesh, update, spin: 0.12 };
}

/* ---------------- Piece 2: Orbit (endless knot) ---------------- */
function createOrbit() {
  const geo = new THREE.TorusKnotGeometry(0.78, 0.25, 360, 56, 2, 3);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  const update = (t) => {
    mesh.rotation.x = Math.sin(t * 0.3) * 0.25;
    mesh.rotation.z = t * 0.15;
  };
  return { object: mesh, update, spin: 0 };
}

/* ---------------- Piece 3: Lattice (murmuring tiles on a ring) ---------------- */
function createLattice() {
  const U = 54, V = 9;
  const count = U * V;
  const tile = new THREE.BoxGeometry(0.13, 0.13, 0.13, 2, 2, 2);
  const mesh = new THREE.InstancedMesh(tile, material, count);
  mesh.castShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const dummy = new THREE.Object3D();
  const R = 1.0, r = 0.42;

  const update = (t) => {
    let i = 0;
    for (let u = 0; u < U; u++) {
      const a = (u / U) * Math.PI * 2;
      for (let v = 0; v < V; v++) {
        const b = (v / V) * Math.PI * 2 + a * 1.5 + t * 0.35; // twisted tube
        const wave = Math.sin(a * 3 - t * 1.4 + v * 0.4);
        const rr = r + wave * 0.07;
        const x = (R + rr * Math.cos(b)) * Math.cos(a);
        const y = rr * Math.sin(b);
        const z = (R + rr * Math.cos(b)) * Math.sin(a);
        dummy.position.set(x, y, z);
        dummy.rotation.set(a + t * 0.5, b, wave * 0.8);
        dummy.scale.setScalar(0.65 + 0.5 * (0.5 + 0.5 * wave));
        dummy.updateMatrix();
        mesh.setMatrixAt(i++, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  const group = new THREE.Group();
  group.add(mesh);
  group.rotation.x = 0.55;
  return { object: group, update, spin: 0.1 };
}

/* ---------------- Assemble pieces ---------------- */
const PIECES = [
  { title: 'Bloom', meta: 'Living form · Generative clay', make: createBloom },
  { title: 'Orbit', meta: 'Endless line · Torus knot study', make: createOrbit },
  { title: 'Lattice', meta: 'Murmuration · 486 moving tiles', make: createLattice },
];

const pedestal = new THREE.Group();
scene.add(pedestal);

const pieces = PIECES.map((p) => {
  const built = p.make();
  const holder = new THREE.Group();
  holder.add(built.object);
  holder.scale.setScalar(0.0001);
  holder.visible = false;
  pedestal.add(holder);
  return { ...p, ...built, holder, s: 0, target: 0 };
});

let current = 0;
const captionEl = document.querySelector('.stage-caption');

function showPiece(index) {
  current = index;
  pieces.forEach((p, i) => (p.target = i === index ? 1 : 0));
  document.getElementById('piece-no').textContent = String(index + 1).padStart(2, '0');
  document.getElementById('piece-title').textContent = PIECES[index].title;
  document.getElementById('piece-meta').textContent = PIECES[index].meta;
  captionEl.classList.remove('swap');
  void captionEl.offsetWidth;
  captionEl.classList.add('swap');
  document.querySelectorAll('[data-piece]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.piece) === index)));
}

/* ---------------- UI wiring ---------------- */
document.querySelectorAll('[data-finish]').forEach((btn) =>
  btn.addEventListener('click', () => setFinish(btn.dataset.finish))
);
document.querySelectorAll('[data-piece]').forEach((btn) =>
  btn.addEventListener('click', () => {
    showPiece(Number(btn.dataset.piece));
    stage.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  })
);

// Gentle light parallax following the pointer
const pointer = new THREE.Vector2();
window.addEventListener('pointermove', (e) => {
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
}, { passive: true });

/* ---------------- Sizing & visibility ---------------- */
function resize() {
  const { width, height } = stage.getBoundingClientRect();
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  // keep the sculpture comfortably framed on tall/narrow stages
  camera.position.setLength(camera.aspect < 0.9 ? 8.6 : 7);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);

let onScreen = true;
new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting)).observe(stage);

/* ---------------- Loop ---------------- */
let last = performance.now();
let elapsed = 0;

function frame(now = performance.now()) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!onScreen || document.hidden) return;
  elapsed += reduceMotion ? dt * 0.25 : dt;

  stepFinish(dt);

  for (const p of pieces) {
    const k = 1 - Math.exp(-dt * (p.target ? 4.5 : 7));
    p.s += (p.target - p.s) * k;
    p.holder.visible = p.s > 0.002;
    if (!p.holder.visible) continue;
    const eased = p.s * p.s * (3 - 2 * p.s);
    p.holder.scale.setScalar(Math.max(eased, 0.0001));
    p.holder.rotation.y = (1 - eased) * 1.4 + elapsed * p.spin;
    p.update(elapsed);
  }

  pedestal.position.y = Math.sin(elapsed * 0.9) * 0.06;
  key.position.x = 3 + pointer.x * 1.5;
  key.position.y = 5.5 - pointer.y * 1.0;

  controls.update(dt);
  renderer.render(scene, camera);
}

setFinish('terracotta', true);
showPiece(0);
resize();
renderer.compile(scene, camera);
frame();
requestAnimationFrame(() => stage.classList.add('ready'));
