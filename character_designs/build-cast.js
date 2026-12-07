/**
 * Cast builder — every character in charter/charter(1..7).png built on Leo's proven
 * soft-clay rig (build-character.js): same skeleton, head shape, hands, pose and ink style,
 * so all sheets line up exactly with the first character.
 *
 * A character is a JSON spec (cast/specs/*.json): palette + head + top + bottom + shoes + acc.
 * `variants` hold per-view outfit overrides (e.g. Reyes: uniform vs. turnout gear).
 */
import {
  createClayMaterial,
  createBlushTexture,
  tagPart,
  makeTubeSeam,
  headShapeAt,
  HEAD_RY,
  buildSculptedHairGeometry,
  buildEyebrowMesh,
  buildHandMesh,
  createFloorContactShadowTexture,
} from './build-character.js';

export { createBlushTexture };

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const sstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

function M(THREE, hex, rough = 0.85, emi = 0, extra = {}) {
  const m = createClayMaterial(THREE, hex, rough, emi ? hex : null, emi);
  Object.assign(m, extra);
  return m;
}

function isObj(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}
export function deepMerge(a, b) {
  if (!isObj(a) || !isObj(b)) return b === undefined ? a : b;
  const out = { ...a };
  for (const k of Object.keys(b)) out[k] = isObj(a[k]) && isObj(b[k]) ? deepMerge(a[k], b[k]) : b[k];
  return out;
}
export function resolveSpec(spec, variant) {
  if (!variant || !spec.variants || !spec.variants[variant]) return spec;
  return deepMerge(spec, spec.variants[variant]);
}

function canvasTex(THREE, w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* ------------------------------------------------------------------ */
/* Generic tube along a curve (parallel-transport frames, no twisting) */
/* ------------------------------------------------------------------ */
export function tubeGeo(THREE, curve, rFn, o = {}) {
  const { t0 = 0, t1 = 1, segT = 32, segR = 20, zScale = 1, caps = false, squash = 1 } = o;
  const pts = [];
  const tans = [];
  for (let i = 0; i <= segT; i++) {
    const t = t0 + ((t1 - t0) * i) / segT;
    pts.push(curve.getPointAt(t));
    tans.push(curve.getTangentAt(t).normalize());
  }
  const helper = Math.abs(tans[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  let N = new THREE.Vector3().crossVectors(tans[0], helper).normalize();
  const pos = [];
  const idx = [];
  for (let i = 0; i <= segT; i++) {
    const T = tans[i];
    N = N.sub(T.clone().multiplyScalar(N.dot(T))).normalize();
    const B = new THREE.Vector3().crossVectors(T, N).normalize();
    const r = rFn(i / segT, t0 + ((t1 - t0) * i) / segT);
    for (let j = 0; j <= segR; j++) {
      const a = (j / segR) * Math.PI * 2;
      const ox = N.x * Math.cos(a) * r + B.x * Math.sin(a) * r * squash;
      const oy = N.y * Math.cos(a) * r + B.y * Math.sin(a) * r * squash;
      const oz = N.z * Math.cos(a) * r + B.z * Math.sin(a) * r * squash;
      pos.push(pts[i].x + ox, pts[i].y + oy, pts[i].z + oz * zScale);
    }
  }
  const row = segR + 1;
  for (let i = 0; i < segT; i++) {
    for (let j = 0; j < segR; j++) {
      const a = i * row + j;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  if (caps) {
    [0, segT].forEach((i, k) => {
      const c = pos.length / 3;
      pos.push(pts[i].x, pts[i].y, pts[i].z);
      for (let j = 0; j < segR; j++) {
        const a = i * row + j;
        if (k === 0) idx.push(c, a + 1, a);
        else idx.push(c, a, a + 1);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* Rounded box (superellipsoid) */
function roundBoxGeo(THREE, hx, hy, hz, p = 3.4, segW = 32, segH = 24) {
  const g = new THREE.SphereGeometry(1, segW, segH);
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i);
    const y = a.getY(i);
    const z = a.getZ(i);
    const n = Math.pow(Math.pow(Math.abs(x), p) + Math.pow(Math.abs(y), p) + Math.pow(Math.abs(z), p), 1 / p) || 1;
    a.setXYZ(i, (x / n) * hx, (y / n) * hy, (z / n) * hz);
  }
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ */
/* Eyes                                                                */
/* ------------------------------------------------------------------ */
function createCastEyeTexture(THREE, o) {
  const { iris = '#562818', irisScale = 1, expression = 'neutral', lashes = 0, side = 1, mimic = false } = o;
  return canvasTex(THREE, 256, 320, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const rx = w * 0.44;
    const ry = h * 0.45;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();
    if (mimic) {
      const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, rx);
      g.addColorStop(0, '#0b0605');
      g.addColorStop(0.8, '#120907');
      g.addColorStop(1, '#2a1410');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.055, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    const c = new THREE.Color(iris);
    const light = '#' + c.clone().lerp(new THREE.Color('#ffffff'), 0.22).getHexString();
    const dark = '#' + c.clone().multiplyScalar(0.55).getHexString();
    const irisR = w * 0.38 * irisScale;
    const irisY = cy + (expression === 'neutral' ? 3 : 0);
    const ig = ctx.createRadialGradient(cx, irisY, irisR * 0.22, cx, irisY, irisR);
    ig.addColorStop(0, light);
    ig.addColorStop(0.76, iris);
    ig.addColorStop(1, dark);
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.arc(cx, irisY, irisR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#150c09';
    ctx.beginPath();
    ctx.arc(cx, irisY, irisR * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - irisR * 0.34, irisY - irisR * 0.35, w * 0.085 * Math.max(0.7, irisScale), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#2e1a13';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx - 2, ry - 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#291711';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 1.02 * Math.PI, 1.98 * Math.PI);
    ctx.stroke();
    if (lashes) {
      // eyeliner wing / lash flicks at the outer corner
      const ox = side > 0 ? 1 : -1;
      ctx.lineWidth = 12;
      ctx.beginPath();
      const ax = cx + ox * rx * 0.88;
      const ay = cy - ry * 0.42;
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + ox * 26, ay - 26 * lashes);
      ctx.stroke();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Hair                                                                */
/* ------------------------------------------------------------------ */
function makeHemNeat(o = {}) {
  const front = o.front ?? 0.118;
  const amp = o.scallop ?? 0;
  const burn = o.sideburn ?? -0.012;
  const above = o.aboveEar ?? 0.05;
  const nape = o.nape ?? -0.11;
  return (phi) => {
    const a = Math.abs(phi);
    if (a < 0.84) {
      let y = front - 0.012 * Math.pow(a / 0.84, 2);
      if (amp) y -= amp * Math.pow(0.5 + 0.5 * Math.cos((a * Math.PI) / 0.185), 0.56);
      return y;
    }
    if (a < 1.06) return lerp(front - 0.012, burn, sstep(0.84, 1.06, a));
    if (a < 1.3) return burn - 0.008 * Math.sin(((a - 1.06) / 0.24) * Math.PI);
    if (a < 1.42) return lerp(burn, above, sstep(1.3, 1.42, a));
    if (a < 1.86) return above + 0.006 * Math.sin(((a - 1.42) / 0.44) * Math.PI);
    if (a < 2.3) return lerp(above, nape, sstep(1.86, 2.3, a));
    return nape - 0.008 * Math.sin(((a - 2.3) / (Math.PI - 2.3)) * Math.PI * 0.5);
  };
}

function hemBob(phi) {
  const a = Math.abs(phi);
  if (a < 0.95) {
    // side-swept fringe, parted on the character's right
    const t = (phi + 0.95) / 1.9;
    return 0.092 - 0.026 * Math.sin(t * Math.PI) + 0.012 * (phi / 0.95);
  }
  const edge = phi > 0 ? 0.104 : 0.080;
  if (a < 1.32) return lerp(edge, -0.168, sstep(0.95, 1.32, a));
  return -0.168 - 0.01 * ((a - 1.32) / (Math.PI - 1.32));
}

function hemPony(phi) {
  const a = Math.abs(phi);
  if (a < 0.95) return 0.080;
  if (a < 1.2) return lerp(0.08, 0.012, sstep(0.95, 1.2, a));
  if (a < 1.38) return 0.012;
  if (a < 1.5) return lerp(0.012, 0.05, sstep(1.38, 1.5, a));
  if (a < 1.86) return 0.05;
  if (a < 2.3) return lerp(0.05, -0.085, sstep(1.86, 2.3, a));
  return -0.085;
}

function hairShellGeo(THREE, hemY, o = {}) {
  const { segU = 160, segV1 = 36, segV2 = 18, sx = 1.064, sy = 1.04, sz = 1.052, crown = 0.05, bulge = null, hangScale = 1.0, flare = 0.0, belly = 0.0, curl = 0.011 } = o;
  const pos = [];
  const idx = [];
  const rows = segV1 + segV2 + 2;
  for (let iv = 0; iv < rows; iv++) {
    for (let iu = 0; iu <= segU; iu++) {
      const phi = -Math.PI + (iu / segU) * Math.PI * 2;
      const hem = hemY(phi);
      const thE = hem >= 0 ? Math.acos(Math.max(-0.98, Math.min(0.98, hem / HEAD_RY))) : Math.PI / 2;
      const at = (th) => {
        const ny = Math.cos(th);
        const s = Math.sin(th);
        const [hx, hy, hz] = castHeadAt(s * Math.sin(phi), ny, s * Math.cos(phi));
        const b = bulge ? bulge(phi, ny) : 1;
        return [hx * sx * b, hy * (sy + crown * Math.pow(Math.max(0, ny), 1.5)) + 0.002, hz * sz * b - 0.002];
      };
      let p;
      if (iv <= segV1) {
        p = at((iv / segV1) * thE);
      } else {
        const e = at(thE);
        const s = (iv - segV1) / (segV2 + 0);
        if (hem >= 0) {
          p = e;
        } else {
          const ss = Math.min(1, s);
          const k = hangScale * (1 + flare * ss * ss + belly * Math.sin(ss * Math.PI));
          p = [e[0] * k, lerp(e[1], hem, ss), e[2] * k];
        }
        if (iv === rows - 1) {
          // inward curl at the hem for a soft thick edge
          const r = Math.hypot(p[0], p[2]) || 1;
          p = [p[0] - (p[0] / r) * curl, p[1] + 0.004, p[2] - (p[2] / r) * curl];
        }
      }
      pos.push(p[0], p[1], p[2]);
    }
  }
  const row = segU + 1;
  for (let iv = 0; iv < rows - 1; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * row + iu;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Cast head: wider, rounder, fuller-jawed than Leo's original egg shape (matches the drawn sheets)
export const HS = { x: 1.13, y: 0.935, z: 1.04 };
function castHeadAt(nx, ny, nz) {
  let [x, y, z] = headShapeAt(nx, ny, nz);
  if (y < 0) {
    const t = Math.min(1, -y / HEAD_RY);
    x *= 1 + 0.075 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (1 - 0.35 * t);
    z *= 1 + 0.03 * Math.sin(Math.PI * t);
  }
  return [x * HS.x, y * HS.y, z * HS.z];
}

function headSurf(phi, th, k = 1.0) {
  const s = Math.sin(th);
  const [x, y, z] = castHeadAt(s * Math.sin(phi), Math.cos(th), s * Math.cos(phi));
  return [x * k, y * k, z * k];
}

function buildHair(THREE, H, P) {
  const hc = H.hair || {};
  const style = hc.style || 'scallop';
  const color = hc.color || P.hair;
  const mat = M(THREE, color, 0.8, 0, { side: THREE.DoubleSide });
  const g = new THREE.Group();
  if (style === 'none') return g;
  if (style === 'scallop') {
    g.add(tagPart(new THREE.Mesh(buildSculptedHairGeometry(THREE).scale(HS.x * 1.012, HS.y * 1.03, HS.z * 1.01).translate(0, -0.006, 0), mat), 15));
    return g;
  }
  if (style === 'neat') {
    const geo = hairShellGeo(THREE, makeHemNeat({ front: 0.122, scallop: 0 }), {
      crown: 0.075,
      bulge: (phi, ny) => 1 + 0.035 * Math.exp(-(phi * phi) / 0.25) * sstep(0.55, 0.9, ny),
    });
    g.add(tagPart(new THREE.Mesh(geo, mat), 15));
    // wavy top tuft
    [[-0.03, 0.0], [0.035, 0.012]].forEach(([x, dz]) => {
      const t = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 14), mat);
      t.scale.set(1.2, 0.55, 0.9);
      t.position.set(x, 0.232, 0.06 + dz);
      g.add(tagPart(t, 15));
    });
    g.add(makeTubeSeam(THREE, [new THREE.Vector3(-0.07, 0.218, 0.105), new THREE.Vector3(-0.01, 0.238, 0.095), new THREE.Vector3(0.05, 0.224, 0.11)], 0.0022, '#1c120d'));
    return g;
  }
  if (style === 'bob') {
    const geo = hairShellGeo(THREE, hemBob, {
      segV2: 24,
      crown: 0.07,
      sx: 1.08,
      sz: 1.07,
      hangScale: 1.02,
      flare: -0.2,
      belly: 0.13,
      curl: 0.045,
      bulge: (phi, ny) => 1 + 0.03 * sstep(0.2, -0.6, ny),
    });
    g.add(tagPart(new THREE.Mesh(geo, mat), 15));
    // fringe strand lines
    [-0.4, -0.12, 0.2, 0.5].forEach((ph) => {
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const th = lerp(0.35, Math.acos(hemBob(ph) / HEAD_RY) - 0.06, k / 6);
        const [x, y, z] = headSurf(ph + 0.12 * (k / 6), th, 1.075);
        pts.push(new THREE.Vector3(x, y, z));
      }
      g.add(makeTubeSeam(THREE, pts, 0.0016, '#5e2412'));
    });
    return g;
  }
  if (style === 'ponytail') {
    const geo = hairShellGeo(THREE, hemPony, {
      sx: 1.045,
      sz: 1.045,
      crown: 0.05,
      curl: 0.014,
      bulge: (phi, ny) => 1 + 0.03 * Math.exp(-(phi * phi) / 0.5) * sstep(0.2, 0.6, ny),
    });
    g.add(tagPart(new THREE.Mesh(geo, mat), 15));
    // blunt bang comb lines
    [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6].forEach((ph) => {
      const th1 = Math.acos(0.08 / HEAD_RY) - 0.03;
      const pts = [];
      for (let k = 0; k <= 4; k++) {
        const [x, y, z] = headSurf(ph, lerp(th1 - 0.32, th1, k / 4), 1.085);
        pts.push(new THREE.Vector3(x, y, z));
      }
      g.add(makeTubeSeam(THREE, pts, 0.0017, '#5a3214'));
    });
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.1, -0.17),
      new THREE.Vector3(0, 0.15, -0.27),
      new THREE.Vector3(0, 0.09, -0.345),
      new THREE.Vector3(0, -0.04, -0.365),
      new THREE.Vector3(0, -0.18, -0.325),
      new THREE.Vector3(0, -0.275, -0.265),
      new THREE.Vector3(0, -0.31, -0.205),
    ]);
    const pg = tubeGeo(THREE, curve, (u) => Math.max(0.004, u < 0.18 ? lerp(0.05, 0.078, u / 0.18) : 0.078 * Math.pow(1 - (u - 0.18) / 0.82, 0.7)), { segT: 48, segR: 18, caps: true, squash: 0.8 });
    g.add(tagPart(new THREE.Mesh(pg, mat), 17));
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.018, 12, 24), M(THREE, hc.tie || '#9b4bc0', 0.7));
    tie.position.set(0, 0.118, -0.2);
    tie.rotation.x = 1.05;
    g.add(tagPart(tie, 18));
    return g;
  }
  if (style === 'curly') {
    const fadeMat = M(THREE, hc.fade || color, 0.85, 0, { side: THREE.DoubleSide, transparent: true, opacity: 0.55 });
    const geo = hairShellGeo(THREE, makeHemNeat({ front: 0.136, scallop: 0, aboveEar: 0.045, nape: -0.1 }), { sx: 1.012, sz: 1.01, sy: 1.012, crown: 0.0, curl: 0.002 });
    g.add(tagPart(new THREE.Mesh(geo, fadeMat), 14));
    const curlGeo = new THREE.SphereGeometry(0.036, 14, 10);
    let seed = 7;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const top = new THREE.Mesh(curlGeo, mat);
    top.position.set(0, 0.262, 0.0);
    g.add(tagPart(top, 15));
    for (let k = 1; k <= 7; k++) {
      const th = k * 0.135;
      const circ = 2 * Math.PI * 0.18 * Math.sin(th);
      const n = Math.max(3, Math.round(circ / 0.048));
      for (let j = 0; j < n; j++) {
        const phi = (j / n) * Math.PI * 2 + k * 0.37;
        const thMax = 0.78 + 0.3 * (1 - Math.cos(phi)) * 0.5;
        if (th > thMax) continue;
        const [x, y, z] = headSurf(phi, th, 1.06);
        const c = new THREE.Mesh(curlGeo, mat);
        const s = 0.9 + 0.25 * rnd();
        c.scale.set(s, s * 0.92, s);
        c.position.set(x, y + 0.012, z);
        g.add(tagPart(c, 15));
      }
    }
    return g;
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* Mustache / helmet                                                   */
/* ------------------------------------------------------------------ */
function buildMustache(THREE, color) {
  const s = new THREE.Shape();
  s.moveTo(0, 0.010);
  s.bezierCurveTo(0.018, 0.022, 0.045, 0.02, 0.062, 0.004);
  s.bezierCurveTo(0.072, -0.006, 0.078, -0.02, 0.074, -0.03);
  s.bezierCurveTo(0.062, -0.018, 0.04, -0.012, 0.022, -0.012);
  s.bezierCurveTo(0.01, -0.012, 0.004, -0.006, 0, -0.004);
  s.bezierCurveTo(-0.004, -0.006, -0.01, -0.012, -0.022, -0.012);
  s.bezierCurveTo(-0.04, -0.012, -0.062, -0.018, -0.074, -0.03);
  s.bezierCurveTo(-0.078, -0.02, -0.072, -0.006, -0.062, 0.004);
  s.bezierCurveTo(-0.045, 0.02, -0.018, 0.022, 0, 0.010);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 4, curveSegments: 24 });
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i);
    a.setZ(i, a.getZ(i) - 3.2 * x * x);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, M(THREE, color, 0.8));
  return tagPart(m, 19);
}

function shieldShape(THREE) {
  const s = new THREE.Shape();
  s.moveTo(-0.062, 0);
  s.lineTo(0.062, 0);
  s.lineTo(0.068, 0.108);
  s.quadraticCurveTo(0.05, 0.15, 0.03, 0.162);
  s.quadraticCurveTo(0.012, 0.18, 0, 0.19);
  s.quadraticCurveTo(-0.012, 0.18, -0.03, 0.162);
  s.quadraticCurveTo(-0.05, 0.15, -0.068, 0.108);
  s.closePath();
  return s;
}

function buildHelmet(THREE, cfg) {
  const g = new THREE.Group();
  const shell = M(THREE, cfg.color || '#1f1f22', 0.55, 0, { side: THREE.DoubleSide });
  const ribMat = '#' + new THREE.Color(cfg.color || '#1f1f22').multiplyScalar(cfg.ribDark ?? 0.7).getHexString();
  const base = cfg.base ?? 0.1;
  const RX = 0.214;
  const RY = cfg.ry ?? 0.255;
  const RZ = 0.236;
  const domeGeo = new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  domeGeo.scale(RX, RY, RZ);
  const dome = new THREE.Mesh(domeGeo, shell);
  dome.position.set(0, base, -0.012);
  g.add(tagPart(dome, 90));

  // ribs over the dome, front to back
  [-0.15, -0.09, 0.09, 0.15, 0].forEach((xo) => {
    const k = Math.sqrt(1 - Math.pow(xo / RX, 2));
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const a0 = Math.abs(xo) < 0.08 ? 0.98 : 0.12;
      const al = a0 + (i / 16) * (Math.PI - 0.12 - a0);
      pts.push(new THREE.Vector3(xo, base + RY * k * Math.sin(al) + 0.002, RZ * k * Math.cos(al) - 0.012));
    }
    const tube = new THREE.Mesh(tubeGeo(THREE, new THREE.CatmullRomCurve3(pts), () => (xo === 0 ? 0.013 : 0.006), { segT: 40, segR: 10 }), M(THREE, xo === 0 ? cfg.color : ribMat, 0.55));
    g.add(tagPart(tube, xo === 0 ? 91 : 90, xo !== 0));
  });

  // brim: wide, flat at the front, long sloping "duckbill" at the back
  const segU = 96;
  const pos = [];
  const idx = [];
  const T = 0.012;
  for (let layer = 0; layer < 2; layer++) {
    for (let iv = 0; iv <= 4; iv++) {
      const v = iv / 4;
      for (let iu = 0; iu <= segU; iu++) {
        const phi = (iu / segU) * Math.PI * 2;
        const back = (1 - Math.cos(phi)) * 0.5;
        const rOut = 0.245 + 0.1 * sstep(0.45, 1.0, back);
        const rIn = 0.2;
        const r = lerp(rIn, rOut, v);
        const sx = Math.sin(phi);
        const sz = Math.cos(phi);
        const drop = (0.004 + 0.105 * sstep(0.35, 1.0, back)) * Math.pow(v, 1.4) - 0.012 * (1 - back) * v * v;
        pos.push(sx * r * (RX / 0.2) * 0.94, base - drop - layer * T, sz * r * (RZ / 0.2) * 0.94 - 0.012);
      }
    }
  }
  const row = segU + 1;
  const L = 5 * row;
  for (let iv = 0; iv < 4; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * row + iu;
      idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      const b = L + a;
      idx.push(b, b + row, b + 1, b + 1, b + row, b + row + 1);
    }
  }
  for (let iu = 0; iu < segU; iu++) {
    const a = 4 * row + iu;
    const b = L + a;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const brimGeo = new THREE.BufferGeometry();
  brimGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  brimGeo.setIndex(idx);
  brimGeo.computeVertexNormals();
  g.add(tagPart(new THREE.Mesh(brimGeo, shell), 92));

  // front shield
  const sh = new THREE.Group();
  const shape = shieldShape(THREE);
  const domeZ = (x, y) => RZ * Math.sqrt(Math.max(0.02, 1 - (x / RX) ** 2 - ((y - base) / RY) ** 2)) - 0.012;
  // flat shield on the dome's tangent plane at its centre (a convex dome always lies behind it)
  const yc = base + 0.008 + 0.095;
  const zc = domeZ(0, yc);
  const dzdy = (domeZ(0, yc + 0.001) - domeZ(0, yc - 0.001)) / 0.002;
  const wrap = (geo, lift) => {
    geo.translate(0, -0.095, lift);
    geo.scale(1.05, 1.02, 1);
    return geo;
  };
  const sg = wrap(new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 12 }), 0.004);
  sh.add(tagPart(new THREE.Mesh(sg, M(THREE, cfg.shieldColor || '#c8302c', 0.6)), 93));
  const tex = canvasTex(THREE, 256, 384, (ctx, w, h) => {
    const bg = cfg.shieldColor || '#c8302c';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const fg = cfg.shieldInk || '#f3ece1';
    if (cfg.shieldStyle === 'bars') {
      ctx.fillStyle = fg;
      ctx.fillRect(w * 0.16, h * 0.2, w * 0.68, h * 0.12);
      ctx.fillRect(w * 0.12, h * 0.8, w * 0.76, h * 0.1);
      return;
    }
    ctx.strokeStyle = '#7d1a17';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.36, w * 0.36, h * 0.13, 0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.lineWidth = 34;
    ctx.strokeStyle = fg;
    ctx.stroke();
    if (cfg.shieldTop) {
      ctx.fillStyle = '#7d1a17';
      ctx.font = 'bold 30px DejaVu Sans, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cfg.shieldTop, w / 2, h * 0.27);
    }
    ctx.fillStyle = fg;
    const bx = w * 0.3;
    const by = h * 0.4;
    ctx.fillRect(bx, by, w * 0.4, h * 0.3);
    ctx.fillStyle = '#b52a26';
    ctx.font = 'bold 120px DejaVu Sans, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cfg.shieldNumber || '7', w / 2, by + h * 0.155);
    ctx.fillStyle = fg;
    ctx.fillRect(w * 0.18, h * 0.82, w * 0.64, h * 0.07);
  });
  const fg = new THREE.ShapeGeometry(shape, 16);
  const uv = fg.attributes.uv;
  const fp = fg.attributes.position;
  for (let i = 0; i < fp.count; i++) uv.setXY(i, (fp.getX(i) + 0.07) / 0.14, fp.getY(i) / 0.19);
  wrap(fg, 0.0155);
  const face = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2 }));
  face.userData.noOutline = true;
  sh.add(face);
  sh.position.set(0, yc, zc + 0.004);
  sh.rotation.x = Math.atan(dzdy);
  g.add(sh);

  if (cfg.sideReflectors) {
    [-1, 1].forEach((s) => {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.035, 0.07), M(THREE, '#f2d933', 0.5, 0.2));
      r.position.set(s * 0.2, base + 0.06, -0.03);
      r.rotation.z = s * 0.35;
      g.add(tagPart(r, 94));
    });
  }
  g.scale.set(1.1, 1, 1.04);
  return g;
}

/* ------------------------------------------------------------------ */
/* Head                                                                */
/* ------------------------------------------------------------------ */
const EXPR = {
  neutral: { iris: 1, brow: [0.058, 0.02], mouth: 'smile' },
  normal: { iris: 1, brow: [0.058, 0.02], mouth: 'smile' },
  scared: { iris: 0.54, brow: [0.065, -0.34], mouth: 'scared' },
  worried: { iris: 0.72, brow: [0.064, -0.3], mouth: 'worried' },
  uncanny_wide_smile: { iris: 0.62, brow: [0.071, -0.05], mouth: 'grin' },
  uncanny_wide_eyed_smile: { iris: 0.55, brow: [0.073, -0.08], mouth: 'grin' },
  eerie_smile: { iris: 0.62, brow: [0.07, -0.05], mouth: 'grin' },
  stern: { iris: 0.92, brow: [0.05, 0.3], mouth: 'frown' },
  counting: { iris: 0.9, brow: [0.062, -0.04], mouth: 'o' },
  talking: { iris: 1, brow: [0.06, -0.06], mouth: 'talk' },
  mimic: { mimic: true, brow: [0.048, 0.4], mouth: 'teeth' },
};

function buildMouth(THREE, kind, P, dy = 0) {
  const g = new THREE.Group();
  const ink = P.outline || '#231a17';
  const dark = new THREE.MeshBasicMaterial({ color: '#451614' });
  const flat = (geo, mat, x, y, z, sx = 1, sy = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y + dy, z);
    m.scale.set(sx, sy, 1);
    m.userData.noOutline = true;
    g.add(m);
    return m;
  };
  const seam = (pts, r = 0.0022, c = '#4a271b') => g.add(makeTubeSeam(THREE, pts.map(([x, y, z]) => new THREE.Vector3(x, y + dy, z)), r, c));
  if (kind === 'smile') {
    seam([[-0.044, -0.082, 0.16], [0, -0.09, 0.17], [0.044, -0.082, 0.16]]);
  } else if (kind === 'frown') {
    seam([[-0.04, -0.094, 0.161], [0, -0.086, 0.171], [0.04, -0.094, 0.161]]);
  } else if (kind === 'worried') {
    flat(new THREE.CircleGeometry(0.02, 24), dark, 0, -0.092, 0.171, 1.25, 0.62);
    seam([[-0.026, -0.094, 0.167], [0, -0.084, 0.173], [0.026, -0.094, 0.167]], 0.0018, ink);
  } else if (kind === 'o' || kind === 'talk') {
    const w = kind === 'o' ? 0.9 : 1.3;
    flat(new THREE.CircleGeometry(0.024, 24), dark, 0, -0.092, 0.17, w, 1.0);
    flat(new THREE.CircleGeometry(0.014, 16, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#d45a5a' }), 0, -0.106, 0.1715, w * 1.1, 0.8);
    if (kind === 'talk') flat(new THREE.CircleGeometry(0.03, 20, Math.PI * 0.2, Math.PI * 0.6), new THREE.MeshBasicMaterial({ color: '#faf8f6' }), 0, -0.106, 0.1712, 0.9, 0.5);
    seam([[-0.026 * w, -0.092, 0.166], [0, -0.068, 0.173], [0.026 * w, -0.092, 0.166]], 0.0018, ink);
    seam([[-0.026 * w, -0.092, 0.166], [0, -0.117, 0.172], [0.026 * w, -0.092, 0.166]], 0.0018, ink);
  } else if (kind === 'scared') {
    flat(new THREE.CircleGeometry(0.044, 24, 0, Math.PI), dark, 0, -0.108, 0.165, 1.26, 1.22);
    flat(new THREE.CircleGeometry(0.034, 20, 0.15 * Math.PI, 0.7 * Math.PI), new THREE.MeshBasicMaterial({ color: '#faf8f6' }), 0, -0.08, 0.168, 1.15, 0.45);
    flat(new THREE.CircleGeometry(0.022, 16, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#d45a5a' }), 0, -0.108, 0.169);
    seam([[-0.052, -0.108, 0.16], [0, -0.058, 0.172], [0.052, -0.108, 0.16]], 0.002, ink);
    seam([[-0.052, -0.108, 0.16], [0, -0.11, 0.172], [0.052, -0.108, 0.16]], 0.002, ink);
  } else if (kind === 'grin' || kind === 'teeth') {
    const W = kind === 'teeth' ? 0.124 : 0.088;
    const D = kind === 'teeth' ? 0.118 : 0.088;
    const sh = new THREE.Shape();
    sh.moveTo(-W, 0);
    sh.quadraticCurveTo(0, -0.018, W, 0);
    sh.bezierCurveTo(W * 1.02, -D, -W * 1.02, -D, -W, 0);
    flat(new THREE.ShapeGeometry(sh, 24), new THREE.MeshBasicMaterial({ color: kind === 'teeth' ? '#1b0c09' : ink }), 0, -0.052, 0.166, 1.06, 1.06);
    if (kind === 'grin') {
      flat(new THREE.ShapeGeometry(sh, 24), new THREE.MeshBasicMaterial({ color: '#fbf9f7' }), 0, -0.054, 0.168, 0.95, 0.95);
      seam([[-0.078, -0.08, 0.169], [0, -0.09, 0.177], [0.078, -0.08, 0.169]], 0.0018, ink);
    } else {
      // two rows of sharp fangs
      const tooth = new THREE.MeshBasicMaterial({ color: '#f1ead8', side: THREE.DoubleSide });
      const n = 10;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        const x = lerp(-W * 0.92, W * 0.92, u);
        const yTop = -0.052 - 0.018 * (1 - Math.pow(2 * u - 1, 2)) * 0.5 - 0.002;
        const tw = 0.0122;
        const tg = new THREE.BufferGeometry();
        tg.setAttribute('position', new THREE.Float32BufferAttribute([x - tw, yTop, 0, x + tw, yTop, 0, x, yTop - 0.03 * (1 - 0.5 * Math.abs(2 * u - 1)), 0], 3));
        const t = new THREE.Mesh(tg, tooth);
        t.position.set(0, dy, 0.1685);
        t.userData.noOutline = true;
        g.add(t);
        const yBot = -0.052 - D * 0.72 * (1 - Math.pow(2 * u - 1, 2) * 0.85);
        const bg = new THREE.BufferGeometry();
        bg.setAttribute('position', new THREE.Float32BufferAttribute([x - tw, yBot, 0, x, yBot + 0.026 * (1 - 0.5 * Math.abs(2 * u - 1)), 0, x + tw, yBot, 0], 3));
        const b = new THREE.Mesh(bg, tooth);
        b.position.set(0, dy, 0.1685);
        b.userData.noOutline = true;
        g.add(b);
      }
    }
  }
  return g;
}

export function buildCastHead(THREE, spec, expression = 'neutral', o = {}) {
  const { withHair = true, blushTex = null, helmet = true } = o;
  const P = spec.palette;
  const H = spec.head || {};
  const E = EXPR[expression] || EXPR.neutral;
  const skinMat = M(THREE, P.skin, 0.85);
  const earInner = M(THREE, P.skinShadow, 0.88);
  const browMat = M(THREE, H.browColor || (H.hair && H.hair.color) || P.hair, 0.82);
  const head = new THREE.Group();

  const geo = new THREE.SphereGeometry(1, 68, 52);
  const a = geo.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const [x, y, z] = castHeadAt(a.getX(i), a.getY(i), a.getZ(i));
    a.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  head.add(tagPart(new THREE.Mesh(geo, skinMat), 10));

  const earGeo = new THREE.SphereGeometry(0.052, 24, 18);
  earGeo.scale(0.62, 1.18, 0.44);
  const cavGeo = new THREE.SphereGeometry(0.028, 16, 12);
  cavGeo.scale(0.45, 0.96, 0.34);
  const earOut = H.earOut || 0;
  if (H.ears !== false) [-1, 1].forEach((side, i) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * (0.2 + earOut), -0.03, -0.012);
    ear.rotation.y = side * -0.18;
    head.add(tagPart(ear, 11 + i));
    const cav = new THREE.Mesh(cavGeo, earInner);
    cav.position.set(side * (0.202 + earOut), -0.03, 0.005);
    cav.rotation.y = side * -0.18;
    cav.userData.noOutline = true;
    head.add(cav);
  });

  if (withHair) head.add(buildHair(THREE, H, P));

  if (blushTex) {
    const bMat = new THREE.MeshBasicMaterial({ map: blushTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    [-1, 1].forEach((side) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.092, 0.056), bMat);
      b.position.set(side * 0.108, -0.06, 0.172);
      b.rotation.set(0.08, side * 0.52, 0);
      b.userData.noOutline = true;
      head.add(b);
    });
  }

  const noseGeo = new THREE.SphereGeometry(0.031, 24, 18);
  noseGeo.scale(1.05, 0.95, 0.95);
  const nose = new THREE.Mesh(noseGeo, H.noseColor ? M(THREE, H.noseColor, 0.85) : skinMat);
  nose.position.set(0, -0.036, 0.181);
  head.add(tagPart(nose, 10, true));

  const eyePlane = new THREE.PlaneGeometry(0.09, 0.104, 10, 10);
  const ep = eyePlane.attributes.position;
  for (let i = 0; i < ep.count; i++) ep.setZ(i, -(ep.getX(i) ** 2 * 1.9 + ep.getY(i) ** 2 * 1.1));
  eyePlane.computeVertexNormals();
  [-1, 1].forEach((side) => {
    const tex = createCastEyeTexture(THREE, { iris: H.iris || P.eyeIris || '#562818', irisScale: E.iris || 1, expression, lashes: H.lashes || 0, side, mimic: !!E.mimic });
    const eye = new THREE.Mesh(eyePlane, new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, polygonOffset: true, polygonOffsetFactor: -4 }));
    eye.position.set(side * 0.079, -0.006, 0.178);
    eye.rotation.y = side * 0.4;
    eye.userData.noOutline = true;
    head.add(eye);
    const brow = buildEyebrowMesh(THREE, browMat);
    const bs = (H.browR || 0.0105) / 0.0105;
    brow.scale.set(1, bs, bs);
    brow.position.set(side * 0.08, E.brow[0] - 0.002, 0.172);
    brow.rotation.set(0, side * 0.36, side * E.brow[1]);
    head.add(brow);
  });

  const mouthDY = H.mustache ? (E.mouth === 'teeth' ? -0.026 : -0.016) : 0;
  const mouth = buildMouth(THREE, E.mouth, P, mouthDY);
  mouth.position.set(0, -0.012, 0.01);
  mouth.scale.set(1.25, 1.05, 1);
  head.add(mouth);
  if (H.mustache) {
    const mu = buildMustache(THREE, (H.hair && H.hair.color) || P.hair);
    mu.position.set(0, -0.07, 0.182);
    mu.scale.set(1.32, 1.4, 1.1);
    head.add(mu);
  }
  if (helmet && H.helmet) head.add(buildHelmet(THREE, H.helmet));
  return head;
}

/* ------------------------------------------------------------------ */
/* Body                                                                */
/* ------------------------------------------------------------------ */
const TORSO_PTS = [
  [0.156, 0.0],
  [0.162, 0.026],
  [0.156, 0.048],
  [0.18, 0.096],
  [0.175, 0.25],
  [0.162, 0.4],
  [0.146, 0.482],
  [0.108, 0.526],
  [0.078, 0.548],
];
function torsoR(ly) {
  if (ly <= 0) return TORSO_PTS[0][0];
  for (let i = 1; i < TORSO_PTS.length; i++) {
    const [r1, y1] = TORSO_PTS[i];
    const [r0, y0] = TORSO_PTS[i - 1];
    if (ly <= y1) return lerp(r0, r1, (ly - y0) / (y1 - y0));
  }
  return TORSO_PTS[TORSO_PTS.length - 1][0];
}

function makeTorso(THREE, T, mat, id = 22) {
  const pts = [new THREE.Vector2(0.001, 0), ...TORSO_PTS.map(([r, y]) => new THREE.Vector2(r, y)), new THREE.Vector2(0.001, 0.548)];
  const g = new THREE.LatheGeometry(pts, 48);
  g.scale(T.sx, T.sy, T.sz);
  const m = new THREE.Mesh(g, mat);
  m.position.set(0, T.y, 0.002);
  return tagPart(m, id);
}
/* torso radius at world height y */
function tR(T, y) {
  return torsoR((y - T.y) / T.sy);
}
function torsoZ(T, x, y, sign = 1) {
  const r = tR(T, y);
  const k = 1 - Math.pow(x / (r * T.sx), 2);
  return sign * r * T.sz * Math.sqrt(Math.max(0, k)) + 0.002;
}

function torsoBand(THREE, T, y0, y1, mat, id, grow = 1.014) {
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const y = lerp(y0, y1, i / 6);
    pts.push(new THREE.Vector2(tR(T, y) * grow, (y - T.y) / T.sy));
  }
  const g = new THREE.LatheGeometry(pts, 48);
  g.scale(T.sx, T.sy, T.sz);
  const m = new THREE.Mesh(g, mat);
  m.position.set(0, T.y, 0.002);
  return tagPart(m, id, true);
}

/* curved patch on the torso front (sign=1) or back (sign=-1) */
function torsoPatch(THREE, T, o) {
  const { x0, x1, y0, y1, off = 0.004, sign = 1, mat, id = 60, nx = 10, ny = 10 } = o;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = lerp(x0, x1, i / nx);
      const y = lerp(y0, y1, j / ny);
      pos.push(x, y, torsoZ(T, x, y, sign) + sign * off);
      uv.push(sign > 0 ? i / nx : 1 - i / nx, j / ny);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + nx + 1;
      if (sign > 0) idx.push(a, a + 1, b, a + 1, b + 1, b);
      else idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  if (o.noOutline) m.userData.noOutline = true;
  return tagPart(m, id, true);
}

function armCurve(THREE, side) {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.13, 1.3, -0.004),
    new THREE.Vector3(side * 0.205, 1.15, 0.0),
    new THREE.Vector3(side * 0.252, 1.02, 0.004),
    new THREE.Vector3(side * 0.288, 0.92, 0.012),
    new THREE.Vector3(side * 0.31, 0.822, 0.016),
  ]);
}
function sleeveR(t) {
  let r;
  if (t < 0.1) r = 0.05 - 0.004 * (1 - t / 0.1);
  else if (t < 0.5) r = 0.05 - 0.006 * Math.sin(((t - 0.1) / 0.4) * Math.PI * 0.5);
  else if (t < 0.85) r = 0.044 + 0.006 * sstep(0.5, 0.85, t);
  else r = 0.05;
  return r;
}

function shoeModel(c) {
  const len = c.len || 1;
  const heel = -0.095 * len;
  const toe = 0.178 * len;
  const L = toe - heel;
  const ws = c.width || 1;
  const hw = (tz) => ws * (tz < 0.62 ? 0.05 + 0.014 * Math.sin((tz / 0.62) * Math.PI * 0.5) : 0.064 - 0.01 * Math.pow((tz - 0.62) / 0.38, 2));
  const hs = c.height || 1;
  const hh = (tz) => hs * (0.062 + 0.036 * (c.heelBoost || 1) * (1 - sstep(0.3, 0.9, tz)));
  return { heel, toe, L, hw, hh, base: c.soleH || 0.026 };
}

function shoeUpperGeo(THREE, S, tzA = 0, tzB = 1, grow = 1) {
  const g = new THREE.SphereGeometry(1, 40, 28);
  const a = g.attributes.position;
  const p = 2.7;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i);
    const y = a.getY(i);
    const z = a.getZ(i);
    const n = Math.pow(Math.abs(x) ** p + Math.abs(y) ** p + Math.abs(z) ** p, 1 / p) || 1;
    const tz = lerp(tzA, tzB, (z / n + 1) * 0.5);
    a.setXYZ(i, (x / n) * S.hw(tz) * grow, S.base - 0.002 + Math.max(0, y / n) * S.hh(tz) * grow, S.heel + tz * S.L + (grow - 1) * 0.02);
  }
  g.computeVertexNormals();
  return g;
}

function shoeSoleGeo(THREE, S) {
  const N = 72;
  const p = 2.7;
  const sh = new THREE.Shape();
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const n = Math.pow(Math.abs(c) ** p + Math.abs(s) ** p, 1 / p);
    const tz = (s / n + 1) * 0.5;
    const x = (c / n) * (S.hw(tz) + 0.003);
    const z = S.heel - 0.003 + tz * (S.L + 0.006);
    if (i === 0) sh.moveTo(x, z);
    else sh.lineTo(x, z);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: S.base - 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 3, curveSegments: 12 });
  g.rotateX(Math.PI / 2);
  g.scale(1, -1, 1);
  g.translate(0, 0.002, 0);
  g.computeVertexNormals();
  return g;
}

function buildShoe(THREE, c, idx) {
  const S = shoeModel(c);
  const grp = new THREE.Group();
  const upper = M(THREE, c.color || '#ece8e5', 0.78, c.emi || 0);
  grp.add(tagPart(new THREE.Mesh(shoeSoleGeo(THREE, S), M(THREE, c.sole || '#dfdbd7', 0.82, 0.28)), 57 + idx));
  grp.add(tagPart(new THREE.Mesh(shoeUpperGeo(THREE, S), upper), 55 + idx));
  if (c.toe) grp.add(tagPart(new THREE.Mesh(shoeUpperGeo(THREE, S, 0.7, 1.0, 1.04), M(THREE, c.toe, 0.75, 0.15)), 59 + idx));
  if (c.shaft) {
    const sm = new THREE.Mesh(new THREE.CylinderGeometry(c.shaft.r || 0.066, (c.shaft.r || 0.066) * 1.05, c.shaft.h, 24), upper);
    sm.position.set(0, S.base + c.shaft.h / 2, -0.035);
    grp.add(tagPart(sm, 55 + idx));
  }
  if (c.laces !== false) {
    const top = (z) => S.base + S.hh((z - S.heel) / S.L);
    const lc = c.laceColor || '#6d645e';
    [0.04, 0.06, 0.08, 0.1].forEach((z, li) => {
      const w = 0.02 - li * 0.0015;
      const y0 = top(z - 0.006) - 0.004;
      const y1 = top(z + 0.006) - 0.004;
      grp.add(makeTubeSeam(THREE, [new THREE.Vector3(-w, y0 + 0.002, z - 0.006), new THREE.Vector3(0, Math.max(y0, y1) + 0.005, z), new THREE.Vector3(w, y1 + 0.002, z + 0.006)], c.laceR || 0.0018, lc));
      grp.add(makeTubeSeam(THREE, [new THREE.Vector3(w, y0 + 0.002, z - 0.006), new THREE.Vector3(0, Math.max(y0, y1) + 0.005, z), new THREE.Vector3(-w, y1 + 0.002, z + 0.006)], c.laceR || 0.0018, lc));
    });
  }
  return grp;
}

function strapCurve(THREE, s, front = 0.135) {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(s * 0.075, 1.27, -0.15),
    new THREE.Vector3(s * 0.105, 1.355, -0.06),
    new THREE.Vector3(s * 0.12, 1.355, 0.05),
    new THREE.Vector3(s * 0.13, 1.28, front),
    new THREE.Vector3(s * 0.15, 1.12, front + 0.01),
    new THREE.Vector3(s * 0.175, 0.99, 0.07),
    new THREE.Vector3(s * 0.17, 0.95, -0.06),
    new THREE.Vector3(s * 0.13, 0.95, -0.15),
  ]);
}

function buildBackpack(THREE, c) {
  const g = new THREE.Group();
  const mat = M(THREE, c.color, 0.8);
  const hx = c.w || 0.165;
  const hy = c.h || 0.2;
  const hz = c.d || 0.075;
  const cy = c.y || 1.08;
  const cz = -0.118 - hz;
  const body = new THREE.Mesh(roundBoxGeo(THREE, hx, hy, hz, 3.0), mat);
  body.position.set(0, cy, cz);
  g.add(tagPart(body, 61));
  if (c.bottom) {
    const b = new THREE.Mesh(roundBoxGeo(THREE, hx * 1.01, hy * 0.3, hz * 1.01, 3.0), M(THREE, c.bottom, 0.85));
    b.position.set(0, cy - hy * 0.74, cz);
    g.add(tagPart(b, 62));
  }
  const pk = new THREE.Mesh(roundBoxGeo(THREE, hx * 0.72, hy * 0.36, hz * 0.32, 3.4), mat);
  pk.position.set(0, cy - hy * 0.38, cz - hz * 0.86);
  g.add(tagPart(pk, 63));
  g.add(makeTubeSeam(THREE, [new THREE.Vector3(-hx * 0.6, cy - hy * 0.2, cz - hz * 1.17), new THREE.Vector3(0, cy - hy * 0.17, cz - hz * 1.19), new THREE.Vector3(hx * 0.6, cy - hy * 0.2, cz - hz * 1.17)], 0.0022, '#2a1d19'));
  if (c.zip) {
    const zp = [];
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI * (i / 12);
      zp.push(new THREE.Vector3(-hx * 0.86 * Math.cos(a), cy + hy * 0.86 * Math.sin(a) * 0.9 + 0.01, cz - hz * 0.5 * Math.sin(a) - 0.005));
    }
    g.add(makeTubeSeam(THREE, zp, 0.002, '#2a1d19'));
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.009, 10, 20, Math.PI), mat);
  handle.position.set(0, cy + hy * 0.95, cz + 0.01);
  g.add(tagPart(handle, 64));
  [-1, 1].forEach((s) => {
    const side = new THREE.Mesh(roundBoxGeo(THREE, 0.014, hy * 0.26, hz * 0.55, 3), mat);
    side.position.set(s * hx * 0.97, cy - hy * 0.42, cz);
    g.add(tagPart(side, 65));
    const strap = new THREE.Mesh(tubeGeo(THREE, strapCurve(THREE, s), () => 0.016, { segT: 48, segR: 10, squash: 0.45 }), M(THREE, c.strap || c.color, 0.8));
    g.add(tagPart(strap, 66));
  });
  return g;
}

function buildSCBA(THREE, c) {
  const g = new THREE.Group();
  const strap = M(THREE, c.strap || '#2c2a2c', 0.8);
  const frame = new THREE.Mesh(roundBoxGeo(THREE, 0.1, 0.24, 0.016, 4), strap);
  frame.position.set(0, 1.06, -0.165);
  g.add(tagPart(frame, 70));
  const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.34, 10, 24), M(THREE, c.tank || '#f0efec', 0.55, 0.12));
  tank.position.set(0, 1.07, -0.26);
  g.add(tagPart(tank, 71));
  [1.2, 0.93].forEach((y) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.073, 0.073, 0.022, 24, 1, true), strap);
    b.position.set(0, y, -0.26);
    g.add(tagPart(b, 72));
  });
  const bar = new THREE.Mesh(roundBoxGeo(THREE, 0.2, 0.018, 0.02, 4), strap);
  bar.position.set(0, 0.88, -0.17);
  g.add(tagPart(bar, 73));
  const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 12), M(THREE, '#3a3a3c', 0.5));
  valve.position.set(0, 0.825, -0.26);
  g.add(tagPart(valve, 74));
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.024, 16), M(THREE, '#2a2a2c', 0.5));
  knob.rotation.z = Math.PI / 2;
  knob.position.set(0, 0.8, -0.26);
  g.add(tagPart(knob, 75));
  [-1, 1].forEach((s) => {
    const st = new THREE.Mesh(tubeGeo(THREE, strapCurve(THREE, s, 0.15), () => 0.018, { segT: 48, segR: 10, squash: 0.5 }), strap);
    g.add(tagPart(st, 76));
  });
  return g;
}

function labelTex(THREE, text, bg, fg, w = 256, h = 72, font = 'bold 44px DejaVu Sans, Arial, sans-serif') {
  return canvasTex(THREE, w, h, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#8a7a50';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = fg;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 2);
  });
}

function stripeBands(THREE, addBand, yc, h, yellow, silver) {
  // yellow / silver / yellow reflective trim
  const t = h / 3;
  addBand(yc + t, yc + 1.5 * t, yellow);
  addBand(yc - 0.5 * t, yc + 0.5 * t, silver);
  addBand(yc - 1.5 * t, yc - t * 0.5 - 0.0, yellow);
}

export function buildCastCharacter(THREE, spec, expression = 'neutral', blushTex = null, opts = {}) {
  const P = spec.palette;
  const top = spec.top || { type: 'hoodie' };
  const bot = spec.bottom || { type: 'jeans' };
  const shoes = spec.shoes || { type: 'sneaker' };
  const acc = spec.acc || {};
  const root = new THREE.Group();
  const skin = M(THREE, P.skin, 0.85);
  const skinShadow = M(THREE, P.skinShadow, 0.88);
  const topMat = M(THREE, top.color, 0.86);
  const botMat = M(THREE, bot.color, 0.88);
  const ink = P.outline || '#231a17';
  const yellow = M(THREE, '#f2e02a', 0.6, 0.25);
  const silver = M(THREE, '#cfccc4', 0.5, 0.2);

  const head = buildCastHead(THREE, spec, expression, { blushTex, helmet: opts.helmet !== false });
  head.position.set(0, 1.592, 0);
  root.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.074, 0.095, 24), skin);
  neck.position.set(0, 1.376, -0.003);
  root.add(tagPart(neck, 20));
  const ns = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.067, 0.032, 24), skinShadow);
  ns.position.set(0, 1.404, -0.002);
  root.add(tagPart(ns, 20, true));

  const type = top.type;
  const turnout = type === 'turnout';
  const shortSleeve = type === 'tee' || type === 'uniform';
  const T = turnout ? { y: 0.735, sy: (1.37 - 0.735) / 0.548, sx: 1.08, sz: 0.84 } : { y: 0.816, sy: 1, sx: type === 'sweater' || type === 'tee' ? 0.97 : 1, sz: 0.77 };
  if (type === 'uniform') T.y = 0.79, (T.sy = (1.364 - 0.79) / 0.548);
  root.add(makeTorso(THREE, T, topMat));

  /* ---- neckline ---- */
  if (type === 'hoodie') {
    const shirtMat = M(THREE, P.undershirt || '#f0eeec', 0.78, 0.25);
    const col = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.012, 12, 24).rotateX(Math.PI / 2 + 0.38), shirtMat);
    col.position.set(0, 1.348, 0.02);
    root.add(tagPart(col, 21));
    const hc = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.029, 18, 36).rotateX(Math.PI / 2 + 0.38), topMat);
    hc.position.set(0, 1.372, -0.022);
    root.add(tagPart(hc, 24));
    const hb = new THREE.SphereGeometry(0.146, 30, 24);
    const hp = hb.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      const ny = (hp.getY(i) + 0.146) / 0.292;
      hp.setXYZ(i, hp.getX(i) * (0.88 + 0.28 * Math.sin(ny * Math.PI * 0.85)), hp.getY(i) * 0.74, hp.getZ(i) * 0.39 * (0.55 + 0.65 * Math.pow(ny, 0.9)));
    }
    hb.computeVertexNormals();
    const hood = new THREE.Mesh(hb, topMat);
    hood.position.set(0, 1.318, -0.112);
    hood.rotation.x = 0.08;
    root.add(tagPart(hood, 24));
    if (top.drawstrings !== false) {
      const dm = M(THREE, P.drawstring || '#f2efec', 0.72, 0.35);
      [-1, 1].forEach((s, i) => {
        const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.036, 1.326, 0.112), new THREE.Vector3(s * 0.039, 1.258, 0.125), new THREE.Vector3(s * 0.041, 1.166, 0.13)]);
        root.add(tagPart(new THREE.Mesh(tubeGeo(THREE, c, () => 0.0062, { segT: 16, segR: 8, caps: true }), dm), 25 + i, true));
      });
    }
  } else if (type === 'sweater' || type === 'tee') {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.011, 12, 32).rotateX(Math.PI / 2 + 0.42), topMat);
    rib.position.set(0, 1.338, 0.012);
    root.add(tagPart(rib, 24));
  } else if (type === 'uniform') {
    const shirtMat = M(THREE, P.undershirt || '#f2f0ec', 0.78, 0.25);
    const v = new THREE.Mesh(new THREE.CircleGeometry(0.03, 3), shirtMat);
    v.rotation.z = -Math.PI / 2;
    v.position.set(0, 1.335, 0.118);
    v.scale.set(1.2, 0.9, 1);
    root.add(tagPart(v, 21, true));
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.014, 12, 32).rotateX(Math.PI / 2 + 0.3), topMat);
    band.position.set(0, 1.37, 0.0);
    root.add(tagPart(band, 24));
    [-1, 1].forEach((s) => {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(s * 0.072, 0.012);
      sh.lineTo(s * 0.03, -0.065);
      sh.closePath();
      const fg = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.003, bevelSegments: 2 });
      const f = new THREE.Mesh(fg, topMat);
      f.position.set(s * 0.008, 1.372, 0.07);
      f.rotation.set(-0.5, -s * 0.35, 0);
      root.add(tagPart(f, 27 + (s > 0 ? 1 : 0)));
    });
    root.add(makeTubeSeam(THREE, [new THREE.Vector3(0, 1.31, torsoZ(T, 0, 1.31)), new THREE.Vector3(0, 1.0, torsoZ(T, 0, 1.0)), new THREE.Vector3(0, 0.82, torsoZ(T, 0, 0.82))], 0.0016, ink));
  } else if (turnout) {
    const cg = new THREE.CylinderGeometry(0.098, 0.112, 0.12, 32, 1, true, 0.32, Math.PI * 2 - 0.64);
    const coll = new THREE.Mesh(cg, M(THREE, top.color, 0.86, 0, { side: THREE.DoubleSide }));
    coll.position.set(0, 1.39, -0.01);
    root.add(tagPart(coll, 24));
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.06, 24), M(THREE, '#3b3a3a', 0.9));
    inner.position.set(0, 1.35, 0.0);
    root.add(tagPart(inner, 21, true));
  }

  /* ---- hem ---- */
  if (type === 'hoodie' || type === 'sweater') {
    [1, -1].forEach((sg) => {
      root.add(makeTubeSeam(THREE, [-0.156, -0.088, 0, 0.088, 0.156].map((x, i) => new THREE.Vector3(x * T.sx, 0.864, sg * [0.02, 0.108, 0.122, 0.108, 0.02][i])), 0.0019, ink));
    });
  }
  if (top.pocket === 'kangaroo') {
    const zf = (x, y) => torsoZ(T, x, y) + 0.003;
    const pts = [[-0.075, 0.965], [-0.1, 0.885], [0.1, 0.885], [0.075, 0.965], [-0.075, 0.965]];
    root.add(makeTubeSeam(THREE, pts.map(([x, y]) => new THREE.Vector3(x, y, zf(x, y))), 0.0019, ink));
    [-1, 1].forEach((s) => root.add(makeTubeSeam(THREE, [new THREE.Vector3(s * 0.075, 0.965, zf(s * 0.075, 0.965)), new THREE.Vector3(s * 0.11, 0.93, zf(s * 0.11, 0.93)), new THREE.Vector3(s * 0.13, 0.885, zf(s * 0.13, 0.885))], 0.0019, ink)));
  }

  /* ---- turnout coat details ---- */
  if (turnout) {
    const coatDark = M(THREE, '#' + new THREE.Color(top.color).multiplyScalar(0.92).getHexString(), 0.86);
    root.add(torsoPatch(THREE, T, { x0: -0.018, x1: 0.03, y0: 0.745, y1: 1.335, off: 0.006, mat: coatDark, id: 77, nx: 4, ny: 24 }));
    const bandAdd = (y0, y1, mat) => root.add(torsoBand(THREE, T, y0, y1, mat, mat === yellow ? 78 : 79));
    if (top.stripes !== false) {
      stripeBands(THREE, bandAdd, top.chestStripeY || 1.105, 0.072, yellow, silver);
      stripeBands(THREE, bandAdd, 0.79, 0.072, yellow, silver);
    }
    if (top.chestPocket) {
      const s = top.chestPocket === 'left' ? -1 : 1;
      root.add(torsoPatch(THREE, T, { x0: s > 0 ? 0.05 : -0.115, x1: s > 0 ? 0.115 : -0.05, y0: 1.15, y1: 1.24, off: 0.008, mat: topMat, id: 80, nx: 6, ny: 6 }));
      root.add(torsoPatch(THREE, T, { x0: s > 0 ? 0.046 : -0.119, x1: s > 0 ? 0.119 : -0.046, y0: 1.215, y1: 1.25, off: 0.013, mat: topMat, id: 81, nx: 6, ny: 3 }));
    }
    if (top.lowerPockets) {
      [-1, 1].forEach((s) => {
        const x0 = s > 0 ? 0.045 : -0.135;
        root.add(torsoPatch(THREE, T, { x0, x1: x0 + 0.09, y0: 0.84, y1: 0.95, off: 0.01, mat: topMat, id: 82 + (s > 0 ? 1 : 0), nx: 6, ny: 6 }));
        root.add(torsoPatch(THREE, T, { x0: x0 - 0.004, x1: x0 + 0.094, y0: 0.925, y1: 0.962, off: 0.016, mat: topMat, id: 84 + (s > 0 ? 1 : 0), nx: 6, ny: 3 }));
      });
    }
  }
  if (top.nameTag) {
    const tex = labelTex(THREE, top.nameTag, '#1d1c1c', '#f0c84a');
    root.add(torsoPatch(THREE, T, { x0: -0.128, x1: -0.03, y0: 1.148, y1: 1.184, off: 0.012, mat: new THREE.MeshBasicMaterial({ map: tex }), id: 86, nx: 6, ny: 2 }));
  }
  if (top.badge) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.006, 6), M(THREE, '#d4a72c', 0.4, 0.25));
    b.rotation.x = Math.PI / 2;
    b.position.set(0.08, 1.18, torsoZ(T, 0.08, 1.18) + 0.006);
    b.scale.set(1, 1, 1.25);
    root.add(tagPart(b, 87));
  }
  if (top.backText) {
    const tex = canvasTex(THREE, 512, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#9fa2a8';
      ctx.strokeStyle = '#3d4250';
      ctx.lineWidth = 6;
      ctx.textAlign = 'center';
      const [a, b] = top.backText.split('|');
      ctx.font = 'bold 120px DejaVu Sans, Arial, sans-serif';
      ctx.strokeText(a, w / 2, 112);
      ctx.fillText(a, w / 2, 112);
      ctx.font = 'bold 92px DejaVu Sans, Arial, sans-serif';
      ctx.strokeText(b || '', w / 2, 220);
      ctx.fillText(b || '', w / 2, 220);
    });
    root.add(torsoPatch(THREE, T, { x0: -0.12, x1: 0.12, y0: 1.1, y1: 1.235, off: 0.004, sign: -1, mat: new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }), id: 88, noOutline: true }));
  }
  if (bot.belt) {
    root.add(torsoBand(THREE, { ...T, y: T.y, sy: T.sy }, 0.79, 0.83, M(THREE, '#1e1e20', 0.6), 89, 1.03));
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.034, 0.008), M(THREE, '#9a9a9a', 0.35, 0.15));
    buckle.position.set(0, 0.81, torsoZ(T, 0, 0.81) + 0.01);
    root.add(tagPart(buckle, 90));
  }

  /* ---- arms ---- */
  [-1, 1].forEach((side, i) => {
    const curve = armCurve(THREE, side);
    const k = turnout ? 1.2 : 1;
    if (shortSleeve) {
      const sl = new THREE.Mesh(tubeGeo(THREE, curve, (u, t) => sleeveR(t) * 1.28 * (t < 0.12 ? lerp(0.72, 1, sstep(0, 0.12, t)) : 1), { t0: 0, t1: 0.47, segT: 16, segR: 24, zScale: 0.9, caps: true }), topMat);
      root.add(tagPart(sl, 22));
      const fc = new THREE.CatmullRomCurve3([new THREE.Vector3(side * 0.2, 1.155, 0.003), new THREE.Vector3(side * 0.278, 0.935, 0.01), new THREE.Vector3(side * 0.31, 0.82, 0.016), new THREE.Vector3(side * 0.33, 0.745, 0.02)]);
      const arm = new THREE.Mesh(tubeGeo(THREE, fc, (u) => lerp(0.036, 0.028, u), { segT: 24, segR: 20, zScale: 0.97, caps: true }), skin);
      root.add(tagPart(arm, 28));
    } else {
      const sl = new THREE.Mesh(tubeGeo(THREE, curve, (u, t) => sleeveR(t) * k * (t < 0.01 ? 0.84 : 1), { segT: 40, segR: 24, zScale: 0.97 }), topMat);
      root.add(tagPart(sl, 22));
      if (turnout) {
        if (top.stripes !== false) {
          [[0.8, 0.845, yellow], [0.845, 0.885, silver], [0.885, 0.93, yellow]].forEach(([a, b, m]) => {
            root.add(tagPart(new THREE.Mesh(tubeGeo(THREE, curve, (u, t) => sleeveR(t) * k * 1.035, { t0: a, t1: b, segT: 3, segR: 24, zScale: 0.97 }), m), m === yellow ? 78 : 79, true));
          });
        }
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.04, 24, 1, true), M(THREE, top.color, 0.86, 0, { side: THREE.DoubleSide }));
        cuff.position.set(side * 0.31, 0.806, 0.016);
        cuff.rotation.z = side * 0.18;
        root.add(tagPart(cuff, 29 + i));
      } else {
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.046, 0.046, 24), topMat);
        cuff.position.set(side * 0.312, 0.8, 0.016);
        cuff.rotation.z = side * 0.18;
        root.add(tagPart(cuff, 29 + i));
      }
    }
    const hand = buildHandMesh(THREE, { palette: { skin: P.skin } }, side, 30 + i * 8);
    hand.scale.setScalar(1.22);
    hand.position.set(side * 0.334, 0.716, 0.02);
    hand.rotation.z = side * 0.14;
    hand.rotation.y = side * 0.12;
    root.add(hand);
  });

  /* ---- legs ---- */
  const tp = bot.type === 'turnout';
  const legR = tp ? [0.078, 0.074] : bot.type === 'slacks' ? [0.062, 0.05] : [0.064, 0.057];
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(tp ? 0.17 : 0.156, tp ? 0.165 : 0.152, 0.135, 32).scale(1, 1, tp ? 0.72 : 0.65), botMat);
  pelvis.position.set(0, 0.768, 0);
  root.add(tagPart(pelvis, 50, true));
  const crotch = new THREE.Mesh(new THREE.SphereGeometry(0.098, 24, 16), botMat);
  crotch.scale.set(tp ? 1.6 : 1.4, 0.36, tp ? 1.1 : 0.95);
  crotch.position.set(0, 0.722, 0);
  root.add(tagPart(crotch, 50, true));
  if (bot.type === 'jeans') root.add(makeTubeSeam(THREE, [new THREE.Vector3(0, 0.822, 0.102), new THREE.Vector3(0, 0.742, 0.102), new THREE.Vector3(-0.008, 0.712, 0.098)], 0.002, ink));
  const hemY = bot.hemY ?? (tp ? 0.165 : bot.type === 'slacks' ? 0.105 : 0.1);
  [-1, 1].forEach((side, i) => {
    const lx = side * (tp ? 0.09 : 0.086);
    if (bot.type !== 'turnout') {
      root.add(makeTubeSeam(THREE, [new THREE.Vector3(side * 0.136, 0.808, 0.04), new THREE.Vector3(side * 0.114, 0.762, 0.088), new THREE.Vector3(side * 0.072, 0.818, 0.096)], 0.002, ink));
      if (bot.backPockets !== false) root.add(makeTubeSeam(THREE, [[0.028, 0.798, -0.098], [0.106, 0.798, -0.088], [0.102, 0.722, -0.088], [0.066, 0.704, -0.092], [0.028, 0.722, -0.092], [0.028, 0.798, -0.098]].map(([x, y, z]) => new THREE.Vector3(side * x, y, z)), 0.002, ink));
    }
    const top = 0.76;
    const L = top - hemY;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(legR[0], legR[1], L, 24), botMat);
    leg.position.set(lx, hemY + L / 2, 0);
    root.add(tagPart(leg, 50, true));
    if (bot.cuff) {
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.046, 24), M(THREE, bot.cuff, 0.88));
      cuff.position.set(lx, 0.122, 0);
      root.add(tagPart(cuff, 53 + i));
    } else {
      const hem = new THREE.Mesh(new THREE.CylinderGeometry(legR[1] * 1.02, legR[1] * 1.02, 0.012, 24), botMat);
      hem.position.set(lx, hemY + 0.006, 0);
      root.add(tagPart(hem, 53 + i));
    }
    if (bot.ankleSkin) {
      const an = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.09, 16), skin);
      an.position.set(lx, 0.07, -0.01);
      root.add(tagPart(an, 52));
    }
    if (tp) {
      if (bot.stripes !== false) {
        [[0.262, 0.29, yellow], [0.234, 0.262, silver], [0.206, 0.234, yellow]].forEach(([a, b, m]) => {
          const r = new THREE.Mesh(new THREE.CylinderGeometry(legR[1] * 1.04, legR[1] * 1.04, b - a, 24), m);
          r.position.set(lx, (a + b) / 2, 0);
          root.add(tagPart(r, m === yellow ? 78 : 79, true));
        });
      }
      if (bot.cargo) {
        const pk = new THREE.Mesh(roundBoxGeo(THREE, 0.018, 0.065, 0.055, 4), botMat);
        pk.position.set(side * 0.172, 0.57, 0.0);
        root.add(tagPart(pk, 95 + i));
        const fl = new THREE.Mesh(roundBoxGeo(THREE, 0.022, 0.016, 0.059, 4), botMat);
        fl.position.set(side * 0.175, 0.63, 0.0);
        root.add(tagPart(fl, 97 + i));
      }
      if (bot.kneePads) {
        const kp = new THREE.Mesh(new THREE.CylinderGeometry(legR[1] * 1.05, legR[1] * 1.05, 0.13, 24, 1, true, -0.75, 1.5), M(THREE, '#' + new THREE.Color(bot.color).multiplyScalar(0.84).getHexString(), 0.9, 0, { side: THREE.DoubleSide }));
        kp.position.set(lx, 0.41, 0);
        root.add(tagPart(kp, 99));
      }
    }
  });

  /* ---- shoes ---- */
  const shadowTex = createFloorContactShadowTexture(THREE);
  const contactMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
  const SHOES = {
    sneaker: { color: '#ece8e5', sole: '#dfdbd7' },
    converse: { color: '#2d2c31', sole: '#f1efec', toe: '#f1efec', soleH: 0.03, laceColor: '#f4f2ef', laceR: 0.0024 },
    flat: { color: '#2f3034', sole: '#26272a', height: 0.42, heelBoost: 0.2, soleH: 0.014, laces: false, len: 1.02 },
    boot: { color: '#28282c', sole: '#1d1d20', height: 1.15, soleH: 0.03, laces: false, shaft: { h: 0.16, r: 0.068 }, width: 1.06 },
    fireboot: { color: '#28282c', sole: '#e8c22e', toe: '#e8c22e', height: 1.15, soleH: 0.032, laces: false, shaft: { h: 0.17, r: 0.072 }, width: 1.08 },
  };
  const sc = { ...(SHOES[shoes.type] || SHOES.sneaker), ...shoes };
  [-1, 1].forEach((side, i) => {
    const sg = new THREE.Group();
    sg.position.set(side * 0.092, 0, 0.03);
    sg.rotation.y = side * 0.1;
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.28), contactMat);
    contact.rotation.x = -Math.PI / 2;
    contact.position.set(-side * 0.015, -0.004, 0.025);
    contact.userData.noOutline = true;
    sg.add(contact);
    sg.add(buildShoe(THREE, sc, i));
    root.add(sg);
  });

  /* ---- accessories ---- */
  if (acc.backpack) root.add(buildBackpack(THREE, acc.backpack));
  if (acc.scba) root.add(buildSCBA(THREE, acc.scba));
  if (acc.lanyard) {
    const lm = M(THREE, acc.lanyard.color || '#3a2b28', 0.8);
    [-1, 1].forEach((s) => {
      const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.062, 1.37, -0.05), new THREE.Vector3(s * 0.075, 1.36, 0.05), new THREE.Vector3(s * 0.06, 1.28, torsoZ(T, 0.06, 1.28) + 0.006), new THREE.Vector3(s * 0.03, 1.15, torsoZ(T, 0.03, 1.15) + 0.006), new THREE.Vector3(s * 0.006, 1.09, torsoZ(T, 0.006, 1.09) + 0.007)]);
      root.add(tagPart(new THREE.Mesh(tubeGeo(THREE, c, () => 0.0045, { segT: 30, segR: 8 }), lm), 67, true));
    });
    const card = canvasTex(THREE, 256, 170, (ctx, w, h) => {
      ctx.fillStyle = '#f3f2ef';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#555';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#9a9a9a';
      ctx.fillRect(24, 36, 70, 96);
      ctx.fillStyle = '#d8d8d8';
      ctx.beginPath();
      ctx.arc(59, 72, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(38, 96, 42, 34);
      ctx.fillStyle = '#8a8a8a';
      [50, 78, 104].forEach((y) => ctx.fillRect(112, y, 118, 9));
    });
    root.add(torsoPatch(THREE, T, { x0: -0.05, x1: 0.05, y0: 1.0, y1: 1.066, off: 0.012, mat: new THREE.MeshBasicMaterial({ map: card }), id: 68, nx: 6, ny: 4 }));
  }
  if (acc.clipboard) {
    const cb = new THREE.Group();
    const board = new THREE.Mesh(roundBoxGeo(THREE, 0.006, 0.15, 0.108, 6), M(THREE, '#7b716b', 0.7));
    cb.add(tagPart(board, 100));
    const paper = canvasTex(THREE, 256, 340, (ctx, w, h) => {
      ctx.fillStyle = '#efefee';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#8b8b8b';
      ctx.lineWidth = 3;
      for (let y = 30; y < h - 10; y += 22) {
        ctx.beginPath();
        ctx.moveTo(14, y);
        ctx.lineTo(w - 14, y);
        ctx.stroke();
      }
      [70, 130, 190].forEach((x) => {
        ctx.beginPath();
        ctx.moveTo(x, 30);
        ctx.lineTo(x, h - 20);
        ctx.stroke();
      });
    });
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.255), new THREE.MeshBasicMaterial({ map: paper, side: THREE.DoubleSide }));
    pm.rotation.y = -Math.PI / 2;
    pm.position.set(-0.0075, -0.012, 0);
    pm.userData.noOutline = true;
    cb.add(pm);
    const clip = new THREE.Mesh(roundBoxGeo(THREE, 0.012, 0.02, 0.035, 4), M(THREE, '#9a9895', 0.35, 0.1));
    clip.position.set(-0.008, 0.138, 0);
    cb.add(tagPart(clip, 101));
    cb.position.set(-0.36, 0.77, 0.06);
    cb.rotation.set(0, 0.18, -0.12);
    root.add(cb);
  }
  return root;
}

/* POV / bust helpers */
export function buildShushHand(THREE, skinHex) {
  const skin = M(THREE, skinHex, 0.84);
  const g = new THREE.Group();
  const fist = new THREE.Mesh(new THREE.SphereGeometry(0.05, 22, 16), skin);
  fist.scale.set(1.0, 0.85, 0.75);
  g.add(tagPart(fist, 110));
  const idx = new THREE.Mesh(new THREE.CapsuleGeometry(0.0145, 0.1, 8, 12), skin);
  idx.position.set(0.004, 0.085, 0.022);
  g.add(tagPart(idx, 111));
  [0.012, -0.012, -0.034].forEach((y, i) => {
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0135, 0.035, 8, 10), skin);
    f.rotation.z = Math.PI / 2;
    f.position.set(0.006, y, 0.036);
    g.add(tagPart(f, 112 + i));
  });
  const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.03, 8, 10), skin);
  th.rotation.z = 0.9;
  th.position.set(-0.03, 0.03, 0.03);
  g.add(tagPart(th, 116));
  return g;
}
