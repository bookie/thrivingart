/*
 * Girl with a Pearl Earring (Johannes Vermeer, c. 1665)
 * ------------------------------------------------------------------
 * 100% procedural 3D synthesis: the head, neck, turban, jacket and
 * collar are sculpted as signed-distance fields (blended anatomical
 * primitives) and meshed at load time with a narrow-band surface-nets
 * polygonizer. All colour, chiaroscuro, SDF ambient occlusion, iris
 * detail, pearl sheen and painterly micro-variation are baked per
 * vertex in pure three.js — zero photos or image textures.
 */

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
function smax(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}
function sdSphere(x, y, z, r) {
  return Math.sqrt(x * x + y * y + z * z) - r;
}
function sdEllipsoid(x, y, z, a, b, c) {
  const X = x / a, Y = y / b, Z = z / c;
  const k0 = Math.sqrt(X * X + Y * Y + Z * Z);
  const X2 = X / a, Y2 = Y / b, Z2 = Z / c;
  const k1 = Math.sqrt(X2 * X2 + Y2 * Y2 + Z2 * Z2);
  return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
}
// Capsule / round cone between A and B with radius r1 -> r2
function sdCapsule(px, py, pz, ax, ay, az, bx, by, bz, r1, r2 = r1) {
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
  const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * h);
}

// Fast smooth 3D procedural painterly modulation in [-1, 1]
function paintNoise(x, y, z) {
  const a = Math.sin(x * 19.3 + y * 13.7 + z * 11.1) * Math.cos(y * 17.1 - z * 15.3 + x * 7.9);
  const b = Math.sin(x * 41.7 - y * 37.3 + z * 29.1 + 1.4) * Math.cos(z * 43.1 + x * 31.7);
  return 0.65 * a + 0.35 * b;
}

/* ---------------- Surface Nets polygonizer (narrow-band sampled) ---------------- */
const EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];

function polygonize(sdf, bmin, bmax, h) {
  const nx = Math.max(2, Math.ceil((bmax[0] - bmin[0]) / h) + 1);
  const ny = Math.max(2, Math.ceil((bmax[1] - bmin[1]) / h) + 1);
  const nz = Math.max(2, Math.ceil((bmax[2] - bmin[2]) / h) + 1);
  const ox = bmin[0], oy = bmin[1], oz = bmin[2];

  // Coarse pass (every 4th sample) to skip evaluation far from the surface
  const C = 4;
  const cnx = Math.ceil((nx - 1) / C) + 2;
  const cny = Math.ceil((ny - 1) / C) + 2;
  const cnz = Math.ceil((nz - 1) / C) + 2;
  const coarse = new Float32Array(cnx * cny * cnz);
  const ch = C * h;
  for (let k = 0; k < cnz; k++) {
    for (let j = 0; j < cny; j++) {
      for (let i = 0; i < cnx; i++) {
        coarse[i + cnx * (j + cny * k)] = sdf(ox + i * ch, oy + j * ch, oz + k * ch);
      }
    }
  }
  const band = ch * 1.18;
  const sxy = nx * ny;
  const vals = new Float32Array(sxy * nz);
  const csxy = cnx * cny;
  for (let k = 0; k < nz; k++) {
    const k0 = (k / C) | 0, tk = k / C - k0;
    const z = oz + k * h;
    for (let j = 0; j < ny; j++) {
      const j0 = (j / C) | 0, tj = j / C - j0;
      const y = oy + j * h;
      for (let i = 0; i < nx; i++) {
        const i0 = (i / C) | 0, ti = i / C - i0;
        const b = i0 + cnx * j0 + csxy * k0;
        const c00 = coarse[b] + (coarse[b + 1] - coarse[b]) * ti;
        const c10 = coarse[b + cnx] + (coarse[b + cnx + 1] - coarse[b + cnx]) * ti;
        const c01 = coarse[b + csxy] + (coarse[b + csxy + 1] - coarse[b + csxy]) * ti;
        const c11 = coarse[b + csxy + cnx] + (coarse[b + csxy + cnx + 1] - coarse[b + csxy + cnx]) * ti;
        const c0 = c00 + (c10 - c00) * tj;
        const c1 = c01 + (c11 - c01) * tj;
        const est = c0 + (c1 - c0) * tk;
        vals[i + nx * j + sxy * k] = Math.abs(est) > band ? est : sdf(ox + i * h, y, z);
      }
    }
  }

  const off = new Int32Array(8);
  for (let c = 0; c < 8; c++) off[c] = (c & 1) + nx * ((c >> 1) & 1) + sxy * ((c >> 2) & 1);
  const cellIdx = new Int32Array(sxy * nz).fill(-1);
  const pos = [];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const idx = i + nx * j + sxy * k;
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          v[c] = vals[idx + off[c]];
          if (v[c] < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (let e = 0; e < 24; e += 2) {
          const a = EDGES[e], bb = EDGES[e + 1];
          if (((mask >> a) & 1) === ((mask >> bb) & 1)) continue;
          const t = v[a] / (v[a] - v[bb]);
          const ax = a & 1, ay = (a >> 1) & 1, az = (a >> 2) & 1;
          sx += ax + ((bb & 1) - ax) * t;
          sy += ay + (((bb >> 1) & 1) - ay) * t;
          sz += az + (((bb >> 2) & 1) - az) * t;
          cnt++;
        }
        cellIdx[idx] = pos.length / 3;
        pos.push(ox + (i + sx / cnt) * h, oy + (j + sy / cnt) * h, oz + (k + sz / cnt) * h);
      }
    }
  }

  const ind = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) ind.push(a, c, b, a, d, c);
    else ind.push(a, b, c, a, c, d);
  };
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const idx = i + nx * j + sxy * k;
        if (cellIdx[idx] < 0) continue;
        const inside = vals[idx] < 0;
        if (j > 0 && k > 0 && inside !== vals[idx + 1] < 0) {
          quad(cellIdx[idx], cellIdx[idx - nx], cellIdx[idx - nx - sxy], cellIdx[idx - sxy], !inside);
        }
        if (i > 0 && k > 0 && inside !== vals[idx + nx] < 0) {
          quad(cellIdx[idx], cellIdx[idx - sxy], cellIdx[idx - sxy - 1], cellIdx[idx - 1], !inside);
        }
        if (i > 0 && j > 0 && inside !== vals[idx + sxy] < 0) {
          quad(cellIdx[idx], cellIdx[idx - 1], cellIdx[idx - 1 - nx], cellIdx[idx - nx], !inside);
        }
      }
    }
  }
  return { positions: new Float32Array(pos), indices: ind };
}

/* Mesh an SDF with 4-tap tetrahedral normals, 3-tap SDF ambient occlusion and baked vertex colours */
function buildSdfGeometry(THREE, sdf, bmin, bmax, h, shade, aoSdf, aoStep) {
  const { positions, indices } = polygonize(sdf, bmin, bmax, h);
  const n = positions.length / 3;
  const normals = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const e = h * 0.45;
  const out = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    const d1 = sdf(x + e, y - e, z - e);
    const d2 = sdf(x - e, y - e, z + e);
    const d3 = sdf(x - e, y + e, z - e);
    const d4 = sdf(x + e, y + e, z + e);
    let gx = d1 - d2 - d3 + d4;
    let gy = -d1 - d2 + d3 + d4;
    let gz = -d1 + d2 - d3 + d4;
    const gl = Math.hypot(gx, gy, gz) || 1;
    gx /= gl; gy /= gl; gz /= gl;
    normals[i * 3] = gx; normals[i * 3 + 1] = gy; normals[i * 3 + 2] = gz;

    let occ = 0, sca = 1;
    for (let s = 1; s <= 3; s++) {
      const hd = aoStep * s;
      occ += (hd - aoSdf(x + gx * hd, y + gy * hd, z + gz * hd)) * sca;
      sca *= 0.62;
    }
    const ao = clamp(1 - (0.19 * occ) / aoStep, 0, 1);
    shade(x, y, z, gx, gy, gz, ao, out);
    colors[i * 3] = out[0]; colors[i * 3 + 1] = out[1]; colors[i * 3 + 2] = out[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/* sRGB hex -> linear rgb triple (vertex colours are interpreted as linear) */
function lin(THREE, hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
function mix3(out, a, b, t) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}
function lerpInto(out, b, t) {
  out[0] += (b[0] - out[0]) * t;
  out[1] += (b[1] - out[1]) * t;
  out[2] += (b[2] - out[2]) * t;
  return out;
}
function scale3(out, f) {
  out[0] = clamp(out[0] * f, 0, 1.2);
  out[1] = clamp(out[1] * f, 0, 1.2);
  out[2] = clamp(out[2] * f, 0, 1.2);
}

export function createPearlEarring(ctx) {
  const { THREE, registerMaterial, createGalleryFrame } = ctx;

  const W = 2.40;
  const H = 2.86;
  const group = new THREE.Group();
  group.add(createGalleryFrame(W, H, 'vermeer', -0.86, 0.32));

  /* -------- 1. Deep luminous near-black backdrop (Vermeer's dark green-black glaze) -------- */
  const bgGeo = new THREE.PlaneGeometry(W, H, 28, 32);
  const bgPos = bgGeo.attributes.position;
  const bgCols = new Float32Array(bgPos.count * 3);
  const tmpC = new THREE.Color();
  const cCenter = new THREE.Color('#0c0d09');
  const cCorner = new THREE.Color('#020202');
  for (let i = 0; i < bgPos.count; i++) {
    const px = bgPos.getX(i), py = bgPos.getY(i);
    const d = Math.hypot((px + 0.35) / 1.45, (py - 0.22) / 1.65);
    const n = 0.06 * paintNoise(px * 0.4, py * 0.4, 0.2);
    tmpC.copy(cCenter).lerp(cCorner, clamp(d + n, 0, 1));
    bgCols[i * 3] = tmpC.r; bgCols[i * 3 + 1] = tmpC.g; bgCols[i * 3 + 2] = tmpC.b;
  }
  bgGeo.setAttribute('color', new THREE.BufferAttribute(bgCols, 3));
  const bgMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.98,
    metalness: 0,
    envMapIntensity: 0.12,
  });
  registerMaterial(bgMat, { color: '#d8d0c3', metalness: 0.02, roughness: 0.78 });
  const bgMesh = new THREE.Mesh(bgGeo, bgMat);
  bgMesh.position.z = -0.82;
  bgMesh.receiveShadow = true;
  group.add(bgMesh);

  /* -------- 2. Bust space: sculpted in true proportions, gently relief-compressed in depth -------- */
  const RELIEF = 0.74;
  const bust = new THREE.Group();
  bust.scale.z = RELIEF;
  group.add(bust);

  // Head transform: head units (HU) where chin->crown = 1.0, face looking down +Z
  const S = 1.20;
  const headPos = new THREE.Vector3(-0.14, 0.31, -0.26);
  const headQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.04, -0.49, -0.11, 'YXZ'));
  const headMat = new THREE.Matrix4().compose(headPos, headQuat, new THREE.Vector3(S, S, S));
  const inv = headMat.clone().invert().elements;
  const HL = [0, 0, 0];
  const toHead = (x, y, z) => {
    HL[0] = inv[0] * x + inv[4] * y + inv[8] * z + inv[12];
    HL[1] = inv[1] * x + inv[5] * y + inv[9] * z + inv[13];
    HL[2] = inv[2] * x + inv[6] * y + inv[10] * z + inv[14];
  };
  const headToModel = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(headMat);

  /* Eye geometry constants (HU) — luminous, open youthful eyes */
  const EYE_X = 0.130;
  const EYE_Y = 0.004;
  const EYE_Z = 0.285;
  const EYE_R = 0.066;

  // Almond lid aperture (angles in radians around the eyeball centre)
  // Youthful, luminous, attentive Vermeer gaze: clean arch touching top ~12% of iris
  const LID = { upper: 0, lower: 0 };
  function lidCurve(t) {
    const w = Math.max(0, 1 - t * t);
    LID.upper = 0.38 * Math.pow(w, 0.46) + 0.016 * t - 0.014;
    LID.lower = -0.26 * Math.pow(w, 0.65) + 0.020 * t - 0.014;
  }
  const LID_U0 = 0.03;
  const LID_HW = 0.81;

  // Eyelid: slender anatomical skin shell around the eyeball with almond aperture
  // and a soft, delicate supratarsal crease (no puffy doughnut rim)
  function lidSdf(px, py, pz, side) {
    const r = Math.sqrt(px * px + py * py + pz * pz);
    let shell = r - (EYE_R + 0.0062);
    if (shell > 0.030 || pz < -0.02) return shell;
    const u = Math.atan2(px * side, pz); // + toward outer corner
    const v = Math.atan2(py, Math.sqrt(px * px + pz * pz));
    const t = (u - LID_U0) / LID_HW;
    lidCurve(t);
    const w = Math.max(0, 1 - t * t);
    if (w > 0) {
      // subtle upper-lid crease without swelling the lower rim
      const crease = Math.exp(-(((v - (LID.upper + 0.21)) / 0.085) ** 2));
      shell += 0.0022 * crease * w;
    }
    const open = Math.max(v - LID.upper, LID.lower - v, (Math.abs(t) - 1) * 0.72) * r;
    return Math.max(shell, -open);
  }

  /* Head SDF in head units: classical youthful Vermeer oval, smooth unbroken contour */
  function headSdf(x, y, z) {
    const ax = Math.abs(x);
    // cranium + gentle forehead dome
    let d = sdEllipsoid(x, y - 0.09, z + 0.05, 0.30, 0.40, 0.39);
    d = smin(d, sdEllipsoid(x, y - 0.14, z - 0.08, 0.255, 0.24, 0.285), 0.08);
    // unified tapering facial ovoid (smooth convex egg silhouette from temple to chin)
    const jawT = smoothstep(-0.02, -0.38, y);
    const sx = 1 - 0.26 * jawT;
    d = smin(d, sdEllipsoid(x / sx, y + 0.045, z - 0.04, 0.275, 0.335, 0.355) * sx, 0.08);
    if (y < -0.02) {
      // soft rounded chin & continuous unbroken jawline sweep
      d = smin(d, sdEllipsoid(x, y + 0.348, z - 0.265, 0.086, 0.060, 0.085), 0.085);
      d = smin(d, sdCapsule(ax, y, z, 0.232, -0.14, -0.05, 0.068, -0.348, 0.215, 0.052, 0.048), 0.095);
    }
    // smooth temple & side-of-face transition
    d = smin(d, sdEllipsoid(ax - 0.195, y - 0.05, z - 0.11, 0.074, 0.105, 0.13), 0.09);
    if (z > 0.08) {
      // soft malar & cheek fullness tucked cleanly inside the facial oval
      d = smin(d, sdEllipsoid(ax - 0.145, y + 0.068, z - 0.255, 0.088, 0.068, 0.078), 0.085);
      d = smin(d, sdEllipsoid(ax - 0.125, y + 0.175, z - 0.228, 0.098, 0.105, 0.095), 0.10);
      if (y > -0.13) {
        // delicate feminine brow arch curving smoothly back at temples
        d = smin(d, sdEllipsoid(x, y - 0.080, z - 0.285 + 2.4 * ax * ax, 0.185, 0.036, 0.045), 0.075);
        // clean eye sockets & slender anatomical eyelids
        d = smax(d, -sdEllipsoid(ax - EYE_X, y - 0.002, z - 0.358, 0.076, 0.054, 0.038), 0.044);
        d = smin(d, lidSdf(x - EYE_X, y - EYE_Y, z - EYE_Z, 1), 0.008);
        d = smin(d, lidSdf(x + EYE_X, y - EYE_Y, z - EYE_Z, -1), 0.008);
      }
      if (ax < 0.12 && y < 0.1 && y > -0.22) {
        // slender, straight classical nose smoothly blended into cheeks (Vermeer softness)
        let n = sdCapsule(x, y, z, 0, 0.045, 0.336, 0, -0.126, 0.428, 0.017, 0.021);
        n = smin(n, sdSphere(x, y + 0.132, z - 0.426, 0.026), 0.028);
        n = smin(n, sdEllipsoid(ax - 0.030, y + 0.137, z - 0.402, 0.021, 0.016, 0.022), 0.026);
        d = smin(d, n, 0.042);
        // subtle philtrum & tucked-under nostrils (never visible as front holes)
        d = smax(d, -sdEllipsoid(x, y + 0.185, z - 0.378, 0.014, 0.022, 0.014), 0.016);
        d = smax(d, -sdEllipsoid(ax - 0.016, y + 0.153, z - 0.404, 0.0075, 0.0038, 0.0085), 0.006);
      }
      if (ax < 0.22 && y < -0.10 && y > -0.40) {
        // dental-barrel curvature so mouth corners wrap softly around the face
        const mz = z + 1.45 * x * x;
        d = smin(d, sdEllipsoid(x, y + 0.238, mz - 0.282, 0.13, 0.085, 0.095), 0.085);
        // upper lip with classic Cupid's bow & soft central tubercle
        const bowDip = 0.0055 * Math.exp(-((ax / 0.017) ** 2));
        const uLipY = -0.220 - 0.35 * x * x - bowDip;
        d = smin(d, sdEllipsoid(x, y - uLipY, mz - 0.356, 0.078, 0.020, 0.030), 0.018);
        d = smin(d, sdSphere(x, y + 0.228, mz - 0.366, 0.018), 0.015);
        // lush, fuller lower lip gently lifting at soft corners
        const lLipY = -0.253 + 0.85 * x * x;
        d = smin(d, sdEllipsoid(x, y - lLipY, mz - 0.358, 0.071, 0.026, 0.033), 0.020);
        // delicately parted mouth cleft
        const cleftY = -0.236 + 0.35 * x * x;
        d = smax(d, -sdEllipsoid(x, y - cleftY, mz - 0.400, 0.058, 0.0070, 0.055), 0.005);
        // gentle, soft mentolabial transition above chin
        d = smax(d, -sdEllipsoid(x, y + 0.298, z - 0.366, 0.058, 0.014, 0.016), 0.030);
      }
    }
    if (ax > 0.20 && z < 0.08 && y < 0.08 && y > -0.25) {
      // ear: delicate helix, carved concha & soft lobe
      let ear = sdEllipsoid(ax - 0.288, y + 0.09, z + 0.04, 0.032, 0.098, 0.058);
      ear = smin(ear, sdSphere(ax - 0.286, y + 0.155, z + 0.025, 0.028), 0.018);
      ear = smax(ear, -sdEllipsoid(ax - 0.318, y + 0.082, z + 0.035, 0.018, 0.06, 0.034), 0.012);
      d = smin(d, ear, 0.024);
    }
    return d;
  }

  // Neck in model space (graceful turned neck with subtle sternocleidomastoid tension)
  const neckTop = headToModel(0, -0.25, -0.08);
  const neckBot = new THREE.Vector3(0.09, -0.47, -0.44);
  const scmTop = headToModel(0.14, -0.16, -0.08);
  const scmBot = new THREE.Vector3(-0.04, -0.52, -0.34);
  function skinSdf(x, y, z) {
    toHead(x, y, z);
    const hd = headSdf(HL[0], HL[1], HL[2]) * S;
    let nk = sdCapsule(x, y, z, neckTop.x, neckTop.y, neckTop.z, neckBot.x, neckBot.y, neckBot.z, 0.195, 0.245);
    nk = smin(nk, sdCapsule(x, y, z, scmTop.x, scmTop.y, scmTop.z, scmBot.x, scmBot.y, scmBot.z, 0.032, 0.042), 0.08);
    return smin(hd, nk, 0.09);
  }

  /* -------- Turban: fitted ultramarine headscarf band + twisted ochre silk crown (head units) -------- */
  function blueSdf(x, y, z) {
    toHead(x, y, z);
    const hx = HL[0], hy = HL[1], hz = HL[2];
    // Smooth unbroken diagonal headscarf edge from mid-forehead down behind the ear
    const lowerEdge = 0.192 - 0.34 * (0.36 - hz) - 0.075 * (hx / 0.32) * (hx / 0.32);
    const above = hy - lowerEdge;
    const roll = 0.009 * Math.exp(-((above / 0.030) ** 2));
    // Crisp gathered diagonal headscarf pleats, fading cleanly near the headband rim
    const sideW = smoothstep(-0.05, 0.25, hx);
    const p1 = 0.5 + 0.5 * Math.sin(19 * (0.78 * hy + 0.50 * hz - 0.32 * hx) + 0.5);
    const p2 = 0.5 + 0.5 * Math.sin(33 * (0.45 * hy - 0.72 * hx + 0.52 * hz) + 1.8);
    const fold = (0.013 * Math.pow(p1, 1.55) + 0.008 * Math.pow(p2, 1.4)) * (0.42 + 0.88 * sideW);
    // Single clean cranial wrap shell (eliminates temple notch)
    let d = sdEllipsoid(hx, hy - 0.105, hz + 0.040, 0.348, 0.442, 0.432);
    d = d - fold * smoothstep(0.02, 0.11, above) - roll;
    d = smax(d, -above, 0.016);
    // Clean upper contour where the ochre crown wraps over the top
    const topMask = 0.465 + 0.18 * hz;
    d = smax(d, hy - topMask, 0.038);
    return d * S;
  }

  function crownSdf(x, y, z) {
    toHead(x, y, z);
    const hx = HL[0], hy = HL[1], hz = HL[2];
    // Sleek, folded golden-ochre wrap arching cleanly behind the blue band to the back knot
    let d = sdEllipsoid(hx - 0.04, hy - 0.425, hz + 0.14, 0.285, 0.185, 0.35);
    d = smin(d, sdEllipsoid(hx - 0.10, hy - 0.38, hz + 0.30, 0.195, 0.195, 0.195), 0.15);
    // Crisp overlapping diagonal wrapped silk bands across the crown
    const q1 = 0.5 + 0.5 * Math.sin(24 * (0.52 * hx + 0.84 * hz) + 9.0 * hy + 0.3);
    const q2 = 0.5 + 0.5 * Math.sin(42 * (0.76 * hx - 0.42 * hz + 0.50 * hy));
    const fold = 0.015 * Math.pow(q1, 1.65) + 0.006 * q2;
    d -= fold;
    d = smax(d, 0.25 - hy, 0.042);
    return d * S;
  }

  /* -------- Jacket & white linen collar (model space) -------- */
  // Standing white Dutch linen collar peeking continuously from front-left throat to under the pearl
  const collarAxis = new THREE.Vector3(-0.42, 1.0, 0.18).normalize();
  const collarC = new THREE.Vector3(0.08, -0.40, -0.40);
  const cb1 = new THREE.Vector3().crossVectors(collarAxis, new THREE.Vector3(0, 0, 1)).normalize();
  const cb2 = new THREE.Vector3().crossVectors(collarAxis, cb1);
  function collarSdf(x, y, z) {
    const qx = x - collarC.x, qy = y - collarC.y, qz = z - collarC.z;
    const cy = qx * collarAxis.x + qy * collarAxis.y + qz * collarAxis.z;
    const rx = qx - collarAxis.x * cy, ry = qy - collarAxis.y * cy, rz = qz - collarAxis.z * cy;
    const rr = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const ang = Math.atan2(rx * cb2.x + ry * cb2.y + rz * cb2.z, rx * cb1.x + ry * cb1.y + rz * cb1.z);
    const R = 0.285 - 0.34 * cy + 0.006 * Math.sin(ang * 6.0) + 0.004 * Math.cos(ang * 11.0);
    const dx = rr - R;
    const ex = Math.abs(dx) - 0.009;
    const ey = Math.abs(cy) - 0.052;
    return Math.hypot(Math.max(ex, 0), Math.max(ey, 0)) + Math.min(Math.max(ex, ey), 0) - 0.010;
  }

  // Body turned over shoulder: sunlit sloping front-left shoulder/sleeve, shadowed olive-umber back,
  // with a crisp neckline opening so the white collar emerges cleanly all around the throat.
  function jacketSdf(x, y, z) {
    // Broad lower torso / back filling lower-right
    let d = sdEllipsoid(x - 0.28, y + 1.05, z + 0.54, 0.64, 0.68, 0.48);
    // Sloping sunlit foreground shoulder & upper arm sweeping down-left
    d = smin(d, sdCapsule(x, y, z, 0.02, -0.78, -0.26, -0.38, -1.64, -0.10, 0.30, 0.38), 0.22);
    // Subtle shoulder/sleeve ridge seam & gathered sleeve fullness
    d = smin(d, sdCapsule(x, y, z, -0.02, -0.80, -0.18, 0.56, -1.32, -0.28, 0.12, 0.16), 0.16);
    // Far shoulder & back yoke tucked behind collar and hanging cloth
    d = smin(d, sdEllipsoid(x - 0.58, y + 0.54, z + 0.74, 0.32, 0.24, 0.30), 0.18);
    d = smin(d, sdCapsule(x, y, z, 0.04, -0.52, -0.44, 0.48, -0.40, -0.66, 0.17, 0.17), 0.15);
    // Structured cloth folds & gathered pleats across the sleeve/back
    const seamDist = Math.abs((y + 0.88) + 0.55 * (x - 0.22));
    const pleatEnv = Math.exp(-((seamDist / 0.28) ** 2)) * smoothstep(-0.1, 0.35, x);
    const folds =
      0.015 * Math.sin(7.2 * (y - 0.85 * x) + 1.1) +
      0.009 * Math.sin(13.5 * (x + 0.45 * y) + 2.0 * z) +
      0.011 * Math.sin(29.0 * (x - 0.45 * y)) * pleatEnv;
    d -= folds;
    // Neckline recess around collar axis so the full white collar sweeps cleanly across the throat
    const qx = x - collarC.x, qy = y - collarC.y, qz = z - collarC.z;
    const cy = qx * collarAxis.x + qy * collarAxis.y + qz * collarAxis.z;
    const rx = qx - collarAxis.x * cy, ry = qy - collarAxis.y * cy, rz = qz - collarAxis.z * cy;
    const neckCut = Math.max(Math.sqrt(rx * rx + ry * ry + rz * rz) - 0.292, -(cy + 0.032));
    d = smax(d, -neckCut, 0.022);
    d = smax(d, -(z + 1.08), 0.04);
    return smax(d, -(y + 1.45), 0.008);
  }

  const sceneSdf = (x, y, z) =>
    Math.min(skinSdf(x, y, z), blueSdf(x, y, z), crownSdf(x, y, z), jacketSdf(x, y, z), collarSdf(x, y, z));
  // Local occluder sets with fast spatial gates for AO speed
  const aoSkin = (x, y, z) => {
    let d = skinSdf(x, y, z);
    if (y > 0.02) d = Math.min(d, blueSdf(x, y, z));
    if (y < -0.15) d = Math.min(d, collarSdf(x, y, z));
    return d;
  };
  const aoBlue = (x, y, z) => Math.min(blueSdf(x, y, z), crownSdf(x, y, z), skinSdf(x, y, z));
  const aoCrown = (x, y, z) => Math.min(crownSdf(x, y, z), blueSdf(x, y, z));
  const aoJacket = (x, y, z) => (y > -0.7 ? Math.min(jacketSdf(x, y, z), collarSdf(x, y, z)) : jacketSdf(x, y, z));
  const aoCollar = (x, y, z) => Math.min(collarSdf(x, y, z), jacketSdf(x, y, z), skinSdf(x, y, z));

  /* -------- Vermeer colour palettes (linear) -------- */
  const P = (hex) => lin(THREE, hex);
  const SKIN_HI = P('#d8b18e');      // warm luminous Vermeer cream-peach highlight
  const SKIN_LIT = P('#be926f');     // golden-peach mid-light
  const SKIN_MID = P('#906447');     // warm golden-ochre halftone
  const SKIN_SHADOW = P('#482f1f');  // velvety warm umber shadow (right cheek & ear)
  const SKIN_DEEP = P('#1f140d');    // deep velvet shadow under jaw & behind ear
  const BLUSH = P('#c97062');
  const LIP_HI = P('#e48880');       // moist pearly lower-lip catchlight
  const LIP = P('#9c2824');          // rich Vermeer carmine-rose
  const LIP_DARK = P('#440d0c');
  const MOUTH = P('#260b08');
  const LASH = P('#24160e');
  const LID_WARM = P('#c98676');
  const LID_CREASE = P('#7c523c');
  const BROW = P('#9e7a5c');
  const L = new THREE.Vector3(-0.80, 0.42, 0.48).normalize(); // Vermeer's side window light from upper-left

  const tmpA = [0, 0, 0];
  function skinShade(x, y, z, nx, ny, nz, ao, out) {
    toHead(x, y, z);
    const hx = HL[0], hy = HL[1], hz = HL[2];
    const ndl = nx * L.x + ny * L.y + nz * L.z;
    // Soft luminous chiaroscuro falloff across the cheek toward the shadowed ear
    let lit = clamp(0.48 + 0.64 * ndl, 0, 1) * (0.44 + 0.56 * ao);
    // Soft jaw-cast shadow darkening the upper neck so the pearl glows out of velvet shadow
    const jawShadow = smoothstep(-0.02, -0.22, y) * smoothstep(-0.22, 0.20, x);
    lit *= 1 - 0.32 * jawShadow;

    if (lit > 0.72) mix3(out, SKIN_LIT, SKIN_HI, (lit - 0.72) / 0.28);
    else if (lit > 0.46) mix3(out, SKIN_MID, SKIN_LIT, (lit - 0.46) / 0.26);
    else if (lit > 0.20) mix3(out, SKIN_SHADOW, SKIN_MID, (lit - 0.20) / 0.26);
    else mix3(out, SKIN_DEEP, SKIN_SHADOW, lit / 0.20);

    // Subtle warm reflected light along the lower jaw & front-left neck edge
    const bounce = clamp(-ny * 0.5 + nz * 0.5, 0, 1) * (1 - lit) * smoothstep(-0.48, -0.18, y);
    lerpInto(out, SKIN_MID, 0.14 * bounce);

    // Painterly tonal micro-variation
    scale3(out, 1 + 0.028 * paintNoise(x * 1.4, y * 1.4, z * 1.4));

    if (hz > 0.12) {
      const ax = Math.abs(hx);
      // Warm rosy glow across cheeks & delicate flush on nose tip/chin
      const bl = Math.exp(-(((ax - 0.14) / 0.082) ** 2 + ((hy + 0.115) / 0.082) ** 2));
      lerpInto(out, BLUSH, 0.30 * bl * (0.4 + 0.6 * lit));
      const nosePink = Math.exp(-((ax / 0.044) ** 2 + ((hy + 0.132) / 0.038) ** 2));
      lerpInto(out, BLUSH, 0.14 * nosePink);

      // Lush Cupid's bow lips + iconic Vermeer moist highlights
      const mz = hz + 1.45 * hx * hx;
      const bowDip = 0.0055 * Math.exp(-((ax / 0.017) ** 2));
      const uLipY = -0.220 - 0.35 * hx * hx - bowDip;
      const lLipY = -0.253 + 0.85 * hx * hx;
      const cleftY = -0.236 + 0.35 * hx * hx;
      const lipX = Math.exp(-((hx / 0.076) ** 4));
      const up = Math.exp(-(((hy - uLipY) / 0.017) ** 2));
      const lo = Math.exp(-(((hy - lLipY) / 0.023) ** 2));
      const lipZ = smoothstep(0.305, 0.345, mz);
      const uMask = clamp(lipX * up * lipZ, 0, 1);
      const lMask = clamp(lipX * lo * lipZ, 0, 1);
      lerpInto(out, mix3(tmpA, LIP_DARK, LIP, clamp(lit * 0.95, 0, 1)), 0.94 * uMask);
      lerpInto(out, mix3(tmpA, LIP_DARK, LIP, clamp(lit * 1.20, 0, 1)), 0.96 * lMask);
      // Iconic moist Vermeer lower-lip sheen + tiny left-corner pearl-pink catchlight
      const lGloss = Math.exp(-(((hx + 0.012) / 0.034) ** 2 + ((hy - lLipY) / 0.010) ** 2)) * lMask * lit;
      const cGloss = Math.exp(-(((hx + 0.050) / 0.011) ** 2 + ((hy - cleftY + 0.004) / 0.008) ** 2)) * lipZ;
      lerpInto(out, LIP_HI, clamp(0.42 * lGloss + 0.36 * cGloss, 0, 0.52));
      const gap = Math.exp(-(((hy - cleftY) / 0.008) ** 2)) * Math.exp(-((hx / 0.060) ** 4)) * smoothstep(0.32, 0.36, mz);
      lerpInto(out, MOUTH, Math.min(0.95, gap * 1.25));

      // Very faint pale-taupe brows (Vermeer's signature barely-there eyebrows)
      const browArc = 0.078 + 0.018 * Math.cos(((ax - 0.130) / 0.105) * 1.5);
      const br = Math.exp(-(((hy - browArc) / 0.015) ** 2)) * Math.exp(-(((ax - 0.130) / 0.076) ** 4));
      lerpInto(out, BROW, 0.32 * br);

      // Eyelids: subtle supratarsal crease, crisp dark lash margin, soft warm lower rim
      for (let s = -1; s <= 1; s += 2) {
        const px = hx - s * EYE_X, py = hy - EYE_Y, pz = hz - EYE_Z;
        const r = Math.sqrt(px * px + py * py + pz * pz);
        if (r > EYE_R + 0.032 || pz < 0) continue;
        const u = Math.atan2(px * s, pz);
        const vv = Math.atan2(py, Math.sqrt(px * px + pz * pz));
        const t = (u - LID_U0) / LID_HW;
        lidCurve(t);
        const near = Math.exp(-(((r - EYE_R - 0.006) / 0.012) ** 2));
        const inSpan = smoothstep(1.10, 0.84, Math.abs(t));
        const lash = Math.exp(-(((vv - LID.upper - 0.025) / 0.055) ** 2)) * inSpan * near;
        const crease = Math.exp(-(((vv - LID.upper - 0.21) / 0.085) ** 2)) * inSpan * near;
        const rim = Math.exp(-(((vv - LID.lower + 0.03) / 0.055) ** 2)) * inSpan * near;
        const under = Math.exp(-(((vv - LID.lower + 0.18) / 0.11) ** 2)) * inSpan * near;
        lerpInto(out, LID_WARM, 0.30 * rim);
        lerpInto(out, LID_CREASE, 0.34 * crease + 0.16 * under);
        lerpInto(out, LASH, 0.78 * lash * (0.45 + 0.55 * smoothstep(-0.6, 0.6, t)));
      }
    }
  }

  const BLUE_HI = P('#5481c2');    // sunlit cerulean forehead band
  const BLUE_LIT = P('#2c55a2');   // rich lapis ultramarine
  const BLUE_MID = P('#152d6b');   // deep ultramarine
  const BLUE_DARK = P('#060d24');  // deep indigo fold shadow
  function blueShade(x, y, z, nx, ny, nz, ao, out) {
    const ndl = nx * L.x + ny * L.y + nz * L.z;
    const lit = clamp(0.45 + 0.66 * ndl, 0, 1) * (0.22 + 0.78 * ao);
    if (lit > 0.68) mix3(out, BLUE_LIT, BLUE_HI, (lit - 0.68) / 0.32);
    else if (lit > 0.38) mix3(out, BLUE_MID, BLUE_LIT, (lit - 0.38) / 0.30);
    else mix3(out, BLUE_DARK, BLUE_MID, lit / 0.38);
    scale3(out, 1 + 0.06 * paintNoise(x * 2.1, y * 2.1, z * 2.1));
  }

  const OCH_HI = P('#d8b970');     // sunlit golden silk ochre
  const OCH_LIT = P('#b0893e');
  const OCH_MID = P('#6e5122');
  const OCH_DARK = P('#291c09');
  function ochreShade(x, y, z, nx, ny, nz, ao, out) {
    const ndl = nx * L.x + ny * L.y + nz * L.z;
    const lit = clamp(0.46 + 0.64 * ndl, 0, 1) * (0.22 + 0.78 * ao);
    if (lit > 0.68) mix3(out, OCH_LIT, OCH_HI, (lit - 0.68) / 0.32);
    else if (lit > 0.36) mix3(out, OCH_MID, OCH_LIT, (lit - 0.36) / 0.32);
    else mix3(out, OCH_DARK, OCH_MID, lit / 0.36);
    scale3(out, 1 + 0.05 * paintNoise(x * 1.8, y * 1.8, z * 1.8));
  }

  const JK_HI = P('#9c7b38');      // sunlit warm golden-ochre shoulder
  const JK_MID = P('#5b4720');     // warm ochre-olive midtone
  const JK_OLIVE = P('#2f2c17');   // Vermeer's greenish-olive back shadow
  const JK_DARK = P('#121007');
  function jacketShade(x, y, z, nx, ny, nz, ao, out) {
    const ndl = nx * L.x + ny * L.y + nz * L.z;
    const backShade = 1 - 0.42 * smoothstep(0.05, 0.65, x);
    const lit = clamp(0.42 + 0.68 * ndl, 0, 1) * (0.22 + 0.78 * ao) * backShade;
    if (lit > 0.56) mix3(out, JK_MID, JK_HI, (lit - 0.56) / 0.44);
    else if (lit > 0.24) mix3(out, JK_OLIVE, JK_MID, (lit - 0.24) / 0.32);
    else mix3(out, JK_DARK, JK_OLIVE, lit / 0.24);
    scale3(out, 1 + 0.07 * paintNoise(x * 1.9, y * 1.9, z * 1.9));
  }

  const COL_LIT = P('#e8e1d4');
  const COL_MID = P('#a8a296');
  const COL_DARK = P('#55534d');
  function collarShade(x, y, z, nx, ny, nz, ao, out) {
    const ndl = nx * L.x + ny * L.y + nz * L.z;
    const lit = clamp(0.52 + 0.58 * ndl, 0, 1) * (0.30 + 0.70 * ao);
    if (lit > 0.52) mix3(out, COL_MID, COL_LIT, (lit - 0.52) / 0.48);
    else mix3(out, COL_DARK, COL_MID, lit / 0.52);
  }

  /* -------- Bounds helpers -------- */
  function headBounds(minHU, maxHU, extra = []) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    const pts = [...extra];
    for (let c = 0; c < 8; c++) {
      pts.push(headToModel(c & 1 ? maxHU[0] : minHU[0], c & 2 ? maxHU[1] : minHU[1], c & 4 ? maxHU[2] : minHU[2]));
    }
    for (const p of pts) {
      lo[0] = Math.min(lo[0], p.x); lo[1] = Math.min(lo[1], p.y); lo[2] = Math.min(lo[2], p.z);
      hi[0] = Math.max(hi[0], p.x); hi[1] = Math.max(hi[1], p.y); hi[2] = Math.max(hi[2], p.z);
    }
    return [lo, hi];
  }

  const makeMat = (opts, sculpt) => {
    const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, metalness: 0, ...opts });
    registerMaterial(m, sculpt);
    return m;
  };
  const addMesh = (geo, mat, parent = bust) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  /* -------- 3. Skin (head + neck) -------- */
  {
    const nb = neckBot;
    const [lo, hi] = headBounds([-0.36, -0.48, -0.45], [0.36, 0.48, 0.50], [
      new THREE.Vector3(nb.x - 0.28, nb.y - 0.28, nb.z - 0.28),
      new THREE.Vector3(nb.x + 0.28, nb.y, nb.z + 0.28),
    ]);
    const geo = buildSdfGeometry(THREE, skinSdf, lo, hi, 0.0094, skinShade, aoSkin, 0.020);
    addMesh(
      geo,
      makeMat(
        { roughness: 0.56, clearcoat: 0.06, clearcoatRoughness: 0.55, envMapIntensity: 0.30 },
        { color: '#efe7da', metalness: 0.03, roughness: 0.64, clearcoat: 0 }
      )
    );
  }

  /* -------- 4. Turban (blue band + twisted ochre crown) -------- */
  {
    const [lo, hi] = headBounds([-0.40, -0.14, -0.50], [0.40, 0.58, 0.45]);
    const geo = buildSdfGeometry(THREE, blueSdf, lo, hi, 0.0118, blueShade, aoBlue, 0.024);
    addMesh(
      geo,
      makeMat(
        { roughness: 0.80, sheen: 0.3, sheenColor: '#8db4ec', sheenRoughness: 0.65, envMapIntensity: 0.24 },
        { color: '#e2d9cb', metalness: 0.03, roughness: 0.68 }
      )
    );
  }
  {
    const [lo, hi] = headBounds([-0.32, 0.22, -0.60], [0.40, 0.68, 0.28]);
    const geo = buildSdfGeometry(THREE, crownSdf, lo, hi, 0.0125, ochreShade, aoCrown, 0.024);
    addMesh(
      geo,
      makeMat(
        { roughness: 0.62, sheen: 0.55, sheenColor: '#fff0c0', sheenRoughness: 0.45, envMapIntensity: 0.34 },
        { color: '#ece4d7', metalness: 0.03, roughness: 0.65 }
      )
    );
  }

  /* -------- 5. Jacket & white linen collar -------- */
  {
    const geo = buildSdfGeometry(THREE, jacketSdf, [-1.18, -1.47, -1.12], [1.22, -0.14, 0.30], 0.023, jacketShade, aoJacket, 0.038);
    addMesh(
      geo,
      makeMat(
        { roughness: 0.88, envMapIntensity: 0.22 },
        { color: '#ded6c9', metalness: 0.03, roughness: 0.7 }
      )
    );
  }
  {
    const lo = [collarC.x - 0.38, collarC.y - 0.38, collarC.z - 0.38];
    const hi = [collarC.x + 0.38, collarC.y + 0.38, collarC.z + 0.38];
    const geo = buildSdfGeometry(THREE, collarSdf, lo, hi, 0.0098, collarShade, aoCollar, 0.018);
    addMesh(
      geo,
      makeMat(
        { roughness: 0.74, envMapIntensity: 0.26 },
        { color: '#ece4d7', metalness: 0.03, roughness: 0.68 }
      )
    );
  }

  /* -------- 6. Hanging silk tail: two layered panels (front ochre + rear blue lining) -------- */
  const BL_HI = P('#85a8d8');
  const BL_MID = P('#3c5f9d');
  const BL_DK = P('#11224a');

  function buildDrapeSheet(opts) {
    const { segU, segV, cxFn, cyFn, czFn, hwFn, foldFn, colorFn, hemDropFn } = opts;
    const pos = new Float32Array((segU + 1) * (segV + 1) * 3);
    const col = new Float32Array((segU + 1) * (segV + 1) * 3);
    const ax = 1 / Math.hypot(1, 0.38), az = -0.38 / Math.hypot(1, 0.38);
    const sheetN = [-az, 0, ax];
    const out = [0, 0, 0];
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const cx = cxFn(v);
      const cyBase = cyFn(v);
      const cz = czFn(v);
      const hw = hwFn(v);
      for (let iu = 0; iu <= segU; iu++) {
        const u = (iu / segU) * 2 - 1;
        const { disp, slope } = foldFn(u, v);
        let x = cx + ax * u * hw + sheetN[0] * disp;
        let y = cyBase + (hemDropFn ? hemDropFn(u, v) : 0);
        let z = cz + az * u * hw + sheetN[2] * disp;
        const wgt = smoothstep(0.14, 0.30, v);
        for (let it = 0; it < 3 && wgt > 0; it++) {
          const d = sceneSdf(x, y, z);
          const margin = 0.028;
          if (d >= margin) break;
          const e = 0.01;
          let gx = sceneSdf(x + e, y, z) - sceneSdf(x - e, y, z);
          let gy = sceneSdf(x, y + e, z) - sceneSdf(x, y - e, z);
          let gz = sceneSdf(x, y, z + e) - sceneSdf(x, y, z - e);
          const gl = Math.hypot(gx, gy, gz) || 1;
          const push = (margin - d) * wgt;
          x += (gx / gl) * push; y += (gy / gl) * push; z += (gz / gl) * push;
        }
        const k = (iv * (segU + 1) + iu) * 3;
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
        colorFn(u, v, slope, x, y, z, out);
        col[k] = out[0]; col[k + 1] = out[1]; col[k + 2] = out[2];
      }
    }
    const idx = [];
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * (segU + 1) + iu, b = a + 1, c = a + segU + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // Layer A: Front golden-ochre silk cascade (tucked into crown knot, ending in folded blue hem)
  {
    const geo = buildDrapeSheet({
      segU: 34,
      segV: 68,
      cxFn: (v) => 0.16 + 0.58 * Math.pow(v, 0.72) + 0.05 * Math.sin(v * Math.PI),
      cyFn: (v) => 0.90 - 1.70 * v,
      czFn: (v) => -0.44 + 0.20 * v + 0.04 * Math.sin(v * Math.PI),
      hwFn: (v) => 0.072 + 0.095 * Math.pow(v, 0.85),
      hemDropFn: (u, v) => -0.055 * smoothstep(0.6, 1.0, v) * (0.4 + 0.6 * Math.cos(u * 2.6 - 0.5)),
      foldFn: (u, v) => {
        const ph1 = u * 8.2 + 0.9 + v * 0.9;
        const ph2 = u * 16.5 - 0.4 + v * 2.2;
        const env = 0.25 + 0.75 * smoothstep(0.0, 0.85, v);
        const hemLip = 0.014 * Math.exp(-(((v - 0.84) / 0.025) ** 2));
        const disp = (0.036 * Math.sin(ph1) + 0.013 * Math.sin(ph2)) * env + hemLip;
        const slope = 0.72 * Math.cos(ph1) + 0.28 * Math.cos(ph2);
        return { disp, slope };
      },
      colorFn: (u, v, slope, x, y, z, out) => {
        const sh = clamp(0.56 + 0.44 * slope - 0.20 * (1 - smoothstep(0.0, 0.20, v)) - 0.14 * smoothstep(0.2, 1.0, u), 0, 1);
        const edge = 1 - 0.28 * smoothstep(0.76, 1.0, Math.abs(u));
        const t = sh * edge;
        if (t > 0.52) mix3(tmpA, OCH_MID, OCH_HI, (t - 0.52) / 0.48);
        else mix3(tmpA, OCH_DARK, OCH_MID, t / 0.52);

        const cuffLine = 0.84 - 0.025 * Math.sin(u * 3.2);
        const cuff = smoothstep(cuffLine - 0.014, cuffLine + 0.014, v);
        const blue = [0, 0, 0];
        if (t > 0.5) mix3(blue, BL_MID, BL_HI, (t - 0.5) / 0.5);
        else mix3(blue, BL_DK, BL_MID, t / 0.5);
        const crease = 1 - 0.25 * Math.exp(-(((v - cuffLine) / 0.016) ** 2));
        out[0] = (tmpA[0] + (blue[0] - tmpA[0]) * cuff) * crease;
        out[1] = (tmpA[1] + (blue[1] - tmpA[1]) * cuff) * crease;
        out[2] = (tmpA[2] + (blue[2] - tmpA[2]) * cuff) * crease;
        scale3(out, 1 + 0.05 * paintNoise(x * 2.0, y * 2.0, z * 2.0));
      },
    });
    addMesh(
      geo,
      makeMat(
        { roughness: 0.62, side: THREE.DoubleSide, sheen: 0.55, sheenColor: '#fff0c0', sheenRoughness: 0.45, envMapIntensity: 0.34 },
        { color: '#e6ded0', metalness: 0.03, roughness: 0.68 }
      )
    );
  }

  // Layer B: Rear/under blue-lined silk fold emerging cleanly behind the crown knot & peeking out along the right
  {
    const geo = buildDrapeSheet({
      segU: 20,
      segV: 60,
      cxFn: (v) => 0.20 + 0.70 * Math.pow(v, 0.76),
      cyFn: (v) => 0.77 - 1.57 * v,
      czFn: (v) => -0.54 + 0.16 * v,
      hwFn: (v) => 0.055 + 0.095 * Math.pow(v, 0.85),
      hemDropFn: (u, v) => -0.04 * smoothstep(0.65, 1.0, v) * (0.5 + 0.5 * Math.sin(u * 2.8 + 0.8)),
      foldFn: (u, v) => {
        const ph = u * 6.8 + 2.1 + v * 1.1;
        const env = 0.3 + 0.7 * v;
        return { disp: 0.028 * Math.sin(ph) * env, slope: Math.cos(ph) };
      },
      colorFn: (u, v, slope, x, y, z, out) => {
        const depthFade = 0.36 + 0.60 * smoothstep(0.15, 0.95, v);
        const sh = clamp((0.46 + 0.44 * slope) * depthFade, 0, 1);
        if (sh > 0.52) mix3(out, BL_MID, BL_HI, (sh - 0.52) / 0.48);
        else mix3(out, BL_DK, BL_MID, sh / 0.52);
        scale3(out, 1 + 0.05 * paintNoise(x * 2.2, y * 2.2, z * 2.2));
      },
    });
    addMesh(
      geo,
      makeMat(
        { roughness: 0.70, side: THREE.DoubleSide, sheen: 0.35, sheenColor: '#98bce8', sheenRoughness: 0.55, envMapIntensity: 0.26 },
        { color: '#ded6c9', metalness: 0.03, roughness: 0.68 }
      )
    );
  }

  /* -------- 7. Soulful 3D eyes with upper-lid cast shadow, catchlights & subtle teeth -------- */
  const headGroup = new THREE.Group();
  headGroup.matrixAutoUpdate = false;
  headGroup.matrix.copy(headMat);
  bust.add(headGroup);

  // Subtle warm-ivory glimpse of upper teeth tucked deep inside the parted mouth shadow
  {
    const teethGeo = new THREE.CylinderGeometry(0.056, 0.054, 0.019, 20, 1, true, -0.78, 1.56);
    const tp = teethGeo.attributes.position;
    const tc = new Float32Array(tp.count * 3);
    const T_LIT = P('#b8a898');
    const T_DK = P('#524034');
    const out = [0, 0, 0];
    for (let i = 0; i < tp.count; i++) {
      const tx = tp.getX(i), ty = tp.getY(i);
      const center = Math.exp(-((tx / 0.036) ** 2)) * smoothstep(0.009, -0.006, ty);
      mix3(out, T_DK, T_LIT, 0.28 + 0.58 * center);
      tc[i * 3] = out[0]; tc[i * 3 + 1] = out[1]; tc[i * 3 + 2] = out[2];
    }
    teethGeo.setAttribute('color', new THREE.BufferAttribute(tc, 3));
    const teethMat = makeMat(
      { roughness: 0.35, envMapIntensity: 0.24 },
      { color: '#efe7da', metalness: 0.02, roughness: 0.62 }
    );
    const teeth = new THREE.Mesh(teethGeo, teethMat);
    teeth.position.set(0, -0.231, 0.298);
    headGroup.add(teeth);
  }

  const SCLERA = P('#e5ddd0');
  const SCLERA_SH = P('#8f7f72');
  const CARUNCLE = P('#b8786e');
  const IRIS_IN = P('#3d3227');    // deep luminous dark hazel-slate iris
  const IRIS_OUT = P('#191410');
  const IRIS_RING = P('#0e0b09');
  const PUPIL = P('#050403');
  const CATCHLIGHT = P('#fdfaf2');

  const eyeMat = makeMat(
    { roughness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.0 },
    { color: '#efe7da', metalness: 0.02, roughness: 0.62, clearcoat: 0 }
  );

  // Balanced gaze toward the viewer (natural from both the default gallery angle and front view)
  const gazeModel = new THREE.Vector3(0.82, 0.33, 5.99 / RELIEF);
  const headInv = headMat.clone().invert();
  const baseEyeGeo = new THREE.SphereGeometry(EYE_R, 64, 40);
  baseEyeGeo.rotateX(Math.PI / 2); // poles on Z: +Z = gaze

  for (const s of [-1, 1]) {
    const geo = baseEyeGeo.clone();
    const eyePos = new THREE.Vector3(s * EYE_X, EYE_Y, EYE_Z);
    const target = gazeModel.clone().applyMatrix4(headInv);
    const dir = target.sub(eyePos).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);

    const p = geo.attributes.position;
    const c = new Float32Array(p.count * 3);
    const out = [0, 0, 0];
    const hv = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.acos(clamp(z / EYE_R, -1, 1));
      // Cornea dome bulge
      const bulge = 1 + 0.068 * Math.pow(Math.max(0, Math.cos(Math.min(a / 0.62, 1) * Math.PI * 0.5)), 1.5);
      x *= bulge; y *= bulge; z *= bulge;
      p.setXYZ(i, x, y, z);

      // Larger, deeper Vermeer iris & pupil with subtle radial iris fibers
      if (a < 0.27) {
        mix3(out, PUPIL, PUPIL, 0);
      } else if (a < 0.62) {
        const phi = Math.atan2(y, x);
        const fiber = 0.5 + 0.3 * Math.sin(18 * phi + 0.6) + 0.2 * Math.sin(31 * phi - 1.1);
        const rimT = smoothstep(0.40, 0.62, a);
        mix3(out, IRIS_IN, IRIS_OUT, clamp(0.32 + 0.58 * rimT - 0.24 * fiber * (1 - rimT), 0, 1));
        lerpInto(out, IRIS_RING, 0.78 * smoothstep(0.52, 0.62, a));
        lerpInto(out, IRIS_RING, 0.45 * (1 - smoothstep(0.27, 0.33, a)));
      } else {
        mix3(out, SCLERA, SCLERA_SH, smoothstep(0.78, 1.55, a));
      }

      // Transform into head-aligned eye coords for upper-lid shadow & catchlight
      hv.set(x, y, z).applyQuaternion(q);
      const u = Math.atan2(hv.x * s, hv.z);
      const vv = Math.atan2(hv.y, Math.sqrt(hv.x * hv.x + hv.z * hv.z));
      const t = (u - LID_U0) / LID_HW;
      lidCurve(t);
      const lidShadow = smoothstep(LID.upper - 0.16, LID.upper + 0.03, vv);
      scale3(out, 1 - 0.48 * lidShadow);
      const cornerOcc = smoothstep(0.55, 1.05, Math.abs(t));
      scale3(out, 1 - 0.22 * cornerOcc);
      if (a >= 0.62 && t < -0.72) {
        lerpInto(out, CARUNCLE, 0.30 * smoothstep(-0.72, -1.0, t));
      }

      // Crisp Vermeer window catchlight positioned cleanly on the upper-left of the iris
      const clDist = Math.hypot((x + 0.009) / 0.0046, (y - 0.009) / 0.0046);
      const catchAmt = Math.exp(-(clDist * clDist)) * smoothstep(0.035, 0.055, z);
      lerpInto(out, CATCHLIGHT, clamp(0.92 * catchAmt, 0, 0.95));

      c[i * 3] = out[0]; c[i * 3 + 1] = out[1]; c[i * 3 + 2] = out[2];
    }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    geo.computeVertexNormals();

    const eye = new THREE.Mesh(geo, eyeMat);
    eye.position.copy(eyePos);
    eye.quaternion.copy(q);
    headGroup.add(eye);
  }

  // Delicate, naturally tapered upper lash line tucked snugly into the lid rim
  const lashMat = makeMat(
    { color: '#1f140d', vertexColors: false, roughness: 0.72, envMapIntensity: 0.2 },
    { color: '#e6ded0', metalness: 0.02, roughness: 0.66 }
  );
  for (const s of [-1, 1]) {
    const segs = 28;
    const radSegs = 6;
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const t = -0.96 + (1.92 * i) / segs;
      lidCurve(t);
      const u = LID_U0 + t * LID_HW;
      const v = LID.upper + 0.010;
      const rr = EYE_R + 0.0064;
      pts.push(new THREE.Vector3(s * EYE_X + s * rr * Math.sin(u) * Math.cos(v), EYE_Y + rr * Math.sin(v), EYE_Z + rr * Math.cos(u) * Math.cos(v)));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const lashGeo = new THREE.TubeGeometry(curve, segs, 0.0022, radSegs, false);
    const lp = lashGeo.attributes.position;
    const center = new THREE.Vector3();
    for (let i = 0; i <= segs; i++) {
      const frac = i / segs;
      const taper = 0.28 + 0.72 * Math.sin(frac * Math.PI) * (0.65 + 0.35 * frac);
      curve.getPointAt(frac, center);
      for (let j = 0; j <= radSegs; j++) {
        const idx = i * (radSegs + 1) + j;
        lp.setXYZ(
          idx,
          center.x + (lp.getX(idx) - center.x) * taper,
          center.y + (lp.getY(idx) - center.y) * taper,
          center.z + (lp.getZ(idx) - center.z) * taper
        );
      }
    }
    lashGeo.computeVertexNormals();
    headGroup.add(new THREE.Mesh(lashGeo, lashMat));
  }

  /* -------- 8. The baroque pearl: smoky silver drop with Vermeer's window gleam & collar bounce -------- */
  const pearlPts = [];
  const PR = 0.056;
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    const th = t * Math.PI;
    const r = Math.max(0.0005, PR * Math.sin(th) * (1 - 0.28 * smoothstep(0.55, 1, t)));
    const y = -PR * Math.cos(th) * (t > 0.5 ? 1.24 : 1.0);
    pearlPts.push(new THREE.Vector2(r, y));
  }
  const pearlGeo = new THREE.LatheGeometry(pearlPts, 48);
  pearlGeo.computeVertexNormals();
  {
    const pn = pearlGeo.attributes.normal;
    const pc = new Float32Array(pn.count * 3);
    const P_DARK = P('#252320');    // smoky pewter-umber body reflecting the dark shadow
    const P_MID = P('#5d5b56');     // cool silver-grey sheen
    const P_GLOW = P('#dad6cc');    // soft warm-white bounce from the white collar below
    const P_SPEC = P('#faf8f2');    // crisp iconic Vermeer window highlight (upper-left)
    const winDir = new THREE.Vector3(-0.62, 0.44, 0.65).normalize();
    const out = [0, 0, 0];
    for (let i = 0; i < pn.count; i++) {
      const nx = pn.getX(i), ny = pn.getY(i), nz = pn.getZ(i);
      const wDot = nx * winDir.x + ny * winDir.y + nz * winDir.z;
      const bodyT = clamp(0.32 + 0.55 * wDot, 0, 1);
      mix3(out, P_DARK, P_MID, bodyT);
      const winSpec = Math.pow(clamp(wDot, 0, 1), 11);
      lerpInto(out, P_SPEC, clamp(winSpec * 1.15, 0, 0.96));
      const collarBounce = smoothstep(-0.15, -0.82, ny) * smoothstep(-0.2, 0.55, nz);
      lerpInto(out, P_GLOW, 0.68 * collarBounce);
      pc[i * 3] = out[0]; pc[i * 3 + 1] = out[1]; pc[i * 3 + 2] = out[2];
    }
    pearlGeo.setAttribute('color', new THREE.BufferAttribute(pc, 3));
  }
  const pearlMat = makeMat(
    {
      roughness: 0.08,
      metalness: 0.34,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      iridescence: 0.48,
      iridescenceIOR: 1.38,
      envMapIntensity: 0.85,
    },
    { color: '#f2eadc', metalness: 0.03, roughness: 0.58, clearcoat: 0 }
  );
  const pearlPivot = new THREE.Group();
  pearlPivot.position.set(0.286, -0.172, -0.015);
  pearlPivot.quaternion.copy(headQuat).invert(); // hang with gravity
  const pearlMesh = new THREE.Mesh(pearlGeo, pearlMat);
  pearlMesh.position.y = -0.068;
  pearlMesh.castShadow = true;
  pearlPivot.add(pearlMesh);

  const hookMat = new THREE.MeshStandardMaterial({ color: '#4d4842', metalness: 0.75, roughness: 0.4, envMapIntensity: 0.4 });
  registerMaterial(hookMat, { color: '#e2dacc', metalness: 0.03, roughness: 0.64 });
  const hook = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.012, 0),
        new THREE.Vector3(0.001, 0.004, -0.002),
        new THREE.Vector3(0.0, 0.014, -0.012),
      ]),
      8, 0.0022, 5, false
    ),
    hookMat
  );
  pearlPivot.add(hook);
  headGroup.add(pearlPivot);

  const pearlBase = pearlPivot.quaternion.clone();
  const swing = new THREE.Quaternion();
  const swingE = new THREE.Euler();

  const update = (t) => {
    swingE.set(Math.cos(t * 0.9) * 0.018, 0, Math.sin(t * 1.15) * 0.026);
    swing.setFromEuler(swingE);
    pearlPivot.quaternion.copy(pearlBase).multiply(swing);
  };

  return { group, update };
}
