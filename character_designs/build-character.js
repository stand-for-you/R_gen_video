/**
 * Procedural 3D Cel-Shaded Character Builder (Three.js)
 * High-precision match to charter(1).png / charter_1_design.jpg
 * Compatible with video_gen-3D-POV-plugin & video_gen-scroll-kaos-plugin
 */

export function createBlushTexture(THREE, hex) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size * 0.45);
  grad.addColorStop(0, hex + 'dd');
  grad.addColorStop(0.7, hex + '99');
  grad.addColorStop(1, hex + '00');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(size / 2, size / 2, size * 0.44, size * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#b8504670';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(size / 2 + i * 13 - 6, size / 2 + 8);
    ctx.lineTo(size / 2 + i * 13 + 6, size / 2 - 8);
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
      uLightDir: { value: new THREE.Vector3(0.38, 0.72, 0.58).normalize() },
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
        float band = smoothstep(-0.28, 0.34, ndl);
        float highlight = smoothstep(0.74, 0.98, ndl) * 0.04;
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

function makeTubeSeam(THREE, points, radius = 0.003, colorHex = '#1c1412') {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, 18, radius, 6, false);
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

  const palmGeo = new THREE.SphereGeometry(0.036, 18, 16);
  palmGeo.scale(0.74, 1.05, 0.85);
  hand.add(tagPart(new THREE.Mesh(palmGeo, skinMat), baseObjId));

  const thumbGeo = new THREE.CapsuleGeometry(0.0105, 0.03, 6, 12);
  const thumb = new THREE.Mesh(thumbGeo, skinMat);
  thumb.position.set(-s * 0.02, -0.01, 0.03);
  thumb.rotation.x = 0.45;
  thumb.rotation.z = s * 0.55;
  hand.add(tagPart(thumb, baseObjId + 1));

  const fingerOffsets = [
    { x: -s * 0.009, z: 0.022, len: 0.038 },
    { x: -s * 0.003, z: 0.007, len: 0.045 },
    { x: s * 0.003, z: -0.007, len: 0.041 },
    { x: s * 0.009, z: -0.021, len: 0.032 },
  ];
  fingerOffsets.forEach((fo, i) => {
    const fGeo = new THREE.CapsuleGeometry(0.009, fo.len, 6, 10);
    const f = new THREE.Mesh(fGeo, skinMat);
    f.position.set(fo.x, -0.045 - fo.len * 0.28, fo.z);
    f.rotation.z = -s * 0.1;
    f.rotation.x = (1.5 - i) * 0.05;
    hand.add(tagPart(f, baseObjId + 2 + i));
  });

  return hand;
}

/**
 * Hair cap matching charter(1).png: full volume framing the temples down to ear tops + 6 smooth U-scalloped bangs
 */
function buildSculptedHairGeometry(THREE) {
  const geo = new THREE.SphereGeometry(0.214, 84, 52, 0, Math.PI * 2, 0, Math.PI * 0.78);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const jawTaper = y < 0 ? 1.0 + y * 0.14 : 1.0;
    x *= 0.98 * jawTaper;
    z *= 0.96 * (y < 0 ? 1.0 + y * 0.12 : 1.0);
    y *= 1.04;

    const angle = Math.atan2(x, z);
    const frontFactor = Math.max(0, Math.cos(angle));
    const sideFactor = Math.pow(Math.sin(angle), 2);
    const backFactor = Math.max(0, -Math.cos(angle));

    // 6 clean downward rounded bangs across forehead reaching down near brows
    const inFront = Math.abs(angle) < 1.18;
    const scallop = inFront
      ? -0.044 * Math.pow(Math.abs(Math.cos(angle * 5.2)), 0.72) * frontFactor
      : 0.0;

    // Hair wraps cleanly down to top of ears on temples/sides (0.015) and nape in back (-0.098)
    const targetMinY =
      0.118 * frontFactor +
      0.012 * sideFactor +
      -0.098 * backFactor +
      scallop;

    if (y < targetMinY) {
      y = targetMinY;
      // Keep natural outer hair thickness flush against scalp without pinching inward
      const horizR = Math.hypot(x, z);
      const maxR = Math.sqrt(Math.max(0.001, 0.205 * 0.205 - (y / 1.04) * (y / 1.04) * 0.75));
      if (horizR > maxR) {
        const s = maxR / horizR;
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

  // Friendly rounded head with broad soft cheeks & smooth U-jaw matching charter(1).png
  const headGeo = new THREE.SphereGeometry(0.198, 48, 36);
  const pos = headGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const jawTaper = y < 0 ? 1.0 + y * 0.14 : 1.0;
    x *= 0.96 * jawTaper;
    z *= 0.94 * (y < 0 ? 1.0 + y * 0.12 : 1.0);
    y *= 1.02;
    pos.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  headGroup.add(tagPart(new THREE.Mesh(headGeo, skinMat), 10));

  // Rounded ears sitting cleanly at eye-to-nose level
  const earGeo = new THREE.SphereGeometry(0.044, 20, 16);
  earGeo.scale(0.62, 1.06, 0.48);
  [-1, 1].forEach((side, idx) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.19, -0.008, -0.008);
    headGroup.add(tagPart(ear, 11 + idx));
  });

  if (withHair) {
    const hairGeo = buildSculptedHairGeometry(THREE);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.set(0, 0.006, -0.003);
    headGroup.add(tagPart(hair, 15));
  }

  // Soft rosy cheek blushes beneath outer eye corners
  if (blushTex) {
    const bMat = new THREE.MeshBasicMaterial({ map: blushTex, transparent: true, depthWrite: false });
    [-1, 1].forEach((side) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.062, 0.038), bMat);
      b.position.set(side * 0.102, -0.046, 0.162);
      b.rotation.y = side * 0.48;
      b.rotation.x = 0.08;
      b.userData.noOutline = true;
      headGroup.add(b);
    });
  }

  // Gentle button nose (subtle soft shadow from front, rounded tip in profile)
  const noseGeo = new THREE.SphereGeometry(0.017, 18, 16);
  noseGeo.scale(0.86, 0.92, 1.12);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, -0.02, 0.186);
  headGroup.add(tagPart(nose, 10, true));

  // Large warm friendly eyes (~1 eye-width apart, upper-left white dot)
  [-1, 1].forEach((side) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.068, 0.012, 0.175);
    eyeGroup.rotation.y = side * 0.22;

    const border = new THREE.Mesh(
      new THREE.CircleGeometry(0.042, 28),
      new THREE.MeshBasicMaterial({ color: '#38211a' })
    );
    border.scale.set(0.98, 1.02, 1);
    border.userData.noOutline = true;
    eyeGroup.add(border);

    const sclera = new THREE.Mesh(
      new THREE.CircleGeometry(0.0402, 28),
      new THREE.MeshBasicMaterial({ color: p.eyeWhite })
    );
    sclera.scale.set(0.98, 1.02, 1);
    sclera.position.z = 0.002;
    sclera.userData.noOutline = true;
    eyeGroup.add(sclera);

    const irisScale = expression === 'scared' || expression === 'uncanny_wide_smile' ? 0.54 : 1.0;
    const iris = new THREE.Mesh(
      new THREE.CircleGeometry(0.0305 * irisScale, 24),
      new THREE.MeshBasicMaterial({ color: '#542617' })
    );
    iris.position.z = 0.004;
    iris.userData.noOutline = true;
    eyeGroup.add(iris);

    const pupil = new THREE.Mesh(
      new THREE.CircleGeometry(0.0155 * irisScale, 20),
      new THREE.MeshBasicMaterial({ color: '#170e0b' })
    );
    pupil.position.z = 0.006;
    pupil.userData.noOutline = true;
    eyeGroup.add(pupil);

    const spec = new THREE.Mesh(
      new THREE.CircleGeometry(0.0068, 14),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    spec.position.set(-0.007, 0.0095, 0.008);
    spec.userData.noOutline = true;
    eyeGroup.add(spec);

    headGroup.add(eyeGroup);

    // Smooth thick dark-brown arched eyebrows framing each eye
    const browPts = [
      new THREE.Vector3(-0.034, -0.006, 0),
      new THREE.Vector3(0, 0.006, 0.004),
      new THREE.Vector3(0.034, -0.005, 0),
    ];
    const browCurve = new THREE.CatmullRomCurve3(browPts);
    const browGeo = new THREE.TubeGeometry(browCurve, 16, 0.0108, 8, false);
    const brow = new THREE.Mesh(browGeo, hairMat);
    if (expression === 'scared') {
      brow.position.set(side * 0.068, 0.072, 0.172);
      brow.rotation.z = -side * 0.34;
    } else if (expression === 'uncanny_wide_smile') {
      brow.position.set(side * 0.068, 0.082, 0.168);
      brow.rotation.z = -side * 0.08;
    } else {
      brow.position.set(side * 0.068, 0.066, 0.174);
      brow.rotation.z = -side * 0.05;
    }
    brow.rotation.y = side * 0.24;
    headGroup.add(tagPart(brow, 16, true));
  });

  // Mouths
  if (expression === 'scared') {
    const mBg = new THREE.Mesh(
      new THREE.CircleGeometry(0.028, 20),
      new THREE.MeshBasicMaterial({ color: '#451815' })
    );
    mBg.scale.set(1.22, 0.78, 1);
    mBg.position.set(0, -0.086, 0.174);
    mBg.userData.noOutline = true;
    headGroup.add(mBg);

    const tongue = new THREE.Mesh(
      new THREE.CircleGeometry(0.014, 16),
      new THREE.MeshBasicMaterial({ color: '#cf5a5a' })
    );
    tongue.position.set(0, -0.094, 0.176);
    tongue.userData.noOutline = true;
    headGroup.add(tongue);
  } else if (expression === 'uncanny_wide_smile') {
    const smileW = new THREE.Mesh(
      new THREE.CircleGeometry(0.076, 28, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: p.outline })
    );
    smileW.scale.set(1.32, 0.88, 1);
    smileW.position.set(0, -0.052, 0.173);
    smileW.userData.noOutline = true;
    headGroup.add(smileW);

    const teeth = new THREE.Mesh(
      new THREE.CircleGeometry(0.068, 28, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    teeth.scale.set(1.3, 0.8, 1);
    teeth.position.set(0, -0.055, 0.176);
    teeth.userData.noOutline = true;
    headGroup.add(teeth);

    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.082, -0.078, 0.178),
      new THREE.Vector3(0, -0.088, 0.183),
      new THREE.Vector3(0.082, -0.078, 0.178),
    ], 0.002, p.outline));
    [-0.044, -0.022, 0, 0.022, 0.044].forEach((tx) => {
      headGroup.add(makeTubeSeam(THREE, [
        new THREE.Vector3(tx, -0.058, 0.18),
        new THREE.Vector3(tx, -0.102, 0.178),
      ], 0.0015, p.outline));
    });
  } else {
    // Gentle slightly wider calm smile matching charter(1).png
    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.032, -0.068, 0.176),
      new THREE.Vector3(0, -0.074, 0.184),
      new THREE.Vector3(0.032, -0.068, 0.176),
    ], 0.0028, p.outline));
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

  // Head
  const head = buildHead(THREE, spec, expression, true, blushTex);
  head.position.set(0, 1.54, 0);
  root.add(head);

  // Neck
  const neckGeo = new THREE.CylinderGeometry(0.056, 0.066, 0.13, 24);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, 1.32, 0);
  root.add(tagPart(neck, 20));

  // White undershirt collar peeking at V center
  const collarGeo = new THREE.TorusGeometry(0.074, 0.015, 12, 24);
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, shirtMat);
  collar.position.set(0, 1.285, 0.015);
  root.add(tagPart(collar, 21));

  // Organic relaxed hoodie torso (gently curved silhouette, rounded ribbed waistband)
  const torsoPts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.148, 0.0),
    new THREE.Vector2(0.162, 0.04),
    new THREE.Vector2(0.172, 0.14),
    new THREE.Vector2(0.164, 0.29),
    new THREE.Vector2(0.144, 0.42),
    new THREE.Vector2(0.102, 0.48),
    new THREE.Vector2(0.068, 0.50),
    new THREE.Vector2(0.001, 0.50),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 36);
  torsoGeo.scale(1.04, 1.0, 0.7);
  const torso = new THREE.Mesh(torsoGeo, hoodieMat);
  torso.position.set(0, 0.77, 0);
  root.add(tagPart(torso, 22));

  // Soft curved ribbed waistband seam (tube line instead of hard boxy cylinder seam!)
  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(-0.156, 0.822, 0.025),
    new THREE.Vector3(-0.085, 0.812, 0.105),
    new THREE.Vector3(0.0, 0.81, 0.118),
    new THREE.Vector3(0.085, 0.812, 0.105),
    new THREE.Vector3(0.156, 0.822, 0.025),
  ], 0.0026, p.outline));
  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(-0.156, 0.822, -0.025),
    new THREE.Vector3(-0.085, 0.812, -0.105),
    new THREE.Vector3(0.0, 0.81, -0.118),
    new THREE.Vector3(0.085, 0.812, -0.105),
    new THREE.Vector3(0.156, 0.822, -0.025),
  ], 0.0026, p.outline));

  // Collar hood ring & resting back hood pouch
  const hoodCollarGeo = new THREE.TorusGeometry(0.104, 0.028, 16, 28);
  hoodCollarGeo.rotateX(Math.PI / 2 + 0.16);
  const hoodCollar = new THREE.Mesh(hoodCollarGeo, hoodieMat);
  hoodCollar.position.set(0, 1.265, -0.012);
  root.add(tagPart(hoodCollar, 24));

  const hoodBackGeo = new THREE.SphereGeometry(0.132, 24, 20);
  hoodBackGeo.scale(1.04, 0.78, 0.88);
  const hoodBack = new THREE.Mesh(hoodBackGeo, hoodieMat);
  hoodBack.position.set(0, 1.205, -0.112);
  hoodBack.rotation.x = 0.22;
  root.add(tagPart(hoodBack, 24));

  // Natural white drawstrings curving subtly outward from collar
  [-1, 1].forEach((side, idx) => {
    const dsCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.03, 1.255, 0.095),
      new THREE.Vector3(side * 0.036, 1.17, 0.118),
      new THREE.Vector3(side * 0.04, 1.07, 0.118),
    ]);
    const ds = new THREE.Mesh(new THREE.TubeGeometry(dsCurve, 14, 0.0076, 8, false), shirtMat);
    root.add(tagPart(ds, 25 + idx));
  });

  // Smooth shoulders + subtle armhole crease line + relaxed A-pose sleeves
  [-1, 1].forEach((side, idx) => {
    // Subtle front armhole seam line on hoodie
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.118, 1.21, 0.068),
      new THREE.Vector3(side * 0.135, 1.13, 0.088),
      new THREE.Vector3(side * 0.145, 1.04, 0.075),
    ], 0.0024, p.outline));

    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.142, 1.21, 0);
    armGroup.rotation.z = side * 0.25;

    const sleeveGeo = new THREE.CapsuleGeometry(0.046, 0.39, 10, 20);
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    sleeve.position.set(0, -0.215, 0);
    armGroup.add(tagPart(sleeve, 22));

    const cuffGeo = new THREE.CylinderGeometry(0.042, 0.039, 0.045, 20);
    const cuff = new THREE.Mesh(cuffGeo, hoodieMat);
    cuff.position.set(0, -0.435, 0);
    armGroup.add(tagPart(cuff, 29 + idx));

    const hand = buildHandMesh(THREE, spec, side < 0, 30 + idx * 8);
    hand.position.set(0, -0.48, 0);
    hand.rotation.y = side * 0.32;
    armGroup.add(hand);

    root.add(armGroup);
  });

  // Smooth rounded jeans pelvis flowing into slim legs (no boxy corners!)
  const pelvisGeo = new THREE.SphereGeometry(0.155, 28, 20);
  pelvisGeo.scale(0.95, 0.68, 0.56);
  const pelvis = new THREE.Mesh(pelvisGeo, jeansMat);
  pelvis.position.set(0, 0.72, 0);
  root.add(tagPart(pelvis, 50));

  // Clean front fly line
  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(0, 0.768, 0.086),
    new THREE.Vector3(0, 0.65, 0.082),
  ], 0.0028, p.outline));

  [-1, 1].forEach((side, idx) => {
    // Neat front curved pocket seam
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.136, 0.755, 0.035),
      new THREE.Vector3(side * 0.108, 0.712, 0.072),
      new THREE.Vector3(side * 0.07, 0.768, 0.08),
    ], 0.0025, p.outline));

    // Neat compact back patch pocket
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.03, 0.755, -0.078),
      new THREE.Vector3(side * 0.095, 0.755, -0.072),
      new THREE.Vector3(side * 0.092, 0.682, -0.072),
      new THREE.Vector3(side * 0.062, 0.665, -0.076),
      new THREE.Vector3(side * 0.03, 0.682, -0.076),
      new THREE.Vector3(side * 0.03, 0.755, -0.078),
    ], 0.0024, p.outline));

    // Long slim leg
    const legGeo = new THREE.CylinderGeometry(0.066, 0.054, 0.64, 24);
    const leg = new THREE.Mesh(legGeo, jeansMat);
    leg.position.set(side * 0.076, 0.405, 0);
    root.add(tagPart(leg, 50));

    // Rolled denim cuff hem
    const cuffGeo = new THREE.CylinderGeometry(0.059, 0.059, 0.042, 24);
    const cuff = new THREE.Mesh(cuffGeo, jeansMat);
    cuff.position.set(side * 0.076, 0.082, 0);
    root.add(tagPart(cuff, 53 + idx));

    // Low-top white sneaker
    const shoeUpperGeo = new THREE.CapsuleGeometry(0.043, 0.102, 10, 18);
    shoeUpperGeo.rotateX(Math.PI / 2);
    shoeUpperGeo.scale(1.0, 0.7, 1.0);
    const shoe = new THREE.Mesh(shoeUpperGeo, shoeMat);
    shoe.position.set(side * 0.076, 0.032, 0.038);
    root.add(tagPart(shoe, 55 + idx));

    const soleGeo = new THREE.CapsuleGeometry(0.046, 0.106, 10, 18);
    soleGeo.rotateX(Math.PI / 2);
    soleGeo.scale(1.0, 0.26, 1.0);
    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.set(side * 0.076, 0.008, 0.038);
    root.add(tagPart(sole, 57 + idx));

    [0.025, 0.042, 0.058].forEach((lz) => {
      root.add(makeTubeSeam(THREE, [
        new THREE.Vector3(side * 0.076 - 0.019, 0.056, lz),
        new THREE.Vector3(side * 0.076 + 0.019, 0.056, lz),
      ], 0.0026, p.outline));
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
