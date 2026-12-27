// Obstacle & pickup factories for all 7 stages — detailed procedural PBR vehicles, vessels, aircraft, props
import { THREE, gBox, gCyl, gSph, gCone, gCap, gTor, gOcta, gIco, gCircle, gLathe, gTube, gExtrude, loftGeo, mat, bmat, mesh, grp, at, pick, clamp } from './util.js';
import { getSignMat, getGlowTex } from './textures.js';
import { dmat, windowBandMat, balloonMat, glassMat, metalMat, customTex } from './detailtex.js';

// ---------------- shared helpers ----------------
const glowSprite = (color, size, opacity = 0.8) => {
  const m = new THREE.SpriteMaterial({ map: getGlowTex(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  return s;
};
const addGlow = (g, color, size, x, y, z, opacity = 0.8) => {
  const s = glowSprite(color, size, opacity);
  s.position.set(x, y, z);
  g.add(s);
  return s;
};
function lightBar(w, h, d, color, x, y, z, ei = 2.6) {
  return mesh(gBox(w, h, d), mat(color, { emissive: color, ei, rough: 0.35 }), x, y, z);
}
function stripes(w, h, d, cols = [0xf2c41d, 0x1a1a1a]) {
  const g = new THREE.Group();
  const n = Math.max(3, Math.round(w / 0.22));
  const sw = w / n;
  for (let i = 0; i < n; i++) g.add(mesh(gBox(sw, h, d), mat(cols[i % 2], { rough: 0.5 }), -w / 2 + sw * (i + 0.5), 0, 0));
  return g;
}
function uniqueMat(color, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0 });
  if (o.emissive !== undefined) {
    m.emissive = new THREE.Color(o.emissive);
    m.emissiveIntensity = o.ei ?? 1;
  }
  if (o.trans) {
    m.transparent = true;
    m.opacity = o.opacity ?? 0.6;
  }
  if (o.flat) m.flatShading = true;
  return m;
}

// silhouette in the ZY plane -> extruded across X (centered)
function sideProfile(pts, width, bevel, material, opts = {}) {
  const geo = gExtrude(pts, width, bevel, { bseg: opts.bseg ?? 2, cseg: opts.cseg ?? 2 });
  const m = mesh(geo, material);
  m.rotation.y = -Math.PI / 2;
  return m;
}
// horizontal planform silhouette in the XZ plane (x = span, pts[1] = z chord) -> thin plate in Y
function planProfile(pts, thick, bevel, material, opts = {}) {
  const geo = gExtrude(pts, thick, bevel, { bseg: opts.bseg ?? 1, cseg: opts.cseg ?? 3 });
  const m = mesh(geo, material);
  m.rotation.x = -Math.PI / 2;
  return m;
}
// vertical fin silhouette in the ZY plane (z, y) -> thin plate in X
function finProfile(pts, thick, bevel, material) {
  const geo = gExtrude(pts, thick, bevel, { bseg: 1, cseg: 2 });
  const m = mesh(geo, material);
  m.rotation.y = -Math.PI / 2;
  return m;
}

// wheel face texture (silver 5-spoke rim)
const rimMat = (() => {
  let m = null;
  return () => {
    if (m) return m;
    const t = customTex('rimface', (g, gb, W, H) => {
      g.fillStyle = '#23262b';
      g.fillRect(0, 0, W, H);
      gb.fillStyle = '#606060';
      gb.fillRect(0, 0, W, H);
      const cx = W / 2,
        cy = H / 2,
        R = W / 2;
      g.strokeStyle = '#c8ced6';
      g.lineWidth = R * 0.11;
      g.beginPath();
      g.arc(cx, cy, R * 0.86, 0, 7);
      g.stroke();
      g.strokeStyle = '#aab2bc';
      g.lineWidth = R * 0.13;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * R * 0.2, cy + Math.sin(a) * R * 0.2);
        g.lineTo(cx + Math.cos(a) * R * 0.78, cy + Math.sin(a) * R * 0.78);
        g.stroke();
      }
      g.fillStyle = '#d9dee5';
      g.beginPath();
      g.arc(cx, cy, R * 0.22, 0, 7);
      g.fill();
      g.fillStyle = '#3a3f47';
      g.beginPath();
      g.arc(cx, cy, R * 0.1, 0, 7);
      g.fill();
    });
    m = new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 0.03, roughness: 0.35, metalness: 0.75 });
    return m;
  };
})();

const tireMat = dmat('rubber', 0x5a5e64, { rough: 0.93, metal: 0.02, rx: 2.5, ry: 1, bumpScale: 0.055 });
function makeWheel(r = 0.3, w = 0.2) {
  const g = new THREE.Group();
  const tire = mesh(gCyl(r, r, w, 18), tireMat);
  tire.rotation.z = Math.PI / 2;
  g.add(tire);
  const rim = mesh(gCyl(r * 0.64, r * 0.64, w + 0.02, 16), rimMat());
  rim.rotation.z = Math.PI / 2;
  g.add(rim);
  return g;
}

const AG = new Map();
function asteroidGeo(seed, r = 0.8) {
  const k = seed + '_' + r;
  let g = AG.get(k);
  if (g) return g;
  g = new THREE.IcosahedronGeometry(r, 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const n =
      0.78 +
      0.3 * Math.abs(Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 + seed * 1.3) + Math.sin(z * 3.3 + seed * 0.7) * 0.5) +
      0.1 * Math.sin(x * 7.3 + y * 5.9 + seed) +
      0.07 * Math.cos(z * 9.1 + x * 4.7 + seed * 2.3);
    pos.setXYZ(i, x * n, y * n, z * n);
  }
  g.computeVertexNormals();
  AG.set(k, g);
  return g;
}

const T = {};

// ============================================================
// HIGHWAY — cars, trucks, buses, roadwork
// ============================================================
const CAR_COLORS = [0xd23b3b, 0x2f6fd0, 0x3fa66b, 0xe8e8ea, 0xe3a41d, 0x7b4bd6, 0x2b2f38];
function buildCar(col, o = {}) {
  const g = new THREE.Group();
  const paint = metalMat(col, o.rough ?? 0.26, o.metal ?? 0.62);
  const glass = glassMat(o.glass ?? 0x0c1622, { rough: 0.05, metal: 0.78 });
  const trim = metalMat(0x1c1f25, 0.55, 0.35);
  const chrome = metalMat(0xc8ced6, 0.18, 0.9);
  // main body silhouette (z, y) — modern fastback sedan
  const sil = [
    [2.08, 0.3], [2.12, 0.58], [2.05, 0.8], [1.6, 0.9], [1.32, 0.93], [0.82, 1.32], [0.1, 1.38], [-0.62, 1.34], [-1.08, 0.98], [-1.86, 0.88], [-2.06, 0.76], [-2.12, 0.52], [-2.05, 0.3], [-1.7, 0.24], [1.7, 0.24],
  ];
  g.add(sideProfile(sil, 1.72, 0.07, paint));
  // rocker panel / lower body trim
  g.add(mesh(gBox(1.8, 0.16, 3.9), trim, 0, 0.27, 0));
  // greenhouse glass: side windows (trapezoid plates on both sides)
  for (const s of [-1, 1]) {
    const win = finProfile([[1.18, 0.95], [0.82, 1.3], [0.08, 1.345], [-0.52, 1.3], [-0.92, 0.98]], 0.03, 0.01, glass);
    win.position.x = s * 0.875;
    g.add(win);
    // B pillar
    g.add(mesh(gBox(0.035, 0.37, 0.09), paint, s * 0.89, 1.14, 0.12));
    // side mirror
    const mir = mesh(gBox(0.1, 0.1, 0.2), paint, s * 0.98, 0.98, -0.72);
    g.add(mir);
    g.add(mesh(gBox(0.02, 0.08, 0.16), glass, s * 1.035, 0.98, -0.72));
    // wheel arch trim
    for (const wz of [-1.32, 1.32]) {
      const arch = mesh(gTor(0.35, 0.04, 6, 14, Math.PI), trim);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(s * 0.9, 0.34, wz);
      g.add(arch);
    }
    // tail light + head light clusters
    g.add(lightBar(0.42, 0.12, 0.08, 0xff2830, s * 0.56, 0.76, 2.09, 3.4));
    g.add(lightBar(0.34, 0.1, 0.06, 0xfff6dc, s * 0.58, 0.74, -2.09, 2.4));
  }
  // windshield
  const ws = mesh(gBox(1.46, 0.04, 0.92), glass, 0, 1.135, -0.86);
  ws.rotation.x = -0.74;
  g.add(ws);
  // rear window
  const rw = mesh(gBox(1.42, 0.04, 0.62), glass, 0, 1.14, 1.14);
  rw.rotation.x = 0.52;
  g.add(rw);
  // roof antenna fin
  g.add(mesh(gBox(0.05, 0.07, 0.18), paint, 0, 1.42, 0.72));
  // grille + bumpers + plates
  g.add(mesh(gBox(0.92, 0.17, 0.06), trim, 0, 0.62, -2.1));
  g.add(mesh(gBox(1.6, 0.1, 0.1), trim, 0, 0.32, -2.06));
  g.add(mesh(gBox(1.58, 0.12, 0.1), trim, 0, 0.36, 2.08));
  g.add(mesh(gBox(0.36, 0.11, 0.03), mat(0xf2f4f6, { rough: 0.4 }), 0, 0.5, 2.13));
  g.add(mesh(gBox(0.36, 0.1, 0.03), mat(0xf2f4f6, { rough: 0.4 }), 0, 0.42, -2.13));
  // exhaust tip
  { const _m = mesh(gCyl(0.045, 0.05, 0.14, 8), chrome, 0.5, 0.26, 2.08); _m.rotation.x = Math.PI / 2; g.add(_m); }
  const glows = [];
  if (o.glows !== false) {
    for (const s of [-1, 1]) glows.push(addGlow(g, 0xff3030, 0.85, s * 0.56, 0.76, 2.2, 0.6));
    addGlow(g, 0xfff2cc, 1.1, 0, 0.7, -2.25, 0.45);
  }
  // wheels
  const wheels = [];
  for (const s of [-1, 1]) for (const wz of [-1.32, 1.32]) {
    const w = makeWheel(0.33, 0.24);
    w.position.set(s * 0.82, 0.33, wz);
    g.add(w);
    wheels.push(w);
  }
  if (o.neon) {
    g.add(lightBar(1.5, 0.06, 0.06, o.neon, 0, 0.72, 2.13, 3.4));
    g.add(mesh(gBox(1.6, 0.05, 3.7), mat(o.neon, { emissive: o.neon, ei: 2.1, rough: 0.4 }), 0, 0.15, 0));
    for (const s of [-0.9, 0.9]) g.add(lightBar(0.05, 0.07, 3.7, o.neon, s, 0.38, 0, 2.8));
    g.add(lightBar(1.4, 0.06, 0.06, o.neon, 0, 1.36, -0.2, 2.6));
  }
  return { g, wheels };
}
function makeCar(col, o = {}) {
  return buildCar(col, o).g;
}
T.car = (v = 0) => ({ obj: makeCar(CAR_COLORS[v % CAR_COLORS.length]), hw: 0.95, y0: 0, y1: 1.42, hl: 2.15, action: 'block' });

function buildTruck(o = {}) {
  const g = new THREE.Group();
  const cabCol = o.cab ?? 0x2f6fd0;
  const trailerCol = o.trailer ?? 0xe9ecef;
  const cab = metalMat(cabCol, 0.3, 0.5);
  const glass = glassMat(0x0c1622, { rough: 0.05, metal: 0.78 });
  const chassis = metalMat(0x23262c, 0.6, 0.3);
  const chrome = metalMat(0xb8bfc8, 0.2, 0.85);
  // cab silhouette
  const sil = [
    [-4.25, 0.55], [-4.3, 1.1], [-4.18, 1.62], [-3.86, 2.28], [-3.62, 2.38], [-2.32, 2.38], [-2.28, 0.55],
  ];
  g.add(sideProfile(sil, 2.0, 0.08, cab));
  // windshield + visor + side windows
  const ws = mesh(gBox(1.78, 0.06, 0.86), glass, 0, 1.86, -4.02);
  ws.rotation.x = -0.62;
  g.add(ws);
  for (const s of [-1, 1]) {
    g.add(mesh(gBox(0.04, 0.56, 0.82), glass, s * 1.015, 1.78, -3.42));
    // mirrors on arms
    g.add(mesh(gBox(0.3, 0.04, 0.04), chassis, s * 1.16, 2.02, -4.05));
    g.add(mesh(gBox(0.08, 0.34, 0.16), chassis, s * 1.3, 1.86, -4.05));
    g.add(mesh(gBox(0.02, 0.28, 0.12), glass, s * 1.345, 1.86, -4.05));
    // roof marker lights + side steps
    g.add(lightBar(0.16, 0.08, 0.1, 0xffa020, s * 0.5, 2.4, -3.7, 2.4));
    g.add(mesh(gBox(0.06, 0.08, 0.5), chrome, s * 1.0, 0.62, -3.3));
    // exhaust stack
    g.add(mesh(gCyl(0.075, 0.075, 2.0, 10), chrome, s * 1.02, 2.2, -2.42));
    // headlight + fogs
    g.add(lightBar(0.36, 0.16, 0.06, 0xfff1cc, s * 0.68, 0.92, -4.31, 2.6));
    g.add(lightBar(0.2, 0.1, 0.05, 0xffc24a, s * 0.7, 0.66, -4.31, 1.8));
    addGlow(g, 0xfff0c0, 1.5, s * 0.68, 0.92, -4.45, 0.5);
    // trailer markers + tail lights
    g.add(lightBar(0.1, 0.08, 0.05, 0xffa020, s * 1.0, 0.64, 0.2, 1.8));
    g.add(lightBar(0.1, 0.08, 0.05, 0xffa020, s * 1.0, 0.64, 2.2, 1.8));
    g.add(lightBar(0.4, 0.14, 0.06, 0xff2424, s * 0.7, 0.78, 4.24, 3.2));
    addGlow(g, 0xff3030, 1.0, s * 0.7, 0.78, 4.36, 0.5);
    // mud flaps
    g.add(mesh(gBox(0.5, 0.5, 0.04), mat(0x18181a, { rough: 0.9 }), s * 0.86, 0.38, 3.5));
  }
  // grille
  g.add(mesh(gBox(1.3, 0.5, 0.06), chassis, 0, 1.12, -4.29));
  g.add(mesh(gBox(1.42, 0.2, 0.1), chrome, 0, 0.62, -4.3));
  g.add(mesh(gBox(2.0, 0.34, 0.2), chassis, 0, 0.5, -4.22));
  // sun visor
  g.add(mesh(gBox(1.9, 0.05, 0.34), cab, 0, 2.38, -4.02));
  g.add(mesh(gBox(1.2, 0.08, 0.07), mat(0xf2c41d, { rough: 0.5, emissive: 0xf2a618, ei: 0.5 }), 0, 2.42, -3.96));
  // chassis rails + fuel tanks
  for (const s of [-1, 1]) {
    g.add(mesh(gBox(0.14, 0.24, 7.4), chassis, s * 0.55, 0.62, 0.4));
    { const _m = mesh(gCyl(0.28, 0.28, 1.1, 14), chrome, s * 0.92, 0.62, -1.7); _m.rotation.x = Math.PI / 2; g.add(_m); }
  }
  // trailer box (corrugated)
  const corr = dmat('corrugated', trailerCol, { rough: 0.48, metal: 0.3, rx: 3, ry: 1.2, bumpScale: 0.05 });
  g.add(mesh(gBox(2.1, 2.42, 6.0), corr, 0, 1.92, 1.1));
  g.add(mesh(gBox(2.14, 0.12, 6.04), metalMat(0xc4cad2, 0.4, 0.5), 0, 3.18, 1.1));
  g.add(mesh(gBox(2.14, 0.14, 6.04), chassis, 0, 0.68, 1.1));
  // rear doors
  for (const s of [-1, 1]) {
    g.add(mesh(gBox(0.96, 2.3, 0.06), dmat('corrugated', trailerCol, { rough: 0.5, metal: 0.3, rx: 1, ry: 2.6, bumpScale: 0.05 }), s * 0.52, 1.9, 4.12));
    g.add(mesh(gBox(0.05, 2.34, 0.08), chrome, s * 0.05, 1.9, 4.16));
    for (const yy of [1.0, 2.0, 2.9]) g.add(mesh(gBox(0.9, 0.05, 0.05), chrome, s * 0.52, yy, 4.16));
    g.add(mesh(gBox(0.04, 2.2, 0.04), chrome, s * 0.97, 1.9, 4.16));
  }
  g.add(mesh(gBox(2.1, 0.12, 0.1), mat(0xd23b3b, { rough: 0.5 }), 0, 0.72, 4.16));
  g.add(lightBar(1.1, 0.07, 0.05, 0xff2a2a, 0, 2.86, 4.15, 3));
  // trailer roof vents
  for (const z of [-0.6, 1.2, 2.8]) g.add(mesh(gBox(0.6, 0.1, 0.6), metalMat(0xd0d5db, 0.45, 0.4), 0, 3.27, z));
  // wheels
  const wheels = [];
  for (const s of [-1, 1]) {
    for (const [wz, r] of [[-3.3, 0.44], [0.4, 0.44], [1.5, 0.44], [2.6, 0.44]]) {
      const w = makeWheel(r, 0.34);
      w.position.set(s * 0.88, r, wz);
      g.add(w);
      wheels.push(w);
    }
  }
  if (o.neon) {
    for (const s of [-1, 1]) {
      g.add(lightBar(0.05, 0.14, 5.9, o.neon, s * 1.055, 0.66, 1.1, 3));
      g.add(lightBar(0.05, 0.08, 5.9, o.neon, s * 1.02, 2.9, -3.1, 2.4));
    }
    g.add(mesh(gBox(1.6, 0.05, 5.0), mat(o.neon, { emissive: o.neon, ei: 2.2, rough: 0.4 }), 0, 0.17, 1.0));
  }
  return { g, wheels };
}

T.truck = (v = 0) => {
  const trailCols = [0xe9ecef, 0x2f6fd0, 0xd23b3b, 0x3fa66b, 0xf0b323];
  const cabCols = [0x2f6fd0, 0xd23b3b, 0xe9ecef, 0x2b2f38, 0x3fa66b];
  const { g } = buildTruck({ cab: cabCols[v % cabCols.length], trailer: trailCols[v % trailCols.length] });
  return { obj: g, hw: 1.05, y0: 0, y1: 3.25, hl: 4.35, action: 'block' };
};

T.bus = (v = 0) => {
  const cols = [0xf2f4f6, 0x2f8fd0, 0xe6b422, 0xd04a3a];
  const col = cols[v % cols.length];
  const g = new THREE.Group();
  const paint = metalMat(col, 0.32, 0.4);
  const glass = glassMat(0x0b1420, { rough: 0.05, metal: 0.78 });
  const sil = [
    [-4.62, 0.45], [-4.68, 1.3], [-4.58, 2.35], [-4.3, 2.92], [-3.9, 3.02], [4.1, 3.02], [4.5, 2.86], [4.62, 2.3], [4.62, 0.45],
  ];
  g.add(sideProfile(sil, 2.12, 0.09, paint));
  // window bands both sides
  const wb = windowBandMat('bus', { cols: 9, rows: 1, frame: '#aeb6bf', glass: '#132434', lit: '#8fc8ec', ei: 0.5, rx: 1, ry: 1 });
  for (const s of [-1, 1]) {
    g.add(mesh(gBox(0.04, 0.82, 8.2), wb, s * 1.075, 2.12, 0.05));
    // doors
    g.add(mesh(gBox(0.05, 1.9, 0.95), glass, s * 1.08, 1.42, -3.4));
    g.add(mesh(gBox(0.05, 1.9, 0.9), glass, s * 1.08, 1.42, 0.2));
    // mirrors
    g.add(mesh(gBox(0.34, 0.05, 0.06), metalMat(0x22252b, 0.5, 0.4), s * 1.2, 2.5, -4.56));
    g.add(mesh(gBox(0.1, 0.42, 0.18), metalMat(0x22252b, 0.5, 0.4), s * 1.36, 2.24, -4.56));
    // wheel arches + wheels
    for (const wz of [-3.2, 3.05]) {
      const arch = mesh(gTor(0.48, 0.05, 6, 16, Math.PI), metalMat(0x1c1f24, 0.6, 0.3));
      arch.rotation.y = Math.PI / 2;
      arch.position.set(s * 1.07, 0.47, wz);
      g.add(arch);
    }
    g.add(lightBar(0.36, 0.2, 0.06, 0xff2a2a, s * 0.76, 0.98, 4.63, 3));
    addGlow(g, 0xff3030, 1.0, s * 0.76, 0.98, 4.75, 0.5);
    g.add(lightBar(0.34, 0.16, 0.06, 0xfff2d0, s * 0.72, 0.78, -4.69, 2.4));
    addGlow(g, 0xfff0c8, 1.3, s * 0.72, 0.78, -4.82, 0.45);
  }
  // windshield + rear window + destination sign
  const ws = mesh(gBox(1.9, 1.2, 0.06), glass, 0, 2.12, -4.62);
  ws.rotation.x = -0.12;
  g.add(ws);
  g.add(mesh(gBox(1.34, 0.3, 0.05), mat(0x1a1d22, { rough: 0.4 }), 0, 2.82, -4.56));
  g.add(mesh(gBox(1.22, 0.22, 0.03), mat(0xffb020, { emissive: 0xff9a10, ei: 1.8, rough: 0.4 }), 0, 2.82, -4.585));
  g.add(mesh(gBox(1.6, 0.62, 0.05), glass, 0, 2.3, 4.6));
  // roof AC + hatches
  g.add(mesh(gBox(1.5, 0.22, 2.6), metalMat(0xe6eaee, 0.45, 0.3), 0, 3.12, 0.6));
  g.add(mesh(gBox(0.8, 0.08, 0.8), metalMat(0xcfd5db, 0.5, 0.3), 0, 3.08, -2.2));
  // bumpers, lower skirt, plate
  g.add(mesh(gBox(2.1, 0.26, 0.14), metalMat(0x2a2e34, 0.6, 0.3), 0, 0.42, -4.6));
  g.add(mesh(gBox(2.1, 0.24, 0.12), metalMat(0x2a2e34, 0.6, 0.3), 0, 0.5, 4.6));
  g.add(mesh(gBox(2.14, 0.28, 8.8), metalMat(0x30343b, 0.65, 0.3), 0, 0.36, 0));
  g.add(mesh(gBox(0.36, 0.11, 0.03), mat(0xf4f5f7, { rough: 0.4 }), 0, 0.5, 4.67));
  for (const s of [-1, 1]) for (const wz of [-3.2, 3.05]) {
    const w = makeWheel(0.47, 0.3);
    w.position.set(s * 0.95, 0.47, wz);
    g.add(w);
  }
  return { obj: g, hw: 1.08, y0: 0, y1: 3.0, hl: 4.6, action: 'block' };
};

T.cones = () => {
  const g = new THREE.Group();
  const orange = mat(0xff6a1a, { rough: 0.5, emissive: 0x501800, ei: 0.35 });
  const white = mat(0xf4f4f4, { rough: 0.35, emissive: 0x333333, ei: 0.4 });
  for (const [x, z] of [[-0.62, -0.15], [0, 0.25], [0.62, -0.15]]) {
    g.add(mesh(gBox(0.36, 0.05, 0.36), mat(0x222222, { rough: 0.7 }), x, 0.03, z));
    g.add(mesh(gCone(0.16, 0.55, 12), orange, x, 0.33, z));
    g.add(mesh(gCyl(0.105, 0.122, 0.09, 12), white, x, 0.38, z));
    g.add(mesh(gCyl(0.062, 0.075, 0.06, 12), white, x, 0.52, z));
  }
  const bar = stripes(1.9, 0.26, 0.08);
  bar.position.set(0, 0.72, 0.15);
  g.add(bar);
  for (const sx of [-0.85, 0.85]) g.add(mesh(gBox(0.07, 0.8, 0.07), mat(0xdddddd, { rough: 0.5, metal: 0.4 }), sx, 0.4, 0.15));
  g.add(lightBar(0.14, 0.1, 0.12, 0xffb020, 0, 0.92, 0.15, 2.2));
  return { obj: g, hw: 0.95, y0: 0, y1: 0.86, hl: 0.45, action: 'jump' };
};

T.barrier = () => {
  const g = new THREE.Group();
  const bar = stripes(1.86, 0.34, 0.09);
  bar.position.set(0, 0.62, 0);
  g.add(bar);
  for (const sx of [-0.8, 0.8]) {
    g.add(mesh(gBox(0.09, 0.82, 0.09), mat(0xd8dde2, { rough: 0.45, metal: 0.4 }), sx, 0.41, 0));
    g.add(mesh(gBox(0.09, 0.09, 0.6), mat(0x8d949c, { rough: 0.5, metal: 0.4 }), sx, 0.05, 0));
  }
  g.add(lightBar(0.16, 0.12, 0.14, 0xffb020, 0, 0.86, 0, 2.2));
  addGlow(g, 0xffa020, 0.6, 0, 0.86, 0.05, 0.6);
  return { obj: g, hw: 0.95, y0: 0, y1: 0.9, hl: 0.35, action: 'jump' };
};

T.lowSign = (v = 0) => {
  const g = new THREE.Group();
  const pole = metalMat(0x8f979f, 0.4, 0.65);
  for (const sx of [-0.98, 0.98]) {
    g.add(mesh(gBox(0.12, 2.4, 0.12), pole, sx, 1.2, 0));
    g.add(mesh(gBox(0.3, 0.1, 0.3), metalMat(0x6f767e, 0.6, 0.5), sx, 0.05, 0));
  }
  const signMat = v % 2 === 0 ? getSignMat(['↑ EXIT', '500 m'], { bg: '#0a7a3c' }) : getSignMat(['↑ TOKYO', '3 km'], { bg: '#0b5ea8' });
  const board = mesh(gBox(2.0, 0.9, 0.1), signMat, 0, 1.78, 0);
  g.add(board);
  g.add(mesh(gBox(2.06, 0.06, 0.14), pole, 0, 2.27, 0));
  g.add(mesh(gBox(2.06, 0.06, 0.14), pole, 0, 1.3, 0));
  g.add(mesh(gBox(2.04, 0.05, 0.11), mat(0xfff2c0, { emissive: 0xffe9a0, ei: 0.9, rough: 0.4 }), 0, 2.22, 0.01));
  g.add(lightBar(0.2, 0.1, 0.1, 0xffa020, 0, 2.34, 0.05, 2));
  return { obj: g, hw: 1.05, y0: 1.15, y1: 2.3, hl: 0.32, action: 'slide' };
};

// ============================================================
// SHINKANSEN — N700-style long aerodynamic nose
// ============================================================
T.shinkansen = () => {
  const g = new THREE.Group();
  const bodyMat = dmat('panel', 0xf4f6f9, { rough: 0.24, metal: 0.45, rx: 1, ry: 0.33, bumpScale: 0.02 });
  const blue = metalMat(0x1d5bd8, 0.3, 0.45);
  const glass = glassMat(0x0a1522, { rough: 0.06, metal: 0.8 });
  const dark = metalMat(0x1d2026, 0.7, 0.3);
  // aerodynamic body loft (tail z=-14 -> nose tip z=+16.6), rotated circle-ish section
  const rings = [
    { z: -14.0, y: 1.86, rx: 0.98, ry: 1.22 },
    { z: -12.0, y: 1.86, rx: 1.0, ry: 1.25 },
    { z: -8.0, y: 1.86, rx: 1.0, ry: 1.25 },
    { z: -4.0, y: 1.86, rx: 1.0, ry: 1.25 },
    { z: 0.0, y: 1.86, rx: 1.0, ry: 1.25 },
    { z: 4.0, y: 1.86, rx: 1.0, ry: 1.25 },
    { z: 6.2, y: 1.86, rx: 0.995, ry: 1.24 },
    { z: 8.0, y: 1.84, rx: 0.96, ry: 1.18 },
    { z: 9.6, y: 1.8, rx: 0.88, ry: 1.06 },
    { z: 11.1, y: 1.74, rx: 0.74, ry: 0.88 },
    { z: 12.5, y: 1.68, rx: 0.58, ry: 0.68 },
    { z: 13.8, y: 1.62, rx: 0.42, ry: 0.48 },
    { z: 14.9, y: 1.56, rx: 0.27, ry: 0.32 },
    { z: 15.8, y: 1.5, rx: 0.15, ry: 0.18 },
    { z: 16.4, y: 1.46, rx: 0.06, ry: 0.07 },
    { z: 16.6, y: 1.45, rx: 0.015, ry: 0.02 },
  ];
  g.add(mesh(loftGeo(rings, 22, 'z'), bodyMat));
  // blue livery band: straight sides + nose-following segments
  for (const sx of [-1, 1]) {
    g.add(mesh(gBox(0.04, 0.2, 21.5), blue, sx * 0.995, 1.62, -3.2));
    g.add(mesh(gBox(0.04, 0.16, 1.6), blue, sx * 0.985, 1.62, 7.0));
    g.add(mesh(gBox(0.04, 0.15, 1.5), blue, sx * 0.93, 1.63, 8.6));
    g.add(mesh(gBox(0.04, 0.14, 1.4), blue, sx * 0.82, 1.66, 10.0));
    g.add(mesh(gBox(0.04, 0.13, 1.3), blue, sx * 0.67, 1.69, 11.4));
    g.add(mesh(gBox(0.04, 0.12, 1.1), blue, sx * 0.5, 1.71, 12.7));
    g.add(mesh(gBox(0.04, 0.11, 0.9), blue, sx * 0.33, 1.73, 13.9));
    // passenger window row (emissive band)
    const wb = windowBandMat('shinkansen', { cols: 12, rows: 1, frame: '#d5dbe2', glass: '#13253a', lit: '#7fc4f2', ei: 0.55 });
    g.add(mesh(gBox(0.035, 0.34, 21.0), wb, sx * 0.995, 2.28, -3.2));
    // doors
    for (const z of [-10.5, -5.2, 0.4, 5.0]) g.add(mesh(gBox(0.03, 1.35, 0.62), mat(0xd9dfe6, { rough: 0.35, metal: 0.4 }), sx * 0.995, 1.92, z));
    // cockpit side windows
    g.add(mesh(gBox(0.04, 0.26, 0.72), glass, sx * 0.84, 2.06, 10.3));
    // tail marker lamps on nose sides
    g.add(lightBar(0.06, 0.1, 0.22, 0xff4040, sx * 0.5, 1.56, 13.95, 2.4));
  }
  // cockpit windshield wrap
  const cock = mesh(gSph(0.44, 14), glass);
  cock.position.set(0, 2.08, 12.1);
  cock.scale.set(0.95, 0.48, 1.5);
  cock.rotation.x = 0.42;
  g.add(cock);
  { const _m = mesh(gBox(0.05, 0.5, 1.6), glass, 0, 2.28, 11.4); _m.rotation.x = 0.4; g.add(_m); }
  // roof: pantograph, cable duct, AC covers
  const steel = metalMat(0x9aa3ad, 0.4, 0.7);
  g.add(mesh(gBox(0.5, 0.12, 18), metalMat(0xd8dde3, 0.45, 0.4), 0, 3.13, -4.5));
  for (const z of [-11, -7.4]) {
    const pg = new THREE.Group();
    pg.position.set(0, 3.16, z);
    { const _m = mesh(gBox(0.06, 0.42, 0.8), steel, 0, 0.24, 0.18); _m.rotation.x = 0.5; pg.add(_m); }
    pg.add(mesh(gBox(0.06, 0.5, 0.1), steel, 0, 0.6, -0.05));
    pg.add(mesh(gBox(0.5, 0.05, 0.12), steel, 0, 0.86, 0.02));
    pg.add(mesh(gBox(0.6, 0.04, 0.06), steel, 0, 0.9, -0.08));
    pg.add(mesh(gBox(0.5, 0.06, 0.5), dark, 0, 0.05, 0));
    g.add(pg);
  }
  for (const z of [-9.0, -2.0, 3.0]) g.add(mesh(gBox(1.2, 0.16, 1.6), metalMat(0xe4e8ec, 0.5, 0.3), 0, 3.12, z));
  // car joint (gangway)
  g.add(mesh(gBox(1.94, 2.3, 0.22), dark, 0, 1.86, -5.8));
  g.add(mesh(gBox(2.02, 0.1, 0.16), blue, 0, 3.08, -5.8));
  // underframe skirt + bogies
  g.add(mesh(gBox(1.72, 0.44, 29.6), dark, 0, 0.56, 0.8));
  for (const z of [-11.2, -4.4, 2.6, 8.3]) {
    g.add(mesh(gBox(1.94, 0.5, 2.1), dark, 0, 0.44, z));
    for (const sx of [-0.88, 0.88]) {
      for (const dz of [-0.62, 0.62]) {
        const w = makeWheel(0.36, 0.2);
        w.position.set(sx, 0.5, z + dz);
        g.add(w);
      }
    }
  }
  // headlights (nose) + glow
  for (const sx of [-1, 1]) {
    g.add(lightBar(0.22, 0.14, 0.1, 0xfff8e0, sx * 0.34, 1.62, 14.6, 4.2));
    g.add(lightBar(0.14, 0.09, 0.08, 0xfff2c8, sx * 0.17, 1.54, 15.9, 4.0));
    const sp = addGlow(g, 0xfff3c0, 1.5, sx * 0.3, 1.58, 15.2, 0.75);
    sp.userData.pulse = true;
    addGlow(g, 0xbfe4ff, 3.2, 0, 1.5, 16.2, 0.22);
  }
  return {
    obj: g, hw: 1.0, y0: 0, y1: 3.0, hl: 16.6, action: 'block',
    update(t, dt) {
      // subtle nose glow flicker for a sense of speed
      if (!g.userData.gl) g.userData.gl = g.children.filter((c) => c.isSprite);
      for (const s of g.userData.gl) if (s.userData.pulse) s.material.opacity = 0.66 + Math.sin(t * 14) * 0.1;
    },
  };
};

T.trolley = () => {
  const g = new THREE.Group();
  const yellow = metalMat(0xf2c41d, 0.42, 0.35);
  const dark = metalMat(0x1a1c20, 0.65, 0.4);
  g.add(mesh(gBox(1.7, 0.62, 3.3), dmat('panel', 0xf2c41d, { rough: 0.42, metal: 0.35, ry: 0.5 }), 0, 0.78, 0));
  g.add(mesh(gBox(1.74, 0.16, 3.34), dark, 0, 0.5, 0));
  g.add(mesh(gBox(1.2, 0.58, 0.95), metalMat(0x2a2e36, 0.3, 0.5), 0, 1.36, -0.8));
  g.add(mesh(gBox(0.95, 0.36, 0.05), glassMat(0x0c1622), 0, 1.42, -1.28));
  g.add(mesh(gBox(1.3, 0.09, 1.05), yellow, 0, 1.69, -0.8));
  g.add(mesh(gBox(1.5, 0.5, 1.2), metalMat(0x3a6b2a, 0.6, 0.2), 0, 1.32, 0.9));
  g.add(mesh(gBox(1.2, 0.12, 0.9), dark, 0, 1.6, 0.9));
  for (const sx of [-1, 1]) {
    g.add(lightBar(0.3, 0.14, 0.06, 0xff3020, sx * 0.55, 0.92, 1.68, 2.8));
    g.add(lightBar(0.26, 0.12, 0.05, 0xfff0c8, sx * 0.55, 0.92, -1.68, 2.2));
    for (const wz of [-1.0, 1.0]) {
      const w = makeWheel(0.32, 0.22);
      w.position.set(sx * 0.78, 0.32, wz);
      g.add(w);
    }
  }
  g.add(lightBar(0.22, 0.16, 0.22, 0xffa020, 0, 1.84, -0.8, 2.6));
  addGlow(g, 0xffa020, 0.9, 0, 1.84, -0.8, 0.65);
  return { obj: g, hw: 0.92, y0: 0, y1: 1.65, hl: 1.7, action: 'block' };
};

T.signalPole = () => {
  const g = new THREE.Group();
  const steel = metalMat(0x9199a2, 0.4, 0.65);
  g.add(mesh(gBox(0.5, 0.25, 0.5), mat(0x555b63, { rough: 0.7 }), 0, 0.12, 0));
  g.add(mesh(gCyl(0.09, 0.12, 2.7, 10), steel, 0, 1.5, 0));
  g.add(mesh(gBox(0.62, 1.25, 0.3), mat(0x1b1e24, { rough: 0.5 }), 0, 2.35, 0));
  g.add(mesh(gSph(0.16, 10), mat(0x24e07a, { emissive: 0x1dff7a, ei: 2.6, rough: 0.3 }), 0, 2.78, 0.13));
  g.add(mesh(gSph(0.16, 10), mat(0x5a4a1c, { emissive: 0x302400, ei: 0.5, rough: 0.4 }), 0, 2.35, 0.13));
  g.add(mesh(gSph(0.16, 10), mat(0xff3030, { emissive: 0xff1010, ei: 2.2, rough: 0.3 }), 0, 1.92, 0.13));
  for (const yy of [2.98, 2.55, 2.12, 1.72]) g.add(mesh(gBox(0.8, 0.05, 0.5), mat(0x1b1e24, { rough: 0.5 }), 0, yy, 0.12));
  addGlow(g, 0x25ff80, 1.2, 0, 2.78, 0.2, 0.6);
  return { obj: g, hw: 0.74, y0: 0, y1: 3.05, hl: 0.38, action: 'block' };
};

T.catenaryArch = () => {
  const g = new THREE.Group();
  const steel = metalMat(0x8d96a0, 0.4, 0.65);
  for (const sx of [-1.06, 1.06]) {
    g.add(mesh(gBox(0.11, 2.4, 0.11), steel, sx, 1.2, 0));
    g.add(mesh(gBox(0.26, 0.1, 0.26), mat(0x555b63, { rough: 0.7 }), sx, 0.05, 0));
    // diagonal brace
    const br = mesh(gBox(0.06, 0.8, 0.06), steel, sx * 0.86, 1.95, 0);
    br.rotation.z = sx * 0.6;
    g.add(br);
  }
  g.add(mesh(gBox(2.24, 0.2, 0.26), metalMat(0x2a6fb0, 0.45, 0.4), 0, 2.34, 0));
  g.add(mesh(gBox(2.24, 0.28, 0.3), mat(0x2a6fb0, { rough: 0.45, metal: 0.4 }), 0, 1.44, 0));
  const st = stripes(2.0, 0.14, 0.32, [0xf2c41d, 0x1a1a1a]);
  st.position.set(0, 1.3, 0);
  g.add(st);
  for (const x of [-0.7, -0.35, 0, 0.35, 0.7]) {
    g.add(mesh(gCyl(0.07, 0.05, 0.14, 8), mat(0xd9dee4, { rough: 0.3 }), x, 1.24, 0));
    g.add(mesh(gCone(0.055, 0.12, 8), mat(0xd9dee4, { rough: 0.3 }), x, 1.15, 0));
  }
  for (const sx of [-1.06, 1.06]) for (let i = 0; i < 3; i++) g.add(mesh(gCyl(0.11, 0.11, 0.05, 8), mat(0x9b5b3a, { rough: 0.4 }), sx, 2.5 + i * 0.1, 0));
  g.add(mesh(gBox(2.4, 0.04, 0.04), mat(0x2b3038, { rough: 0.5, metal: 0.5 }), 0, 2.7, 0));
  return { obj: g, hw: 1.06, y0: 1.13, y1: 2.45, hl: 0.32, action: 'slide' };
};

T.gate = () => {
  const g = new THREE.Group();
  const steel = metalMat(0xd0d5da, 0.45, 0.45);
  for (const sx of [-0.88, 0.88]) {
    g.add(mesh(gBox(0.1, 0.84, 0.1), steel, sx, 0.42, 0));
    g.add(mesh(gBox(0.3, 0.08, 0.3), mat(0x7a8189, { rough: 0.6, metal: 0.4 }), sx, 0.04, 0));
  }
  const bar = stripes(1.84, 0.3, 0.08);
  bar.position.set(0, 0.63, 0);
  g.add(bar);
  g.add(lightBar(0.16, 0.12, 0.14, 0xffb020, 0, 0.86, 0, 2.2));
  addGlow(g, 0xffa020, 0.7, 0, 0.86, 0.05, 0.6);
  return { obj: g, hw: 0.94, y0: 0, y1: 0.88, hl: 0.3, action: 'jump' };
};

// ============================================================
// OCEAN — container ship, cruiser, buoy, drift log, mine, crane, wave ramp
// ============================================================
T.containerShip = (v = 0) => {
  const g = new THREE.Group();
  const hullM = dmat('hull', 0x7c2d26, { rough: 0.55, metal: 0.25, rx: 1, ry: 2, bumpScale: 0.04 });
  const white = metalMat(0xeef1f4, 0.42, 0.3);
  const dark = metalMat(0x20242a, 0.65, 0.3);
  // hull loft (bow at -Z, transom stern at +Z)
  const rings = [
    { z: -6.6, y: 0.95, rx: 0.1, ry: 0.14 },
    { z: -5.6, y: 0.8, rx: 0.55, ry: 0.5 },
    { z: -4.2, y: 0.68, rx: 0.9, ry: 0.64 },
    { z: -2.4, y: 0.62, rx: 1.0, ry: 0.7 },
    { z: 1.5, y: 0.62, rx: 1.0, ry: 0.7 },
    { z: 4.6, y: 0.62, rx: 0.94, ry: 0.68 },
    { z: 5.4, y: 0.64, rx: 0.84, ry: 0.62 },
  ];
  g.add(mesh(loftGeo(rings, 20, 'z'), hullM));
  // dark boot-top waterline band
  g.add(mesh(gBox(1.98, 0.16, 8.6), mat(0x1d2024, { rough: 0.6 }), 0, 0.1, 0.6));
  // deck plate + white bulwarks
  g.add(mesh(gBox(1.86, 0.08, 8.8), metalMat(0x5c6570, 0.8, 0.2), 0, 1.31, 0.4));
  for (const sx of [-1, 1]) {
    g.add(mesh(gBox(0.06, 0.26, 8.4), white, sx * 0.95, 1.45, 0.6));
    g.add(mesh(gBox(0.05, 0.05, 8.4), metalMat(0xb9c0c8, 0.4, 0.6), sx * 0.95, 1.6, 0.6));
    // lifeboat (orange capsule) on davits
    const lb = mesh(gCap(0.14, 0.62, 10), mat(0xff6a1a, { rough: 0.4 }));
    lb.rotation.x = Math.PI / 2;
    lb.position.set(sx * 0.86, 1.95, 3.1);
    g.add(lb);
    g.add(mesh(gBox(0.05, 0.42, 0.05), metalMat(0xb9c0c8, 0.4, 0.6), sx * 0.86, 1.98, 2.74));
    g.add(mesh(gBox(0.05, 0.42, 0.05), metalMat(0xb9c0c8, 0.4, 0.6), sx * 0.86, 1.98, 3.46));
  }
  // bow bulwark taper
  for (const sx of [-1, 1]) {
    const bw = finProfile([[-4.0, 1.42], [-5.4, 1.0], [-5.9, 0.9], [-5.9, 1.2], [-4.6, 1.7], [-4.0, 1.7]], 0.05, 0.01, white);
    bw.position.x = sx * 0.62;
    bw.rotation.y += sx * 0.35;
    g.add(bw);
  }
  // containers (corrugated, stacked)
  const ccols = [0xd23b3b, 0x2f6fd0, 0x3fa66b, 0xe3a41d, 0xf2f4f6, 0x8a4bd1, 0xff7a2a];
  let ci = v;
  const cMats = ccols.map((c) => dmat('corrugated', c, { rough: 0.5, metal: 0.28, rx: 1.4, ry: 0.8, bumpScale: 0.055 }));
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 2; col++) {
      const hgt = 1 + (Math.abs(Math.sin(row * 3.7 + col * 1.9 + v)) > 0.4 ? 1 : 0) + (row === 3 && col === 0 ? 1 : 0);
      for (let lv = 0; lv < hgt; lv++) {
        g.add(mesh(gBox(0.84, 0.58, 1.7), cMats[(ci++) % cColsLen(cMats)], (col - 0.5) * 0.9, 1.66 + lv * 0.6, -4.05 + row * 1.8));
      }
    }
  }
  // bridge superstructure at stern (+Z, facing the player)
  g.add(mesh(gBox(1.9, 1.0, 1.35), white, 0, 1.86, 4.7));
  g.add(mesh(gBox(1.76, 0.78, 1.15), white, 0, 2.68, 4.72));
  g.add(mesh(gBox(1.5, 0.4, 0.9), white, 0, 3.24, 4.78));
  // bridge windows (emissive band, facing +Z)
  const wbShip = windowBandMat('shipbridge', { cols: 4, rows: 1, frame: '#dfe4e9', glass: '#11202e', lit: '#ffd98a', ei: 0.8, rx: 1, ry: 1 });
  g.add(mesh(gBox(1.5, 0.32, 0.04), wbShip, 0, 2.78, 5.31));
  for (const sx of [-0.89, 0.89]) g.add(mesh(gBox(0.04, 0.28, 0.7), glassMat(0x11202e), sx, 2.78, 4.85));
  g.add(mesh(gBox(1.8, 0.06, 1.25), mat(0xf2f4f6, { rough: 0.5 }), 0, 3.46, 4.76));
  // funnel + mast + radar
  g.add(mesh(gCyl(0.22, 0.3, 1.0, 14), metalMat(0x2b2f38, 0.5, 0.4), 0, 3.98, 4.6));
  g.add(mesh(gCyl(0.235, 0.27, 0.22, 14), mat(0xd23b3b, { rough: 0.45 }), 0, 4.28, 4.6));
  g.add(mesh(gCyl(0.225, 0.235, 0.16, 14), mat(0x1a1c20, { rough: 0.6 }), 0, 4.5, 4.6));
  g.add(mesh(gCyl(0.04, 0.05, 1.5, 8), white, 0, 4.2, 5.1));
  g.add(mesh(gBox(0.7, 0.06, 0.08), white, 0, 4.72, 5.1));
  g.add(mesh(gBox(0.34, 0.1, 0.16), white, 0, 4.5, 5.35));
  { const _m = mesh(gCyl(0.14, 0.14, 0.1, 10), white, 0, 4.92, 5.1); _m.rotation.x = Math.PI / 2; g.add(_m); }
  // radar dome
  g.add(mesh(gSph(0.17, 12), white, 0, 3.62, 4.9));
  // stern nav lights + deck lights
  for (const sx of [-1, 1]) {
    g.add(lightBar(0.28, 0.16, 0.06, 0xfff0c0, sx, 2.45, 5.42, 2.4));
    addGlow(g, 0xfff0c8, 1.5, sx, 2.45, 5.55, 0.55);
    g.add(lightBar(0.2, 0.14, 0.2, sx < 0 ? 0xff3030 : 0x30ff70, sx * 0.9, 4.1, 4.9, 2.6));
  }
  addGlow(g, 0xffffff, 1.0, 0, 4.92, 5.1, 0.6);
  g.add(mesh(gBox(1.9, 0.06, 0.1), mat(0xd23b3b, { rough: 0.5 }), 0, 1.36, 5.44));
  return {
    obj: g, hw: 1.0, y0: 0, y1: 3.6, hl: 5.6, action: 'block',
    update(t) {
      g.position.y = Math.sin(t * 1.6 + v) * 0.04;
      g.rotation.z = Math.sin(t * 1.1 + v) * 0.02;
      g.rotation.x = Math.sin(t * 0.9 + v) * 0.008;
    },
  };
};
function cColsLen(arr) {
  return arr.length;
}

T.cruiser = (v = 0) => {
  const g = new THREE.Group();
  const cols = [0xf4f6f8, 0xf4f6f8, 0x2f6fd0, 0xd23b3b];
  const col = cols[v % cols.length];
  const hullM = dmat('hull', col, { rough: 0.26, metal: 0.3, rx: 1, ry: 1.2, bumpScale: 0.03 });
  const white = metalMat(0xf4f6f8, 0.3, 0.25);
  const teak = mat(0xb98a5a, { rough: 0.7 });
  const glass = glassMat(0x0c1622, { rough: 0.05, metal: 0.8 });
  const chrome = metalMat(0xc8ced6, 0.18, 0.9);
  // planing hull
  const rings = [
    { z: -3.0, y: 0.52, rx: 0.04, ry: 0.12 },
    { z: -2.3, y: 0.44, rx: 0.44, ry: 0.34 },
    { z: -1.2, y: 0.4, rx: 0.72, ry: 0.4 },
    { z: 0.5, y: 0.4, rx: 0.78, ry: 0.42 },
    { z: 2.1, y: 0.42, rx: 0.7, ry: 0.4 },
  ];
  g.add(mesh(loftGeo(rings, 18, 'z'), hullM));
  g.add(mesh(gBox(1.5, 0.08, 4.9), mat(0x1d2733, { rough: 0.5 }), 0, 0.06, -0.4));
  // deck
  g.add(mesh(gBox(1.24, 0.06, 4.0), teak, 0, 0.8, -0.25));
  // cockpit / cabin with sloped windshield
  g.add(sideProfile([[-0.75, 0.82], [-0.55, 0.9], [-0.25, 1.36], [0.62, 1.42], [0.98, 1.32], [1.05, 0.82]], 1.06, 0.04, white));
  const ws = mesh(gBox(0.94, 0.04, 0.62), glass, 0, 1.17, -0.44);
  ws.rotation.x = -0.72;
  g.add(ws);
  for (const s of [-1, 1]) {
    g.add(mesh(gBox(0.03, 0.3, 0.85), glass, s * 0.535, 1.12, 0.22));
    g.add(mesh(gBox(0.03, 0.22, 0.5), glass, s * 0.535, 1.12, 0.82));
    // railings along bow
    g.add(mesh(gBox(0.025, 0.025, 1.9), chrome, s * 0.56, 1.04, -1.75));
    g.add(mesh(gBox(0.025, 0.025, 1.9), chrome, s * 0.56, 0.86, -1.75));
    for (const z of [-1.0, -1.7, -2.4]) g.add(mesh(gBox(0.025, 0.24, 0.025), chrome, s * 0.56, 0.92, z));
  }
  // bow rail V
  { const _m = mesh(gBox(0.02, 0.02, 0.6), chrome, 0, 1.02, -2.65); _m.rotation.y = 0.5; g.add(_m); }
  // sunpad / seats
  g.add(mesh(gBox(0.8, 0.12, 1.1), mat(0xf0e6d2, { rough: 0.7 }), 0, 0.89, 1.35));
  g.add(mesh(gBox(0.8, 0.1, 0.2), mat(0xf0e6d2, { rough: 0.7 }), 0, 0.98, 1.9));
  // radar arch
  for (const s of [-1, 1]) {
    const leg = mesh(gBox(0.07, 0.72, 0.16), white, s * 0.46, 1.72, 0.55);
    leg.rotation.x = -0.3;
    g.add(leg);
  }
  g.add(mesh(gBox(1.0, 0.12, 0.3), white, 0, 2.06, 0.44));
  g.add(mesh(gSph(0.14, 12), white, 0, 2.24, 0.44));
  g.add(mesh(gCyl(0.02, 0.02, 0.8, 6), chrome, 0.32, 2.5, 0.5));
  g.add(mesh(gCyl(0.02, 0.02, 0.5, 6), chrome, -0.3, 2.35, 0.5));
  // outboard engine + flag
  g.add(mesh(gBox(0.34, 0.5, 0.4), mat(0x20242a, { rough: 0.45, metal: 0.4 }), 0, 0.62, 2.2));
  g.add(mesh(gBox(0.1, 0.7, 0.12), mat(0x20242a, { rough: 0.45, metal: 0.4 }), 0, 0.25, 2.26));
  // lights
  for (const sx of [-0.54, 0.54]) {
    g.add(lightBar(0.28, 0.12, 0.06, 0xff2828, sx, 0.62, 2.18, 2.8));
    addGlow(g, 0xff3030, 0.9, sx, 0.62, 2.32, 0.5);
    g.add(lightBar(0.2, 0.1, 0.05, 0xfff6dc, sx * 0.5, 0.7, -2.2, 2.2));
  }
  g.add(lightBar(0.22, 0.14, 0.2, 0x22e0ff, 0, 2.38, 0.44, 2.8));
  addGlow(g, 0x22e0ff, 1.4, 0, 2.38, 0.44, 0.6);
  return {
    obj: g, hw: 0.84, y0: 0, y1: 1.72, hl: 2.5, action: 'block',
    update(t) {
      g.position.y = Math.sin(t * 2.2 + v * 2) * 0.05;
      g.rotation.z = Math.sin(t * 1.5 + v) * 0.03;
    },
  };
};

T.buoy = (v = 0) => {
  const g = new THREE.Group();
  const col = v % 2 === 0 ? 0xff3b30 : 0x28d26a;
  const lamp = uniqueMat(col, { emissive: col, ei: 2.5, rough: 0.4 });
  const hullM = dmat('hull', col, { rough: 0.5, metal: 0.25, rx: 0.6, ry: 0.6 });
  const steel = metalMat(0x9aa3ad, 0.42, 0.6);
  g.add(mesh(gCyl(0.6, 0.66, 0.34, 16), hullM, 0, 0.14, 0));
  g.add(mesh(gCyl(0.52, 0.58, 0.1, 16), mat(0xf2f4f6, { rough: 0.5 }), 0, 0.4, 0));
  g.add(mesh(gCyl(0.4, 0.5, 0.12, 16), mat(0x2a2e34, { rough: 0.6 }), 0, 0.52, 0));
  // 3-leg lattice tower
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = mesh(gCyl(0.035, 0.04, 1.05, 6), steel, Math.cos(a) * 0.26, 1.05, Math.sin(a) * 0.26);
    leg.rotation.z = Math.cos(a) * 0.16;
    leg.rotation.x = -Math.sin(a) * 0.16;
    g.add(leg);
  }
  for (const yy of [0.95, 1.35]) {
    const ring = mesh(gTor(0.24 - (yy - 0.95) * 0.16, 0.022, 6, 14), steel);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = yy;
    g.add(ring);
  }
  // topmark light + solar panel
  g.add(mesh(gCyl(0.2, 0.2, 0.06, 12), mat(0x222222, { rough: 0.6 }), 0, 1.6, 0));
  g.add(mesh(gSph(0.14, 12), lamp, 0, 1.78, 0));
  g.add(mesh(gCyl(0.16, 0.2, 0.08, 12), mat(0xf4f4f4, { rough: 0.4 }), 0, 1.9, 0));
  const sp = addGlow(g, col, 2.0, 0, 1.78, 0, 0.8);
  { const _m = mesh(gBox(0.34, 0.03, 0.26), dmat('solar', 0xffffff, { rough: 0.25, metal: 0.4, ry: 1, rx: 1 }), 0, 1.02, 0.17); _m.rotation.x = -0.6; g.add(_m); }
  return {
    obj: g, hw: 0.64, y0: 0, y1: 1.9, hl: 0.64, action: 'block',
    update(t) {
      g.position.y = Math.sin(t * 2.0 + v) * 0.1;
      g.rotation.z = Math.sin(t * 1.3 + v) * 0.09;
      lamp.emissiveIntensity = 1.2 + Math.max(0, Math.sin(t * 5 + v)) * 2.6;
      sp.material.opacity = 0.35 + Math.max(0, Math.sin(t * 5 + v)) * 0.55;
    },
  };
};

// bark texture for drift logs
const barkMat = () => {
  const t = customTex('bark', (g, gb, W, H, R) => {
    g.fillStyle = '#6b4a2b';
    g.fillRect(0, 0, W, H);
    gb.fillStyle = '#808080';
    gb.fillRect(0, 0, W, H);
    for (let i = 0; i < 160; i++) {
      const x = R() * W;
      g.fillStyle = `rgba(${R() < 0.5 ? '40,26,12' : '150,110,70'},${0.15 + R() * 0.25})`;
      g.fillRect(x, R() * H, 2 + R() * 4, 30 + R() * 90);
      gb.fillStyle = `rgba(${R() < 0.5 ? '40,40,40' : '210,210,210'},0.35)`;
      gb.fillRect(x, R() * H, 2 + R() * 4, 30 + R() * 90);
    }
  });
  return dmat('bark', 0xd8c0a0, { rough: 0.9, metal: 0.02, rx: 1, ry: 1, bumpScale: 0.05 });
};
T.driftLog = () => {
  const g = new THREE.Group();
  const log = mat(0x6b4a2b, { rough: 0.92 });
  const cut = mat(0xc9a36b, { rough: 0.85 });
  const barkM = barkMat();
  const mk = (x, y, z, len, r = 0.26, bark = true) => {
    const c = mesh(gCyl(r, r, len, 14), bark ? barkM : log);
    c.rotation.x = Math.PI / 2;
    c.position.set(x, y, z);
    g.add(c);
    for (const e of [-1, 1]) {
      const cap = mesh(gCyl(r * 0.9, r * 0.9, 0.025, 14), cut);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(x, y, z + (e * len) / 2);
      g.add(cap);
    }
  };
  mk(-0.55, 0.27, 0.1, 2.0);
  mk(0.05, 0.27, -0.05, 2.2);
  mk(0.6, 0.27, 0.08, 1.9);
  mk(-0.15, 0.68, 0.02, 1.8, 0.2);
  // stubs & roots
  mk(-0.8, 0.5, 0.3, 0.5, 0.07, false);
  mk(0.82, 0.52, -0.2, 0.45, 0.06, false);
  g.add(mesh(gBox(1.5, 0.06, 0.1), mat(0xd9c9a0, { rough: 0.9 }), 0, 0.42, 0.45));
  g.add(mesh(gBox(1.5, 0.06, 0.1), mat(0xd9c9a0, { rough: 0.9 }), 0, 0.42, -0.45));
  // moss patches
  for (const [x, y, z, s] of [[-0.5, 0.5, 0.2, 0.16], [0.5, 0.5, 0.25, 0.13], [0.1, 0.86, 0.1, 0.14]]) {
    const m = mesh(gSph(s, 8), mat(0x4a6b2a, { rough: 0.95 }), x, y, z);
    m.scale.set(1.4, 0.35, 1.1);
    g.add(m);
  }
  return {
    obj: g, hw: 0.95, y0: 0, y1: 0.92, hl: 1.15, action: 'jump',
    update(t) {
      g.position.y = Math.sin(t * 2.4) * 0.04;
      g.rotation.z = Math.sin(t * 1.7) * 0.05;
    },
  };
};

T.mineFloat = () => {
  const g = new THREE.Group();
  const body = metalMat(0x2c313b, 0.45, 0.65);
  const red = metalMat(0xd23b3b, 0.45, 0.25);
  g.add(mesh(gCyl(0.62, 0.66, 0.28, 16), dmat('hull', 0xf2c41d, { rough: 0.5, metal: 0.25, rx: 0.6, ry: 0.5 }), 0, 0.12, 0));
  g.add(mesh(gSph(0.42, 16), body, 0, 0.66, 0));
  { const _m = mesh(gCyl(0.44, 0.46, 0.06, 16), mat(0x1b1e24, { rough: 0.5, metal: 0.5 }), 0, 0.66, 0); _m.rotation.x = Math.PI / 2; g.add(_m); }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    for (const tilt of [0.55, -0.55]) {
      const sp = mesh(gCone(0.085, 0.32, 8), red);
      sp.position.set(Math.cos(a) * 0.52, 0.66 + Math.sin(tilt) * 0.3, Math.sin(a) * 0.52);
      sp.rotation.z = -Math.cos(a) * (Math.PI / 2 - tilt);
      sp.rotation.x = Math.sin(a) * (Math.PI / 2 - tilt);
      g.add(sp);
    }
  }
  // chain ring
  const ring = mesh(gTor(0.8, 0.03, 6, 20), metalMat(0x6a7078, 0.4, 0.7));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.2;
  g.add(ring);
  const l = uniqueMat(0xff3020, { emissive: 0xff2010, ei: 2.4, rough: 0.4 });
  g.add(mesh(gSph(0.11, 10), l, 0, 1.14, 0));
  const sp = addGlow(g, 0xff4030, 1.5, 0, 1.14, 0, 0.8);
  return {
    obj: g, hw: 0.74, y0: 0, y1: 1.05, hl: 0.74, action: 'jump',
    update(t) {
      g.position.y = Math.sin(t * 2.6) * 0.06;
      g.rotation.y = t * 0.8;
      l.emissiveIntensity = 1 + Math.max(0, Math.sin(t * 6)) * 2.5;
      sp.material.opacity = 0.35 + Math.max(0, Math.sin(t * 6)) * 0.5;
    },
  };
};

T.crane = () => {
  const g = new THREE.Group();
  const steel = metalMat(0xe08a22, 0.48, 0.45);
  const dark = metalMat(0x555b63, 0.6, 0.5);
  const cableM = metalMat(0x2b3038, 0.5, 0.5);
  for (const sx of [-1.06, 1.06]) {
    for (const sz of [-0.85, 0.85]) {
      g.add(mesh(gBox(0.1, 2.7, 0.1), steel, sx, 1.35, sz));
      g.add(mesh(gBox(0.32, 0.1, 0.32), dark, sx, 0.05, sz));
    }
    // lattice diagonals
    for (const sz of [-0.85, 0.85]) {
      let flip = 1;
      for (let k = 0; k < 4; k++) {
        const b = mesh(gBox(0.04, 0.78, 0.04), steel, sx, 0.38 + k * 0.64, 0);
        b.rotation.x = flip * 0.62;
        g.add(b);
        flip *= -1;
      }
    }
  }
  // top beams (both sides) + cross bracing
  for (const sx of [-1.06, 1.06]) g.add(mesh(gBox(0.12, 0.14, 1.9), steel, sx, 2.68, 0));
  for (const sz of [-0.85, 0.85]) g.add(mesh(gBox(2.2, 0.12, 0.12), steel, 0, 2.68, sz));
  for (const x of [-0.55, 0, 0.55]) g.add(mesh(gBox(0.06, 0.08, 1.9), steel, x, 2.68, 0));
  // trolley + cables + spreader with hanging container
  g.add(mesh(gBox(0.5, 0.14, 1.2), dark, 0, 2.55, 0));
  for (const sx of [-0.4, 0.4]) g.add(mesh(gCyl(0.02, 0.02, 1.05, 6), cableM, sx, 1.98, 0));
  const spreader = stripes(2.0, 0.18, 0.24, [0xf2c41d, 0x1a1a1a]);
  spreader.position.set(0, 1.38, 0);
  g.add(spreader);
  // hanging container (corrugated)
  g.add(mesh(gBox(1.3, 0.44, 0.76), dmat('corrugated', 0x2f6fd0, { rough: 0.5, metal: 0.3, rx: 1.6, ry: 0.5 }), 0, 1.66, 0));
  g.add(mesh(gBox(1.34, 0.05, 0.8), mat(0x1d5bd8, { rough: 0.45, metal: 0.4 }), 0, 1.9, 0));
  // warning beacon
  g.add(lightBar(0.16, 0.12, 0.16, 0xffb020, 0, 2.82, 0, 2.6));
  addGlow(g, 0xffb020, 0.8, 0, 2.82, 0, 0.6);
  return { obj: g, hw: 1.06, y0: 1.15, y1: 2.5, hl: 0.36, action: 'slide' };
};

T.waveRamp = () => {
  const g = new THREE.Group();
  const m = uniqueMat(0x7fd8ff, { emissive: 0x2fa8ff, ei: 0.55, rough: 0.15, metal: 0.1, trans: true, opacity: 0.88 });
  const crest = mesh(gSph(1, 18), m, 0, 0.0, 0);
  crest.scale.set(0.98, 0.74, 1.25);
  g.add(crest);
  const m2 = uniqueMat(0xffffff, { emissive: 0x9fe4ff, ei: 0.6, rough: 0.4, trans: true, opacity: 0.9 });
  for (const [x, y, z, s] of [[-0.45, 0.5, -0.2, 0.26], [0.1, 0.62, 0.1, 0.3], [0.5, 0.46, -0.1, 0.24], [0.0, 0.5, -0.5, 0.22]]) {
    g.add(mesh(gSph(s, 10), m2, x, y, z));
  }
  for (const dz of [-0.4, 0.2]) {
    const c1 = mesh(gBox(0.6, 0.06, 0.14), mat(0xbff4ff, { emissive: 0x8fe9ff, ei: 2.2 }), -0.22, 0.86, dz);
    c1.rotation.z = -0.45;
    g.add(c1);
    const c2 = mesh(gBox(0.6, 0.06, 0.14), mat(0xbff4ff, { emissive: 0x8fe9ff, ei: 2.2 }), 0.22, 0.86, dz);
    c2.rotation.z = 0.45;
    g.add(c2);
  }
  return {
    obj: g, hw: 0.95, y0: 0, y1: 0.6, hl: 1.25, action: 'ramp',
    update(t) {
      g.position.y = Math.sin(t * 3) * 0.03;
      m.emissiveIntensity = 0.45 + Math.sin(t * 4) * 0.2;
    },
  };
};

// ============================================================
// SKYWAY — airliner, prop plane, balloon, birds, storm cloud, drones
// ============================================================
T.airliner = (v = 0) => {
  const g = new THREE.Group();
  const bodyMat = dmat('panel', 0xf4f6f9, { rough: 0.26, metal: 0.45, rx: 1, ry: 0.35, bumpScale: 0.02 });
  const blue = metalMat(0x2f6fd0, 0.3, 0.45);
  const glass = glassMat(0x0a1522, { rough: 0.06, metal: 0.8 });
  const dark = metalMat(0x1d2026, 0.6, 0.4);
  const chrome = metalMat(0xc0c7cf, 0.22, 0.85);
  // fuselage loft: tail cone (z=+7.6) -> nose (z=-7.7)
  const rings = [
    { z: 7.6, y: 1.42, rx: 0.03, ry: 0.05 },
    { z: 7.0, y: 1.34, rx: 0.2, ry: 0.24 },
    { z: 5.9, y: 1.16, rx: 0.5, ry: 0.56 },
    { z: 4.4, y: 1.04, rx: 0.7, ry: 0.76 },
    { z: 2.0, y: 1.0, rx: 0.78, ry: 0.82 },
    { z: -1.6, y: 1.0, rx: 0.78, ry: 0.82 },
    { z: -4.4, y: 1.0, rx: 0.75, ry: 0.79 },
    { z: -5.9, y: 0.98, rx: 0.64, ry: 0.66 },
    { z: -6.9, y: 0.96, rx: 0.42, ry: 0.42 },
    { z: -7.5, y: 0.94, rx: 0.2, ry: 0.2 },
    { z: -7.75, y: 0.94, rx: 0.04, ry: 0.04 },
  ];
  g.add(mesh(loftGeo(rings, 20, 'z'), bodyMat));
  // cheatline + window strip both sides
  const wbAir = windowBandMat('airliner', { cols: 16, rows: 1, frame: '#e6eaef', glass: '#10304e', lit: '#bfe0f8', ei: 0.5, rx: 1, ry: 1 });
  for (const s of [-1, 1]) {
    g.add(mesh(gBox(0.04, 0.18, 12.2), blue, s * 0.77, 0.82, 0.0));
    g.add(mesh(gBox(0.035, 0.22, 11.2), wbAir, s * 0.775, 1.14, 0.6));
    // cockpit windows
    g.add(mesh(gBox(0.05, 0.22, 0.82), glass, s * 0.44, 1.32, -6.35));
    { const _m = mesh(gBox(0.36, 0.22, 0.05), glass, s * 0.24, 1.32, -6.72); _m.rotation.y = s * 0.5; g.add(_m); }
    // wingtip nav light
    g.add(lightBar(0.08, 0.08, 0.14, s < 0 ? 0xff3030 : 0x30ff60, s * 3.35, 1.16, 1.9, 2.6));
    addGlow(g, s < 0 ? 0xff4040 : 0x40ff70, 0.8, s * 3.35, 1.16, 1.9, 0.6);
  }
  // wings (planform extrusions) + winglets
  const wingPts = [[0, 1.55], [1.2, 1.3], [2.6, 0.62], [3.6, 0.05], [3.6, -0.32], [2.5, -0.08], [1.1, -0.82], [0, -0.95]];
  for (const s of [-1, 1]) {
    const w = planProfile(wingPts, 0.1, 0.04, metalMat(0xe9edf1, 0.3, 0.5));
    w.position.set(s * 0.55, 0.9, -0.2);
    w.scale.x = s;
    w.rotation.z = s * 0.07; // dihedral
    const wl = new THREE.Group();
    wl.position.set(s * 0.55, 0.9, -0.2);
    wl.rotation.z = s * 0.07;
    wl.scale.x = s;
    wl.add(w);
    g.add(wl);
    // winglet
    const tipFin = finProfile([[1.55, 0], [1.95, 0.48], [2.15, 0.48], [1.95, 0]], 0.05, 0.015, blue);
    tipFin.position.set(s * 0.55, 0.9 + 0.25 + 0.2, -0.2 + 0.05);
    tipFin.rotation.z = s * 0.07;
    // simple winglet box at tip (reads clearly)
    { const _m = mesh(gBox(0.06, 0.5, 0.42), blue, s * 3.72, 1.32, 1.72); _m.rotation.x = -0.22; g.add(_m); }
    // engine nacelles (2 per side)
    for (const ex of [1.15, 2.1]) {
      const eng = new THREE.Group();
      eng.position.set(s * ex, 0.66, -0.15);
      { const _m = mesh(gCyl(0.27, 0.3, 1.25, 16), metalMat(0xd7dce2, 0.28, 0.6), 0, 0, 0); _m.rotation.x = Math.PI / 2; eng.add(_m); }
      eng.add(mesh(gTor(0.27, 0.035, 6, 18), chrome, 0, 0, -0.63));
      { const _m = mesh(gCyl(0.22, 0.22, 0.04, 16), mat(0x12161c, { rough: 0.4, metal: 0.5 }), 0, 0, -0.56); _m.rotation.x = Math.PI / 2; eng.add(_m); }
      { const _m = mesh(gCone(0.16, 0.42, 12), dark, 0, 0, 0.82); _m.rotation.x = Math.PI / 2; eng.add(_m); }
      eng.add(mesh(gBox(0.08, 0.26, 0.7), metalMat(0xd7dce2, 0.3, 0.5), 0, 0.26, 0.1));
      g.add(eng);
    }
    // main landing gear (under wing root)
    for (const wz of [-5.0, -1.0]) {
      const r = wz < -4 ? 0.2 : 0.32;
      g.add(mesh(gCyl(0.05, 0.05, 0.55, 8), chrome, s * (wz < -4 ? 0.28 : 0.6), 0.5, wz));
      for (const dx of [-0.13, 0.13]) {
        const w = makeWheel(r, 0.16);
        w.position.set(s * (wz < -4 ? 0.28 : 0.6) + dx * (wz < -4 ? 0.4 : 1), r, wz);
        g.add(w);
      }
    }
    // wing landing lights
    g.add(lightBar(0.16, 0.08, 0.12, 0xffffff, s * 1.55, 0.86, 0.55, 2.8));
    addGlow(g, 0xffffff, 1.3, s * 1.55, 0.86, 0.62, 0.55);
  }
  // cockpit glass bubble
  const cock = mesh(gSph(0.36, 14), glass);
  cock.position.set(0, 1.24, -6.62);
  cock.scale.set(1.0, 0.5, 1.15);
  cock.rotation.x = 0.32;
  g.add(cock);
  // vertical tail fin (swept, blue) + horizontal stabilizers
  const fin = finProfile([[4.5, 1.5], [6.3, 3.05], [7.0, 3.05], [7.15, 1.55]], 0.1, 0.04, blue);
  g.add(fin);
  g.add(finProfile([[5.0, 1.52], [6.42, 2.78], [6.7, 2.78], [5.9, 1.52]], 0.12, 0.02, mat(0xf2f4f6, { rough: 0.35, metal: 0.3 })));
  for (const s of [-1, 1]) {
    const st = planProfile([[0, 0.5], [1.15, 0.12], [1.15, -0.32], [0, -0.4]], 0.07, 0.025, metalMat(0xe9edf1, 0.3, 0.5));
    st.position.set(s * 0.36, 1.42, 6.42);
    st.scale.x = s;
    g.add(st);
  }
  g.add(mesh(gSph(0.07, 8), mat(0xff3030, { emissive: 0xff2020, ei: 2.4 }), 0, 1.56, 7.56));
  addGlow(g, 0xff4040, 0.8, 0, 1.56, 7.56, 0.6);
  // roof beacon
  g.add(lightBar(0.12, 0.08, 0.12, 0xff3020, 0, 1.84, 0.4, 2.8));
  return {
    obj: g, hw: 1.0, y0: 0.2, y1: 2.45, hl: 7.2, action: 'block',
    update(t) {
      g.position.y = Math.sin(t * 1.8 + v) * 0.06;
      g.rotation.z = Math.sin(t * 1.2 + v) * 0.03;
    },
  };
};

T.propPlane = (v = 0) => {
  const g = new THREE.Group();
  const cols = [0xe8483a, 0x2f8fd0, 0xf2c41d, 0x3fa66b];
  const c = metalMat(cols[v % cols.length], 0.32, 0.35);
  const white = metalMat(0xf4f6f8, 0.35, 0.3);
  const dark = metalMat(0x24282e, 0.55, 0.5);
  const glass = glassMat(0x0a1522, { rough: 0.06, metal: 0.8 });
  // fuselage
  g.add(
    mesh(
      loftGeo(
        [
          { z: -2.25, y: 1.02, rx: 0.34, ry: 0.36 },
          { z: -1.6, y: 1.02, rx: 0.42, ry: 0.44 },
          { z: -0.4, y: 1.02, rx: 0.44, ry: 0.46 },
          { z: 0.9, y: 1.03, rx: 0.36, ry: 0.38 },
          { z: 1.9, y: 1.06, rx: 0.18, ry: 0.2 },
          { z: 2.35, y: 1.08, rx: 0.04, ry: 0.05 },
        ],
        18,
        'z'
      ),
      dmat('panel', cols[v % cols.length], { rough: 0.34, metal: 0.35, ry: 0.5, rx: 1, bumpScale: 0.02 })
    )
  );
  // radial engine cowl
  { const _m = mesh(gCyl(0.42, 0.44, 0.36, 18), white, 0, 1.02, -2.22); _m.rotation.x = Math.PI / 2; g.add(_m); }
  { const _m = mesh(gCyl(0.34, 0.34, 0.08, 18), dark, 0, 1.02, -2.42); _m.rotation.x = Math.PI / 2; g.add(_m); }
  g.add(mesh(gTor(0.38, 0.045, 8, 20), metalMat(0xc8ced6, 0.2, 0.85), 0, 1.02, -2.42));
  // propeller hub
  const hub = new THREE.Group();
  hub.position.set(0, 1.02, -2.52);
  { const _m = mesh(gCone(0.12, 0.3, 12), white, 0, 0, -0.1); _m.rotation.x = -Math.PI / 2; hub.add(_m); }
  const disc = mesh(gCyl(0.95, 0.95, 0.02, 22), mat(0x20242b, { rough: 0.5, trans: true, opacity: 0.22, dw: false }), 0, 0, 0);
  disc.rotation.x = Math.PI / 2;
  hub.add(disc);
  for (let i = 0; i < 3; i++) {
    const bl = mesh(gBox(0.15, 0.82, 0.035), dark, 0, 0.44, 0);
    const h = new THREE.Group();
    h.rotation.z = (i / 3) * Math.PI * 2;
    h.add(bl);
    hub.add(h);
  }
  g.add(hub);
  // high wing (single planform spanning both sides)
  const wingPts = [[-2.55, 0.55], [-0.5, 0.85], [0.5, 0.85], [2.55, 0.55], [2.55, 0.1], [0.9, 0.14], [0.35, -0.02], [-0.35, -0.02], [-0.9, 0.14], [-2.55, 0.1]];
  // build as two mirrored planforms for clean winding
  for (const s of [-1, 1]) {
    const w = planProfile([[0, 0.85], [1.3, 0.78], [2.6, 0.55], [2.6, 0.1], [1.3, 0.16], [0, 0.1]], 0.09, 0.03, white);
    w.position.set(s * 0.02, 1.44, -0.25);
    w.scale.x = s;
    g.add(w);
    // wing struts
    const st = mesh(gBox(0.04, 0.5, 0.08), dark, s * 0.72, 1.16, -0.22);
    st.rotation.z = s * 0.42;
    g.add(st);
    // wingtip light
    g.add(lightBar(0.08, 0.07, 0.12, s < 0 ? 0xff3030 : 0x30ff60, s * 2.6, 1.47, -0.06, 2.4));
  }
  // canopy
  const can = mesh(gSph(0.34, 14), glass);
  can.position.set(0, 1.34, -0.78);
  can.scale.set(1.0, 0.78, 1.55);
  g.add(can);
  g.add(mesh(gBox(0.03, 0.36, 0.08), c, 0, 1.25, -0.86));
  // tail fin + stabilizer
  g.add(finProfile([[1.55, 1.22], [2.05, 1.88], [2.32, 1.88], [2.5, 1.2]], 0.07, 0.025, c));
  g.add(mesh(gBox(1.9, 0.06, 0.5), white, 0, 1.24, 2.18));
  g.add(mesh(gBox(0.06, 0.42, 0.4), c, 0, 1.42, 2.2));
  // landing gear
  for (const s of [-0.62, 0.62]) {
    g.add(mesh(gBox(0.05, 0.44, 0.05), dark, s, 0.66, -1.05));
    const w = makeWheel(0.24, 0.14);
    w.position.set(s, 0.24, -1.05);
    g.add(w);
  }
  g.add(mesh(gBox(0.05, 0.5, 0.05), dark, 0, 0.62, -1.75));
  const nw = makeWheel(0.17, 0.1);
  nw.position.set(0, 0.17, -1.75);
  g.add(nw);
  g.add(lightBar(0.2, 0.1, 0.14, 0xfff6d8, 0, 1.15, -2.32, 2.4));
  addGlow(g, 0xfff2c8, 1.2, 0, 1.05, -2.65, 0.5);
  return {
    obj: g, hw: 0.95, y0: 0.15, y1: 1.95, hl: 2.35, action: 'block',
    update(t, dt) {
      hub.rotation.z += dt * 30;
      g.position.y = Math.sin(t * 2.6 + v) * 0.05;
    },
  };
};

T.balloon = (v = 0) => {
  const g = new THREE.Group();
  const cols = [[0xe8483a, 0xf2c41d], [0x2f8fd0, 0xffffff], [0x8a4bd1, 0xf2c41d], [0x3fa66b, 0xff8a3d]];
  const [c1, c2] = cols[v % cols.length];
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  const envMat = balloonMat(hex(c1), hex(c2));
  const prof = [
    [0.34, 0.95], [0.58, 1.12], [0.84, 1.42], [1.0, 1.86], [1.04, 2.24], [0.94, 2.64], [0.72, 3.0], [0.4, 3.28], [0.04, 3.42],
  ];
  g.add(mesh(gLathe(prof, 22), envMat));
  // bottom mouth ring
  { const _m = mesh(gTor(0.34, 0.05, 8, 18), metalMat(0x6a5a48, 0.6, 0.2), 0, 0.95, 0); _m.rotation.x = Math.PI / 2; g.add(_m); }
  // ropes + burner + flame
  for (const [x, z] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) {
    g.add(mesh(gCyl(0.015, 0.015, 0.62, 5), metalMat(0x2b3038, 0.5, 0.5), x, 0.78, z));
  }
  g.add(mesh(gBox(0.3, 0.14, 0.3), metalMat(0x3a3f48, 0.5, 0.5), 0, 1.05, 0));
  // basket (wicker)
  const wick = dmat('panel', 0x9a6a3a, { rough: 0.85, metal: 0.02, ry: 2, rx: 2, bumpScale: 0.05 });
  g.add(mesh(gBox(0.62, 0.48, 0.62), wick, 0, 0.5, 0));
  g.add(mesh(gBox(0.68, 0.08, 0.68), metalMat(0x5a4632, 0.7, 0.1), 0, 0.74, 0));
  g.add(mesh(gBox(0.68, 0.07, 0.68), metalMat(0x5a4632, 0.7, 0.1), 0, 0.27, 0));
  const flame = uniqueMat(0xffc24a, { emissive: 0xff8a10, ei: 3.2, rough: 0.3, trans: true, opacity: 0.92 });
  const fl = mesh(gCone(0.1, 0.3, 10), flame, 0, 1.08, 0);
  g.add(fl);
  const sp = addGlow(g, 0xffa040, 1.4, 0, 1.08, 0, 0.75);
  for (const sx of [-1, 1]) g.add(lightBar(0.08, 0.08, 0.08, 0xff3020, sx * 0.32, 0.72, -0.3, 2.4));
  g.add(mesh(gCyl(0.02, 0.02, 0.5, 5), metalMat(0x2b3038, 0.5, 0.5), 0, 0.45, 0.34));
  g.add(mesh(gBox(0.3, 0.2, 0.02), mat(0xe8483a, { rough: 0.6 }), 0.15, 0.62, 0.34));
  return {
    obj: g, hw: 0.92, y0: 0.32, y1: 3.3, hl: 0.92, action: 'block',
    update(t) {
      g.position.y = Math.sin(t * 1.6 + v) * 0.08;
      g.rotation.z = Math.sin(t * 1.1 + v) * 0.04;
      flame.emissiveIntensity = 2.6 + Math.sin(t * 21) * 0.8;
      sp.material.opacity = 0.6 + Math.sin(t * 17) * 0.15;
    },
  };
};

function birdMesh(col = 0x3a4250) {
  const b = new THREE.Group();
  const matB = mat(col, { rough: 0.8 });
  const bb = mesh(gSph(0.11, 10), matB);
  bb.scale.set(0.85, 0.8, 1.55);
  b.add(bb);
  const head = mesh(gSph(0.06, 8), matB, 0, 0.04, -0.15);
  b.add(head);
  { const _m = mesh(gCone(0.025, 0.1, 6), mat(0xf2b233), 0, 0.03, -0.24); _m.rotation.x = -Math.PI / 2; b.add(_m); }
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = new THREE.Group();
    const m = mesh(gExtrude([[0, 0.1], [0.2, 0.16], [0.42, 0.02], [0.38, -0.1], [0.16, -0.1], [0, -0.06]], 0.02, 0.005, { bseg: 1, cseg: 2 }), matB);
    m.rotation.x = -Math.PI / 2;
    m.scale.x = sx;
    m.position.z = 0.02;
    w.add(m);
    b.add(w);
    wings.push(w);
  }
  // tail fan
  const tail = mesh(gExtrude([[0, 0.1], [0.16, 0.05], [0.16, -0.05], [0, -0.1]], 0.015, 0, {}), matB);
  tail.rotation.x = -Math.PI / 2;
  tail.rotation.y = -Math.PI / 2;
  tail.position.z = 0.15;
  b.add(tail);
  b.userData.wings = wings;
  return b;
}

T.birdFlock = () => {
  const g = new THREE.Group();
  const birds = [];
  const seed = Math.random();
  for (let i = 0; i < 7; i++) {
    const b = birdMesh(i % 2 ? 0x3a4250 : 0x6a7686);
    b.position.set(-0.72 + (i % 4) * 0.48, 0.6 + ((i * 37 + seed * 90) % 10) * 0.035, -0.5 + Math.floor(i / 4) * 0.8 + (i % 3) * 0.2);
    b.scale.setScalar(0.95 + (i % 3) * 0.12);
    b.rotation.y = (i % 3 - 1) * 0.15;
    g.add(b);
    birds.push(b);
  }
  return {
    obj: g, hw: 0.95, y0: 0.3, y1: 1.02, hl: 0.8, action: 'jump',
    update(t) {
      for (let i = 0; i < birds.length; i++) {
        const w = birds[i].userData.wings;
        const a = Math.sin(t * 14 + i * 1.7) * 0.8;
        w[0].rotation.z = a;
        w[1].rotation.z = -a;
      }
    },
  };
};

T.stormCloud = () => {
  const g = new THREE.Group();
  const cm = uniqueMat(0x2c3348, { rough: 1.0, flat: true });
  const blobs = [[0, 1.9, 0, 0.7], [-0.6, 1.6, 0.1, 0.52], [0.62, 1.7, -0.1, 0.55], [0.1, 1.5, 0.4, 0.5], [-0.2, 2.3, -0.06, 0.5], [0.3, 1.3, -0.3, 0.42], [-0.5, 2.05, -0.1, 0.42], [0.45, 2.35, 0.15, 0.36], [-0.25, 1.25, 0.25, 0.36]];
  for (const [x, y, z, r] of blobs) g.add(mesh(gSph(r, 9), cm, x, y, z));
  // lighter top rim
  const cmTop = uniqueMat(0x4a5670, { rough: 1.0, flat: true });
  for (const [x, y, z, r] of [[-0.2, 2.42, -0.06, 0.4], [0.35, 2.4, 0.1, 0.3], [-0.55, 2.12, -0.12, 0.3]]) g.add(mesh(gSph(r, 8), cmTop, x, y, z));
  const bolt = uniqueMat(0xbfe6ff, { emissive: 0x9fdcff, ei: 0.1, rough: 0.3, trans: true, opacity: 0.9 });
  const b1 = mesh(gBox(0.1, 0.5, 0.1), bolt, 0.05, 1.15, -0.2);
  b1.rotation.z = 0.35;
  g.add(b1);
  const b2 = mesh(gBox(0.09, 0.42, 0.09), bolt, -0.08, 0.85, -0.2);
  b2.rotation.z = -0.4;
  g.add(b2);
  const b3 = mesh(gBox(0.06, 0.3, 0.06), bolt, 0.02, 0.6, -0.2);
  b3.rotation.z = 0.25;
  g.add(b3);
  const lsp = addGlow(g, 0x9fdcff, 2.6, 0, 1.2, -0.2, 0);
  return {
    obj: g, hw: 0.95, y0: 0.35, y1: 3.0, hl: 0.92, action: 'block',
    update(t) {
      const f = Math.max(0, Math.sin(t * 9 + 1.3) * Math.sin(t * 3.1));
      const fl = f > 0.7 ? 1 : 0.05;
      bolt.emissiveIntensity = fl * 4.2;
      lsp.material.opacity = f > 0.7 ? 0.7 : 0;
      g.rotation.y = Math.sin(t * 0.7) * 0.12;
    },
  };
};

function droneMesh(ledColor = 0xff3a3a, accent = 0x35e8ff) {
  const g = new THREE.Group();
  const shell = metalMat(0x2a2e36, 0.38, 0.55);
  const dark = metalMat(0x121418, 0.3, 0.6);
  { const _m = mesh(gSph(0.17, 12), shell, 0, 0.02, 0); _m.scale.set(1.1, 0.55, 1.25); g.add(_m); }
  g.add(mesh(gBox(0.3, 0.08, 0.3), shell, 0, -0.02, 0));
  // gimbal camera
  g.add(mesh(gSph(0.075, 10), dark, 0, -0.11, -0.12));
  { const _m = mesh(gCyl(0.04, 0.04, 0.04, 10), glassMat(0x0a1522), 0, -0.11, -0.19); _m.rotation.x = Math.PI / 2; g.add(_m); }
  const rotors = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const arm = mesh(gBox(0.26, 0.035, 0.05), shell, sx * 0.22, 0.03, sz * 0.16);
    arm.rotation.y = -sx * sz * 0.72;
    g.add(arm);
    g.add(mesh(gCyl(0.035, 0.045, 0.09, 8), dark, sx * 0.31, 0.07, sz * 0.22));
    const r = mesh(gCyl(0.17, 0.17, 0.015, 12), mat(0x9aa3ad, { rough: 0.4, trans: true, opacity: 0.32, dw: false }), sx * 0.31, 0.125, sz * 0.22);
    g.add(r);
    rotors.push(r);
    g.add(mesh(gSph(0.02, 6), mat(ledColor, { emissive: ledColor, ei: 2.6 }), sx * 0.31, 0.125, sz * 0.22));
    // landing skid
    g.add(mesh(gCyl(0.015, 0.015, 0.2, 5), dark, sx * 0.14, -0.1, sz * 0.1));
  }
  g.add(lightBar(0.16, 0.05, 0.05, ledColor, 0, 0.08, -0.14, 3));
  g.add(lightBar(0.08, 0.05, 0.08, accent, 0, -0.04, 0.19, 2.5));
  g.userData.rotors = rotors;
  return g;
}

T.droneSquad = () => {
  const g = new THREE.Group();
  const ds = [];
  for (const [x, z, c] of [[-0.58, -0.15, 0xff3a3a], [0.0, 0.2, 0x35e8ff], [0.58, -0.15, 0xff3a3a]]) {
    const d = droneMesh(c, c === 0xff3a3a ? 0x35e8ff : 0xff3a3a);
    d.position.set(x, 1.58, z);
    g.add(d);
    ds.push(d);
  }
  return {
    obj: g, hw: 1.0, y0: 1.14, y1: 1.98, hl: 0.55, action: 'slide',
    update(t, dt) {
      for (let i = 0; i < ds.length; i++) {
        ds[i].position.y = 1.58 + Math.sin(t * 4 + i * 2) * 0.05;
        ds[i].rotation.y = Math.sin(t * 2 + i) * 0.3;
        const rs = ds[i].userData.rotors;
        for (const r of rs) r.rotation.y += dt * 40;
      }
    },
  };
};

// ============================================================
// SATURN — asteroids, rock wall, ice, satellite debris
// ============================================================
T.asteroid = (v = 0) => {
  const g = new THREE.Group();
  const rockA = dmat('rock', 0x9a8d7e, { rough: 0.95, metal: 0.05, rx: 1.4, ry: 1.4, bumpScale: 0.09 });
  const rockB = dmat('rock', 0x75695c, { rough: 0.95, metal: 0.05, rx: 1.2, ry: 1.2, bumpScale: 0.09 });
  const a = mesh(asteroidGeo(1 + (v % 4), 0.8), rockA, 0, 0.84, 0);
  a.scale.set(1.0, 1.05 + (v % 2) * 0.15, 0.95);
  g.add(a);
  const b = mesh(asteroidGeo(1 + (v % 4), 0.8), rockB, 0.44, 0.46, 0.3);
  b.scale.setScalar(0.4);
  g.add(b);
  const c = mesh(asteroidGeo(2 + (v % 3), 0.8), rockB, -0.46, 0.32, -0.24);
  c.scale.setScalar(0.3);
  g.add(c);
  const d = mesh(asteroidGeo(3 + (v % 2), 0.8), rockA, -0.1, 1.72, 0.1);
  d.scale.setScalar(0.18);
  g.add(d);
  return {
    obj: g, hw: 0.82, y0: 0, y1: 1.66, hl: 0.82, action: 'block',
    update(t, dt) {
      a.rotation.y += dt * 0.7;
      a.rotation.x += dt * 0.4;
      b.rotation.y -= dt * 1.2;
      d.rotation.y += dt * 1.6;
    },
  };
};

T.rockWall = (v = 0) => {
  const g = new THREE.Group();
  const rockA = dmat('rock', 0x9a8e80, { rough: 0.95, metal: 0.05, rx: 1.3, ry: 1.3, bumpScale: 0.09 });
  const rockB = dmat('rock', 0x73685c, { rough: 0.95, metal: 0.05, rx: 1.2, ry: 1.2, bumpScale: 0.09 });
  const mk = (seed, x, y, z, s, m, sx = 1) => {
    const r = mesh(asteroidGeo(seed, 0.8), m, x, y, z);
    r.scale.set(s * sx, s, s);
    r.rotation.set(seed * 0.7, seed * 1.3, seed * 0.4);
    g.add(r);
    return r;
  };
  mk(5 + (v % 3), 0, 0.66, 0, 0.86, rockA, 1.1);
  mk(6 + (v % 3), -0.42, 0.42, 0.12, 0.5, rockB);
  mk(7 + (v % 3), 0.46, 0.5, -0.1, 0.55, rockB);
  mk(8 + (v % 3), 0.05, 1.42, 0.05, 0.68, rockA, 1.1);
  mk(9 + (v % 3), -0.3, 1.1, -0.1, 0.42, rockB);
  mk(10 + (v % 3), 0.1, 1.98, 0, 0.46, rockB);
  mk(11, 0.34, 1.86, 0.1, 0.26, rockA);
  return { obj: g, hw: 0.95, y0: 0, y1: 2.45, hl: 0.68, action: 'block' };
};

T.iceCluster = () => {
  const g = new THREE.Group();
  const iceM = dmat('ice', 0xcfefff, { rough: 0.08, metal: 0.15, trans: true, opacity: 0.9, rx: 1, ry: 1, bumpScale: 0.05, emissive: 0x3fa8ff, ei: 0.35 });
  const iceM2 = dmat('ice', 0xe8f8ff, { rough: 0.08, metal: 0.1, trans: true, opacity: 0.92, rx: 1.2, ry: 1.2, bumpScale: 0.05, emissive: 0x7fc8ff, ei: 0.3 });
  const shards = [[0, 0.45, 0, 0.42, 0.95, 0.42, 0.1], [-0.5, 0.3, 0.1, 0.26, 0.65, 0.26, -0.3], [0.48, 0.34, -0.05, 0.3, 0.72, 0.28, 0.28], [0.15, 0.28, 0.4, 0.24, 0.6, 0.22, 0.08], [-0.2, 0.24, -0.36, 0.22, 0.55, 0.22, -0.1], [0.72, 0.2, 0.28, 0.2, 0.42, 0.2, 0.5]];
  shards.forEach((s, i) => {
    const m = mesh(gOcta(0.5), i % 2 ? iceM2 : iceM);
    m.position.set(s[0], s[1] + 0.05, s[2]);
    m.scale.set(s[3], s[4], s[5]);
    m.rotation.z = s[6];
    g.add(m);
  });
  return { obj: g, hw: 0.95, y0: 0, y1: 0.95, hl: 0.85, action: 'jump' };
};

T.satelliteDebris = () => {
  const g = new THREE.Group();
  const metal = metalMat(0x9aa3ad, 0.4, 0.7);
  const white = metalMat(0xd8dde2, 0.35, 0.5);
  const gold = metalMat(0xd9a742, 0.3, 0.7);
  const bodyC = mesh(gCyl(0.26, 0.26, 1.1, 16), dmat('panel', 0xd8dde2, { rough: 0.35, metal: 0.55, ry: 1.3, rx: 2 }), 0, 1.62, 0);
  bodyC.rotation.z = Math.PI / 2;
  g.add(bodyC);
  for (const sx of [-0.6, 0.6]) { const _m = mesh(gCyl(0.28, 0.28, 0.06, 16), gold, sx, 1.62, 0); _m.rotation.z = Math.PI / 2; g.add(_m); }
  const panelM = dmat('solar', 0xffffff, { rough: 0.22, metal: 0.5, rx: 1, ry: 1, bumpScale: 0.03, emissive: 0x4f8bff, ei: 0.35 });
  for (const sx of [-1, 1]) {
    for (const k of [0, 1]) {
      const p = mesh(gBox(0.54, 0.04, 0.74), panelM, sx * (0.9 + k * 0.56), 1.56 - k * 0.16, 0);
      p.rotation.z = sx * -0.24;
      g.add(p);
      { const _m = mesh(gBox(0.58, 0.05, 0.06), metal, sx * (0.9 + k * 0.56), 1.56 - k * 0.16, 0.37); _m.rotation.z = sx * -0.24; g.add(_m); }
      { const _m = mesh(gBox(0.58, 0.05, 0.06), metal, sx * (0.9 + k * 0.56), 1.56 - k * 0.16, -0.37); _m.rotation.z = sx * -0.24; g.add(_m); }
    }
    g.add(mesh(gBox(0.08, 0.08, 0.1), metal, sx * 0.62, 1.6, 0));
  }
  // antenna dish + whip
  const whip = mesh(gCyl(0.025, 0.025, 0.8, 6), metal, 0.1, 1.2, 0.1);
  whip.rotation.z = 0.2;
  g.add(whip);
  const dish = mesh(gSph(0.26, 12), white, -0.2, 1.2, -0.06);
  dish.scale.set(1, 0.36, 1);
  dish.rotation.x = 0.5;
  g.add(dish);
  g.add(mesh(gCyl(0.02, 0.02, 0.22, 6), metal, -0.2, 1.3, -0.1));
  // thrusters
  for (const sx of [-0.2, 0.2]) { const _m = mesh(gCone(0.06, 0.14, 8), metal, sx, 1.9, 0.12); _m.rotation.x = 0.6; g.add(_m); }
  g.add(lightBar(0.1, 0.1, 0.1, 0xff4040, 0.35, 1.7, 0, 3));
  addGlow(g, 0xff4040, 0.8, 0.35, 1.7, 0, 0.6);
  g.add(lightBar(0.08, 0.08, 0.08, 0x40ff80, -0.35, 1.66, 0, 2.4));
  return {
    obj: g, hw: 1.06, y0: 1.15, y1: 2.15, hl: 0.48, action: 'slide',
    update(t) {
      g.rotation.z = Math.sin(t * 1.3) * 0.05;
    },
  };
};

// ============================================================
// CYBER NIGHT BRIDGE
// ============================================================
T.nightTruck = (v = 0) => {
  const neon = v % 2 ? 0xff3fd0 : 0x35e8ff;
  const { g } = buildTruck({ cab: 0x262d48, trailer: 0x1b2030, neon });
  // darkened windows glow + roof light bar
  g.add(lightBar(1.6, 0.08, 0.06, 0xff2a3a, 0, 2.9, 4.2, 3));
  return { obj: g, hw: 1.04, y0: 0, y1: 3.1, hl: 4.4, action: 'block' };
};

T.neonCar = (v = 0) => {
  const dark = [0x1a1e2c, 0x2a1f4a, 0x14263a, 0x3a1a2a][v % 4];
  const neon = [0x35e8ff, 0xff3fd0, 0xffe14a, 0x7fff8a][v % 4];
  const g = makeCar(dark, { neon, glows: true, rough: 0.2, metal: 0.7 });
  return { obj: g, hw: 0.95, y0: 0, y1: 1.44, hl: 2.15, action: 'block' };
};

T.van = (v = 0) => {
  const neon = v % 2 ? 0xff3fd0 : 0x35e8ff;
  const g = new THREE.Group();
  const paint = metalMat(0x222a44, 0.28, 0.62);
  const glass = glassMat(0x081018, { rough: 0.05, metal: 0.8 });
  const sil = [[-2.2, 0.36], [-2.26, 1.1], [-2.05, 1.86], [-1.6, 2.0], [2.1, 2.02], [2.28, 1.7], [2.3, 0.36]];
  g.add(sideProfile(sil, 1.86, 0.08, paint));
  // windshield + side windows
  const ws = mesh(gBox(1.6, 0.05, 0.42), glass, 0, 1.56, -2.02);
  ws.rotation.x = -0.42;
  g.add(ws);
  for (const s of [-1, 1]) {
    g.add(mesh(gBox(0.04, 0.44, 0.95), glass, s * 0.94, 1.52, -1.42));
    g.add(mesh(gBox(0.04, 0.42, 1.1), glass, s * 0.94, 1.55, -0.2));
    // neon strips
    g.add(lightBar(0.05, 0.1, 4.1, neon, s * 0.955, 0.66, 0.05, 2.8));
    g.add(lightBar(0.05, 0.05, 4.1, neon, s * 0.955, 1.94, 0.05, 2.4));
    g.add(lightBar(0.36, 0.14, 0.06, 0xff2424, s * 0.66, 0.94, 2.31, 3));
    addGlow(g, 0xff3030, 0.9, s * 0.66, 0.94, 2.4, 0.5);
    g.add(lightBar(0.3, 0.12, 0.05, 0xfff0c8, s * 0.62, 0.84, -2.27, 2.2));
    for (const wz of [-1.35, 1.4]) {
      const w = makeWheel(0.34, 0.24);
      w.position.set(s * 0.82, 0.34, wz);
      g.add(w);
      const arch = mesh(gTor(0.36, 0.04, 6, 14, Math.PI), metalMat(0x161a26, 0.6, 0.3));
      arch.rotation.y = Math.PI / 2;
      arch.position.set(s * 0.92, 0.35, wz);
      g.add(arch);
    }
  }
  g.add(mesh(gBox(1.88, 0.26, 4.4), metalMat(0x161a26, 0.6, 0.3), 0, 0.38, 0));
  g.add(lightBar(1.4, 0.08, 0.06, neon, 0, 1.98, 2.3, 3));
  g.add(mesh(gBox(1.6, 0.05, 3.8), mat(neon, { emissive: neon, ei: 1.8, rough: 0.4 }), 0, 0.14, 0));
  g.add(mesh(gBox(0.34, 0.1, 0.03), mat(0xf2f4f6, { rough: 0.4 }), 0, 0.62, 2.33));
  return { obj: g, hw: 0.96, y0: 0, y1: 2.0, hl: 2.3, action: 'block' };
};

T.laserGate = () => {
  const g = new THREE.Group();
  const post = metalMat(0x2c3350, 0.3, 0.7);
  for (const sx of [-0.98, 0.98]) {
    g.add(mesh(gBox(0.16, 0.86, 0.22), post, sx, 0.43, 0));
    g.add(mesh(gBox(0.22, 0.1, 0.3), metalMat(0x1b2036, 0.4, 0.6), sx, 0.05, 0));
    g.add(lightBar(0.06, 0.62, 0.05, 0xff3fd0, sx * 0.89, 0.46, 0.09, 3));
    g.add(lightBar(0.08, 0.08, 0.08, 0x35e8ff, sx * 0.98, 0.9, 0, 3));
  }
  const beam = uniqueMat(0xff3fd0, { emissive: 0xff3fd0, ei: 3, rough: 0.3, trans: true, opacity: 0.9 });
  g.add(mesh(gBox(1.86, 0.07, 0.07), beam, 0, 0.8, 0));
  g.add(mesh(gBox(1.86, 0.045, 0.045), beam, 0, 0.42, 0));
  g.add(mesh(gBox(1.86, 0.03, 0.03), beam, 0, 0.22, 0));
  const sp = addGlow(g, 0xff5fe0, 1.8, 0, 0.8, 0, 0.7);
  return {
    obj: g, hw: 0.96, y0: 0, y1: 0.86, hl: 0.22, action: 'jump',
    update(t) {
      const f = 2.2 + Math.sin(t * 16) * 1.2;
      beam.emissiveIntensity = f + 1.2;
      sp.material.opacity = 0.5 + Math.sin(t * 16) * 0.2;
    },
  };
};

T.holoSign = (v = 0) => {
  const g = new THREE.Group();
  const col = v % 2 ? 0x35e8ff : 0xff3fd0;
  const m = uniqueMat(col, { emissive: col, ei: 1.8, rough: 0.3, trans: true, opacity: 0.72 });
  const frame = metalMat(0x2c3350, 0.3, 0.7);
  const panelTex = customTex('holo' + (v % 2), (g2, gb2, W, H, R) => {
    g2.fillStyle = 'rgba(10,14,30,0.9)';
    g2.fillRect(0, 0, W, H);
    g2.strokeStyle = v % 2 ? '#35e8ff' : '#ff3fd0';
    g2.lineWidth = 6;
    g2.strokeRect(8, 8, W - 16, H - 16);
    g2.fillStyle = v % 2 ? '#9ff2ff' : '#ff9ae8';
    g2.font = '900 76px "Arial Black", system-ui, sans-serif';
    g2.textAlign = 'center';
    g2.textBaseline = 'middle';
    g2.fillText(v % 2 ? 'NEO' : '未来', W / 2, H * 0.42);
    g2.font = '700 34px system-ui, sans-serif';
    g2.fillText(v % 2 ? 'TOKYO 2088' : 'HYPER LINE', W / 2, H * 0.72);
    for (let y = 0; y < H; y += 6) {
      g2.fillStyle = 'rgba(0,0,0,0.22)';
      g2.fillRect(0, y, W, 2);
    }
  }, 256, 128);
  const holoMap = panelTex.map.clone();
  holoMap.needsUpdate = true;
  const holoMat = new THREE.MeshStandardMaterial({ map: holoMap, emissive: 0xffffff, emissiveMap: holoMap, emissiveIntensity: 2.0, transparent: true, opacity: 0.9, roughness: 0.3, metalness: 0.2 });
  // sign faces both ways
  g.add(mesh(gBox(1.86, 0.94, 0.04), holoMat, 0, 1.78, 0.02));
  g.add(mesh(gBox(1.9, 0.05, 0.12), frame, 0, 2.3, 0));
  g.add(mesh(gBox(1.9, 0.05, 0.12), frame, 0, 1.26, 0));
  for (const sx of [-1, 1]) g.add(mesh(gBox(0.08, 2.5, 0.08), frame, sx * 1.0, 1.25, 0));
  // emitter strips
  g.add(lightBar(1.7, 0.04, 0.06, col, 0, 2.34, 0, 3));
  g.add(lightBar(1.7, 0.04, 0.06, col, 0, 1.22, 0, 3));
  const sp = addGlow(g, col, 2.4, 0, 1.78, 0, 0.55);
  return {
    obj: g, hw: 1.02, y0: 1.15, y1: 2.36, hl: 0.3, action: 'slide',
    update(t) {
      holoMat.opacity = 0.78 + Math.sin(t * 23) * 0.1 + (Math.sin(t * 3.7) > 0.96 ? -0.35 : 0);
      sp.material.opacity = 0.45 + Math.sin(t * 23) * 0.1;
    },
  };
};

T.drone = () => {
  const g = new THREE.Group();
  const d = droneMesh(0xff3fd0, 0x35e8ff);
  d.scale.setScalar(1.6);
  d.position.set(0, 1.56, 0);
  g.add(d);
  const sp = addGlow(g, 0xff5fe0, 1.6, 0, 1.62, 0, 0.6);
  const cone = mesh(gCone(0.45, 0.6, 12), uniqueMat(0xff3fd0, { emissive: 0xff3fd0, ei: 0.9, trans: true, opacity: 0.16, rough: 0.5 }), 0, 1.28, 0);
  cone.rotation.x = Math.PI;
  g.add(cone);
  return {
    obj: g, hw: 0.94, y0: 1.14, y1: 2.0, hl: 0.5, action: 'slide',
    update(t, dt) {
      d.position.y = 1.56 + Math.sin(t * 3.2) * 0.07;
      d.rotation.y = Math.sin(t * 1.4) * 0.5;
      for (const r of d.userData.rotors) r.rotation.y += dt * 42;
    },
  };
};

// ============================================================
// ALPINE — snowcat, boulder, ice pillar, snow drift, icicle arch, gondola
// ============================================================
T.snowcat = (v = 0) => {
  const g = new THREE.Group();
  const red = metalMat(0xd2452a, 0.42, 0.3);
  const white = metalMat(0xe9edf2, 0.4, 0.25);
  const dark = metalMat(0x1a1c20, 0.8, 0.15);
  const glass = glassMat(0x0c141d, { rough: 0.08, metal: 0.7 });
  // cab body silhouette
  const sil = [[-2.3, 0.72], [-2.34, 1.5], [-2.1, 1.72], [-1.7, 2.36], [-1.45, 2.46], [1.1, 2.46], [1.2, 0.72]];
  g.add(sideProfile(sil, 1.96, 0.08, red));
  // rear cargo bed
  g.add(mesh(gBox(2.0, 0.95, 1.5), red, 0, 1.22, 1.85));
  g.add(mesh(gBox(2.04, 0.08, 1.54), dark, 0, 1.72, 1.85));
  // windshield + windows
  const ws = mesh(gBox(1.72, 0.06, 0.78), glass, 0, 2.06, -1.9);
  ws.rotation.x = -0.44;
  g.add(ws);
  for (const s of [-1, 1]) {
    g.add(mesh(gBox(0.04, 0.56, 0.86), glass, s * 1.0, 2.04, -1.12));
    g.add(mesh(gBox(0.04, 0.5, 0.82), glass, s * 1.0, 2.04, -0.14));
    g.add(lightBar(0.3, 0.15, 0.06, 0xfff0c8, s * 0.64, 1.62, -2.36, 2.2));
    addGlow(g, 0xfff0c8, 1.3, s * 0.64, 1.62, -2.48, 0.5);
    g.add(lightBar(0.28, 0.13, 0.06, 0xff3020, s * 0.66, 1.28, 2.6, 2.6));
    // mirrors
    g.add(mesh(gBox(0.3, 0.04, 0.04), dark, s * 1.12, 2.24, -1.86));
    g.add(mesh(gBox(0.09, 0.28, 0.14), dark, s * 1.26, 2.1, -1.86));
  }
  // roof snow + beacon + rack
  { const _m = mesh(gSph(0.55, 10), mat(0xf4f9ff, { rough: 0.85 }), 0, 2.62, -0.3); _m.scale.set(1.3, 0.22, 2.0); g.add(_m); }
  g.add(mesh(gBox(1.5, 0.06, 1.0), dark, 0, 2.54, 1.2));
  g.add(lightBar(0.2, 0.16, 0.2, 0xffa020, 0, 2.72, -1.25, 3));
  const beaconGlow = addGlow(g, 0xffa020, 1.3, 0, 2.72, -1.25, 0.5);
  // front blade (curved plate) + arms
  const blade = finProfile([[-2.86, 0.16], [-2.96, 0.68], [-2.72, 1.06], [-2.6, 1.06], [-2.78, 0.66], [-2.7, 0.16]], 2.3, 0.04, metalMat(0xf2c41d, 0.45, 0.3));
  g.add(blade);
  for (const s of [-0.75, 0.75]) g.add(mesh(gBox(0.12, 0.3, 0.65), dark, s, 0.82, -2.5));
  g.add(mesh(gBox(0.12, 0.5, 0.28), dark, 0, 0.72, -2.7));
  // roof light bar markers
  for (const s of [-0.6, 0, 0.6]) g.add(lightBar(0.14, 0.06, 0.1, 0xffa020, s, 2.52, -1.7, 2.2));
  // tracks (rubber tread texture) + road wheels
  const tread = dmat('rubber', 0xffffff, { rough: 0.85, metal: 0.1, rx: 1, ry: 4, bumpScale: 0.07, color: 0x3a3d42 });
  for (const s of [-1, 1]) {
    g.add(mesh(gBox(0.42, 0.66, 4.4), tread, s * 0.98, 0.42, 0.1));
    for (let i = 0; i < 5; i++) {
      const w = makeWheel(0.2, 0.44);
      w.position.set(s * 0.98, 0.34, -1.6 + i * 0.85);
      g.add(w);
    }
  }
  return {
    obj: g, hw: 1.02, y0: 0, y1: 2.62, hl: 2.7, action: 'block',
    update(t) {
      beaconGlow.material.opacity = 0.25 + Math.max(0, Math.sin(t * 6)) * 0.65;
    },
  };
};

T.boulder = (v = 0) => {
  const g = new THREE.Group();
  const rock = dmat('rock', 0x928779, { rough: 0.95, metal: 0.05, rx: 1.4, ry: 1.4, bumpScale: 0.1 });
  const snow = mat(0xf2f6fb, { rough: 0.8 });
  const snowTex = dmat('rock', 0xf4f8fc, { rough: 0.88, metal: 0.02, rx: 1.5, ry: 1.5, bumpScale: 0.04 });
  const r = mesh(asteroidGeo(21 + (v % 3), 0.8), rock, 0, 0.78, 0);
  r.scale.set(1.04, 0.98, 1.0);
  g.add(r);
  const cap = mesh(gSph(0.64, 16), snowTex, 0, 1.26, 0.02);
  cap.scale.set(1.06, 0.4, 1.04);
  g.add(cap);
  const c1 = mesh(gSph(0.22, 10), snow, 0.56, 0.54, 0.4);
  g.add(c1);
  const c2 = mesh(gSph(0.16, 10), snow, -0.55, 0.5, -0.3);
  g.add(c2);
  // icicles on the rim
  for (let i = 0; i < 5; i++) {
    const a = -0.4 + i * 0.5;
    const ic = mesh(gCone(0.05, 0.24, 6), dmat('ice', 0xcfefff, { trans: true, opacity: 0.9, rough: 0.08, metal: 0.1 }));
    ic.position.set(Math.cos(a) * 0.72, 1.2, Math.sin(a) * 0.66);
    ic.rotation.x = Math.PI;
    g.add(ic);
  }
  return {
    obj: g, hw: 0.86, y0: 0, y1: 1.68, hl: 0.86, action: 'block',
    update(t, dt) {
      r.rotation.x += dt * 1.6;
      r.rotation.z += dt * 0.3;
    },
  };
};

T.icePillar = (v = 0) => {
  const g = new THREE.Group();
  const iceM = dmat('ice', 0xcfefff, { rough: 0.06, metal: 0.15, trans: true, opacity: 0.92, bumpScale: 0.05, emissive: 0x5fb8ff, ei: 0.25, rx: 1.3, ry: 1.8 });
  const iceM2 = dmat('ice', 0xe8f8ff, { rough: 0.06, metal: 0.1, trans: true, opacity: 0.94, bumpScale: 0.05, emissive: 0x8fd0ff, ei: 0.22, rx: 1.1, ry: 1.6 });
  const cols = [[0, 1.15, 0, 0.62, 2.5, 0.55, 0.05], [-0.5, 0.72, 0.15, 0.32, 1.5, 0.32, -0.25], [0.48, 0.82, -0.12, 0.36, 1.75, 0.34, 0.28], [0.15, 0.45, 0.45, 0.28, 1.0, 0.28, 0.1]];
  cols.forEach((s, i) => {
    const m = mesh(gOcta(0.5), i % 2 ? iceM2 : iceM);
    m.position.set(s[0], s[1], s[2]);
    m.scale.set(s[3], s[4], s[5]);
    m.rotation.z = s[6];
    m.rotation.y = i * 0.7;
    g.add(m);
  });
  const snow = mesh(gSph(0.62, 12), mat(0xf4f8fc, { rough: 0.88 }), 0, 0.14, 0);
  snow.scale.set(1.12, 0.34, 1.02);
  g.add(snow);
  return { obj: g, hw: 0.84, y0: 0, y1: 2.65, hl: 0.62, action: 'block' };
};

T.snowDrift = (v = 0) => {
  const g = new THREE.Group();
  const snow = mat(0xf3f7fc, { rough: 0.86 });
  const shade = mat(0xd6e4f2, { rough: 0.9 });
  const m = mesh(gSph(1, 16), snow, 0, 0.0, 0);
  m.scale.set(0.96, 0.86, 1.05);
  g.add(m);
  const m2 = mesh(gSph(0.42, 12), shade, -0.4, 0.5, -0.2);
  m2.scale.set(1.1, 0.6, 1.0);
  g.add(m2);
  const m3 = mesh(gSph(0.34, 12), snow, 0.45, 0.42, 0.25);
  m3.scale.set(1.1, 0.7, 1.0);
  g.add(m3);
  const ski = mesh(gBox(0.1, 0.05, 0.9), mat(0xe8483a, { rough: 0.4 }), 0.2, 0.84, 0);
  ski.rotation.z = 0.3;
  g.add(ski);
  const ski2 = mesh(gBox(0.1, 0.05, 0.9), mat(0xf2c41d, { rough: 0.4 }), 0.32, 0.82, 0.1);
  ski2.rotation.z = 0.42;
  g.add(ski2);
  // ski pole
  { const _m = mesh(gCyl(0.018, 0.018, 0.9, 6), metalMat(0x9aa3ad, 0.4, 0.6), -0.3, 0.86, 0.1); _m.rotation.z = 0.35; g.add(_m); }
  g.add(lightBar(0.2, 0.04, 0.2, 0xffa020, 0.44, 0.86, -0.1, 1.8));
  return { obj: g, hw: 0.95, y0: 0, y1: 0.86, hl: 1.02, action: 'jump' };
};

T.icicleArch = () => {
  const g = new THREE.Group();
  const ice = dmat('ice', 0xcfefff, { rough: 0.05, metal: 0.1, trans: true, opacity: 0.92, bumpScale: 0.05, emissive: 0x5fb8ff, ei: 0.3, rx: 1.2, ry: 1.6 });
  const stone = dmat('rock', 0x8f97a2, { rough: 0.85, metal: 0.05, rx: 1.2, ry: 1.6, bumpScale: 0.06 });
  const snow = mat(0xf4f8fc, { rough: 0.9 });
  for (const sx of [-1.06, 1.06]) {
    g.add(mesh(gBox(0.22, 2.5, 0.26), stone, sx, 1.25, 0));
    g.add(mesh(gSph(0.3, 10), snow, sx, 2.46, 0));
    g.add(mesh(gBox(0.34, 0.14, 0.38), stone, sx, 0.07, 0));
  }
  g.add(mesh(gBox(2.36, 0.32, 0.36), stone, 0, 2.14, 0));
  g.add(mesh(gBox(2.36, 0.1, 0.4), snow, 0, 2.33, 0));
  const n = 11;
  for (let i = 0; i < n; i++) {
    const x = -0.95 + (i / (n - 1)) * 1.9;
    const h = 0.48 + ((i * 53) % 10) * 0.055;
    const c = mesh(gCone(0.09, h, 8), ice, x, 1.98 - h / 2, (i % 3 - 1) * 0.06);
    c.rotation.x = Math.PI;
    g.add(c);
  }
  g.add(mesh(gBox(2.04, 0.09, 0.44), ice, 0, 2.0, 0));
  return { obj: g, hw: 1.06, y0: 1.14, y1: 2.55, hl: 0.36, action: 'slide' };
};

T.gondola = () => {
  const g = new THREE.Group();
  const metal = metalMat(0x9aa3ad, 0.4, 0.65);
  const cabin = metalMat(0xd23b3b, 0.38, 0.25);
  const glass = glassMat(0x0c141d, { rough: 0.08, metal: 0.7 });
  const snow = mat(0xf4f8fc, { rough: 0.9 });
  // cable + grip
  g.add(mesh(gBox(3.2, 0.05, 0.05), metal, 0, 2.66, 0));
  g.add(mesh(gBox(0.36, 0.26, 0.3), metal, 0, 2.52, 0));
  g.add(mesh(gBox(0.07, 0.42, 0.07), metal, 0, 2.22, 0));
  // hanger arm
  g.add(mesh(gBox(0.08, 0.5, 0.5), metal, 0, 1.98, 0));
  // cabin (rounded) with windows
  g.add(
    mesh(
      loftGeo(
        [
          { z: 0.46, y: 1.62, rx: 0.42, ry: 0.5 },
          { z: 0.32, y: 1.62, rx: 0.52, ry: 0.56 },
          { z: -0.32, y: 1.62, rx: 0.52, ry: 0.56 },
          { z: -0.46, y: 1.62, rx: 0.42, ry: 0.5 },
        ],
        16,
        'z'
      ),
      cabin
    )
  );
  // window band both sides + front/back
  const wbG = windowBandMat('gondola', { cols: 3, rows: 1, frame: '#c23a30', glass: '#132434', lit: '#ffe4a0', ei: 0.9 });
  for (const s of [-1, 1]) g.add(mesh(gBox(0.04, 0.36, 1.06), wbG, s * 0.53, 1.74, 0));
  for (const sz of [-1, 1]) g.add(mesh(gBox(0.76, 0.36, 0.04), glass, 0, 1.74, sz * 0.51));
  // roof snow + floor + bumper
  { const _m = mesh(gSph(0.5, 10), snow, 0, 2.16, 0); _m.scale.set(1.02, 0.18, 1.0); g.add(_m); }
  g.add(mesh(gBox(1.02, 0.08, 0.92), metalMat(0x2a2e36, 0.5, 0.4), 0, 1.07, 0));
  g.add(mesh(gBox(1.06, 0.07, 0.96), metalMat(0x2a2e36, 0.5, 0.4), 0, 1.16, 0));
  for (const sx of [-0.3, 0.3]) g.add(lightBar(0.12, 0.12, 0.04, 0xfff0c0, sx, 1.34, 0.46, 1.8));
  g.add(lightBar(0.1, 0.1, 0.1, 0xff3030, 0, 2.8, 0, 2.6));
  addGlow(g, 0xff3030, 0.7, 0, 2.8, 0, 0.5);
  return {
    obj: g, hw: 1.02, y0: 1.15, y1: 2.62, hl: 0.45, action: 'slide',
    update(t) {
      g.rotation.z = Math.sin(t * 1.8) * 0.06;
      g.position.x = Math.sin(t * 1.2) * 0.05;
    },
  };
};

// ============================================================
// KITS
// ============================================================
export const KITS = {
  highway: { blockers: ['car', 'truck', 'bus'], jumpers: ['cones', 'barrier'], sliders: ['lowSign'], mover: 'car' },
  shinkansen: { blockers: ['shinkansen', 'trolley', 'signalPole'], jumpers: ['gate'], sliders: ['catenaryArch'], mover: null },
  ocean: { blockers: ['containerShip', 'cruiser', 'buoy'], jumpers: ['driftLog', 'mineFloat'], sliders: ['crane'], mover: 'cruiser', ramps: ['waveRamp'] },
  skyway: { blockers: ['airliner', 'propPlane', 'balloon', 'stormCloud'], jumpers: ['birdFlock'], sliders: ['droneSquad'], mover: null },
  cyber: { blockers: ['nightTruck', 'neonCar', 'van'], jumpers: ['laserGate'], sliders: ['holoSign', 'drone'], mover: 'neonCar' },
  alpine: { blockers: ['snowcat', 'boulder', 'icePillar'], jumpers: ['snowDrift'], sliders: ['icicleArch', 'gondola'], mover: null },
  saturn: { blockers: ['asteroid', 'rockWall'], jumpers: ['iceCluster'], sliders: ['satelliteDebris'], mover: null },
};

let variantCounter = 0;
export function createObstacle(type, variant) {
  const f = T[type];
  if (!f) throw new Error('unknown obstacle ' + type);
  const v = variant === undefined ? variantCounter++ : variant;
  const res = f(v);
  res.type = type;
  res.variant = v;
  res.obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
    }
  });
  return res;
}

// ============================================================
// PICKUPS
// ============================================================
const PICK = {};
PICK.coin = () => {
  const g = new THREE.Group();
  const gold = metalMat(0xffd34d, 0.22, 0.8);
  const gold2 = metalMat(0xffe98a, 0.2, 0.85);
  const c = mesh(gCyl(0.32, 0.32, 0.08, 24), gold);
  c.rotation.x = Math.PI / 2;
  g.add(c);
  const ring = mesh(gTor(0.32, 0.055, 8, 24), gold2);
  g.add(ring);
  const ring2 = mesh(gTor(0.2, 0.022, 6, 20), mat(0xfff2b0, { emissive: 0xffc400, ei: 0.9, rough: 0.25, metal: 0.7 }));
  ring2.position.z = -0.015;
  g.add(ring2);
  const star = mesh(gOcta(0.14), gold2, 0, 0, -0.05);
  star.scale.set(1, 1, 0.35);
  g.add(star);
  addGlow(g, 0xffd050, 0.9, 0, 0, 0, 0.35);
  return {
    obj: g, hw: 0.6, hl: 0.7,
    update(t) {
      g.rotation.y = t * 4.2;
    },
  };
};
PICK.shield = () => {
  const g = new THREE.Group();
  const c = uniqueMat(0x4fc3ff, { emissive: 0x2fa8ff, ei: 1.2, rough: 0.1, metal: 0.2, trans: true, opacity: 0.85 });
  g.add(mesh(gOcta(0.36), c));
  const ring = mesh(gTor(0.5, 0.045, 8, 22), mat(0x9fe6ff, { emissive: 0x5fd0ff, ei: 1.8, rough: 0.3 }));
  g.add(ring);
  g.add(glowSprite(0x5fc8ff, 1.9));
  return {
    obj: g, hw: 0.7, hl: 0.8,
    update(t) {
      g.rotation.y = t * 2.6;
      ring.rotation.x = t * 1.4;
      ring.rotation.y = t * 0.8;
    },
  };
};
PICK.boost = () => {
  const g = new THREE.Group();
  const m = uniqueMat(0xff8a1f, { emissive: 0xff6a00, ei: 1.6, rough: 0.2, metal: 0.2 });
  const m2 = uniqueMat(0xffe14a, { emissive: 0xffc400, ei: 1.4, rough: 0.2, metal: 0.2 });
  const top = mesh(gCone(0.2, 0.42, 6), m, 0, 0.2, 0);
  const bot = mesh(gCone(0.2, 0.42, 6), m2, 0, -0.2, 0);
  bot.rotation.x = Math.PI;
  g.add(top, bot);
  g.add(mesh(gTor(0.42, 0.04, 6, 20), m2));
  g.add(glowSprite(0xffa030, 2.1));
  return {
    obj: g, hw: 0.7, hl: 0.8,
    update(t) {
      g.rotation.y = t * 3.4;
      const s = 1 + Math.sin(t * 7) * 0.08;
      g.scale.setScalar(s);
    },
  };
};
PICK.magnet = () => {
  const g = new THREE.Group();
  const red = mat(0xe83a3a, { rough: 0.35, metal: 0.4, emissive: 0x801010, ei: 0.5 });
  const blue = mat(0x3a7fe8, { rough: 0.35, metal: 0.4, emissive: 0x102a80, ei: 0.5 });
  const arc = mesh(gTor(0.3, 0.1, 8, 18, Math.PI), red);
  g.add(arc);
  for (const sx of [-1, 1]) g.add(mesh(gBox(0.2, 0.2, 0.2), blue, sx * 0.3, -0.1, 0));
  g.add(glowSprite(0xff5a5a, 1.8));
  return {
    obj: g, hw: 0.7, hl: 0.8,
    update(t) {
      g.rotation.y = t * 3;
      g.rotation.z = Math.sin(t * 2) * 0.2;
    },
  };
};
PICK.gate = () => {
  const g = new THREE.Group();
  const pu = uniqueMat(0xb07bff, { emissive: 0x8a4bff, ei: 2.2, rough: 0.25, metal: 0.3 });
  const cy = uniqueMat(0x8ff3ff, { emissive: 0x4fd8ff, ei: 2.2, rough: 0.25, metal: 0.3 });
  const outer = mesh(gTor(0.95, 0.085, 10, 32), pu);
  g.add(outer);
  const inner = mesh(gTor(0.72, 0.045, 8, 28), cy);
  g.add(inner);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const m = mesh(gBox(0.18, 0.06, 0.08), cy, Math.cos(a) * 0.84, Math.sin(a) * 0.84, 0);
    m.rotation.z = a;
    g.add(m);
  }
  g.add(glowSprite(0xa070ff, 3.2));
  return {
    obj: g, hw: 1.0, hl: 0.6,
    update(t) {
      outer.rotation.z = t * 1.2;
      inner.rotation.z = -t * 2.2;
      g.scale.setScalar(1 + Math.sin(t * 5) * 0.05);
    },
  };
};
export function createPickup(type) {
  const res = PICK[type]();
  res.type = type;
  return res;
}
