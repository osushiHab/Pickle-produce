// Shared constants, math helpers, geometry/material caches
import * as THREE from '../vendor/three.module.min.js';
export { THREE };

export const LANE_W = 2.2;
export const LANES = [-LANE_W, 0, LANE_W];
export const ROAD_W = 8.4;
export const ROAD_LEN = 1500;
export const ROAD_CENTER_Z = -720; // plane spans z = +30 .. -1470
export const FOG_MAX = 1400;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mod = (a, n) => ((a % n) + n) % n;
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const rand = (a, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- geometry cache ----------
const GC = new Map();
function gc(key, make) {
  let g = GC.get(key);
  if (!g) {
    g = make();
    GC.set(key, g);
  }
  return g;
}
export const gBox = (w, h, d) => gc(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const gCyl = (rt, rb, h, seg = 14) => gc(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
export const gSph = (r, seg = 16) => gc(`s${r},${seg}`, () => new THREE.SphereGeometry(r, seg, Math.max(8, Math.floor(seg * 0.75))));
export const gCone = (r, h, seg = 12) => gc(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
export const gCap = (r, len, seg = 8) => gc(`p${r},${len},${seg}`, () => new THREE.CapsuleGeometry(r, len, 4, seg));
export const gTor = (R, tube, rseg = 8, tseg = 20, arc = Math.PI * 2) => gc(`t${R},${tube},${rseg},${tseg},${arc}`, () => new THREE.TorusGeometry(R, tube, rseg, tseg, arc));
export const gOcta = (r) => gc(`o${r}`, () => new THREE.OctahedronGeometry(r, 0));
export const gPlane = (w, h) => gc(`pl${w},${h}`, () => new THREE.PlaneGeometry(w, h));
export const gCircle = (r, seg = 24) => gc(`ci${r},${seg}`, () => new THREE.CircleGeometry(r, seg));
export const gIco = (r, detail = 1) => gc(`ic${r},${detail}`, () => new THREE.IcosahedronGeometry(r, detail));
// merge several geometries (with simple transforms) into one BufferGeometry — saves draw calls
const MG = new Map();
export function mergeGeos(key, items) {
  if (key && MG.has(key)) return MG.get(key);
  const pos = [], nor = [], uv = [], idx = [];
  let off = 0;
  const m4 = new THREE.Matrix4(), nm = new THREE.Matrix3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const it of items) {
    const g = it.geo;
    e.set(it.rx || 0, it.ry || 0, it.rz || 0);
    q.setFromEuler(e);
    m4.compose(new THREE.Vector3(it.x || 0, it.y || 0, it.z || 0), q, new THREE.Vector3(it.sx ?? 1, it.sy ?? it.sx ?? 1, it.sz ?? it.sx ?? 1));
    nm.getNormalMatrix(m4);
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m4);
      pos.push(v.x, v.y, v.z);
      if (n) {
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
        nor.push(v.x, v.y, v.z);
      }
      if (u) uv.push(u.getX(i), u.getY(i));
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    } else {
      for (let i = 0; i < p.count; i++) idx.push(i + off);
    }
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (nor.length) out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (uv.length) out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  if (key) MG.set(key, out);
  return out;
}

export const gLathe = (pts, seg = 16) => gc('L' + JSON.stringify(pts) + ',' + seg, () => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg));
export const gTube = (pts, r, tseg = 6, seg = 24, closed = false) =>
  gc('T' + JSON.stringify(pts) + ',' + r + ',' + tseg + ',' + seg + ',' + (closed ? 1 : 0), () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), seg, r, tseg, closed));
export const gExtrude = (pts, depth, bevel = 0.015, o = {}) =>
  gc('E' + JSON.stringify(pts) + ',' + depth + ',' + bevel + ',' + JSON.stringify(o), () => {
    const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(sh, {
      depth,
      steps: 1,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: o.bseg ?? 2,
      curveSegments: o.cseg ?? 8,
    });
    g.translate(0, 0, -depth / 2);
    return g;
  });

// ---------- smooth lofted body geometry (rings along z or y) ----------
// axis 'z': ring = { z, y=0, rx, ry }  -> ellipse in XY plane at depth z
export function loftGeo(rings, seg = 14, axis = 'z') {
  const k = 'F' + axis + seg + JSON.stringify(rings);
  let g = GC.get(k);
  if (g) return g;
  const rows = rings.length;
  const cols = seg + 1;
  const nV = rows * cols + 2;
  const pos = new Float32Array(nV * 3);
  const uv = new Float32Array(nV * 2);
  const vs = [0];
  for (let r = 1; r < rows; r++) {
    const d = rings[r].z !== undefined ? rings[r].z - rings[r - 1].z : rings[r].y - rings[r - 1].y;
    vs.push(vs[r - 1] + Math.abs(d));
  }
  for (let r = 0; r < rows; r++) {
    const R = rings[r];
    for (let c = 0; c < cols; c++) {
      const th = (c / seg) * Math.PI * 2;
      const i = r * cols + c;
      if (axis === 'z') {
        const ry = R.ry ?? R.rx;
        pos[i * 3] = (R.x ?? 0) + Math.cos(th) * R.rx;
        pos[i * 3 + 1] = (R.y ?? 0) + Math.sin(th) * ry;
        pos[i * 3 + 2] = R.z;
      } else {
        const rz = R.ry ?? R.rx;
        pos[i * 3] = (R.x ?? 0) + Math.cos(th) * R.rx;
        pos[i * 3 + 1] = R.y;
        pos[i * 3 + 2] = (R.z ?? 0) + Math.sin(th) * rz;
      }
      uv[i * 2] = c / seg;
      uv[i * 2 + 1] = vs[r];
    }
  }
  // cap centers
  const c0 = rows * cols,
    c1 = rows * cols + 1;
  const R0 = rings[0],
    R1 = rings[rows - 1];
  if (axis === 'z') {
    pos.set([R0.x ?? 0, R0.y ?? 0, R0.z], c0 * 3);
    pos.set([R1.x ?? 0, R1.y ?? 0, R1.z], c1 * 3);
  } else {
    pos.set([R0.x ?? 0, R0.y, R0.z ?? 0], c0 * 3);
    pos.set([R1.x ?? 0, R1.y, R1.z ?? 0], c1 * 3);
  }
  uv[c0 * 2] = 0.5;
  uv[c0 * 2 + 1] = vs[0];
  uv[c1 * 2] = 0.5;
  uv[c1 * 2 + 1] = vs[rows - 1];
  const idx = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < seg; c++) {
      const a = r * cols + c,
        b = a + 1,
        d = a + cols,
        e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  for (let c = 0; c < seg; c++) {
    idx.push(c0, c, c + 1); // start cap
    idx.push(c1, (rows - 1) * cols + c + 1, (rows - 1) * cols + c); // end cap
  }
  // orientation check: make sure the first side triangle faces outward
  const ax = pos[0],
    ay = pos[1],
    az = pos[2];
  const bx = pos[cols * 3],
    by = pos[cols * 3 + 1],
    bz = pos[cols * 3 + 2];
  const cx = pos[3],
    cy = pos[4],
    cz = pos[5];
  const ux = bx - ax,
    uy = by - ay,
    uz = bz - az;
  const vx = cx - ax,
    vy = cy - ay,
    vz = cz - az;
  const nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx;
  const rx = ax - ((axis === 'z' ? R0.x : R0.x) ?? 0),
    ry = axis === 'z' ? ay - (R0.y ?? 0) : 0,
    rz = axis === 'z' ? 0 : az - (R0.z ?? 0);
  const dot = nx * rx + ny * ry + nz * rz;
  if (dot < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  GC.set(k, g);
  return g;
}
export const loft = (rings, seg, axis) => mesh(loftGeo(rings, seg, axis), mat(0xffffff));

// ---------- material cache ----------
const MC = new Map();
export function mat(color, o = {}) {
  const key = [
    color, o.rough ?? 0.75, o.metal ?? 0, o.emissive ?? 'x', o.ei ?? 1,
    o.flat ? 1 : 0, o.trans ? (o.opacity ?? 0.5) : 0, o.side ?? 0, o.dw === false ? 0 : 1, o.wire ? 1 : 0,
  ].join('|');
  let m = MC.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.75, metalness: o.metal ?? 0 });
    if (o.emissive !== undefined) {
      m.emissive = new THREE.Color(o.emissive);
      m.emissiveIntensity = o.ei ?? 1;
    }
    if (o.flat) m.flatShading = true;
    if (o.trans) {
      m.transparent = true;
      m.opacity = o.opacity ?? 0.5;
      m.depthWrite = o.dw !== false;
    }
    if (o.side === 2) m.side = THREE.DoubleSide;
    else if (o.side === 1) m.side = THREE.BackSide;
    if (o.wire) m.wireframe = true;
    MC.set(key, m);
  }
  return m;
}
export function bmat(color, o = {}) {
  const key = `B|${color}|${o.trans ? (o.opacity ?? 0.5) : 0}|${o.side ?? 0}|${o.add ? 1 : 0}|${o.dw === false ? 0 : 1}|${o.fog === false ? 0 : 1}`;
  let m = MC.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color });
    if (o.trans) {
      m.transparent = true;
      m.opacity = o.opacity ?? 0.5;
    }
    if (o.add) m.blending = THREE.AdditiveBlending;
    if (o.dw === false) m.depthWrite = false;
    if (o.side === 2) m.side = THREE.DoubleSide;
    if (o.fog === false) m.fog = false;
    MC.set(key, m);
  }
  return m;
}

export function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
}
export function grp(...kids) {
  const g = new THREE.Group();
  for (const k of kids) if (k) g.add(k);
  return g;
}
export function at(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  g.position.set(x, y, z);
  g.rotation.set(rx, ry, rz);
  g.scale.set(sx, sy, sz);
  return g;
}
export function shadows(root, cast = true, receive = false) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
  return root;
}

// deterministic pseudo random helper for scenery layouts
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
