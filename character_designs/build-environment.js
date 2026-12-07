/* Procedural sunset environments (classroom, hallway, football field, fire station)
   matching charter/envoirment.png. Same clay + ink-outline look as the character sheets. */

let THREE;
const SUN = 0xffc98a;

/* ---------------- helpers ---------------- */
function tex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function mat(color, o = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: o.r ?? 0.82,
    metalness: o.m ?? 0,
    map: o.map || null,
    emissive: o.e ?? 0x000000,
    emissiveIntensity: o.ei ?? 1,
    emissiveMap: o.emap || null,
    transparent: !!o.t,
    opacity: o.op ?? 1,
    side: o.side ?? THREE.FrontSide,
  });
}
function basic(color, o = {}) {
  return new THREE.MeshBasicMaterial({ color, map: o.map || null, transparent: !!o.t, side: o.side ?? THREE.FrontSide, toneMapped: false });
}
function add(parent, geo, m, x = 0, y = 0, z = 0, o = {}) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  if (o.rx) mesh.rotation.x = o.rx;
  if (o.ry) mesh.rotation.y = o.ry;
  if (o.rz) mesh.rotation.z = o.rz;
  mesh.castShadow = o.cast ?? true;
  mesh.receiveShadow = o.recv ?? true;
  if (o.noOutline) mesh.userData.noOutline = true;
  if (o.id) mesh.userData.objectId = o.id;
  parent.add(mesh);
  return mesh;
}
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function box(p, w, h, d, m, x, y, z, o) {
  return add(p, B(w, h, d), m, x, y, z, o);
}
function cyl(p, r1, r2, h, m, x, y, z, o = {}) {
  return add(p, new THREE.CylinderGeometry(r1, r2, h, o.seg || 20), m, x, y, z, o);
}
function plane(p, w, h, m, x, y, z, o = {}) {
  return add(p, new THREE.PlaneGeometry(w, h), m, x, y, z, { cast: false, ...o });
}

function sunsetSky(w = 1024, h = 512, o = {}) {
  return tex(w, h, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    (o.stops || [
      [0, '#b89ad0'],
      [0.35, '#f0a3a0'],
      [0.68, '#ffc27a'],
      [1, '#ffe2a6'],
    ]).forEach(([s, c]) => g.addColorStop(s, c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (o.sun) {
      const [sx, sy, sr] = o.sun;
      const rg = ctx.createRadialGradient(sx * w, sy * h, 0, sx * w, sy * h, sr * w * 4);
      rg.addColorStop(0, 'rgba(255,250,215,1)');
      rg.addColorStop(0.2, 'rgba(255,236,170,0.85)');
      rg.addColorStop(1, 'rgba(255,200,140,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff6d6';
      ctx.beginPath();
      ctx.arc(sx * w, sy * h, sr * w, 0, Math.PI * 2);
      ctx.fill();
    }
    // soft cartoon clouds
    (o.clouds || []).forEach(([cx, cy, s, col]) => {
      ctx.fillStyle = col || 'rgba(255,214,190,0.95)';
      ctx.strokeStyle = 'rgba(150,100,110,0.55)';
      ctx.lineWidth = 2.5;
      const blobs = [[-1.2, 0.25, 0.55], [-0.55, -0.05, 0.75], [0.25, -0.25, 0.9], [1.05, 0.05, 0.7], [1.6, 0.3, 0.45]];
      ctx.beginPath();
      blobs.forEach(([bx, by, br]) => {
        ctx.moveTo(cx * w + bx * s * w + br * s * w, cy * h + by * s * w);
        ctx.arc(cx * w + bx * s * w, cy * h + by * s * w, br * s * w, 0, Math.PI * 2);
      });
      ctx.fill();
      ctx.beginPath();
      blobs.forEach(([bx, by, br]) => ctx.arc(cx * w + bx * s * w, cy * h + by * s * w, br * s * w, Math.PI * 1.05, Math.PI * 1.95));
      ctx.stroke();
      ctx.fillRect(cx * w - 1.7 * s * w, cy * h + 0.25 * s * w, 3.75 * s * w, 0.45 * s * w);
    });
    if (o.hills) {
      ctx.fillStyle = o.hills;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) ctx.lineTo(x, h * 0.8 - Math.sin(x / w * 5.5 + 0.6) * h * 0.05 - Math.sin(x / w * 13) * h * 0.012);
      ctx.lineTo(w, h);
      ctx.fill();
    }
  });
}

function posterTex(bg, title, accent) {
  return tex(256, 340, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#4b3a2a';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = '#3a3040';
    ctx.font = 'bold 22px DejaVu Sans, Arial';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 40);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.48, w * 0.32, h * 0.22, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a3040';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#3a3040';
    for (let i = 0; i < 5; i++) ctx.fillRect(30, h * 0.76 + i * 14, w - 60 - (i % 2) * 40, 5);
  });
}

function labelTex(text, o = {}) {
  return tex(o.w || 512, o.h || 128, (ctx, w, h) => {
    ctx.fillStyle = o.bg || '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = o.fg || '#c22';
    ctx.font = o.font || `bold ${Math.round(h * 0.62)}px DejaVu Sans, Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    String(text).split('|').forEach((line, i, arr) => ctx.fillText(line, w / 2, h / 2 + (i - (arr.length - 1) / 2) * h * 0.46));
  });
}

/* ---------------- shared props ---------------- */
function fireTruck(o = {}) {
  const g = new THREE.Group();
  const red = mat('#d32b25', { r: 0.45 });
  const darkRed = mat('#9d1d1a', { r: 0.5 });
  const white = mat('#f3efe8', { r: 0.5 });
  const chrome = mat('#c9c9c9', { r: 0.25, m: 0.6 });
  const black = mat('#222', { r: 0.8 });
  const glass = mat('#3d5876', { r: 0.15, e: 0x2a3a50, ei: 0.25 });
  // body: x from -3.4 (rear) to 2.0, cab 2.0..3.7
  box(g, 5.4, 1.75, 2.4, red, -0.7, 1.55, 0);
  box(g, 1.7, 2.1, 2.4, red, 2.85, 1.72, 0);
  box(g, 5.45, 0.18, 2.42, white, -0.7, 1.95, 0); // white stripe
  box(g, 1.72, 0.18, 2.42, white, 2.85, 1.95, 0);
  // compartment doors
  [-2.8, -1.7, -0.6, 0.5, 1.45].forEach((x) => {
    [-1, 1].forEach((s) => box(g, 0.95, 1.0, 0.03, darkRed, x, 1.3, s * 1.21, { id: 900 + Math.round(x * 10) }));
  });
  // cab windows
  [-1, 1].forEach((s) => box(g, 1.05, 0.7, 0.03, glass, 3.0, 2.35, s * 1.215));
  box(g, 0.03, 0.75, 2.0, glass, 3.71, 2.35, 0);
  box(g, 0.25, 0.35, 2.5, chrome, 3.82, 0.75, 0); // bumper
  box(g, 0.04, 0.5, 1.4, chrome, 3.72, 1.25, 0); // grille
  // light bar + beacons
  box(g, 0.35, 0.14, 2.0, mat('#e0302a', { e: 0xff3020, ei: 0.6 }), 3.1, 2.86, 0);
  cyl(g, 0.1, 0.12, 0.2, mat('#e0302a', { e: 0xff3020, ei: 0.5 }), -3.2, 2.55, 0.9);
  // ladder + hose bed
  [-0.55, 0.55].forEach((z) => box(g, 5.4, 0.08, 0.08, chrome, -0.6, 2.62, z));
  for (let i = 0; i < 16; i++) box(g, 0.05, 0.05, 1.1, chrome, -3.2 + i * 0.34, 2.62, 0, { id: 950 });
  box(g, 1.3, 0.3, 1.8, mat('#e8c35a'), -2.6, 2.55, 0);
  // wheels
  [[2.7, 1], [2.7, -1], [-1.9, 1], [-1.9, -1], [-2.9, 1], [-2.9, -1]].forEach(([x, s], i) => {
    cyl(g, 0.52, 0.52, 0.36, black, x, 0.52, s * 1.08, { rx: Math.PI / 2, seg: 28, id: 960 + i });
    cyl(g, 0.24, 0.24, 0.38, chrome, x, 0.52, s * 1.1, { rx: Math.PI / 2, id: 970 + i });
  });
  box(g, 7.2, 0.3, 2.0, black, -0.2, 0.62, 0);
  // ENGINE 7 lettering
  if (o.label !== false) {
    const lt = labelTex('ENGINE|7', { bg: '#d32b25', fg: '#f3cc55', w: 512, h: 256, font: 'bold 92px DejaVu Sans, Arial' });
    [-1, 1].forEach((s) => plane(g, 1.25, 0.62, basic(0xffffff, { map: lt }), 0.95, 1.32, s * 1.235, { ry: s < 0 ? Math.PI : 0, noOutline: true }));
    plane(g, 1.4, 0.7, basic(0xffffff, { map: lt }), -3.415, 1.35, 0, { ry: -Math.PI / 2, noOutline: true });
  }
  return g;
}

function tree(p, x, z, s = 1, col = '#8a9a4a') {
  const g = new THREE.Group();
  cyl(g, 0.16 * s, 0.24 * s, 2.4 * s, mat('#6a4a32'), 0, 1.2 * s, 0);
  const leaf = mat(col, { r: 0.9 });
  const blobs = [[0, 3.1, 0, 1.3], [-0.9, 2.7, 0.2, 0.95], [0.9, 2.75, -0.1, 1.0], [0.3, 3.8, 0.1, 0.95], [-0.5, 3.6, -0.3, 0.85], [0.1, 2.5, 0.7, 0.9]];
  blobs.forEach(([bx, by, bz, r]) => add(g, new THREE.SphereGeometry(r * s, 18, 14), leaf, bx * s, by * s, bz * s, { id: 400 }));
  g.position.set(x, 0, z);
  p.add(g);
  return g;
}

function locker(p, x, z, w, h, color, ry, id) {
  const g = new THREE.Group();
  const m = mat(color, { r: 0.55 });
  box(g, w * 0.96, h, 0.5, m, 0, h / 2, 0, { id });
  const dark = mat(new THREE.Color(color).multiplyScalar(0.62), { r: 0.6 });
  for (let i = 0; i < 3; i++) box(g, w * 0.5, 0.025, 0.02, dark, 0, h * 0.86 - i * 0.05, 0.255, { id: id + 1 });
  for (let i = 0; i < 3; i++) box(g, w * 0.5, 0.025, 0.02, dark, 0, h * 0.18 - i * 0.05, 0.255, { id: id + 1 });
  box(g, 0.05, 0.16, 0.04, mat('#b8b8b8', { r: 0.3, m: 0.6 }), w * 0.32, h * 0.52, 0.265, { id: id + 2 });
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  p.add(g);
  return g;
}

/* ---------------- 1. classroom ---------------- */
function classroom(scene) {
  const W = 10, D = 11, H = 3.2;
  const wallM = mat('#f3dcc0');
  const floorT = tex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#efd6b0';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(150,115,80,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(w, i * 64); ctx.stroke();
    }
  });
  floorT.wrapS = floorT.wrapT = THREE.RepeatWrapping;
  floorT.repeat.set(5, 5);
  plane(scene, W, D, mat(0xffffff, { map: floorT }), 0, 0, D / 2 - 1, { rx: -Math.PI / 2, id: 2 });
  const ceilT = tex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#efe1cf';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#b9a690';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * 128, 0); ctx.lineTo(i * 128, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * 128); ctx.lineTo(w, i * 128); ctx.stroke();
    }
  });
  ceilT.wrapS = ceilT.wrapT = THREE.RepeatWrapping;
  ceilT.repeat.set(4, 4);
  plane(scene, W, D, mat(0xffffff, { map: ceilT, e: 0x5a4a3a, ei: 0.5 }), 0, H, D / 2 - 1, { rx: Math.PI / 2, id: 3 });
  // front + right walls
  box(scene, W, H, 0.2, wallM, 0, H / 2, -1.1, { id: 4 });
  box(scene, 0.2, H, D, wallM, W / 2 + 0.1, H / 2, D / 2 - 1, { id: 5 });
  box(scene, W, 0.12, 0.05, mat('#a48a70'), 0, H - 0.06, -0.98, { id: 6 });
  // left wall with two big windows (holes) -> sunlight streams in
  const lx = -W / 2 - 0.1;
  const wins = [[0.2, 3.6], [4.4, 7.8]];
  box(scene, 0.2, 0.85, D, wallM, lx, 0.425, D / 2 - 1, { id: 7 });
  box(scene, 0.2, 0.55, D, wallM, lx, H - 0.275, D / 2 - 1, { id: 7 });
  const piers = [[-1, 0.2], [3.6, 4.4], [7.8, 10]];
  piers.forEach(([a, b]) => box(scene, 0.2, H, b - a, wallM, lx, H / 2, (a + b) / 2, { id: 7 }));
  const frame = mat('#8d7a6a', { r: 0.6 });
  wins.forEach(([a, b]) => {
    const zc = (a + b) / 2, len = b - a;
    box(scene, 0.14, 0.08, len, frame, lx + 0.05, 0.89, zc, { id: 8 });
    box(scene, 0.14, 0.08, len, frame, lx + 0.05, H - 0.57, zc, { id: 8 });
    [a + 0.04, zc, b - 0.04].forEach((z) => box(scene, 0.14, H - 1.45, 0.08, frame, lx + 0.05, 0.85 + (H - 1.45) / 2 + 0.04, z, { id: 8 }));
    box(scene, 0.14, 0.06, len, frame, lx + 0.05, 1.95, zc, { id: 8 });
  });
  // outside sky backdrop (does not block the sun)
  const sky = sunsetSky(1024, 512, { clouds: [[0.25, 0.62, 0.05, 'rgba(240,170,120,0.95)'], [0.7, 0.56, 0.06, 'rgba(240,170,120,0.95)']], stops: [[0, '#ffd9a0'], [0.55, '#ffbe78'], [1, '#f6a066']] });
  plane(scene, 0.01, 0.01, basic(0xffffff), 0, -5, 0);
  const skyP = plane(scene, 14, 6, basic(0xffffff, { map: sky }), lx - 3, 1.8, 4, { ry: Math.PI / 2, noOutline: true });
  skyP.castShadow = false;
  // whiteboard + projector screen
  box(scene, 4.2, 1.35, 0.06, mat('#9a9a98', { r: 0.5 }), 0.2, 1.65, -0.98, { id: 10 });
  box(scene, 4.05, 1.22, 0.07, mat('#f7f5f0', { r: 0.4 }), 0.2, 1.65, -0.97, { id: 11 });
  box(scene, 2.7, 1.55, 0.03, mat('#fbfaf6', { r: 0.6 }), -0.25, 1.92, -0.88, { id: 12 });
  box(scene, 2.85, 0.1, 0.1, mat('#d8d6d0'), -0.25, 2.72, -0.88, { id: 13 });
  box(scene, 0.02, 0.22, 0.02, mat('#555'), -0.25, 1.05, -0.86, { id: 14 });
  box(scene, 3.5, 0.05, 0.12, mat('#9a9a98'), 0.2, 0.96, -0.92, { id: 15 });
  // clock
  const clockT = tex(256, 256, (ctx, w) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(128, 128, 120, 0, 7); ctx.fill();
    ctx.lineWidth = 14; ctx.strokeStyle = '#333'; ctx.stroke();
    ctx.fillStyle = '#333';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ctx.fillRect(128 + Math.cos(a) * 95 - 4, 128 + Math.sin(a) * 95 - 4, 8, 8); }
    ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(128, 55); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(180, 150); ctx.stroke();
  });
  cyl(scene, 0.24, 0.24, 0.05, mat('#333'), -2.1, 2.55, -0.98, { rx: Math.PI / 2, seg: 32, id: 16 });
  plane(scene, 0.44, 0.44, basic(0xffffff, { map: clockT, t: true }), -2.1, 2.55, -0.95, { noOutline: true });
  // speaker, posters
  box(scene, 0.42, 0.42, 0.08, mat('#cfc6bb'), 2.05, 2.6, -0.97, { id: 17 });
  cyl(scene, 0.14, 0.14, 0.02, mat('#4b4744'), 2.05, 2.6, -0.92, { rx: Math.PI / 2, id: 18 });
  plane(scene, 0.75, 1.0, mat(0xffffff, { map: posterTex('#e6c35c', 'GEOGRAPHY', '#7fae5a') }), -2.9, 1.75, -0.99, { id: 19 });
  plane(scene, 0.6, 0.82, mat(0xffffff, { map: posterTex('#c9a7dc', 'READING', '#f1d9e8') }), -3.75, 1.65, -0.99, { id: 20 });
  plane(scene, 0.95, 1.25, mat(0xffffff, { map: posterTex('#3d62b8', 'SCIENCE', '#d9d36a') }), 2.95, 2.25, -0.99, { id: 21 });
  // bookcase
  const wood = mat('#8a5a36', { r: 0.7 });
  box(scene, 1.5, 1.7, 0.4, wood, 3.4, 0.85, -0.75, { id: 22 });
  box(scene, 1.4, 1.6, 0.36, mat('#5c3a22'), 3.4, 0.85, -0.72, { id: 23 });
  const bookCols = ['#3d5aa8', '#c94b3b', '#4c8a4c', '#d9a640', '#6b4a8a', '#e0e0d0'];
  for (let shelf = 0; shelf < 3; shelf++) {
    box(scene, 1.4, 0.04, 0.36, wood, 3.4, 0.35 + shelf * 0.5, -0.72, { id: 24 });
    for (let i = 0; i < 11; i++) box(scene, 0.09, 0.32 + ((i * 7) % 5) * 0.02, 0.28, mat(bookCols[(i + shelf) % 6]), 2.78 + i * 0.115, 0.55 + shelf * 0.5, -0.72, { id: 25 + ((i + shelf) % 6) });
  }
  // door on right wall
  box(scene, 0.06, 2.25, 1.05, mat('#a8673a', { r: 0.6 }), W / 2 - 0.02, 1.13, 1.2, { id: 32 });
  box(scene, 0.08, 2.4, 1.25, mat('#7d6d62'), W / 2 + 0.01, 1.2, 1.2, { id: 33 });
  box(scene, 0.04, 0.6, 0.3, mat('#cfe3ea', { e: 0x556066, ei: 0.4 }), W / 2 - 0.06, 1.55, 1.4, { id: 34 });
  box(scene, 0.12, 0.05, 0.16, mat('#cfcfcf', { m: 0.6, r: 0.3 }), W / 2 - 0.08, 1.05, 0.85, { id: 35 });
  box(scene, 0.03, 0.2, 0.13, mat('#f0ede5'), W / 2 - 0.02, 1.3, 2.0, { id: 36 });
  // ceiling lights + projector
  [[-2.4, 2], [2.4, 2], [-2.4, 5.5], [2.4, 5.5]].forEach(([x, z]) => {
    box(scene, 1.6, 0.06, 0.32, mat('#d8d4cc'), x, H - 0.04, z, { id: 37 });
    box(scene, 1.5, 0.02, 0.24, basic(0xfff8e8), x, H - 0.075, z, { noOutline: true, cast: false });
  });
  cyl(scene, 0.03, 0.03, 0.45, mat('#999'), 0, H - 0.22, 2.8, { id: 38 });
  box(scene, 0.55, 0.22, 0.45, mat('#d2d0cc'), 0, H - 0.52, 2.8, { id: 39 });
  // desks + chairs
  const deskTop = mat('#c98b4b', { r: 0.55 });
  const tray = mat('#3c3633');
  const metal = mat('#9a9895', { r: 0.4, m: 0.5 });
  const blue = mat('#2f4fa8', { r: 0.45 });
  let id = 100;
  const desk = (x, z, w = 1.15, d = 0.7, chair = true) => {
    box(scene, w, 0.06, d, deskTop, x, 0.74, z, { id: id++ });
    box(scene, w * 0.9, 0.14, d * 0.85, tray, x, 0.63, z, { id: id++ });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => cyl(scene, 0.02, 0.02, 0.71, metal, x + a * (w / 2 - 0.06), 0.355, z + b * (d / 2 - 0.06), { id: id }));
    id++;
    if (!chair) return;
    const cz = z + d / 2 + 0.38;
    box(scene, 0.46, 0.05, 0.44, blue, x, 0.46, cz, { id: id++ });
    box(scene, 0.46, 0.18, 0.05, blue, x, 0.82, cz + 0.24, { id });
    box(scene, 0.1, 0.18, 0.05, blue, x - 0.18, 0.64, cz + 0.24, { id });
    box(scene, 0.1, 0.18, 0.05, blue, x + 0.18, 0.64, cz + 0.24, { id });
    box(scene, 0.46, 0.1, 0.05, blue, x, 0.52, cz + 0.24, { id: id++ });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => cyl(scene, 0.018, 0.018, 0.46, metal, x + a * 0.19, 0.23, cz + b * 0.18, { id }));
    id++;
  };
  [-3.6, -1.4, 0.8, 3.0].forEach((x) => [2.3, 4.6, 6.9].forEach((z) => desk(x + (z - 2.3) * 0.04, z)));
  // teacher desk + lamp + chair
  box(scene, 1.9, 0.08, 0.85, deskTop, -2.0, 0.82, 0.45, { id: id++ });
  box(scene, 1.85, 0.78, 0.8, mat('#b97d42'), -2.0, 0.4, 0.45, { id: id++ });
  box(scene, 0.55, 0.65, 0.08, mat('#8a8a8a'), -2.3, 1.22, -0.25, { id: id++ });
  cyl(scene, 0.03, 0.03, 0.35, mat('#5b4a3a'), -2.75, 1.03, 0.35, { rz: 0.4, id: id });
  cyl(scene, 0.06, 0.12, 0.12, mat('#5b4a3a'), -2.65, 1.22, 0.35, { rz: -0.9, id: id++ });
}

/* ---------------- 2. hallway ---------------- */
function hallway(scene) {
  const L = 30, Wd = 4.2, H = 3.0;
  const floorT = tex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#eef0f4';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = ['#7f8db8', '#c47b7b', '#9aa2b0'][i % 3];
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    ctx.strokeStyle = 'rgba(120,130,160,0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, w, h);
  });
  floorT.wrapS = floorT.wrapT = THREE.RepeatWrapping;
  floorT.repeat.set(3, 22);
  plane(scene, Wd, L, mat(0xffffff, { map: floorT, r: 0.22 }), 0, 0, -L / 2 + 2, { rx: -Math.PI / 2, id: 2 });
  plane(scene, Wd, L, mat('#eaa64a', { e: 0x8a5a20, ei: 0.35 }), 0, H, -L / 2 + 2, { rx: Math.PI / 2, id: 3 });
  const upper = mat('#f3e4c4');
  const lower = mat('#dca561');
  [-1, 1].forEach((s) => {
    box(scene, 0.2, H - 1.0, L, upper, s * (Wd / 2 + 0.1), 1.0 + (H - 1.0) / 2, -L / 2 + 2, { id: 4 + (s > 0 ? 1 : 0) });
    box(scene, 0.2, 1.0, L, lower, s * (Wd / 2 + 0.1), 0.5, -L / 2 + 2, { id: 6 + (s > 0 ? 1 : 0) });
    box(scene, 0.05, 0.04, L, mat('#a87a42'), s * (Wd / 2 - 0.01), 1.0, -L / 2 + 2, { id: 8 });
    box(scene, 0.06, 0.1, L, mat('#8c7a6a'), s * (Wd / 2 - 0.02), H - 0.05, -L / 2 + 2, { id: 9 });
  });
  // end wall with glowing window
  const endZ = -L + 2;
  box(scene, Wd, 1.0, 0.2, upper, 0, 0.5 + 0.0, endZ, { id: 10 });
  box(scene, Wd, 0.7, 0.2, upper, 0, H - 0.35, endZ, { id: 10 });
  box(scene, 0.9, 1.3, 0.2, upper, -1.65, 1.65, endZ, { id: 10 });
  box(scene, 0.9, 1.3, 0.2, upper, 1.65, 1.65, endZ, { id: 10 });
  const fr = mat('#9a8a7a');
  box(scene, 0.06, 1.3, 0.08, fr, 0, 1.65, endZ + 0.05, { id: 11 });
  box(scene, 2.4, 0.06, 0.08, fr, 0, 1.65, endZ + 0.05, { id: 11 });
  plane(scene, 12, 8, basic(0xffffff, { map: sunsetSky(512, 512, { stops: [[0, '#fff1c8'], [1, '#ffcf85']] }) }), 0, 2, endZ - 2, { noOutline: true });
  // lockers
  let id = 100;
  const run = (side, z0, n, color, h = 2.1) => {
    for (let i = 0; i < n; i++) locker(scene, side * (Wd / 2 - 0.25), z0 - i * 0.5, 0.5, h, color, side < 0 ? Math.PI / 2 : -Math.PI / 2, (id += 4));
  };
  run(-1, -0.2, 9, '#2c51b8', 2.2);
  run(-1, -9.2, 7, '#cf2e26', 2.1);
  run(-1, -14.0, 6, '#2c51b8', 1.9);
  run(1, -3.6, 9, '#cf2e26', 2.1);
  run(1, -12.4, 6, '#2c51b8', 1.9);
  // doors
  const door = (side, z, id2) => {
    box(scene, 0.08, 2.35, 1.2, mat('#7e6a5c'), side * (Wd / 2 - 0.02), 1.18, z, { id: id2 });
    box(scene, 0.06, 2.2, 1.0, mat('#c8854a', { r: 0.6 }), side * (Wd / 2 - 0.05), 1.1, z, { id: id2 + 1 });
    box(scene, 0.04, 0.75, 0.32, mat('#d5e6ee', { e: 0x6a7a80, ei: 0.4 }), side * (Wd / 2 - 0.09), 1.5, z + side * 0.15, { id: id2 + 2 });
    box(scene, 0.14, 0.05, 0.18, mat('#d0d0d0', { m: 0.6, r: 0.3 }), side * (Wd / 2 - 0.12), 1.05, z - side * 0.36, { id: id2 + 3 });
    box(scene, 0.08, 0.45, 1.0, mat('#d5e6ee', { e: 0x8a9aa0, ei: 0.4 }), side * (Wd / 2 - 0.02), 2.6, z, { id: id2 + 4 });
  };
  door(1, -0.9, 600);
  door(-1, -5.8, 610);
  door(1, -10.2, 620);
  door(-1, -12.4, 630);
  // fire alarm + pull station
  box(scene, 0.06, 0.22, 0.22, mat('#d22c24'), Wd / 2 - 0.02, 2.4, -1.9, { id: 640 });
  box(scene, 0.06, 0.2, 0.14, mat('#d22c24'), Wd / 2 - 0.02, 1.45, -3.1, { id: 641 });
  // ceiling lights + exit sign
  for (let i = 0; i < 9; i++) {
    const z = -0.8 - i * 2.9;
    box(scene, 0.7, 0.06, 1.4, mat('#d9d5cd'), 0, H - 0.03, z, { id: 650 });
    box(scene, 0.6, 0.02, 1.3, basic(0xfffaf0), 0, H - 0.065, z, { noOutline: true, cast: false });
  }
  box(scene, 0.04, 0.2, 0.04, mat('#888'), 0, H - 0.1, -4.2, { id: 660 });
  box(scene, 0.85, 0.32, 0.08, mat('#f4f1ea'), 0, H - 0.36, -4.2, { id: 661 });
  plane(scene, 0.76, 0.26, basic(0xffffff, { map: labelTex('EXIT', { fg: '#d02a22', bg: '#f7f3ec' }) }), 0, H - 0.36, -4.155, { noOutline: true });
}

/* ---------------- 3. football field ---------------- */
function field(scene) {
  const fieldT = tex(2048, 1024, (ctx, w, h) => {
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 ? '#86b947' : '#93c452';
      ctx.fillRect((i * w) / 16, 0, w / 16, h);
    }
    ctx.strokeStyle = '#f3f3ea';
    ctx.lineWidth = 7;
    for (let i = 1; i < 16; i++) {
      ctx.beginPath(); ctx.moveTo((i * w) / 16, 30); ctx.lineTo((i * w) / 16, h - 30); ctx.stroke();
      for (let k = 1; k < 5; k++) {
        const x = ((i - 1 + k / 5) * w) / 16;
        [0.36, 0.64].forEach((r) => { ctx.beginPath(); ctx.moveTo(x, r * h - 10); ctx.lineTo(x, r * h + 10); ctx.stroke(); });
      }
    }
    ctx.lineWidth = 10;
    ctx.strokeRect(0, 30, w, h - 60);
    ctx.fillStyle = '#f3f3ea';
    ctx.font = 'bold 70px DejaVu Sans, Arial';
    ctx.textAlign = 'center';
    ['10', '20', '30', '40', '50', '40', '30', '20', '10'].forEach((n, i) => {
      const x = ((i + 3) * w) / 16;
      ctx.save(); ctx.translate(x, h * 0.86); ctx.fillText(n, 0, 0); ctx.restore();
      ctx.save(); ctx.translate(x, h * 0.16); ctx.rotate(Math.PI); ctx.fillText(n, 0, 0); ctx.restore();
    });
  });
  plane(scene, 120, 60, mat('#7aa843', { r: 0.95 }), 0, -0.01, -30, { rx: -Math.PI / 2, id: 2 });
  plane(scene, 50, 25, mat(0xffffff, { map: fieldT, r: 0.9 }), 6, 0, 2, { rx: -Math.PI / 2, rz: 0.42, id: 3 });
  // sky backdrop
  const sky = sunsetSky(2048, 1024, {
    sun: [0.35, 0.735, 0.05],
    clouds: [[0.12, 0.15, 0.035], [0.55, 0.38, 0.022], [0.86, 0.22, 0.03], [0.4, 0.25, 0.015]],
    hills: '#c99a86',
  });
  plane(scene, 260, 110, basic(0xffffff, { map: sky }), 10, 32, -90, { noOutline: true });
  // goal post
  const yellow = mat('#e6bc3a', { r: 0.5 });
  cyl(scene, 0.14, 0.14, 2.4, mat('#c8342c'), -8.5, 1.2, -7.8, { id: 10 });
  cyl(scene, 0.1, 0.1, 1.2, yellow, -8.5, 2.9, -7.8, { id: 11 });
  cyl(scene, 0.08, 0.08, 5.6, yellow, -8.5, 3.5, -7.8, { rx: Math.PI / 2, rz: 0.0, id: 11 });
  [-2.8, 2.8].forEach((dz) => cyl(scene, 0.08, 0.08, 4.2, yellow, -8.5, 5.6, -7.8 + dz, { id: 11 }));
  // chain-link fence
  const chainT = tex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(70,70,80,0.95)';
    ctx.lineWidth = 3;
    for (let i = -8; i < 16; i++) {
      ctx.beginPath(); ctx.moveTo(i * 32, 0); ctx.lineTo(i * 32 + h, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i * 32 + h, 0); ctx.lineTo(i * 32, h); ctx.stroke();
    }
  });
  chainT.wrapS = chainT.wrapT = THREE.RepeatWrapping;
  chainT.repeat.set(40, 1.4);
  const fz = -9;
  const fence = plane(scene, 70, 2.0, new THREE.MeshStandardMaterial({ map: chainT, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.8 }), 4, 1.0, fz, { noOutline: true, cast: true });
  fence.customDepthMaterial = undefined;
  for (let i = 0; i < 24; i++) cyl(scene, 0.05, 0.05, 2.1, mat('#6a6a70', { m: 0.4 }), -26 + i * 3, 1.05, fz, { id: 12 });
  cyl(scene, 0.04, 0.04, 70, mat('#6a6a70', { m: 0.4 }), 4, 2.05, fz, { rz: Math.PI / 2, id: 12 });
  // road / parking
  plane(scene, 80, 6, mat('#8f8a86', { r: 0.9 }), 4, 0.005, -13, { rx: -Math.PI / 2, id: 13 });
  // school building
  const brickT = tex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d7713e';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(140,60,30,0.35)';
    ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 16) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      for (let x = (y / 16) % 2 ? 0 : 24; x < w; x += 48) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 16); ctx.stroke(); }
    }
  });
  brickT.wrapS = brickT.wrapT = THREE.RepeatWrapping;
  const bldg = (x, z, w, h, d, floors, cols, id) => {
    const t = brickT.clone();
    t.needsUpdate = true;
    t.repeat.set(w / 2.5, h / 2.5);
    box(scene, w, h, d, mat(0xffffff, { map: t }), x, h / 2, z, { id });
    box(scene, w + 0.4, 0.35, d + 0.4, mat('#c8b8a6'), x, h + 0.17, z, { id: id + 1 });
    const win = mat('#47607a', { r: 0.2, e: 0xffb070, ei: 0.12 });
    for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
      const wx = x - w / 2 + (c + 0.5) * (w / cols);
      const wy = 1.4 + f * (h - 1.2) / floors;
      box(scene, 1.0, 1.15, 0.06, mat('#efe6da'), wx, wy, z + d / 2 + 0.02, { id: id + 2 });
      box(scene, 0.85, 1.0, 0.06, win, wx, wy, z + d / 2 + 0.04, { id: id + 3 });
      box(scene, 0.04, 1.0, 0.07, mat('#efe6da'), wx, wy, z + d / 2 + 0.05, { id: id + 2 });
    }
  };
  bldg(4, -26, 16, 10, 8, 3, 7, 20);
  bldg(-6.5, -30, 8, 7, 6, 2, 4, 30);
  bldg(17, -28, 14, 7.5, 7, 2, 6, 40);
  box(scene, 4, 0.3, 1.5, mat('#e8dccb'), 4, 3.0, -21.4, { id: 50 });
  box(scene, 2.4, 2.6, 0.1, mat('#5d4a3c'), 4, 1.3, -21.95, { id: 51 });
  // trees
  tree(scene, -14, -14, 1.6, '#8c9a46');
  tree(scene, -17, -22, 1.2, '#97a24e');
  tree(scene, 0.5, -20, 1.0, '#9aa552');
  tree(scene, 15, -12.5, 1.9, '#86963f');
  tree(scene, -20, -18, 1.4, '#8c9a46');
  // fire truck parked behind fence
  const ft = fireTruck({ label: false });
  ft.position.set(6.6, 0, -13.2);
  ft.rotation.y = 0.12;
  ft.scale.setScalar(0.95);
  scene.add(ft);
}

/* ---------------- 4. fire station ---------------- */
function fireStation(scene) {
  const W = 11, D = 12, H = 5.0;
  const floorT = tex(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#a9a7a5';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2000; i++) { ctx.fillStyle = `rgba(80,80,80,${Math.random() * 0.15})`; ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
  });
  plane(scene, W, D, mat(0xffffff, { map: floorT, r: 0.7 }), 0, 0, D / 2 - 6, { rx: -Math.PI / 2, id: 2 });
  // yellow bay lines
  const yl = mat('#e9c13a', { r: 0.6 });
  [-3.6, -0.6, 0.0, 3.1].forEach((x, i) => box(scene, 0.14, 0.01, 14, yl, x + (i === 2 ? 1.1 : 0), 0.006, 1.5, { id: 3, rz: 0 }));
  plane(scene, W, D, mat('#c9c5c0', { e: 0x5a5856, ei: 0.6 }), 0, H, D / 2 - 6, { rx: Math.PI / 2, id: 4 });
  const wallM = mat('#e8e4de');
  box(scene, 0.2, H, D, wallM, -W / 2 - 0.1, H / 2, D / 2 - 6, { id: 5 });
  box(scene, 0.2, H, D, wallM, W / 2 + 0.1, H / 2, D / 2 - 6, { id: 6 });
  // back wall with two bays (left closed roll-up door with windows, right open)
  const bz = -6;
  const bays = [[-3.9, -0.4], [1.4, 4.9]];
  box(scene, W, H - 3.6, 0.3, wallM, 0, 3.6 + (H - 3.6) / 2, bz, { id: 7 });
  box(scene, -3.9 + W / 2, 3.6, 0.3, wallM, (-W / 2 - 3.9) / 2, 1.8, bz, { id: 7 });
  box(scene, 1.8, 3.6, 0.3, wallM, 0.5, 1.8, bz, { id: 7 });
  box(scene, W / 2 - 4.9, 3.6, 0.3, wallM, (W / 2 + 4.9) / 2, 1.8, bz, { id: 7 });
  const red = mat('#c92a24', { r: 0.5 });
  // closed door: panels with window holes
  const [a0, a1] = bays[0];
  const dw = a1 - a0, dcx = (a0 + a1) / 2;
  box(scene, dw, 1.55, 0.08, red, dcx, 0.775, bz + 0.05, { id: 8 });
  box(scene, dw, 0.5, 0.08, red, dcx, 3.35, bz + 0.05, { id: 8 });
  const cols = 4, rows = 3;
  const gw = dw / cols;
  for (let c = 0; c <= cols; c++) box(scene, 0.12, 1.55, 0.08, red, a0 + c * gw, 2.33, bz + 0.05, { id: 8 });
  for (let r = 0; r <= rows; r++) box(scene, dw, 0.1, 0.08, red, dcx, 1.55 + r * (1.55 / rows), bz + 0.05, { id: 8 });
  for (let r = 0; r < 5; r++) box(scene, dw, 0.02, 0.1, mat('#a92420'), dcx, 0.2 + r * 0.3, bz + 0.07, { id: 9 });
  // open door rolled up
  box(scene, bays[1][1] - bays[1][0], 0.55, 0.3, red, (bays[1][0] + bays[1][1]) / 2, 3.32, bz + 0.15, { id: 10 });
  // door tracks + yellow bollards
  bays.forEach(([x0, x1]) => {
    [x0, x1].forEach((x) => box(scene, 0.1, 3.6, 0.12, mat('#7d7d80', { m: 0.4 }), x, 1.8, bz + 0.2, { id: 11 }));
    cyl(scene, 0.1, 0.1, 0.9, yl, x1 + 0.3, 0.45, bz + 0.5, { id: 12 });
  });
  // outside: sunset sky + ground (seen through windows and open bay)
  const sky = sunsetSky(1024, 512, { stops: [[0, '#f3a7a0'], [0.45, '#ffbd7c'], [1, '#ffe0a0']], clouds: [[0.3, 0.3, 0.03], [0.75, 0.35, 0.025]] });
  plane(scene, 60, 24, basic(0xffffff, { map: sky }), 0, 6, -30, { noOutline: true });
  plane(scene, 60, 24, mat('#b39a82'), 0, 0, -18, { rx: -Math.PI / 2, id: 13 });
  // left wall: lockers + shelf with gear
  let id = 100;
  for (let i = 0; i < 4; i++) locker(scene, -W / 2 + 0.3, 1.6 - i * 0.6, 0.6, 2.4, '#2c51b8', Math.PI / 2, (id += 4));
  const shelfM = mat('#5b5f66', { m: 0.3 });
  for (let i = 0; i < 4; i++) box(scene, 0.6, 0.05, 1.2, shelfM, -W / 2 + 0.3, 0.3 + i * 0.7, -1.6, { id: 300 });
  [[-1, 1], [1, 1]].forEach(([s]) => box(scene, 0.04, 2.5, 0.04, shelfM, -W / 2 + 0.05 + (s > 0 ? 0.55 : 0), 1.25, -1.6 + s * 0.58, { id: 301 }));
  box(scene, 0.4, 0.35, 0.5, mat('#c8302a'), -W / 2 + 0.3, 1.23, -1.75, { id: 302 });
  box(scene, 0.3, 0.25, 0.4, mat('#e4b33a'), -W / 2 + 0.3, 0.45, -1.45, { id: 303 });
  box(scene, 0.45, 0.4, 0.5, mat('#333'), -W / 2 + 0.3, 1.95, -1.4, { id: 304 });
  // right wall: helmets shelf + coats on hooks + boot bench
  const shelf = mat('#7a5232', { r: 0.6 });
  box(scene, 0.45, 0.06, 4.2, shelf, W / 2 - 0.22, 2.6, -1.2, { id: 310 });
  ['#c9c9c9', '#c8302a', '#e4b33a', '#6d6f75'].forEach((c, i) => {
    const hz = -3.0 + i * 1.05;
    add(scene, new THREE.SphereGeometry(0.22, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(c, { r: 0.4 }), W / 2 - 0.25, 2.64, hz, { id: 320 + i });
    cyl(scene, 0.3, 0.3, 0.03, mat(c, { r: 0.4 }), W / 2 - 0.25, 2.64, hz, { id: 320 + i });
  });
  const coat = mat('#c79a3c', { r: 0.85 });
  const stripe = mat('#e9e255', { e: 0x444400, ei: 0.2 });
  for (let i = 0; i < 3; i++) {
    const cz = -2.6 + i * 1.2;
    box(scene, 0.25, 1.15, 0.75, coat, W / 2 - 0.2, 1.75, cz, { id: 330 + i });
    box(scene, 0.27, 0.08, 0.77, stripe, W / 2 - 0.2, 1.4, cz, { id: 335 });
    box(scene, 0.27, 0.08, 0.77, stripe, W / 2 - 0.2, 1.3, cz, { id: 335 });
    [-1, 1].forEach((s) => box(scene, 0.22, 0.9, 0.16, coat, W / 2 - 0.22, 1.8, cz + s * 0.45, { id: 340 + i }));
    box(scene, 0.1, 0.05, 0.05, mat('#555'), W / 2 - 0.05, 2.35, cz, { id: 345 });
  }
  box(scene, 0.55, 0.45, 4.2, shelf, W / 2 - 0.3, 0.22, -1.2, { id: 350 });
  for (let i = 0; i < 6; i++) box(scene, 0.25, 0.25, 0.2, mat('#2a2522'), W / 2 - 0.35, 0.58, -3.0 + i * 0.6, { id: 351 });
  // high windows on right wall
  box(scene, 0.06, 0.8, 2.6, mat('#ffcf96', { e: 0xffb070, ei: 0.7 }), W / 2 - 0.02, 4.0, -0.5, { id: 360 });
  box(scene, 0.07, 0.8, 0.06, mat('#7a7a7a'), W / 2 - 0.04, 4.0, -0.5, { id: 361 });
  // ceiling lights + door openers
  [[-3, -2.5], [3, -2.5], [-3.5, 1.5], [3.5, 1.5]].forEach(([x, z]) => {
    box(scene, 0.4, 0.1, 1.8, mat('#888'), x, H - 0.3, z, { id: 370 });
    box(scene, 0.34, 0.02, 1.7, basic(0xfff3a8), x, H - 0.36, z, { noOutline: true, cast: false });
  });
  bays.forEach(([x0, x1]) => {
    const xc = (x0 + x1) / 2;
    box(scene, 0.1, 0.1, 3.4, mat('#707074', { m: 0.4 }), xc, H - 0.5, bz + 1.7, { id: 380 });
    box(scene, 0.4, 0.3, 0.6, mat('#5e5e62'), xc, H - 0.65, bz + 3.4, { id: 381 });
  });
  // the engine, in the right bay heading out
  const ft = fireTruck();
  ft.rotation.y = Math.PI / 2 + 0.18;
  ft.position.set(3.15, 0, -4.4);
  ft.scale.setScalar(0.74);
  scene.add(ft);
}

/* ---------------- panels ---------------- */
export const PANELS = [
  {
    name: 'classroom',
    build: classroom,
    cam: { pos: [3.5, 1.8, 9.2], look: [-1.2, 1.2, 1.4], fov: 60 },
    sun: { pos: [-16, 6.5, -5], target: [0, 0, 4], color: 0xffb060, i: 2.9 },
    amb: [0xffe9d2, 0xd8b896, 1.15],
    bg: '#f6c38a',
  },
  {
    name: 'hallway',
    build: hallway,
    cam: { pos: [0.1, 1.6, 2.2], look: [0.1, 1.48, -20], fov: 64 },
    sun: { pos: [0.6, 2.6, -40], target: [0, 0, -10], color: 0xffcc88, i: 1.8 },
    amb: [0xfff0da, 0xd9c0a0, 1.5],
    bg: '#ffd49a',
  },
  {
    name: 'field',
    build: field,
    cam: { pos: [-2.5, 2.7, 10.5], look: [3.0, 2.8, -20], fov: 56 },
    sun: { pos: [-40, 9, -70], target: [0, 0, 0], color: 0xffc27a, i: 1.7 },
    amb: [0xffe4cc, 0xb8a878, 1.45],
    bg: '#ffc27a',
  },
  {
    name: 'firestation',
    build: fireStation,
    cam: { pos: [-0.6, 2.0, 3.6], look: [0.4, 2.1, -6], fov: 74 },
    sun: { pos: [-4, 17, -36], target: [0, 0, 2], color: 0xffb870, i: 2.6 },
    amb: [0xf6ebe2, 0xbcb2a8, 1.45],
    bg: '#d8d2cc',
  },
];

export function buildPanel(T, panel) {
  THREE = T;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(panel.bg);
  panel.build(scene);
  scene.add(new THREE.HemisphereLight(panel.amb[0], panel.amb[1], panel.amb[2]));
  const sun = new THREE.DirectionalLight(panel.sun.color, panel.sun.i);
  sun.position.set(...panel.sun.pos);
  sun.target.position.set(...panel.sun.target);
  scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 140 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xfff4ea, 0.35);
  fill.position.set(...panel.cam.pos);
  scene.add(fill);
  // every mesh its own outline id unless set
  let n = 2000;
  scene.traverse((o) => {
    if (o.isMesh && !o.userData.objectId) o.userData.objectId = n++;
  });
  return scene;
}
