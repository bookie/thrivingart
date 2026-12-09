export function createPearlEarring(ctx) {
  const { THREE, registerMaterial, createGalleryFrame } = ctx;

  const W = 2.40;
  const H = 2.86;
  const group = new THREE.Group();
  group.add(createGalleryFrame(W, H, 'vermeer', -0.38, 0.32));

  const smoothstep = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  /* -------- 1. Deep Chiaroscuro Backdrop -------- */
  const bgGeo = new THREE.PlaneGeometry(W, H, 32, 36);
  const bgPos = bgGeo.attributes.position;
  const bgCols = new Float32Array(bgPos.count * 3);
  const cCenter = new THREE.Color('#13110c');
  const cCorner = new THREE.Color('#050403');
  const tmpC = new THREE.Color();
  for (let i = 0; i < bgPos.count; i++) {
    const d = Math.hypot(bgPos.getX(i) / 1.3, bgPos.getY(i) / 1.5);
    tmpC.copy(cCenter).lerp(cCorner, Math.min(1, d));
    bgCols[i * 3] = tmpC.r;
    bgCols[i * 3 + 1] = tmpC.g;
    bgCols[i * 3 + 2] = tmpC.b;
  }
  bgGeo.setAttribute('color', new THREE.BufferAttribute(bgCols, 3));
  const bgMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
  });
  registerMaterial(bgMat, { color: '#d8d0c3', metalness: 0.02, roughness: 0.78 });
  const bgMesh = new THREE.Mesh(bgGeo, bgMat);
  bgMesh.position.z = -0.34;
  bgMesh.receiveShadow = true;
  group.add(bgMesh);

  /* -------- 2. Anatomical 3/4 Turned Ochre Jacket, Collar & Neck -------- */
  const bustGroup = new THREE.Group();

  const jSegU = 52;
  const jSegV = 46;
  const jPos = [];
  const jIdx = [];
  const jCol = [];
  const cOchreLit = new THREE.Color('#b88836');
  const cOchreMid = new THREE.Color('#6a4a1a');
  const cOchreDark = new THREE.Color('#140e05');

  for (let iv = 0; iv <= jSegV; iv++) {
    const tv = iv / jSegV; // 0 = bottom frame (-1.48), 1 = neck seam (-0.22)
    const y = -1.48 + tv * 1.26;
    // Anatomical shoulder profile: narrow collar neck (rx~0.25) flaring smoothly into sloped shoulder around y=-0.38 (rx~0.78)
    const upperNeck = smoothstep(0.76, 1.0, tv);
    const midShoulder = smoothstep(0.45, 0.88, tv);
    const rx = (1.06 - 0.24 * midShoulder) * (1.0 - 0.68 * upperNeck);
    const rz = (0.42 - 0.08 * midShoulder) * (1.0 - 0.56 * upperNeck);
    const cx = 0.06 - 0.12 * tv;
    const cz = -0.08 + 0.04 * tv;

    for (let iu = 0; iu <= jSegU; iu++) {
      const a = (iu / jSegU) * Math.PI * 1.15 - Math.PI * 0.575;
      const fold = 0.020 * Math.sin(a * 5.5 + tv * 6.5) * (1 - tv * 0.55);
      const lx = Math.sin(a) * rx;
      const lz = Math.cos(a) * rz + fold;
      const rot = -0.44;
      const wx = cx + lx * Math.cos(rot) + lz * Math.sin(rot);
      const wz = cz - lx * Math.sin(rot) + lz * Math.cos(rot);
      jPos.push(Math.min(1.16, Math.max(-0.82, wx)), y, Math.min(0.24, Math.max(-0.32, wz)));

      const lit = Math.max(0, Math.min(1, 0.72 - wx * 0.74 + tv * 0.24 + fold * 4.5));
      if (lit > 0.50) tmpC.copy(cOchreMid).lerp(cOchreLit, (lit - 0.50) / 0.50);
      else tmpC.copy(cOchreDark).lerp(cOchreMid, lit / 0.50);
      jCol.push(tmpC.r, tmpC.g, tmpC.b);
    }
  }
  for (let iv = 0; iv < jSegV; iv++) {
    for (let iu = 0; iu < jSegU; iu++) {
      const a = iv * (jSegU + 1) + iu;
      const b = a + 1;
      const c = a + (jSegU + 1);
      const d = c + 1;
      jIdx.push(a, b, d, a, d, c);
    }
  }
  const jacketGeo = new THREE.BufferGeometry();
  jacketGeo.setAttribute('position', new THREE.Float32BufferAttribute(jPos, 3));
  jacketGeo.setAttribute('color', new THREE.Float32BufferAttribute(jCol, 3));
  jacketGeo.setIndex(jIdx);
  jacketGeo.computeVertexNormals();

  const jacketMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.02,
  });
  registerMaterial(jacketMat, { color: '#ded6c9', metalness: 0.03, roughness: 0.70 });
  const jacketMesh = new THREE.Mesh(jacketGeo, jacketMat);
  jacketMesh.castShadow = true;
  jacketMesh.receiveShadow = true;
  bustGroup.add(jacketMesh);

  // Snug Folded White Linen Collar hugging the neck-to-jacket seam (no sharp protruding corners!)
  const cSegU = 44;
  const cSegV = 12;
  const cPos = [];
  const cIdx = [];
  const cCol = [];
  const cWhite = new THREE.Color('#efebe0');
  const cWhiteShadow = new THREE.Color('#666560');

  for (let iv = 0; iv <= cSegV; iv++) {
    const tv = iv / cSegV; // 0 = outer folded collar edge on shoulder, 1 = inner neck rim
    for (let iu = 0; iu <= cSegU; iu++) {
      const tu = iu / cSegU; // 0 = front-left chest dip, 1 = back behind ear
      const ang = -1.78 + tu * 3.18;
      const rFlare = 0.185 + (1 - tv) * 0.088;
      const x = -0.05 + Math.sin(ang) * rFlare * 1.10;
      const frontDip = (1 - tv) * 0.095 * Math.pow(Math.max(0, Math.cos(ang + 0.65)), 1.6);
      const y = -0.26 + tv * 0.12 - frontDip + tu * 0.055;
      const z = -0.03 + Math.cos(ang) * rFlare * 0.88;
      cPos.push(x, y, z);

      const shade = Math.max(0.18, Math.min(1, 0.94 - tu * 0.62 + (1 - tv) * 0.12));
      tmpC.copy(cWhiteShadow).lerp(cWhite, shade);
      cCol.push(tmpC.r, tmpC.g, tmpC.b);
    }
  }
  for (let iv = 0; iv < cSegV; iv++) {
    for (let iu = 0; iu < cSegU; iu++) {
      const a = iv * (cSegU + 1) + iu;
      const b = a + 1;
      const c = a + (cSegU + 1);
      const d = c + 1;
      cIdx.push(a, b, d, a, d, c);
    }
  }
  const collarGeo = new THREE.BufferGeometry();
  collarGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
  collarGeo.setAttribute('color', new THREE.Float32BufferAttribute(cCol, 3));
  collarGeo.setIndex(cIdx);
  collarGeo.computeVertexNormals();

  const collarMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.74,
    metalness: 0.01,
    side: THREE.DoubleSide,
  });
  registerMaterial(collarMat, { color: '#ece4d7', metalness: 0.03, roughness: 0.68 });
  const collarMesh = new THREE.Mesh(collarGeo, collarMat);
  collarMesh.castShadow = true;
  collarMesh.receiveShadow = true;
  bustGroup.add(collarMesh);

  // Sculpted Anatomical Neck connecting collar cleanly to jaw
  const neckGeo = new THREE.CylinderGeometry(0.155, 0.190, 0.48, 28, 12);
  const nPos = neckGeo.attributes.position;
  const nCol = new Float32Array(nPos.count * 3);
  const cSkinLit = new THREE.Color('#ecd2b8');
  const cSkinShadow = new THREE.Color('#342117');
  for (let i = 0; i < nPos.count; i++) {
    const nx = nPos.getX(i);
    const ny = nPos.getY(i);
    const nz = nPos.getZ(i);
    const topFade = smoothstep(-0.14, 0.22, ny);
    const lit = Math.max(0.06, Math.min(1, 0.42 - nx * 1.65 + nz * 0.7 - topFade * 0.50));
    tmpC.copy(cSkinShadow).lerp(cSkinLit, lit);
    nCol[i * 3] = tmpC.r;
    nCol[i * 3 + 1] = tmpC.g;
    nCol[i * 3 + 2] = tmpC.b;
  }
  neckGeo.setAttribute('color', new THREE.BufferAttribute(nCol, 3));
  const neckMat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.72 });
  registerMaterial(neckMat, { color: '#e5ddd0', metalness: 0.03, roughness: 0.66 });
  const neckMesh = new THREE.Mesh(neckGeo, neckMat);
  neckMesh.position.set(-0.05, 0.02, -0.03);
  neckMesh.rotation.z = 0.07;
  neckMesh.castShadow = true;
  neckMesh.receiveShadow = true;
  bustGroup.add(neckMesh);

  group.add(bustGroup);

  /* -------- 3. Graceful Classical Head & Face (Slimmer Jaw, Almond Eyes) -------- */
  const headGroup = new THREE.Group();
  headGroup.position.set(-0.15, 0.34, 0.06);
  headGroup.rotation.set(0.04, -0.34, 0.04);

  const hSegU = 84;
  const hSegV = 84;
  const hPos = [];
  const hIdx = [];
  const hCol = [];

  const cBlush = new THREE.Color('#d89886');
  const cLip = new THREE.Color('#b6483c');
  const cMouthGap = new THREE.Color('#441611');
  const cBrow = new THREE.Color('#664834');

  for (let iv = 0; iv <= hSegV; iv++) {
    const theta = (iv / hSegV) * Math.PI;
    const ny = Math.cos(theta);
    const sinT = Math.sin(theta);

    for (let iu = 0; iu <= hSegU; iu++) {
      const phi = (iu / hSegU) * Math.PI * 2;
      const nx = Math.sin(phi) * sinT;
      const nz = Math.cos(phi) * sinT;

      // Slimmer graceful oval face with clean tapered jaw & chin
      const jawTaper = 1.0 - 0.34 * smoothstep(-0.04, -0.92, ny);
      let x = nx * 0.305 * jawTaper;
      let y = ny * 0.415;
      let z = nz * 0.335;

      if (nz > 0) {
        const chin = Math.exp(-((nx / 0.19) ** 2 + ((ny + 0.74) / 0.15) ** 2));
        z += 0.025 * chin * nz;

        const brow = Math.exp(-((nx / 0.42) ** 2 + ((ny - 0.18) / 0.085) ** 2));
        z += 0.016 * brow;

        const sockL = Math.exp(-(((nx - 0.31) / 0.16) ** 2 + ((ny - 0.06) / 0.095) ** 2));
        const sockR = Math.exp(-(((nx + 0.31) / 0.16) ** 2 + ((ny - 0.06) / 0.095) ** 2));
        z -= 0.045 * (sockL + sockR);

        const cheekL = Math.exp(-(((nx - 0.35) / 0.19) ** 2 + ((ny + 0.14) / 0.15) ** 2));
        const cheekR = Math.exp(-(((nx + 0.35) / 0.19) ** 2 + ((ny + 0.14) / 0.15) ** 2));
        z += 0.020 * (cheekL + cheekR);

        // Slender classical nose bridge & delicate tip
        const noseBridge = Math.exp(-((nx / 0.068) ** 2 + ((ny + 0.04) / 0.22) ** 2));
        const noseTip = Math.exp(-((nx / 0.078) ** 2 + ((ny + 0.16) / 0.065) ** 2));
        const nostrilL = Math.exp(-(((nx - 0.075) / 0.048) ** 2 + ((ny + 0.19) / 0.045) ** 2));
        const nostrilR = Math.exp(-(((nx + 0.075) / 0.048) ** 2 + ((ny + 0.19) / 0.045) ** 2));
        z += 0.056 * noseBridge + 0.032 * noseTip + 0.014 * (nostrilL + nostrilR);

        // Soft sculpted parted Vermeer lips
        const lipSpan = Math.exp(-((nx / 0.14) ** 2));
        const upLip = Math.exp(-(((ny + 0.325) / 0.038) ** 2)) * (1 - 0.2 * Math.exp(-((nx / 0.035) ** 2)));
        const gap = Math.exp(-(((ny + 0.360) / 0.022) ** 2));
        const lowLip = Math.exp(-(((ny + 0.394) / 0.044) ** 2));
        z += lipSpan * (0.022 * upLip - 0.019 * gap + 0.025 * lowLip);
      }

      if (nx > 0.72) {
        const earBase = Math.exp(-(((ny + 0.12) / 0.14) ** 2 + ((nz + 0.02) / 0.18) ** 2));
        x += 0.024 * earBase;
      }

      hPos.push(x, y, z);

      const lightTerm = Math.max(0.06, Math.min(1, 0.58 - nx * 0.42 + ny * 0.16 + nz * 0.38));
      tmpC.copy(cSkinShadow).lerp(cSkinLit, lightTerm);

      if (nz > 0.45) {
        const blushW = (
          Math.exp(-(((nx - 0.34) / 0.17) ** 2 + ((ny + 0.17) / 0.13) ** 2)) +
          Math.exp(-(((nx + 0.34) / 0.17) ** 2 + ((ny + 0.17) / 0.13) ** 2))
        ) * 0.36;
        tmpC.lerp(cBlush, Math.min(0.38, blushW));

        const lipMask = Math.exp(-((nx / 0.138) ** 2));
        const upLipC = Math.exp(-(((ny + 0.325) / 0.038) ** 2));
        const lowLipC = Math.exp(-(((ny + 0.394) / 0.044) ** 2));
        const gapC = Math.exp(-(((ny + 0.360) / 0.022) ** 2));
        tmpC.lerp(cLip, Math.min(0.88, lipMask * (upLipC + lowLipC) * 0.92));
        tmpC.lerp(cMouthGap, Math.min(0.92, lipMask * gapC * 0.95));

        const browL = Math.exp(-(((nx - 0.31) / 0.14) ** 2 + ((ny - 0.18) / 0.028) ** 2));
        const browR = Math.exp(-(((nx + 0.31) / 0.14) ** 2 + ((ny - 0.18) / 0.028) ** 2));
        tmpC.lerp(cBrow, Math.min(0.66, (browL + browR) * 0.68));
      }
      hCol.push(tmpC.r, tmpC.g, tmpC.b);
    }
  }
  for (let iv = 0; iv < hSegV; iv++) {
    for (let iu = 0; iu < hSegU; iu++) {
      const a = iv * (hSegU + 1) + iu;
      const b = a + 1;
      const c = a + (hSegU + 1);
      const d = c + 1;
      hIdx.push(a, c, d, a, d, b);
    }
  }
  const headGeo = new THREE.BufferGeometry();
  headGeo.setAttribute('position', new THREE.Float32BufferAttribute(hPos, 3));
  headGeo.setAttribute('color', new THREE.Float32BufferAttribute(hCol, 3));
  headGeo.setIndex(hIdx);
  headGeo.computeVertexNormals();

  const headMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.58,
    metalness: 0.01,
    clearcoat: 0.12,
    clearcoatRoughness: 0.45,
  });
  registerMaterial(headMat, { color: '#efe7da', metalness: 0.03, roughness: 0.64, clearcoat: 0 });
  const headMesh = new THREE.Mesh(headGeo, headMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  /* -------- Calm Almond 3D Eyes & Slim Dark Upper Lash Rim -------- */
  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: '#ded5c9',
    roughness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
  });
  const irisMat = new THREE.MeshPhysicalMaterial({
    color: '#3d2e22',
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  });
  const pupilMat = new THREE.MeshStandardMaterial({ color: '#110f0d', roughness: 0.15 });
  const catchMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const upperLashMat = new THREE.MeshStandardMaterial({ color: '#2a1d15', roughness: 0.72 });
  const lowerLidMat = new THREE.MeshStandardMaterial({ color: '#9e735e', roughness: 0.68 });

  registerMaterial(scleraMat,   { color: '#efe7da', metalness: 0.02, roughness: 0.62, clearcoat: 0 });
  registerMaterial(irisMat,     { color: '#d5cdc0', metalness: 0.02, roughness: 0.66, clearcoat: 0 });
  registerMaterial(pupilMat,    { color: '#c8c0b4', metalness: 0.02, roughness: 0.68 });
  registerMaterial(catchMat,    { color: '#efe7da', metalness: 0.02, roughness: 0.62 });
  registerMaterial(upperLashMat,{ color: '#d4ccc0', metalness: 0.02, roughness: 0.68 });
  registerMaterial(lowerLidMat, { color: '#e5ddd0', metalness: 0.02, roughness: 0.66 });

  const eyeConfigs = [
    { x: -0.094, y: 0.025, z: 0.278 },
    { x:  0.094, y: 0.025, z: 0.278 },
  ];

  for (const ec of eyeConfigs) {
    const eyePivot = new THREE.Group();
    eyePivot.position.set(ec.x, ec.y, ec.z);
    eyePivot.rotation.set(0.0, 0.28, 0.0);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.039, 18, 14), scleraMat);
    sclera.scale.set(1.06, 0.76, 0.88);
    eyePivot.add(sclera);

    const iris = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.011, 18), irisMat);
    iris.rotation.x = Math.PI * 0.5;
    iris.position.z = 0.030;
    eyePivot.add(iris);

    const pupil = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.012, 14), pupilMat);
    pupil.rotation.x = Math.PI * 0.5;
    pupil.position.z = 0.031;
    eyePivot.add(pupil);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 8), catchMat);
    glint.position.set(-0.007, 0.006, 0.037);
    eyePivot.add(glint);

    headGroup.add(eyePivot);

    // Slim dark-brown upper lash arc & soft lower eyelid rim (no puffy tubes)
    const upperCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ec.x - 0.042, ec.y - 0.001, ec.z + 0.014),
      new THREE.Vector3(ec.x,         ec.y + 0.016, ec.z + 0.037),
      new THREE.Vector3(ec.x + 0.042, ec.y - 0.001, ec.z + 0.014),
    ]);
    const lowerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ec.x - 0.040, ec.y - 0.005, ec.z + 0.014),
      new THREE.Vector3(ec.x,         ec.y - 0.017, ec.z + 0.035),
      new THREE.Vector3(ec.x + 0.040, ec.y - 0.005, ec.z + 0.014),
    ]);
    headGroup.add(new THREE.Mesh(new THREE.TubeGeometry(upperCurve, 12, 0.0055, 7, false), upperLashMat));
    headGroup.add(new THREE.Mesh(new THREE.TubeGeometry(lowerCurve, 12, 0.0045, 7, false), lowerLidMat));
  }

  /* -------- 4. Smooth Ultramarine Headband & Pleated Gold-Ochre Silk Turban -------- */
  const turbanGroup = new THREE.Group();

  const tSegU = 56;
  const tSegV = 28;
  const tPos = [];
  const tIdx = [];
  const tCol = [];
  const cBlueLit = new THREE.Color('#5688c7');
  const cBlueMid = new THREE.Color('#244e91');
  const cBlueDark = new THREE.Color('#12264d');

  for (let iv = 0; iv <= tSegV; iv++) {
    const tv = iv / tSegV; // 0 = top crown, 1 = forehead brim
    const theta = 0.08 + tv * 1.22;
    const ny = Math.cos(theta);
    const sinT = Math.sin(theta);
    for (let iu = 0; iu <= tSegU; iu++) {
      const phi = (iu / tSegU) * Math.PI * 2;
      const nx = Math.sin(phi) * sinT;
      const nz = Math.cos(phi) * sinT;
      // Subtle organic cloth folds hugging the forehead diagonally toward crown
      const fold = 0.010 * Math.sin(tv * 18.0 + nx * 3.5);
      const rx = 0.345 + fold;
      const ry = 0.448 + fold * 0.5;
      const rz = 0.382 + fold;
      const x = nx * rx;
      // Diagonal sweep: framing forehead cleanly and dipping gently toward ear/nape
      const y = 0.03 + ny * ry - nz * 0.015 - nx * 0.045;
      const z = 0.008 + nz * rz;
      tPos.push(x, y, z);

      const lit = Math.max(0.08, Math.min(1, 0.58 - nx * 0.42 + ny * 0.24 + nz * 0.26 + fold * 18));
      if (lit > 0.54) tmpC.copy(cBlueMid).lerp(cBlueLit, (lit - 0.54) / 0.46);
      else tmpC.copy(cBlueDark).lerp(cBlueMid, lit / 0.54);
      tCol.push(tmpC.r, tmpC.g, tmpC.b);
    }
  }
  for (let iv = 0; iv < tSegV; iv++) {
    for (let iu = 0; iu < tSegU; iu++) {
      const a = iv * (tSegU + 1) + iu;
      const b = a + 1;
      const c = a + (tSegU + 1);
      const d = c + 1;
      tIdx.push(a, c, d, a, d, b);
    }
  }
  const turbanCapGeo = new THREE.BufferGeometry();
  turbanCapGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
  turbanCapGeo.setAttribute('color', new THREE.Float32BufferAttribute(tCol, 3));
  turbanCapGeo.setIndex(tIdx);
  turbanCapGeo.computeVertexNormals();

  const turbanBlueMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.02,
  });
  registerMaterial(turbanBlueMat, { color: '#e2d9cb', metalness: 0.03, roughness: 0.68 });
  const turbanCap = new THREE.Mesh(turbanCapGeo, turbanBlueMat);
  turbanCap.castShadow = true;
  turbanCap.receiveShadow = true;
  turbanGroup.add(turbanCap);

  // Folded golden-ochre crown coils smoothly tucked behind the blue band
  const goldSilkMat = new THREE.MeshStandardMaterial({ color: '#dcc07b', roughness: 0.64, metalness: 0.04 });
  const goldSilkDarkMat = new THREE.MeshStandardMaterial({ color: '#9c7b3b', roughness: 0.72, metalness: 0.03 });
  registerMaterial(goldSilkMat,     { color: '#ece4d7', metalness: 0.03, roughness: 0.65 });
  registerMaterial(goldSilkDarkMat, { color: '#dfd6c8', metalness: 0.03, roughness: 0.68 });

  for (let ci = 0; ci < 7; ci++) {
    const cCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.10 + ci * 0.042, 0.36 + (ci % 2) * 0.025, 0.04 - ci * 0.042),
      new THREE.Vector3( 0.12 + ci * 0.022, 0.49 + Math.sin(ci * 1.2) * 0.035, -0.15 - ci * 0.02),
      new THREE.Vector3( 0.34 + (ci % 3) * 0.025, 0.33 - ci * 0.022, -0.23),
    ]);
    const coilGeo = new THREE.TubeGeometry(cCurve, 20, 0.052, 10, false);
    const cp = coilGeo.attributes.position;
    for (let vi = 0; vi < cp.count; vi++) {
      cp.setZ(vi, cp.getZ(vi) * 0.92);
    }
    coilGeo.computeVertexNormals();
    const coil = new THREE.Mesh(coilGeo, ci % 2 === 0 ? goldSilkMat : goldSilkDarkMat);
    coil.castShadow = true;
    coil.receiveShadow = true;
    turbanGroup.add(coil);
  }

  // Flat pleated cascading silk scarf ribbons falling behind her left ear & shoulder
  const scarfColors = ['#e3c984', '#c9a659', '#947435', '#2c5899', '#6e96bd'];
  for (let si = 0; si < 5; si++) {
    const sPts = [];
    const segs = 14;
    const xBase = 0.27 + si * 0.056;
    const zBase = -0.15 - si * 0.018;
    for (let k = 0; k <= segs; k++) {
      const f = k / segs;
      const sx = xBase + f * (0.24 + si * 0.035) + Math.sin(f * Math.PI * 2 + si) * 0.022;
      const sy = 0.34 - f * (1.30 - si * 0.05);
      const sz = zBase - f * 0.14 + Math.cos(f * Math.PI * 2.5 + si) * 0.016;
      sPts.push(new THREE.Vector3(sx, sy, sz));
    }
    const sCurve = new THREE.CatmullRomCurve3(sPts);
    const sTube = new THREE.TubeGeometry(sCurve, 28, 0.054 - si * 0.003, 10, false);
    const sp = sTube.attributes.position;
    for (let vi = 0; vi < sp.count; vi++) {
      sp.setZ(vi, sp.getZ(vi) * 0.52);
    }
    sTube.computeVertexNormals();
    const sMat = new THREE.MeshStandardMaterial({
      color: scarfColors[si],
      roughness: 0.68,
      metalness: 0.02,
    });
    registerMaterial(sMat, { color: '#e6ded0', metalness: 0.03, roughness: 0.68 });
    const sMesh = new THREE.Mesh(sTube, sMat);
    sMesh.castShadow = true;
    sMesh.receiveShadow = true;
    turbanGroup.add(sMesh);
  }

  headGroup.add(turbanGroup);

  /* -------- 5. Sculpted 3D Iridescent Baroque Teardrop Pearl Earring -------- */
  const pearlPts = [];
  const pSteps = 24;
  for (let i = 0; i <= pSteps; i++) {
    const t = i / pSteps;
    const y = (t - 0.46) * 0.168;
    const bulb = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const r = Math.max(0.0006, 0.058 * bulb * (1.12 - 0.42 * t));
    pearlPts.push(new THREE.Vector2(r, y));
  }
  const pearlGeo = new THREE.LatheGeometry(pearlPts, 36);
  const pearlMat = new THREE.MeshPhysicalMaterial({
    color: '#e3dcd0',
    roughness: 0.06,
    metalness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    iridescence: 0.90,
    iridescenceIOR: 1.35,
  });
  registerMaterial(pearlMat, { color: '#f2eadc', metalness: 0.03, roughness: 0.58, clearcoat: 0 });

  const pearlPivot = new THREE.Group();
  pearlPivot.position.set(0.302, -0.195, -0.005);
  pearlPivot.rotation.set(-0.04, 0.34, -0.04);

  const pearlMesh = new THREE.Mesh(pearlGeo, pearlMat);
  pearlMesh.castShadow = true;
  pearlMesh.receiveShadow = true;
  pearlPivot.add(pearlMesh);

  const hookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.084, 0),
    new THREE.Vector3(0.003, 0.112, 0.002),
    new THREE.Vector3(0.006, 0.128, -0.020),
  ]);
  const hookMat = new THREE.MeshStandardMaterial({ color: '#d4cec4', metalness: 0.88, roughness: 0.25 });
  registerMaterial(hookMat, { color: '#e2dacc', metalness: 0.03, roughness: 0.64 });
  const hookMesh = new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 12, 0.0045, 8, false), hookMat);
  hookMesh.castShadow = true;
  pearlPivot.add(hookMesh);

  headGroup.add(pearlPivot);
  group.add(headGroup);

  const update = (t) => {
    pearlPivot.rotation.z = -0.04 + Math.sin(t * 1.15) * 0.025;
    pearlPivot.rotation.x = -0.04 + Math.cos(t * 0.9) * 0.015;
  };

  return { group, update };
}
