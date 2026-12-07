/**
 * Procedural 3D Soft-Clay / PBR Stylized Character Builder (Three.js)
 * Iteration 19 (matched against charter_1_design.jpg):
 *  - Chunky white low-top sneakers: flat-bottomed upper + matching sole outline (no pedestal plate)
 *  - Relaxed closed hands (fingers together, palm to thigh), slimmer sleeves
 *  - Thick hood roll under the chin (no bare neck), slimmer legs with a visible gap
 *  - Bigger button nose, larger outlined eyes, thicker brows, fuller cheeks
 *  - Clean side-view hairline: sideburn in front of the ear, arc above the ear, nape at the back
 *  - POV: thicker sleeves, bigger spread hands from the lower corners
 * Iteration 15:
 *  - Smooth oval lower jaw (p=2.05 bottom + 10% taper) while keeping full upper temples (p=2.44) — eliminates boxy lower cheeks!
 *  - Eye & eyebrow Z conformed cleanly to skull surface (eye z=0.170, brow z=0.167) -> ZERO Side-profile eyeball protrusion!
 *  - Tighter nose-to-mouth vertical harmony (mouth y=-0.068, chin clean below) + richer warm rosy cheek blush
 *  - Swapped drawstring ExtrudeGeometry axes so wide cream ribbon face points toward +Z Front & 3/4 views!
 *  - Crisp sneaker outsole contour rim + brighter off-white upper + grounded soft studio foot contact shadow decals
 *  - Slightly fuller POV cuffs & curved fingers matching F2 REF scale
 */

export function createBlushTexture(THREE, hex) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, hex + 'dc');
  grad.addColorStop(0.68, hex + '84');
  grad.addColorStop(1, hex + '00');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(size / 2, size / 2, size * 0.46, size * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#a5463b40';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(size / 2 + i * 9 - 5, size / 2 + 7);
    ctx.lineTo(size / 2 + i * 9 + 5, size / 2 - 7);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createEyeTexture(THREE, irisScale = 1.0, expression = 'neutral') {
  const w = 256;
  const h = 320;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const cx = w / 2;
  const cy = h / 2;
  const rx = w * 0.44;
  const ry = h * 0.45;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  const irisR = w * 0.36 * irisScale;
  const irisY = cy + (expression === 'neutral' ? 3 : 0);
  const irisGrad = ctx.createRadialGradient(cx, irisY, irisR * 0.22, cx, irisY, irisR);
  irisGrad.addColorStop(0, '#783c24');
  irisGrad.addColorStop(0.76, '#582716');
  irisGrad.addColorStop(1, '#32140b');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, irisY, irisR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#150c09';
  ctx.beginPath();
  ctx.arc(cx, irisY, irisR * 0.48, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx - irisR * 0.34, irisY - irisR * 0.35, w * 0.085, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#2e1a13';
  ctx.lineWidth = 7.0;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx - 3, ry - 3, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#291711';
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 1.02 * Math.PI, 1.98 * Math.PI);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFloorContactShadowTexture(THREE) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size * 0.48);
  g.addColorStop(0, 'rgba(60, 52, 48, 0.20)');
  g.addColorStop(0.55, 'rgba(60, 52, 48, 0.08)');
  g.addColorStop(1, 'rgba(60, 52, 48, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createClayMaterial(THREE, colorHex, roughness = 0.85, emissiveHex = null, emissiveIntensity = 0.22) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    roughness,
    metalness: 0.0,
    ...(emissiveHex ? { emissive: new THREE.Color(emissiveHex), emissiveIntensity } : {}),
  });
}

export function tagPart(mesh, objectId, noNormalOutline = false) {
  mesh.userData.objectId = objectId;
  mesh.userData.noNormalOutline = noNormalOutline;
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  return mesh;
}

export function makeTubeSeam(THREE, points, radius = 0.0020, colorHex = '#2a1d19') {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, 24, radius, 6, false);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex) });
  const m = new THREE.Mesh(geo, mat);
  m.userData.noOutline = true;
  return m;
}

/**
 * Pill-oval skull: straightish vertical temples above (p=2.44), smooth oval jawline & chin below (p=2.05 + 9% taper)
 */
export const HEAD_RX = 0.174;
export const HEAD_RY = 0.225;
export const HEAD_RZ = 0.176;

export function headShapeAt(nx, ny, nz) {
  const r = Math.hypot(nx, ny, nz) || 1;
  const ux = nx / r;
  const uy = ny / r;
  const uz = nz / r;
  // Balanced blend between upper pill (2.46) and soft oval lower jaw (2.26)
  const wTop = 0.5 + 0.5 * Math.tanh(uy * 3.0);
  const p = 2.36 * (1 - wTop) + 2.46 * wTop;
  const normP = Math.pow(Math.pow(Math.abs(ux), p) + Math.pow(Math.abs(uy), p) + Math.pow(Math.abs(uz), p), 1 / p);
  let x = (ux / normP) * HEAD_RX;
  let y = (uy / normP) * HEAD_RY;
  let z = (uz / normP) * HEAD_RZ;

  if (y < -0.025) {
    const t = (-y - 0.025) / (HEAD_RY - 0.025);
    const taperX = 1.0 - 0.035 * Math.pow(t, 1.8);
    const taperZ = 1.0 - 0.055 * Math.pow(t, 1.8);
    x *= taperX;
    z *= taperZ;
  }
  return [x, y, z];
}

export function buildSculptedHairGeometry(THREE) {
  const segU = 180;
  const segV = 48;
  const positions = [];
  const indices = [];

  function hairlineY(phi) {
    const a = Math.abs(phi);
    let baseY;
    if (a < 0.84) {
      baseY = 0.130 - 0.015 * Math.pow(a / 0.84, 2);
      const phase = (a * Math.PI) / 0.185;
      const lobe = Math.pow(0.5 + 0.5 * Math.cos(phase), 0.56);
      const env = 1.0 - 0.10 * Math.pow(a / 0.84, 2);
      baseY -= 0.040 * lobe * env;
    } else if (a < 1.06) {
      // temple -> sideburn (in front of the ear)
      const t = (a - 0.84) / (1.06 - 0.84);
      const s = t * t * (3 - 2 * t);
      baseY = 0.092 * (1 - s) + (-0.012) * s;
    } else if (a < 1.30) {
      baseY = -0.012 - 0.008 * Math.sin(((a - 1.06) / 0.24) * Math.PI);
    } else if (a < 1.42) {
      // sideburn -> lift up over the top of the ear
      const t = (a - 1.30) / (1.42 - 1.30);
      const s = t * t * (3 - 2 * t);
      baseY = -0.012 * (1 - s) + 0.050 * s;
    } else if (a < 1.86) {
      // clean arc above the ear
      const t = (a - 1.42) / (1.86 - 1.42);
      baseY = 0.050 + 0.006 * Math.sin(t * Math.PI);
    } else if (a < 2.30) {
      // behind the ear -> down to the nape
      const t = (a - 1.86) / (2.30 - 1.86);
      const s = t * t * (3 - 2 * t);
      baseY = 0.050 * (1 - s) + (-0.110) * s;
    } else {
      const t = (a - 2.30) / (Math.PI - 2.30);
      baseY = -0.110 - 0.008 * Math.sin(t * Math.PI * 0.5);
    }
    const ny = Math.max(-0.96, Math.min(0.96, baseY / HEAD_RY));
    return Math.acos(ny);
  }

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const phi = -Math.PI + (iu / segU) * Math.PI * 2;
      const thMax = hairlineY(phi);
      const isInner = v > 0.92;
      const tEdge = isInner ? 1.0 : v / 0.92;
      const th = tEdge * thMax;
      const ny = Math.cos(th);
      const bx = isInner ? 0.992 : 1.064;
      const by = isInner ? 0.992 : 1.040 + 0.050 * Math.pow(Math.max(0, ny), 1.5);
      const bz = isInner ? 0.992 : 1.052;

      const sinT = Math.sin(th);
      const nx = sinT * Math.sin(phi);
      const nz = sinT * Math.cos(phi);

      const [hx, hy, hz] = headShapeAt(nx, ny, nz);
      positions.push(hx * bx, hy * by + 0.002, hz * bz - 0.002);
    }
  }

  const row = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildEyebrowMesh(THREE, hairMat) {
  // Strongly curved backward along Z (-0.011 ends) so brows wrap temple depth cleanly with zero Side protrusion!
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.035, -0.002, -0.010),
    new THREE.Vector3(-0.012, 0.004, 0.000),
    new THREE.Vector3(0.012, 0.004, 0.000),
    new THREE.Vector3(0.035, -0.002, -0.010),
  ]);
  const geo = new THREE.TubeGeometry(curve, 20, 0.0105, 10, false);
  const g = new THREE.Group();
  g.add(tagPart(new THREE.Mesh(geo, hairMat), 16, true));
  const capGeo = new THREE.SphereGeometry(0.0102, 10, 8);
  [-1, 1].forEach((s) => {
    const cap = new THREE.Mesh(capGeo, hairMat);
    cap.position.set(s * 0.035, -0.002, -0.010);
    g.add(tagPart(cap, 16, true));
  });
  return g;
}

export function buildHandMesh(THREE, spec, sideSign = 1, baseObjId = 30) {
  const p = spec.palette;
  const skinMat = createClayMaterial(THREE, p.skin, 0.84);
  const hand = new THREE.Group();

  const palmGeo = new THREE.SphereGeometry(0.058, 22, 18);
  const pPos = palmGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    let x = pPos.getX(i);
    let y = pPos.getY(i);
    let z = pPos.getZ(i);
    const ny = (y + 0.058) / 0.116;
    const taper = 0.86 + 0.18 * Math.sin(ny * Math.PI * 0.85);
    x *= 0.56;
    z *= 0.88 * taper;
    y *= 1.12;
    pPos.setXYZ(i, x, y, z);
  }
  palmGeo.computeVertexNormals();
  hand.add(tagPart(new THREE.Mesh(palmGeo, skinMat), baseObjId));

  const thumbGroup = new THREE.Group();
  thumbGroup.position.set(-sideSign * 0.015, -0.012, 0.042);
  thumbGroup.rotation.x = 0.42;
  thumbGroup.rotation.z = -sideSign * 0.52;
  const t1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.0144, 0.036, 8, 12), skinMat);
  t1.position.set(0, -0.020, 0);
  thumbGroup.add(tagPart(t1, baseObjId + 1));
  const t2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.0126, 0.028, 8, 12), skinMat);
  t2.position.set(sideSign * 0.004, -0.048, 0.004);
  t2.rotation.z = sideSign * 0.18;
  thumbGroup.add(tagPart(t2, baseObjId + 1));
  hand.add(thumbGroup);

  const fingerData = [
    { z: 0.030, len1: 0.046, len2: 0.034, r: 0.0128, spread: 0.035, curl1: -0.06, curl2: 0.30 },
    { z: 0.010, len1: 0.052, len2: 0.038, r: 0.0132, spread: 0.010, curl1: -0.05, curl2: 0.34 },
    { z: -0.010, len1: 0.048, len2: 0.035, r: 0.0128, spread: -0.012, curl1: -0.04, curl2: 0.38 },
    { z: -0.029, len1: 0.038, len2: 0.028, r: 0.0116, spread: -0.040, curl1: -0.02, curl2: 0.42 },
  ];

  fingerData.forEach((fd, i) => {
    const fg = new THREE.Group();
    fg.position.set(sideSign * 0.005, -0.048, fd.z);
    fg.rotation.x = fd.spread;
    fg.rotation.z = -sideSign * fd.curl1;

    const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(fd.r, fd.len1, 8, 12), skinMat);
    seg1.position.set(0, -fd.len1 * 0.5, 0);
    fg.add(tagPart(seg1, baseObjId + 2 + i));

    const fg2 = new THREE.Group();
    fg2.position.set(0, -fd.len1, 0);
    fg2.rotation.z = -sideSign * fd.curl2;
    const seg2 = new THREE.Mesh(new THREE.CapsuleGeometry(fd.r * 0.88, fd.len2, 8, 12), skinMat);
    seg2.position.set(0, -fd.len2 * 0.5, 0);
    fg2.add(tagPart(seg2, baseObjId + 2 + i));
    fg.add(fg2);

    hand.add(fg);
  });

  return hand;
}

export function buildSmoothSleeveGeometry(THREE, side) {
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.128, 1.302, -0.004),
    new THREE.Vector3(side * 0.210, 1.135, 0.003),
    new THREE.Vector3(side * 0.278, 0.935, 0.010),
    new THREE.Vector3(side * 0.308, 0.822, 0.014),
  ]);

  const segT = 30;
  const segR = 24;
  const frames = path.computeFrenetFrames(segT, false);
  const positions = [];
  const indices = [];

  for (let it = 0; it <= segT; it++) {
    const t = it / segT;
    const pt = path.getPointAt(t);
    const N = frames.normals[it];
    const B = frames.binormals[it];
    let r;
    if (t < 0.08) r = 0.052;
    else if (t < 0.60) r = 0.052 + 0.007 * Math.sin(((t - 0.08) / 0.52) * Math.PI * 0.55);
    else r = 0.059 - 0.007 * ((t - 0.60) / 0.40);

    if (it === 0) r *= 0.84;
    if (it === segT) r *= 0.88;

    for (let ir = 0; ir <= segR; ir++) {
      const a = (ir / segR) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const vx = pt.x + (N.x * ca + B.x * sa) * r;
      const vy = pt.y + (N.y * ca + B.y * sa) * r;
      const vz = pt.z + (N.z * ca + B.z * sa) * r * 0.90;
      positions.push(vx, vy, vz);
    }
  }

  const row = segR + 1;
  for (let it = 0; it < segT; it++) {
    for (let ir = 0; ir < segR; ir++) {
      const a = it * row + ir;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---- Chunky white low-top sneaker (shared footprint for upper + sole) ----
export const SHOE_HEEL = -0.095;
export const SHOE_TOE = 0.178;
export const SHOE_LEN = SHOE_TOE - SHOE_HEEL;
export const SHOE_BASE = 0.026;

export function shoeHalfWidth(tz) {
  // tz: 0 = heel, 1 = toe
  const heel = 0.050;
  const ball = 0.064;
  if (tz < 0.62) {
    const t = tz / 0.62;
    return heel + (ball - heel) * Math.sin(t * Math.PI * 0.5);
  }
  const t = (tz - 0.62) / 0.38;
  return ball - 0.010 * t * t;
}

export function shoeHeight(tz) {
  const sm = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  return 0.062 + 0.036 * (1 - sm(0.30, 0.90, tz));
}

function buildSneakerSoleGeometry(THREE) {
  const N = 72;
  const p = 2.7;
  const shape = new THREE.Shape();
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    const c = Math.cos(t);
    const sn = Math.sin(t);
    const n = Math.pow(Math.pow(Math.abs(c), p) + Math.pow(Math.abs(sn), p), 1 / p);
    const ux = c / n;
    const uz = sn / n;
    const tz = (uz + 1) * 0.5;
    const x = ux * (shoeHalfWidth(tz) + 0.003);
    const z = SHOE_HEEL - 0.003 + tz * (SHOE_LEN + 0.006);
    if (i === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: SHOE_BASE - 0.004,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 3,
    curveSegments: 12,
  });
  // shape lies in XY with Y = forward; map to XZ with +Z forward, extrude upward
  geo.rotateX(Math.PI / 2);
  geo.scale(1, -1, 1);
  geo.translate(0, 0.002, 0);
  geo.computeVertexNormals();
  return geo;
}

function buildUnifiedSneakerUpperGeometry(THREE) {
  const geo = new THREE.SphereGeometry(1.0, 40, 28);
  const pos = geo.attributes.position;
  const p = 2.7;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = Math.pow(Math.pow(Math.abs(x), p) + Math.pow(Math.abs(y), p) + Math.pow(Math.abs(z), p), 1 / p) || 1;
    const ux = x / n;
    const uy = y / n;
    const uz = z / n;
    const tz = (uz + 1) * 0.5;
    const outZ = SHOE_HEEL + tz * SHOE_LEN;
    const hw = shoeHalfWidth(tz);
    const h = shoeHeight(tz);
    const outY = SHOE_BASE - 0.002 + Math.max(0, uy) * h;
    const outX = ux * hw;
    pos.setXYZ(i, outX, outY, outZ);
  }
  geo.computeVertexNormals();
  return geo;
}

export function shoeTopY(z) {
  const tz = (z - SHOE_HEEL) / SHOE_LEN;
  return SHOE_BASE + shoeHeight(tz);
}

export function buildHead(THREE, spec, expression = 'neutral', withHair = true, blushTex = null) {
  const p = spec.palette;
  const skinMat = createClayMaterial(THREE, p.skin, 0.85);
  const earInnerMat = createClayMaterial(THREE, p.skinShadow, 0.88);
  const hairMat = createClayMaterial(THREE, p.hair, 0.82);
  const headGroup = new THREE.Group();

  const headGeo = new THREE.SphereGeometry(1.0, 68, 52);
  const pos = headGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = headShapeAt(pos.getX(i), pos.getY(i), pos.getZ(i));
    pos.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  headGroup.add(tagPart(new THREE.Mesh(headGeo, skinMat), 10));

  const earGeo = new THREE.SphereGeometry(0.052, 24, 18);
  earGeo.scale(0.62, 1.18, 0.44);
  const earCavityGeo = new THREE.SphereGeometry(0.028, 16, 12);
  earCavityGeo.scale(0.45, 0.96, 0.34);

  [-1, 1].forEach((side, idx) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.178, -0.026, -0.015);
    ear.rotation.y = side * -0.18;
    headGroup.add(tagPart(ear, 11 + idx));

    const cavity = new THREE.Mesh(earCavityGeo, earInnerMat);
    cavity.position.set(side * 0.180, -0.026, 0.002);
    cavity.rotation.y = side * -0.18;
    cavity.userData.noOutline = true;
    headGroup.add(cavity);

    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.183, 0.004, 0.002),
      new THREE.Vector3(side * 0.189, -0.026, 0.005),
      new THREE.Vector3(side * 0.180, -0.048, 0.003),
    ], 0.0018, '#6b3e29'));
  });

  if (withHair) {
    const hairGeo = buildSculptedHairGeometry(THREE);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    headGroup.add(tagPart(hair, 15));
  }

  if (blushTex) {
    const bMat = new THREE.MeshBasicMaterial({ map: blushTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    [-1, 1].forEach((side) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.092, 0.056), bMat);
      b.position.set(side * 0.090, -0.058, 0.155);
      b.rotation.y = side * 0.46;
      b.rotation.x = 0.08;
      b.userData.noOutline = true;
      headGroup.add(b);
    });
  }

  // Softly rounded button/bridge nose blended smoothly into face
  const nosePts = [
    new THREE.Vector2(0.001, -0.019),
    new THREE.Vector2(0.016, -0.015),
    new THREE.Vector2(0.019, -0.005),
    new THREE.Vector2(0.013, 0.010),
    new THREE.Vector2(0.007, 0.022),
    new THREE.Vector2(0.001, 0.028),
  ];
  void nosePts;
  const noseGeo = new THREE.SphereGeometry(0.026, 24, 18);
  noseGeo.scale(1.0, 0.92, 1.0);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, -0.038, 0.172);
  headGroup.add(tagPart(nose, 10, true));

  // Expressive vertical-oval eyes matching exact cropA_debug.png RED circle positions (x=+-0.064, y=-0.007)
  const irisScale = expression === 'scared' ? 0.54 : expression === 'uncanny_wide_smile' ? 0.62 : 1.0;
  const eyeTex = createEyeTexture(THREE, irisScale, expression);
  const eyeMat = new THREE.MeshBasicMaterial({
    map: eyeTex,
    transparent: true,
    alphaTest: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });

  const eyePlane = new THREE.PlaneGeometry(0.094, 0.110, 10, 10);
  const ep = eyePlane.attributes.position;
  for (let i = 0; i < ep.count; i++) {
    const ex = ep.getX(i);
    const ey = ep.getY(i);
    ep.setZ(i, -(ex * ex * 1.9 + ey * ey * 1.1));
  }
  eyePlane.computeVertexNormals();

  [-1, 1].forEach((side) => {
    const eyeMesh = new THREE.Mesh(eyePlane, eyeMat);
    eyeMesh.position.set(side * 0.064, -0.004, 0.173);
    eyeMesh.rotation.y = side * 0.34;
    eyeMesh.userData.noOutline = true;
    headGroup.add(eyeMesh);

    const brow = buildEyebrowMesh(THREE, hairMat);
    if (expression === 'scared') {
      brow.position.set(side * 0.062, 0.065, 0.167);
      brow.rotation.z = -side * 0.34;
    } else if (expression === 'uncanny_wide_smile') {
      brow.position.set(side * 0.062, 0.071, 0.166);
      brow.rotation.z = -side * 0.05;
    } else {
      brow.position.set(side * 0.064, 0.058, 0.168);
      brow.rotation.z = side * 0.02;
    }
    brow.rotation.y = side * 0.28;
    headGroup.add(brow);
  });

  if (expression === 'scared') {
    const mBg = new THREE.Mesh(
      new THREE.CircleGeometry(0.044, 24, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: '#451614' })
    );
    mBg.scale.set(1.26, 1.22, 1);
    mBg.position.set(0, -0.108, 0.165);
    mBg.userData.noOutline = true;
    headGroup.add(mBg);

    const teethArc = new THREE.Mesh(
      new THREE.CircleGeometry(0.034, 20, 0.15 * Math.PI, 0.70 * Math.PI),
      new THREE.MeshBasicMaterial({ color: '#faf8f6' })
    );
    teethArc.scale.set(1.15, 0.45, 1);
    teethArc.position.set(0, -0.080, 0.168);
    teethArc.userData.noOutline = true;
    headGroup.add(teethArc);

    const tongue = new THREE.Mesh(
      new THREE.CircleGeometry(0.022, 16, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: '#d45a5a' })
    );
    tongue.position.set(0, -0.108, 0.169);
    tongue.userData.noOutline = true;
    headGroup.add(tongue);

    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.052, -0.108, 0.160),
      new THREE.Vector3(0.0, -0.058, 0.172),
      new THREE.Vector3(0.052, -0.108, 0.160),
    ], 0.0020, p.outline));
    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.052, -0.108, 0.160),
      new THREE.Vector3(0.0, -0.110, 0.172),
      new THREE.Vector3(0.052, -0.108, 0.160),
    ], 0.0020, p.outline));
  } else if (expression === 'uncanny_wide_smile') {
    const grinShape = new THREE.Shape();
    grinShape.moveTo(-0.088, 0.0);
    grinShape.quadraticCurveTo(0, -0.018, 0.088, 0.0);
    grinShape.bezierCurveTo(0.090, -0.088, -0.090, -0.088, -0.088, 0.0);

    const grinDark = new THREE.Mesh(
      new THREE.ShapeGeometry(grinShape, 24),
      new THREE.MeshBasicMaterial({ color: p.outline })
    );
    grinDark.scale.setScalar(1.06);
    grinDark.position.set(0, -0.052, 0.166);
    grinDark.userData.noOutline = true;
    headGroup.add(grinDark);

    const grinTeeth = new THREE.Mesh(
      new THREE.ShapeGeometry(grinShape, 24),
      new THREE.MeshBasicMaterial({ color: '#fbf9f7' })
    );
    grinTeeth.scale.setScalar(0.95);
    grinTeeth.position.set(0, -0.054, 0.168);
    grinTeeth.userData.noOutline = true;
    headGroup.add(grinTeeth);

    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.078, -0.080, 0.169),
      new THREE.Vector3(0, -0.090, 0.177),
      new THREE.Vector3(0.078, -0.080, 0.169),
    ], 0.0018, p.outline));
  } else {
    headGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.044, -0.082, 0.160),
      new THREE.Vector3(0, -0.090, 0.170),
      new THREE.Vector3(0.044, -0.082, 0.160),
    ], 0.0022, '#4a271b'));
  }

  return headGroup;
}

export function buildCharacter(THREE, spec, expression = 'neutral', blushTex = null) {
  const p = spec.palette;
  const skinMat = createClayMaterial(THREE, p.skin, 0.85);
  const chinShadowMat = createClayMaterial(THREE, p.skinShadow, 0.88);
  const hoodieMat = createClayMaterial(THREE, p.hoodie, 0.86);
  const shirtMat = createClayMaterial(THREE, p.undershirt, 0.78, p.undershirt, 0.25);
  const drawMat = createClayMaterial(THREE, p.drawstring, 0.72, p.drawstring, 0.35);
  const jeansMat = createClayMaterial(THREE, p.jeans, 0.88);
  const shoeMat = createClayMaterial(THREE, p.sneakers, 0.78);
  const soleMat = createClayMaterial(THREE, p.sneakerSole, 0.82, p.sneakerSole, 0.28);
  const shadowTex = createFloorContactShadowTexture(THREE);
  const root = new THREE.Group();

  const head = buildHead(THREE, spec, expression, true, blushTex);
  head.position.set(0, 1.615, 0);
  root.add(head);

  const neckGeo = new THREE.CylinderGeometry(0.062, 0.074, 0.095, 24);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, 1.376, -0.003);
  root.add(tagPart(neck, 20));

  const neckShadowGeo = new THREE.CylinderGeometry(0.064, 0.067, 0.032, 24);
  const neckShadow = new THREE.Mesh(neckShadowGeo, chinShadowMat);
  neckShadow.position.set(0, 1.404, -0.002);
  root.add(tagPart(neckShadow, 20, true));

  const collarGeo = new THREE.TorusGeometry(0.072, 0.012, 12, 24);
  collarGeo.rotateX(Math.PI / 2 + 0.38);
  const collar = new THREE.Mesh(collarGeo, shirtMat);
  collar.position.set(0, 1.348, 0.020);
  root.add(tagPart(collar, 21));

  const torsoPts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.156, 0.0),
    new THREE.Vector2(0.162, 0.026),
    new THREE.Vector2(0.156, 0.048),
    new THREE.Vector2(0.180, 0.096),
    new THREE.Vector2(0.175, 0.250),
    new THREE.Vector2(0.162, 0.400),
    new THREE.Vector2(0.146, 0.482),
    new THREE.Vector2(0.108, 0.526),
    new THREE.Vector2(0.078, 0.548),
    new THREE.Vector2(0.001, 0.548),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 42);
  torsoGeo.scale(1.0, 1.0, 0.77);
  const torso = new THREE.Mesh(torsoGeo, hoodieMat);
  torso.position.set(0, 0.816, 0.002);
  root.add(tagPart(torso, 22));

  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(-0.156, 0.864, 0.020),
    new THREE.Vector3(-0.088, 0.858, 0.108),
    new THREE.Vector3(0.0, 0.856, 0.122),
    new THREE.Vector3(0.088, 0.858, 0.108),
    new THREE.Vector3(0.156, 0.864, 0.020),
  ], 0.0019, p.outline));
  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(-0.156, 0.864, -0.020),
    new THREE.Vector3(-0.088, 0.858, -0.106),
    new THREE.Vector3(0.0, 0.856, -0.120),
    new THREE.Vector3(0.088, 0.858, -0.106),
    new THREE.Vector3(0.156, 0.864, -0.020),
  ], 0.0019, p.outline));

  [-1, 1].forEach((side) => {
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.070, 0.985, 0.118),
      new THREE.Vector3(side * 0.098, 0.942, 0.108),
      new THREE.Vector3(side * 0.118, 0.874, 0.096),
    ], 0.0012, '#b92321'));
  });
  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(-0.070, 0.985, 0.118),
    new THREE.Vector3(0.0, 0.988, 0.129),
    new THREE.Vector3(0.070, 0.985, 0.118),
  ], 0.0012, '#b92321'));

  const hoodCollarGeo = new THREE.TorusGeometry(0.100, 0.029, 18, 36);
  hoodCollarGeo.rotateX(Math.PI / 2 + 0.38);
  const hoodCollar = new THREE.Mesh(hoodCollarGeo, hoodieMat);
  hoodCollar.position.set(0, 1.372, -0.022);
  root.add(tagPart(hoodCollar, 24));

  const hoodBackGeo = new THREE.SphereGeometry(0.146, 30, 24);
  const hbPos = hoodBackGeo.attributes.position;
  for (let i = 0; i < hbPos.count; i++) {
    let x = hbPos.getX(i);
    let y = hbPos.getY(i);
    let z = hbPos.getZ(i);
    const ny = (y + 0.146) / 0.292;
    const wScale = 0.88 + 0.28 * Math.sin(ny * Math.PI * 0.85);
    x *= wScale;
    y *= 0.74;
    z *= 0.39 * (0.55 + 0.65 * Math.pow(ny, 0.9));
    hbPos.setXYZ(i, x, y, z);
  }
  hoodBackGeo.computeVertexNormals();
  const hoodBack = new THREE.Mesh(hoodBackGeo, hoodieMat);
  hoodBack.position.set(0, 1.318, -0.112);
  hoodBack.rotation.x = 0.08;
  root.add(tagPart(hoodBack, 24));

  // Cream-white flat ribbon drawstrings: wide axis (-0.0075..+0.0075) oriented in X across +Z chest!
  [-1, 1].forEach((side, idx) => {
    const ribbonShape = new THREE.Shape();
    ribbonShape.moveTo(-0.0026, -0.0074);
    ribbonShape.lineTo(0.0026, -0.0074);
    ribbonShape.lineTo(0.0026, 0.0074);
    ribbonShape.lineTo(-0.0026, 0.0074);
    ribbonShape.closePath();

    // Rotate Frenet axis smoothly by using a 3-point chest curve with slight X/Z curvature
    const dsCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.036, 1.326, 0.112),
      new THREE.Vector3(side * 0.039, 1.258, 0.125),
      new THREE.Vector3(side * 0.041, 1.166, 0.130),
    ]);
    // Build facing front flat ribbon directly so wide face ALWAYS points toward +Z Front!
    const pts = dsCurve.getPoints(18);
    const rPos = [];
    const rIdx = [];
    const hw = 0.0072;
    const ht = 0.0030;
    pts.forEach((pt, pi) => {
      // Rounded ends
      const wFactor = pi === pts.length - 1 ? 0.65 : 1.0;
      const w = hw * wFactor;
      rPos.push(
        pt.x - w, pt.y, pt.z - ht,
        pt.x + w, pt.y, pt.z - ht,
        pt.x + w, pt.y, pt.z + ht,
        pt.x - w, pt.y, pt.z + ht
      );
    });
    for (let pi = 0; pi < pts.length - 1; pi++) {
      const a = pi * 4;
      const b = a + 4;
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        rIdx.push(a + k, b + k, a + k2);
        rIdx.push(a + k2, b + k, b + k2);
      }
    }
    const dsGeo = new THREE.BufferGeometry();
    dsGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    dsGeo.setIndex(rIdx);
    dsGeo.computeVertexNormals();
    root.add(tagPart(new THREE.Mesh(dsGeo, drawMat), 25 + idx, true));
  });

  [-1, 1].forEach((side, idx) => {
    const sleeveGeo = buildSmoothSleeveGeometry(THREE, side);
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    root.add(tagPart(sleeve, 22));

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.048, 24), hoodieMat);
    cuff.position.set(side * 0.312, 0.800, 0.016);
    cuff.rotation.z = side * 0.18;
    root.add(tagPart(cuff, 29 + idx));

    const hand = buildHandMesh(THREE, spec, side, 30 + idx * 8);
    hand.scale.setScalar(1.22);
    hand.position.set(side * 0.334, 0.716, 0.020);
    hand.rotation.z = side * 0.14;
    hand.rotation.y = side * 0.12;
    root.add(hand);
  });

  const hipGeo = new THREE.CylinderGeometry(0.156, 0.152, 0.135, 32);
  hipGeo.scale(1.0, 1.0, 0.65);
  const pelvis = new THREE.Mesh(hipGeo, jeansMat);
  pelvis.position.set(0, 0.768, 0);
  root.add(tagPart(pelvis, 50, true));

  const crotchCap = new THREE.Mesh(new THREE.SphereGeometry(0.098, 24, 16), jeansMat);
  crotchCap.scale.set(1.40, 0.36, 0.95);
  crotchCap.position.set(0, 0.722, 0);
  root.add(tagPart(crotchCap, 50, true));

  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(0, 0.822, 0.102),
    new THREE.Vector3(0, 0.742, 0.102),
    new THREE.Vector3(-0.008, 0.712, 0.098),
  ], 0.0020, p.outline));

  const soleGeo = buildSneakerSoleGeometry(THREE);
  const shoeUpperGeo = buildUnifiedSneakerUpperGeometry(THREE);
  const contactMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });

  [-1, 1].forEach((side, idx) => {
    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.136, 0.808, 0.040),
      new THREE.Vector3(side * 0.114, 0.762, 0.088),
      new THREE.Vector3(side * 0.072, 0.818, 0.096),
    ], 0.0020, p.outline));

    root.add(makeTubeSeam(THREE, [
      new THREE.Vector3(side * 0.028, 0.798, -0.098),
      new THREE.Vector3(side * 0.106, 0.798, -0.088),
      new THREE.Vector3(side * 0.102, 0.722, -0.088),
      new THREE.Vector3(side * 0.066, 0.704, -0.092),
      new THREE.Vector3(side * 0.028, 0.722, -0.092),
      new THREE.Vector3(side * 0.028, 0.798, -0.098),
    ], 0.0020, p.outline));

    const legGeo = new THREE.CylinderGeometry(0.064, 0.057, 0.664, 24);
    const leg = new THREE.Mesh(legGeo, jeansMat);
    leg.position.set(side * 0.086, 0.428, 0);
    root.add(tagPart(leg, 50, true));

    const cuffGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.046, 24);
    const cuff = new THREE.Mesh(cuffGeo, jeansMat);
    cuff.position.set(side * 0.086, 0.122, 0);
    root.add(tagPart(cuff, 53 + idx));

    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(side * 0.092, 0.0, 0.030);
    shoeGroup.rotation.y = side * 0.10;

    // Grounded soft floor contact shadow decal beneath each sneaker
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.28), contactMat);
    contact.rotation.x = -Math.PI / 2;
    contact.position.set(-side * 0.015, -0.004, 0.025);
    contact.userData.noOutline = true;
    shoeGroup.add(contact);

    const sole = new THREE.Mesh(soleGeo, soleMat);
    shoeGroup.add(tagPart(sole, 57 + idx));

    const shoe = new THREE.Mesh(shoeUpperGeo, shoeMat);
    shoeGroup.add(tagPart(shoe, 55 + idx));

    // criss-cross laces sitting on the instep
    [0.040, 0.060, 0.080, 0.100].forEach((z, li) => {
      const w = 0.020 - li * 0.0015;
      const y0 = shoeTopY(z - 0.006) - 0.004;
      const y1 = shoeTopY(z + 0.006) - 0.004;
      shoeGroup.add(makeTubeSeam(THREE, [
        new THREE.Vector3(-w, y0 + 0.002, z - 0.006),
        new THREE.Vector3(0, Math.max(y0, y1) + 0.005, z),
        new THREE.Vector3(w, y1 + 0.002, z + 0.006),
      ], 0.0018, '#6d645e'));
      shoeGroup.add(makeTubeSeam(THREE, [
        new THREE.Vector3(w, y0 + 0.002, z - 0.006),
        new THREE.Vector3(0, Math.max(y0, y1) + 0.005, z),
        new THREE.Vector3(-w, y1 + 0.002, z + 0.006),
      ], 0.0018, '#6d645e'));
    });

    // toe-cap seam
    shoeGroup.add(makeTubeSeam(THREE, [
      new THREE.Vector3(-0.050, 0.040, 0.128),
      new THREE.Vector3(0.0, shoeTopY(0.138) - 0.006, 0.142),
      new THREE.Vector3(0.050, 0.040, 0.128),
    ], 0.0018, '#5c5551'));

    root.add(shoeGroup);
  });

  return root;
}

export function buildPOVHands(THREE, spec) {
  const p = spec.palette;
  const hoodieMat = createClayMaterial(THREE, p.hoodie, 0.86);
  const skinMat = createClayMaterial(THREE, p.skin, 0.84);
  const povGroup = new THREE.Group();

  [-1, 1].forEach((side, idx) => {
    const handArm = new THREE.Group();
    handArm.position.set(side * 0.43, -0.30, 0.04);
    handArm.rotation.z = side * 0.50;
    handArm.rotation.x = -0.22;

    const sleeveGeo = new THREE.CylinderGeometry(0.118, 0.170, 0.58, 24);
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    sleeve.position.set(0, -0.02, 0);
    handArm.add(tagPart(sleeve, 70 + idx));

    const cuffGeo = new THREE.CylinderGeometry(0.110, 0.120, 0.060, 24);
    const cuff = new THREE.Mesh(cuffGeo, hoodieMat);
    cuff.position.set(0, 0.272, 0);
    handArm.add(tagPart(cuff, 72 + idx));

    const hand = new THREE.Group();
    hand.scale.setScalar(1.36);
    hand.position.set(0, 0.378, 0.008);
    hand.rotation.x = -0.34;
    hand.rotation.y = side * 0.32;
    hand.rotation.z = -side * 0.14;
    const baseObj = 80 + idx * 8;

    const palmGeo = new THREE.SphereGeometry(0.064, 22, 18);
    palmGeo.scale(0.92, 1.06, 0.42);
    hand.add(tagPart(new THREE.Mesh(palmGeo, skinMat), baseObj));

    const thumbG = new THREE.Group();
    thumbG.position.set(-side * 0.042, 0.008, 0.008);
    thumbG.rotation.z = side * 0.95;
    thumbG.rotation.x = 0.24;
    const t1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.0145, 0.038, 8, 12), skinMat);
    t1.position.set(0, 0.022, 0);
    thumbG.add(tagPart(t1, baseObj + 1));
    const t2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.0128, 0.032, 8, 12), skinMat);
    t2.position.set(0, 0.054, -0.005);
    t2.rotation.x = -0.25;
    thumbG.add(tagPart(t2, baseObj + 1));
    hand.add(thumbG);

    const fSpecs = [
      { x: -side * 0.036, y: 0.052, len1: 0.048, len2: 0.036, r: 0.0138, fan: side * 0.32 },
      { x: -side * 0.012, y: 0.058, len1: 0.056, len2: 0.040, r: 0.0142, fan: side * 0.10 },
      { x:  side * 0.013, y: 0.055, len1: 0.051, len2: 0.037, r: 0.0136, fan: -side * 0.12 },
      { x:  side * 0.036, y: 0.046, len1: 0.040, len2: 0.030, r: 0.0124, fan: -side * 0.34 },
    ];
    fSpecs.forEach((f, fi) => {
      const fg = new THREE.Group();
      fg.position.set(f.x, f.y, 0);
      fg.rotation.z = f.fan;
      fg.rotation.x = -0.22;
      const s1 = new THREE.Mesh(new THREE.CapsuleGeometry(f.r, f.len1, 8, 12), skinMat);
      s1.position.set(0, f.len1 * 0.5, 0);
      fg.add(tagPart(s1, baseObj + 2 + fi));

      const fg2 = new THREE.Group();
      fg2.position.set(0, f.len1, 0);
      fg2.rotation.x = -0.48;
      const s2 = new THREE.Mesh(new THREE.CapsuleGeometry(f.r * 0.88, f.len2, 8, 12), skinMat);
      s2.position.set(0, f.len2 * 0.5, 0);
      fg2.add(tagPart(s2, baseObj + 2 + fi));
      fg.add(fg2);
      hand.add(fg);
    });

    handArm.add(hand);
    povGroup.add(handArm);
  });

  return povGroup;
}
