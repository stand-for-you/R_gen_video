/**
 * Procedural 3D Cel-Shaded Character Builder (Three.js)
 * Compatible with video_gen-3D-POV-plugin & video_gen-scroll-kaos-plugin
 */

export function createToonGradient(THREE) {
  const colors = new Uint8Array([95, 175, 255]);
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
  mesh.castShadow = true;
  mesh.receiveShadow = true;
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

export function buildHead(THREE, spec, gradientMap, expression = 'neutral') {
  const p = spec.palette;
  const headGroup = new THREE.Group();

  // Main head sphere (slightly taller than wide)
  const headGeo = new THREE.SphereGeometry(0.28, 32, 24);
  headGeo.scale(0.95, 1.05, 0.92);
  addOutlinedMesh(THREE, headGroup, headGeo, p.skin, gradientMap, p.outline, 1.03);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.065, 16, 12);
  earGeo.scale(0.65, 1.0, 0.55);
  [-1, 1].forEach((side) => {
    const ear = addOutlinedMesh(THREE, headGroup, earGeo, p.skin, gradientMap, p.outline, 1.06);
    ear.position.set(side * 0.265, -0.01, -0.02);
  });

  // Hair cap
  const hairGeo = new THREE.SphereGeometry(0.292, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.58);
  hairGeo.scale(0.96, 1.05, 0.94);
  const hair = addOutlinedMesh(THREE, headGroup, hairGeo, p.hair, gradientMap, p.outline, 1.03);
  hair.position.set(0, 0.02, -0.015);
  hair.rotation.x = -0.18;

  // Back hair coverage
  const backHairGeo = new THREE.SphereGeometry(0.286, 24, 16, Math.PI * 0.65, Math.PI * 0.7, Math.PI * 0.35, Math.PI * 0.45);
  const backHair = addOutlinedMesh(THREE, headGroup, backHairGeo, p.hair, gradientMap, p.outline, 1.03);
  backHair.position.set(0, 0.0, -0.01);

  // Scalloped bangs across forehead
  const bangGeo = new THREE.SphereGeometry(0.055, 14, 12);
  bangGeo.scale(0.9, 1.15, 0.6);
  const bangPositions = [-0.14, -0.07, 0.0, 0.07, 0.14];
  bangPositions.forEach((bx, idx) => {
    const bang = addOutlinedMesh(THREE, headGroup, bangGeo, p.hair, gradientMap, p.outline, 1.05);
    const yOff = 0.16 - Math.abs(idx - 2) * 0.012;
    const zOff = 0.235 - Math.abs(idx - 2) * 0.022;
    bang.position.set(bx, yOff, zOff);
  });

  // Cheek blushes
  const blushGeo = new THREE.CircleGeometry(0.042, 20);
  const blushMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(p.blush), transparent: true, opacity: 0.7 });
  [-1, 1].forEach((side) => {
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.position.set(side * 0.145, -0.055, 0.228);
    blush.rotation.y = side * 0.42;
    headGroup.add(blush);
  });

  // Nose
  const noseGeo = new THREE.SphereGeometry(0.028, 14, 12);
  noseGeo.scale(0.9, 1.1, 1.0);
  const nose = addOutlinedMesh(THREE, headGroup, noseGeo, p.skinShadow, gradientMap, p.outline, 1.08);
  nose.position.set(0, -0.025, 0.265);

  // Eyes
  [-1, 1].forEach((side) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.092, 0.035, 0.242);
    eyeGroup.rotation.y = side * 0.22;

    const scleraGeo = new THREE.CircleGeometry(0.044, 24);
    const scleraMat = new THREE.MeshBasicMaterial({ color: p.eyeWhite });
    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    eyeGroup.add(sclera);

    // Eye outline ring
    const ringGeo = new THREE.RingGeometry(0.043, 0.049, 24);
    const ringMat = new THREE.MeshBasicMaterial({ color: p.outline });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.z = 0.001;
    eyeGroup.add(ring);

    const irisScale = expression === 'scared' || expression === 'uncanny_wide_smile' ? 0.72 : 1.0;
    const irisGeo = new THREE.CircleGeometry(0.028 * irisScale, 20);
    const irisMat = new THREE.MeshBasicMaterial({ color: p.eyeIris });
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.z = 0.002;
    eyeGroup.add(iris);

    const pupilGeo = new THREE.CircleGeometry(0.015 * irisScale, 16);
    const pupilMat = new THREE.MeshBasicMaterial({ color: p.eyePupil });
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.z = 0.003;
    eyeGroup.add(pupil);

    const specGeo = new THREE.CircleGeometry(0.007, 12);
    const specMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const specDot = new THREE.Mesh(specGeo, specMat);
    specDot.position.set(0.009, 0.011, 0.004);
    eyeGroup.add(specDot);

    headGroup.add(eyeGroup);

    // Eyebrows
    const browGeo = new THREE.CapsuleGeometry(0.014, 0.055, 6, 12);
    browGeo.rotateZ(Math.PI / 2);
    const brow = addOutlinedMesh(THREE, headGroup, browGeo, p.hair, gradientMap, p.outline, 1.08);
    if (expression === 'scared') {
      brow.position.set(side * 0.095, 0.115, 0.242);
      brow.rotation.z = side * 0.28;
    } else if (expression === 'uncanny_wide_smile') {
      brow.position.set(side * 0.095, 0.125, 0.242);
      brow.rotation.z = -side * 0.08;
    } else {
      brow.position.set(side * 0.095, 0.105, 0.245);
      brow.rotation.z = -side * 0.1;
    }
  });

  // Mouth based on expression
  const mouthMat = new THREE.MeshBasicMaterial({ color: p.outline });
  if (expression === 'scared') {
    const mouthGeo = new THREE.CapsuleGeometry(0.018, 0.04, 6, 12);
    mouthGeo.rotateZ(Math.PI / 2);
    const mouth = new THREE.Mesh(mouthGeo, mouthMat);
    mouth.position.set(0, -0.105, 0.252);
    headGroup.add(mouth);
  } else if (expression === 'uncanny_wide_smile') {
    const smileGeo = new THREE.TorusGeometry(0.075, 0.022, 10, 24, Math.PI);
    smileGeo.rotateZ(Math.PI);
    const teethMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const teeth = new THREE.Mesh(smileGeo, teethMat);
    teeth.position.set(0, -0.075, 0.248);
    headGroup.add(teeth);

    const smileOutline = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.027, 10, 24, Math.PI),
      mouthMat
    );
    smileOutline.rotation.z = Math.PI;
    smileOutline.position.set(0, -0.075, 0.244);
    headGroup.add(smileOutline);
  } else {
    // Neutral gentle smile
    const smileGeo = new THREE.TorusGeometry(0.045, 0.007, 8, 20, Math.PI * 0.75);
    smileGeo.rotateZ(Math.PI * 1.125);
    const smile = new THREE.Mesh(smileGeo, mouthMat);
    smile.position.set(0, -0.075, 0.252);
    headGroup.add(smile);
  }

  return headGroup;
}

export function buildCharacter(THREE, spec, expression = 'neutral') {
  const p = spec.palette;
  const gradientMap = createToonGradient(THREE);
  const root = new THREE.Group();

  // Head
  const head = buildHead(THREE, spec, gradientMap, expression);
  head.position.set(0, 1.38, 0);
  root.add(head);

  // Neck
  const neckGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.14, 16);
  const neck = addOutlinedMesh(THREE, root, neckGeo, p.skin, gradientMap, p.outline, 1.05);
  neck.position.set(0, 1.11, 0);

  // White undershirt collar peeking out
  const collarGeo = new THREE.TorusGeometry(0.11, 0.022, 10, 24);
  collarGeo.rotateX(Math.PI / 2);
  const collar = addOutlinedMesh(THREE, root, collarGeo, p.undershirt, gradientMap, p.outline, 1.05);
  collar.position.set(0, 1.06, 0.01);

  // Hoodie Torso
  const torsoGeo = new THREE.CylinderGeometry(0.19, 0.22, 0.52, 24);
  torsoGeo.scale(1.05, 1.0, 0.72);
  const torso = addOutlinedMesh(THREE, root, torsoGeo, p.hoodie, gradientMap, p.outline, 1.035);
  torso.position.set(0, 0.80, 0);

  // Hoodie bottom hem
  const hemGeo = new THREE.CylinderGeometry(0.225, 0.22, 0.07, 24);
  hemGeo.scale(1.05, 1.0, 0.74);
  const hem = addOutlinedMesh(THREE, root, hemGeo, p.hoodie, gradientMap, p.outline, 1.04);
  hem.position.set(0, 0.53, 0);

  // Hood folded on back
  const hoodGeo = new THREE.SphereGeometry(0.16, 20, 16);
  hoodGeo.scale(1.1, 0.75, 0.85);
  const hood = addOutlinedMesh(THREE, root, hoodGeo, p.hoodie, gradientMap, p.outline, 1.04);
  hood.position.set(0, 1.02, -0.14);

  // White drawstrings
  [-1, 1].forEach((side) => {
    const stringGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.17, 10);
    const string = addOutlinedMesh(THREE, root, stringGeo, p.drawstring, gradientMap, p.outline, 1.15);
    string.position.set(side * 0.045, 0.94, 0.165);
  });

  // Arms & Hands
  [-1, 1].forEach((side) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.23, 1.01, 0);
    armGroup.rotation.z = side * 0.24;

    const sleeveGeo = new THREE.CapsuleGeometry(0.068, 0.36, 8, 16);
    const sleeve = addOutlinedMesh(THREE, armGroup, sleeveGeo, p.hoodie, gradientMap, p.outline, 1.045);
    sleeve.position.set(0, -0.21, 0);

    const cuffGeo = new THREE.CylinderGeometry(0.062, 0.056, 0.05, 16);
    const cuff = addOutlinedMesh(THREE, armGroup, cuffGeo, p.hoodie, gradientMap, p.outline, 1.05);
    cuff.position.set(0, -0.42, 0);

    const handGeo = new THREE.SphereGeometry(0.058, 16, 14);
    handGeo.scale(0.85, 1.15, 0.65);
    const hand = addOutlinedMesh(THREE, armGroup, handGeo, p.skin, gradientMap, p.outline, 1.06);
    hand.position.set(0, -0.50, 0);

    root.add(armGroup);
  });

  // Pelvis & Jeans
  const pelvisGeo = new THREE.CylinderGeometry(0.21, 0.20, 0.14, 20);
  pelvisGeo.scale(1.02, 1.0, 0.72);
  const pelvis = addOutlinedMesh(THREE, root, pelvisGeo, p.jeans, gradientMap, p.outline, 1.04);
  pelvis.position.set(0, 0.45, 0);

  [-1, 1].forEach((side) => {
    const legGeo = new THREE.CylinderGeometry(0.088, 0.075, 0.42, 16);
    const leg = addOutlinedMesh(THREE, root, legGeo, p.jeans, gradientMap, p.outline, 1.045);
    leg.position.set(side * 0.105, 0.22, 0);

    // Cuffed hem
    const cuffGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.045, 16);
    const cuff = addOutlinedMesh(THREE, root, cuffGeo, p.jeansShadow, gradientMap, p.outline, 1.05);
    cuff.position.set(side * 0.105, 0.03, 0);

    // White low-top sneaker
    const shoeGeo = new THREE.BoxGeometry(0.13, 0.085, 0.22);
    const shoe = addOutlinedMesh(THREE, root, shoeGeo, p.sneakers, gradientMap, p.outline, 1.05);
    shoe.position.set(side * 0.105, -0.025, 0.035);

    const soleGeo = new THREE.BoxGeometry(0.135, 0.025, 0.225);
    const sole = addOutlinedMesh(THREE, root, soleGeo, p.sneakerSole, gradientMap, p.outline, 1.05);
    sole.position.set(side * 0.105, -0.07, 0.035);
  });

  return root;
}

export function buildPOVHands(THREE, spec) {
  const p = spec.palette;
  const gradientMap = createToonGradient(THREE);
  const povGroup = new THREE.Group();

  [-1, 1].forEach((side) => {
    const handArm = new THREE.Group();
    handArm.position.set(side * 0.35, -0.25, 0);
    handArm.rotation.z = -side * 0.42;
    handArm.rotation.x = -0.35;

    const sleeveGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.45, 16);
    const sleeve = addOutlinedMesh(THREE, handArm, sleeveGeo, p.hoodie, gradientMap, p.outline, 1.045);
    sleeve.position.set(0, -0.15, 0);

    const palmGeo = new THREE.SphereGeometry(0.085, 16, 14);
    palmGeo.scale(0.95, 1.15, 0.55);
    const palm = addOutlinedMesh(THREE, handArm, palmGeo, p.skin, gradientMap, p.outline, 1.06);
    palm.position.set(0, 0.12, 0);

    povGroup.add(handArm);
  });

  return povGroup;
}
