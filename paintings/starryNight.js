export function createStarryNight(ctx) {
  const { THREE, registerMaterial, registerInstanced, registerColorOnly, createGalleryFrame, makeRng } = ctx;

  const W = 3.20;
  const H = 2.56;
  const group = new THREE.Group();
  // Deep shadowbox walnut-and-gilt frame accommodating foreground cypress relief
  group.add(createGalleryFrame(W, H, 'vanGogh', -0.22, 0.30));

  const uvToX = (u) => (u - 0.5) * W;
  const uvToY = (v) => (v - 0.5) * H;
  const mountainV = (u) =>
    0.37 + 0.052 * Math.sin(u * Math.PI * 2.1 - 0.3) + 0.025 * Math.sin(u * Math.PI * 5.2 + 0.8);
  const foothillV = (u) =>
    0.255 - 0.024 * Math.sin(u * Math.PI * 3.0 + 1.1) + 0.010 * Math.cos(u * Math.PI * 7.0);

  const MOON = { u: 0.86, v: 0.83 };
  const VORTEX_A = { u: 0.44, v: 0.67 };
  const VORTEX_B = { u: 0.62, v: 0.62 };
  const STARS = [
    { u: 0.335, v: 0.495, r: 0.068, halo: 0.18 }, // Venus (bright low-left)
    { u: 0.115, v: 0.860, r: 0.042, halo: 0.11 },
    { u: 0.295, v: 0.895, r: 0.038, halo: 0.10 },
    { u: 0.440, v: 0.915, r: 0.042, halo: 0.11 },
    { u: 0.560, v: 0.775, r: 0.042, halo: 0.11 },
    { u: 0.675, v: 0.855, r: 0.046, halo: 0.12 },
    { u: 0.760, v: 0.650, r: 0.044, halo: 0.11 },
    { u: 0.915, v: 0.580, r: 0.040, halo: 0.10 },
    { u: 0.775, v: 0.485, r: 0.036, halo: 0.095 },
    { u: 0.098, v: 0.580, r: 0.038, halo: 0.10 },
    { u: 0.255, v: 0.725, r: 0.038, halo: 0.10 },
  ];

  function skyFlowAngle(u, v) {
    let vx = 1.0;
    let vy = 0.36 * Math.cos(u * 8.7 + (1 - v) * 3.3) - 0.18 * Math.sin((1 - v) * 9.8);

    const dx1 = u - VORTEX_A.u;
    const dy1 = v - VORTEX_A.v;
    const r1 = Math.sqrt(dx1 * dx1 + dy1 * dy1 + 0.0022);
    const w1 = Math.exp(-r1 / 0.20) * 3.6;
    vx += w1 * (-dy1 / r1 - 0.14 * dx1 / r1);
    vy += w1 * (dx1 / r1 - 0.14 * dy1 / r1);

    const dx2 = u - VORTEX_B.u;
    const dy2 = v - VORTEX_B.v;
    const r2 = Math.sqrt(dx2 * dx2 + dy2 * dy2 + 0.0016);
    const w2 = Math.exp(-r2 / 0.125) * 3.0;
    vx += w2 * (dy2 / r2 - 0.12 * dx2 / r2);
    vy += w2 * (-dx2 / r2 - 0.12 * dy2 / r2);

    return Math.atan2(vy, vx);
  }

  /* -------- 1. Vertex-Colored Night Sky Backplane -------- */
  const bgGeo = new THREE.PlaneGeometry(W, H, 56, 44);
  const bgPos = bgGeo.attributes.position;
  const bgColors = new Float32Array(bgPos.count * 3);
  const cTop = new THREE.Color('#0c1e4a');
  const cMid = new THREE.Color('#234d96');
  const cDawn = new THREE.Color('#74b1c8');
  const cGround = new THREE.Color('#13223b');
  const tmpC = new THREE.Color();

  for (let i = 0; i < bgPos.count; i++) {
    const u = bgPos.getX(i) / W + 0.5;
    const v = bgPos.getY(i) / H + 0.5;
    const mv = mountainV(u);
    if (v < mv - 0.03) {
      tmpC.copy(cGround).lerp(cMid, Math.max(0, (v - 0.05) * 0.6));
    } else {
      const hFrac = Math.min(1, Math.max(0, (v - mv) / 0.62));
      if (hFrac < 0.28) {
        tmpC.copy(cDawn).lerp(cMid, hFrac / 0.28);
      } else {
        tmpC.copy(cMid).lerp(cTop, (hFrac - 0.28) / 0.72);
      }
    }
    bgColors[i * 3] = tmpC.r;
    bgColors[i * 3 + 1] = tmpC.g;
    bgColors[i * 3 + 2] = tmpC.b;
  }
  bgGeo.setAttribute('color', new THREE.BufferAttribute(bgColors, 3));
  const bgMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  registerMaterial(bgMat, { color: '#dcd4c7', metalness: 0.02, roughness: 0.76 });
  const bgMesh = new THREE.Mesh(bgGeo, bgMat);
  bgMesh.position.z = -0.18;
  bgMesh.receiveShadow = true;
  group.add(bgMesh);

  /* -------- Shared 3D Impasto Brush Daub Geometry -------- */
  function createDaubGeometry(len = 0.095, wid = 0.030, thick = 0.022) {
    const g = new THREE.BoxGeometry(len, wid, thick, 2, 1, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const t = Math.abs(x) / (len * 0.5);
      p.setY(i, p.getY(i) * (1 - 0.36 * t * t));
      p.setZ(i, p.getZ(i) + (1 - t * t) * 0.008);
    }
    g.computeVertexNormals();
    return g;
  }

  const rng = makeRng(1889);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  /* -------- 2. Static Base 3D Impasto Strokes (~1,650 strokes) -------- */
  const BASE_COUNT = 1650;
  const baseDaubGeo = createDaubGeometry(0.112, 0.031, 0.022);
  const baseBrushMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.62,
    metalness: 0.03,
  });
  registerMaterial(baseBrushMat, { color: '#e6dfd2', metalness: 0.03, roughness: 0.68 });
  const baseInst = new THREE.InstancedMesh(baseDaubGeo, baseBrushMat, BASE_COUNT);
  baseInst.receiveShadow = true;

  const skyPalette = ['#0d2248', '#1b4488', '#2d68bd', '#5e9ad9', '#8ec4d2', '#ebe3a9'];

  for (let i = 0; i < BASE_COUNT; i++) {
    let u, v, z, ang, sx, sy, hex;
    if (i < 1180) {
      // Swirling night sky extending right down to mountainV(u)
      u = 0.02 + rng() * 0.96;
      const mv = mountainV(u);
      v = mv - 0.015 + rng() * (0.99 - mv + 0.015);
      z = -0.15 + rng() * 0.11;
      ang = skyFlowAngle(u, v) + (rng() - 0.5) * 0.14;
      sx = 0.78 + rng() * 0.85;
      sy = 0.85 + rng() * 0.55;

      const ribbon = Math.exp(-(((v - (0.67 - 0.055 * Math.sin(u * 7.1))) / 0.11) ** 2));
      const nearH = Math.max(0, 1 - (v - mv) / 0.18);
      const r = rng();
      if (ribbon > 0.25 && r < 0.42 * ribbon) hex = skyPalette[5];
      else if (nearH > 0.25 && r < 0.55) hex = skyPalette[4];
      else if (v > 0.82 && r < 0.65) hex = r < 0.35 ? skyPalette[0] : skyPalette[1];
      else hex = skyPalette[Math.floor(rng() * 5)];
    } else if (i < 1470) {
      // Concentric rings around moon & 11 stars
      const isMoon = (i - 1180) < 70;
      const center = isMoon ? MOON : STARS[i % STARS.length];
      const maxHalo = isMoon ? 0.15 : center.halo * 0.95;
      const ringFrac = 0.26 + rng() * 0.74;
      const rad = ringFrac * maxHalo;
      const a = rng() * Math.PI * 2;
      u = Math.min(0.98, Math.max(0.02, center.u + Math.cos(a) * rad));
      v = Math.min(0.98, Math.max(0.02, center.v + Math.sin(a) * rad * (W / H)));
      z = -0.04 + (1 - ringFrac) * 0.06;
      ang = a + Math.PI * 0.5;
      sx = 0.68 + rng() * 0.55;
      sy = 0.80 + rng() * 0.45;
      if (isMoon) {
        hex = ringFrac < 0.52 ? '#f7bf40' : (ringFrac < 0.78 ? '#f6e186' : '#7cb6d9');
      } else {
        hex = ringFrac < 0.48 ? '#fff3b8' : (ringFrac < 0.76 ? '#e9e4a8' : '#69a7d6');
      }
    } else {
      // Rolling hills & village olive bushes
      u = 0.02 + rng() * 0.96;
      v = 0.02 + rng() * 0.36;
      z = v < foothillV(u) ? 0.08 + rng() * 0.04 : 0.055 + rng() * 0.025;
      ang = (rng() - 0.5) * 0.45;
      sx = 0.85 + rng() * 0.75;
      sy = 0.85 + rng() * 0.60;
      const greens = ['#172c64', '#1d3934', '#274d3b', '#336148', '#15254d'];
      hex = greens[Math.floor(rng() * greens.length)];
    }

    dummy.position.set(uvToX(u), uvToY(v), z);
    dummy.rotation.set((rng() - 0.5) * 0.12, (rng() - 0.5) * 0.12, ang);
    dummy.scale.set(sx, sy, 1);
    dummy.updateMatrix();
    baseInst.setMatrixAt(i, dummy.matrix);
    col.set(hex);
    baseInst.setColorAt(i, col);
  }
  baseInst.instanceMatrix.needsUpdate = true;
  baseInst.instanceColor.needsUpdate = true;
  registerInstanced(baseInst);
  group.add(baseInst);

  /* -------- 3. Animated Sky Vortex Ribbons (~260 foreground impasto curls) -------- */
  const ANIM_COUNT = 260;
  const animDaubGeo = createDaubGeometry(0.120, 0.028, 0.024);
  const animMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.52,
    metalness: 0.04,
  });
  registerMaterial(animMat, { color: '#efe8db', metalness: 0.03, roughness: 0.64 });
  const animInst = new THREE.InstancedMesh(animDaubGeo, animMat, ANIM_COUNT);
  animInst.castShadow = false;
  animInst.receiveShadow = true;
  animInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const animItems = [];
  for (let i = 0; i < ANIM_COUNT; i++) {
    let u, v, ang;
    if (i < 170) {
      const vc = i < 110 ? VORTEX_A : VORTEX_B;
      const rad = 0.02 + rng() * 0.22;
      const a = rng() * Math.PI * 2;
      u = Math.min(0.95, Math.max(0.05, vc.u + Math.cos(a) * rad * 1.1));
      v = Math.min(0.95, Math.max(mountainV(u) + 0.02, vc.v + Math.sin(a) * rad * 0.85));
      ang = skyFlowAngle(u, v) + (rng() - 0.5) * 0.12;
    } else {
      u = 0.06 + rng() * 0.88;
      v = 0.44 + rng() * 0.48;
      ang = skyFlowAngle(u, v) + (rng() - 0.5) * 0.12;
    }
    const px = uvToX(u);
    const py = uvToY(v);
    const pz = -0.02 + rng() * 0.04;
    const sx = 0.8 + rng() * 0.65;
    const sy = 0.8 + rng() * 0.5;
    const palette = ['#ebe4ac', '#8fc6da', '#5090d4', '#2960b5', '#f7ecc0'];
    col.set(palette[Math.floor(rng() * palette.length)]);
    animInst.setColorAt(i, col);
    animItems.push({ px, py, pz, ang, sx, sy, phase: rng() * Math.PI * 2 });
    dummy.position.set(px, py, pz);
    dummy.rotation.set(0, 0, ang);
    dummy.scale.set(sx, sy, 1);
    dummy.updateMatrix();
    animInst.setMatrixAt(i, dummy.matrix);
  }
  animInst.instanceMatrix.needsUpdate = true;
  animInst.instanceColor.needsUpdate = true;
  registerInstanced(animInst);
  group.add(animInst);

  /* -------- 4. Sculpted 3D Crescent Moon & 11 Glowing 3D Stars -------- */
  const moonShape = new THREE.Shape();
  moonShape.absarc(0, 0, 0.145, -Math.PI * 0.62, Math.PI * 0.62, false);
  moonShape.absarc(-0.048, 0.015, 0.106, Math.PI * 0.54, -Math.PI * 0.54, true);
  const moonGeo = new THREE.ExtrudeGeometry(moonShape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 3,
    curveSegments: 24,
  });
  const moonMat = new THREE.MeshStandardMaterial({
    color: '#f7bc3a',
    emissive: '#d98814',
    emissiveIntensity: 0.35,
    roughness: 0.38,
    metalness: 0.12,
  });
  registerMaterial(moonMat, { color: '#f0e9dc', metalness: 0.03, roughness: 0.62 });
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.position.set(uvToX(MOON.u), uvToY(MOON.v), 0.035);
  moonMesh.rotation.z = -0.18;
  moonMesh.castShadow = true;
  moonMesh.receiveShadow = true;
  group.add(moonMesh);

  const starMeshes = [];
  const starMat = new THREE.MeshStandardMaterial({
    color: '#fff4b8',
    emissive: '#f0c446',
    emissiveIntensity: 0.42,
    roughness: 0.35,
    metalness: 0.06,
  });
  registerMaterial(starMat, { color: '#f0e9dc', metalness: 0.03, roughness: 0.62 });

  for (let i = 0; i < STARS.length; i++) {
    const st = STARS[i];
    const sm = new THREE.Mesh(new THREE.IcosahedronGeometry(st.r, 1), starMat);
    sm.position.set(uvToX(st.u), uvToY(st.v), 0.045);
    sm.scale.z = 0.55;
    sm.castShadow = true;
    sm.receiveShadow = true;
    group.add(sm);
    starMeshes.push({ mesh: sm, phase: i * 0.9, baseScaleZ: 0.55 });
  }

  /* -------- 5. Layered 3D Alpilles Mountain Ridges -------- */
  function makeRidgeLayer(fnV, colorHex, depth, zPos) {
    const shape = new THREE.Shape();
    shape.moveTo(-W / 2, -H / 2);
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      shape.lineTo(uvToX(u), uvToY(fnV(u)));
    }
    shape.lineTo(W / 2, -H / 2);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.80,
      metalness: 0.04,
    });
    registerMaterial(mat, { color: '#dcd4c7', metalness: 0.03, roughness: 0.70 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = zPos;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
  group.add(makeRidgeLayer(mountainV, '#1a316d', 0.048, 0.018));
  group.add(makeRidgeLayer(foothillV, '#142b30', 0.048, 0.068));

  /* -------- 6. 3D Provençal Village, Glowing Windows & Church Spire -------- */
  const wallMat = new THREE.MeshStandardMaterial({ color: '#566882', roughness: 0.82, metalness: 0.02 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#1b294d', roughness: 0.74, metalness: 0.04 });
  const winMat = new THREE.MeshStandardMaterial({
    color: '#fad054',
    emissive: '#f0a624',
    emissiveIntensity: 0.75,
    roughness: 0.35,
  });
  registerMaterial(wallMat, { color: '#e4ddd0', metalness: 0.03, roughness: 0.70 });
  registerMaterial(roofMat, { color: '#d5cdc0', metalness: 0.03, roughness: 0.70 });
  registerMaterial(winMat, { color: '#f0e9dc', metalness: 0.03, roughness: 0.62 });

  const villageGroup = new THREE.Group();
  const cottages = [
    [0.36, 0.14, 0.13, 0.08], [0.43, 0.17, 0.14, 0.09], [0.50, 0.14, 0.13, 0.08],
    [0.56, 0.18, 0.12, 0.09], [0.66, 0.17, 0.15, 0.09], [0.74, 0.14, 0.14, 0.08],
    [0.82, 0.16, 0.15, 0.09], [0.90, 0.14, 0.13, 0.08], [0.39, 0.08, 0.15, 0.09],
    [0.48, 0.07, 0.16, 0.09], [0.58, 0.08, 0.15, 0.09], [0.68, 0.07, 0.16, 0.09],
    [0.77, 0.08, 0.14, 0.08], [0.87, 0.07, 0.15, 0.08],
  ];

  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.56, 0);
  roofShape.lineTo(0, 0.42);
  roofShape.lineTo(0.56, 0);
  roofShape.closePath();
  const roofUnitGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 1, bevelEnabled: false });
  roofUnitGeo.translate(0, 0, -0.5);

  for (const [cu, cv, cw, ch] of cottages) {
    const house = new THREE.Group();
    const cz = 0.13 + (0.20 - cv) * 0.45;
    house.position.set(uvToX(cu), uvToY(cv), cz);

    const box = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, 0.07), wallMat);
    box.castShadow = true;
    box.receiveShadow = true;
    house.add(box);

    const roof = new THREE.Mesh(roofUnitGeo, roofMat);
    roof.scale.set(cw, ch * 1.1, 0.08);
    roof.position.y = ch * 0.48;
    roof.castShadow = true;
    house.add(roof);

    // Warm glowing cottage windows
    const nWin = 1 + Math.floor(rng() * 2);
    for (let wi = 0; wi < nWin; wi++) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.012), winMat);
      win.position.set((wi - (nWin - 1) * 0.5) * (cw * 0.36), 0, 0.038);
      house.add(win);
    }
    villageGroup.add(house);
  }

  // Saint-Rémy Church & tall needle spire rising past mountain horizon
  const spireX = uvToX(0.612);
  const churchBase = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.28, 0.09), wallMat);
  churchBase.position.set(spireX, uvToY(0.18), 0.16);
  churchBase.castShadow = true;
  villageGroup.add(churchBase);

  const spireCone = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.78, 4), roofMat);
  spireCone.position.set(spireX, uvToY(0.35), 0.16);
  spireCone.rotation.y = Math.PI * 0.25;
  spireCone.castShadow = true;
  villageGroup.add(spireCone);

  group.add(villageGroup);

  // Olive bush clusters nestled around the cottages
  const BUSH_COUNT = 150;
  const bushGeo = new THREE.IcosahedronGeometry(0.042, 0);
  const bushMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0.02 });
  registerMaterial(bushMat, { color: '#ddd5c8', metalness: 0.03, roughness: 0.72 });
  const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, BUSH_COUNT);
  bushInst.castShadow = false;
  bushInst.receiveShadow = true;
  for (let i = 0; i < BUSH_COUNT; i++) {
    const u = 0.28 + rng() * 0.70;
    const v = 0.02 + rng() * 0.21;
    dummy.position.set(uvToX(u), uvToY(v), 0.14 + (0.24 - v) * 0.32);
    dummy.rotation.set(rng() * 2, rng() * 2, rng() * 2);
    dummy.scale.set(0.9 + rng() * 0.8, 0.65 + rng() * 0.5, 0.65);
    dummy.updateMatrix();
    bushInst.setMatrixAt(i, dummy.matrix);
    col.set(rng() < 0.5 ? '#1e4234' : '#2b5742');
    bushInst.setColorAt(i, col);
  }
  bushInst.instanceMatrix.needsUpdate = true;
  bushInst.instanceColor.needsUpdate = true;
  registerInstanced(bushInst);
  group.add(bushInst);

  /* -------- 7. Towering Foreground 3D Flame Cypress (Left Side) -------- */
  const cypressGroup = new THREE.Group();
  const cypressCoreMat = new THREE.MeshStandardMaterial({ color: '#1b2416', roughness: 0.86, metalness: 0.02 });
  const cypressAccentMat = new THREE.MeshStandardMaterial({ color: '#2e381f', roughness: 0.84, metalness: 0.02 });
  registerMaterial(cypressCoreMat, { color: '#eae2d5', metalness: 0.03, roughness: 0.68 });
  registerMaterial(cypressAccentMat, { color: '#e2d9cb', metalness: 0.03, roughness: 0.70 });

  // 7 sinuous twisting flame tongues rising from bottom nearly to top
  const tongues = [
    { u0: 0.195, v0: 0.0, v1: 0.945, amp: 0.022, rad: 0.088 },
    { u0: 0.165, v0: 0.0, v1: 0.82,  amp: 0.024, rad: 0.072 },
    { u0: 0.228, v0: 0.0, v1: 0.76,  amp: 0.020, rad: 0.068 },
    { u0: 0.125, v0: 0.04, v1: 0.73, amp: 0.020, rad: 0.056 },
    { u0: 0.205, v0: 0.02, v1: 0.62, amp: 0.018, rad: 0.065 },
    { u0: 0.148, v0: 0.0, v1: 0.52,  amp: 0.016, rad: 0.058 },
    { u0: 0.252, v0: 0.0, v1: 0.36,  amp: 0.014, rad: 0.052 },
  ];

  for (let ti = 0; ti < tongues.length; ti++) {
    const tg = tongues[ti];
    const pts = [];
    const segs = 12;
    for (let s = 0; s <= segs; s++) {
      const f = s / segs;
      const v = tg.v0 + (tg.v1 - tg.v0) * f;
      const u = tg.u0 - tg.amp * Math.sin(f * Math.PI * 2.1 + ti * 0.7);
      const z = 0.25 + (1 - f) * 0.12 + 0.025 * Math.cos(f * Math.PI * 3.0);
      pts.push(new THREE.Vector3(uvToX(u), uvToY(v), z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 22, tg.rad, 8, false);
    // Taper flame radius smoothly to a pointed tip at the top
    const pos = tubeGeo.attributes.position;
    for (let vi = 0; vi < pos.count; vi++) {
      const vx = pos.getX(vi);
      const vy = pos.getY(vi);
      const vz = pos.getZ(vi);
      const f = Math.min(1, Math.max(0, (vy - uvToY(tg.v0)) / (uvToY(tg.v1) - uvToY(tg.v0))));
      const center = curve.getPointAt(f);
      const taper = Math.pow(1 - f * 0.88, 0.72);
      pos.setXYZ(
        vi,
        center.x + (vx - center.x) * taper,
        vy,
        center.z + (vz - center.z) * taper * 0.72
      );
    }
    tubeGeo.computeVertexNormals();
    const tMesh = new THREE.Mesh(tubeGeo, ti % 2 === 0 ? cypressCoreMat : cypressAccentMat);
    tMesh.castShadow = true;
    tMesh.receiveShadow = true;
    cypressGroup.add(tMesh);
  }

  // ~300 vertical swirling impasto foliage tufts wrapping the 3D cypress tree
  const CYP_COUNT = 300;
  const cypGeo = createDaubGeometry(0.115, 0.031, 0.026);
  const cypMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, metalness: 0.02 });
  registerMaterial(cypMat, { color: '#ece4d7', metalness: 0.03, roughness: 0.66 });
  const cypInst = new THREE.InstancedMesh(cypGeo, cypMat, CYP_COUNT);
  cypInst.castShadow = false;
  cypInst.receiveShadow = true;

  const cypColors = ['#141d12', '#23311b', '#354021', '#4f3a21', '#264246'];
  for (let i = 0; i < CYP_COUNT; i++) {
    const v = 0.02 + Math.pow(rng(), 1.15) * 0.90;
    const isSecondary = v < 0.72 && rng() < 0.25;
    const cu = isSecondary
      ? 0.125 - 0.016 * Math.sin(v * Math.PI * 2.5)
      : 0.195 - 0.022 * Math.sin(v * Math.PI * 1.9);
    const hw = (isSecondary ? 0.035 : 0.082) * Math.pow(1 - v * 0.92, 0.68);
    const u = cu + (rng() * 2 - 1) * hw;
    const z = 0.29 + (1 - v) * 0.11 + rng() * 0.03;
    const ang = Math.PI * 0.5 + Math.sin(v * 14) * 0.25 + (rng() - 0.5) * 0.2;
    dummy.position.set(uvToX(u), uvToY(v), z);
    dummy.rotation.set((rng() - 0.5) * 0.2, (rng() - 0.5) * 0.25, ang);
    dummy.scale.set(0.8 + rng() * 0.7, 0.8 + rng() * 0.5, 1);
    dummy.updateMatrix();
    cypInst.setMatrixAt(i, dummy.matrix);
    col.set(cypColors[Math.floor(rng() * cypColors.length)]);
    cypInst.setColorAt(i, col);
  }
  cypInst.instanceMatrix.needsUpdate = true;
  cypInst.instanceColor.needsUpdate = true;
  registerInstanced(cypInst);
  cypressGroup.add(cypInst);

  group.add(cypressGroup);

  const update = (t) => {
    // Twinkle stars & warm crescent moon
    for (const s of starMeshes) {
      const pulse = 1 + 0.10 * Math.sin(t * 2.1 + s.phase);
      s.mesh.scale.set(pulse, pulse, s.baseScaleZ * pulse);
    }
    // Gentle flow shimmer across foreground sky impasto ribbons
    for (let i = 0; i < animItems.length; i++) {
      const it = animItems[i];
      const slide = Math.sin(t * 1.15 + it.phase) * 0.015;
      dummy.position.set(
        it.px + Math.cos(it.ang) * slide,
        it.py + Math.sin(it.ang) * slide,
        it.pz + Math.sin(t * 1.6 + it.phase) * 0.005
      );
      dummy.rotation.set(Math.sin(t * 0.9 + it.phase) * 0.06, 0, it.ang);
      dummy.scale.set(it.sx, it.sy, 1 + 0.15 * Math.sin(t * 1.4 + it.phase));
      dummy.updateMatrix();
      animInst.setMatrixAt(i, dummy.matrix);
    }
    animInst.instanceMatrix.needsUpdate = true;
  };

  registerColorOnly; // kept in ctx for API parity
  return { group, update };
}
