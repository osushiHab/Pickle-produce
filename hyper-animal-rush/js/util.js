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
