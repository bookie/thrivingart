/*
 * Girl with a Pearl Earring (Johannes Vermeer, c. 1665)
 * ------------------------------------------------------------------
 * 100% procedural: the head, neck, turban, jacket and collar are sculpted
 * as signed-distance fields (blended anatomical primitives) and meshed at
 * load time with a surface-nets polygonizer. Colour is baked per vertex
 * (skin tones, lips, lids, SDF ambient occlusion). No images or textures.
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
  const band = ch * 1.15;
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

/* Mesh an SDF, with gradient normals, SDF ambient occlusion and baked vertex colours */
function buildSdfGeometry(THREE, sdf, bmin, bmax, h, shade, aoSdf, aoStep) {
  const { positions, indices } = polygonize(sdf, bmin, bmax, h);
  const n = positions.length / 3;
  const normals = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const e = h * 0.5;
  const out = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    let gx = sdf(x + e, y, z) - sdf(x - e, y, z);
    let gy = sdf(x, y + e, z) - sdf(x, y - e, z);
    let gz = sdf(x, y, z + e) - sdf(x, y, z - e);
    const gl = Math.hypot(gx, gy, gz) || 1;
    gx /= gl; gy /= gl; gz /= gl;
    normals[i * 3] = gx; normals[i * 3 + 1] = gy; normals[i * 3 + 2] = gz;

    let occ = 0, sca = 1;
    for (let s = 1; s <= 4; s++) {
      const hd = aoStep * s;
      occ += (hd - aoSdf(x + gx * hd, y + gy * hd, z + gz * hd)) * sca;
      sca *= 0.65;
    }
    const ao = clamp(1 - (0.16 * occ) / aoStep, 0, 1);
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

export function createPearlEarring(ctx) {
  const { THREE, registerMaterial, createGalleryFrame } = ctx;

  const W = 2.40;
  const H = 2.86;
  const group = new THREE.Group();
  group.add(createGalleryFrame(W, H, 'vermeer', -0.86, 0.32));

  /* -------- 1. Deep near-black backdrop (Vermeer's dark green-black glaze) -------- */
  const bgGeo = new THREE.PlaneGeometry(W, H, 24, 28);
  const bgPos = bgGeo.attributes.position;
  const bgCols = new Float32Array(bgPos.count * 3);
  const tmpC = new THREE.Color();
  const cCenter = new THREE.Color('#15140e');
  const cCorner = new THREE.Color('#040403');
  for (let i = 0; i < bgPos.count; i++) {
    const d = Math.hypot((bgPos.getX(i) + 0.35) / 1.4, (bgPos.getY(i) - 0.2) / 1.6);
    tmpC.copy(cCenter).lerp(cCorner, Math.min(1, d));
    bgCols[i * 3] = tmpC.r; bgCols[i * 3 + 1] = tmpC.g; bgCols[i * 3 + 2] = tmpC.b;
  }
  bgGeo.setAttribute('color', new THREE.BufferAttribute(bgCols, 3));
  const bgMat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.96, metalness: 0 });
  registerMaterial(bgMat, { color: '#d8d0c3', metalness: 0.02, roughness: 0.78 });
  const bgMesh = new THREE.Mesh(bgGeo, bgMat);
  bgMesh.position.z = -0.82;
  bgMesh.receiveShadow = true;
  group.add(bgMesh);

  /* -------- 2. Bust space: sculpted in true proportions, gently relief-compressed in depth -------- */
  const RELIEF = 0.72;
  const bust = new THREE.Group();
  bust.scale.z = RELIEF;
  group.add(bust);

  // Head transform: head units (HU) where chin->crown = 1.0, face looking down +Z
  const S = 1.22;
  const headPos = new THREE.Vector3(-0.12, 0.33, -0.26);
  const headQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, -0.46, -0.12, 'YXZ'));
  const headMat = new THREE.Matrix4().compose(headPos, headQuat, new THREE.Vector3(S, S, S));
  const inv = headMat.clone().invert().elements;
  const HL = [0, 0, 0];
  const toHead = (x, y, z) => {
    HL[0] = inv[0] * x + inv[4] * y + inv[8] * z + inv[12];
    HL[1] = inv[1] * x + inv[5] * y + inv[9] * z + inv[13];
    HL[2] = inv[2] * x + inv[6] * y + inv[10] * z + inv[14];
  };
  const headToModel = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(headMat);

  /* Eye geometry constants (HU) */
  const EYE_X = 0.136;
  const EYE_Y = 0.0;
  const EYE_Z = 0.312;
  const EYE_R = 0.061;

  // Almond lid aperture (angles in radians around the eyeball centre)
  const LID = { upper: 0, lower: 0 };
  function lidCurve(t) {
    const w = Math.max(0, 1 - t * t);
    LID.upper = 0.43 * Math.pow(w, 0.5) + 0.015 * t - 0.03;
    LID.lower = -0.29 * Math.pow(w, 0.7) + 0.02 * t - 0.03;
  }
  const LID_U0 = 0.05;
  const LID_HW = 0.76;

  // Eyelid: a thin skin shell around the eyeball with an almond-shaped aperture
  function lidSdf(px, py, pz, side) {
    const r = Math.sqrt(px * px + py * py + pz * pz);
    const shell = r - (EYE_R + 0.0075);
    if (shell > 0.03 || pz < -0.02) return shell;
    const u = Math.atan2(px * side, pz); // + toward outer corner
    const v = Math.atan2(py, Math.sqrt(px * px + pz * pz));
    const t = (u - LID_U0) / LID_HW;
    lidCurve(t);
    const open = Math.max(v - LID.upper, LID.lower - v, (Math.abs(t) - 1) * 0.7) * r;
    return Math.max(shell, -open);
  }

  /* Head SDF in head units: a round, youthful face (short lower third, full cheeks, small nose) */
  function headSdf(x, y, z) {
    const ax = Math.abs(x);
    // cranium + forehead
    let d = sdEllipsoid(x, y - 0.08, z + 0.05, 0.305, 0.42, 0.40);
    d = smin(d, sdEllipsoid(x, y - 0.15, z - 0.09, 0.27, 0.27, 0.285), 0.08);
    // broad face mass, only gently narrowing toward a rounded jaw
    const jawN = smoothstep(-0.06, -0.42, y);
    const sx = 1 - 0.16 * jawN;
    d = smin(d, sdEllipsoid(x / sx, y + 0.05, z - 0.03, 0.294, 0.335, 0.37) * sx, 0.08);
    if (y < -0.04) {
      // soft rounded chin & jaw line
      d = smin(d, sdEllipsoid(x, y + 0.35, z - 0.265, 0.098, 0.066, 0.09), 0.09);
      d = smin(d, sdCapsule(ax, y, z, 0.242, -0.16, -0.06, 0.085, -0.36, 0.21, 0.062, 0.062), 0.1);
    }
    // temples & sides of the face: keep the transition to the cranium smooth
    d = smin(d, sdEllipsoid(ax - 0.215, y, z - 0.18, 0.08, 0.09, 0.11), 0.08);
    d = smin(d, sdEllipsoid(ax - 0.2, y + 0.1, z - 0.05, 0.1, 0.2, 0.18), 0.1);
    if (z > 0.08) {
      // cheekbones & full cheeks
      d = smin(d, sdEllipsoid(ax - 0.165, y + 0.06, z - 0.25, 0.1, 0.075, 0.09), 0.08);
      d = smin(d, sdEllipsoid(ax - 0.15, y + 0.18, z - 0.22, 0.135, 0.13, 0.122), 0.1);
      if (y > -0.14) {
        // brow (soft, feminine)
        d = smin(d, sdEllipsoid(x, y - 0.075, z - 0.31 + 1.6 * ax * ax, 0.21, 0.05, 0.055), 0.08);
        // shallow eye sockets & lids
        d = smax(d, -sdEllipsoid(ax - EYE_X, y - 0.004, z - 0.4, 0.068, 0.048, 0.045), 0.05);
        d = smin(d, lidSdf(x - EYE_X, y - EYE_Y, z - EYE_Z, 1), 0.014);
        d = smin(d, lidSdf(x + EYE_X, y - EYE_Y, z - EYE_Z, -1), 0.014);
      }
      if (ax < 0.13 && y < 0.1 && y > -0.22) {
        // small, softly rounded nose with a low bridge
        let n = sdCapsule(x, y, z, 0, 0.01, 0.358, 0, -0.11, 0.438, 0.016, 0.025);
        n = smin(n, sdSphere(x, y + 0.122, z - 0.434, 0.03), 0.03);
        n = smin(n, sdEllipsoid(ax - 0.04, y + 0.136, z - 0.396, 0.026, 0.021, 0.026), 0.022);
        d = smin(d, n, 0.04);
        d = smax(d, -sdEllipsoid(ax - 0.019, y + 0.152, z - 0.41, 0.009, 0.005, 0.011), 0.008);
      }
      if (ax < 0.24 && y < -0.08 && y > -0.42) {
        // soft muzzle & parted lips
        d = smin(d, sdEllipsoid(x, y + 0.245, z - 0.24, 0.16, 0.1, 0.1), 0.1);
        d = smin(d, sdEllipsoid(x, y + 0.228, z - 0.35, 0.09, 0.019, 0.03), 0.022);
        d = smin(d, sdEllipsoid(x, y + 0.276, z - 0.352, 0.08, 0.028, 0.034), 0.024);
        d = smax(d, -sdEllipsoid(x, y + 0.251, z - 0.394, 0.07, 0.008, 0.06), 0.006);
      }
    }
    if (ax > 0.2 && z < 0.1 && y < 0.1 && y > -0.26) {
      // ears (concha carved)
      let ear = sdEllipsoid(ax - 0.298, y + 0.085, z + 0.035, 0.034, 0.108, 0.064);
      ear = smax(ear, -sdEllipsoid(ax - 0.33, y + 0.08, z + 0.03, 0.02, 0.07, 0.04), 0.012);
      d = smin(d, ear, 0.025);
    }
    return d;
  }

  // Neck in model space (short and full, as she turns over her shoulder)
  const neckTop = headToModel(0, -0.26, -0.08);
  const neckBot = new THREE.Vector3(0.1, -0.46, -0.44);
  function skinSdf(x, y, z) {
    toHead(x, y, z);
    const hd = headSdf(HL[0], HL[1], HL[2]) * S;
    const nk = sdCapsule(x, y, z, neckTop.x, neckTop.y, neckTop.z, neckBot.x, neckBot.y, neckBot.z, 0.22, 0.27);
    return smin(hd, nk, 0.1);
  }

  /* -------- Turban: ultramarine band + ochre crown (head units) -------- */
  function blueSdf(x, y, z) {
    toHead(x, y, z);
    const hx = HL[0], hy = HL[1], hz = HL[2];
    const lowerEdge = 0.232 - 0.37 * (0.36 - hz) - 0.11 * (hx / 0.33) * (hx / 0.33);
    const above = hy - lowerEdge;
    const roll = 0.014 * Math.exp(-(above / 0.035) * (above / 0.035));
    const fold =
      0.011 * Math.sin(20 * (0.72 * hy + 0.5 * hz + 0.3 * hx)) +
      0.007 * Math.sin(33 * (0.35 * hy - 0.8 * hx + 0.45 * hz) + 1.3);
    let d = sdEllipsoid(hx, hy - 0.1, hz + 0.05, 0.345, 0.455, 0.442);
    d = smin(d, sdEllipsoid(hx, hy - 0.3, hz - 0.075, 0.315, 0.27, 0.33), 0.08);
    d = d - fold * smoothstep(0.0, 0.09, above) - roll;
    d = smax(d, -above, 0.02);
    return d * S;
  }
  function crownSdf(x, y, z) {
    toHead(x, y, z);
    const hx = HL[0], hy = HL[1], hz = HL[2];
    let d = sdEllipsoid(hx - 0.05, hy - 0.46, hz + 0.13, 0.29, 0.19, 0.36);
    d = smin(d, sdEllipsoid(hx - 0.13, hy - 0.40, hz + 0.36, 0.21, 0.22, 0.2), 0.1);
    const fold =
      0.008 * Math.sin(24 * (0.6 * hx + 0.8 * hz) + 6 * hy) +
      0.004 * Math.sin(37 * (0.8 * hx - 0.4 * hz + 0.3 * hy));
    d -= fold;
    d = smax(d, 0.27 - hy, 0.05);
    return d * S;
  }

  /* -------- Jacket & collar (model space) -------- */
  // Body turned away: a big rounded near shoulder in the foreground, the far
  // shoulder rising behind toward the right, the back filling the lower right.
  function jacketSdf(x, y, z) {
    // near shoulder & upper arm (foreground dome, sloping down to the left)
    let d = sdEllipsoid(x - 0.3, y + 0.95, z + 0.5, 0.55, 0.6, 0.45);
    d = smin(d, sdCapsule(x, y, z, 0.08, -0.74, -0.28, -0.3, -1.62, -0.12, 0.3, 0.34), 0.22);
    // far shoulder, low and set back behind the hanging cloth
    d = smin(d, sdEllipsoid(x - 0.6, y + 0.52, z + 0.76, 0.3, 0.22, 0.28), 0.18);
    // base of the neck / back of the yoke
    d = smin(d, sdCapsule(x, y, z, 0.05, -0.5, -0.44, 0.5, -0.36, -0.68, 0.18, 0.18), 0.16);
    const folds =
      0.014 * Math.sin(7.5 * (y - 0.9 * x) + 1.0) +
      0.008 * Math.sin(12.0 * (x + 0.5 * y) + 2.0 * z) +
      0.006 * Math.sin(21.0 * y + 9.0 * z);
    d -= folds;
    d = smax(d, -(z + 1.1), 0.04);
    return smax(d, -(y + 1.42), 0.01);
  }
  // Standing white collar: a ring tilted so it rises toward the back (viewer's right)
  const collarAxis = new THREE.Vector3(-0.55, 1, 0.1).normalize();
  const collarC = new THREE.Vector3(0.13, -0.4, -0.42);
  const cb1 = new THREE.Vector3().crossVectors(collarAxis, new THREE.Vector3(0, 0, 1)).normalize();
  const cb2 = new THREE.Vector3().crossVectors(collarAxis, cb1);
  function collarSdf(x, y, z) {
    const qx = x - collarC.x, qy = y - collarC.y, qz = z - collarC.z;
    const cy = qx * collarAxis.x + qy * collarAxis.y + qz * collarAxis.z;
    const rx = qx - collarAxis.x * cy, ry = qy - collarAxis.y * cy, rz = qz - collarAxis.z * cy;
    const rr = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const ang = Math.atan2(rx * cb2.x + ry * cb2.y + rz * cb2.z, rx * cb1.x + ry * cb1.y + rz * cb1.z);
    const R = 0.3 - 0.4 * cy + 0.008 * Math.sin(ang * 7.0);
    const dx = rr - R;
    const ex = Math.abs(dx) - 0.012;
    const ey = Math.abs(cy) - 0.055;
    return Math.hypot(Math.max(ex, 0), Math.max(ey, 0)) + Math.min(Math.max(ex, ey), 0) - 0.012;
  }

  const sceneSdf = (x, y, z) =>
    Math.min(skinSdf(x, y, z), blueSdf(x, y, z), crownSdf(x, y, z), jacketSdf(x, y, z), collarSdf(x, y, z));
  // Local occluder sets for ambient occlusion (only nearby parts matter)
  const aoSkin = (x, y, z) => Math.min(skinSdf(x, y, z), blueSdf(x, y, z), collarSdf(x, y, z));
  const aoBlue = (x, y, z) => Math.min(blueSdf(x, y, z), crownSdf(x, y, z), skinSdf(x, y, z));
  const aoCrown = (x, y, z) => Math.min(crownSdf(x, y, z), blueSdf(x, y, z));
  const aoJacket = (x, y, z) => Math.min(jacketSdf(x, y, z), collarSdf(x, y, z));
  const aoCollar = (x, y, z) => Math.min(collarSdf(x, y, z), jacketSdf(x, y, z), skinSdf(x, y, z));

  /* -------- Colour palettes (linear) -------- */
  const P = (hex) => lin(THREE, hex);
  const SKIN_LIT = P('#c49574');
  const SKIN_MID = P('#94664a');
  const SKIN_SHADOW = P('#3c261a');
  const SKIN_DEEP = P('#2c1d15');
  const BLUSH = P('#d88a76');
  const LIP = P('#b8463e');
  const LIP_DARK = P('#7a2620');
  const MOUTH = P('#3a1410');
  const LASH = P('#3a2619');
  const LID_PINK = P('#d99a88');
  const BROW = P('#b48d6c');
  const L = new THREE.Vector3(-0.85, 0.42, 0.4).normalize(); // Vermeer's window light from the left

  const tmpA = [0, 0, 0];
  function skinShade(x, y, z, nx, ny, nz, ao, out) {
    toHead(x, y, z);
    const hx = HL[0], hy = HL[1], hz = HL[2];
    const ndl = nx * L.x + ny * L.y + nz * L.z;
    const lit = clamp(0.45 + 0.7 * ndl, 0, 1) * (0.45 + 0.55 * ao);
    if (lit > 0.55) mix3(out, SKIN_MID, SKIN_LIT, (lit - 0.55) / 0.45);
    else if (lit > 0.25) mix3(out, SKIN_SHADOW, SKIN_MID, (lit - 0.25) / 0.30);
    else mix3(out, SKIN_DEEP, SKIN_SHADOW, lit / 0.25);

    if (hz > 0.15) {
      const ax = Math.abs(hx);
      // cheeks
      const bl = Math.exp(-(((ax - 0.165) / 0.075) ** 2 + ((hy + 0.13) / 0.075) ** 2));
      lerpInto(out, BLUSH, 0.32 * bl);
      // lips
      const lipX = Math.exp(-((hx / 0.088) ** 4));
      const up = Math.exp(-(((hy + 0.228) / 0.017) ** 2));
      const lo = Math.exp(-(((hy + 0.274) / 0.022) ** 2));
      const lipM = lipX * (up + lo) * smoothstep(0.33, 0.365, hz);
      lerpInto(out, mix3(tmpA, LIP_DARK, LIP, clamp(lit * 1.2, 0, 1)), Math.min(0.75, lipM));
      const gap = Math.exp(-(((hy + 0.251) / 0.0095) ** 2)) * Math.exp(-((hx / 0.07) ** 4)) * smoothstep(0.34, 0.38, hz);
      lerpInto(out, MOUTH, Math.min(0.95, gap * 1.1));
      // brows (very faint, as in the painting)
      const browArc = 0.088 + 0.018 * Math.cos(((ax - 0.13) / 0.11) * 1.4);
      const br = Math.exp(-(((hy - browArc) / 0.012) ** 2)) * Math.exp(-(((ax - 0.13) / 0.085) ** 4));
      lerpInto(out, BROW, 0.28 * br);
      // lids: lash line & warm rims
      for (let s = -1; s <= 1; s += 2) {
        const px = hx - s * EYE_X, py = hy - EYE_Y, pz = hz - EYE_Z;
        const r = Math.sqrt(px * px + py * py + pz * pz);
        if (r > EYE_R + 0.03 || pz < 0) continue;
        const u = Math.atan2(px * s, pz);
        const vv = Math.atan2(py, Math.sqrt(px * px + pz * pz));
        const t = (u - LID_U0) / LID_HW;
        lidCurve(t);
        const upper = LID.upper, lower = LID.lower;
        const near = Math.exp(-(((r - EYE_R - 0.008) / 0.012) ** 2));
        const lash = Math.exp(-(((vv - upper - 0.05) / 0.07) ** 2)) * (Math.abs(t) < 1.05 ? 1 : 0) * near;
        const rim = Math.exp(-(((vv - lower + 0.03) / 0.06) ** 2)) * (Math.abs(t) < 1 ? 1 : 0) * near;
        lerpInto(out, LID_PINK, 0.35 * rim);
        lerpInto(out, LASH, 0.75 * lash * (0.4 + 0.6 * smoothstep(-0.6, 0.6, t)));
      }
    }
  }

  const BLUE_LIT = P('#4069ae');
  const BLUE_MID = P('#1a3478');
  const BLUE_DARK = P('#0b1638');
  function blueShade(x, y, z, nx, ny, nz, ao, out) {
    const ndl = nx * L.x + ny * L.y + nz * L.z;
    const lit = clamp(0.48 + 0.6 * ndl, 0, 1) * (0.2 + 0.8 * ao);
    if (lit > 0.5) mix3(out, BLUE_MID, BLUE_LIT, (lit - 0.5) / 0.5);
    else mix3(out, BLUE_DARK, BLUE_MID, lit / 0.5);
  }
  const OCH_LIT = P('#c4a462');
  const OCH_MID = P('#7f6030');
  const OCH_DARK = P('#3a2a10');
  function ochreShade(x, y, z, nx, ny, nz, ao, out) {
    const ndl = nx * L.x + ny * L.y + nz * L.z;
    const lit = clamp(0.48 + 0.6 * ndl, 0, 1) * (0.2 + 0.8 * ao);
    if (lit > 0.5) mix3(out, OCH_MID, OCH_LIT, (lit - 0.5) / 0.5);
    else mix3(out, OCH_DARK, OCH_MID, lit / 0.5);
  }
  const JK_LIT = P('#76602e');
  const JK_MID = P('#4a381a');
  const JK_DARK = P('#140f06');
  function jacketShade(x, y, z, nx, ny, nz, ao, out) {
    const ndl = nx * L.x + ny * L.y + nz * L.z;
    const lit = clamp(0.42 + 0.65 * ndl, 0, 1) * (0.2 + 0.8 * ao);
    if (lit > 0.5) mix3(out, JK_MID, JK_LIT, (lit - 0.5) / 0.5);
    else mix3(out, JK_DARK, JK_MID, lit / 0.5);
  }
  const COL_LIT = P('#cfc8b8');
  const COL_DARK = P('#77736a');
  function collarShade(x, y, z, nx, ny, nz, ao, out) {
    const ndl = nx * L.x + ny * L.y + nz * L.z;
    const lit = clamp(0.55 + 0.45 * ndl, 0, 1) * (0.3 + 0.7 * ao);
    mix3(out, COL_DARK, COL_LIT, lit);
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
    const [lo, hi] = headBounds([-0.38, -0.56, -0.47], [0.38, 0.5, 0.55], [
      new THREE.Vector3(nb.x - 0.3, nb.y - 0.3, nb.z - 0.3),
      new THREE.Vector3(nb.x + 0.3, nb.y, nb.z + 0.3),
    ]);
    const geo = buildSdfGeometry(THREE, skinSdf, lo, hi, 0.0105, skinShade, aoSkin, 0.022);
    addMesh(geo, makeMat({ roughness: 0.55, clearcoat: 0.08, clearcoatRoughness: 0.5 }, { color: '#efe7da', metalness: 0.03, roughness: 0.64, clearcoat: 0 }));
  }

  /* -------- 4. Turban -------- */
  {
    const [lo, hi] = headBounds([-0.42, -0.14, -0.52], [0.42, 0.62, 0.48]);
    const geo = buildSdfGeometry(THREE, blueSdf, lo, hi, 0.0125, blueShade, aoBlue, 0.025);
    addMesh(geo, makeMat({ roughness: 0.78 }, { color: '#e2d9cb', metalness: 0.03, roughness: 0.68 }));
  }
  {
    const [lo, hi] = headBounds([-0.3, 0.22, -0.64], [0.4, 0.72, 0.3]);
    const geo = buildSdfGeometry(THREE, crownSdf, lo, hi, 0.013, ochreShade, aoCrown, 0.025);
    addMesh(geo, makeMat({ roughness: 0.6, sheen: 0.6, sheenColor: '#fff0c0', sheenRoughness: 0.4 }, { color: '#ece4d7', metalness: 0.03, roughness: 0.65 }));
  }

  /* -------- 5. Jacket & collar -------- */
  {
    const geo = buildSdfGeometry(THREE, jacketSdf, [-1.2, -1.44, -1.15], [1.25, -0.1, 0.3], 0.024, jacketShade, aoJacket, 0.04);
    addMesh(geo, makeMat({ roughness: 0.86 }, { color: '#ded6c9', metalness: 0.03, roughness: 0.7 }));
  }
  {
    const lo = [collarC.x - 0.42, collarC.y - 0.42, collarC.z - 0.42];
    const hi = [collarC.x + 0.42, collarC.y + 0.42, collarC.z + 0.42];
    const geo = buildSdfGeometry(THREE, collarSdf, lo, hi, 0.01, collarShade, aoCollar, 0.02);
    addMesh(geo, makeMat({ roughness: 0.7 }, { color: '#ece4d7', metalness: 0.03, roughness: 0.68 }));
  }

  /* -------- 6. Hanging ochre cloth with blue lining (draped sheet, pushed out of the bust SDF) -------- */
  {
    const SEG_U = 26, SEG_V = 64;
    const pos = new Float32Array((SEG_U + 1) * (SEG_V + 1) * 3);
    const col = new Float32Array((SEG_U + 1) * (SEG_V + 1) * 3);
    const ax = 1 / Math.hypot(1, 0.35), az = -0.35 / Math.hypot(1, 0.35);
    const sheetN = [-az, 0, ax]; // across x down
    const BL_LIT = P('#6f8fc4');
    const BL_DK = P('#1d3770');
    for (let iv = 0; iv <= SEG_V; iv++) {
      const v = iv / SEG_V;
      const cx = 0.3 + 0.52 * Math.pow(v, 0.6);
      const cy = 0.9 - 1.7 * v;
      const cz = -0.6 + 0.24 * v;
      const hw = 0.13 + 0.07 * v;
      for (let iu = 0; iu <= SEG_U; iu++) {
        const u = (iu / SEG_U) * 2 - 1;
        const ph = u * 7.2 + 1.3 + v * 1.5;
        const fold = (0.034 * Math.sin(ph) + 0.012 * Math.sin(u * 15 + v * 5)) * (0.35 + 0.65 * v);
        let x = cx + ax * u * hw + sheetN[0] * fold;
        let y = cy;
        let z = cz + az * u * hw + sheetN[2] * fold;
        // drape: push out of the bust
        const wgt = smoothstep(0.1, 0.24, v);
        for (let it = 0; it < 3 && wgt > 0; it++) {
          const d = sceneSdf(x, y, z);
          const margin = 0.03;
          if (d >= margin) break;
          const e = 0.01;
          let gx = sceneSdf(x + e, y, z) - sceneSdf(x - e, y, z);
          let gy = sceneSdf(x, y + e, z) - sceneSdf(x, y - e, z);
          let gz = sceneSdf(x, y, z + e) - sceneSdf(x, y, z - e);
          const gl = Math.hypot(gx, gy, gz) || 1;
          const push = (margin - d) * wgt;
          x += (gx / gl) * push; y += (gy / gl) * push; z += (gz / gl) * push;
        }
        const k = (iv * (SEG_U + 1) + iu) * 3;
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
        const sh = clamp(0.62 + 0.38 * Math.cos(ph + 0.6) - 0.15 * (1 - smoothstep(0.0, 0.25, v)), 0, 1);
        const edge = 1 - 0.35 * smoothstep(0.75, 1.0, Math.abs(u));
        const lining = smoothstep(0.78, 0.81, v);
        mix3(tmpA, OCH_DARK, OCH_LIT, sh * edge);
        const blue = mix3([0, 0, 0], BL_DK, BL_LIT, sh * edge);
        col[k] = tmpA[0] + (blue[0] - tmpA[0]) * lining;
        col[k + 1] = tmpA[1] + (blue[1] - tmpA[1]) * lining;
        col[k + 2] = tmpA[2] + (blue[2] - tmpA[2]) * lining;
      }
    }
    const idx = [];
    for (let iv = 0; iv < SEG_V; iv++) {
      for (let iu = 0; iu < SEG_U; iu++) {
        const a = iv * (SEG_U + 1) + iu, b = a + 1, c = a + SEG_U + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    addMesh(geo, makeMat({ roughness: 0.62, side: THREE.DoubleSide, sheen: 0.5, sheenColor: '#fff0c0', sheenRoughness: 0.45 }, { color: '#e6ded0', metalness: 0.03, roughness: 0.68 }));
  }

  /* -------- 7. Eyes looking back at the viewer -------- */
  const headGroup = new THREE.Group();
  headGroup.matrixAutoUpdate = false;
  headGroup.matrix.copy(headMat);
  bust.add(headGroup);

  const SCLERA = P('#eee6da');
  const SCLERA_SH = P('#b9a998');
  const IRIS = P('#3e2e22');
  const IRIS_RING = P('#1e1610');
  const PUPIL = P('#080605');
  const eyeGeo = new THREE.SphereGeometry(EYE_R, 48, 32);
  eyeGeo.rotateX(Math.PI / 2); // poles on Z: +Z = gaze
  {
    const p = eyeGeo.attributes.position;
    const c = new Float32Array(p.count * 3);
    const out = [0, 0, 0];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.acos(clamp(z / EYE_R, -1, 1));
      // cornea bulge
      const bulge = 1 + 0.07 * Math.pow(Math.max(0, Math.cos(Math.min(a / 0.55, 1) * Math.PI * 0.5)), 1.5);
      p.setXYZ(i, x * bulge, y * bulge, z * bulge);
      if (a < 0.17) mix3(out, PUPIL, PUPIL, 0);
      else if (a < 0.56) mix3(out, IRIS, IRIS_RING, smoothstep(0.32, 0.56, a));
      else mix3(out, SCLERA, SCLERA_SH, smoothstep(0.9, 1.6, a));
      if (a > 0.17 && a < 0.56) lerpInto(out, IRIS_RING, 0.6 * (1 - smoothstep(0.17, 0.24, a)));
      c[i * 3] = out[0]; c[i * 3 + 1] = out[1]; c[i * 3 + 2] = out[2];
    }
    eyeGeo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    eyeGeo.computeVertexNormals();
  }
  const eyeMat = makeMat({ roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 }, { color: '#efe7da', metalness: 0.02, roughness: 0.62, clearcoat: 0 });
  // Gaze toward the default gallery camera (in bust model space)
  const camModel = new THREE.Vector3(1.34, 0.34, 5.99 / RELIEF);
  const headInv = headMat.clone().invert();
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(s * EYE_X, EYE_Y, EYE_Z);
    const target = camModel.clone().applyMatrix4(headInv);
    const dir = target.sub(eye.position).normalize();
    eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    headGroup.add(eye);
  }

  // Dark upper lash line following the lid aperture
  const lashMat = makeMat({ color: '#1a120c', vertexColors: false, roughness: 0.7 }, { color: '#e6ded0', metalness: 0.02, roughness: 0.66 });
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = -1 + (2 * i) / 16;
      lidCurve(t);
      const u = LID_U0 + t * LID_HW;
      const v = LID.upper + 0.02;
      const rr = EYE_R + 0.009;
      pts.push(new THREE.Vector3(s * EYE_X + s * rr * Math.sin(u) * Math.cos(v), EYE_Y + rr * Math.sin(v), EYE_Z + rr * Math.cos(u) * Math.cos(v)));
    }
    const lashGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.0042, 5, false);
    headGroup.add(new THREE.Mesh(lashGeo, lashMat));
  }

  /* -------- 8. The pearl: large silvery teardrop hanging from the left lobe -------- */
  const pearlPts = [];
  // round-bottomed drop: hemisphere below, gently drawn-out neck above
  const PR = 0.052;
  for (let i = 0; i <= 32; i++) {
    const t = i / 32;
    const th = t * Math.PI;
    const r = Math.max(0.0005, PR * Math.sin(th) * (1 - 0.24 * smoothstep(0.5, 1, t)));
    const y = -PR * Math.cos(th) * (t > 0.5 ? 1.3 : 1);
    pearlPts.push(new THREE.Vector2(r, y));
  }
  const pearlGeo = new THREE.LatheGeometry(pearlPts, 40);
  const pearlMat = new THREE.MeshPhysicalMaterial({
    color: '#a9a8a4',
    roughness: 0.1,
    metalness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    iridescence: 0.55,
    iridescenceIOR: 1.4,
  });
  registerMaterial(pearlMat, { color: '#f2eadc', metalness: 0.03, roughness: 0.58, clearcoat: 0 });
  const pearlPivot = new THREE.Group();
  pearlPivot.position.set(0.312, -0.19, -0.02);
  pearlPivot.quaternion.copy(headQuat).invert(); // hang with gravity
  const pearlMesh = new THREE.Mesh(pearlGeo, pearlMat);
  pearlMesh.position.y = -0.072;
  pearlMesh.castShadow = true;
  pearlPivot.add(pearlMesh);
  const hookMat = new THREE.MeshStandardMaterial({ color: '#cfc8bc', metalness: 0.9, roughness: 0.3 });
  registerMaterial(hookMat, { color: '#e2dacc', metalness: 0.03, roughness: 0.64 });
  const hook = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.018, 0),
        new THREE.Vector3(0.002, 0.004, 0.004),
        new THREE.Vector3(0.0, 0.016, -0.012),
      ]),
      10, 0.0035, 6, false
    ),
    hookMat
  );
  pearlPivot.add(hook);
  headGroup.add(pearlPivot);
  const pearlBase = pearlPivot.quaternion.clone();
  const swing = new THREE.Quaternion();
  const swingE = new THREE.Euler();

  const update = (t) => {
    swingE.set(Math.cos(t * 0.9) * 0.02, 0, Math.sin(t * 1.15) * 0.03);
    swing.setFromEuler(swingE);
    pearlPivot.quaternion.copy(pearlBase).multiply(swing);
  };

  return { group, update };
}
