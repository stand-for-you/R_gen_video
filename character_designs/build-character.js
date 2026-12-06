/**
 * Procedural 3D Cel-Shaded Character Builder (Three.js)
 * Exact proportion, face, hair, and leg match to charter(1).png / charter_1_design.jpg
 * Compatible with video_gen-3D-POV-plugin & video_gen-scroll-kaos-plugin
 */

export function createBlushTexture(THREE, hex) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size * 0.45);
  grad.addColorStop(0, hex + 'cc');
  grad.addColorStop(0.75, hex + '88');
  grad.addColorStop(1, hex + '00');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(size / 2, size / 2, size * 0.44, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#b8504666';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(size / 2 + i * 14 - 7, size / 2 + 10);
    ctx.lineTo(size / 2 + i * 14 + 7, size / 2 - 10);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftCelMaterial(THREE, colorHex, shadowHex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uShadowColor: { value: new THREE.Color(shadowHex) },
      uLightDir: { value: new THREE.Vector3(0.4, 0.72, 0.56).normalize() },
    },
    vertexShader: `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uShadowColor;
      uniform vec3 uLightDir;
      varying vec3 vNormal;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 L = normalize(uLightDir);
        float ndl = dot(N, L);
        float band = smoothstep(-0.24, 0.28, ndl);
        float highlight = smoothstep(0.72, 0.96, ndl) * 0.05;
        vec3 col = mix(uShadowColor, uColor, band) + vec3(highlight);
        float bounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0) * 0.03;
        col += uColor * bounce;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function tagPart(mesh, objectId, noNormalOutline = false) {
  mesh.userData.objectId = objectId;
  mesh.userData.noNormalOutline = noNormalOutline;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeTubeSeam(THREE, points, radius = 0.0035, colorHex = '#1c1412') {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, 16, radius, 6, false);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex) });
  const m = new THREE.Mesh(geo, mat);
  m.userData.noOutline = true;
  return m;
}

function buildHandMesh(THREE, spec, isLeft = true, baseObjId = 30) {
  const p = spec.palette;
  const skinMat = createSoftCelMaterial(THREE, p.skin, p.skinShadow);
  const hand = new THREE.Group();
  const s = isLeft ? 1 : -1;

  const palmGeo = new THREE.SphereGeometry(0.038, 18, 16);
  palmGeo.scale(0.74, 1.05, 0.86);
  hand.add(tagPart(new THREE.Mesh(palmGeo, skinMat), baseObjId));

  const thumbGeo = new THREE.CapsuleGeometry(0.011, 0.032, 6, 12);
  const thumb = new THREE.Mesh(thumbGeo, skinMat);
  thumb.position.set(-s * 0.022, -0.012, 0.032);
  thumb.rotation.x = 0.45;
  thumb.rotation.z = s * 0.55;
  hand.add(tagPart(thumb, baseObjId + 1));

  const fingerOffsets = [
    { x: -s * 0.01, z: 0.023, len: 0.04 },
    { x: -s * 0.003, z: 0.008, len: 0.047 },
    { x: s * 0.003, z: -0.008, len: 0.043 },
    { x: s * 0.01, z: -0.022, len: 0.033 },
  ];
  fingerOffsets.forEach((fo, i) => {
    const fGeo = new THREE.CapsuleGeometry(0.0095, fo.len, 6, 10);
    const f = new THREE.Mesh(fGeo, skinMat);
    f.position.set(fo.x, -0.048 - fo.len * 0.28, fo.z);
    f.rotation.z = -s * 0.1;
    f.rotation.x = (1.5 - i) * 0.05;
    hand.add(tagPart(f, baseObjId + 2 + i));
  });

  return hand;
}

/**
 * Hair cap with crisp 5-wave scalloped bangs along forehead (flush to scalp)
 */
function buildSculptedHairGeometry(THREE) {
  const geo = new THREE.SphereGeometry(0.214, 72, 44, 0, Math.PI * 2, 0, Math.PI * 0.72);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const jawTaper = y < 0 ? 1.0 + y * 0.24 : 1.0;
    x *= 0.96 * jawTaper;
    z *= 0.94 * (y < 0 ? 1.0 + y * 0.18 : 1.0);
    y *= 1.02;

    const angle = Math.atan2(x, z);
    const frontFactor = Math.max(0, Math.cos(angle));
    const sideFactor = Math.pow(Math.sin(angle), 2);
    const backFactor = Math.max(0, -Math.cos(angle));

    // Distinct 5 scalloped U-lobes across forehead matching charter(1).png
    const scallop = Math.abs(angle) < 1.05
      ? -0.045 * Math.pow(Math.abs(Math.cos(angle * 4.8)), 0.75) * frontFactor
      : 0.0;

    const targetMinY =
      0.132 * frontFactor +
      0.045 * sideFactor +
      -0.105 * backFactor +
      scallop;

    if (y < targetMinY) {
      y = targetMinY;
      const horizR = Math.hypot(x, z);
      const targetR = Math.sqrt(Math.max(0.001, 0.210 * 0.210 - (y / 1.02) * (y / 1.02)));
      if (horizR > targetR) {
        const s = targetR / horizR;
        x *= s;
        z *= s;
      }
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildHead(THREE, spec, expression = 'neutral', withHair = true, blushTex = null) {
  const p = spec.palette;
  const skinMat = createSoftCelMaterial(THREE, p.skin, p.skinShadow);
  const hairMat = createSoftCelMaterial(THREE, p.hair, '#362118');
  const headGroup = new THREE.Group();

  // Rounder, slightly smaller friendly head matching charter(1).png
  const headGeo = new THREE.SphereGeometry(0.202, 44, 34);
  const pos = headGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const jawTaper = y < 0 ? 1.0 + y * 0.26 : 1.0;
    x *= 0.94 * jawTaper;
    z *= 0.92 * (y < 0 ? 1.0 + y * 0.18 : 1.0);
    y *= 1.03;
    pos.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  headGroup.add(tagPart(new THREE.Mesh(headGeo, skinMat), 10));

  // Rounded ears (positioned cleanly at eye-nose level)
  const earGeo = new THREE.SphereGeometry(0.048, 20, 16);
  earGeo.scale(0.62, 1.05, 0.5);
  [-1, 1].forEach((side, idx) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.192, -0.005, -0.01);
    headGroup.add(tagPart(ear, 11 + idx));
  });

  if (withHair) {
    const hairGeo = buildSculptedHairGeometry(THREE);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.set(0, 0.006, -0.003);
    headGroup.add(tagPart(hair, 15));
  }

  // Soft oval cheek blushes
  if (blushTex) {
    const bMat = new THREE.MeshBasicMaterial({ map: blushTex, transparent: true, depthWrite: false });
    [-1, 1].forEach((side) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.044), bMat);
      b.position.set(side * 0.104, -0.046, 0.164);
      b.rotation.y = side * 0.56;
      b.rotation.x = 0.08;
      b.userData.noOutline = true;
      headGroup.add(b);
    });
  }

  // Subtle flesh nose (noNormalOutline=true so front view has NO black ring, while 3/4 & side profile still silhouette!)
  const noseGeo = new THREE.SphereGeometry(0.019, 18, 16);
  noseGeo.scale(0.95, 1.02, 1.32);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, -0.02, 0.192);
  headGroup.add(tagPart(nose, 10, true));

  // Large friendly eyes with big warm brown iris & crisp specular dot
  [-1, 1].forEach((side) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.066, 0.018, 0.175);
    eyeGroup.rotation.y = side * 0.34;

    const border = new THREE.Mesh(
      new THREE.CircleGeometry(0.041, 28),
      new THREE.MeshBasicMaterial({ color: '#3b241d' })
    );
    border.scale.set(0.96, 1.02, 1);
    border.userData.noOutline = true;
    eyeGroup.add(border);

    const sclera = new THREE.Mesh(
      new THREE.CircleGeometry(0.038, 28),
      new THREE.MeshBasicMaterial({ color: p.eyeWhite })
    );
    sclera.scale.set(0.96, 1.02, 1);
    sclera.position.z = 0.002;
    sclera.userData.noOutline = true;
    eyeGroup.add(sclera);

    const irisScale = expression === 'scared' || expression === 'uncanny_wide_smile' ? 0.58 : 1.0;
    const iris = new THREE.Mesh(
      new THREE.CircleGeometry(0.0295 * irisScale, 24),
      new THREE.MeshBasicMaterial({ color: '#5c2e1c' })
    );
    iris.position.z = 0.004;
    iris.userData.noOutline = true;
    eyeGroup.add(iris);

    const pupil = new THREE.Mesh(
      new THREE.CircleGeometry(0.0145 * irisScale, 20),
      new THREE.MeshBasicMaterial({ color: p.eyePupil })
    );
    pupil.position.z = 0.006;
    pupil.userData.noOutline = true;
    eyeGroup.add(pupil);

    const spec = new THREE.Mesh(
      new THREE.CircleGeometry(0.0065, 14),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    spec.position.set(0.0085, 0.0095, 0.008);
    spec.userData.noOutline = true;
    eyeGroup.add(spec);

    headGroup.add(eyeGroup);

    // Smooth curved eyebrows
    const browPts = [
      new THREE.Vector3(-0.03, -0.006, 0),
      new THREE.Vector3(0, 0.006, 0.004),
      new THREE.Vector3(0.03, -0.005, 0),
    ];
    const browCurve = new THREE.CatmullRomCurve3(browPts);
    const browGeo = new THREE.TubeGeometry(browCurve, 14, 0.010, 8, false);
    const brow = new THREE.Mesh(browGeo, hairMat);
    if (expression === 'scared') {
      brow.position.set(side * 0.068, 0.082, 0.172);
      brow.rotation.z = -side * 0.34;
    } else if (expression === 'uncanny_wide_smile') {
      brow.position.set(side * 0.068, 0.092, 0.168);
      brow.rotation.z = -side * 0.08;
    } else {
      brow.position.set(side * 0.068, 0.074, 0.174);
      brow.rotation.z = -side * 0.06;
    }
    brow.rotation.y = side * 0.32;
    headGroup.add(tagPart(brow, 16, true));
  });

  // Mouths
  if (expression === 'scared') {
    const mBg = new THREE.Mesh(
      new THREE.CircleGeometry(0.028, 20),
      new THREE.MeshBasicMaterial({ color: '#451815' })
    );
    mBg.scale.set(1.18, 0.78, 1);
    mBg.position.set(0, -0.088, 0.174);
    mBg.userData.noOutline = true;
    headGroup.add(mBg);

    const tongue = new THREE.Mesh(
      new THREE.CircleGeometry(0.014, 16),
      new THREE.MeshBasicMaterial({ color: '#cf5a5a' })
    );
    tongue.position.set(0, -0.096, 0.176);
    tongue.userData.noOutline = true;
    headGroup.add(tongue);
  } else if (expression === 'uncanny_wide_smile') {
    const smileW = new THREE.Mesh(
      new THREE.CircleGeometry(0.074, 28, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: p.outline })
    );
    smileW.scale.set(1.32, 0.88, 1);
    smileW.position.set(0, -0.052, 0.173);
    smileW.userData.noOutline = true;
    headGroup.add(smileW);

    const teeth = new THREE.Mesh(
      new THREE.CircleGeometry(0.066, 28, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    teeth.scale.set(1.3, 0.8, 1);
    teeth.position.set(0, -0.055, 0.176);
    teeth.userData.noOutline = true;
    headGroup.add(teeth);

    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.08, -0.078, 0.178),
      new THREE.Vector3(0, -0.088, 0.183),
      new THREE.Vector3(0.08, -0.078, 0.178),
    ], 0.002, p.outline));
    [-0.044, -0.022, 0, 0.022, 0.044].forEach((tx) => {
      headGroup.add(makeTubeSeam(THREE, [
        new THREE.Vector3(tx, -0.057, 0.18),
        new THREE.Vector3(tx, -0.102, 0.178),
      ], 0.0016, p.outline));
    });
  } else {
    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.028, -0.064, 0.178),
      new THREE.Vector3(0, -0.071, 0.186),
      new THREE.Vector3(0.028, -0.064, 0.178),
    ], 0.0032, p.outline));
  }

  return headGroup;
}

export function buildCharacter(THREE, spec, expression = 'neutral', blushTex = null) {
  const p = spec.palette;
  const skinMat = createSoftCelMaterial(THREE, p.skin, p.skinShadow);
  const hoodieMat = createSoftCelMaterial(THREE, p.hoodie, p.hoodieShadow);
  const shirtMat = createSoftCelMaterial(THREE, p.undershirt, '#d4d4d4');
  const jeansMat = createSoftCelMaterial(THREE, p.jeans, p.jeansShadow);
  const shoeMat = createSoftCelMaterial(THREE, p.sneakers, '#dadada');
  const soleMat = createSoftCelMaterial(THREE, '#e8e8e8', '#c8c8c8');
  const root = new THREE.Group();

  // Taller slimmer proportions (~1.82 tall matching charter(1).png!)
  // Head centered at y = 1.54
  const head = buildHead(THREE, spec, expression, true, blushTex);
  head.position.set(0, 1.54, 0);
  root.add(head);

  // Neck
  const neckGeo = new THREE.CylinderGeometry(0.056, 0.066, 0.12, 24);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, 1.32, 0);
  root.add(tagPart(neck, 20));

  // White undershirt collar
  const collarGeo = new THREE.TorusGeometry(0.078, 0.016, 12, 24);
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, shirtMat);
  collar.position.set(0, 1.28, 0.015);
  root.add(tagPart(collar, 21));

  // Slim sculpted hoodie torso (y = 0.78 .. 1.27)
  const torsoPts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.165, 0.0),
    new THREE.Vector2(0.175, 0.08),
    new THREE.Vector2(0.168, 0.25),
    new THREE.Vector2(0.155, 0.41),
    new THREE.Vector2(0.112, 0.47),
    new THREE.Vector2(0.07, 0.49),
    new THREE.Vector2(0.001, 0.49),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 32);
  torsoGeo.scale(1.04, 1.0, 0.68);
  const torso = new THREE.Mesh(torsoGeo, hoodieMat);
  torso.position.set(0, 0.78, 0);
  root.add(tagPart(torso, 22));

  // Ribbed hoodie waistband cuff
  const hemGeo = new THREE.CylinderGeometry(0.17, 0.168, 0.058, 32);
  hemGeo.scale(1.04, 1.0, 0.7);
  const hem = new THREE.Mesh(hemGeo, hoodieMat);
  hem.position.set(0, 0.795, 0);
  root.add(tagPart(hem, 23));

  // Collar hood ring & back hood pouch
  const hoodCollarGeo = new THREE.TorusGeometry(0.106, 0.028, 14, 28);
  hoodCollarGeo.rotateX(Math.PI / 2 + 0.14);
  const hoodCollar = new THREE.Mesh(hoodCollarGeo, hoodieMat);
  hoodCollar.position.set(0, 1.265, -0.015);
  root.add(tagPart(hoodCollar, 24));

  const hoodBackGeo = new THREE.SphereGeometry(0.132, 24, 20);
  hoodBackGeo.scale(1.04, 0.78, 0.88);
  const hoodBack = new THREE.Mesh(hoodBackGeo, hoodieMat);
  hoodBack.position.set(0, 1.205, -0.112);
  hoodBack.rotation.x = 0.22;
  root.add(tagPart(hoodBack, 24));

  // White drawstrings
  [-1, 1].forEach((side, idx) => {
    const dsCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.032, 1.255, 0.095),
      new THREE.Vector3(side * 0.036, 1.17, 0.12),
      new THREE.Vector3(side * 0.038, 1.075, 0.122),
    ]);
    const ds = new THREE.Mesh(new THREE.TubeGeometry(dsCurve, 14, 0.0078, 8, false), shirtMat);
    root.add(tagPart(ds, 25 + idx));
  });

  // Smooth sloped shoulders & relaxed A-pose sleeves (shared objectId=22 with torso for seamless shoulder!)
  [-1, 1].forEach((side, idx) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.145, 1.215, 0);
    armGroup.rotation.z = side * 0.24;

    const sleeveGeo = new THREE.CapsuleGeometry(0.047, 0.39, 10, 20);
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    sleeve.position.set(0, -0.215, 0);
    armGroup.add(tagPart(sleeve, 22));

    const cuffGeo = new THREE.CylinderGeometry(0.043, 0.04, 0.045, 20);
    const cuff = new THREE.Mesh(cuffGeo, hoodieMat);
    cuff.position.set(0, -0.435, 0);
    armGroup.add(tagPart(cuff, 29 + idx));

    const hand = buildHandMesh(THREE, spec, side < 0, 30 + idx * 8);
    hand.position.set(0, -0.48, 0);
    hand.rotation.y = side * 0.45;
    armGroup.add(hand);

    root.add(armGroup);
  });

  // Long slim jeans matching charter(1).png (~45% of total height!)
  // Pelvis smoothly tapers into the legs with shared objectId=50
  const pelvisGeo = new THREE.CylinderGeometry(0.156, 0.144, 0.14, 28);
  pelvisGeo.scale(1.0, 1.0, 0.54);
  const pelvis = new THREE.Mesh(pelvisGeo, jeansMat);
  pelvis.position.set(0, 0.72, 0);
  root.add(tagPart(pelvis, 50));

  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(0, 0.765, 0.086),
    new THREE.Vector3(0, 0.655, 0.082),
  ], 0.003, p.outline));

  [-1, 1].forEach((side, idx) => {
    // Front pocket seam
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.142, 0.75, 0.038),
      new THREE.Vector3(side * 0.11, 0.71, 0.075),
      new THREE.Vector3(side * 0.072, 0.765, 0.082),
    ], 0.0028, p.outline));

    // Back patch pocket seam
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.032, 0.745, -0.08),
      new THREE.Vector3(side * 0.105, 0.745, -0.073),
      new THREE.Vector3(side * 0.10, 0.66, -0.072),
      new THREE.Vector3(side * 0.068, 0.642, -0.076),
      new THREE.Vector3(side * 0.032, 0.66, -0.078),
      new THREE.Vector3(side * 0.032, 0.745, -0.08),
    ], 0.0026, p.outline));

    // Long slim leg (y = 0.095 .. 0.72)
    const legGeo = new THREE.CylinderGeometry(0.068, 0.055, 0.63, 24);
    const leg = new THREE.Mesh(legGeo, jeansMat);
    leg.position.set(side * 0.078, 0.40, 0);
    root.add(tagPart(leg, 50));

    // Rolled denim cuff hem
    const cuffGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.042, 24);
    const cuff = new THREE.Mesh(cuffGeo, jeansMat);
    cuff.position.set(side * 0.078, 0.082, 0);
    root.add(tagPart(cuff, 53 + idx));

    // Low-top white sneaker with clear midsole & laces
    const shoeUpperGeo = new THREE.CapsuleGeometry(0.044, 0.102, 10, 18);
    shoeUpperGeo.rotateX(Math.PI / 2);
    shoeUpperGeo.scale(1.0, 0.7, 1.0);
    const shoe = new THREE.Mesh(shoeUpperGeo, shoeMat);
    shoe.position.set(side * 0.078, 0.032, 0.038);
    root.add(tagPart(shoe, 55 + idx));

    const soleGeo = new THREE.CapsuleGeometry(0.047, 0.106, 10, 18);
    soleGeo.rotateX(Math.PI / 2);
    soleGeo.scale(1.0, 0.26, 1.0);
    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.set(side * 0.078, 0.008, 0.038);
    root.add(tagPart(sole, 57 + idx));

    [0.025, 0.042, 0.058].forEach((lz) => {
      root.add(makeTubeSeam(THREE, [
        new THREE.Vector3(side * 0.078 - 0.02, 0.056, lz),
        new THREE.Vector3(side * 0.078 + 0.02, 0.056, lz),
      ], 0.0028, p.outline));
    });
  });

  return root;
}

export function buildPOVHands(THREE, spec) {
  const p = spec.palette;
  const hoodieMat = createSoftCelMaterial(THREE, p.hoodie, p.hoodieShadow);
  const povGroup = new THREE.Group();

  [-1, 1].forEach((side, idx) => {
    const handArm = new THREE.Group();
    handArm.position.set(side * 0.36, -0.26, 0);
    handArm.rotation.z = -side * 0.62;
    handArm.rotation.x = -0.28;

    const sleeveGeo = new THREE.CylinderGeometry(0.074, 0.098, 0.50, 20);
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    sleeve.position.set(0, -0.16, 0);
    handArm.add(tagPart(sleeve, 70 + idx));

    const cuffGeo = new THREE.CylinderGeometry(0.07, 0.076, 0.048, 20);
    const cuff = new THREE.Mesh(cuffGeo, hoodieMat);
    cuff.position.set(0, 0.078, 0);
    handArm.add(tagPart(cuff, 72 + idx));

    const hand = buildHandMesh(THREE, spec, side < 0, 80 + idx * 8);
    hand.scale.setScalar(1.52);
    hand.rotation.y = side * 1.35;
    hand.rotation.z = Math.PI;
    hand.position.set(0, 0.145, 0);
    handArm.add(hand);

    povGroup.add(handArm);
  });

  return povGroup;
}
