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

  // Soft oval blush base
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size * 0.45);
  grad.addColorStop(0, hex + 'cc');
  grad.addColorStop(0.75, hex + '99');
  grad.addColorStop(1, hex + '00');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(size / 2, size / 2, size * 0.44, size * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle diagonal blush strokes
  ctx.strokeStyle = '#b8504688';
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
      uRimDir: { value: new THREE.Vector3(-0.6, 0.3, -0.5).normalize() },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uShadowColor;
      uniform vec3 uLightDir;
      uniform vec3 uRimDir;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 L = normalize(uLightDir);
        float ndl = dot(N, L);
        // Smooth 2-tone clay cel transition matching charter(1).png
        float band = smoothstep(-0.18, 0.14, ndl);
        float highlight = smoothstep(0.65, 0.92, ndl) * 0.08;
        vec3 col = mix(uShadowColor, uColor, band) + vec3(highlight);
        // Subtle warm bounce from bottom/sides
        float bounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0) * 0.04;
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

function makeTubeSeam(THREE, points, radius = 0.0045, colorHex = '#1c1412') {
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

  // Smooth palm
  const palmGeo = new THREE.SphereGeometry(0.042, 18, 16);
  palmGeo.scale(0.62, 1.08, 0.92);
  hand.add(tagPart(new THREE.Mesh(palmGeo, skinMat), baseObjId));

  // Thumb pointing forward/inward
  const thumbGeo = new THREE.CapsuleGeometry(0.012, 0.036, 6, 12);
  const thumb = new THREE.Mesh(thumbGeo, skinMat);
  thumb.position.set(0, -0.012, 0.042);
  thumb.rotation.x = 0.52;
  thumb.rotation.z = -s * 0.25;
  hand.add(tagPart(thumb, baseObjId + 1));

  // 4 splayed slightly curved fingers (front-to-back along Z)
  const fingerZ = [0.025, 0.008, -0.009, -0.025];
  const fingerLens = [0.044, 0.052, 0.048, 0.036];
  fingerZ.forEach((fz, i) => {
    const fGeo = new THREE.CapsuleGeometry(0.0105, fingerLens[i], 6, 10);
    const f = new THREE.Mesh(fGeo, skinMat);
    f.position.set(-s * 0.006, -0.055 - fingerLens[i] * 0.28, fz);
    f.rotation.z = -s * 0.14;
    f.rotation.x = (1.5 - i) * 0.06;
    hand.add(tagPart(f, baseObjId + 2 + i));
  });

  return hand;
}

export function buildHead(THREE, spec, expression = 'neutral', withHair = true, blushTex = null) {
  const p = spec.palette;
  const skinMat = createSoftCelMaterial(THREE, p.skin, p.skinShadow);
  const hairMat = createSoftCelMaterial(THREE, p.hair, '#301d15');
  const headGroup = new THREE.Group();

  // Sculpted egg-oval head (wider upper cheeks, gently tapered jaw)
  const headGeo = new THREE.SphereGeometry(0.228, 40, 32);
  const pos = headGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Taper lower jaw gently & elongate vertically
    const jawTaper = y < 0 ? 1.0 + y * 0.38 : 1.0;
    x *= 0.94 * jawTaper;
    z *= 0.92 * (y < 0 ? 1.0 + y * 0.25 : 1.0);
    y *= 1.09;
    pos.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  headGroup.add(tagPart(new THREE.Mesh(headGeo, skinMat), 10));

  // Rounded ears
  const earGeo = new THREE.SphereGeometry(0.052, 20, 16);
  earGeo.scale(0.62, 1.08, 0.52);
  [-1, 1].forEach((side, idx) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.214, -0.018, -0.01);
    headGroup.add(tagPart(ear, 11 + idx));
  });

  if (withHair) {
    // Unified hair group (all share objectId 15 so ink outline merges cleanly!)
    // Crown + top hair cap
    const hairCapGeo = new THREE.SphereGeometry(0.238, 40, 28, 0, Math.PI * 2, 0, Math.PI * 0.48);
    hairCapGeo.scale(0.955, 1.08, 0.945);
    const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
    hairCap.position.set(0, 0.012, -0.012);
    hairCap.rotation.x = -0.24;
    headGroup.add(tagPart(hairCap, 15));

    // Back nape hair strictly on -Z hemisphere down to nape
    const backHairGeo = new THREE.SphereGeometry(
      0.236,
      36,
      24,
      Math.PI * 1.03,
      Math.PI * 0.94,
      Math.PI * 0.22,
      Math.PI * 0.56
    );
    backHairGeo.scale(0.955, 1.07, 0.945);
    const backHair = new THREE.Mesh(backHairGeo, hairMat);
    backHair.position.set(0, 0.006, -0.008);
    headGroup.add(tagPart(backHair, 15));

    // Tapered sideburn points in front of ears
    [-1, 1].forEach((side) => {
      const sbGeo = new THREE.ConeGeometry(0.026, 0.085, 14);
      sbGeo.rotateX(Math.PI);
      const sb = new THREE.Mesh(sbGeo, hairMat);
      sb.position.set(side * 0.194, 0.045, 0.032);
      sb.rotation.z = side * 0.14;
      sb.scale.set(0.65, 1.0, 0.85);
      headGroup.add(tagPart(sb, 15));
    });

    // Smooth flush sculpted bangs (6 petal-shaped teardrops embedded cleanly along forehead)
    const bangXs = [-0.145, -0.088, -0.03, 0.03, 0.088, 0.145];
    bangXs.forEach((bx, idx) => {
      const d = Math.abs(idx - 2.5);
      const bGeo = new THREE.SphereGeometry(0.044, 18, 16);
      bGeo.scale(0.76, 1.35, 0.42);
      const bang = new THREE.Mesh(bGeo, hairMat);
      const angle = bx * 3.1;
      bang.position.set(
        Math.sin(angle) * 0.196,
        0.158 - d * 0.008,
        Math.cos(angle) * 0.196
      );
      bang.rotation.y = angle;
      bang.rotation.x = -0.28;
      headGroup.add(tagPart(bang, 15));
    });
  }

  // Soft oval cheek blushes
  if (blushTex) {
    const bMat = new THREE.MeshBasicMaterial({ map: blushTex, transparent: true, depthWrite: false });
    [-1, 1].forEach((side) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.078, 0.056), bMat);
      b.position.set(side * 0.114, -0.048, 0.186);
      b.rotation.y = side * 0.56;
      b.rotation.x = 0.08;
      b.userData.noOutline = true;
      headGroup.add(b);
    });
  }

  // Smooth protruding button nose (visible on 3/4 and profile)
  const noseGeo = new THREE.SphereGeometry(0.025, 18, 16);
  noseGeo.scale(0.95, 1.08, 1.25);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, -0.018, 0.214);
  headGroup.add(tagPart(nose, 18));

  // Eyes (matching charter(1).png: warm brown iris filling eye, white sclera, 1 crisp specular dot)
  [-1, 1].forEach((side) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.075, 0.036, 0.196);
    eyeGroup.rotation.y = side * 0.36;

    // Dark outer lash border
    const border = new THREE.Mesh(
      new THREE.CircleGeometry(0.041, 28),
      new THREE.MeshBasicMaterial({ color: p.outline })
    );
    border.scale.set(0.94, 1.05, 1);
    border.userData.noOutline = true;
    eyeGroup.add(border);

    // White sclera
    const sclera = new THREE.Mesh(
      new THREE.CircleGeometry(0.037, 28),
      new THREE.MeshBasicMaterial({ color: p.eyeWhite })
    );
    sclera.scale.set(0.94, 1.05, 1);
    sclera.position.z = 0.002;
    sclera.userData.noOutline = true;
    eyeGroup.add(sclera);

    const irisScale = expression === 'scared' || expression === 'uncanny_wide_smile' ? 0.68 : 1.0;
    const iris = new THREE.Mesh(
      new THREE.CircleGeometry(0.0245 * irisScale, 24),
      new THREE.MeshBasicMaterial({ color: p.eyeIris })
    );
    iris.position.z = 0.004;
    iris.userData.noOutline = true;
    eyeGroup.add(iris);

    const pupil = new THREE.Mesh(
      new THREE.CircleGeometry(0.0125 * irisScale, 20),
      new THREE.MeshBasicMaterial({ color: p.eyePupil })
    );
    pupil.position.z = 0.006;
    pupil.userData.noOutline = true;
    eyeGroup.add(pupil);

    const spec = new THREE.Mesh(
      new THREE.CircleGeometry(0.0058, 14),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    spec.position.set(0.0075, 0.009, 0.008);
    spec.userData.noOutline = true;
    eyeGroup.add(spec);

    headGroup.add(eyeGroup);

    // Curved arched eyebrows
    const browPts = [
      new THREE.Vector3(-0.032, -0.006, 0),
      new THREE.Vector3(0, 0.007, 0.004),
      new THREE.Vector3(0.032, -0.005, 0),
    ];
    const browCurve = new THREE.CatmullRomCurve3(browPts);
    const browGeo = new THREE.TubeGeometry(browCurve, 14, 0.011, 8, false);
    const brow = new THREE.Mesh(browGeo, hairMat);
    if (expression === 'scared') {
      brow.position.set(side * 0.075, 0.102, 0.194);
      brow.rotation.z = side * 0.34;
    } else if (expression === 'uncanny_wide_smile') {
      brow.position.set(side * 0.075, 0.114, 0.19);
      brow.rotation.z = -side * 0.08;
    } else {
      brow.position.set(side * 0.075, 0.094, 0.196);
      brow.rotation.z = -side * 0.06;
    }
    brow.rotation.y = side * 0.32;
    headGroup.add(tagPart(brow, 16));
  });

  // Mouths
  if (expression === 'scared') {
    const mPts = [
      new THREE.Vector3(-0.032, -0.012, -0.005),
      new THREE.Vector3(0, 0.014, 0.004),
      new THREE.Vector3(0.032, -0.012, -0.005),
    ];
    const mBg = new THREE.Mesh(
      new THREE.CircleGeometry(0.03, 20),
      new THREE.MeshBasicMaterial({ color: '#451815' })
    );
    mBg.scale.set(1.15, 0.78, 1);
    mBg.position.set(0, -0.095, 0.196);
    mBg.userData.noOutline = true;
    headGroup.add(mBg);

    const tongue = new THREE.Mesh(
      new THREE.CircleGeometry(0.015, 16),
      new THREE.MeshBasicMaterial({ color: '#cf5a5a' })
    );
    tongue.position.set(0, -0.104, 0.198);
    tongue.userData.noOutline = true;
    headGroup.add(tongue);
  } else if (expression === 'uncanny_wide_smile') {
    // Wide outlined grin with crisp upper/lower teeth & vertical dividers
    const smileW = new THREE.Mesh(
      new THREE.CircleGeometry(0.082, 28, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: p.outline })
    );
    smileW.scale.set(1.32, 0.88, 1);
    smileW.position.set(0, -0.056, 0.195);
    smileW.userData.noOutline = true;
    headGroup.add(smileW);

    const teeth = new THREE.Mesh(
      new THREE.CircleGeometry(0.072, 28, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    teeth.scale.set(1.3, 0.8, 1);
    teeth.position.set(0, -0.059, 0.198);
    teeth.userData.noOutline = true;
    headGroup.add(teeth);

    // Center bite line + vertical teeth lines
    const biteLine = makeTubeSeam(THREE, [
      new THREE.Vector3(-0.088, -0.085, 0.201),
      new THREE.Vector3(0, -0.096, 0.205),
      new THREE.Vector3(0.088, -0.085, 0.201),
    ], 0.0022, p.outline);
    headGroup.add(biteLine);
    [-0.048, -0.024, 0, 0.024, 0.048].forEach((tx) => {
      headGroup.add(makeTubeSeam(THREE, [
        new THREE.Vector3(tx, -0.062, 0.203),
        new THREE.Vector3(tx, -0.112, 0.201),
      ], 0.0018, p.outline));
    });
  } else {
    // Clean delicate calm smile curve
    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.032, -0.066, 0.199),
      new THREE.Vector3(0, -0.074, 0.207),
      new THREE.Vector3(0.032, -0.066, 0.199),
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

  // White undershirt collar peeking at neck center
  const collarGeo = new THREE.TorusGeometry(0.088, 0.018, 12, 24);
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, shirtMat);
  collar.position.set(0, 1.20, 0.015);
  root.add(tagPart(collar, 21));

  // Sculpted Hoodie Torso via LatheGeometry (natural soft shoulder slope + gentle chest + hem)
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

  // Sculpted hoodie collar ring + resting hood pouch on back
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

  // White drawstrings hugging the chest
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

    // Tapered sleeve
    const sleeveGeo = new THREE.CapsuleGeometry(0.052, 0.36, 10, 20);
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    sleeve.position.set(0, -0.20, 0);
    armGroup.add(tagPart(sleeve, 27 + idx));

    // Ribbed wrist cuff
    const cuffGeo = new THREE.CylinderGeometry(0.048, 0.044, 0.048, 20);
    const cuff = new THREE.Mesh(cuffGeo, hoodieMat);
    cuff.position.set(0, -0.405, 0);
    armGroup.add(tagPart(cuff, 29 + idx));

    // Articulated hand
    const hand = buildHandMesh(THREE, spec, side < 0, 30 + idx * 8);
    hand.position.set(0, -0.455, 0);
    armGroup.add(hand);

    root.add(armGroup);
  });

  // Jeans Pelvis + Legs + Cuffs + Pocket Seams
  const pelvisGeo = new THREE.CylinderGeometry(0.18, 0.168, 0.14, 28);
  pelvisGeo.scale(1.04, 1.0, 0.69);
  const pelvis = new THREE.Mesh(pelvisGeo, jeansMat);
  pelvis.position.set(0, 0.65, 0);
  root.add(tagPart(pelvis, 50));

  // Front fly seam & curved pocket seams
  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(0, 0.695, 0.125),
    new THREE.Vector3(0, 0.59, 0.12),
  ], 0.0032, p.outline));

  [-1, 1].forEach((side, idx) => {
    // Front curved pocket seam
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.165, 0.68, 0.06),
      new THREE.Vector3(side * 0.13, 0.64, 0.108),
      new THREE.Vector3(side * 0.085, 0.695, 0.118),
    ], 0.003, p.outline));

    // Back patch pocket seam
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.04, 0.675, -0.115),
      new THREE.Vector3(side * 0.125, 0.675, -0.105),
      new THREE.Vector3(side * 0.12, 0.59, -0.102),
      new THREE.Vector3(side * 0.08, 0.572, -0.11),
      new THREE.Vector3(side * 0.04, 0.59, -0.112),
      new THREE.Vector3(side * 0.04, 0.675, -0.115),
    ], 0.0028, p.outline));

    // Straight tapered leg
    const legGeo = new THREE.CylinderGeometry(0.072, 0.058, 0.54, 24);
    const leg = new THREE.Mesh(legGeo, jeansMat);
    leg.position.set(side * 0.084, 0.345, 0);
    root.add(tagPart(leg, 51 + idx));

    // Rolled denim cuff hem
    const cuffGeo = new THREE.CylinderGeometry(0.064, 0.064, 0.044, 24);
    const cuff = new THREE.Mesh(cuffGeo, jeansMat);
    cuff.position.set(side * 0.084, 0.085, 0);
    root.add(tagPart(cuff, 53 + idx));

    // Rounded low-top white sneaker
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

    // Crisp shoelace bars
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
    handArm.position.set(side * 0.34, -0.25, 0);
    handArm.rotation.z = -side * 0.62;
    handArm.rotation.x = -0.32;

    const sleeveGeo = new THREE.CylinderGeometry(0.074, 0.098, 0.48, 20);
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    sleeve.position.set(0, -0.16, 0);
    handArm.add(tagPart(sleeve, 70 + idx));

    const cuffGeo = new THREE.CylinderGeometry(0.07, 0.076, 0.048, 20);
    const cuff = new THREE.Mesh(cuffGeo, hoodieMat);
    cuff.position.set(0, 0.072, 0);
    handArm.add(tagPart(cuff, 72 + idx));

    const hand = buildHandMesh(THREE, spec, side < 0, 80 + idx * 8);
    hand.scale.setScalar(1.38);
    hand.rotation.y = side * 1.4;
    hand.rotation.z = Math.PI;
    hand.position.set(0, 0.135, 0);
    handArm.add(hand);

    povGroup.add(handArm);
  });

  return povGroup;
}
