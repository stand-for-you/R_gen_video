/**
 * Procedural 3D Cel-Shaded Character Builder (Three.js)
 * Compatible with video_gen-3D-POV-plugin & video_gen-scroll-kaos-plugin
 */

export function createToonGradient(THREE) {
  const colors = new Uint8Array([115, 190, 255]);
  const tex = new THREE.DataTexture(colors, 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

export function addOutlinedMesh(THREE, parent, geometry, colorHex, gradientMap, outlineHex = '#1a1412', outlineScale = 1.035) {
  const mat = new THREE.MeshToonMaterial({
    color: new THREE.Color(colorHex),
    gradientMap,
  });
  const mesh = new THREE.Mesh(geometry, mat);
  parent.add(mesh);

  const outlineMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(outlineHex),
    side: THREE.BackSide,
  });
  const outline = new THREE.Mesh(geometry, outlineMat);
  outline.scale.setScalar(outlineScale);
  mesh.add(outline);

  return mesh;
}

function buildHandMesh(THREE, spec, gradientMap, isLeft = true) {
  const p = spec.palette;
  const hand = new THREE.Group();
  const s = isLeft ? 1 : -1;

  // Palm
  const palmGeo = new THREE.SphereGeometry(0.048, 14, 12);
  palmGeo.scale(0.85, 1.05, 0.52);
  addOutlinedMesh(THREE, hand, palmGeo, p.skin, gradientMap, p.outline, 1.07);

  // Thumb (pointing inward toward body)
  const thumbGeo = new THREE.CapsuleGeometry(0.013, 0.036, 4, 8);
  const thumb = addOutlinedMesh(THREE, hand, thumbGeo, p.skin, gradientMap, p.outline, 1.1);
  thumb.position.set(-s * 0.042, -0.01, 0.015);
  thumb.rotation.z = s * 0.55;

  // 4 fingers
  const fingerOffsets = [-0.026, -0.008, 0.01, 0.028];
  const fingerLengths = [0.042, 0.052, 0.048, 0.036];
  fingerOffsets.forEach((fx, i) => {
    const fGeo = new THREE.CapsuleGeometry(0.011, fingerLengths[i], 4, 8);
    const f = addOutlinedMesh(THREE, hand, fGeo, p.skin, gradientMap, p.outline, 1.1);
    f.position.set(fx * s, -0.055 - fingerLengths[i] * 0.3, 0);
  });

  return hand;
}

export function buildHead(THREE, spec, gradientMap, expression = 'neutral', withHair = true) {
  const p = spec.palette;
  const headGroup = new THREE.Group();

  // Head sphere
  const headGeo = new THREE.SphereGeometry(0.245, 32, 24);
  headGeo.scale(0.94, 1.06, 0.92);
  addOutlinedMesh(THREE, headGroup, headGeo, p.skin, gradientMap, p.outline, 1.03);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.056, 16, 12);
  earGeo.scale(0.65, 1.05, 0.55);
  [-1, 1].forEach((side) => {
    const ear = addOutlinedMesh(THREE, headGroup, earGeo, p.skin, gradientMap, p.outline, 1.06);
    ear.position.set(side * 0.23, -0.01, -0.015);
  });

  if (withHair) {
    // Top hair cap (tilted backward so forehead stays completely open)
    const hairGeo = new THREE.SphereGeometry(0.256, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.44);
    hairGeo.scale(0.95, 1.05, 0.94);
    const hair = addOutlinedMesh(THREE, headGroup, hairGeo, p.hair, gradientMap, p.outline, 1.03);
    hair.position.set(0, 0.018, -0.01);
    hair.rotation.x = -0.26;

    // Back hair strictly on -Z hemisphere (phi in [PI * 1.05, PI * 1.95])
    const backHairGeo = new THREE.SphereGeometry(
      0.252,
      28,
      18,
      Math.PI * 1.04,
      Math.PI * 0.92,
      Math.PI * 0.25,
      Math.PI * 0.52
    );
    backHairGeo.scale(0.95, 1.04, 0.94);
    addOutlinedMesh(THREE, headGroup, backHairGeo, p.hair, gradientMap, p.outline, 1.03);

    // Sideburn tufts in front of ears
    [-1, 1].forEach((side) => {
      const tuftGeo = new THREE.CapsuleGeometry(0.025, 0.07, 6, 10);
      const tuft = addOutlinedMesh(THREE, headGroup, tuftGeo, p.hair, gradientMap, p.outline, 1.06);
      tuft.position.set(side * 0.205, 0.065, 0.03);
      tuft.rotation.z = side * 0.12;
    });

    // Scalloped bangs across top of forehead
    const bangGeo = new THREE.SphereGeometry(0.044, 14, 12);
    bangGeo.scale(0.85, 1.15, 0.55);
    const bangXs = [-0.135, -0.068, 0.0, 0.068, 0.135];
    bangXs.forEach((bx, idx) => {
      const bang = addOutlinedMesh(THREE, headGroup, bangGeo, p.hair, gradientMap, p.outline, 1.05);
      const d = Math.abs(idx - 2);
      bang.position.set(bx, 0.165 - d * 0.014, 0.185 - d * 0.022);
    });
  }

  // Rosy cheek blushes
  [-1, 1].forEach((side) => {
    const blushGeo = new THREE.CircleGeometry(0.036, 20);
    const blushMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(p.blush),
      transparent: true,
      opacity: 0.75,
    });
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.position.set(side * 0.125, -0.048, 0.202);
    blush.rotation.y = side * 0.52;
    blush.rotation.x = 0.12;
    headGroup.add(blush);
  });

  // Button nose
  const noseGeo = new THREE.SphereGeometry(0.024, 14, 12);
  noseGeo.scale(0.95, 1.15, 1.1);
  const nose = addOutlinedMesh(THREE, headGroup, noseGeo, p.skinShadow, gradientMap, p.outline, 1.08);
  nose.position.set(0, -0.02, 0.232);

  // Eyes (placed slightly proud of face curvature to avoid clipping)
  [-1, 1].forEach((side) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.082, 0.032, 0.214);
    eyeGroup.rotation.y = side * 0.34;

    const ring = new THREE.Mesh(
      new THREE.CircleGeometry(0.043, 24),
      new THREE.MeshBasicMaterial({ color: p.outline })
    );
    eyeGroup.add(ring);

    const sclera = new THREE.Mesh(
      new THREE.CircleGeometry(0.039, 24),
      new THREE.MeshBasicMaterial({ color: p.eyeWhite })
    );
    sclera.position.z = 0.002;
    eyeGroup.add(sclera);

    const irisScale = expression === 'scared' || expression === 'uncanny_wide_smile' ? 0.72 : 1.0;
    const iris = new THREE.Mesh(
      new THREE.CircleGeometry(0.025 * irisScale, 20),
      new THREE.MeshBasicMaterial({ color: p.eyeIris })
    );
    iris.position.z = 0.004;
    eyeGroup.add(iris);

    const pupil = new THREE.Mesh(
      new THREE.CircleGeometry(0.013 * irisScale, 16),
      new THREE.MeshBasicMaterial({ color: p.eyePupil })
    );
    pupil.position.z = 0.006;
    eyeGroup.add(pupil);

    const specDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.0065, 12),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    specDot.position.set(0.008, 0.009, 0.008);
    eyeGroup.add(specDot);

    headGroup.add(eyeGroup);

    // Eyebrows
    const browGeo = new THREE.CapsuleGeometry(0.013, 0.052, 6, 12);
    browGeo.rotateZ(Math.PI / 2);
    const brow = addOutlinedMesh(THREE, headGroup, browGeo, p.hair, gradientMap, p.outline, 1.08);
    if (expression === 'scared') {
      brow.position.set(side * 0.084, 0.102, 0.212);
      brow.rotation.z = side * 0.3;
    } else if (expression === 'uncanny_wide_smile') {
      brow.position.set(side * 0.084, 0.112, 0.21);
      brow.rotation.z = -side * 0.06;
    } else {
      brow.position.set(side * 0.084, 0.095, 0.214);
      brow.rotation.z = -side * 0.08;
    }
    brow.rotation.y = side * 0.28;
  });

  // Mouth
  const mouthMat = new THREE.MeshBasicMaterial({ color: p.outline });
  if (expression === 'scared') {
    const mouthBg = new THREE.Mesh(
      new THREE.CircleGeometry(0.032, 20),
      mouthMat
    );
    mouthBg.scale.set(1.15, 0.85, 1);
    mouthBg.position.set(0, -0.096, 0.218);
    headGroup.add(mouthBg);

    const tongue = new THREE.Mesh(
      new THREE.CircleGeometry(0.016, 16),
      new THREE.MeshBasicMaterial({ color: '#c94c4c' })
    );
    tongue.position.set(0, -0.105, 0.22);
    headGroup.add(tongue);
  } else if (expression === 'uncanny_wide_smile') {
    // Wide outlined grin with white teeth
    const smileBg = new THREE.Mesh(
      new THREE.CircleGeometry(0.085, 24, Math.PI, Math.PI),
      mouthMat
    );
    smileBg.scale.set(1.25, 0.85, 1);
    smileBg.position.set(0, -0.062, 0.215);
    headGroup.add(smileBg);

    const teeth = new THREE.Mesh(
      new THREE.CircleGeometry(0.072, 24, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    teeth.scale.set(1.22, 0.78, 1);
    teeth.position.set(0, -0.065, 0.218);
    headGroup.add(teeth);
  } else {
    // Calm slight smile
    const smileGeo = new THREE.TorusGeometry(0.038, 0.0055, 8, 20, Math.PI * 0.7);
    smileGeo.rotateZ(Math.PI * 1.15);
    const smile = new THREE.Mesh(smileGeo, mouthMat);
    smile.position.set(0, -0.068, 0.224);
    headGroup.add(smile);
  }

  return headGroup;
}

export function buildCharacter(THREE, spec, expression = 'neutral') {
  const p = spec.palette;
  const gradientMap = createToonGradient(THREE);
  const root = new THREE.Group();

  // Head
  const head = buildHead(THREE, spec, gradientMap, expression, true);
  head.position.set(0, 1.54, 0);
  root.add(head);

  // Neck
  const neckGeo = new THREE.CylinderGeometry(0.068, 0.078, 0.14, 16);
  const neck = addOutlinedMesh(THREE, root, neckGeo, p.skin, gradientMap, p.outline, 1.05);
  neck.position.set(0, 1.29, 0);

  // White undershirt collar
  const collarGeo = new THREE.TorusGeometry(0.095, 0.018, 10, 24);
  collarGeo.rotateX(Math.PI / 2);
  const collar = addOutlinedMesh(THREE, root, collarGeo, p.undershirt, gradientMap, p.outline, 1.06);
  collar.position.set(0, 1.24, 0.015);

  // Hoodie Torso (slimmer proportions matching charter(1).png)
  const torsoGeo = new THREE.CylinderGeometry(0.165, 0.195, 0.48, 24);
  torsoGeo.scale(1.05, 1.0, 0.68);
  const torso = addOutlinedMesh(THREE, root, torsoGeo, p.hoodie, gradientMap, p.outline, 1.035);
  torso.position.set(0, 0.99, 0);

  // Hoodie rib hem
  const hemGeo = new THREE.CylinderGeometry(0.20, 0.195, 0.065, 24);
  hemGeo.scale(1.05, 1.0, 0.70);
  const hem = addOutlinedMesh(THREE, root, hemGeo, p.hoodie, gradientMap, p.outline, 1.04);
  hem.position.set(0, 0.74, 0);

  // Collar hood fold + back hood
  const collarFoldGeo = new THREE.TorusGeometry(0.12, 0.032, 12, 24);
  collarFoldGeo.rotateX(Math.PI / 2);
  const collarFold = addOutlinedMesh(THREE, root, collarFoldGeo, p.hoodie, gradientMap, p.outline, 1.04);
  collarFold.position.set(0, 1.22, -0.01);

  const hoodGeo = new THREE.SphereGeometry(0.145, 20, 16);
  hoodGeo.scale(1.05, 0.75, 0.85);
  const hood = addOutlinedMesh(THREE, root, hoodGeo, p.hoodie, gradientMap, p.outline, 1.04);
  hood.position.set(0, 1.18, -0.125);

  // White drawstrings
  [-1, 1].forEach((side) => {
    const stringGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.155, 10);
    const string = addOutlinedMesh(THREE, root, stringGeo, p.drawstring, gradientMap, p.outline, 1.15);
    string.position.set(side * 0.038, 1.13, 0.138);
  });

  // Arms & Articulated Hands
  [-1, 1].forEach((side) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.195, 1.19, 0);
    armGroup.rotation.z = side * 0.22;

    const sleeveGeo = new THREE.CapsuleGeometry(0.056, 0.36, 8, 16);
    const sleeve = addOutlinedMesh(THREE, armGroup, sleeveGeo, p.hoodie, gradientMap, p.outline, 1.045);
    sleeve.position.set(0, -0.21, 0);

    const cuffGeo = new THREE.CylinderGeometry(0.052, 0.046, 0.048, 16);
    const cuff = addOutlinedMesh(THREE, armGroup, cuffGeo, p.hoodie, gradientMap, p.outline, 1.05);
    cuff.position.set(0, -0.42, 0);

    const hand = buildHandMesh(THREE, spec, gradientMap, side < 0);
    hand.position.set(0, -0.48, 0);
    armGroup.add(hand);

    root.add(armGroup);
  });

  // Pelvis & Jeans
  const pelvisGeo = new THREE.CylinderGeometry(0.185, 0.175, 0.14, 20);
  pelvisGeo.scale(1.02, 1.0, 0.68);
  const pelvis = addOutlinedMesh(THREE, root, pelvisGeo, p.jeans, gradientMap, p.outline, 1.04);
  pelvis.position.set(0, 0.66, 0);

  [-1, 1].forEach((side) => {
    // Longer legs matching charter(1).png
    const legGeo = new THREE.CylinderGeometry(0.075, 0.062, 0.56, 16);
    const leg = addOutlinedMesh(THREE, root, legGeo, p.jeans, gradientMap, p.outline, 1.045);
    leg.position.set(side * 0.088, 0.34, 0);

    // Cuffed hem
    const cuffGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.045, 16);
    const cuff = addOutlinedMesh(THREE, root, cuffGeo, p.jeansShadow, gradientMap, p.outline, 1.05);
    cuff.position.set(side * 0.088, 0.075, 0);

    // White low-top rounded sneaker
    const shoeUpperGeo = new THREE.CapsuleGeometry(0.055, 0.09, 6, 14);
    shoeUpperGeo.rotateX(Math.PI / 2);
    shoeUpperGeo.scale(1.0, 0.72, 1.0);
    const shoe = addOutlinedMesh(THREE, root, shoeUpperGeo, p.sneakers, gradientMap, p.outline, 1.05);
    shoe.position.set(side * 0.088, 0.025, 0.032);

    const soleGeo = new THREE.CapsuleGeometry(0.058, 0.092, 6, 14);
    soleGeo.rotateX(Math.PI / 2);
    soleGeo.scale(1.0, 0.28, 1.0);
    const sole = addOutlinedMesh(THREE, root, soleGeo, p.sneakerSole, gradientMap, p.outline, 1.05);
    sole.position.set(side * 0.088, -0.008, 0.032);
  });

  return root;
}

export function buildPOVHands(THREE, spec) {
  const p = spec.palette;
  const gradientMap = createToonGradient(THREE);
  const povGroup = new THREE.Group();

  [-1, 1].forEach((side) => {
    const handArm = new THREE.Group();
    handArm.position.set(side * 0.34, -0.24, 0);
    handArm.rotation.z = -side * 0.56;
    handArm.rotation.x = -0.35;

    const sleeveGeo = new THREE.CylinderGeometry(0.082, 0.105, 0.48, 16);
    const sleeve = addOutlinedMesh(THREE, handArm, sleeveGeo, p.hoodie, gradientMap, p.outline, 1.045);
    sleeve.position.set(0, -0.16, 0);

    const cuffGeo = new THREE.CylinderGeometry(0.078, 0.085, 0.05, 16);
    const cuff = addOutlinedMesh(THREE, handArm, cuffGeo, p.hoodie, gradientMap, p.outline, 1.05);
    cuff.position.set(0, 0.07, 0);

    const hand = buildHandMesh(THREE, spec, gradientMap, side < 0);
    hand.scale.setScalar(1.45);
    hand.rotation.z = Math.PI;
    hand.position.set(0, 0.13, 0);
    handArm.add(hand);

    povGroup.add(handArm);
  });

  return povGroup;
}
