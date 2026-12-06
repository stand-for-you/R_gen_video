/**
 * Procedural 3D Cel-Shaded Character Builder (Three.js)
 * High-fidelity match to charter(1).png / charter_1_design.jpg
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
  grad.addColorStop(0.75, hex + '99');
  grad.addColorStop(1, hex + '00');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(size / 2, size / 2, size * 0.44, size * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#b8504677';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(size / 2 + i * 14 - 8, size / 2 + 12);
    ctx.lineTo(size / 2 + i * 14 + 8, size / 2 - 12);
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
      uLightDir: { value: new THREE.Vector3(0.45, 0.72, 0.55).normalize() },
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
        float band = smoothstep(-0.22, 0.25, ndl);
        float highlight = smoothstep(0.68, 0.95, ndl) * 0.06;
        vec3 col = mix(uShadowColor, uColor, band) + vec3(highlight);
        float bounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0) * 0.03;
        col += uColor * bounce;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function tagPart(mesh, objectId) {
  mesh.userData.objectId = objectId;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeTubeSeam(THREE, points, radius = 0.004, colorHex = '#1c1412') {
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

  // Palm angled gently so fingers & thumb read cleanly in Front, 3/4, and Side
  const palmGeo = new THREE.SphereGeometry(0.044, 18, 16);
  palmGeo.scale(0.75, 1.05, 0.88);
  hand.add(tagPart(new THREE.Mesh(palmGeo, skinMat), baseObjId));

  // Thumb pointing inward toward body/forward
  const thumbGeo = new THREE.CapsuleGeometry(0.0125, 0.036, 6, 12);
  const thumb = new THREE.Mesh(thumbGeo, skinMat);
  thumb.position.set(-s * 0.024, -0.014, 0.036);
  thumb.rotation.x = 0.45;
  thumb.rotation.z = s * 0.52;
  hand.add(tagPart(thumb, baseObjId + 1));

  // 4 fingers slightly curved & gently separated
  const fingerOffsets = [
    { x: -s * 0.012, z: 0.026, len: 0.044 },
    { x: -s * 0.004, z: 0.009, len: 0.052 },
    { x: s * 0.004, z: -0.009, len: 0.047 },
    { x: s * 0.012, z: -0.025, len: 0.036 },
  ];
  fingerOffsets.forEach((fo, i) => {
    const fGeo = new THREE.CapsuleGeometry(0.0105, fo.len, 6, 10);
    const f = new THREE.Mesh(fGeo, skinMat);
    f.position.set(fo.x, -0.054 - fo.len * 0.28, fo.z);
    f.rotation.z = -s * 0.12;
    f.rotation.x = (1.5 - i) * 0.05;
    hand.add(tagPart(f, baseObjId + 2 + i));
  });

  return hand;
}

/**
 * Single sculpted hair cap with flush scalloped bangs along the forehead
 * (no protruding balls in side profile, unified silhouette)
 */
function buildSculptedHairGeometry(THREE) {
  const geo = new THREE.SphereGeometry(0.242, 64, 40, 0, Math.PI * 2, 0, Math.PI * 0.72);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Match head egg-oval shape
    const jawTaper = y < 0 ? 1.0 + y * 0.32 : 1.0;
    x *= 0.96 * jawTaper;
    z *= 0.94 * (y < 0 ? 1.0 + y * 0.22 : 1.0);
    y *= 1.09;

    // Sculpt hairline boundary:
    // Front (z > 0): higher forehead with 5 smooth downward scalloped bangs
    // Sides (around ears): arches up cleanly over ears with a small sideburn point
    // Back (z < 0): drops cleanly to the nape
    const angle = Math.atan2(x, z); // 0 = front (+Z), +-PI = back (-Z)
    const frontFactor = Math.max(0, Math.cos(angle)); // 1 at front, 0 at sides/back
    const sideFactor = Math.pow(Math.sin(angle), 2); // 1 at ears
    const backFactor = Math.max(0, -Math.cos(angle)); // 1 at back

    // Scalloped bangs across front forehead (5 lobes between angle -0.95..0.95)
    const scallop = Math.abs(angle) < 1.05
      ? -0.036 * Math.pow(Math.abs(Math.cos(angle * 4.8)), 0.75) * frontFactor
      : 0.0;

    // Target bottom Y of hairline around the head
    const targetMinY =
      0.135 * frontFactor +
      0.065 * sideFactor +
      -0.125 * backFactor +
      scallop;

    if (y < targetMinY) {
      // Pull bottom edge up to the sculpted hairline while keeping flush to head shell
      const t = (targetMinY - y) / 0.35;
      y = targetMinY;
      // Slightly tuck the rim onto the scalp so there is zero gap
      const shrink = 1.0 - Math.min(0.03, t * 0.02);
      x *= shrink;
      z *= shrink;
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

  // Sculpted egg-oval head
  const headGeo = new THREE.SphereGeometry(0.228, 40, 32);
  const pos = headGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const jawTaper = y < 0 ? 1.0 + y * 0.36 : 1.0;
    x *= 0.94 * jawTaper;
    z *= 0.92 * (y < 0 ? 1.0 + y * 0.24 : 1.0);
    y *= 1.08;
    pos.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  headGroup.add(tagPart(new THREE.Mesh(headGeo, skinMat), 10));

  // Rounded ears
  const earGeo = new THREE.SphereGeometry(0.052, 20, 16);
  earGeo.scale(0.62, 1.08, 0.52);
  [-1, 1].forEach((side, idx) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.214, -0.015, -0.01);
    headGroup.add(tagPart(ear, 11 + idx));
  });

  if (withHair) {
    const hairGeo = buildSculptedHairGeometry(THREE);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.set(0, 0.008, -0.004);
    headGroup.add(tagPart(hair, 15));

    // Small pointed sideburn tufts just in front of ears
    [-1, 1].forEach((side) => {
      const sbGeo = new THREE.ConeGeometry(0.02, 0.06, 12);
      sbGeo.rotateX(Math.PI);
      const sb = new THREE.Mesh(sbGeo, hairMat);
      sb.position.set(side * 0.198, 0.025, 0.045);
      sb.rotation.z = side * 0.12;
      sb.scale.set(0.55, 1.0, 0.75);
      headGroup.add(tagPart(sb, 15));
    });
  }

  // Soft oval cheek blushes
  if (blushTex) {
    const bMat = new THREE.MeshBasicMaterial({ map: blushTex, transparent: true, depthWrite: false });
    [-1, 1].forEach((side) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.052), bMat);
      b.position.set(side * 0.115, -0.048, 0.184);
      b.rotation.y = side * 0.56;
      b.rotation.x = 0.08;
      b.userData.noOutline = true;
      headGroup.add(b);
    });
  }

  // Smooth protruding button nose
  const noseGeo = new THREE.SphereGeometry(0.024, 18, 16);
  noseGeo.scale(0.95, 1.08, 1.25);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, -0.022, 0.214);
  headGroup.add(tagPart(nose, 18));

  // Eyes (large warm brown irises matching charter(1).png)
  [-1, 1].forEach((side) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.074, 0.026, 0.197);
    eyeGroup.rotation.y = side * 0.34;

    const border = new THREE.Mesh(
      new THREE.CircleGeometry(0.044, 28),
      new THREE.MeshBasicMaterial({ color: p.outline })
    );
    border.scale.set(0.95, 1.04, 1);
    border.userData.noOutline = true;
    eyeGroup.add(border);

    const sclera = new THREE.Mesh(
      new THREE.CircleGeometry(0.040, 28),
      new THREE.MeshBasicMaterial({ color: p.eyeWhite })
    );
    sclera.scale.set(0.95, 1.04, 1);
    sclera.position.z = 0.002;
    sclera.userData.noOutline = true;
    eyeGroup.add(sclera);

    const irisScale = expression === 'scared' || expression === 'uncanny_wide_smile' ? 0.58 : 1.0;
    const iris = new THREE.Mesh(
      new THREE.CircleGeometry(0.030 * irisScale, 24),
      new THREE.MeshBasicMaterial({ color: p.eyeIris })
    );
    iris.position.z = 0.004;
    iris.userData.noOutline = true;
    eyeGroup.add(iris);

    const pupil = new THREE.Mesh(
      new THREE.CircleGeometry(0.0155 * irisScale, 20),
      new THREE.MeshBasicMaterial({ color: p.eyePupil })
    );
    pupil.position.z = 0.006;
    pupil.userData.noOutline = true;
    eyeGroup.add(pupil);

    const spec = new THREE.Mesh(
      new THREE.CircleGeometry(0.0068, 14),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    spec.position.set(0.009, 0.010, 0.008);
    spec.userData.noOutline = true;
    eyeGroup.add(spec);

    headGroup.add(eyeGroup);

    // Curved arched eyebrows
    const browPts = [
      new THREE.Vector3(-0.034, -0.006, 0),
      new THREE.Vector3(0, 0.007, 0.004),
      new THREE.Vector3(0.034, -0.005, 0),
    ];
    const browCurve = new THREE.CatmullRomCurve3(browPts);
    const browGeo = new THREE.TubeGeometry(browCurve, 14, 0.0115, 8, false);
    const brow = new THREE.Mesh(browGeo, hairMat);
    if (expression === 'scared') {
      // Worried / scared: inner ends raised up!
      brow.position.set(side * 0.075, 0.095, 0.194);
      brow.rotation.z = -side * 0.34;
    } else if (expression === 'uncanny_wide_smile') {
      brow.position.set(side * 0.075, 0.106, 0.19);
      brow.rotation.z = -side * 0.08;
    } else {
      brow.position.set(side * 0.075, 0.086, 0.197);
      brow.rotation.z = -side * 0.06;
    }
    brow.rotation.y = side * 0.32;
    headGroup.add(tagPart(brow, 16));
  });

  // Mouths
  if (expression === 'scared') {
    const mBg = new THREE.Mesh(
      new THREE.CircleGeometry(0.031, 20),
      new THREE.MeshBasicMaterial({ color: '#451815' })
    );
    mBg.scale.set(1.18, 0.78, 1);
    mBg.position.set(0, -0.096, 0.196);
    mBg.userData.noOutline = true;
    headGroup.add(mBg);

    const tongue = new THREE.Mesh(
      new THREE.CircleGeometry(0.016, 16),
      new THREE.MeshBasicMaterial({ color: '#cf5a5a' })
    );
    tongue.position.set(0, -0.105, 0.198);
    tongue.userData.noOutline = true;
    headGroup.add(tongue);
  } else if (expression === 'uncanny_wide_smile') {
    const smileW = new THREE.Mesh(
      new THREE.CircleGeometry(0.084, 28, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: p.outline })
    );
    smileW.scale.set(1.32, 0.88, 1);
    smileW.position.set(0, -0.056, 0.195);
    smileW.userData.noOutline = true;
    headGroup.add(smileW);

    const teeth = new THREE.Mesh(
      new THREE.CircleGeometry(0.074, 28, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    teeth.scale.set(1.3, 0.8, 1);
    teeth.position.set(0, -0.059, 0.198);
    teeth.userData.noOutline = true;
    headGroup.add(teeth);

    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.09, -0.085, 0.201),
      new THREE.Vector3(0, -0.096, 0.205),
      new THREE.Vector3(0.09, -0.085, 0.201),
    ], 0.0022, p.outline));
    [-0.048, -0.024, 0, 0.024, 0.048].forEach((tx) => {
      headGroup.add(makeTubeSeam(THREE, [
        new THREE.Vector3(tx, -0.062, 0.203),
        new THREE.Vector3(tx, -0.112, 0.201),
      ], 0.0018, p.outline));
    });
  } else {
    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.032, -0.068, 0.199),
      new THREE.Vector3(0, -0.075, 0.207),
      new THREE.Vector3(0.032, -0.068, 0.199),
    ], 0.0036, p.outline));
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
  head.position.set(0, 1.48, 0);
  root.add(head);

  // Neck
  const neckGeo = new THREE.CylinderGeometry(0.062, 0.072, 0.14, 24);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, 1.24, 0);
  root.add(tagPart(neck, 20));

  // White undershirt collar
  const collarGeo = new THREE.TorusGeometry(0.088, 0.018, 12, 24);
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, shirtMat);
  collar.position.set(0, 1.20, 0.015);
  root.add(tagPart(collar, 21));

  // Sculpted Hoodie Torso
  const torsoPts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.185, 0.0),
    new THREE.Vector2(0.195, 0.08),
    new THREE.Vector2(0.185, 0.25),
    new THREE.Vector2(0.175, 0.42),
    new THREE.Vector2(0.13, 0.48),
    new THREE.Vector2(0.08, 0.50),
    new THREE.Vector2(0.001, 0.50),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 32);
  torsoGeo.scale(1.06, 1.0, 0.68);
  const torso = new THREE.Mesh(torsoGeo, hoodieMat);
  torso.position.set(0, 0.72, 0);
  root.add(tagPart(torso, 22));

  // Ribbed hoodie waistband cuff
  const hemGeo = new THREE.CylinderGeometry(0.19, 0.188, 0.06, 32);
  hemGeo.scale(1.06, 1.0, 0.7);
  const hem = new THREE.Mesh(hemGeo, hoodieMat);
  hem.position.set(0, 0.73, 0);
  root.add(tagPart(hem, 23));

  // Collar hood ring & back hood pouch
  const hoodCollarGeo = new THREE.TorusGeometry(0.118, 0.03, 14, 28);
  hoodCollarGeo.rotateX(Math.PI / 2 + 0.14);
  const hoodCollar = new THREE.Mesh(hoodCollarGeo, hoodieMat);
  hoodCollar.position.set(0, 1.19, -0.015);
  root.add(tagPart(hoodCollar, 24));

  const hoodBackGeo = new THREE.SphereGeometry(0.145, 24, 20);
  hoodBackGeo.scale(1.04, 0.78, 0.88);
  const hoodBack = new THREE.Mesh(hoodBackGeo, hoodieMat);
  hoodBack.position.set(0, 1.13, -0.12);
  hoodBack.rotation.x = 0.22;
  root.add(tagPart(hoodBack, 24));

  // White drawstrings
  [-1, 1].forEach((side, idx) => {
    const dsCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.036, 1.18, 0.105),
      new THREE.Vector3(side * 0.04, 1.10, 0.132),
      new THREE.Vector3(side * 0.042, 1.01, 0.135),
    ]);
    const ds = new THREE.Mesh(new THREE.TubeGeometry(dsCurve, 14, 0.0085, 8, false), shirtMat);
    root.add(tagPart(ds, 25 + idx));
  });

  // Relaxed A-pose Arms, Sleeves, Cuffs & Articulated Hands
  [-1, 1].forEach((side, idx) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.178, 1.155, 0);
    armGroup.rotation.z = side * 0.28;

    const sleeveGeo = new THREE.CapsuleGeometry(0.052, 0.36, 10, 20);
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    sleeve.position.set(0, -0.20, 0);
    armGroup.add(tagPart(sleeve, 27 + idx));

    const cuffGeo = new THREE.CylinderGeometry(0.048, 0.044, 0.048, 20);
    const cuff = new THREE.Mesh(cuffGeo, hoodieMat);
    cuff.position.set(0, -0.405, 0);
    armGroup.add(tagPart(cuff, 29 + idx));

    const hand = buildHandMesh(THREE, spec, side < 0, 30 + idx * 8);
    hand.position.set(0, -0.455, 0);
    hand.rotation.y = side * 0.52;
    armGroup.add(hand);

    root.add(armGroup);
  });

  // Smooth Jeans Pelvis + Legs + Cuffs + Pocket Seams (slimmed Z depth so no back shelf)
  const pelvisGeo = new THREE.CylinderGeometry(0.178, 0.168, 0.14, 28);
  pelvisGeo.scale(1.0, 1.0, 0.54);
  const pelvis = new THREE.Mesh(pelvisGeo, jeansMat);
  pelvis.position.set(0, 0.65, 0);
  root.add(tagPart(pelvis, 50));

  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(0, 0.695, 0.096),
    new THREE.Vector3(0, 0.59, 0.092),
  ], 0.0032, p.outline));

  [-1, 1].forEach((side, idx) => {
    // Front curved pocket seam
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.16, 0.68, 0.042),
      new THREE.Vector3(side * 0.125, 0.64, 0.084),
      new THREE.Vector3(side * 0.082, 0.695, 0.092),
    ], 0.003, p.outline));

    // Back patch pocket seam
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.036, 0.675, -0.09),
      new THREE.Vector3(side * 0.12, 0.675, -0.082),
      new THREE.Vector3(side * 0.115, 0.59, -0.08),
      new THREE.Vector3(side * 0.076, 0.572, -0.086),
      new THREE.Vector3(side * 0.036, 0.59, -0.088),
      new THREE.Vector3(side * 0.036, 0.675, -0.09),
    ], 0.0028, p.outline));

    const legGeo = new THREE.CylinderGeometry(0.074, 0.06, 0.54, 24);
    const leg = new THREE.Mesh(legGeo, jeansMat);
    leg.position.set(side * 0.084, 0.345, 0);
    root.add(tagPart(leg, 51 + idx));

    const cuffGeo = new THREE.CylinderGeometry(0.066, 0.066, 0.044, 24);
    const cuff = new THREE.Mesh(cuffGeo, jeansMat);
    cuff.position.set(side * 0.084, 0.085, 0);
    root.add(tagPart(cuff, 53 + idx));

    const shoeUpperGeo = new THREE.CapsuleGeometry(0.046, 0.10, 10, 18);
    shoeUpperGeo.rotateX(Math.PI / 2);
    shoeUpperGeo.scale(1.0, 0.72, 1.0);
    const shoe = new THREE.Mesh(shoeUpperGeo, shoeMat);
    shoe.position.set(side * 0.084, 0.032, 0.038);
    root.add(tagPart(shoe, 55 + idx));

    const soleGeo = new THREE.CapsuleGeometry(0.05, 0.104, 10, 18);
    soleGeo.rotateX(Math.PI / 2);
    soleGeo.scale(1.0, 0.28, 1.0);
    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.set(side * 0.084, 0.008, 0.038);
    root.add(tagPart(sole, 57 + idx));

    [0.025, 0.042, 0.058].forEach((lz) => {
      root.add(makeTubeSeam(THREE, [
        new THREE.Vector3(side * 0.084 - 0.022, 0.058, lz),
        new THREE.Vector3(side * 0.084 + 0.022, 0.058, lz),
      ], 0.003, p.outline));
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

    const sleeveGeo = new THREE.CylinderGeometry(0.078, 0.102, 0.50, 20);
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    sleeve.position.set(0, -0.16, 0);
    handArm.add(tagPart(sleeve, 70 + idx));

    const cuffGeo = new THREE.CylinderGeometry(0.074, 0.08, 0.048, 20);
    const cuff = new THREE.Mesh(cuffGeo, hoodieMat);
    cuff.position.set(0, 0.078, 0);
    handArm.add(tagPart(cuff, 72 + idx));

    const hand = buildHandMesh(THREE, spec, side < 0, 80 + idx * 8);
    hand.scale.setScalar(1.42);
    hand.rotation.y = side * 1.35;
    hand.rotation.z = Math.PI;
    hand.position.set(0, 0.145, 0);
    handArm.add(hand);

    povGroup.add(handArm);
  });

  return povGroup;
}
