/**
 * Procedural 3D Graphic-Novel / Cel-Shaded Adult Character Builder (Three.js)
 * Exact 180 cm proportions & 78-deg Horror POV Hand Blueprints matching:
 *   - charter_2_design.png (180 cm full-body anatomical blueprint)
 *   - charter_2.1_design.png (Top-down/Side hand blueprint + 4x 78-deg POV insets)
 * Compatible with video_gen-3D-POV-plugin & video_gen-scroll-kaos-plugin
 */

export function createAdultCelMaterial(THREE, colorHex, shadowHex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uShadowColor: { value: new THREE.Color(shadowHex) },
      uLightDir: { value: new THREE.Vector3(0.42, 0.72, 0.55).normalize() },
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
        float band = smoothstep(-0.22, 0.30, ndl);
        float rim = pow(1.0 - max(dot(N, vec3(0.0, 0.0, 1.0)), 0.0), 3.0) * 0.10;
        vec3 col = mix(uShadowColor, uColor, band) + vec3(rim * 0.35);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function tagPart(mesh, objectId, noNormalOutline = false) {
  mesh.userData.objectId = objectId;
  mesh.userData.noNormalOutline = noNormalOutline;
  return mesh;
}

function makeTubeSeam(THREE, points, radius = 0.0022, colorHex = '#0f1114') {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, 16, radius, 6, false);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex) });
  const m = new THREE.Mesh(geo, mat);
  m.userData.noOutline = true;
  return m;
}

export function createAdultEyeTexture(THREE) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Almond eye shape
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(8, size * 0.54);
  ctx.quadraticCurveTo(size * 0.5, size * 0.24, size - 8, size * 0.54);
  ctx.quadraticCurveTo(size * 0.5, size * 0.78, 8, size * 0.54);
  ctx.closePath();
  ctx.clip();

  ctx.fillStyle = '#eceae6';
  ctx.fillRect(0, 0, size, size);

  // Iris & pupil
  ctx.fillStyle = '#332621';
  ctx.beginPath();
  ctx.arc(size / 2, size * 0.52, size * 0.19, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#110d0c';
  ctx.beginPath();
  ctx.arc(size / 2, size * 0.52, size * 0.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(size / 2 - 7, size * 0.46, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp upper lash line
  ctx.strokeStyle = '#121316';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(8, size * 0.54);
  ctx.quadraticCurveTo(size * 0.5, size * 0.24, size - 8, size * 0.54);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Realistic adult 5-finger hand (palm ~10 cm, fingers ~8.6 cm = ~19 cm total)
 * Extends along +Y from wrist (y=0) to fingertips (y=0.19)
 */
export function buildAdultHand(THREE, spec, isRight = true, baseObjId = 40, bendProfile = 'relaxed') {
  const p = spec.palette;
  const skinMat = createAdultCelMaterial(THREE, p.skin, p.skinShadow);
  const group = new THREE.Group();
  const s = isRight ? 1 : -1;

  // Sculpted trapezoidal anatomical palm (~10 cm long, wider at knuckles, narrower at wrist)
  const palmGeo = new THREE.SphereGeometry(0.05, 24, 18);
  const pPos = palmGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    let x = pPos.getX(i);
    let y = pPos.getY(i);
    let z = pPos.getZ(i);
    // Map y from [-0.05..0.05] to [0..0.10]
    const ny = (y + 0.05) / 0.10; // 0 wrist .. 1 knuckles
    const widthFactor = 0.64 + 0.24 * Math.sin(ny * Math.PI * 0.75);
    x *= widthFactor;
    z *= 0.26 * (1.0 - 0.15 * ny);
    y = ny * 0.098;
    pPos.setXYZ(i, x, y, z);
  }
  palmGeo.computeVertexNormals();
  group.add(tagPart(new THREE.Mesh(palmGeo, skinMat), baseObjId));

  // Thumb (angled outward from lower palm)
  const thumbGroup = new THREE.Group();
  thumbGroup.position.set(s * 0.032, 0.03, 0.004);
  thumbGroup.rotation.z = -s * (bendProfile === 'spread' ? 0.68 : 0.42);
  thumbGroup.rotation.x = bendProfile === 'grab' ? 0.55 : 0.15;

  const t1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.032, 6, 12), skinMat);
  t1.position.set(0, 0.02, 0);
  thumbGroup.add(tagPart(t1, baseObjId));

  const t2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.025, 6, 12), skinMat);
  t2.position.set(0, 0.048, bendProfile === 'grab' ? 0.008 : 0.002);
  t2.rotation.x = bendProfile === 'grab' ? 0.55 : 0.12;
  thumbGroup.add(tagPart(t2, baseObjId));
  group.add(thumbGroup);

  // 4 Fingers (index, middle, ring, pinky; ~8.6 cm max)
  const specs = [
    { x: s * 0.028, len1: 0.042, len2: 0.034, r: 0.009, spread: s * 0.16 },
    { x: s * 0.009, len1: 0.048, len2: 0.038, r: 0.0094, spread: s * 0.04 },
    { x: -s * 0.010, len1: 0.044, len2: 0.035, r: 0.009, spread: -s * 0.07 },
    { x: -s * 0.028, len1: 0.034, len2: 0.028, r: 0.008, spread: -s * 0.18 },
  ];

  specs.forEach((f, idx) => {
    const fGroup = new THREE.Group();
    fGroup.position.set(f.x, 0.094, 0);
    fGroup.rotation.z = bendProfile === 'spread' ? -f.spread : -f.spread * 0.35;
    const curl1 = bendProfile === 'grab' ? 0.65 : bendProfile === 'relaxed' ? 0.16 : 0.05;
    const curl2 = bendProfile === 'grab' ? 0.78 : bendProfile === 'relaxed' ? 0.22 : 0.06;
    fGroup.rotation.x = curl1;

    const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(f.r, f.len1, 6, 10), skinMat);
    seg1.position.set(0, f.len1 * 0.5, 0);
    fGroup.add(tagPart(seg1, baseObjId + 1 + idx));

    const seg2Group = new THREE.Group();
    seg2Group.position.set(0, f.len1, 0);
    seg2Group.rotation.x = curl2;
    const seg2 = new THREE.Mesh(new THREE.CapsuleGeometry(f.r * 0.86, f.len2, 6, 10), skinMat);
    seg2.position.set(0, f.len2 * 0.5, 0);
    seg2Group.add(tagPart(seg2, baseObjId + 1 + idx));

    fGroup.add(seg2Group);
    group.add(fGroup);
  });

  return group;
}

/**
 * High-res comic-inked face texture mapped to front of sculpted adult male head
 */
export function createAdultFaceTexture(THREE, spec) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // Base warm skin
  ctx.fillStyle = spec.palette.skin;
  ctx.fillRect(0, 0, size, size);

  // UV mapping on SphereGeometry: u=0.25..0.75 is front face (u=0.5 is center x=0)
  // Wait: in Three.js SphereGeometry, phi=0 is -X, phi=PI/2 is +Z (u=0.25), phi=PI is +X (u=0.5), phi=3PI/2 is -Z (u=0.75)!
  // Let's verify: x = -r*cos(phi)*sin(theta), z = r*sin(phi)*sin(theta).
  // At u=0.25 (phi=PI/2): x=0, z=+r (DEAD CENTER FRONT)!
  // Let's map face center to cx = size * 0.25 so SphereGeometry front (+Z) reads cleanly!
  // Better yet, rotate headGeo by -PI/2 around Y or map directly onto u=0.5 by building custom front UV or rotating mesh!
  // Even simpler: we rotate headGeo.rotateY(-Math.PI/2) so u=0.5 IS +Z (DEAD CENTER FRONT)!
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Subtle cheekbone & temple contour shading
  [-1, 1].forEach((side) => {
    const cheekGrad = ctx.createRadialGradient(
      cx + side * 66, cy + 28, 6,
      cx + side * 72, cy + 36, 48
    );
    cheekGrad.addColorStop(0, 'rgba(150, 98, 72, 0.34)');
    cheekGrad.addColorStop(1, 'rgba(150, 98, 72, 0)');
    ctx.fillStyle = cheekGrad;
    ctx.beginPath();
    ctx.ellipse(cx + side * 68, cy + 32, 34, 48, side * 0.25, 0, Math.PI * 2);
    ctx.fill();

    // Eye socket shadow
    const sockGrad = ctx.createRadialGradient(
      cx + side * 34, cy - 12, 4,
      cx + side * 34, cy - 10, 34
    );
    sockGrad.addColorStop(0, 'rgba(145, 92, 68, 0.32)');
    sockGrad.addColorStop(1, 'rgba(145, 92, 68, 0)');
    ctx.fillStyle = sockGrad;
    ctx.beginPath();
    ctx.arc(cx + side * 34, cy - 10, 32, 0, Math.PI * 2);
    ctx.fill();
  });

  // Jawline & chin shadow
  const jawGrad = ctx.createLinearGradient(0, cy + 72, 0, cy + 145);
  jawGrad.addColorStop(0, 'rgba(140, 88, 64, 0)');
  jawGrad.addColorStop(1, 'rgba(120, 72, 50, 0.45)');
  ctx.fillStyle = jawGrad;
  ctx.fillRect(cx - 120, cy + 70, 240, 85);

  // Straight dark eyebrows (angled slightly down toward center, serious expression)
  ctx.strokeStyle = '#18181c';
  ctx.lineCap = 'round';
  [-1, 1].forEach((side) => {
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx + side * 14, cy - 30);
    ctx.quadraticCurveTo(cx + side * 36, cy - 37, cx + side * 58, cy - 29);
    ctx.stroke();

    // Brow furrow line
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(70, 42, 30, 0.65)';
    ctx.beginPath();
    ctx.moveTo(cx + side * 7, cy - 30);
    ctx.lineTo(cx + side * 6, cy - 20);
    ctx.stroke();
    ctx.strokeStyle = '#18181c';
  });

  // Realistic detailed almond eyes
  [-1, 1].forEach((side) => {
    const ex = cx + side * 34;
    const ey = cy - 13;

    // Upper eyelid crease
    ctx.strokeStyle = 'rgba(85, 50, 36, 0.7)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(ex - 16, ey - 7);
    ctx.quadraticCurveTo(ex, ey - 13, ex + 16, ey - 7);
    ctx.stroke();

    // Eye white
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ex - 16, ey + 1);
    ctx.quadraticCurveTo(ex, ey - 10, ex + 16, ey + 1);
    ctx.quadraticCurveTo(ex, ey + 9, ex - 16, ey + 1);
    ctx.closePath();
    ctx.fillStyle = '#eceae5';
    ctx.fill();
    ctx.clip();

    // Iris & pupil
    ctx.fillStyle = '#33241e';
    ctx.beginPath();
    ctx.arc(ex, ey, 7.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f0b0a';
    ctx.beginPath();
    ctx.arc(ex, ey, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2.2, ey - 2.2, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp upper & subtle lower lash line
    ctx.strokeStyle = '#111215';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(ex - 16, ey + 1);
    ctx.quadraticCurveTo(ex, ey - 10, ex + 16, ey + 1);
    ctx.stroke();

    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(40, 26, 20, 0.65)';
    ctx.beginPath();
    ctx.moveTo(ex - 14, ey + 2);
    ctx.quadraticCurveTo(ex, ey + 9, ex + 14, ey + 2);
    ctx.stroke();
  });

  // Sculpted comic-ink nose bridge, nostril wings & under-nose shadow
  ctx.fillStyle = 'rgba(135, 82, 58, 0.35)';
  ctx.beginPath();
  ctx.moveTo(cx + 3, cy - 18);
  ctx.lineTo(cx + 8, cy + 25);
  ctx.lineTo(cx + 1, cy + 28);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#3a2319';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(cx - 4, cy - 12);
  ctx.lineTo(cx - 5, cy + 22);
  ctx.stroke();

  // Nostril & tip line
  ctx.strokeStyle = '#251712';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx - 10, cy + 26);
  ctx.quadraticCurveTo(cx - 5, cy + 30, cx, cy + 29);
  ctx.quadraticCurveTo(cx + 5, cy + 30, cx + 10, cy + 26);
  ctx.stroke();

  // Philtrum & structured serious mouth + lower lip shadow + chin cleft
  ctx.strokeStyle = 'rgba(110, 65, 48, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 3, cy + 34);
  ctx.lineTo(cx - 2, cy + 44);
  ctx.moveTo(cx + 3, cy + 34);
  ctx.lineTo(cx + 2, cy + 44);
  ctx.stroke();

  // Upper lip tint
  ctx.fillStyle = 'rgba(150, 88, 72, 0.55)';
  ctx.beginPath();
  ctx.moveTo(cx - 19, cy + 52);
  ctx.quadraticCurveTo(cx - 6, cy + 46, cx, cy + 49);
  ctx.quadraticCurveTo(cx + 6, cy + 46, cx + 19, cy + 52);
  ctx.lineTo(cx, cy + 54);
  ctx.closePath();
  ctx.fill();

  // Mouth line
  ctx.strokeStyle = '#251613';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - 20, cy + 52);
  ctx.quadraticCurveTo(cx, cy + 55, cx + 20, cy + 52);
  ctx.stroke();

  // Lower lip & chin shadow
  ctx.strokeStyle = 'rgba(100, 56, 42, 0.75)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - 11, cy + 62);
  ctx.quadraticCurveTo(cx, cy + 65, cx + 11, cy + 62);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(90, 52, 38, 0.55)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(cx - 8, cy + 84);
  ctx.quadraticCurveTo(cx, cy + 87, cx + 8, cy + 84);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createJointFlareTexture(THREE) {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const grad = ctx.createRadialGradient(cx, cx, 1, cx, cx, cx);
  grad.addColorStop(0, '#fff5cc');
  grad.addColorStop(0.22, '#ffaa33');
  grad.addColorStop(0.55, 'rgba(255, 136, 17, 0.35)');
  grad.addColorStop(1, 'rgba(255, 136, 17, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Chiseled 25 cm adult male head matching charter_2_design.png
 */
export function buildAdultHead(THREE, spec) {
  const p = spec.palette;
  const hairMat = createAdultCelMaterial(THREE, p.hair, p.hairShadow);
  const headGroup = new THREE.Group();

  // Rotate SphereGeometry by -PI/2 around Y so u=0.5 maps directly to +Z (front face!)
  const headGeo = new THREE.SphereGeometry(0.106, 56, 44);
  headGeo.rotateY(-Math.PI / 2);
  const pos = headGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    y *= 1.22;
    if (y < 0) {
      const t = Math.min(1, -y / 0.128);
      // Angular square-tapered jaw with defined cheekbones
      x *= 0.85 * (1.0 - 0.32 * t * t);
      z *= 0.94 * (1.0 - 0.18 * t * t);
    } else {
      x *= 0.87;
      z *= 0.96;
    }

    // Sculpt brow ridge & subtle straight nasal ridge in Z so side profile is crisp!
    if (z > 0.04 && Math.abs(x) < 0.022 && y > -0.036 && y < 0.025) {
      const noseProfile = Math.max(0, 1.0 - Math.abs(x) / 0.02) * ((0.025 - y) / 0.061);
      z += 0.017 * Math.pow(noseProfile, 0.8);
    }
    if (z > 0.04 && Math.abs(x) < 0.065 && y > 0.018 && y < 0.045) {
      z += 0.006 * (1.0 - Math.abs(x) / 0.065);
    }

    pos.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();

  const faceTex = createAdultFaceTexture(THREE, spec);
  const faceMat = new THREE.ShaderMaterial({
    uniforms: {
      tMap: { value: faceTex },
      uLightDir: { value: new THREE.Vector3(0.42, 0.72, 0.55).normalize() },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tMap;
      uniform vec3 uLightDir;
      varying vec3 vNormal;
      varying vec2 vUv;
      void main() {
        vec3 base = texture2D(tMap, vUv).rgb;
        float ndl = dot(normalize(vNormal), normalize(uLightDir));
        float shade = mix(0.76, 1.03, smoothstep(-0.25, 0.32, ndl));
        gl_FragColor = vec4(base * shade, 1.0);
      }
    `,
  });

  headGroup.add(tagPart(new THREE.Mesh(headGeo, faceMat), 10));

  // Ears
  const skinMat = createAdultCelMaterial(THREE, p.skin, p.skinShadow);
  const earGeo = new THREE.SphereGeometry(0.024, 16, 14);
  earGeo.scale(0.42, 1.12, 0.55);
  [-1, 1].forEach((side, idx) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.088, -0.008, -0.008);
    headGroup.add(tagPart(ear, 11 + idx));
  });

  // Layered textured dark swept hair with side-part & temple sideburns (matching charter_2_design.png)
  const hairGeo = new THREE.SphereGeometry(0.115, 64, 44, 0, Math.PI * 2, 0, Math.PI * 0.76);
  const hPos = hairGeo.attributes.position;
  for (let i = 0; i < hPos.count; i++) {
    let x = hPos.getX(i);
    let y = hPos.getY(i);
    let z = hPos.getZ(i);
    x *= 0.90;
    y *= 1.22;
    z *= 1.01;

    const angle = Math.atan2(x, z);
    const front = Math.max(0, Math.cos(angle));
    const side = Math.pow(Math.sin(angle), 2);
    const back = Math.max(0, -Math.cos(angle));

    // Side-parted swept waves on crown & natural hairline
    const crownSweep = y > 0.06 ? 0.012 * Math.sin(angle * 3.0 + 0.6) : 0;
    const partNotch = front * (angle > -0.25 && angle < 0.6 ? -0.016 * Math.cos((angle - 0.15) * 4.0) : 0.012);
    const minY = 0.064 * front + 0.006 * side - 0.072 * back + partNotch;

    y += crownSweep;
    if (y < minY) {
      y = minY;
      const r = Math.hypot(x, z);
      const maxR = 0.098;
      if (r > maxR) {
        x *= maxR / r;
        z *= maxR / r;
      }
    }
    hPos.setXYZ(i, x, y, z);
  }
  hairGeo.computeVertexNormals();
  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.position.set(0, 0.012, -0.005);
  headGroup.add(tagPart(hair, 15));

  // Swept front hair lock volume on top-left & temple sideburns
  const lockGeo = new THREE.SphereGeometry(0.056, 24, 18);
  lockGeo.scale(1.25, 0.52, 0.75);
  const lock = new THREE.Mesh(lockGeo, hairMat);
  lock.position.set(-0.025, 0.105, 0.042);
  lock.rotation.z = -0.22;
  lock.rotation.x = 0.25;
  headGroup.add(tagPart(lock, 15));

  [-1, 1].forEach((side) => {
    const sb = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.052, 10), hairMat);
    sb.rotation.x = Math.PI;
    sb.scale.set(0.45, 1.0, 0.75);
    sb.position.set(side * 0.086, 0.014, 0.016);
    headGroup.add(tagPart(sb, 15));
  });

  return headGroup;
}

/**
 * Full 180 cm adult male matching charter_2_design.png (with toggleable glowing orange joint markers)
 */
export function buildAdultCharacter(THREE, spec, showJoints = true) {
  const p = spec.palette;
  const skinMat = createAdultCelMaterial(THREE, p.skin, p.skinShadow);
  const sweaterMat = createAdultCelMaterial(THREE, p.sweater, p.sweaterShadow);
  const trousersMat = createAdultCelMaterial(THREE, p.trousers, p.trousersShadow);
  const bootsMat = createAdultCelMaterial(THREE, p.boots, p.bootsShadow);
  const root = new THREE.Group();

  // Head centered at y = 1.66 (chin overlaps neck smoothly at y = 1.54, hair crown reaches 1.80!)
  const head = buildAdultHead(THREE, spec);
  head.position.set(0, 1.66, 0);
  root.add(head);

  // Neck (y = 1.43 .. 1.58 — extends smoothly up inside jaw)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.056, 0.16, 20), skinMat);
  neck.position.set(0, 1.505, -0.008);
  root.add(tagPart(neck, 20));

  // Torso (56 cm: y = 0.89 .. 1.45, 46 cm shoulders)
  const torsoPts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.145, 0.0),
    new THREE.Vector2(0.142, 0.12),
    new THREE.Vector2(0.155, 0.28),
    new THREE.Vector2(0.188, 0.45),
    new THREE.Vector2(0.14, 0.53),
    new THREE.Vector2(0.072, 0.56),
    new THREE.Vector2(0.001, 0.56),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 36);
  torsoGeo.scale(1.12, 1.0, 0.62);
  const torso = new THREE.Mesh(torsoGeo, sweaterMat);
  torso.position.set(0, 0.89, 0);
  root.add(tagPart(torso, 22));

  // Crewneck collar rib
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.011, 10, 24), sweaterMat);
  collar.rotation.x = Math.PI / 2 + 0.12;
  collar.position.set(0, 1.445, 0.008);
  root.add(tagPart(collar, 23));

  // Subtle sweater chest/waist crease lines matching graphic-novel blueprint
  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(-0.08, 1.24, 0.105),
    new THREE.Vector3(0.02, 1.21, 0.112),
    new THREE.Vector3(0.09, 1.25, 0.102),
  ], 0.0016, p.outline));
  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(-0.158, 0.905, 0.02),
    new THREE.Vector3(0, 0.895, 0.092),
    new THREE.Vector3(0.158, 0.905, 0.02),
  ], 0.0018, p.outline));

  // Arms: Shoulders at y=1.41, x=+-0.215 (46 cm width), Upper arm 31 cm, Forearm 27 cm, Hand 19 cm
  [-1, 1].forEach((side, idx) => {
    const isRight = side < 0; // viewer's left = character's right
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.205, 1.40, 0);
    armGroup.rotation.z = side * 0.25;

    // Upper arm (31 cm)
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.25, 8, 18), sweaterMat);
    upper.position.set(0, -0.155, 0);
    armGroup.add(tagPart(upper, 22));

    // Forearm (27 cm)
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.22, 8, 18), sweaterMat);
    forearm.position.set(0, -0.43, 0.015);
    forearm.rotation.x = -0.08;
    armGroup.add(tagPart(forearm, 22));

    // Ribbed cuff
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.031, 0.04, 18), sweaterMat);
    cuff.position.set(0, -0.56, 0.025);
    armGroup.add(tagPart(cuff, 26 + idx));

    // 19 cm Adult Hand hanging downward (-Y)
    const hand = buildAdultHand(THREE, spec, isRight, 40 + idx * 10, 'relaxed');
    hand.rotation.x = Math.PI;
    hand.rotation.y = -side * 1.15; // palm turned inward toward thigh
    hand.position.set(0, -0.575, 0.028);
    armGroup.add(hand);

    root.add(armGroup);
  });

  // Pelvis & Slim Trousers (Thigh 43 cm + Shin 39 cm = 82 cm; y = 0.07 .. 0.89)
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.158, 28, 20), trousersMat);
  pelvis.scale.set(0.98, 0.65, 0.58);
  pelvis.position.set(0, 0.86, 0);
  root.add(tagPart(pelvis, 50));

  root.add(makeTubeSeam(THREE, [
    new THREE.Vector3(0, 0.89, 0.092),
    new THREE.Vector3(0, 0.78, 0.088),
  ], 0.002, p.outline));

  [-1, 1].forEach((side, idx) => {
    // Thigh (43 cm: y = 0.46 .. 0.89)
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.061, 0.43, 24), trousersMat);
    thigh.position.set(side * 0.088, 0.675, 0);
    root.add(tagPart(thigh, 50));

    // Shin (39 cm: y = 0.07 .. 0.46)
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.059, 0.048, 0.40, 24), trousersMat);
    shin.position.set(side * 0.088, 0.27, 0);
    root.add(tagPart(shin, 50));

    // Leather Boot / Dress Shoe (shared objectId=55 so sole & heel merge seamlessly!)
    const bootUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.165, 10, 18), bootsMat);
    bootUpper.rotation.x = Math.PI / 2;
    bootUpper.scale.set(0.95, 0.65, 1.0);
    bootUpper.position.set(side * 0.088, 0.036, 0.056);
    root.add(tagPart(bootUpper, 55 + idx));

    const heel = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.032, 0.21), bootsMat);
    heel.position.set(side * 0.088, 0.016, 0.05);
    root.add(tagPart(heel, 55 + idx));
  });

  // Glowing Pinpoint Joint Markers matching charter_2_design.png
  if (showJoints) {
    const flareTex = createJointFlareTexture(THREE);
    const flareMat = new THREE.SpriteMaterial({
      map: flareTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const jointCoords = [
      [0, 1.50, 0.052], // neck
      [-0.205, 1.40, 0.04], [0.205, 1.40, 0.04], // shoulders
      [-0.275, 1.12, 0.03], [0.275, 1.12, 0.03], // elbows
      [-0.34, 0.86, 0.045], [0.34, 0.86, 0.045], // wrists
      [-0.095, 0.86, 0.082], [0.095, 0.86, 0.082], // hips
      [-0.088, 0.47, 0.062], [0.088, 0.47, 0.062], // knees
      [-0.088, 0.09, 0.052], [0.088, 0.09, 0.052], // ankles
    ];
    jointCoords.forEach(([jx, jy, jz]) => {
      const sp = new THREE.Sprite(flareMat);
      sp.position.set(jx, jy, jz + 0.01);
      sp.scale.setScalar(0.065);
      sp.userData.noOutline = true;
      root.add(sp);
    });
  }

  return root;
}

/**
 * Orthographic Sleeve (28 cm) + Adult Hand (19 cm) for charter_2.1_design.png blueprint
 */
export function buildSleeveAndHandBlueprint(THREE, spec, showLandmarks = true) {
  const p = spec.palette;
  const sweaterMat = createAdultCelMaterial(THREE, p.sweater, p.sweaterShadow);
  const group = new THREE.Group();

  // 28 cm charcoal sleeve along -Y..0
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.25, 22), sweaterMat);
  sleeve.position.set(0, -0.155, 0);
  group.add(tagPart(sleeve, 30));

  // Cloth fold seams
  group.add(makeTubeSeam(THREE, [
    new THREE.Vector3(-0.045, -0.14, 0.042),
    new THREE.Vector3(0.01, -0.16, 0.056),
    new THREE.Vector3(0.045, -0.12, 0.04),
  ], 0.0022, p.outline));

  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.047, 0.045, 20), sweaterMat);
  cuff.position.set(0, -0.022, 0);
  group.add(tagPart(cuff, 31));

  const hand = buildAdultHand(THREE, spec, true, 40, 'spread');
  group.add(hand);

  if (showLandmarks) {
    const jMat = new THREE.MeshBasicMaterial({ color: p.jointGlow });
    const pts = [
      [0.036, 0.002, 0.018], [0, 0.002, 0.022], [-0.036, 0.002, 0.018],
      [0.055, 0.072, 0.015], [0.029, 0.095, 0.015], [0.01, 0.095, 0.015],
      [-0.01, 0.095, 0.015], [-0.029, 0.095, 0.015],
    ];
    pts.forEach(([x, y, z]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), jMat);
      m.position.set(x, y, z);
      m.userData.noOutline = true;
      group.add(m);
    });
  }

  return group;
}

/**
 * 78-deg Horror Camera POV Insets matching charter_2.1_design.png
 */
export function buildHorrorPOVScene(THREE, spec, poseName) {
  const p = spec.palette;
  const sweaterMat = createAdultCelMaterial(THREE, p.sweater, p.sweaterShadow);
  const scene = new THREE.Scene();

  // Dark slate horror environment backdrop (door / wall)
  const bgMat = createAdultCelMaterial(THREE, '#3a4e60', '#23313d');
  const trimMat = createAdultCelMaterial(THREE, '#2e3f4e', '#1c2630');

  if (poseName === 'hold_phone') {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), bgMat);
    wall.position.set(0, 0, -0.9);
    wall.userData.noOutline = true;
    scene.add(wall);

    // Smartphone centered between hands
    const phoneBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.185, 0.012),
      createAdultCelMaterial(THREE, '#1e2226', '#101214')
    );
    phoneBody.position.set(0, 0.025, -0.34);
    scene.add(tagPart(phoneBody, 80));

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.082, 0.155),
      new THREE.MeshBasicMaterial({ color: '#dce6ef' })
    );
    screen.position.set(0, 0.025, -0.333);
    screen.userData.noOutline = true;
    scene.add(screen);

    // Left & Right sleeved hands gripping outer left/right edges of phone cleanly
    [-1, 1].forEach((side, i) => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.092, -0.068, -0.335);
      arm.rotation.z = side * 0.42;
      arm.rotation.x = -0.18;

      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.058, 0.34, 18), sweaterMat);
      sleeve.position.set(0, -0.165, 0);
      arm.add(tagPart(sleeve, 60 + i));

      const hand = buildAdultHand(THREE, spec, side > 0, 40 + i * 10, 'relaxed');
      hand.rotation.y = side * 1.45;
      arm.add(hand);
      scene.add(arm);
    });
  } else if (poseName === 'brace_door') {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.8), bgMat);
    door.position.set(0, 0, -0.62);
    door.userData.noOutline = true;
    scene.add(door);

    [-0.19, 0.19].forEach((px) => {
      [0.14, -0.20].forEach((py) => {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.02), trimMat);
        panel.position.set(px, py, -0.61);
        scene.add(tagPart(panel, 90));
      });
    });

    [-1, 1].forEach((side, i) => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.17, -0.05, -0.38);
      arm.rotation.z = side * 0.26;
      arm.rotation.x = -0.58;

      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.062, 0.38, 18), sweaterMat);
      sleeve.position.set(0, -0.18, 0);
      arm.add(tagPart(sleeve, 60 + i));

      const hand = buildAdultHand(THREE, spec, side > 0, 40 + i * 10, 'spread');
      arm.add(hand);
      scene.add(arm);
    });
  } else if (poseName === 'reach_grab') {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.8), bgMat);
    door.position.set(0, 0, -0.62);
    door.userData.noOutline = true;
    scene.add(door);

    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.02), trimMat);
    panel.position.set(-0.18, 0.02, -0.61);
    scene.add(tagPart(panel, 90));

    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.15, 0.01),
      createAdultCelMaterial(THREE, '#5e6a77', '#353d45')
    );
    plate.position.set(0.08, -0.01, -0.59);
    scene.add(tagPart(plate, 91));

    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 16, 14),
      createAdultCelMaterial(THREE, '#7c8a98', '#444e57')
    );
    knob.position.set(0.08, 0.02, -0.56);
    scene.add(tagPart(knob, 92));

    const arm = new THREE.Group();
    arm.position.set(0.08, -0.06, -0.44);
    arm.rotation.z = 0.56;
    arm.rotation.x = -0.68;

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.064, 0.42, 18), sweaterMat);
    sleeve.position.set(0, -0.20, 0);
    arm.add(tagPart(sleeve, 60));

    const hand = buildAdultHand(THREE, spec, true, 40, 'grab');
    arm.add(hand);
    scene.add(arm);
  } else {
    // balance_wide
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.8), bgMat);
    wall.position.set(0, 0, -0.66);
    wall.userData.noOutline = true;
    scene.add(wall);

    [-1, 1].forEach((side, i) => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.25, -0.05, -0.39);
      arm.rotation.z = side * 0.48;
      arm.rotation.x = -0.56;

      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.062, 0.42, 18), sweaterMat);
      sleeve.position.set(0, -0.20, 0);
      arm.add(tagPart(sleeve, 60 + i));

      const hand = buildAdultHand(THREE, spec, side > 0, 40 + i * 10, 'spread');
      arm.add(hand);
      scene.add(arm);
    });
  }

  return scene;
}
