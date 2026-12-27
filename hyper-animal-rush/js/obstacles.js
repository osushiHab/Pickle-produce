// Obstacle & pickup factories for all 7 stages (procedural low-poly PBR models)
import { THREE, gBox, gCyl, gSph, gCone, gCap, gTor, gOcta, mat, bmat, mesh, grp, at, pick, clamp } from './util.js';
import { getSignMat, getGlowTex } from './textures.js';

// ---------------- shared helpers ----------------
function wheel(x, y, z, r = 0.3, w = 0.22) {
  const m = mesh(gCyl(r, r, w, 14), mat(0x15161a, { rough: 0.75 }));
  m.rotation.z = Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}
function lightBar(w, h, d, color, x, y, z, ei = 2.6) {
  return mesh(gBox(w, h, d), mat(color, { emissive: color, ei, rough: 0.4 }), x, y, z);
}
function glowSprite(color, size) {
  const m = new THREE.SpriteMaterial({ map: getGlowTex(), color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  return s;
}
function stripes(w, h, d, cols = [0xf2c41d, 0x1a1a1a]) {
  // hazard striped board along local X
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

const AG = new Map();
function asteroidGeo(seed, r = 0.8) {
  const k = seed + '_' + r;
  let g = AG.get(k);
  if (g) return g;
  g = new THREE.IcosahedronGeometry(r, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const n = 0.76 + 0.46 * Math.abs(Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 + seed * 1.3) + Math.sin(z * 3.3 + seed * 0.7) * 0.5);
    pos.setXYZ(i, x * n, y * n, z * n);
  }
  g.computeVertexNormals();
  AG.set(k, g);
  return g;
}

const T = {};

// ================= HIGHWAY =================
const CAR_COLORS = [0xd23b3b, 0x2f6fd0, 0x3fa66b, 0xe8e8ea, 0xe3a41d, 0x7b4bd6, 0x2b2f38];
function makeCar(col) {
  const paint = mat(col, { rough: 0.32, metal: 0.55 });
  const glass = mat(0x0e1620, { rough: 0.1, metal: 0.7 });
  const g = new THREE.Group();
  g.add(mesh(gBox(1.82, 0.5, 4.2), paint, 0, 0.62, 0));
  g.add(mesh(gBox(1.86, 0.24, 4.0), mat(0x181a1f, { rough: 0.7 }), 0, 0.32, 0));
  g.add(mesh(gBox(1.58, 0.5, 2.15), glass, 0, 1.08, 0.1));
  g.add(mesh(gBox(1.64, 0.1, 2.25), paint, 0, 1.36, 0.1));
  g.add(mesh(gBox(0.06, 0.5, 0.1), paint, -0.8, 1.08, 0.1));
  g.add(mesh(gBox(0.06, 0.5, 0.1), paint, 0.8, 1.08, 0.1));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(wheel(sx * 0.86, 0.3, sz * 1.35, 0.3, 0.22));
  for (const sx of [-1, 1]) g.add(lightBar(0.42, 0.13, 0.06, 0xff2a2a, sx * 0.58, 0.72, 2.11, 3.2));
  for (const sx of [-1, 1]) g.add(lightBar(0.36, 0.12, 0.05, 0xfff4d0, sx * 0.58, 0.7, -2.11, 1.6));
  g.add(mesh(gBox(1.8, 0.16, 0.12), mat(0x202228, { rough: 0.6 }), 0, 0.42, 2.12));
  return g;
}
T.car = (v = 0) => ({ obj: makeCar(CAR_COLORS[v % CAR_COLORS.length]), hw: 0.95, y0: 0, y1: 1.42, hl: 2.15, action: 'block' });

T.truck = (v = 0) => {
  const g = new THREE.Group();
  const trailCols = [0xe9ecef, 0x2f6fd0, 0xd23b3b, 0x3fa66b, 0xf0b323];
  const cabCols = [0x2f6fd0, 0xd23b3b, 0xe9ecef, 0x2b2f38, 0x3fa66b];
  g.add(mesh(gBox(2.1, 2.35, 6.0), mat(trailCols[v % trailCols.length], { rough: 0.5, metal: 0.25 }), 0, 1.85, 1.1));
  g.add(mesh(gBox(2.12, 0.25, 6.02), mat(0xc8ccd2, { rough: 0.4, metal: 0.4 }), 0, 3.15, 1.1));
  g.add(mesh(gBox(2.0, 1.7, 1.9), mat(cabCols[v % cabCols.length], { rough: 0.35, metal: 0.5 }), 0, 1.35, -3.15));
  g.add(mesh(gBox(1.82, 0.62, 0.08), mat(0x0e1620, { rough: 0.1, metal: 0.7 }), 0, 1.8, -4.1));
  g.add(mesh(gBox(2.02, 0.3, 0.2), mat(0x22252c, { rough: 0.6 }), 0, 0.5, -4.12));
  g.add(mesh(gBox(2.0, 2.3, 0.08), mat(0x9aa1ab, { rough: 0.45, metal: 0.5 }), 0, 1.85, 4.12));
  for (const sx of [-1, 1]) {
    g.add(wheel(sx * 0.9, 0.42, -3.3, 0.42, 0.3));
    g.add(wheel(sx * 0.9, 0.42, 0.3, 0.42, 0.3));
    g.add(wheel(sx * 0.9, 0.42, 1.4, 0.42, 0.3));
    g.add(lightBar(0.4, 0.16, 0.06, 0xff2424, sx * 0.7, 0.78, 4.16, 3));
    g.add(lightBar(0.34, 0.14, 0.05, 0xfff0c8, sx * 0.66, 0.85, -4.14, 1.5));
  }
  return { obj: g, hw: 1.05, y0: 0, y1: 3.25, hl: 4.35, action: 'block' };
};

T.bus = (v = 0) => {
  const cols = [0xf2f4f6, 0x2f8fd0, 0xe6b422, 0xd04a3a];
  const g = new THREE.Group();
  g.add(mesh(gBox(2.15, 2.5, 9.2), mat(cols[v % cols.length], { rough: 0.4, metal: 0.35 }), 0, 1.72, 0));
  g.add(mesh(gBox(2.17, 0.72, 8.2), mat(0x0c141d, { rough: 0.1, metal: 0.7 }), 0, 2.3, 0.1));
  g.add(mesh(gBox(1.95, 0.95, 0.08), mat(0x0c141d, { rough: 0.1, metal: 0.7 }), 0, 2.15, -4.6));
  g.add(mesh(gBox(1.95, 0.6, 0.06), mat(0x0c141d, { rough: 0.15, metal: 0.6 }), 0, 2.35, 4.6));
  g.add(mesh(gBox(2.16, 0.3, 9.0), mat(0x3a3f48, { rough: 0.6 }), 0, 0.55, 0));
  for (const sx of [-1, 1]) {
    g.add(wheel(sx * 0.94, 0.46, -3.3, 0.46, 0.3));
    g.add(wheel(sx * 0.94, 0.46, 3.1, 0.46, 0.3));
    g.add(lightBar(0.36, 0.2, 0.06, 0xff2a2a, sx * 0.75, 0.95, 4.62, 3));
    g.add(lightBar(0.32, 0.16, 0.05, 0xfff0c8, sx * 0.72, 0.8, -4.62, 1.4));
  }
  return { obj: g, hw: 1.08, y0: 0, y1: 3.0, hl: 4.6, action: 'block' };
};

T.cones = () => {
  const g = new THREE.Group();
  const orange = mat(0xff6a1a, { rough: 0.5 });
  for (const [x, z] of [[-0.62, -0.15], [0, 0.25], [0.62, -0.15]]) {
    g.add(mesh(gBox(0.36, 0.05, 0.36), mat(0x222222, { rough: 0.7 }), x, 0.03, z));
    g.add(mesh(gCone(0.16, 0.55, 10), orange, x, 0.33, z));
    g.add(mesh(gCyl(0.1, 0.115, 0.1, 10), mat(0xf4f4f4, { rough: 0.4 }), x, 0.36, z));
  }
  const bar = stripes(1.9, 0.26, 0.08);
  bar.position.set(0, 0.72, 0.15);
  g.add(bar);
  for (const sx of [-0.85, 0.85]) g.add(mesh(gBox(0.07, 0.8, 0.07), mat(0xdddddd, { rough: 0.5, metal: 0.4 }), sx, 0.4, 0.15));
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
  return { obj: g, hw: 0.95, y0: 0, y1: 0.9, hl: 0.35, action: 'jump' };
};

T.lowSign = (v = 0) => {
  const g = new THREE.Group();
  const pole = mat(0x8f979f, { rough: 0.4, metal: 0.6 });
  for (const sx of [-0.98, 0.98]) g.add(mesh(gBox(0.1, 2.4, 0.1), pole, sx, 1.2, 0));
  const signMat = v % 2 === 0 ? getSignMat(['↑ EXIT', '500 m'], { bg: '#0a7a3c' }) : getSignMat(['↑ TOKYO', '3 km'], { bg: '#0b5ea8' });
  const board = mesh(gBox(2.0, 0.9, 0.1), signMat, 0, 1.78, 0);
  g.add(board);
  g.add(mesh(gBox(2.06, 0.06, 0.14), pole, 0, 2.27, 0));
  g.add(mesh(gBox(2.06, 0.06, 0.14), pole, 0, 1.3, 0));
  g.add(lightBar(0.2, 0.1, 0.1, 0xffa020, 0, 2.32, 0.05, 2));
  return { obj: g, hw: 1.05, y0: 1.15, y1: 2.3, hl: 0.32, action: 'slide' };
};

// ================= SHINKANSEN =================
T.shinkansen = () => {
  const g = new THREE.Group();
  const white = mat(0xf2f5f8, { rough: 0.25, metal: 0.45 });
  const blue = mat(0x1d5bd8, { rough: 0.3, metal: 0.4, emissive: 0x0a2a80, ei: 0.5 });
  const glass = mat(0x0a1522, { rough: 0.08, metal: 0.75 });
  const bodyC = mesh(gCap(0.95, 25, 18), white);
  bodyC.rotation.x = Math.PI / 2;
  bodyC.position.set(0, 1.98, -1.5);
  g.add(bodyC);
  // oncoming nose pointing +Z (toward the player)
  const nose = mesh(gCone(0.95, 5.2, 18), white);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.98, 12.45 + 2.6);
  g.add(nose);
  // blue stripes along the sides
  for (const sx of [-1, 1]) {
    g.add(mesh(gBox(0.05, 0.2, 25), blue, sx * 0.925, 1.86, -1.5));
    g.add(mesh(gBox(0.05, 0.55, 22), glass, sx * 0.905, 2.32, -1.0));
  }
  // cockpit glass
  const cock = mesh(gSph(0.5, 12), glass);
  cock.position.set(0, 2.42, 13.4);
  cock.scale.set(1.05, 0.6, 1.6);
  g.add(cock);
  // undercarriage
  g.add(mesh(gBox(1.7, 0.5, 24), mat(0x1d2026, { rough: 0.8 }), 0, 0.82, -1.5));
  for (const z of [-10, -4, 2, 8]) g.add(mesh(gBox(1.9, 0.55, 2.4), mat(0x14171c, { rough: 0.85 }), 0, 0.55, z));
  // headlights
  for (const sx of [-1, 1]) {
    g.add(lightBar(0.36, 0.22, 0.08, 0xfff8d8, sx * 0.42, 1.55, 16.6, 4));
    const sp = glowSprite(0xfff3c0, 2.6);
    sp.position.set(sx * 0.42, 1.55, 16.9);
    g.add(sp);
  }
  return {
    obj: g,
    hw: 1.0,
    y0: 0,
    y1: 3.0,
    hl: 16.6,
    action: 'block',
    update(t) {
      // headlight glow pulse
    },
  };
};

T.trolley = () => {
  const g = new THREE.Group();
  const y = mat(0xf2c41d, { rough: 0.45, metal: 0.3 });
  g.add(mesh(gBox(1.7, 0.62, 3.3), y, 0, 0.78, 0));
  g.add(mesh(gBox(1.74, 0.16, 3.34), mat(0x1a1a1a, { rough: 0.6 }), 0, 0.52, 0));
  g.add(mesh(gBox(1.2, 0.55, 0.9), mat(0x2a2e36, { rough: 0.3, metal: 0.5 }), 0, 1.35, -0.8));
  g.add(mesh(gBox(1.3, 0.1, 1.0), y, 0, 1.66, -0.8));
  g.add(mesh(gBox(1.5, 0.5, 1.2), mat(0x3a6b2a, { rough: 0.6 }), 0, 1.32, 0.9));
  for (const sx of [-1, 1]) {
    g.add(wheel(sx * 0.78, 0.32, -1.0, 0.32, 0.22));
    g.add(wheel(sx * 0.78, 0.32, 1.0, 0.32, 0.22));
    g.add(lightBar(0.3, 0.14, 0.06, 0xff3020, sx * 0.55, 0.92, 1.68, 2.8));
  }
  g.add(lightBar(0.22, 0.16, 0.22, 0xffa020, 0, 1.82, -0.8, 2.6));
  return { obj: g, hw: 0.92, y0: 0, y1: 1.65, hl: 1.7, action: 'block' };
};

T.signalPole = () => {
  const g = new THREE.Group();
  const steel = mat(0x9199a2, { rough: 0.4, metal: 0.6 });
  g.add(mesh(gBox(0.5, 0.25, 0.5), mat(0x555b63, { rough: 0.7 }), 0, 0.12, 0));
  g.add(mesh(gCyl(0.09, 0.11, 2.7, 10), steel, 0, 1.5, 0));
  g.add(mesh(gBox(0.62, 1.25, 0.3), mat(0x1b1e24, { rough: 0.5 }), 0, 2.35, 0));
  g.add(mesh(gSph(0.15, 8), mat(0x24e07a, { emissive: 0x1dff7a, ei: 2.5 }), 0, 2.78, 0.14));
  g.add(mesh(gSph(0.15, 8), mat(0xffc81c, { emissive: 0xffb400, ei: 2.0 }), 0, 2.35, 0.14));
  g.add(mesh(gSph(0.15, 8), mat(0xff3030, { emissive: 0xff1010, ei: 2.2 }), 0, 1.92, 0.14));
  for (const yy of [2.98, 2.55, 2.12, 1.72]) g.add(mesh(gBox(0.8, 0.05, 0.45), mat(0x1b1e24, { rough: 0.5 }), 0, yy, 0.12));
  return { obj: g, hw: 0.74, y0: 0, y1: 3.05, hl: 0.38, action: 'block' };
};

T.catenaryArch = () => {
  const g = new THREE.Group();
  const steel = mat(0x8d96a0, { rough: 0.4, metal: 0.65 });
  for (const sx of [-1.06, 1.06]) g.add(mesh(gBox(0.11, 2.4, 0.11), steel, sx, 1.2, 0));
  const beam = mesh(gBox(2.24, 0.3, 0.3), mat(0x2a6fb0, { rough: 0.45, metal: 0.4 }), 0, 1.42, 0);
  g.add(beam);
  const st = stripes(2.0, 0.14, 0.32, [0xf2c41d, 0x1a1a1a]);
  st.position.set(0, 1.3, 0);
  g.add(st);
  // hanging insulators down to y ~1.15
  for (const x of [-0.7, -0.35, 0, 0.35, 0.7]) {
    g.add(mesh(gCyl(0.07, 0.05, 0.16, 8), mat(0xd9dee4, { rough: 0.3 }), x, 1.22, 0));
    g.add(mesh(gCone(0.06, 0.12, 8), mat(0xd9dee4, { rough: 0.3 }), x, 1.14, 0));
  }
  // insulator flashover fins on top
  for (const sx of [-1.06, 1.06]) for (let i = 0; i < 3; i++) g.add(mesh(gCyl(0.11, 0.11, 0.05, 8), mat(0x9b5b3a, { rough: 0.4 }), sx, 2.3 + i * 0.1, 0));
  return { obj: g, hw: 1.06, y0: 1.13, y1: 2.45, hl: 0.32, action: 'slide' };
};

T.gate = () => {
  const g = new THREE.Group();
  const steel = mat(0xd0d5da, { rough: 0.45, metal: 0.4 });
  for (const sx of [-0.88, 0.88]) g.add(mesh(gBox(0.1, 0.84, 0.1), steel, sx, 0.42, 0));
  const bar = stripes(1.84, 0.3, 0.08);
  bar.position.set(0, 0.63, 0);
  g.add(bar);
  g.add(lightBar(0.16, 0.12, 0.14, 0xffb020, 0, 0.86, 0, 2.2));
  return { obj: g, hw: 0.94, y0: 0, y1: 0.88, hl: 0.3, action: 'jump' };
};

// ================= OCEAN =================
T.containerShip = (v = 0) => {
  const g = new THREE.Group();
  const hull = mat(0x7c2d26, { rough: 0.6, metal: 0.2 });
  g.add(mesh(gBox(1.95, 0.95, 11.0), hull, 0, 0.48, 0));
  g.add(mesh(gBox(1.95, 0.3, 11.0), mat(0xdfe3e8, { rough: 0.5 }), 0, 1.05, 0));
  // bow (front at -Z)
  const bow = mesh(gCone(0.98, 2.0, 4), hull);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(1, 1, 0.55);
  bow.position.set(0, 0.62, -6.4);
  g.add(bow);
  // containers
  const ccols = [0xd23b3b, 0x2f6fd0, 0x3fa66b, 0xe3a41d, 0xf2f4f6, 0x8a4bd1, 0xff7a2a];
  let ci = v;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 2; col++) {
      const hgt = 1 + (Math.abs(Math.sin(row * 3.7 + col * 1.9 + v)) > 0.45 ? 1 : 0);
      for (let lv = 0; lv < hgt; lv++) {
        g.add(mesh(gBox(0.84, 0.58, 1.72), mat(ccols[(ci++) % ccols.length], { rough: 0.55, metal: 0.25 }), (col - 0.5) * 0.88, 1.52 + lv * 0.6, -4.1 + row * 1.82));
      }
    }
  }
  // bridge at the stern (+Z, facing the player)
  g.add(mesh(gBox(1.7, 1.7, 1.3), mat(0xf2f4f6, { rough: 0.5 }), 0, 2.5, 4.7));
  g.add(mesh(gBox(1.72, 0.35, 1.32), mat(0x0c141d, { rough: 0.15, metal: 0.6 }), 0, 2.9, 4.7));
  g.add(mesh(gCyl(0.3, 0.34, 0.8, 12), mat(0x2b2f38, { rough: 0.5 }), 0, 3.75, 4.9));
  g.add(mesh(gCyl(0.32, 0.32, 0.2, 12), mat(0xd23b3b, { rough: 0.5 }), 0, 3.95, 4.9));
  for (const sx of [-0.6, 0.6]) g.add(lightBar(0.28, 0.16, 0.06, 0xfff0c0, sx, 2.55, 5.37, 2.4));
  return {
    obj: g,
    hw: 1.0,
    y0: 0,
    y1: 3.6,
    hl: 5.6,
    action: 'block',
    update(t) {
      g.position.y = Math.sin(t * 1.6 + v) * 0.04;
      g.rotation.z = Math.sin(t * 1.1 + v) * 0.02;
    },
  };
};

T.cruiser = (v = 0) => {
  const g = new THREE.Group();
  const cols = [0xf4f6f8, 0xf4f6f8, 0x2f6fd0, 0xd23b3b];
  const c = mat(cols[v % cols.length], { rough: 0.3, metal: 0.3 });
  const hull = mesh(gBox(1.55, 0.5, 4.4), c, 0, 0.42, 0);
  g.add(hull);
  const bow = mesh(gCone(0.78, 1.5, 4), c);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(1, 1, 0.6);
  bow.position.set(0, 0.42, -2.9);
  g.add(bow);
  g.add(mesh(gBox(1.5, 0.1, 4.2), mat(0x1d2733, { rough: 0.4 }), 0, 0.2, 0.1));
  g.add(mesh(gBox(1.15, 0.62, 1.7), mat(0xf4f6f8, { rough: 0.35 }), 0, 1.0, 0.15));
  const ws = mesh(gBox(1.05, 0.42, 0.1), mat(0x0c141d, { rough: 0.1, metal: 0.6 }), 0, 1.14, -0.72);
  ws.rotation.x = -0.35;
  g.add(ws);
  g.add(mesh(gBox(1.2, 0.08, 1.9), mat(0x2f6fd0, { rough: 0.4 }), 0, 1.34, 0.2));
  g.add(mesh(gBox(0.6, 0.45, 0.6), mat(0xf4f6f8, { rough: 0.4 }), 0, 1.58, 0.5));
  g.add(mesh(gCyl(0.04, 0.04, 0.7, 6), mat(0x9aa3ad, { rough: 0.4 }), 0, 2.1, 0.55));
  g.add(lightBar(0.3, 0.14, 0.06, 0x22e0ff, 0, 2.45, 0.55, 2.6));
  for (const sx of [-0.55, 0.55]) g.add(lightBar(0.3, 0.12, 0.06, 0xff2828, sx, 0.5, 2.21, 2.6));
  return {
    obj: g,
    hw: 0.84,
    y0: 0,
    y1: 1.72,
    hl: 2.5,
    action: 'block',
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
  g.add(mesh(gCyl(0.56, 0.62, 0.36, 14), mat(col, { rough: 0.5 }), 0, 0.16, 0));
  g.add(mesh(gCyl(0.5, 0.56, 0.1, 14), mat(0xf2f4f6, { rough: 0.5 }), 0, 0.42, 0));
  g.add(mesh(gCone(0.38, 0.95, 12), mat(col, { rough: 0.5 }), 0, 0.95, 0));
  g.add(mesh(gCyl(0.04, 0.04, 0.5, 6), mat(0x8f979f, { rough: 0.4, metal: 0.5 }), 0, 1.55, 0));
  g.add(mesh(gSph(0.13, 10), lamp, 0, 1.82, 0));
  g.add(mesh(gCyl(0.2, 0.2, 0.05, 10), mat(0x222222, { rough: 0.6 }), 0, 1.75, 0));
  const sp = glowSprite(col, 1.7);
  sp.position.set(0, 1.82, 0);
  g.add(sp);
  return {
    obj: g,
    hw: 0.64,
    y0: 0,
    y1: 1.9,
    hl: 0.64,
    action: 'block',
    update(t) {
      g.position.y = Math.sin(t * 2.0 + v) * 0.1;
      g.rotation.z = Math.sin(t * 1.3 + v) * 0.09;
      lamp.emissiveIntensity = 1.2 + Math.max(0, Math.sin(t * 5 + v)) * 2.6;
    },
  };
};

T.driftLog = () => {
  const g = new THREE.Group();
  const log = mat(0x6b4a2b, { rough: 0.9 });
  const cut = mat(0xc9a36b, { rough: 0.85 });
  const mk = (x, y, z, len, r = 0.26) => {
    const c = mesh(gCyl(r, r, len, 10), log);
    c.rotation.x = Math.PI / 2;
    c.position.set(x, y, z);
    g.add(c);
    for (const e of [-1, 1]) {
      const cap = mesh(gCyl(r * 0.92, r * 0.92, 0.02, 10), cut);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(x, y, z + (e * len) / 2);
      g.add(cap);
    }
  };
  mk(-0.55, 0.27, 0.1, 2.0);
  mk(0.05, 0.27, -0.05, 2.2);
  mk(0.6, 0.27, 0.08, 1.9);
  mk(-0.15, 0.7, 0.02, 1.8, 0.2);
  g.add(mesh(gBox(1.5, 0.06, 0.1), mat(0xd9c9a0, { rough: 0.9 }), 0, 0.42, 0.45));
  g.add(mesh(gBox(1.5, 0.06, 0.1), mat(0xd9c9a0, { rough: 0.9 }), 0, 0.42, -0.45));
  return {
    obj: g,
    hw: 0.95,
    y0: 0,
    y1: 0.92,
    hl: 1.15,
    action: 'jump',
    update(t) {
      g.position.y = Math.sin(t * 2.4) * 0.04;
      g.rotation.z = Math.sin(t * 1.7) * 0.05;
    },
  };
};

T.mineFloat = () => {
  const g = new THREE.Group();
  const body = mat(0x2c313b, { rough: 0.5, metal: 0.6 });
  g.add(mesh(gCyl(0.62, 0.66, 0.28, 14), mat(0xf2c41d, { rough: 0.5 }), 0, 0.12, 0));
  g.add(mesh(gSph(0.4, 14), body, 0, 0.66, 0));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    for (const tilt of [0.5, -0.5]) {
      const sp = mesh(gCone(0.09, 0.3, 8), mat(0xd23b3b, { rough: 0.5 }), 0, 0, 0);
      sp.position.set(Math.cos(a) * 0.5, 0.66 + Math.sin(tilt) * 0.3, Math.sin(a) * 0.5);
      sp.rotation.z = -Math.cos(a) * (Math.PI / 2 - tilt);
      sp.rotation.x = Math.sin(a) * (Math.PI / 2 - tilt);
      g.add(sp);
    }
  }
  const l = uniqueMat(0xff3020, { emissive: 0xff2010, ei: 2.4, rough: 0.4 });
  g.add(mesh(gSph(0.11, 8), l, 0, 1.12, 0));
  const sp = glowSprite(0xff4030, 1.3);
  sp.position.set(0, 1.12, 0);
  g.add(sp);
  return {
    obj: g,
    hw: 0.74,
    y0: 0,
    y1: 1.05,
    hl: 0.74,
    action: 'jump',
    update(t) {
      g.position.y = Math.sin(t * 2.6) * 0.06;
      g.rotation.y = t * 0.8;
      l.emissiveIntensity = 1 + Math.max(0, Math.sin(t * 6)) * 2.5;
    },
  };
};

T.crane = () => {
  const g = new THREE.Group();
  const steel = mat(0xe08a22, { rough: 0.5, metal: 0.4 });
  for (const sx of [-1.06, 1.06]) {
    g.add(mesh(gBox(0.12, 2.5, 0.12), steel, sx, 1.25, 0));
    g.add(mesh(gBox(0.3, 0.12, 0.3), mat(0x555b63, { rough: 0.7 }), sx, 0.06, 0));
  }
  g.add(mesh(gBox(2.3, 0.34, 0.34), steel, 0, 2.2, 0));
  g.add(mesh(gBox(2.24, 0.1, 0.1), steel, 0, 1.5, 0));
  // diagonal braces
  for (const sx of [-1, 1]) {
    const b = mesh(gBox(0.07, 0.9, 0.07), steel, sx * 0.84, 1.85, 0);
    b.rotation.z = sx * 0.5;
    g.add(b);
  }
  // hanging spreader beam (the low part to slide under)
  const spreader = stripes(2.0, 0.24, 0.26, [0xf2c41d, 0x1a1a1a]);
  spreader.position.set(0, 1.28, 0);
  g.add(spreader);
  g.add(mesh(gBox(1.3, 0.5, 0.5), mat(0x2f6fd0, { rough: 0.5, metal: 0.2 }), 0, 1.05 + 0.25, 0.0));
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
    const f = mesh(gSph(s, 10), m2, x, y, z);
    g.add(f);
  }
  // up-chevrons
  for (const dz of [-0.4, 0.2]) {
    const c1 = mesh(gBox(0.6, 0.06, 0.14), mat(0xbff4ff, { emissive: 0x8fe9ff, ei: 2.2 }), -0.22, 0.86, dz);
    c1.rotation.z = -0.45;
    g.add(c1);
    const c2 = mesh(gBox(0.6, 0.06, 0.14), mat(0xbff4ff, { emissive: 0x8fe9ff, ei: 2.2 }), 0.22, 0.86, dz);
    c2.rotation.z = 0.45;
    g.add(c2);
  }
  return {
    obj: g,
    hw: 0.95,
    y0: 0,
    y1: 0.6,
    hl: 1.25,
    action: 'ramp',
    update(t) {
      g.position.y = Math.sin(t * 3) * 0.03;
      m.emissiveIntensity = 0.45 + Math.sin(t * 4) * 0.2;
    },
  };
};

// ================= SKYWAY =================
T.airliner = (v = 0) => {
  const g = new THREE.Group();
  const body = mat(0xf4f6f9, { rough: 0.3, metal: 0.4 });
  const stripe = mat(0x2f6fd0, { rough: 0.35, metal: 0.3, emissive: 0x123a80, ei: 0.3 });
  const glass = mat(0x0a1522, { rough: 0.08, metal: 0.7 });
  const fuse = mesh(gCap(0.72, 14, 16), body);
  fuse.rotation.x = Math.PI / 2;
  fuse.position.set(0, 0.98, 0);
  g.add(fuse);
  for (const sx of [-1, 1]) {
    g.add(mesh(gBox(0.04, 0.16, 14), stripe, sx * 0.7, 0.9, 0));
    g.add(mesh(gBox(0.04, 0.24, 12.5), glass, sx * 0.68, 1.15, 0.4));
  }
  // wings
  for (const sx of [-1, 1]) {
    const w = mesh(gBox(0.96, 0.07, 1.9), body, sx * 0.72, 0.82, 0.4);
    w.rotation.y = sx * 0.42;
    g.add(w);
    const eng = mesh(gCap(0.26, 0.85, 10), mat(0xd0d6dd, { rough: 0.3, metal: 0.6 }), sx * 0.62, 0.56, -0.2);
    eng.rotation.x = Math.PI / 2;
    g.add(eng);
    { const _m = mesh(gCyl(0.2, 0.2, 0.05, 12), mat(0x1b2027, { rough: 0.6 }), sx * 0.62, 0.56, -0.72); _m.rotation.x = Math.PI / 2; g.add(_m); }
    const wl = mesh(gBox(0.42, 0.06, 1.5), body, sx * 1.04, 0.84, 1.0);
    wl.rotation.y = sx * 0.75;
    g.add(wl);
  }
  // tail
  const fin = mesh(gBox(0.09, 1.1, 0.95), stripe, 0, 1.95, 5.9);
  fin.rotation.x = -0.35;
  g.add(fin);
  g.add(mesh(gBox(1.75, 0.06, 0.62), body, 0, 1.12, 6.1));
  // cockpit
  const cock = mesh(gSph(0.4, 10), glass, 0, 1.28, -6.6);
  cock.scale.set(1.1, 0.55, 1.1);
  g.add(cock);
  g.add(lightBar(0.3, 0.14, 0.06, 0xff3030, 0, 2.35, 6.2, 2.8));
  g.add(lightBar(0.26, 0.12, 0.05, 0xffffff, -0.72, 0.84, 1.3, 2.2));
  g.add(lightBar(0.26, 0.12, 0.05, 0xffffff, 0.72, 0.84, 1.3, 2.2));
  return {
    obj: g,
    hw: 1.0,
    y0: 0.2,
    y1: 2.45,
    hl: 7.2,
    action: 'block',
    update(t) {
      g.position.y = Math.sin(t * 1.8 + v) * 0.06;
      g.rotation.z = Math.sin(t * 1.2 + v) * 0.03;
    },
  };
};

T.propPlane = (v = 0) => {
  const g = new THREE.Group();
  const cols = [0xe8483a, 0x2f8fd0, 0xf2c41d, 0x3fa66b];
  const c = mat(cols[v % cols.length], { rough: 0.35, metal: 0.3 });
  const fuse = mesh(gCap(0.42, 3.4, 12), c);
  fuse.rotation.x = Math.PI / 2;
  fuse.position.set(0, 1.0, 0);
  g.add(fuse);
  g.add(mesh(gBox(1.95, 0.07, 0.72), mat(0xf4f6f8, { rough: 0.4 }), 0, 1.1, -0.3));
  g.add(mesh(gBox(0.1, 0.6, 0.5), c, 0, 1.5, 1.9));
  g.add(mesh(gBox(1.0, 0.06, 0.4), mat(0xf4f6f8, { rough: 0.4 }), 0, 1.2, 1.95));
  const hub = new THREE.Group();
  hub.position.set(0, 1.0, -2.1);
  const disc = mesh(gCyl(0.72, 0.72, 0.03, 18), mat(0x20242b, { rough: 0.5, trans: true, opacity: 0.3, dw: false }), 0, 0, 0);
  disc.rotation.x = Math.PI / 2;
  hub.add(disc);
  for (let i = 0; i < 3; i++) {
    const bl = mesh(gBox(0.1, 0.68, 0.03), mat(0x2a2e36, { rough: 0.4 }), 0, 0.34, 0);
    const h = new THREE.Group();
    h.rotation.z = (i / 3) * Math.PI * 2;
    h.add(bl);
    hub.add(h);
  }
  g.add(hub);
  const cock = mesh(gSph(0.32, 10), mat(0x0a1522, { rough: 0.1, metal: 0.6 }), 0, 1.26, -0.9);
  cock.scale.set(1, 0.7, 1.4);
  g.add(cock);
  for (const sx of [-0.55, 0.55]) g.add(wheel(sx, 0.42, -0.4, 0.2, 0.12));
  g.add(mesh(gBox(0.06, 0.4, 0.06), mat(0x2a2e36), -0.55, 0.7, -0.4));
  g.add(mesh(gBox(0.06, 0.4, 0.06), mat(0x2a2e36), 0.55, 0.7, -0.4));
  return {
    obj: g,
    hw: 0.95,
    y0: 0.15,
    y1: 1.95,
    hl: 2.35,
    action: 'block',
    update(t, dt) {
      hub.rotation.z += dt * 28;
      g.position.y = Math.sin(t * 2.6 + v) * 0.05;
    },
  };
};

T.balloon = (v = 0) => {
  const g = new THREE.Group();
  const cols = [[0xe8483a, 0xf2c41d], [0x2f8fd0, 0xffffff], [0x8a4bd1, 0xf2c41d], [0x3fa66b, 0xff8a3d]];
  const [c1, c2] = cols[v % cols.length];
  const env = mesh(gSph(0.92, 18), mat(c1, { rough: 0.7 }), 0, 2.2, 0);
  env.scale.set(1, 1.12, 1);
  g.add(env);
  const band = mesh(gCyl(0.5, 0.62, 0.45, 16), mat(c2, { rough: 0.7 }), 0, 1.42, 0);
  g.add(band);
  for (let i = 0; i < 3; i++) {
    const ring = mesh(gTor(0.9 - i * 0.04, 0.05, 6, 20), mat(c2, { rough: 0.7 }), 0, 2.2 + i * 0.3 - 0.15, 0);
    ring.rotation.x = Math.PI / 2;
    ring.scale.set(1, 1, 0.9);
    g.add(ring);
  }
  g.add(mesh(gBox(0.6, 0.46, 0.6), mat(0x9a6a3a, { rough: 0.9 }), 0, 0.62, 0));
  for (const sx of [-0.25, 0.25]) for (const sz of [-0.25, 0.25]) g.add(mesh(gBox(0.025, 0.6, 0.025), mat(0x5b4632), sx, 1.12, sz));
  g.add(lightBar(0.18, 0.16, 0.18, 0xff9a20, 0, 1.38, 0, 2.4));
  const sp = glowSprite(0xffa040, 1.1);
  sp.position.set(0, 1.38, 0);
  g.add(sp);
  return {
    obj: g,
    hw: 0.92,
    y0: 0.32,
    y1: 3.3,
    hl: 0.92,
    action: 'block',
    update(t) {
      g.position.y = Math.sin(t * 1.6 + v) * 0.08;
      g.rotation.z = Math.sin(t * 1.1 + v) * 0.04;
    },
  };
};

function birdMesh(col = 0x3a4250) {
  const b = new THREE.Group();
  const bb = mesh(gSph(0.11, 8), mat(col, { rough: 0.8 }));
  bb.scale.set(0.85, 0.8, 1.5);
  b.add(bb);
  b.add(mesh(gBox(0.05, 0.03, 0.16), mat(0xf2b233), 0, 0, -0.2));
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = new THREE.Group();
    const m = mesh(gBox(0.36, 0.025, 0.15), mat(col, { rough: 0.8 }), sx * 0.18, 0, 0);
    w.add(m);
    b.add(w);
    wings.push(w);
  }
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
    b.scale.setScalar(0.85 + (i % 3) * 0.1);
    g.add(b);
    birds.push(b);
  }
  return {
    obj: g,
    hw: 0.95,
    y0: 0.3,
    y1: 1.02,
    hl: 0.8,
    action: 'jump',
    update(t) {
      for (let i = 0; i < birds.length; i++) {
        const w = birds[i].userData.wings;
        const a = Math.sin(t * 14 + i * 1.7) * 0.75;
        w[0].rotation.z = a;
        w[1].rotation.z = -a;
        birds[i].position.y += Math.sin(t * 3 + i) * 0.002;
      }
    },
  };
};

T.stormCloud = () => {
  const g = new THREE.Group();
  const cm = uniqueMat(0x2c3348, { rough: 1.0, flat: true });
  const blobs = [[0, 1.9, 0, 0.7], [-0.6, 1.6, 0.1, 0.52], [0.62, 1.7, -0.1, 0.55], [0.1, 1.5, 0.4, 0.5], [-0.2, 2.3, -0.06, 0.5], [0.3, 1.3, -0.3, 0.42], [-0.5, 2.05, -0.1, 0.42]];
  for (const [x, y, z, r] of blobs) g.add(mesh(gSph(r, 9), cm, x, y, z));
  const bolt = uniqueMat(0xbfe6ff, { emissive: 0x9fdcff, ei: 0.1, rough: 0.3, trans: true, opacity: 0.9 });
  const b1 = mesh(gBox(0.1, 0.5, 0.1), bolt, 0.05, 1.15, -0.2);
  b1.rotation.z = 0.35;
  g.add(b1);
  const b2 = mesh(gBox(0.09, 0.42, 0.09), bolt, -0.08, 0.85, -0.2);
  b2.rotation.z = -0.4;
  g.add(b2);
  const lsp = glowSprite(0x9fdcff, 2.4);
  lsp.position.set(0, 1.2, -0.2);
  lsp.material.opacity = 0.0;
  g.add(lsp);
  return {
    obj: g,
    hw: 0.95,
    y0: 0.35,
    y1: 3.0,
    hl: 0.92,
    action: 'block',
    update(t) {
      const f = Math.max(0, Math.sin(t * 9 + 1.3) * Math.sin(t * 3.1));
      const fl = f > 0.7 ? 1 : 0.05;
      bolt.emissiveIntensity = fl * 4;
      lsp.material.opacity = f > 0.7 ? 0.6 : 0;
      g.rotation.y = Math.sin(t * 0.7) * 0.12;
    },
  };
};

function droneMesh(ledColor = 0xff3a3a) {
  const g = new THREE.Group();
  g.add(mesh(gBox(0.3, 0.13, 0.3), mat(0x2a2e36, { rough: 0.4, metal: 0.5 }), 0, 0, 0));
  g.add(mesh(gSph(0.09, 8), mat(0x121418, { rough: 0.2, metal: 0.6 }), 0, -0.08, -0.1));
  const rotors = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    { const _m = mesh(gBox(0.04, 0.03, 0.3), mat(0x3a3f48), sx * 0.2, 0.02, sz * 0.1); _m.rotation.y = sx * 0.7; g.add(_m); }
    const r = mesh(gCyl(0.17, 0.17, 0.02, 10), mat(0x9aa3ad, { rough: 0.4, trans: true, opacity: 0.35, dw: false }), sx * 0.3, 0.08, sz * 0.2);
    g.add(r);
    rotors.push(r);
  }
  g.add(lightBar(0.12, 0.05, 0.12, ledColor, 0, 0.09, 0, 3));
  g.add(lightBar(0.08, 0.05, 0.08, 0x35e8ff, 0, -0.06, 0.16, 2.5));
  g.userData.rotors = rotors;
  return g;
}

T.droneSquad = () => {
  const g = new THREE.Group();
  const ds = [];
  for (const [x, z, c] of [[-0.58, -0.15, 0xff3a3a], [0.0, 0.2, 0x35e8ff], [0.58, -0.15, 0xff3a3a]]) {
    const d = droneMesh(c);
    d.position.set(x, 1.58, z);
    g.add(d);
    ds.push(d);
  }
  return {
    obj: g,
    hw: 1.0,
    y0: 1.14,
    y1: 1.98,
    hl: 0.55,
    action: 'slide',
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

// ================= SATURN =================
T.asteroid = (v = 0) => {
  const g = new THREE.Group();
  const rock = mat(0x8a7d70, { rough: 1.0, flat: true });
  const rock2 = mat(0x6e6258, { rough: 1.0, flat: true });
  const a = mesh(asteroidGeo(1 + (v % 4)), rock, 0, 0.84, 0);
  a.scale.set(1.0, 1.05 + (v % 2) * 0.15, 0.95);
  g.add(a);
  const b = mesh(asteroidGeo(1 + (v % 4)), rock2, 0.42, 0.45, 0.3);
  b.scale.setScalar(0.42);
  g.add(b);
  const c = mesh(asteroidGeo(1 + (v % 4)), rock2, -0.45, 0.3, -0.2);
  c.scale.setScalar(0.3);
  g.add(c);
  return {
    obj: g,
    hw: 0.82,
    y0: 0,
    y1: 1.66,
    hl: 0.82,
    action: 'block',
    update(t, dt) {
      a.rotation.y += dt * 0.7;
      a.rotation.x += dt * 0.4;
      b.rotation.y -= dt * 1.2;
    },
  };
};

T.rockWall = (v = 0) => {
  const g = new THREE.Group();
  const rock = mat(0x84786c, { rough: 1.0, flat: true });
  const rock2 = mat(0x655a50, { rough: 1.0, flat: true });
  const mk = (seed, x, y, z, s, m) => {
    const r = mesh(asteroidGeo(seed), m, x, y, z);
    r.scale.setScalar(s);
    g.add(r);
    return r;
  };
  mk(5 + (v % 3), 0, 0.66, 0, 0.88, rock);
  mk(6 + (v % 3), -0.42, 0.42, 0.12, 0.5, rock2);
  mk(7 + (v % 3), 0.46, 0.5, -0.1, 0.55, rock2);
  mk(8 + (v % 3), 0.05, 1.42, 0.05, 0.68, rock);
  mk(9 + (v % 3), -0.3, 1.1, -0.1, 0.42, rock2);
  mk(10 + (v % 3), 0.1, 1.98, 0, 0.46, rock2);
  return { obj: g, hw: 0.95, y0: 0, y1: 2.45, hl: 0.68, action: 'block' };
};

T.iceCluster = () => {
  const g = new THREE.Group();
  const im = uniqueMat(0xcfefff, { emissive: 0x3fa8ff, ei: 0.4, rough: 0.08, metal: 0.15, trans: true, opacity: 0.88 });
  const im2 = uniqueMat(0xe8f8ff, { emissive: 0x7fc8ff, ei: 0.35, rough: 0.08, metal: 0.1, trans: true, opacity: 0.9 });
  const shards = [[0, 0.45, 0, 0.42, 0.95, 0.42, 0.1], [-0.5, 0.3, 0.1, 0.26, 0.65, 0.26, -0.3], [0.48, 0.34, -0.05, 0.3, 0.72, 0.28, 0.28], [0.15, 0.28, 0.4, 0.24, 0.6, 0.22, 0.08], [-0.2, 0.24, -0.36, 0.22, 0.55, 0.22, -0.1], [0.72, 0.2, 0.28, 0.2, 0.42, 0.2, 0.5]];
  shards.forEach((s, i) => {
    const m = mesh(gOcta(0.5), i % 2 ? im2 : im);
    m.position.set(s[0], s[1] + 0.05, s[2]);
    m.scale.set(s[3], s[4], s[5]);
    m.rotation.z = s[6];
    g.add(m);
  });
  return { obj: g, hw: 0.95, y0: 0, y1: 0.95, hl: 0.85, action: 'jump' };
};

T.satelliteDebris = () => {
  const g = new THREE.Group();
  const metal = mat(0x9aa3ad, { rough: 0.4, metal: 0.7 });
  const bodyC = mesh(gCyl(0.26, 0.26, 1.1, 12), mat(0xd8dde2, { rough: 0.35, metal: 0.6 }), 0, 1.62, 0);
  bodyC.rotation.z = Math.PI / 2;
  g.add(bodyC);
  const panelM = mat(0x1a3f9a, { rough: 0.25, metal: 0.5, emissive: 0x0a2a80, ei: 0.75 });
  for (const sx of [-1, 1]) {
    for (const k of [0, 1]) {
      const p = mesh(gBox(0.52, 0.05, 0.72), panelM, sx * (0.85 + k * 0.54), 1.56 - k * 0.12, 0);
      p.rotation.z = sx * -0.22;
      g.add(p);
      for (let i = 0; i < 4; i++) {
        const line = mesh(gBox(0.52, 0.06, 0.02), metal, sx * (0.85 + k * 0.54), 1.56 - k * 0.12, -0.3 + i * 0.2);
        line.rotation.z = sx * -0.22;
        g.add(line);
      }
    }
    g.add(mesh(gBox(0.06, 0.06, 0.06), metal, sx * 0.6, 1.6, 0));
  }
  { const _m = mesh(gCyl(0.03, 0.03, 0.7, 6), metal, 0.1, 1.22, 0.1); _m.rotation.z = 0.2; g.add(_m); }
  const dish = mesh(gSph(0.24, 10), mat(0xe8ecef, { rough: 0.3, metal: 0.4 }), -0.2, 1.14, -0.08);
  dish.scale.set(1, 0.4, 1);
  g.add(dish);
  g.add(lightBar(0.1, 0.1, 0.1, 0xff4040, 0.35, 1.68, 0, 2.8));
  return {
    obj: g,
    hw: 1.06,
    y0: 1.15,
    y1: 2.15,
    hl: 0.48,
    action: 'slide',
    update(t) {
      g.rotation.z = Math.sin(t * 1.3) * 0.05;
    },
  };
};

// ================= CYBER NIGHT BRIDGE =================
T.nightTruck = (v = 0) => {
  const g = new THREE.Group();
  const neon = v % 2 ? 0xff3fd0 : 0x35e8ff;
  g.add(mesh(gBox(2.05, 2.3, 6.2), mat(0x1b2030, { rough: 0.35, metal: 0.5 }), 0, 1.8, 1.15));
  g.add(mesh(gBox(2.07, 0.16, 6.2), mat(0x2b3350, { rough: 0.3, metal: 0.6 }), 0, 3.02, 1.15));
  g.add(mesh(gBox(1.95, 1.7, 1.9), mat(0x262d48, { rough: 0.3, metal: 0.6 }), 0, 1.32, -3.25));
  g.add(mesh(gBox(1.8, 0.6, 0.08), mat(0x081018, { rough: 0.05, metal: 0.8 }), 0, 1.78, -4.22));
  g.add(mesh(gBox(2.0, 2.25, 0.08), mat(0x141a2a, { rough: 0.35, metal: 0.6 }), 0, 1.8, 4.28));
  for (const sx of [-1, 1]) {
    g.add(lightBar(0.05, 0.14, 5.9, neon, sx * 1.035, 0.62, 1.15, 3));
    g.add(lightBar(0.05, 0.08, 5.9, neon, sx * 1.04, 2.85, 1.15, 2.4));
    g.add(wheel(sx * 0.9, 0.42, -3.35, 0.42, 0.3));
    g.add(wheel(sx * 0.9, 0.42, 0.3, 0.42, 0.3));
    g.add(wheel(sx * 0.9, 0.42, 1.5, 0.42, 0.3));
    g.add(lightBar(0.4, 0.14, 0.06, 0xff2424, sx * 0.7, 0.8, 4.34, 3.2));
  }
  g.add(lightBar(1.4, 0.1, 0.06, 0xff2a3a, 0, 2.85, 4.33, 3));
  g.add(lightBar(0.5, 0.2, 0.06, 0xfff0c0, 0, 0.55, -4.24, 2));
  // underglow
  g.add(mesh(gBox(1.6, 0.05, 5.0), mat(neon, { emissive: neon, ei: 2.2, rough: 0.4 }), 0, 0.16, 0.6));
  return { obj: g, hw: 1.04, y0: 0, y1: 3.1, hl: 4.4, action: 'block' };
};

T.neonCar = (v = 0) => {
  const dark = [0x1a1e2c, 0x2a1f4a, 0x14263a, 0x3a1a2a][v % 4];
  const neon = [0x35e8ff, 0xff3fd0, 0xffe14a, 0x7fff8a][v % 4];
  const g = makeCar(dark);
  // neon trims
  g.add(lightBar(1.5, 0.07, 0.07, neon, 0, 0.66, 2.14, 3.4));
  g.add(mesh(gBox(1.55, 0.05, 3.9), mat(neon, { emissive: neon, ei: 2.0, rough: 0.4 }), 0, 0.14, 0));
  for (const sx of [-0.86, 0.86]) g.add(lightBar(0.04, 0.07, 3.9, neon, sx, 0.36, 0, 2.8));
  return { obj: g, hw: 0.95, y0: 0, y1: 1.44, hl: 2.15, action: 'block' };
};

T.van = (v = 0) => {
  const neon = v % 2 ? 0xff3fd0 : 0x35e8ff;
  const g = new THREE.Group();
  g.add(mesh(gBox(1.92, 1.55, 4.4), mat(0x222a44, { rough: 0.3, metal: 0.6 }), 0, 1.12, 0.1));
  g.add(mesh(gBox(1.8, 0.6, 0.08), mat(0x081018, { rough: 0.05, metal: 0.8 }), 0, 1.42, -2.18));
  g.add(mesh(gBox(1.7, 0.45, 0.06), mat(0x0c1420, { rough: 0.1, metal: 0.7 }), 0, 1.55, 2.3));
  g.add(mesh(gBox(1.94, 0.28, 4.2), mat(0x161a26, { rough: 0.6 }), 0, 0.4, 0.1));
  for (const sx of [-1, 1]) {
    g.add(wheel(sx * 0.9, 0.32, -1.35, 0.32, 0.22));
    g.add(wheel(sx * 0.9, 0.32, 1.4, 0.32, 0.22));
    g.add(lightBar(0.36, 0.14, 0.06, 0xff2424, sx * 0.62, 0.9, 2.32, 3));
    g.add(lightBar(0.04, 0.1, 4.0, neon, sx * 0.97, 0.62, 0.1, 2.8));
  }
  g.add(lightBar(1.4, 0.08, 0.06, neon, 0, 1.92, 2.31, 3));
  return { obj: g, hw: 0.96, y0: 0, y1: 2.0, hl: 2.3, action: 'block' };
};

T.laserGate = () => {
  const g = new THREE.Group();
  const post = mat(0x2c3350, { rough: 0.3, metal: 0.7 });
  for (const sx of [-0.98, 0.98]) {
    g.add(mesh(gBox(0.14, 0.86, 0.2), post, sx, 0.43, 0));
    g.add(lightBar(0.06, 0.7, 0.05, 0xff3fd0, sx * -0.93 * -1, 0.45, 0.08, 3));
  }
  const beam = uniqueMat(0xff3fd0, { emissive: 0xff3fd0, ei: 3, rough: 0.3, trans: true, opacity: 0.9 });
  g.add(mesh(gBox(1.86, 0.06, 0.06), beam, 0, 0.8, 0));
  g.add(mesh(gBox(1.86, 0.04, 0.04), beam, 0, 0.42, 0));
  const sp = glowSprite(0xff5fe0, 1.6);
  sp.position.set(0, 0.8, 0);
  g.add(sp);
  return {
    obj: g,
    hw: 0.96,
    y0: 0,
    y1: 0.86,
    hl: 0.22,
    action: 'jump',
    update(t) {
      const f = 2.2 + Math.sin(t * 16) * 1.2;
      beam.emissiveIntensity = f + 1.2;
    },
  };
};

T.holoSign = (v = 0) => {
  const g = new THREE.Group();
  const col = v % 2 ? 0x35e8ff : 0xff3fd0;
  const m = uniqueMat(col, { emissive: col, ei: 1.8, rough: 0.3, trans: true, opacity: 0.72 });
  const frame = mat(0x2c3350, { rough: 0.3, metal: 0.7 });
  g.add(mesh(gBox(1.9, 0.95, 0.06), m, 0, 1.78, 0));
  g.add(mesh(gBox(2.02, 0.08, 0.12), frame, 0, 2.3, 0));
  g.add(mesh(gBox(2.02, 0.08, 0.12), frame, 0, 1.26, 0));
  for (const sx of [-1, 1]) g.add(mesh(gBox(0.08, 2.5, 0.08), frame, sx * 1.0, 1.25, 0));
  // fake text bars on hologram
  for (let i = 0; i < 3; i++) g.add(mesh(gBox(1.2 - i * 0.25, 0.09, 0.02), mat(0xffffff, { emissive: 0xffffff, ei: 1.5, rough: 0.4 }), -0.1, 2.02 - i * 0.22, -0.05));
  const sp = glowSprite(col, 2.4);
  sp.position.set(0, 1.78, 0);
  g.add(sp);
  return {
    obj: g,
    hw: 1.02,
    y0: 1.15,
    y1: 2.36,
    hl: 0.3,
    action: 'slide',
    update(t) {
      g.children[0].material.opacity = 0.62 + Math.sin(t * 23) * 0.1 + (Math.sin(t * 3.7) > 0.96 ? -0.35 : 0);
    },
  };
};

T.drone = () => {
  const g = new THREE.Group();
  const d = droneMesh(0xff3fd0);
  d.scale.setScalar(1.55);
  d.position.set(0, 1.56, 0);
  g.add(d);
  const sp = glowSprite(0xff5fe0, 1.6);
  sp.position.set(0, 1.62, 0);
  g.add(sp);
  const cone = mesh(gCone(0.45, 0.6, 12), uniqueMat(0xff3fd0, { emissive: 0xff3fd0, ei: 0.9, trans: true, opacity: 0.16, rough: 0.5 }), 0, 1.28, 0);
  cone.rotation.x = Math.PI;
  g.add(cone);
  return {
    obj: g,
    hw: 0.94,
    y0: 1.14,
    y1: 2.0,
    hl: 0.5,
    action: 'slide',
    update(t, dt) {
      d.position.y = 1.56 + Math.sin(t * 3.2) * 0.07;
      d.rotation.y = Math.sin(t * 1.4) * 0.5;
      for (const r of d.userData.rotors) r.rotation.y += dt * 42;
    },
  };
};

// ================= ALPINE =================
T.snowcat = (v = 0) => {
  const g = new THREE.Group();
  const red = mat(0xd2452a, { rough: 0.45, metal: 0.3 });
  g.add(mesh(gBox(2.0, 1.1, 4.6), red, 0, 1.15, 0));
  g.add(mesh(gBox(1.76, 0.95, 1.7), mat(0xe9edf2, { rough: 0.4, metal: 0.2 }), 0, 1.95, -0.55));
  g.add(mesh(gBox(1.78, 0.5, 1.4), mat(0x0c141d, { rough: 0.1, metal: 0.65 }), 0, 2.05, -0.6));
  for (const sx of [-1, 1]) {
    g.add(mesh(gBox(0.36, 0.62, 4.5), mat(0x1a1c20, { rough: 0.85 }), sx * 0.98, 0.34, 0));
    for (let i = 0; i < 5; i++) { const _m = mesh(gCyl(0.2, 0.2, 0.4, 10), mat(0x2c3038, { rough: 0.8 }), sx * 0.98, 0.3, -1.8 + i * 0.9); _m.rotation.z = Math.PI / 2; g.add(_m); }
  }
  const blade = mesh(gBox(2.35, 0.65, 0.16), mat(0xf2c41d, { rough: 0.45, metal: 0.3 }), 0, 0.52, -2.62);
  blade.rotation.x = -0.25;
  g.add(blade);
  for (const sx of [-0.8, 0.8]) g.add(mesh(gBox(0.1, 0.5, 0.5), mat(0x3a3f48), sx, 0.62, -2.4));
  g.add(lightBar(0.24, 0.16, 0.24, 0xffa020, 0, 2.55, -0.4, 2.8));
  for (const sx of [-1, 1]) g.add(lightBar(0.3, 0.16, 0.06, 0xfff0c8, sx * 0.65, 1.7, -1.42, 1.8));
  g.add(lightBar(0.3, 0.14, 0.06, 0xff3020, -0.65, 1.3, 2.32, 2.6));
  g.add(lightBar(0.3, 0.14, 0.06, 0xff3020, 0.65, 1.3, 2.32, 2.6));
  g.add(mesh(gBox(1.9, 2.0, 3.0), mat(0xd2452a, { rough: 0.5 }), 0, 1.35, 0.6));
  return { obj: g, hw: 1.02, y0: 0, y1: 2.62, hl: 2.7, action: 'block' };
};

T.boulder = (v = 0) => {
  const g = new THREE.Group();
  const rock = mat(0x7e7468, { rough: 1.0, flat: true });
  const snow = mat(0xf2f6fb, { rough: 0.85 });
  const r = mesh(asteroidGeo(21 + (v % 3)), rock, 0, 0.78, 0);
  r.scale.set(1.02, 0.98, 1.0);
  g.add(r);
  const cap = mesh(gSph(0.62, 12), snow, 0, 1.25, 0.02);
  cap.scale.set(1.05, 0.42, 1.02);
  g.add(cap);
  const c1 = mesh(gSph(0.2, 8), snow, 0.55, 0.52, 0.4);
  g.add(c1);
  return {
    obj: g,
    hw: 0.86,
    y0: 0,
    y1: 1.68,
    hl: 0.86,
    action: 'block',
    update(t, dt) {
      r.rotation.x += dt * 1.6;
      r.rotation.z += dt * 0.3;
    },
  };
};

T.icePillar = (v = 0) => {
  const g = new THREE.Group();
  const im = uniqueMat(0xcfefff, { emissive: 0x5fb8ff, ei: 0.28, rough: 0.06, metal: 0.15, trans: true, opacity: 0.9 });
  const im2 = uniqueMat(0xe8f8ff, { emissive: 0x8fd0ff, ei: 0.25, rough: 0.06, metal: 0.1, trans: true, opacity: 0.92 });
  const cols = [[0, 1.15, 0, 0.62, 2.5, 0.55, 0.05], [-0.5, 0.72, 0.15, 0.32, 1.5, 0.32, -0.25], [0.48, 0.82, -0.12, 0.36, 1.75, 0.34, 0.28], [0.15, 0.45, 0.45, 0.28, 1.0, 0.28, 0.1]];
  cols.forEach((s, i) => {
    const m = mesh(gOcta(0.5), i % 2 ? im2 : im);
    m.position.set(s[0], s[1], s[2]);
    m.scale.set(s[3], s[4], s[5]);
    m.rotation.z = s[6];
    g.add(m);
  });
  const snow = mesh(gSph(0.62, 10), mat(0xf4f8fc, { rough: 0.9 }), 0, 0.14, 0);
  snow.scale.set(1.1, 0.32, 1.0);
  g.add(snow);
  return { obj: g, hw: 0.84, y0: 0, y1: 2.65, hl: 0.62, action: 'block' };
};

T.snowDrift = (v = 0) => {
  const g = new THREE.Group();
  const snow = mat(0xf3f7fc, { rough: 0.88 });
  const shade = mat(0xd6e4f2, { rough: 0.9 });
  const m = mesh(gSph(1, 14), snow, 0, 0.0, 0);
  m.scale.set(0.96, 0.86, 1.05);
  g.add(m);
  const m2 = mesh(gSph(0.42, 10), shade, -0.4, 0.5, -0.2);
  m2.scale.set(1.1, 0.6, 1.0);
  g.add(m2);
  const m3 = mesh(gSph(0.34, 10), snow, 0.45, 0.42, 0.25);
  m3.scale.set(1.1, 0.7, 1.0);
  g.add(m3);
  // little skis stuck in the drift
  const ski = mesh(gBox(0.1, 0.05, 0.9), mat(0xe8483a, { rough: 0.4 }), 0.2, 0.82, 0);
  ski.rotation.z = 0.3;
  g.add(ski);
  const ski2 = mesh(gBox(0.1, 0.05, 0.9), mat(0xf2c41d, { rough: 0.4 }), 0.32, 0.8, 0.1);
  ski2.rotation.z = 0.42;
  g.add(ski2);
  return { obj: g, hw: 0.95, y0: 0, y1: 0.86, hl: 1.02, action: 'jump' };
};

T.icicleArch = () => {
  const g = new THREE.Group();
  const ice = uniqueMat(0xcfefff, { emissive: 0x5fb8ff, ei: 0.3, rough: 0.05, metal: 0.1, trans: true, opacity: 0.9 });
  const stone = mat(0x8f97a2, { rough: 0.85 });
  for (const sx of [-1.06, 1.06]) {
    g.add(mesh(gBox(0.2, 2.5, 0.22), stone, sx, 1.25, 0));
    g.add(mesh(gSph(0.3, 8), mat(0xf4f8fc, { rough: 0.9 }), sx, 2.45, 0));
  }
  g.add(mesh(gBox(2.3, 0.3, 0.34), stone, 0, 2.12, 0));
  const n = 11;
  for (let i = 0; i < n; i++) {
    const x = -0.95 + (i / (n - 1)) * 1.9;
    const h = 0.45 + ((i * 53) % 10) * 0.055;
    const c = mesh(gCone(0.085, h, 8), ice, x, 1.97 - h / 2, (i % 3 - 1) * 0.06);
    c.rotation.x = Math.PI;
    g.add(c);
  }
  g.add(mesh(gBox(2.0, 0.08, 0.42), ice, 0, 1.99, 0));
  return { obj: g, hw: 1.06, y0: 1.14, y1: 2.55, hl: 0.36, action: 'slide' };
};

T.gondola = () => {
  const g = new THREE.Group();
  const metal = mat(0x9aa3ad, { rough: 0.4, metal: 0.65 });
  const cabin = mat(0xd23b3b, { rough: 0.4, metal: 0.25 });
  g.add(mesh(gBox(2.6, 0.05, 0.05), metal, 0, 2.62, 0));
  g.add(mesh(gBox(0.3, 0.25, 0.3), metal, 0, 2.48, 0));
  g.add(mesh(gBox(0.07, 0.5, 0.07), metal, 0, 2.2, 0));
  g.add(mesh(gBox(0.95, 0.8, 0.8), cabin, 0, 1.6, 0));
  g.add(mesh(gBox(0.97, 0.34, 0.82), mat(0x0c141d, { rough: 0.1, metal: 0.6 }), 0, 1.72, 0));
  g.add(mesh(gBox(1.0, 0.08, 0.85), mat(0x2a2e36, { rough: 0.5 }), 0, 1.18, 0));
  for (const sx of [-0.3, 0.3]) g.add(lightBar(0.12, 0.12, 0.04, 0xfff0c0, sx, 1.35, 0.42, 1.8));
  g.add(lightBar(0.1, 0.1, 0.1, 0xff3030, 0, 2.72, 0, 2.6));
  return {
    obj: g,
    hw: 1.02,
    y0: 1.15,
    y1: 2.62,
    hl: 0.45,
    action: 'slide',
    update(t) {
      g.rotation.z = Math.sin(t * 1.8) * 0.06;
      g.position.x = Math.sin(t * 1.2) * 0.05;
    },
  };
};

// ================= KITS =================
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
  // stamp initial transform & shadows
  res.obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
    }
  });
  return res;
}

// ================= PICKUPS =================
const PICK = {};
PICK.coin = () => {
  const g = new THREE.Group();
  const gold = mat(0xffd34d, { rough: 0.25, metal: 0.75, emissive: 0xff9d00, ei: 0.85 });
  const gold2 = mat(0xffe98a, { rough: 0.2, metal: 0.8, emissive: 0xffc400, ei: 0.7 });
  const c = mesh(gCyl(0.32, 0.32, 0.08, 20), gold);
  c.rotation.x = Math.PI / 2;
  g.add(c);
  const ring = mesh(gTor(0.32, 0.055, 8, 22), gold2);
  g.add(ring);
  const star = mesh(gOcta(0.14), gold2, 0, 0, -0.05);
  star.scale.set(1, 1, 0.35);
  g.add(star);
  return {
    obj: g,
    hw: 0.6,
    hl: 0.7,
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
    obj: g,
    hw: 0.7,
    hl: 0.8,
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
    obj: g,
    hw: 0.7,
    hl: 0.8,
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
  arc.rotation.z = 0;
  g.add(arc);
  for (const sx of [-1, 1]) {
    const tip = mesh(gBox(0.2, 0.2, 0.2), blue, sx * 0.3, -0.1, 0);
    g.add(tip);
  }
  g.add(glowSprite(0xff5a5a, 1.8));
  return {
    obj: g,
    hw: 0.7,
    hl: 0.8,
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
  const outer = mesh(gTor(0.95, 0.085, 10, 30), pu);
  g.add(outer);
  const inner = mesh(gTor(0.72, 0.045, 8, 26), cy);
  g.add(inner);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    { const _m = mesh(gBox(0.18, 0.06, 0.08), cy, Math.cos(a) * 0.84, Math.sin(a) * 0.84, 0); _m.rotation.z = a; g.add(_m); }
  }
  g.add(glowSprite(0xa070ff, 3.2));
  return {
    obj: g,
    hw: 1.0,
    hl: 0.6,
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
