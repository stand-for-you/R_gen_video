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
  ctx.ellipse(size / 2, size / 2, size * 0.44, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#b8504675';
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

export function createEyeTexture(THREE, irisScale = 1.0) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  // Crisp white sclera with soft thin upper/outer lash rim
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Subtle shadow along upper eyelid
  const lidGrad = ctx.createLinearGradient(0, 0, 0, size * 0.35);
  lidGrad.addColorStop(0, 'rgba(60,35,25,0.18)');
  lidGrad.addColorStop(1, 'rgba(60,35,25,0.0)');
  ctx.fillStyle = lidGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Thin crisp dark lash border (stronger on top, very soft on bottom)
  ctx.strokeStyle = '#38221a';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.465, 0, Math.PI * 2);
  ctx.stroke();

  // Rich warm chestnut-brown iris with subtle darker rim
  const irisR = size * 0.33 * irisScale;
  const irisGrad = ctx.createRadialGradient(cx, cy, irisR * 0.25, cx, cy, irisR);
  irisGrad.addColorStop(0, '#6e3722');
  irisGrad.addColorStop(0.78, '#532515');
  irisGrad.addColorStop(1, '#36160c');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Pupil
  ctx.fillStyle = '#180e0b';
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.5, 0, Math.PI * 2);
  ctx.fill();

  // Bright crisp white specular highlight dot (upper-left)
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx - irisR * 0.34, cy - irisR * 0.36, size * 0.068, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftCelMaterial(THREE, colorHex, shadowHex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uShadowColor: { value: new THREE.Color(shadowHex) },
      uLightDir: { value: new THREE.Vector3(0.36, 0.72, 0.58).normalize() },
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
        float band = smoothstep(-0.30, 0.36, ndl);
        float highlight = smoothstep(0.75, 0.98, ndl) * 0.04;
        vec3 col = mix(uShadowColor, uColor, band) + vec3(highlight);
        float bounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0) * 0.035;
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

/**
 * Chunky, soft, rounded cartoon hand matching charter(1).png
 * Shared objectId across palm & finger bases where they join, crisp separation between fingers
 */
function buildHandMesh(THREE, spec, isLeft = true, baseObjId = 30) {
  const p = spec.palette;
  const skinMat = createSoftCelMaterial(THREE, p.skin, p.skinShadow);
  const hand = new THREE.Group();
  const s = isLeft ? 1 : -1;

  // Fuller rounded palm
  const palmGeo = new THREE.SphereGeometry(0.046, 20, 16);
  palmGeo.scale(0.68, 1.08, 0.92);
  hand.add(tagPart(new THREE.Mesh(palmGeo, skinMat), baseObjId));

  // Separated rounded thumb pointing forward/inward
  const thumbGeo = new THREE.CapsuleGeometry(0.0135, 0.036, 8, 14);
  const thumb = new THREE.Mesh(thumbGeo, skinMat);
  thumb.position.set(-s * 0.016, -0.016, 0.044);
  thumb.rotation.x = 0.56;
  thumb.rotation.z = s * 0.42;
  hand.add(tagPart(thumb, baseObjId + 1));

  // 4 thicker rounded fingers gently curled inward
  const fingerData = [
    { z: 0.028, len: 0.046, r: 0.0125, curl: 0.14 },
    { z: 0.009, len: 0.054, r: 0.013, curl: 0.16 },
    { z: -0.01, len: 0.049, r: 0.0125, curl: 0.14 },
    { z: -0.028, len: 0.038, r: 0.0115, curl: 0.12 },
  ];
  fingerData.forEach((fd, i) => {
    const fGeo = new THREE.CapsuleGeometry(fd.r, fd.len, 8, 12);
    const f = new THREE.Mesh(fGeo, skinMat);
    f.position.set(-s * 0.008, -0.056 - fd.len * 0.3, fd.z);
    f.rotation.z = -s * fd.curl;
    f.rotation.x = (1.5 - i) * 0.04;
    hand.add(tagPart(f, baseObjId + 2 + i));
  });

  return hand;
}

/**
 * Hair cap with crisp sculpted 6-bang forehead line (flush on scalp)
 */
function buildSculptedHairGeometry(THREE) {
  const geo = new THREE.SphereGeometry(0.218, 96, 56, 0, Math.PI * 2, 0, Math.PI * 0.8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const jawTaper = y < 0 ? 1.0 + y * 0.14 : 1.0;
    x *= 0.99 * jawTaper;
    z *= 0.97 * (y < 0 ? 1.0 + y * 0.12 : 1.0);
    y *= 1.04;

    const angle = Math.atan2(x, z);
    const frontFactor = Math.max(0, Math.cos(angle));
    const sideFactor = Math.pow(Math.sin(angle), 2);
    const backFactor = Math.max(0, -Math.cos(angle));

    // Crisp 6 downward rounded bangs across forehead
    const inFront = Math.abs(angle) < 1.15;
    const scallop = inFront
      ? -0.052 * Math.pow(Math.abs(Math.cos(angle * 5.2)), 0.68) * frontFactor
      : 0.0;

    const targetMinY =
      0.118 * frontFactor +
      0.008 * sideFactor +
      -0.102 * backFactor +
      scallop;

    if (y < targetMinY) {
      y = targetMinY;
      const horizR = Math.hypot(x, z);
      const maxR = Math.sqrt(Math.max(0.001, 0.212 * 0.212 - (y / 1.04) * (y / 1.04) * 0.78));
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

  // Friendly rounded oval head matching charter(1).png
  const headGeo = new THREE.SphereGeometry(0.202, 48, 36);
  const pos = headGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const jawTaper = y < 0 ? 1.0 + y * 0.16 : 1.0;
    x *= 0.96 * jawTaper;
    z *= 0.94 * (y < 0 ? 1.0 + y * 0.13 : 1.0);
    y *= 1.02;
    pos.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  headGroup.add(tagPart(new THREE.Mesh(headGeo, skinMat), 10));

  // Ears
  const earGeo = new THREE.SphereGeometry(0.048, 20, 16);
  earGeo.scale(0.62, 1.05, 0.5);
  [-1, 1].forEach((side, idx) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.194, -0.008, -0.008);
    headGroup.add(tagPart(ear, 11 + idx));
  });

  if (withHair) {
    const hairGeo = buildSculptedHairGeometry(THREE);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.set(0, 0.006, -0.003);
    headGroup.add(tagPart(hair, 15));
  }

  // Soft rosy cheek ovals
  if (blushTex) {
    const bMat = new THREE.MeshBasicMaterial({ map: blushTex, transparent: true, depthWrite: false });
    [-1, 1].forEach((side) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.04), bMat);
      b.position.set(side * 0.104, -0.046, 0.164);
      b.rotation.y = side * 0.48;
      b.rotation.x = 0.08;
      b.userData.noOutline = true;
      headGroup.add(b);
    });
  }

  // Soft nose (smooth subtle bump from front, clear rounded profile from side/3-4)
  const noseGeo = new THREE.SphereGeometry(0.017, 18, 16);
  noseGeo.scale(0.84, 1.05, 1.05);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, -0.02, 0.188);
  headGroup.add(tagPart(nose, 10, true));

  // Textured warm expressive eyes (no heavy thick outer raccoon ring!)
  const irisScale = expression === 'scared' || expression === 'uncanny_wide_smile' ? 0.54 : 1.0;
  const eyeTex = createEyeTexture(THREE, irisScale);
  const eyeMat = new THREE.MeshBasicMaterial({ map: eyeTex, transparent: true });

  [-1, 1].forEach((side) => {
    const eyeMesh = new THREE.Mesh(new THREE.CircleGeometry(0.044, 32), eyeMat);
    eyeMesh.position.set(side * 0.068, 0.008, 0.180);
    eyeMesh.rotation.y = side * 0.22;
    eyeMesh.userData.noOutline = true;
    headGroup.add(eyeMesh);

    // Smooth thick dark-brown arched eyebrows
    const browPts = [
      new THREE.Vector3(-0.036, -0.005, 0),
      new THREE.Vector3(0, 0.006, 0.004),
      new THREE.Vector3(0.036, -0.005, 0),
    ];
    const browCurve = new THREE.CatmullRomCurve3(browPts);
    const browGeo = new THREE.TubeGeometry(browCurve, 16, 0.0115, 8, false);
    const brow = new THREE.Mesh(browGeo, hairMat);
    if (expression === 'scared') {
      brow.position.set(side * 0.068, 0.072, 0.174);
      brow.rotation.z = -side * 0.34;
    } else if (expression === 'uncanny_wide_smile') {
      brow.position.set(side * 0.068, 0.082, 0.17);
      brow.rotation.z = -side * 0.08;
    } else {
      brow.position.set(side * 0.068, 0.064, 0.176);
      brow.rotation.z = -side * 0.04;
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
    mBg.position.set(0, -0.088, 0.176);
    mBg.userData.noOutline = true;
    headGroup.add(mBg);

    const tongue = new THREE.Mesh(
      new THREE.CircleGeometry(0.014, 16),
      new THREE.MeshBasicMaterial({ color: '#cf5a5a' })
    );
    tongue.position.set(0, -0.096, 0.178);
    tongue.userData.noOutline = true;
    headGroup.add(tongue);
  } else if (expression === 'uncanny_wide_smile') {
    const smileW = new THREE.Mesh(
      new THREE.CircleGeometry(0.078, 28, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: p.outline })
    );
    smileW.scale.set(1.32, 0.88, 1);
    smileW.position.set(0, -0.052, 0.175);
    smileW.userData.noOutline = true;
    headGroup.add(smileW);

    const teeth = new THREE.Mesh(
      new THREE.CircleGeometry(0.070, 28, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    teeth.scale.set(1.3, 0.8, 1);
    teeth.position.set(0, -0.055, 0.178);
    teeth.userData.noOutline = true;
    headGroup.add(teeth);

    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.084, -0.078, 0.18),
      new THREE.Vector3(0, -0.088, 0.185),
      new THREE.Vector3(0.084, -0.078, 0.18),
    ], 0.002, p.outline));
    [-0.044, -0.022, 0, 0.022, 0.044].forEach((tx) => {
      headGroup.add(makeTubeSeam(THREE, [
        new THREE.Vector3(tx, -0.058, 0.182),
        new THREE.Vector3(tx, -0.102, 0.18),
      ], 0.0015, p.outline));
    });
  } else {
    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.032, -0.07, 0.178),
      new THREE.Vector3(0, -0.076, 0.186),
      new THREE.Vector3(0.032, -0.07, 0.178),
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

  // Sturdy warm neck
  const neckGeo = new THREE.CylinderGeometry(0.064, 0.074, 0.13, 24);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, 1.32, 0);
  root.add(tagPart(neck, 20));

  // White undershirt collar
  const collarGeo = new THREE.TorusGeometry(0.078, 0.015, 12, 24);
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, shirtMat);
  collar.position.set(0, 1.285, 0.015);
  root.add(tagPart(collar, 21));

  // Organic relaxed hoodie torso
  const torsoPts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.168, 0.0),
    new THREE.Vector2(0.182, 0.05),
    new THREE.Vector2(0.188, 0.15),
    new THREE.Vector2(0.176, 0.30),
    new THREE.Vector2(0.154, 0.42),
    new THREE.Vector2(0.11, 0.48),
    new THREE.Vector2(0.072, 0.50),
    new THREE.Vector2(0.001, 0.50),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 36);
  torsoGeo.scale(1.04, 1.0, 0.72);
  const torso = new THREE.Mesh(torsoGeo, hoodieMat);
  torso.position.set(0, 0.77, 0);
  root.add(tagPart(torso, 22));

  // Soft curved ribbed waistband seam
  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(-0.176, 0.822, 0.025),
    new THREE.Vector3(-0.095, 0.812, 0.115),
    new THREE.Vector3(0.0, 0.81, 0.128),
    new THREE.Vector3(0.095, 0.812, 0.115),
    new THREE.Vector3(0.176, 0.822, 0.025),
  ], 0.0026, p.outline));
  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(-0.176, 0.822, -0.025),
    new THREE.Vector3(-0.095, 0.812, -0.115),
    new THREE.Vector3(0.0, 0.81, -0.128),
    new THREE.Vector3(0.095, 0.812, -0.115),
    new THREE.Vector3(0.176, 0.822, -0.025),
  ], 0.0026, p.outline));

  // Collar hood ring & resting back hood pouch
  const hoodCollarGeo = new THREE.TorusGeometry(0.11, 0.03, 16, 28);
  hoodCollarGeo.rotateX(Math.PI / 2 + 0.16);
  const hoodCollar = new THREE.Mesh(hoodCollarGeo, hoodieMat);
  hoodCollar.position.set(0, 1.265, -0.012);
  root.add(tagPart(hoodCollar, 24));

  const hoodBackGeo = new THREE.SphereGeometry(0.138, 24, 20);
  hoodBackGeo.scale(1.04, 0.78, 0.88);
  const hoodBack = new THREE.Mesh(hoodBackGeo, hoodieMat);
  hoodBack.position.set(0, 1.205, -0.118);
  hoodBack.rotation.x = 0.22;
  root.add(tagPart(hoodBack, 24));

  // White drawstrings
  [-1, 1].forEach((side, idx) => {
    const dsCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.032, 1.255, 0.102),
      new THREE.Vector3(side * 0.038, 1.17, 0.126),
      new THREE.Vector3(side * 0.042, 1.07, 0.126),
    ]);
    const ds = new THREE.Mesh(new THREE.TubeGeometry(dsCurve, 14, 0.0082, 8, false), shirtMat);
    root.add(tagPart(ds, 25 + idx));
  });

  // Relaxed A-pose sleeves & larger soft cartoon hands
  [-1, 1].forEach((side, idx) => {
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.125, 1.21, 0.072),
      new THREE.Vector3(side * 0.146, 1.13, 0.092),
      new THREE.Vector3(side * 0.158, 1.04, 0.08),
    ], 0.0024, p.outline));

    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.156, 1.21, 0);
    armGroup.rotation.z = side * 0.27;

    const sleeveGeo = new THREE.CapsuleGeometry(0.052, 0.38, 10, 20);
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    sleeve.position.set(0, -0.21, 0);
    armGroup.add(tagPart(sleeve, 22));

    const cuffGeo = new THREE.CylinderGeometry(0.048, 0.044, 0.046, 20);
    const cuff = new THREE.Mesh(cuffGeo, hoodieMat);
    cuff.position.set(0, -0.425, 0);
    armGroup.add(tagPart(cuff, 29 + idx));

    const hand = buildHandMesh(THREE, spec, side < 0, 30 + idx * 8);
    hand.position.set(0, -0.475, 0);
    hand.rotation.y = side * 0.22;
    armGroup.add(hand);

    root.add(armGroup);
  });

  // Sturdy, thicker straight-leg jeans matching charter(1).png!
  const pelvisGeo = new THREE.SphereGeometry(0.178, 28, 20);
  pelvisGeo.scale(0.98, 0.68, 0.6);
  const pelvis = new THREE.Mesh(pelvisGeo, jeansMat);
  pelvis.position.set(0, 0.72, 0);
  root.add(tagPart(pelvis, 50));

  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(0, 0.768, 0.098),
    new THREE.Vector3(0, 0.645, 0.094),
  ], 0.0028, p.outline));

  [-1, 1].forEach((side, idx) => {
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.156, 0.755, 0.042),
      new THREE.Vector3(side * 0.125, 0.712, 0.084),
      new THREE.Vector3(side * 0.08, 0.768, 0.092),
    ], 0.0026, p.outline));

    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.034, 0.755, -0.092),
      new THREE.Vector3(side * 0.112, 0.755, -0.084),
      new THREE.Vector3(side * 0.108, 0.682, -0.084),
      new THREE.Vector3(side * 0.072, 0.665, -0.088),
      new THREE.Vector3(side * 0.034, 0.682, -0.088),
      new THREE.Vector3(side * 0.034, 0.755, -0.092),
    ], 0.0025, p.outline));

    // Thicker sturdy jeans leg (0.084 -> 0.070 radius)
    const legGeo = new THREE.CylinderGeometry(0.084, 0.070, 0.63, 24);
    const leg = new THREE.Mesh(legGeo, jeansMat);
    leg.position.set(side * 0.09, 0.405, 0);
    root.add(tagPart(leg, 50));

    // Sturdy rolled cuff hem
    const cuffGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.046, 24);
    const cuff = new THREE.Mesh(cuffGeo, jeansMat);
    cuff.position.set(side * 0.09, 0.088, 0);
    root.add(tagPart(cuff, 53 + idx));

    // Chunkier white low-top sneakers matching charter(1).png
    const shoeUpperGeo = new THREE.CapsuleGeometry(0.056, 0.115, 10, 18);
    shoeUpperGeo.rotateX(Math.PI / 2);
    shoeUpperGeo.scale(1.0, 0.78, 1.0);
    const shoe = new THREE.Mesh(shoeUpperGeo, shoeMat);
    shoe.position.set(side * 0.09, 0.038, 0.044);
    root.add(tagPart(shoe, 55 + idx));

    const soleGeo = new THREE.CapsuleGeometry(0.06, 0.118, 10, 18);
    soleGeo.rotateX(Math.PI / 2);
    soleGeo.scale(1.0, 0.3, 1.0);
    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.set(side * 0.09, 0.01, 0.044);
    root.add(tagPart(sole, 57 + idx));

    [0.025, 0.045, 0.065].forEach((lz) => {
      root.add(makeTubeSeam(THREE, [
        new THREE.Vector3(side * 0.09 - 0.024, 0.068, lz),
        new THREE.Vector3(side * 0.09 + 0.024, 0.068, lz),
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
    handArm.position.set(side * 0.35, -0.25, 0);
    handArm.rotation.z = -side * 0.62;
    handArm.rotation.x = -0.28;

    const sleeveGeo = new THREE.CylinderGeometry(0.078, 0.105, 0.50, 20);
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    sleeve.position.set(0, -0.16, 0);
    handArm.add(tagPart(sleeve, 70 + idx));

    const cuffGeo = new THREE.CylinderGeometry(0.074, 0.08, 0.048, 20);
    const cuff = new THREE.Mesh(cuffGeo, hoodieMat);
    cuff.position.set(0, 0.078, 0);
    handArm.add(tagPart(cuff, 72 + idx));

    const hand = buildHandMesh(THREE, spec, side < 0, 80 + idx * 8);
    hand.scale.setScalar(1.48);
    hand.rotation.y = side * 1.35;
    hand.rotation.z = Math.PI;
    hand.position.set(0, 0.145, 0);
    handArm.add(hand);

    povGroup.add(handArm);
  });

  return povGroup;
}
