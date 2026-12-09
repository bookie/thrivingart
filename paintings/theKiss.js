export function createTheKiss(ctx) {
  const { THREE, registerMaterial, registerInstanced, registerColorOnly, createGalleryFrame, makeRng } = ctx;

  const W = 2.72;
  const H = 2.72;
  const group = new THREE.Group();
  group.add(createGalleryFrame(W, H, 'klimt', -0.20, 0.30));

  const rng = makeRng(1908);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  /* -------- 1. Burnished Bronze-Gold Backdrop & Hammered Gold Flecks -------- */
  const bgGeo = new THREE.PlaneGeometry(W, H, 40, 40);
  const bgPos = bgGeo.attributes.position;
  const bgCols = new Float32Array(bgPos.count * 3);
  const cEdge = new THREE.Color('#4d3612');
  const cAura = new THREE.Color('#967126');
  const tmpC = new THREE.Color();
  for (let i = 0; i < bgPos.count; i++) {
    const x = bgPos.getX(i);
    const y = bgPos.getY(i);
    const d = Math.hypot(x * 0.9, (y - 0.1) * 0.75) / 1.5;
    tmpC.copy(cAura).lerp(cEdge, Math.min(1, d));
    bgCols[i * 3] = tmpC.r;
    bgCols[i * 3 + 1] = tmpC.g;
    bgCols[i * 3 + 2] = tmpC.b;
  }
  bgGeo.setAttribute('color', new THREE.BufferAttribute(bgCols, 3));
  const bgMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    metalness: 0.62,
    roughness: 0.45,
  });
  registerMaterial(bgMat, { color: '#dcd4c7', metalness: 0.03, roughness: 0.74 });
  const bgMesh = new THREE.Mesh(bgGeo, bgMat);
  bgMesh.position.z = -0.16;
  bgMesh.receiveShadow = true;
  group.add(bgMesh);

  // ~340 hammered metallic flecks across the bronze background
  const FLECK_COUNT = 340;
  const fleckGeo = new THREE.BoxGeometry(0.030, 0.030, 0.008);
  const fleckMat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.94, roughness: 0.22 });
  registerMaterial(fleckMat, { color: '#e2dacd', metalness: 0.03, roughness: 0.70 });
  const fleckInst = new THREE.InstancedMesh(fleckGeo, fleckMat, FLECK_COUNT);
  fleckInst.receiveShadow = true;
  for (let i = 0; i < FLECK_COUNT; i++) {
    const x = (rng() - 0.5) * (W - 0.12);
    const y = -0.58 + rng() * (H * 0.5 + 0.54);
    dummy.position.set(x, y, -0.145 + rng() * 0.015);
    dummy.rotation.set((rng() - 0.5) * 0.2, (rng() - 0.5) * 0.2, rng() * Math.PI);
    dummy.scale.set(0.5 + rng() * 0.9, 0.5 + rng() * 0.9, 1);
    dummy.updateMatrix();
    fleckInst.setMatrixAt(i, dummy.matrix);
    col.set(rng() < 0.6 ? '#c99c38' : '#e0b752');
    fleckInst.setColorAt(i, col);
  }
  fleckInst.instanceMatrix.needsUpdate = true;
  fleckInst.instanceColor.needsUpdate = true;
  registerInstanced(fleckInst);
  group.add(fleckInst);

  /* -------- 2. 3D Wildflower Meadow Cliff Ledge (Bottom) -------- */
  const cliffShape = new THREE.Shape();
  cliffShape.moveTo(-W / 2, -H / 2);
  cliffShape.lineTo(-W / 2, -0.74);
  cliffShape.quadraticCurveTo(-0.35, -0.56, 0.35, -0.66);
  cliffShape.quadraticCurveTo(0.84, -0.73, 0.92, -1.36);
  cliffShape.lineTo(-W / 2, -H / 2);
  cliffShape.closePath();

  const cliffGeo = new THREE.ExtrudeGeometry(cliffShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 3,
  });
  const cliffPos = cliffGeo.attributes.position;
  const cliffCols = new Float32Array(cliffPos.count * 3);
  const cMossDark = new THREE.Color('#1c4824');
  const cMossBright = new THREE.Color('#44853f');
  for (let i = 0; i < cliffPos.count; i++) {
    const t = Math.min(1, Math.max(0, (cliffPos.getY(i) + 1.36) / 0.78));
    tmpC.copy(cMossDark).lerp(cMossBright, t);
    cliffCols[i * 3] = tmpC.r;
    cliffCols[i * 3 + 1] = tmpC.g;
    cliffCols[i * 3 + 2] = tmpC.b;
  }
  cliffGeo.setAttribute('color', new THREE.BufferAttribute(cliffCols, 3));
  const cliffMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.02,
  });
  registerMaterial(cliffMat, { color: '#dcd4c7', metalness: 0.03, roughness: 0.72 });
  const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat);
  cliffMesh.position.z = -0.02;
  cliffMesh.castShadow = true;
  cliffMesh.receiveShadow = true;
  group.add(cliffMesh);

  // ~480 3D wildflower blooms & emerald leaf tufts covering the meadow
  const BLOOM_COUNT = 480;
  const bloomGeo = new THREE.IcosahedronGeometry(0.024, 0);
  const bloomMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, metalness: 0.04 });
  registerMaterial(bloomMat, { color: '#ebe3d5', metalness: 0.03, roughness: 0.66 });
  const bloomInst = new THREE.InstancedMesh(bloomGeo, bloomMat, BLOOM_COUNT);
  bloomInst.receiveShadow = true;

  const flowerColors = ['#8c52c4', '#4276c9', '#ecc038', '#d64838', '#f2ead4', '#4fa353', '#2c6b39'];
  for (let i = 0; i < BLOOM_COUNT; i++) {
    const x = -1.30 + rng() * 2.12;
    const maxY = x < 0.35 ? -0.60 - 0.14 * ((x + 0.35) ** 2) : -0.66 - (x - 0.35) * 1.1;
    const y = -1.32 + rng() * Math.max(0.05, maxY - (-1.32));
    dummy.position.set(x, y, 0.23 + rng() * 0.035);
    dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    const sc = 0.65 + rng() * 0.85;
    dummy.scale.set(sc, sc, sc * 0.7);
    dummy.updateMatrix();
    bloomInst.setMatrixAt(i, dummy.matrix);
    const pick = rng() < 0.38 ? flowerColors[5 + Math.floor(rng() * 2)] : flowerColors[Math.floor(rng() * 5)];
    col.set(pick);
    bloomInst.setColorAt(i, col);
  }
  bloomInst.instanceMatrix.needsUpdate = true;
  bloomInst.instanceColor.needsUpdate = true;
  registerInstanced(bloomInst);
  group.add(bloomInst);

  /* -------- 3. Sculpted 3D Golden Sanctuary Halo & Embracing Robes -------- */
  const auraShape = new THREE.Shape();
  auraShape.moveTo(-0.62, -0.78);
  auraShape.lineTo(-0.65, 0.88);
  auraShape.quadraticCurveTo(-0.64, 1.32, -0.05, 1.33);
  auraShape.quadraticCurveTo(0.42, 1.32, 0.46, 0.72);
  auraShape.lineTo(0.68, -0.58);
  auraShape.quadraticCurveTo(0.20, -0.86, -0.62, -0.78);
  auraShape.closePath();

  const auraGeo = new THREE.ExtrudeGeometry(auraShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 3,
  });
  const auraMat = new THREE.MeshStandardMaterial({
    color: '#c9982c',
    metalness: 0.86,
    roughness: 0.30,
  });
  registerMaterial(auraMat, { color: '#ded6c9', metalness: 0.03, roughness: 0.68 });
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  auraMesh.position.z = -0.04;
  auraMesh.castShadow = true;
  auraMesh.receiveShadow = true;
  group.add(auraMesh);

  // Man's towering rectangular golden cloak (left half)
  const hisShape = new THREE.Shape();
  hisShape.moveTo(-0.56, -0.76);
  hisShape.lineTo(-0.58, 0.96);
  hisShape.quadraticCurveTo(-0.52, 1.24, -0.10, 1.22);
  hisShape.lineTo(0.03, 0.82);
  hisShape.lineTo(0.02, -0.78);
  hisShape.closePath();

  const hisGeo = new THREE.ExtrudeGeometry(hisShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 3,
  });
  const hisRobeMat = new THREE.MeshStandardMaterial({
    color: '#e1b238',
    metalness: 0.94,
    roughness: 0.22,
  });
  registerMaterial(hisRobeMat, { color: '#e6ded1', metalness: 0.03, roughness: 0.65 });
  const hisRobe = new THREE.Mesh(hisGeo, hisRobeMat);
  hisRobe.position.z = 0.05;
  hisRobe.castShadow = true;
  hisRobe.receiveShadow = true;
  group.add(hisRobe);

  // Woman's curved kneeling golden gown (right half)
  const herShape = new THREE.Shape();
  herShape.moveTo(-0.04, -0.74);
  herShape.lineTo(-0.04, 0.72);
  herShape.quadraticCurveTo(0.24, 0.76, 0.34, 0.45);
  herShape.quadraticCurveTo(0.46, -0.10, 0.56, -0.58);
  herShape.quadraticCurveTo(0.24, -0.76, -0.04, -0.74);
  herShape.closePath();

  const herGeo = new THREE.ExtrudeGeometry(herShape, {
    depth: 0.15,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.022,
    bevelSegments: 3,
  });
  const herRobeMat = new THREE.MeshStandardMaterial({
    color: '#e7bf4a',
    metalness: 0.92,
    roughness: 0.24,
  });
  registerMaterial(herRobeMat, { color: '#e6ded1', metalness: 0.03, roughness: 0.65 });
  const herRobe = new THREE.Mesh(herGeo, herRobeMat);
  herRobe.position.z = 0.055;
  herRobe.castShadow = true;
  herRobe.receiveShadow = true;
  group.add(herRobe);

  // 16 cascading thin 3D golden vine tendrils spilling down over the cliff
  const vineMat = new THREE.MeshStandardMaterial({ color: '#eec64f', metalness: 0.92, roughness: 0.24 });
  registerMaterial(vineMat, { color: '#ebe3d5', metalness: 0.03, roughness: 0.66 });
  for (let vi = 0; vi < 16; vi++) {
    const x0 = -0.05 + (vi / 15) * 0.62;
    const pts = [];
    for (let s = 0; s <= 5; s++) {
      const f = s / 5;
      pts.push(new THREE.Vector3(
        x0 + Math.sin(f * 6 + vi) * 0.035,
        -0.66 - f * (0.42 + rng() * 0.25),
        0.23 + Math.sin(f * Math.PI) * 0.03
      ));
    }
    const vine = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.008, 6, false), vineMat);
    group.add(vine);
  }

  /* -------- 4. Signature Klimt 3D Mosaic Geometry -------- */
  // 4A. His Cloak: ~420 bevelled 3D rectangular tiles (strictly below heads!)
  const TILE_COUNT = 420;
  const tileGeo = new THREE.BoxGeometry(0.048, 0.095, 0.020);
  const tileMat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.72, roughness: 0.28 });
  registerMaterial(tileMat, { color: '#efe7da', metalness: 0.03, roughness: 0.64 });
  const tileInst = new THREE.InstancedMesh(tileGeo, tileMat, TILE_COUNT);
  tileInst.receiveShadow = true;

  const tileItems = [];
  for (let i = 0; i < TILE_COUNT; i++) {
    const x = -0.55 + rng() * 0.53;
    const y = -0.72 + rng() * 1.62; // top capped at +0.90 safely below necks/heads
    // Keep clear of his right forearm/elbow curve near top-right of cloak
    if (y > 0.74 && x > -0.18) continue;
    const r = rng();
    let hex, sx, sy;
    if (r < 0.22) {
      hex = '#151413'; // matte black rectangles
      sx = 0.65 + rng() * 0.85;
      sy = 0.70 + rng() * 1.15;
    } else if (r < 0.36) {
      hex = '#ebe3d3'; // ivory tiles
      sx = 0.55 + rng() * 0.55;
      sy = 0.55 + rng() * 0.75;
    } else if (r < 0.48) {
      hex = '#c4c0b6'; // brushed silver
      sx = 0.50 + rng() * 0.65;
      sy = 0.55 + rng() * 0.75;
    } else {
      hex = rng() < 0.5 ? '#f2c94c' : '#d6a42b'; // 24k gold rectangles
      sx = 0.65 + rng() * 0.85;
      sy = 0.65 + rng() * 0.95;
    }
    const px = x;
    const py = y;
    const pz = 0.222 + rng() * 0.018;
    const rx = (rng() - 0.5) * 0.14;
    const ry = (rng() - 0.5) * 0.16;
    const rz = (rng() - 0.5) * 0.06;

    const idx = tileItems.length;
    col.set(hex);
    tileInst.setColorAt(idx, col);
    dummy.position.set(px, py, pz);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, 1);
    dummy.updateMatrix();
    tileInst.setMatrixAt(idx, dummy.matrix);
    tileItems.push({ px, py, pz, rx, ry, rz, sx, sy, phase: rng() * Math.PI * 2 });
  }
  tileInst.count = tileItems.length;
  tileInst.instanceMatrix.needsUpdate = true;
  tileInst.instanceColor.needsUpdate = true;
  registerInstanced(tileInst);
  group.add(tileInst);

  // 4B. Her Robe: ~340 3D circular floral medallions & spiral rings
  const DISC_COUNT = 340;
  const discGeo = new THREE.CylinderGeometry(0.032, 0.035, 0.016, 18);
  discGeo.rotateX(Math.PI * 0.5);
  const discMat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.45, roughness: 0.36 });
  registerMaterial(discMat, { color: '#efe7da', metalness: 0.03, roughness: 0.64 });
  const discInst = new THREE.InstancedMesh(discGeo, discMat, DISC_COUNT);
  discInst.receiveShadow = true;

  const clusters = [
    [0.08, 0.52, 0.12],
    [0.14, 0.26, 0.14],
    [0.06, -0.02, 0.14],
    [0.18, -0.28, 0.14],
    [0.14, -0.58, 0.13],
    [0.32, 0.12, 0.13],
    [0.36, -0.22, 0.13],
  ];
  const medallionColors = ['#c9382e', '#2b55a8', '#6b448a', '#2d7a4d', '#efe7d2', '#f3c84a', '#de9928'];
  for (let i = 0; i < DISC_COUNT; i++) {
    let x, y;
    if (i < 210) {
      const cl = clusters[i % clusters.length];
      const a = rng() * Math.PI * 2;
      const r = rng() * cl[2];
      x = cl[0] + Math.cos(a) * r;
      y = cl[1] + Math.sin(a) * r;
    } else {
      x = -0.02 + rng() * 0.48;
      y = -0.68 + rng() * 1.32;
    }
    const sc = 0.42 + rng() * 0.85;
    dummy.position.set(x, y, 0.215 + rng() * 0.02);
    dummy.rotation.set((rng() - 0.5) * 0.14, (rng() - 0.5) * 0.14, 0);
    dummy.scale.set(sc, sc, 1);
    dummy.updateMatrix();
    discInst.setMatrixAt(i, dummy.matrix);
    col.set(i < 210 ? medallionColors[Math.floor(rng() * medallionColors.length)] : (rng() < 0.7 ? '#f1c74a' : '#d6a42b'));
    discInst.setColorAt(i, col);
  }
  discInst.instanceMatrix.needsUpdate = true;
  discInst.instanceColor.needsUpdate = true;
  registerInstanced(discInst);
  group.add(discInst);

  /* -------- 5. Classical Matte-Porcelain Sculpted 3D Embracing Couple -------- */
  const skinMat = new THREE.MeshStandardMaterial({ color: '#e6c2a6', roughness: 0.74, metalness: 0.0 });
  const skinBlushMat = new THREE.MeshStandardMaterial({ color: '#e8baa3', roughness: 0.72, metalness: 0.0 });
  const hairDarkMat = new THREE.MeshStandardMaterial({ color: '#1f1712', roughness: 0.86, metalness: 0.02 });
  const hairAuburnMat = new THREE.MeshStandardMaterial({ color: '#7d3a22', roughness: 0.82, metalness: 0.02 });
  const lipMat = new THREE.MeshStandardMaterial({ color: '#b55548', roughness: 0.56, metalness: 0.0 });
  const lashMat = new THREE.MeshStandardMaterial({ color: '#2b1e16', roughness: 0.75, metalness: 0.0 });

  registerMaterial(skinMat,      { color: '#ede5d8', metalness: 0.02, roughness: 0.66 });
  registerMaterial(skinBlushMat, { color: '#efe7da', metalness: 0.02, roughness: 0.66 });
  registerMaterial(hairDarkMat,  { color: '#d4ccc0', metalness: 0.02, roughness: 0.72 });
  registerMaterial(hairAuburnMat,{ color: '#ddd5c7', metalness: 0.02, roughness: 0.70 });
  registerMaterial(lipMat,       { color: '#e8dfd2', metalness: 0.02, roughness: 0.64 });
  registerMaterial(lashMat,      { color: '#d8d0c3', metalness: 0.02, roughness: 0.68 });

  const coupleGroup = new THREE.Group();

  // Man's neck & bowed profile head leaning gently to kiss her cheek
  const manNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.112, 0.24, 18), skinMat);
  manNeck.position.set(-0.20, 1.05, 0.19);
  manNeck.rotation.z = -0.82;
  manNeck.castShadow = true;
  coupleGroup.add(manNeck);

  const manHead = new THREE.Group();
  manHead.position.set(-0.02, 1.12, 0.24);
  manHead.rotation.set(0.18, 0.22, -0.52);

  const manSkull = new THREE.Mesh(new THREE.SphereGeometry(0.165, 24, 20), skinMat);
  manSkull.scale.set(0.95, 1.12, 1.02);
  manSkull.castShadow = true;
  manHead.add(manSkull);

  const manHair = new THREE.Mesh(new THREE.SphereGeometry(0.172, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62), hairDarkMat);
  manHair.position.set(-0.02, 0.03, 0.0);
  manHair.rotation.set(-0.25, 0, 0.25);
  manHair.castShadow = true;
  manHead.add(manHair);

  // 3D emerald ivy-leaf wreath around the man's crown
  const IVY_COUNT = 52;
  const ivyGeo = new THREE.ConeGeometry(0.026, 0.062, 4);
  ivyGeo.scale(0.85, 1, 0.25);
  const ivyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.68, metalness: 0.04 });
  registerMaterial(ivyMat, { color: '#e6ded1', metalness: 0.02, roughness: 0.68 });
  const ivyInst = new THREE.InstancedMesh(ivyGeo, ivyMat, IVY_COUNT);
  for (let i = 0; i < IVY_COUNT; i++) {
    const a = (i / IVY_COUNT) * Math.PI * 2;
    const rad = 0.168 + rng() * 0.012;
    dummy.position.set(
      Math.cos(a) * rad * 0.92,
      0.04 + Math.sin(a * 2) * 0.02,
      Math.sin(a) * rad * 0.96
    );
    dummy.rotation.set(rng() * 0.6, -a, rng() * 0.8 + 0.4);
    dummy.scale.setScalar(0.8 + rng() * 0.5);
    dummy.updateMatrix();
    ivyInst.setMatrixAt(i, dummy.matrix);
    col.set(rng() < 0.55 ? '#26582a' : '#3a7a36');
    ivyInst.setColorAt(i, col);
  }
  ivyInst.instanceMatrix.needsUpdate = true;
  ivyInst.instanceColor.needsUpdate = true;
  registerInstanced(ivyInst);
  manHead.add(ivyInst);
  coupleGroup.add(manHead);

  // Woman's upturned serene face leaning into his kiss
  const womanHead = new THREE.Group();
  womanHead.position.set(0.13, 0.96, 0.25);
  womanHead.rotation.set(-0.20, -0.26, 0.44);

  const wFaceGeo = new THREE.SphereGeometry(0.145, 34, 28);
  const wPos = wFaceGeo.attributes.position;
  for (let vi = 0; vi < wPos.count; vi++) {
    let x = wPos.getX(vi) * 0.92;
    let y = wPos.getY(vi) * 1.14;
    let z = wPos.getZ(vi) * 0.98;
    if (z > 0) {
      const nose = Math.exp(-(((x + 0.008) / 0.026) ** 2 + ((y - 0.005) / 0.048) ** 2));
      const cheekL = Math.exp(-(((x + 0.048) / 0.045) ** 2 + ((y + 0.022) / 0.04) ** 2));
      const cheekR = Math.exp(-(((x - 0.040) / 0.045) ** 2 + ((y + 0.022) / 0.04) ** 2));
      z += 0.022 * nose + 0.010 * (cheekL + cheekR);
    }
    wPos.setXYZ(vi, x, y, z);
  }
  wFaceGeo.computeVertexNormals();

  const womanFace = new THREE.Mesh(wFaceGeo, skinBlushMat);
  womanFace.castShadow = true;
  womanFace.receiveShadow = true;
  womanHead.add(womanFace);

  const womanLips = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0065, 8, 14, Math.PI), lipMat);
  womanLips.position.set(-0.008, -0.058, 0.134);
  womanLips.rotation.x = Math.PI * 0.95;
  womanHead.add(womanLips);

  // Serene closed-eye curved lash arcs
  for (const ex of [-0.048, 0.032]) {
    const lashCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ex - 0.020, 0.034, 0.125),
      new THREE.Vector3(ex, 0.026, 0.138),
      new THREE.Vector3(ex + 0.020, 0.034, 0.126),
    ]);
    const lash = new THREE.Mesh(new THREE.TubeGeometry(lashCurve, 8, 0.004, 6, false), lashMat);
    womanHead.add(lash);
  }

  // Auburn wavy hair cap & ~24 tiny golden hair blossoms
  const womanHair = new THREE.Mesh(new THREE.SphereGeometry(0.158, 24, 18), hairAuburnMat);
  womanHair.position.set(0.045, 0.032, -0.048);
  womanHair.scale.set(1.05, 1.10, 1.05);
  womanHair.castShadow = true;
  womanHead.add(womanHair);

  const hairPinMat = new THREE.MeshStandardMaterial({ color: '#f5cb4d', metalness: 0.92, roughness: 0.2 });
  registerMaterial(hairPinMat, { color: '#efe7da', metalness: 0.03, roughness: 0.65 });
  const pinGeo = new THREE.IcosahedronGeometry(0.013, 0);
  for (let pi = 0; pi < 20; pi++) {
    const a = -0.8 + rng() * 2.6;
    const pin = new THREE.Mesh(pinGeo, hairPinMat);
    pin.position.set(0.08 + Math.cos(a) * 0.09, 0.03 + Math.sin(a) * 0.12, 0.05 + rng() * 0.06);
    womanHead.add(pin);
  }
  coupleGroup.add(womanHead);

  // Sculpted cradling hands & curved bare arms
  // His right hand cradling her cheek
  const rightHandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.08, 0.85, 0.25),
    new THREE.Vector3(0.02, 0.88, 0.29),
    new THREE.Vector3(0.11, 0.89, 0.30),
  ]);
  const rightHand = new THREE.Mesh(new THREE.TubeGeometry(rightHandCurve, 12, 0.028, 10, false), skinMat);
  rightHand.castShadow = true;
  coupleGroup.add(rightHand);

  // Her bare shoulder & arm rising to embrace his neck
  const herArmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.18, 0.72, 0.24),
    new THREE.Vector3(0.02, 0.80, 0.27),
    new THREE.Vector3(-0.14, 1.08, 0.26),
    new THREE.Vector3(-0.26, 1.15, 0.24),
  ]);
  const herArm = new THREE.Mesh(new THREE.TubeGeometry(herArmCurve, 18, 0.038, 10, false), skinBlushMat);
  herArm.castShadow = true;
  coupleGroup.add(herArm);

  // Her bare kneeling calves & tapered ankle/foot resting gently at the meadow edge
  const legCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.32, -0.52, 0.20),
    new THREE.Vector3(0.52, -0.51, 0.20),
    new THREE.Vector3(0.61, -0.60, 0.195),
    new THREE.Vector3(0.64, -0.70, 0.19),
  ]);
  const legGeo = new THREE.TubeGeometry(legCurve, 18, 0.044, 10, false);
  const legPos = legGeo.attributes.position;
  for (let vi = 0; vi < legPos.count; vi++) {
    const vx = legPos.getX(vi);
    const vy = legPos.getY(vi);
    const vz = legPos.getZ(vi);
    const f = Math.min(1, Math.max(0, (vx - 0.32) / 0.32));
    const center = legCurve.getPointAt(f);
    const taper = f < 0.72 ? (1.0 - 0.42 * f) : (0.70 - 0.32 * ((f - 0.72) / 0.28));
    legPos.setXYZ(
      vi,
      center.x + (vx - center.x) * taper,
      center.y + (vy - center.y) * taper,
      center.z + (vz - center.z) * taper
    );
  }
  legGeo.computeVertexNormals();
  const herLegs = new THREE.Mesh(legGeo, skinBlushMat);
  herLegs.castShadow = true;
  coupleGroup.add(herLegs);

  group.add(coupleGroup);

  /* -------- 6. Drifting 3D Gilded Micro-Octahedra (Zero textures!) -------- */
  const MOTE_COUNT = 85;
  const moteGeo = new THREE.OctahedronGeometry(0.012, 0);
  const moteMat = new THREE.MeshStandardMaterial({
    color: '#ffe496',
    emissive: '#f5be42',
    emissiveIntensity: 0.65,
    metalness: 0.88,
    roughness: 0.18,
  });
  registerMaterial(moteMat, { color: '#efe7da', metalness: 0.03, roughness: 0.65 });
  const moteInst = new THREE.InstancedMesh(moteGeo, moteMat, MOTE_COUNT);
  registerColorOnly(moteInst);
  const motes = [];
  for (let i = 0; i < MOTE_COUNT; i++) {
    const x = (rng() - 0.5) * W * 0.86;
    const y = (rng() - 0.45) * H * 0.82;
    const z = 0.12 + rng() * 0.24;
    motes.push({ x, y, z, phase: rng() * Math.PI * 2, sc: 0.6 + rng() * 0.9 });
    dummy.position.set(x, y, z);
    dummy.scale.setScalar(motes[i].sc);
    dummy.updateMatrix();
    moteInst.setMatrixAt(i, dummy.matrix);
  }
  moteInst.instanceMatrix.needsUpdate = true;
  group.add(moteInst);

  const update = (t) => {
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
      tileInst.setMatrixAt(i, dummy.matrix);
    }
    tileInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      dummy.position.set(
        m.x + Math.sin(t * 0.45 + m.phase) * 0.045,
        m.y + Math.cos(t * 0.38 + m.phase) * 0.055,
        m.z + Math.sin(t * 0.6 + m.phase) * 0.02
      );
      dummy.rotation.set(t * 0.8 + m.phase, t * 0.6 + m.phase, 0);
      dummy.scale.setScalar(m.sc);
      dummy.updateMatrix();
      moteInst.setMatrixAt(i, dummy.matrix);
    }
    moteInst.instanceMatrix.needsUpdate = true;
  };

  return { group, update };
}
