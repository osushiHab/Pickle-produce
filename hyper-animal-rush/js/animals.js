// Realistic procedural 3D animals with articulated skeletons, fur/feather PBR coats & life-like running gaits
import { THREE, gBox, gCyl, gSph, gCone, gCap, gTor, gOcta, gTube, gExtrude, loftGeo, mat, mesh, clamp, lerp, shadows } from './util.js';
import { coatMat, skinMat, COATS } from './coat.js';

export const ANIMALS = [
  { id: 'cheetah', name: 'チーター', emoji: '🐆', tag: '王道バランス', desc: 'しなやかな体で風を切るスプリンター。', accent: '#f5b041' },
  { id: 'shiba', name: '柴犬', emoji: '🐕', tag: '元気いっぱい', desc: '巻きしっぽとぴょこぴょこ耳がかわいい和犬。', accent: '#e08c3c' },
  { id: 'penguin', name: 'ペンギン', emoji: '🐧', tag: 'スライド名人', desc: '腹ばい滑走がきまる高速スライダー。', accent: '#7fb7ff' },
  { id: 'rabbit', name: 'ウサギ', emoji: '🐇', tag: '軽快ジャンプ', desc: '大きな耳をなびかせてぴょんぴょん跳ねる。', accent: '#f4efe6' },
  { id: 'lion', name: 'ライオン', emoji: '🦁', tag: '百獣の王', desc: 'フサフサのたてがみをなびかせる迫力の走り。', accent: '#e0a63d' },
  { id: 'redpanda', name: 'レッサーパンダ', emoji: '🦝', tag: 'ふわふわ縞しっぽ', desc: '縞もようの大きなしっぽがトレードマーク。', accent: '#c85d31' },
  { id: 'falcon', name: 'ハヤブサ', emoji: '🦅', tag: '空の弾丸', desc: '翼を広げて低空を駆け抜ける空のスプリンター。', accent: '#6f8fb8' },
  { id: 'polar', name: 'シロクマ', emoji: '🐻', tag: 'ずっしり豪快', desc: '北極の大物。ずっしり重厚な走り。', accent: '#eaf2fa' },
];

const L = (rings, seg, axis, material) => mesh(loftGeo(rings, seg, axis), material);
const fur = (k) => coatMat(k, COATS[k]);

// ---------- limb segment (lofted along -Y from the joint origin) ----------
function segRings(len, r0, r1, zs = 1, bulge = 0.04) {
  const mid = ((r0 + r1) / 2) * (1 + bulge);
  return [
    { y: 0, rx: r0, ry: r0 * zs },
    { y: -len * 0.35, rx: r0 * 0.82 + mid * 0.18, ry: (r0 * 0.82 + mid * 0.18) * zs },
    { y: -len * 0.7, rx: mid * 0.5 + r1 * 0.5, ry: (mid * 0.5 + r1 * 0.5) * zs },
    { y: -len, rx: r1, ry: r1 * zs },
  ];
}

// leg: joints chain with paw.  segs: [{len,r0,r1,mat,zs}], bases: rotations (x) per joint
function makeLeg(o) {
  const root = new THREE.Group();
  root.position.set(o.x, o.y, o.z);
  root.rotation.x = o.bases[0] || 0;
  const joints = [root];
  let cur = root;
  for (let i = 0; i < o.segs.length; i++) {
    const s = o.segs[i];
    if (i > 0) {
      const g = new THREE.Group();
      g.position.y = -o.segs[i - 1].len;
      g.rotation.x = o.bases[i] || 0;
      cur.add(g);
      joints.push(g);
      cur = g;
    }
    cur.add(L(segRings(s.len, s.r0, s.r1, s.zs ?? 1, s.bulge ?? 0.05), 10, 'y', s.mat));
  }
  const last = o.segs[o.segs.length - 1];
  const paw = new THREE.Group();
  paw.position.y = -last.len;
  paw.rotation.x = o.pawBase ?? 0;
  cur.add(paw);
  const pr = o.paw.r;
  const pm = o.paw.mat;
  const main = mesh(gSph(pr, 12), pm);
  main.scale.set(o.paw.w ?? 1.0, 0.62, o.paw.len ?? 1.5);
  main.position.set(0, -pr * 0.22, -pr * ((o.paw.len ?? 1.5) - 0.62) * 0.42);
  paw.add(main);
  const nToes = o.paw.toes ?? 0;
  for (let t = 0; t < nToes; t++) {
    const u = nToes === 1 ? 0 : t / (nToes - 1) - 0.5;
    const toe = mesh(gSph(pr * 0.36, 8), pm);
    toe.position.set(u * pr * 1.5, -pr * 0.36, -pr * (o.paw.len ?? 1.5) * 0.82);
    toe.scale.set(1, 0.72, 1.35);
    paw.add(toe);
    if (o.paw.claw) {
      const c = mesh(gCone(pr * 0.12, pr * 0.42, 6), o.paw.claw);
      c.position.set(u * pr * 1.5, -pr * 0.5, -pr * ((o.paw.len ?? 1.5) * 0.82 + 0.3));
      c.rotation.x = -Math.PI / 2 - 0.45;
      paw.add(c);
    }
  }
  if (o.paw.pad) {
    const pad = mesh(gSph(pr * 0.62, 8), o.paw.pad);
    pad.scale.set(1.15, 0.32, 1.3);
    pad.position.set(0, -pr * 0.62, -pr * 0.22);
    paw.add(pad);
  }
  return { root, joints, paw, front: !!o.front, side: o.side, base: o.bases.slice(0), pawBase: o.pawBase ?? 0, x: o.x, z: o.z };
}

// multi-segment tail along +Z
function makeTail(o) {
  const root = new THREE.Group();
  root.position.set(o.x, o.y, o.z);
  const segs = [];
  let cur = root;
  for (let i = 0; i < o.lens.length; i++) {
    const g = new THREE.Group();
    if (i > 0) g.position.z = o.lens[i - 1];
    g.rotation.x = o.bases[i] || 0;
    cur.add(g);
    cur = g;
    const len = o.lens[i];
    const r0 = o.radii[i];
    const r1 = o.radii[i + 1] ?? r0 * 0.8;
    g.add(
      L(
        [
          { z: 0, rx: r0, ry: r0 * (o.zs ?? 1) },
          { z: len * 0.25, rx: r0 * 1.04 + r1 * 0.04, ry: (r0 * 1.04 + r1 * 0.04) * (o.zs ?? 1) },
          { z: len * 0.75, rx: r0 * 0.5 + r1 * 0.55, ry: (r0 * 0.5 + r1 * 0.55) * (o.zs ?? 1) },
          { z: len, rx: r1, ry: r1 * (o.zs ?? 1) },
        ],
        12,
        'z',
        o.mat
      )
    );
    segs.push(g);
  }
  if (o.tip) {
    const g = segs[segs.length - 1];
    const tip = mesh(gSph(o.tipR ?? 0.06, 12), o.tip);
    tip.position.z = o.lens[o.lens.length - 1] * 0.98;
    if (o.tipLen) tip.scale.set(1, 1, o.tipLen);
    g.add(tip);
  }
  return { root, segs, base: (o.bases || []).slice() };
}

// realistic eye (glossy eyeball + iris + pupil + highlight + optional lid)
function makeEye(parent, o) {
  const { x, y, z, r = 0.03, iris = '#b8860b', side = 1, ang = 0.5, lidMat, lidTilt = 0.55, ring } = o;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = -side * ang;
  g.add(mesh(gSph(r, 14), skinMat('eye_ball', 0x0a0806, { rough: 0.05, metal: 0.15 })));
  const ir = mesh(gSph(r * 0.7, 12), skinMat('eye_iris_' + iris, iris, { rough: 0.2, emissive: iris, ei: 0.18 }));
  ir.position.z = -r * 0.74;
  ir.scale.set(1, 1, 0.45);
  g.add(ir);
  const pu = mesh(gSph(r * 0.4, 10), skinMat('eye_pupil', 0x040404, { rough: 0.08 }));
  pu.position.z = -r * 0.98;
  pu.scale.set(1, 1, 0.5);
  g.add(pu);
  const hl = mesh(gSph(r * 0.17, 6), skinMat('eye_hl', 0xffffff, { emissive: 0xffffff, ei: 1.8, rough: 0.2 }));
  hl.position.set(r * 0.24, r * 0.26, -r * 1.02);
  g.add(hl);
  if (ring) {
    const rr = mesh(gTor(r * 1.02, r * 0.16, 6, 14), ring);
    rr.position.z = -r * 0.55;
    g.add(rr);
  }
  if (lidMat) {
    const lid = mesh(new THREE.SphereGeometry(r * 1.13, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.46), lidMat);
    lid.rotation.x = lidTilt;
    g.add(lid);
  }
  parent.add(g);
  return g;
}

// triangular / conical ear pivot
function makeEar(parent, o) {
  const ear = new THREE.Group();
  ear.position.set(o.x, o.y, o.z);
  ear.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
  const outer = mesh(gCone(o.r, o.h, 10), o.mat);
  outer.position.y = o.h * 0.5;
  outer.scale.set(1, 1, o.zs ?? 0.5);
  ear.add(outer);
  if (o.innerMat) {
    const inner = mesh(gCone(o.r * (o.innerS ?? 0.58), o.h * (o.innerS ?? 0.58) * 0.92, 8), o.innerMat);
    inner.position.set(0, o.h * 0.47, -o.r * 0.34);
    inner.scale.set(1, 1, (o.zs ?? 0.5) * 0.5);
    ear.add(inner);
  }
  parent.add(ear);
  return ear;
}

function makeRoundEar(parent, o) {
  const ear = new THREE.Group();
  ear.position.set(o.x, o.y, o.z);
  ear.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
  const outer = mesh(gSph(o.r, 12), o.mat);
  outer.scale.set(1, 1.05, o.zs ?? 0.5);
  outer.position.y = o.r * 0.75;
  ear.add(outer);
  if (o.innerMat) {
    const inner = mesh(gSph(o.r * 0.62, 10), o.innerMat);
    inner.scale.set(1, 1, (o.zs ?? 0.5) * 0.5);
    inner.position.set(0, o.r * 0.72, -o.r * 0.3);
    ear.add(inner);
  }
  parent.add(ear);
  return ear;
}

function whiskers(parent, pts, matW) {
  for (const [x, y, z, dx, dz] of pts) {
    const w = mesh(gBox(0.006, 0.006, 0.16), matW);
    w.position.set(x, y, z);
    w.rotation.y = Math.atan2(dx, dz);
    w.position.x += dx * 0.07;
    w.position.z += dz * 0.07;
    parent.add(w);
  }
}

// ============================================================
// 1. CHEETAH — lean sprinting build, deep chest, tucked waist, tear marks, long ringed tail
// ============================================================
function buildCheetah() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const BY = 0.68;
  body.position.y = BY;
  const rig = new THREE.Group();
  rig.position.y = -BY;
  body.add(rig);
  group.add(body);

  const cBody = fur('cheetah_body'),
    cPlain = fur('cheetah_plain'),
    cBelly = fur('cheetah_belly'),
    cTail = fur('cheetah_tail');
  const dark = skinMat('cheetah_dark', 0x1a130c, { rough: 0.65 });
  const noseM = skinMat('nose_black', 0x14110f, { rough: 0.28, metal: 0.05 });
  const clawM = skinMat('claw_dark', 0x2a241c, { rough: 0.4 });

  // torso (lofted, back -> chest)
  rig.add(
    L(
      [
        { z: 0.62, y: 0.735, rx: 0.115, ry: 0.135 },
        { z: 0.53, y: 0.745, rx: 0.17, ry: 0.205 },
        { z: 0.36, y: 0.74, rx: 0.152, ry: 0.18 },
        { z: 0.14, y: 0.725, rx: 0.172, ry: 0.215 },
        { z: -0.12, y: 0.725, rx: 0.198, ry: 0.25 },
        { z: -0.38, y: 0.745, rx: 0.196, ry: 0.262 },
        { z: -0.56, y: 0.795, rx: 0.152, ry: 0.205 },
        { z: -0.68, y: 0.85, rx: 0.118, ry: 0.155 },
      ],
      18,
      'z',
      cBody
    )
  );
  // neck
  rig.add(
    L(
      [
        { z: -0.60, y: 0.83, rx: 0.118, ry: 0.155 },
        { z: -0.72, y: 0.95, rx: 0.10, ry: 0.128 },
        { z: -0.84, y: 1.06, rx: 0.088, ry: 0.105 },
        { z: -0.93, y: 1.145, rx: 0.085, ry: 0.098 },
      ],
      14,
      'z',
      cPlain
    )
  );
  // chest cream patch
  const chest = mesh(gSph(0.1, 12), cBelly);
  chest.position.set(0, 0.72, -0.44);
  chest.scale.set(1.25, 1.3, 0.75);
  rig.add(chest);

  // ---- head ----
  const head = new THREE.Group();
  head.position.set(0, 1.175, -0.985);
  rig.add(head);
  const skull = mesh(gSph(0.135, 18), cPlain);
  skull.scale.set(0.94, 0.95, 1.08);
  head.add(skull);
  for (const s of [-1, 1]) {
    const cheek = mesh(gSph(0.066, 12), cBelly);
    cheek.position.set(s * 0.062, -0.04, -0.052);
    cheek.scale.set(0.92, 0.95, 0.9);
    head.add(cheek);
  }
  const muzz = L(
    [
      { z: -0.03, y: -0.026, rx: 0.088, ry: 0.076 },
      { z: -0.105, y: -0.042, rx: 0.074, ry: 0.06 },
      { z: -0.165, y: -0.05, rx: 0.058, ry: 0.047 },
      { z: -0.205, y: -0.048, rx: 0.04, ry: 0.034 },
    ],
    14,
    'z',
    cBelly
  );
  head.add(muzz);
  // nose bridge (coat-color strip on top of muzzle)
  const bridge = L(
    [
      { z: -0.04, y: 0.018, rx: 0.056, ry: 0.034 },
      { z: -0.12, y: -0.006, rx: 0.046, ry: 0.024 },
      { z: -0.185, y: -0.02, rx: 0.032, ry: 0.016 },
    ],
    10,
    'z',
    cPlain
  );
  head.add(bridge);
  const nose = mesh(gSph(0.031, 12), noseM);
  nose.position.set(0, -0.032, -0.222);
  nose.scale.set(1.18, 0.82, 0.85);
  head.add(nose);
  // mouth line
  const mouth = mesh(gBox(0.052, 0.008, 0.012), dark);
  mouth.position.set(0, -0.078, -0.2);
  head.add(mouth);
  for (const s of [-1, 1]) {
    const lip = mesh(gBox(0.05, 0.009, 0.012), dark);
    lip.position.set(s * 0.036, -0.066, -0.18);
    lip.rotation.y = s * 0.55;
    head.add(lip);
    const pad = mesh(gSph(0.034, 10), cBelly);
    pad.position.set(s * 0.03, -0.062, -0.178);
    pad.scale.set(1.05, 0.8, 0.95);
    head.add(pad);
    // tear mark: black stripe from inner eye corner down to mouth corner
    const tear = mesh(gTube([[s * 0.052, 0.03, -0.135], [s * 0.058, -0.012, -0.152], [s * 0.05, -0.05, -0.168], [s * 0.036, -0.072, -0.175]], 0.0075, 5, 12), dark);
    head.add(tear);
    makeEye(head, { x: s * 0.083, y: 0.032, z: -0.098, r: 0.033, iris: '#c98a1e', side: s, ang: 0.52, lidMat: cPlain, lidTilt: 0.42 });
    // brow
    const brow = mesh(gSph(0.03, 8), cPlain);
    brow.position.set(s * 0.076, 0.075, -0.108);
    brow.scale.set(1.1, 0.55, 1.2);
    head.add(brow);
    whiskers(head, [[s * 0.062, -0.055, -0.175, s * 0.7, 0.25], [s * 0.066, -0.066, -0.17, s * 0.85, 0.1], [s * 0.064, -0.076, -0.165, s * 0.75, -0.1]], skinMat('whisker', 0xf4f1e8, { rough: 0.5 }));
  }
  const ears = [];
  for (const s of [-1, 1]) {
    ears.push(makeRoundEar(head, { x: s * 0.1, y: 0.098, z: 0.025, r: 0.052, mat: cPlain, innerMat: dark, zs: 0.42, rz: -s * 0.3, rx: -0.08 }));
  }

  // ---- legs ----
  const legs = {};
  const basesF = [0.12, -0.26, 0.16, 0];
  const basesB = [0.3, -0.72, 0.52, 0.04];
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    legs['f' + side] = makeLeg({
      x: s * 0.132, y: 0.665, z: -0.385, side: s, front: true, bases: basesF, pawBase: 0.02,
      segs: [
        { len: 0.235, r0: 0.078, r1: 0.055, mat: cPlain, zs: 1.08 },
        { len: 0.25, r0: 0.05, r1: 0.036, mat: cPlain, zs: 1.05 },
        { len: 0.055, r0: 0.036, r1: 0.036, mat: cBelly, zs: 1.05 },
      ],
      paw: { mat: cBelly, r: 0.052, w: 0.98, len: 1.55, toes: 3, claw: clawM, pad: dark },
    });
    legs['b' + side] = makeLeg({
      x: s * 0.148, y: 0.665, z: 0.455, side: s, front: false, bases: basesB, pawBase: -0.04,
      segs: [
        { len: 0.255, r0: 0.1, r1: 0.062, mat: cPlain, zs: 1.42, bulge: 0.1 },
        { len: 0.24, r0: 0.058, r1: 0.037, mat: cPlain, zs: 1.1 },
        { len: 0.165, r0: 0.036, r1: 0.034, mat: cPlain, zs: 1.05 },
      ],
      paw: { mat: cBelly, r: 0.052, w: 0.98, len: 1.6, toes: 3, claw: clawM, pad: dark },
    });
    rig.add(legs['f' + side].root, legs['b' + side].root);
  }

  // ---- tail (long, ringed, white-tipped) ----
  const tail = makeTail({
    x: 0, y: 0.765, z: 0.6,
    lens: [0.17, 0.17, 0.16, 0.15, 0.15, 0.13],
    radii: [0.05, 0.047, 0.045, 0.042, 0.038, 0.034, 0.028],
    bases: [-0.52, -0.16, 0.02, 0.14, 0.18, 0.2],
    mat: cTail, tip: cBelly, tipR: 0.045, zs: 1.0,
  });
  rig.add(tail.root);

  return {
    group, body, baseY: BY, kind: 'quad', legs, ears, earBase: [-0.1, -0.1], tail, tailSegs: tail.segs, tailBase: -0.52,
    head, headBase: 0, scale: 1.0, slideDrop: 0.29, slideTilt: -0.2, legAmp: 0.95, stride: 0.92, bendF: 1.25, bendH: 1.15,
    bob: 0.06, tailAmp: 0.12, earFlop: 0.1, ground: true,
  };
}

// ============================================================
// 2. SHIBA INU — compact spitz, thick ruff, triangular ears, curled tail
// ============================================================
function buildShiba() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const BY = 0.46;
  body.position.y = BY;
  const rig = new THREE.Group();
  rig.position.y = -BY;
  body.add(rig);
  group.add(body);

  const sBody = fur('shiba_body'), sPlain = fur('shiba_plain'), sCream = fur('shiba_cream');
  const dark = skinMat('shiba_dark', 0x1c1512, { rough: 0.6 });
  const noseM = skinMat('nose_black', 0x14110f, { rough: 0.28, metal: 0.05 });

  rig.add(
    L(
      [
        { z: 0.43, y: 0.47, rx: 0.125, ry: 0.145 },
        { z: 0.34, y: 0.485, rx: 0.185, ry: 0.21 },
        { z: 0.14, y: 0.48, rx: 0.192, ry: 0.22 },
        { z: -0.1, y: 0.48, rx: 0.195, ry: 0.225 },
        { z: -0.31, y: 0.505, rx: 0.178, ry: 0.212 },
        { z: -0.46, y: 0.56, rx: 0.135, ry: 0.17 },
        { z: -0.55, y: 0.63, rx: 0.125, ry: 0.15 },
      ],
      18,
      'z',
      sBody
    )
  );
  // thick neck ruff (white chest)
  const ruff = L(
    [
      { z: -0.44, y: 0.57, rx: 0.148, ry: 0.175 },
      { z: -0.54, y: 0.66, rx: 0.152, ry: 0.17 },
      { z: -0.64, y: 0.75, rx: 0.115, ry: 0.13 },
      { z: -0.7, y: 0.8, rx: 0.1, ry: 0.11 },
    ],
    16,
    'z',
    sCream
  );
  rig.add(ruff);
  const chest = mesh(gSph(0.135, 12), sCream);
  chest.position.set(0, 0.53, -0.36);
  chest.scale.set(1.05, 1.15, 0.72);
  rig.add(chest);

  // head
  const head = new THREE.Group();
  head.position.set(0, 0.875, -0.735);
  rig.add(head);
  const skull = mesh(gSph(0.155, 18), sPlain);
  skull.scale.set(1.0, 0.95, 1.0);
  head.add(skull);
  for (const s of [-1, 1]) {
    const cheek = mesh(gSph(0.096, 12), sCream);
    cheek.position.set(s * 0.078, -0.046, -0.052);
    cheek.scale.set(0.98, 0.92, 0.88);
    head.add(cheek);
  }
  const muzz = L(
    [
      { z: -0.04, y: -0.03, rx: 0.088, ry: 0.078 },
      { z: -0.11, y: -0.048, rx: 0.07, ry: 0.06 },
      { z: -0.165, y: -0.048, rx: 0.055, ry: 0.048 },
      { z: -0.195, y: -0.042, rx: 0.036, ry: 0.032 },
    ],
    14,
    'z',
    sCream
  );
  head.add(muzz);
  const bridge = L(
    [
      { z: -0.03, y: 0.024, rx: 0.06, ry: 0.04 },
      { z: -0.1, y: 0.0, rx: 0.048, ry: 0.028 },
      { z: -0.16, y: -0.014, rx: 0.034, ry: 0.02 },
    ],
    10,
    'z',
    sPlain
  );
  head.add(bridge);
  const nose = mesh(gSph(0.031, 12), noseM);
  nose.position.set(0, -0.026, -0.212);
  nose.scale.set(1.18, 0.86, 0.88);
  head.add(nose);
  const mouth = mesh(gBox(0.05, 0.008, 0.012), dark);
  mouth.position.set(0, -0.078, -0.188);
  head.add(mouth);
  for (const s of [-1, 1]) {
    const lip = mesh(gBox(0.045, 0.009, 0.012), dark);
    lip.position.set(s * 0.03, -0.066, -0.172);
    lip.rotation.y = s * 0.5;
    head.add(lip);
    // cream eyebrow dots
    const brow = mesh(gSph(0.022, 8), sCream);
    brow.position.set(s * 0.055, 0.07, -0.13);
    brow.scale.set(1.15, 0.8, 0.8);
    head.add(brow);
    makeEye(head, { x: s * 0.072, y: 0.026, z: -0.118, r: 0.028, iris: '#4a2a12', side: s, ang: 0.46, lidMat: sPlain, lidTilt: 0.35 });
    const pad = mesh(gSph(0.03, 8), sCream);
    pad.position.set(s * 0.028, -0.06, -0.168);
    pad.scale.set(1.05, 0.8, 0.9);
    head.add(pad);
  }
  const ears = [];
  for (const s of [-1, 1]) {
    ears.push(makeEar(head, { x: s * 0.088, y: 0.105, z: 0.0, r: 0.072, h: 0.175, mat: sPlain, innerMat: sCream, zs: 0.42, rz: -s * 0.2, rx: 0.08, innerS: 0.55 }));
  }

  // legs
  const legs = {};
  const basesF = [0.08, -0.2, 0.12, 0], basesB = [0.26, -0.62, 0.46, 0.05];
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    legs['f' + side] = makeLeg({
      x: s * 0.115, y: 0.44, z: -0.295, side: s, front: true, bases: basesF, pawBase: 0.02,
      segs: [
        { len: 0.15, r0: 0.075, r1: 0.056, mat: sPlain, zs: 1.05 },
        { len: 0.165, r0: 0.054, r1: 0.04, mat: sCream, zs: 1.05 },
        { len: 0.045, r0: 0.04, r1: 0.04, mat: sCream },
      ],
      paw: { mat: sCream, r: 0.052, w: 1.0, len: 1.4, toes: 3, claw: dark, pad: dark },
    });
    legs['b' + side] = makeLeg({
      x: s * 0.125, y: 0.44, z: 0.305, side: s, front: false, bases: basesB, pawBase: -0.04,
      segs: [
        { len: 0.17, r0: 0.092, r1: 0.062, mat: sPlain, zs: 1.25, bulge: 0.08 },
        { len: 0.16, r0: 0.058, r1: 0.042, mat: sPlain, zs: 1.08 },
        { len: 0.115, r0: 0.04, r1: 0.038, mat: sCream, zs: 1.05 },
      ],
      paw: { mat: sCream, r: 0.052, w: 1.0, len: 1.42, toes: 3, claw: dark, pad: dark },
    });
    rig.add(legs['f' + side].root, legs['b' + side].root);
  }

  // curled fluffy tail
  const tail = makeTail({
    x: 0, y: 0.6, z: 0.405,
    lens: [0.095, 0.095, 0.09, 0.085, 0.075],
    radii: [0.05, 0.062, 0.066, 0.062, 0.05, 0.03],
    bases: [-0.95, -0.78, -0.66, -0.42, -0.18],
    mat: sPlain, tip: sCream, tipR: 0.055, zs: 0.92,
  });
  rig.add(tail.root);

  return {
    group, body, baseY: BY, kind: 'quad', legs, ears, earBase: [0.08, 0.08], tail, tailSegs: tail.segs, tailBase: -0.95,
    head, headBase: 0, scale: 0.98, slideDrop: 0.24, slideTilt: -0.18, legAmp: 1.0, stride: 0.86, bendF: 1.2, bendH: 1.1,
    bob: 0.075, tailAmp: 0.05, earFlop: 0.16, tailCurl: true, ground: true,
  };
}

// ============================================================
// 3. PENGUIN — egg-shaped lofted body, feathered texture, webbed feet, flippers
// ============================================================
function buildPenguin() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const BY = 0.62;
  body.position.y = BY;
  const rig = new THREE.Group();
  rig.position.y = -BY;
  body.add(rig);
  group.add(body);

  const pBack = fur('penguin_back'), pBelly = fur('penguin_belly'), pHead = fur('penguin_head'), pFace = fur('penguin_face'), pFlip = fur('penguin_flipper');
  const orange = skinMat('penguin_orange', 0xf28c1c, { rough: 0.38, metal: 0.05 });
  const orangeD = skinMat('penguin_orange_d', 0xd06e10, { rough: 0.45 });
  const dark = skinMat('penguin_dark', 0x0a0f16, { rough: 0.4 });

  // body: black back + white belly via one coat texture (axis Y: u=0.75 faces -Z front)
  const bodyMat = coatMat('penguin_body', { ...COATS.penguin_back, baseBelly: '#f5f7f9', bellyW: 0.155 });
  rig.add(
    L(
      [
        { y: 0.07, rx: 0.135, ry: 0.15 },
        { y: 0.16, rx: 0.235, ry: 0.215 },
        { y: 0.36, rx: 0.295, ry: 0.255 },
        { y: 0.58, rx: 0.3, ry: 0.26 },
        { y: 0.78, rx: 0.262, ry: 0.235 },
        { y: 0.94, rx: 0.205, ry: 0.19 },
        { y: 1.04, rx: 0.155, ry: 0.15 },
        { y: 1.09, rx: 0.12, ry: 0.12 },
      ],
      20,
      'y',
      bodyMat
    )
  );
  // white chest front bulge
  const belly = mesh(gSph(0.26, 16), pBelly);
  belly.position.set(0, 0.6, -0.145);
  belly.scale.set(0.82, 1.35, 0.55);
  rig.add(belly);

  // head
  const head = new THREE.Group();
  head.position.set(0, 1.21, -0.025);
  rig.add(head);
  const skull = mesh(gSph(0.165, 18), pHead);
  skull.scale.set(0.96, 0.95, 1.02);
  head.add(skull);
  for (const s of [-1, 1]) {
    const face = mesh(gSph(0.078, 12), pFace);
    face.position.set(s * 0.058, -0.01, -0.108);
    face.scale.set(0.82, 1.05, 0.52);
    head.add(face);
  }
  const throat = mesh(gSph(0.085, 12), pFace);
  throat.position.set(0, -0.112, -0.08);
  throat.scale.set(1.0, 0.6, 0.62);
  head.add(throat);
  for (const s of [-1, 1]) {
    makeEye(head, { x: s * 0.066, y: 0.036, z: -0.142, r: 0.026, iris: '#3a2410', side: s, ang: 0.32, ring: pFace });
  }
  // beak (upper + lower)
  head.add(
    L(
      [
        { z: -0.135, y: -0.02, rx: 0.054, ry: 0.05 },
        { z: -0.19, y: -0.03, rx: 0.046, ry: 0.038 },
        { z: -0.245, y: -0.048, rx: 0.03, ry: 0.022 },
        { z: -0.285, y: -0.074, rx: 0.012, ry: 0.01 },
      ],
      12,
      'z',
      orange
    )
  );
  head.add(
    L(
      [
        { z: -0.135, y: -0.062, rx: 0.04, ry: 0.022 },
        { z: -0.2, y: -0.068, rx: 0.03, ry: 0.016 },
        { z: -0.24, y: -0.078, rx: 0.012, ry: 0.01 },
      ],
      10,
      'z',
      orangeD
    )
  );
  // nostril line
  head.add(mesh(gBox(0.05, 0.008, 0.01), dark, 0, -0.052, -0.232));

  // flippers (flat paddles, pivot at shoulder)
  const flippers = [];
  for (const s of [-1, 1]) {
    const fg = new THREE.Group();
    fg.position.set(s * 0.245, 0.93, 0.01);
    fg.rotation.z = s * 0.26;
    fg.rotation.x = 0.06;
    fg.add(
      L(
        [
          { y: 0.03, rx: 0.038, ry: 0.085 },
          { y: -0.14, rx: 0.04, ry: 0.105 },
          { y: -0.34, rx: 0.034, ry: 0.085 },
          { y: -0.52, rx: 0.024, ry: 0.055 },
          { y: -0.63, rx: 0.01, ry: 0.022 },
        ],
        12,
        'y',
        pFlip
      )
    );
    // shoulder blend
    const sh = mesh(gSph(0.09, 10), pBack);
    sh.position.set(0, 0.0, 0);
    sh.scale.set(0.6, 0.9, 1.0);
    fg.add(sh);
    rig.add(fg);
    flippers.push(fg);
  }

  // webbed feet
  const feet = [];
  for (const s of [-1, 1]) {
    const fg = new THREE.Group();
    fg.position.set(s * 0.115, 0.062, 0.035);
    const sole = mesh(gSph(0.09, 12), orange);
    sole.position.set(0, -0.02, -0.045);
    sole.scale.set(1.05, 0.32, 1.55);
    fg.add(sole);
    for (let t = -1; t <= 1; t++) {
      const toe = mesh(gCap(0.025, 0.09, 6), orange);
      toe.position.set(t * 0.045, -0.024, -0.155 - (t === 0 ? 0.02 : 0));
      toe.rotation.x = Math.PI / 2;
      toe.rotation.y = t * 0.28;
      toe.scale.set(1, 1, 0.62);
      fg.add(toe);
      const cl = mesh(gCone(0.013, 0.045, 6), dark);
      cl.position.set(t * 0.055, -0.028, -0.215 - (t === 0 ? 0.02 : 0));
      cl.rotation.x = -Math.PI / 2 - 0.25;
      cl.rotation.z = -t * 0.28;
      fg.add(cl);
    }
    rig.add(fg);
    feet.push(fg);
  }

  // tail wedge
  rig.add(
    L(
      [
        { z: 0.16, y: 0.17, rx: 0.1, ry: 0.04 },
        { z: 0.28, y: 0.13, rx: 0.075, ry: 0.032 },
        { z: 0.37, y: 0.075, rx: 0.03, ry: 0.016 },
      ],
      12,
      'z',
      pBack
    )
  );

  return { group, body, baseY: BY, kind: 'penguin', flippers, feet, ears: null, tail: null, scale: 0.96, slideDrop: 0.4, slideTilt: -1.2, ground: true };
}

// ============================================================
// 4. RABBIT — hunched, big hind legs & long ears, cotton tail, bounding hop
// ============================================================
function buildRabbit() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const BY = 0.4;
  body.position.y = BY;
  const rig = new THREE.Group();
  rig.position.y = -BY;
  body.add(rig);
  group.add(body);

  const rBody = fur('rabbit_body'), rPlain = fur('rabbit_plain'), rEar = fur('rabbit_ear');
  const pink = skinMat('rabbit_pink', 0xe88fa0, { rough: 0.45 });
  const dark = skinMat('rabbit_dark', 0x241c1a, { rough: 0.5 });

  rig.add(
    L(
      [
        { z: 0.36, y: 0.43, rx: 0.1, ry: 0.115 },
        { z: 0.27, y: 0.465, rx: 0.16, ry: 0.185 },
        { z: 0.08, y: 0.45, rx: 0.158, ry: 0.192 },
        { z: -0.1, y: 0.435, rx: 0.148, ry: 0.185 },
        { z: -0.25, y: 0.45, rx: 0.138, ry: 0.17 },
        { z: -0.36, y: 0.475, rx: 0.105, ry: 0.13 },
      ],
      18,
      'z',
      rBody
    )
  );
  const chest = mesh(gSph(0.135, 12), rBody);
  chest.position.set(0, 0.47, -0.275);
  chest.scale.set(1.0, 1.15, 0.85);
  rig.add(chest);

  const head = new THREE.Group();
  head.position.set(0, 0.655, -0.43);
  rig.add(head);
  const skull = mesh(gSph(0.135, 18), rPlain);
  skull.scale.set(0.95, 0.92, 1.04);
  head.add(skull);
  for (const s of [-1, 1]) {
    const cheek = mesh(gSph(0.082, 12), rPlain);
    cheek.position.set(s * 0.06, -0.042, -0.05);
    cheek.scale.set(1.0, 0.95, 0.92);
    head.add(cheek);
  }
  head.add(
    L(
      [
        { z: -0.04, y: -0.036, rx: 0.075, ry: 0.068 },
        { z: -0.1, y: -0.05, rx: 0.06, ry: 0.05 },
        { z: -0.155, y: -0.048, rx: 0.042, ry: 0.036 },
      ],
      12,
      'z',
      rPlain
    )
  );
  // split upper lip / nose
  const nose = mesh(gSph(0.026, 12), pink);
  nose.position.set(0, -0.024, -0.172);
  nose.scale.set(1.15, 0.82, 0.85);
  head.add(nose);
  const lip = mesh(gBox(0.012, 0.03, 0.01), pink);
  lip.position.set(0, -0.048, -0.165);
  head.add(lip);
  for (const s of [-1, 1]) {
    makeEye(head, { x: s * 0.088, y: 0.02, z: -0.068, r: 0.036, iris: '#3a1f10', side: s, ang: 0.62, lidMat: rPlain, lidTilt: 0.3 });
    const pad = mesh(gSph(0.026, 8), rPlain);
    pad.position.set(s * 0.026, -0.058, -0.15);
    pad.scale.set(1.05, 0.8, 0.9);
    head.add(pad);
    whiskers(head, [[s * 0.04, -0.052, -0.15, s * 0.85, 0.2], [s * 0.042, -0.062, -0.145, s * 1.0, 0], [s * 0.04, -0.07, -0.14, s * 0.9, -0.2]], skinMat('whisker', 0xf4f1e8, { rough: 0.5 }));
  }
  // long ears
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.052, 0.118, 0.02);
    ear.rotation.set(0.16, -s * 0.14, -s * 0.13);
    ear.add(
      L(
        [
          { y: 0.0, rx: 0.04, ry: 0.03 },
          { y: 0.12, rx: 0.056, ry: 0.032 },
          { y: 0.32, rx: 0.058, ry: 0.03 },
          { y: 0.52, rx: 0.044, ry: 0.025 },
          { y: 0.66, rx: 0.022, ry: 0.016 },
          { y: 0.72, rx: 0.006, ry: 0.006 },
        ],
        12,
        'y',
        rPlain
      )
    );
    const innerEar = L(
      [
        { y: 0.06, rx: 0.03, ry: 0.014 },
        { y: 0.22, rx: 0.04, ry: 0.014 },
        { y: 0.42, rx: 0.036, ry: 0.012 },
        { y: 0.56, rx: 0.02, ry: 0.01 },
      ],
      10,
      'y',
      rEar
    );
    innerEar.position.z = -0.02;
    ear.add(innerEar);
    head.add(ear);
    ears.push(ear);
  }

  // legs
  const legs = {};
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    legs['f' + side] = makeLeg({
      x: s * 0.088, y: 0.4, z: -0.235, side: s, front: true, bases: [0.15, -0.5, 0.4, 0], pawBase: 0,
      segs: [
        { len: 0.095, r0: 0.052, r1: 0.04, mat: rPlain },
        { len: 0.115, r0: 0.04, r1: 0.03, mat: rPlain },
        { len: 0.06, r0: 0.03, r1: 0.03, mat: rPlain },
      ],
      paw: { mat: rPlain, r: 0.036, w: 0.95, len: 1.5, toes: 0 },
    });
    legs['b' + side] = makeLeg({
      x: s * 0.115, y: 0.41, z: 0.225, side: s, front: false, bases: [0.4, -0.95, 0.62, 0.0], pawBase: 0,
      segs: [
        { len: 0.2, r0: 0.11, r1: 0.055, mat: rPlain, zs: 1.5, bulge: 0.12 },
        { len: 0.14, r0: 0.052, r1: 0.035, mat: rPlain, zs: 1.1 },
        { len: 0.125, r0: 0.034, r1: 0.032, mat: rPlain },
      ],
      paw: { mat: rPlain, r: 0.05, w: 1.0, len: 4.2, toes: 0 },
    });
    rig.add(legs['f' + side].root, legs['b' + side].root);
  }

  // cotton tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.55, 0.37);
  for (const [x, y, z, r] of [[0, 0, 0.05, 0.105], [-0.03, 0.02, 0.03, 0.085], [0.03, 0.01, 0.03, 0.085]]) {
    const b = mesh(gSph(r, 12), rPlain);
    b.position.set(x, y, z);
    tail.add(b);
  }
  rig.add(tail);

  return {
    group, body, baseY: BY, kind: 'rabbit', legs, ears, earBase: [0.16, 0.16], tail, tailBase: 0, head, headBase: 0,
    scale: 1.0, slideDrop: 0.22, slideTilt: -0.26, legAmp: 0.9, stride: 0.82, bendF: 1.1, bendH: 0.9, bob: 0.1, earFlop: 0.09, hoppy: true, ground: true,
  };
}

// ============================================================
// 5. LION — heavy build, layered mane, tufted tail, big paws
// ============================================================
function buildLion() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const BY = 0.72;
  body.position.y = BY;
  const rig = new THREE.Group();
  rig.position.y = -BY;
  body.add(rig);
  group.add(body);

  const lBody = fur('lion_body'), lPlain = fur('lion_plain'), lCream = fur('lion_cream'), lMane = fur('lion_mane');
  const dark = skinMat('lion_dark', 0x1e140c, { rough: 0.6 });
  const noseM = skinMat('lion_nose', 0x3a2418, { rough: 0.35 });

  rig.add(
    L(
      [
        { z: 0.58, y: 0.76, rx: 0.15, ry: 0.19 },
        { z: 0.48, y: 0.775, rx: 0.22, ry: 0.26 },
        { z: 0.25, y: 0.77, rx: 0.215, ry: 0.25 },
        { z: -0.02, y: 0.76, rx: 0.238, ry: 0.278 },
        { z: -0.28, y: 0.775, rx: 0.258, ry: 0.3 },
        { z: -0.5, y: 0.81, rx: 0.232, ry: 0.285 },
        { z: -0.64, y: 0.88, rx: 0.18, ry: 0.22 },
      ],
      18,
      'z',
      lBody
    )
  );
  // cream chest
  const chest = mesh(gSph(0.16, 12), lCream);
  chest.position.set(0, 0.72, -0.52);
  chest.scale.set(1.25, 1.4, 0.75);
  rig.add(chest);

  // ---- mane: thick collar loft + layered soft fur locks ----
  const maneG = new THREE.Group();
  maneG.position.set(0, 0, 0);
  rig.add(maneG);
  maneG.add(
    L(
      [
        { z: -0.46, y: 0.9, rx: 0.225, ry: 0.265 },
        { z: -0.56, y: 0.94, rx: 0.3, ry: 0.335 },
        { z: -0.68, y: 1.0, rx: 0.325, ry: 0.355 },
        { z: -0.8, y: 1.07, rx: 0.3, ry: 0.33 },
        { z: -0.9, y: 1.12, rx: 0.235, ry: 0.26 },
        { z: -0.98, y: 1.16, rx: 0.16, ry: 0.18 },
      ],
      20,
      'z',
      lMane
    )
  );
  // soft fur locks hanging downward around the ruff (tapered lofts, oriented along a blended down/out vector)
  const lockGeo = loftGeo(
    [
      { y: 0, rx: 0.072, ry: 0.05 },
      { y: -0.09, rx: 0.076, ry: 0.05 },
      { y: -0.19, rx: 0.05, ry: 0.034 },
      { y: -0.3, rx: 0.012, ry: 0.01 },
    ],
    8,
    'y'
  );
  const downV = new THREE.Vector3(0, -1, 0);
  const R = (() => { let a = 1234; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })();
  for (let ring = 0; ring < 2; ring++) {
    const n = ring === 0 ? 18 : 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.17;
      // skip the face opening (front = -Z corresponds to a = -π/2)
      const faceDist = Math.abs(Math.atan2(Math.sin(a + Math.PI / 2), Math.cos(a + Math.PI / 2)));
      if (faceDist < (ring === 0 ? 0.62 : 0.85)) continue;
      const rr = (ring === 0 ? 0.27 : 0.24) + R() * 0.03;
      const lk = mesh(lockGeo, lMane);
      const cx = Math.cos(a) * rr,
        cy = (ring === 0 ? 1.06 : 1.13) + Math.sin(a) * rr * 1.02;
      lk.position.set(cx, cy, -0.84 - ring * 0.07 + (R() - 0.5) * 0.04);
      const d = new THREE.Vector3(Math.cos(a) * 0.42, -1 + Math.sin(a) * 0.22, 0.12).normalize();
      lk.quaternion.setFromUnitVectors(downV, d);
      lk.rotateY((R() - 0.5) * 1.2);
      lk.scale.set(0.85 + R() * 0.3, 0.8 + R() * 0.45, 0.9 + R() * 0.25);
      maneG.add(lk);
    }
  }
  // top/back mane volume (blends into the collar)
  for (const [x, y, z, r, sy] of [[0, 1.28, -0.78, 0.175, 0.8], [-0.11, 1.24, -0.76, 0.14, 0.85], [0.11, 1.24, -0.76, 0.14, 0.85], [0, 1.2, -0.62, 0.19, 0.8], [-0.19, 1.04, -0.64, 0.14, 1.0], [0.19, 1.04, -0.64, 0.14, 1.0]]) {
    const b = mesh(gSph(r, 12), lMane);
    b.position.set(x, y, z);
    b.scale.set(1, sy, 1.05);
    maneG.add(b);
  }

  // head
  const head = new THREE.Group();
  head.position.set(0, 1.17, -0.94);
  rig.add(head);
  const skull = mesh(gSph(0.185, 18), lPlain);
  skull.scale.set(1.0, 0.95, 1.0);
  head.add(skull);
  for (const s of [-1, 1]) {
    const cheek = mesh(gSph(0.105, 12), lCream);
    cheek.position.set(s * 0.082, -0.05, -0.06);
    cheek.scale.set(1.0, 0.95, 0.9);
    head.add(cheek);
  }
  head.add(
    L(
      [
        { z: -0.05, y: -0.03, rx: 0.11, ry: 0.09 },
        { z: -0.14, y: -0.05, rx: 0.09, ry: 0.07 },
        { z: -0.21, y: -0.05, rx: 0.07, ry: 0.056 },
        { z: -0.25, y: -0.045, rx: 0.048, ry: 0.04 },
      ],
      14,
      'z',
      lCream
    )
  );
  head.add(
    L(
      [
        { z: -0.04, y: 0.03, rx: 0.075, ry: 0.05 },
        { z: -0.14, y: 0.008, rx: 0.06, ry: 0.034 },
        { z: -0.22, y: -0.006, rx: 0.04, ry: 0.024 },
      ],
      10,
      'z',
      lPlain
    )
  );
  const nose = mesh(gSph(0.042, 12), noseM);
  nose.position.set(0, -0.028, -0.265);
  nose.scale.set(1.25, 0.82, 0.85);
  head.add(nose);
  const mouth = mesh(gBox(0.075, 0.01, 0.014), dark);
  mouth.position.set(0, -0.092, -0.228);
  head.add(mouth);
  for (const s of [-1, 1]) {
    const lip = mesh(gBox(0.058, 0.011, 0.014), dark);
    lip.position.set(s * 0.042, -0.078, -0.208);
    lip.rotation.y = s * 0.5;
    head.add(lip);
    makeEye(head, { x: s * 0.09, y: 0.04, z: -0.135, r: 0.031, iris: '#c98a1e', side: s, ang: 0.46, lidMat: lPlain, lidTilt: 0.48 });
    const brow = mesh(gSph(0.045, 8), lPlain);
    brow.position.set(s * 0.086, 0.082, -0.135);
    brow.scale.set(1.15, 0.5, 1.1);
    head.add(brow);
    const pad = mesh(gSph(0.04, 8), lCream);
    pad.position.set(s * 0.036, -0.07, -0.214);
    pad.scale.set(1.05, 0.8, 0.9);
    head.add(pad);
    whiskers(head, [[s * 0.07, -0.066, -0.215, s * 0.8, 0.25], [s * 0.075, -0.08, -0.21, s * 1.0, 0.05], [s * 0.07, -0.092, -0.2, s * 0.85, -0.15]], skinMat('whisker', 0xf4f1e8, { rough: 0.5 }));
    // ears peeking out of mane
    const ear = makeRoundEar(head, { x: s * 0.14, y: 0.13, z: 0.04, r: 0.058, mat: lPlain, innerMat: dark, zs: 0.45, rz: -s * 0.35 });
    ear.visible = true;
  }
  const ears = [];

  // legs
  const legs = {};
  const basesF = [0.1, -0.24, 0.15, 0], basesB = [0.26, -0.68, 0.48, 0.04];
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    legs['f' + side] = makeLeg({
      x: s * 0.168, y: 0.71, z: -0.42, side: s, front: true, bases: basesF, pawBase: 0.02,
      segs: [
        { len: 0.25, r0: 0.118, r1: 0.085, mat: lPlain, zs: 1.1 },
        { len: 0.26, r0: 0.08, r1: 0.062, mat: lPlain, zs: 1.08 },
        { len: 0.055, r0: 0.062, r1: 0.062, mat: lPlain },
      ],
      paw: { mat: lPlain, r: 0.078, w: 1.02, len: 1.42, toes: 3, claw: dark, pad: dark },
    });
    legs['b' + side] = makeLeg({
      x: s * 0.178, y: 0.71, z: 0.47, side: s, front: false, bases: basesB, pawBase: -0.04,
      segs: [
        { len: 0.26, r0: 0.14, r1: 0.085, mat: lPlain, zs: 1.35, bulge: 0.08 },
        { len: 0.25, r0: 0.08, r1: 0.058, mat: lPlain, zs: 1.1 },
        { len: 0.165, r0: 0.056, r1: 0.054, mat: lPlain },
      ],
      paw: { mat: lPlain, r: 0.078, w: 1.02, len: 1.45, toes: 3, claw: dark, pad: dark },
    });
    rig.add(legs['f' + side].root, legs['b' + side].root);
  }

  // tail with tuft
  const tail = makeTail({
    x: 0, y: 0.84, z: 0.575,
    lens: [0.17, 0.17, 0.16, 0.15, 0.12],
    radii: [0.042, 0.04, 0.038, 0.036, 0.032, 0.03],
    bases: [-0.4, 0.1, 0.16, 0.18, 0.16],
    mat: lPlain, tip: null, zs: 1,
  });
  const tuftG = tail.segs[tail.segs.length - 1];
  for (const [x, y, z, r] of [[0, 0.01, 0.16, 0.075], [0, 0.06, 0.13, 0.06], [0, -0.045, 0.125, 0.055], [0, 0.01, 0.22, 0.05]]) {
    const tf = mesh(gSph(r, 10), lMane);
    tf.position.set(x, y, z);
    tf.scale.z = 1.25;
    tuftG.add(tf);
  }
  rig.add(tail.root);

  return {
    group, body, baseY: BY, kind: 'quad', legs, ears, tail, tailSegs: tail.segs, tailBase: -0.4, head, headBase: 0,
    scale: 1.05, slideDrop: 0.33, slideTilt: -0.18, legAmp: 0.88, stride: 0.88, bendF: 1.15, bendH: 1.1, bob: 0.055, tailAmp: 0.16, earFlop: 0.05, ground: true,
  };
}

// ============================================================
// 6. RED PANDA — rust coat, white face mask, ringed bushy tail
// ============================================================
function buildRedPanda() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const BY = 0.44;
  body.position.y = BY;
  const rig = new THREE.Group();
  rig.position.y = -BY;
  body.add(rig);
  group.add(body);

  const pBody = fur('rp_body'), pPlain = fur('rp_plain'), pDark = fur('rp_dark'), pCream = fur('rp_cream');
  const noseM = skinMat('nose_black', 0x14110f, { rough: 0.3 });
  const dark = skinMat('rp_claw', 0x140d09, { rough: 0.5 });

  rig.add(
    L(
      [
        { z: 0.37, y: 0.47, rx: 0.11, ry: 0.13 },
        { z: 0.28, y: 0.485, rx: 0.165, ry: 0.19 },
        { z: 0.09, y: 0.48, rx: 0.17, ry: 0.198 },
        { z: -0.11, y: 0.48, rx: 0.165, ry: 0.195 },
        { z: -0.29, y: 0.505, rx: 0.148, ry: 0.18 },
        { z: -0.41, y: 0.55, rx: 0.115, ry: 0.14 },
        { z: -0.5, y: 0.62, rx: 0.108, ry: 0.13 },
      ],
      18,
      'z',
      pBody
    )
  );
  // white chest bib
  const bib = mesh(gSph(0.115, 12), pDark);
  bib.position.set(0, 0.5, -0.31);
  bib.scale.set(1.1, 1.25, 0.75);
  rig.add(bib);

  const head = new THREE.Group();
  head.position.set(0, 0.84, -0.6);
  rig.add(head);
  const skull = mesh(gSph(0.155, 18), pPlain);
  skull.scale.set(1.0, 0.9, 1.0);
  head.add(skull);
  // fluffy white cheek ruffs
  for (const s of [-1, 1]) {
    const cheek = mesh(gSph(0.098, 12), pCream);
    cheek.position.set(s * 0.085, -0.045, -0.04);
    cheek.scale.set(1.0, 0.95, 0.85);
    head.add(cheek);
    const cheek2 = mesh(gSph(0.07, 10), pCream);
    cheek2.position.set(s * 0.125, -0.035, 0.015);
    cheek2.scale.set(0.9, 0.9, 0.7);
    head.add(cheek2);
    // white brow spots
    const brow = mesh(gSph(0.03, 8), pCream);
    brow.position.set(s * 0.062, 0.062, -0.128);
    brow.scale.set(1.1, 0.85, 0.7);
    head.add(brow);
    // dark tear stripe from eye down along cheek
    const tear = mesh(gTube([[s * 0.07, 0.045, -0.13], [s * 0.078, 0.0, -0.145], [s * 0.07, -0.045, -0.14]], 0.007, 5, 8), pDark);
    head.add(tear);
  }
  head.add(
    L(
      [
        { z: -0.045, y: -0.03, rx: 0.086, ry: 0.074 },
        { z: -0.11, y: -0.048, rx: 0.07, ry: 0.056 },
        { z: -0.165, y: -0.048, rx: 0.052, ry: 0.042 },
        { z: -0.19, y: -0.044, rx: 0.034, ry: 0.03 },
      ],
      14,
      'z',
      pCream
    )
  );
  head.add(
    L(
      [
        { z: -0.03, y: 0.024, rx: 0.056, ry: 0.036 },
        { z: -0.09, y: 0.002, rx: 0.044, ry: 0.026 },
        { z: -0.145, y: -0.012, rx: 0.03, ry: 0.018 },
      ],
      10,
      'z',
      pPlain
    )
  );
  const nose = mesh(gSph(0.03, 12), noseM);
  nose.position.set(0, -0.028, -0.202);
  nose.scale.set(1.18, 0.86, 0.88);
  head.add(nose);
  const mouth = mesh(gBox(0.048, 0.008, 0.012), dark);
  mouth.position.set(0, -0.08, -0.178);
  head.add(mouth);
  for (const s of [-1, 1]) {
    makeEye(head, { x: s * 0.072, y: 0.026, z: -0.112, r: 0.028, iris: '#3a2414', side: s, ang: 0.48, lidMat: pPlain, lidTilt: 0.36 });
    const pad = mesh(gSph(0.028, 8), pCream);
    pad.position.set(s * 0.028, -0.06, -0.162);
    pad.scale.set(1.05, 0.8, 0.9);
    head.add(pad);
  }
  const ears = [];
  for (const s of [-1, 1]) {
    ears.push(makeEar(head, { x: s * 0.103, y: 0.105, z: 0.02, r: 0.075, h: 0.155, mat: pCream, innerMat: pDark, zs: 0.42, rz: -s * 0.32, rx: 0.05, innerS: 0.62 }));
  }

  // legs (dark)
  const legs = {};
  const basesF = [0.1, -0.24, 0.16, 0], basesB = [0.28, -0.68, 0.5, 0.04];
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    legs['f' + side] = makeLeg({
      x: s * 0.115, y: 0.44, z: -0.27, side: s, front: true, bases: basesF, pawBase: 0.02,
      segs: [
        { len: 0.14, r0: 0.07, r1: 0.05, mat: pDark, zs: 1.05 },
        { len: 0.155, r0: 0.048, r1: 0.036, mat: pDark, zs: 1.05 },
        { len: 0.05, r0: 0.036, r1: 0.036, mat: pDark },
      ],
      paw: { mat: pDark, r: 0.048, w: 1.0, len: 1.45, toes: 3, claw: dark, pad: dark },
    });
    legs['b' + side] = makeLeg({
      x: s * 0.125, y: 0.44, z: 0.29, side: s, front: false, bases: basesB, pawBase: -0.04,
      segs: [
        { len: 0.165, r0: 0.09, r1: 0.058, mat: pDark, zs: 1.25, bulge: 0.08 },
        { len: 0.16, r0: 0.054, r1: 0.038, mat: pDark, zs: 1.08 },
        { len: 0.115, r0: 0.036, r1: 0.034, mat: pDark },
      ],
      paw: { mat: pDark, r: 0.048, w: 1.0, len: 1.45, toes: 3, claw: dark, pad: dark },
    });
    rig.add(legs['f' + side].root, legs['b' + side].root);
  }

  // big ringed tail
  const tail = makeTail({
    x: 0, y: 0.59, z: 0.36,
    lens: [0.17, 0.17, 0.16, 0.15, 0.13],
    radii: [0.062, 0.082, 0.088, 0.082, 0.07, 0.05],
    bases: [-0.62, -0.12, 0.06, 0.14, 0.16],
    mat: fur('rp_tail'), tip: null, zs: 1.0,
  });
  rig.add(tail.root);

  return {
    group, body, baseY: BY, kind: 'quad', legs, ears, earBase: [0.05, 0.05], tail, tailSegs: tail.segs, tailBase: -0.62, head, headBase: 0,
    scale: 0.98, slideDrop: 0.24, slideTilt: -0.2, legAmp: 0.95, stride: 0.86, bendF: 1.2, bendH: 1.1, bob: 0.07, tailAmp: 0.14, earFlop: 0.12, ground: true,
  };
}

// ============================================================
// 7. FALCON — streamlined flyer, layered feathered wings, hooked beak, fanned tail
// ============================================================
function featherGeo(len, w, curl = 0) {
  // leaf-like feather in XZ plane (span along +X, chord along Z), thickness Y
  const pts = [];
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const hw = Math.sin(Math.PI * Math.pow(t, 0.72)) * w * 0.5 + 0.004;
    pts.push([t * len, hw]);
  }
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    const hw = Math.sin(Math.PI * Math.pow(t, 0.72)) * w * 0.5 + 0.004;
    pts.push([t * len, -hw]);
  }
  const g = gExtrude(pts, 0.012, 0.004, { bseg: 1, cseg: 6 });
  return g;
}

function buildFalcon() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const BY = 1.0;
  body.position.y = BY;
  const rig = new THREE.Group();
  rig.position.y = -BY;
  body.add(rig);
  group.add(body);

  const fBack = fur('falcon_back'), fChest = fur('falcon_chest'), fWing = fur('falcon_wing'), fHead = fur('falcon_head');
  const falconBody = coatMat('falcon_body', { ...COATS.falcon_back, baseBelly: '#efe5d2', bellyW: 0.15 });
  const yellow = skinMat('falcon_yellow', 0xf2b21e, { rough: 0.4, metal: 0.05 });
  const beakM = skinMat('falcon_beak', 0x4a5560, { rough: 0.3, metal: 0.15 });
  const beakTip = skinMat('falcon_beaktip', 0x23282e, { rough: 0.25 });
  const dark = skinMat('falcon_dark', 0x10151d, { rough: 0.5 });
  const cream = skinMat('falcon_cream', 0xf1e8d8, { rough: 0.7 });

  // body (u=0.75 front/belly cream)
  rig.add(
    L(
      [
        { z: 0.44, y: 1.0, rx: 0.042, ry: 0.048 },
        { z: 0.3, y: 1.0, rx: 0.108, ry: 0.112 },
        { z: 0.12, y: 1.005, rx: 0.148, ry: 0.152 },
        { z: -0.08, y: 1.01, rx: 0.158, ry: 0.165 },
        { z: -0.25, y: 1.03, rx: 0.128, ry: 0.135 },
        { z: -0.37, y: 1.06, rx: 0.09, ry: 0.094 },
        { z: -0.44, y: 1.09, rx: 0.07, ry: 0.072 },
      ],
      18,
      'z',
      falconBody
    )
  );
  // breast keel
  const breast = mesh(gSph(0.13, 14), fChest);
  breast.position.set(0, 1.0, -0.14);
  breast.scale.set(0.82, 0.9, 1.25);
  rig.add(breast);

  // head
  const head = new THREE.Group();
  head.position.set(0, 1.135, -0.47);
  rig.add(head);
  const skull = mesh(gSph(0.128, 18), fHead);
  skull.scale.set(0.95, 0.95, 1.05);
  head.add(skull);
  // white throat/cheek patch
  for (const s of [-1, 1]) {
    const ch = mesh(gSph(0.062, 12), fChest);
    ch.position.set(s * 0.07, -0.04, -0.068);
    ch.scale.set(0.85, 1.0, 0.95);
    head.add(ch);
    // dark malar stripe (falcon moustache)
    const mal = mesh(gTube([[s * 0.058, -0.018, -0.115], [s * 0.068, -0.05, -0.105], [s * 0.066, -0.085, -0.08]], 0.0085, 5, 10), fHead);
    head.add(mal);
    makeEye(head, { x: s * 0.074, y: 0.018, z: -0.108, r: 0.03, iris: '#e0a81a', side: s, ang: 0.42, lidMat: fHead, lidTilt: 0.55 });
    const brow = mesh(gSph(0.036, 8), fHead);
    brow.position.set(s * 0.07, 0.052, -0.108);
    brow.scale.set(1.2, 0.42, 1.15);
    brow.rotation.z = -s * 0.25;
    head.add(brow);
  }
  // cere + hooked beak
  const cere = mesh(gSph(0.045, 10), yellow);
  cere.position.set(0, -0.014, -0.132);
  cere.scale.set(1.05, 0.85, 0.8);
  head.add(cere);
  head.add(
    L(
      [
        { z: -0.14, y: -0.018, rx: 0.042, ry: 0.048 },
        { z: -0.19, y: -0.026, rx: 0.032, ry: 0.036 },
        { z: -0.232, y: -0.05, rx: 0.02, ry: 0.022 },
        { z: -0.248, y: -0.085, rx: 0.008, ry: 0.008 },
      ],
      12,
      'z',
      beakM
    )
  );
  const hook = mesh(gCone(0.016, 0.06, 8), beakTip);
  hook.position.set(0, -0.092, -0.238);
  hook.rotation.x = 0.35;
  head.add(hook);
  head.add(mesh(gBox(0.034, 0.01, 0.07), dark, 0, -0.062, -0.18));

  // ---- wings (right wing built in the horizontal plane, left = mirrored copy) ----
  const makeWing = () => {
    const wg = new THREE.Group();
    const outline = [
      [0.0, 0.17], [0.24, 0.2], [0.5, 0.17], [0.74, 0.1], [0.93, -0.02], [0.84, -0.12], [0.6, -0.14], [0.36, -0.19], [0.14, -0.2], [0.0, -0.17],
    ];
    const wingMesh = mesh(gExtrude(outline, 0.02, 0.007, { bseg: 2, cseg: 4 }), fWing);
    wingMesh.rotation.x = -Math.PI / 2;
    wg.add(wingMesh);
    // feather blades lying flat, fanned along phi (deg from +X toward +Z = trailing direction)
    const addFeather = (x, z, len, w, phi, matF, y = -0.014) => {
      const pv = new THREE.Group();
      pv.position.set(x, y, z);
      pv.rotation.y = (-phi * Math.PI) / 180;
      const fe = mesh(featherGeo(len, w), matF);
      fe.rotation.x = -Math.PI / 2;
      pv.add(fe);
      wg.add(pv);
    };
    // secondaries along the inner trailing edge
    for (let i = 0; i < 5; i++) addFeather(0.07 + i * 0.105, -0.135 - (i > 2 ? (i - 2) * 0.025 : 0), 0.25 - i * 0.008, 0.1, 95 + i * 1.5, fWing, -0.014 - i * 0.001);
    // primaries fanning from the outer wing
    for (let i = 0; i < 6; i++) addFeather(0.56 + i * 0.068, -0.015 - i * 0.02, 0.37 + (i < 3 ? 0.035 : 0), 0.085, 70 + i * 8.5, i % 2 ? fHead : fWing, -0.02 - i * 0.001);
    // leading edge covert (shoulder)
    const covS = L([{ z: -0.18, y: 0.02, rx: 0.05, ry: 0.035 }, { z: -0.02, y: 0.02, rx: 0.06, ry: 0.04 }, { z: 0.15, y: 0.02, rx: 0.038, ry: 0.028 }], 10, 'z', fBack);
    covS.position.x = 0.02;
    wg.add(covS);
    return wg;
  };
  const wings = [];
  for (const s of [-1, 1]) {
    const wg = makeWing();
    wg.position.set(s * 0.1, 1.085, -0.08);
    if (s < 0) wg.scale.x = -1;
    rig.add(wg);
    wings.push(wg);
  }

  // tail fan (5 feathers fanning out toward +Z)
  const tail = new THREE.Group();
  tail.position.set(0, 1.0, 0.42);
  for (let k = -2; k <= 2; k++) {
    const pv = new THREE.Group();
    pv.rotation.y = -(90 + k * 17) * (Math.PI / 180);
    const fe = mesh(featherGeo(0.42 - Math.abs(k) * 0.05, 0.12), k === 0 ? fWing : fur('falcon_head'));
    fe.rotation.x = -Math.PI / 2;
    pv.add(fe);
    pv.position.y = k * 0.003;
    tail.add(pv);
  }
  // tail coverts
  const cov = mesh(gSph(0.085, 10), fBack);
  cov.position.set(0, 0, 0.02);
  cov.scale.set(1.05, 0.42, 1.5);
  tail.add(cov);
  rig.add(tail);

  // tucked talons
  const feet = [];
  for (const s of [-1, 1]) {
    const lg = new THREE.Group();
    lg.position.set(s * 0.075, 0.9, 0.03);
    lg.add(mesh(gCap(0.026, 0.11, 6), yellow, 0, 0, 0));
    for (let t = -1; t <= 1; t++) {
      const toe = mesh(gCap(0.015, 0.06, 6), yellow);
      toe.position.set(t * 0.02, -0.085, -0.02);
      toe.rotation.x = 0.9;
      toe.rotation.z = t * 0.3;
      lg.add(toe);
      const cl = mesh(gCone(0.011, 0.04, 6), dark);
      cl.position.set(t * 0.028, -0.125, -0.05);
      cl.rotation.x = 1.6;
      cl.rotation.z = t * 0.3;
      lg.add(cl);
    }
    rig.add(lg);
    feet.push(lg);
  }

  return { group, body, baseY: BY, kind: 'bird', wings, tail, tailBase: 0.12, feet, ears: null, head, headBase: 0, scale: 1.04, slideDrop: 0.22, slideTilt: -0.2, ground: false };
}

// ============================================================
// 8. POLAR BEAR — massive build, long neck, long muzzle, big clawed paws
// ============================================================
function buildPolar() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const BY = 0.8;
  body.position.y = BY;
  const rig = new THREE.Group();
  rig.position.y = -BY;
  body.add(rig);
  group.add(body);

  const pBody = fur('polar_body'), pPlain = fur('polar_plain');
  const noseM = skinMat('polar_nose', 0x14120f, { rough: 0.3 });
  const clawM = skinMat('polar_claw', 0x2e2a24, { rough: 0.45 });
  const dark = skinMat('polar_dark', 0x23201c, { rough: 0.6 });
  const eyeM = 0x2a2018;

  rig.add(
    L(
      [
        { z: 0.64, y: 0.84, rx: 0.19, ry: 0.22 },
        { z: 0.56, y: 0.845, rx: 0.275, ry: 0.31 },
        { z: 0.24, y: 0.835, rx: 0.285, ry: 0.32 },
        { z: -0.06, y: 0.83, rx: 0.295, ry: 0.33 },
        { z: -0.32, y: 0.855, rx: 0.312, ry: 0.352 },
        { z: -0.5, y: 0.925, rx: 0.27, ry: 0.31 },
        { z: -0.62, y: 1.0, rx: 0.205, ry: 0.235 },
      ],
      20,
      'z',
      pBody
    )
  );
  // long neck
  rig.add(
    L(
      [
        { z: -0.56, y: 1.0, rx: 0.19, ry: 0.22 },
        { z: -0.68, y: 1.09, rx: 0.16, ry: 0.185 },
        { z: -0.79, y: 1.18, rx: 0.145, ry: 0.16 },
        { z: -0.86, y: 1.235, rx: 0.14, ry: 0.15 },
      ],
      16,
      'z',
      pBody
    )
  );

  // head
  const head = new THREE.Group();
  head.position.set(0, 1.26, -0.88);
  rig.add(head);
  const skull = mesh(gSph(0.18, 18), pPlain);
  skull.scale.set(0.94, 0.88, 1.06);
  head.add(skull);
  for (const s of [-1, 1]) {
    const cheek = mesh(gSph(0.09, 12), pPlain);
    cheek.position.set(s * 0.082, -0.05, -0.075);
    cheek.scale.set(0.95, 0.95, 0.95);
    head.add(cheek);
  }
  // long muzzle
  head.add(
    L(
      [
        { z: -0.06, y: -0.045, rx: 0.108, ry: 0.092 },
        { z: -0.15, y: -0.06, rx: 0.092, ry: 0.076 },
        { z: -0.24, y: -0.066, rx: 0.074, ry: 0.062 },
        { z: -0.31, y: -0.062, rx: 0.052, ry: 0.046 },
      ],
      14,
      'z',
      pPlain
    )
  );
  const nose = mesh(gSph(0.046, 12), noseM);
  nose.position.set(0, -0.048, -0.345);
  nose.scale.set(1.25, 0.85, 0.88);
  head.add(nose);
  const mouth = mesh(gBox(0.08, 0.011, 0.014), dark);
  mouth.position.set(0, -0.106, -0.262);
  head.add(mouth);
  for (const s of [-1, 1]) {
    const lip = mesh(gBox(0.06, 0.012, 0.014), dark);
    lip.position.set(s * 0.042, -0.094, -0.238);
    lip.rotation.y = s * 0.55;
    head.add(lip);
    makeEye(head, { x: s * 0.096, y: 0.036, z: -0.148, r: 0.026, iris: eyeM, side: s, ang: 0.42, lidMat: pPlain, lidTilt: 0.45 });
    const brow = mesh(gSph(0.045, 8), pPlain);
    brow.position.set(s * 0.09, 0.075, -0.142);
    brow.scale.set(1.15, 0.5, 1.1);
    head.add(brow);
    const pad = mesh(gSph(0.036, 8), pPlain);
    pad.position.set(s * 0.036, -0.086, -0.272);
    pad.scale.set(1.05, 0.8, 0.9);
    head.add(pad);
  }
  const ears = [];
  for (const s of [-1, 1]) {
    ears.push(makeRoundEar(head, { x: s * 0.14, y: 0.115, z: 0.04, r: 0.06, mat: pPlain, innerMat: dark, zs: 0.55, rz: -s * 0.32, rx: -0.05 }));
  }

  // legs
  const legs = {};
  const basesF = [0.08, -0.22, 0.14, 0], basesB = [0.24, -0.64, 0.46, 0.04];
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    legs['f' + side] = makeLeg({
      x: s * 0.205, y: 0.79, z: -0.415, side: s, front: true, bases: basesF, pawBase: 0.02,
      segs: [
        { len: 0.28, r0: 0.14, r1: 0.105, mat: pPlain, zs: 1.08 },
        { len: 0.28, r0: 0.1, r1: 0.082, mat: pPlain, zs: 1.08 },
        { len: 0.06, r0: 0.082, r1: 0.082, mat: pPlain },
      ],
      paw: { mat: pPlain, r: 0.105, w: 1.05, len: 1.35, toes: 4, claw: clawM, pad: dark },
    });
    legs['b' + side] = makeLeg({
      x: s * 0.215, y: 0.79, z: 0.445, side: s, front: false, bases: basesB, pawBase: -0.04,
      segs: [
        { len: 0.28, r0: 0.165, r1: 0.105, mat: pPlain, zs: 1.32, bulge: 0.08 },
        { len: 0.26, r0: 0.098, r1: 0.08, mat: pPlain, zs: 1.1 },
        { len: 0.185, r0: 0.078, r1: 0.074, mat: pPlain },
      ],
      paw: { mat: pPlain, r: 0.105, w: 1.05, len: 1.38, toes: 4, claw: clawM, pad: dark },
    });
    rig.add(legs['f' + side].root, legs['b' + side].root);
  }

  const tail = new THREE.Group();
  tail.position.set(0, 0.93, 0.64);
  const tb = mesh(gSph(0.088, 12), pPlain);
  tail.add(tb);
  rig.add(tail);

  return {
    group, body, baseY: BY, kind: 'quad', legs, ears, earBase: [-0.05, -0.05], tail, tailBase: 0, head, headBase: 0,
    scale: 1.06, slideDrop: 0.38, slideTilt: -0.18, legAmp: 0.82, stride: 0.82, bendF: 1.05, bendH: 1.0, bob: 0.05, earFlop: 0.05, ground: true,
  };
}

const BUILDERS = { cheetah: buildCheetah, shiba: buildShiba, penguin: buildPenguin, rabbit: buildRabbit, lion: buildLion, redpanda: buildRedPanda, falcon: buildFalcon, polar: buildPolar };

// ============================================================
// ANIMATION — species-appropriate gaits
// ============================================================
function animate(a, dt, st) {
  const sf = clamp(st.speedFactor, 0, 1.4);
  a.t += dt;
  a.slide += ((st.sliding ? 1 : 0) - a.slide) * Math.min(1, dt * 16);
  a.air += ((st.jumping ? 1 : 0) - a.air) * Math.min(1, dt * 15);
  a.leanS += (st.lean - a.leanS) * Math.min(1, dt * 10);
  const sl = a.slide,
    air = a.air,
    lean = a.leanS;
  const rate = (a.hoppy ? 9.5 : 8.2) + 15.5 * Math.min(1.25, sf);
  a.phase += dt * rate * (1 - sl * 0.55) * (1 - air * 0.3);
  const p = a.phase;
  const runAmp = 0.55 + 0.45 * Math.min(1, sf + 0.15);
  const S = (x) => Math.sin(x),
    Cs = (x) => Math.cos(x);
  const liftOf = (x) => Math.max(0, Cs(x)); // leg travelling forward = recovery

  if (a.kind === 'quad' || a.kind === 'rabbit') {
    // ---- articulated gallop / bound ----
    const stride = (a.stride ?? 0.9) * runAmp * (a.legAmp ?? 1);
    const legKeys = ['fl', 'fr', 'bl', 'br'];
    for (const k of legKeys) {
      const Lg = a.legs[k];
      if (!Lg) continue;
      const front = Lg.front;
      let ph0;
      if (a.hoppy) ph0 = (front ? Math.PI : 0) + (k[1] === 'l' ? 0.08 : 0);
      else ph0 = (front ? 0.35 : Math.PI + 0.35) + (k[1] === 'l' ? -0.42 : 0.42);
      const x = p + ph0;
      const swing = S(x);
      const lift = liftOf(x);
      // run pose
      const runRoot = swing * stride * (front ? 0.95 : 1.0);
      const bend = front ? a.bendF ?? 1.15 : a.bendH ?? 1.1;
      const runMid = -lift * bend * runAmp * (front ? 1.0 : 1.05) - (front ? 0.05 : 0.0);
      const runLow = lift * (front ? 0.75 : 0.9) * runAmp;
      const runPaw = lift * 0.55 * runAmp;
      // jump pose: front reaches forward, hind kicks back
      const airRoot = front ? 1.15 : -1.05;
      const airMid = front ? -0.55 : -0.15;
      const airLow = front ? 0.4 : 0.25;
      const airPaw = front ? 0.35 : 0.2;
      // slide pose: front stretched forward along ground, hind stretched back
      const slRoot = front ? 1.38 : -1.35;
      const slMid = front ? -0.1 : 0.08;
      const slLow = front ? 0.05 : 0.06;
      const slPaw = 0.04;
      let root = lerp(runRoot, airRoot, air);
      let mid = lerp(runMid, airMid, air);
      let low = lerp(runLow, airLow, air);
      let paw = lerp(runPaw, airPaw, air);
      root = lerp(root, slRoot, sl);
      mid = lerp(mid, slMid, sl);
      low = lerp(low, slLow, sl);
      paw = lerp(paw, slPaw, sl);
      const b = Lg.base;
      Lg.joints[0].rotation.x = b[0] + root;
      if (Lg.joints[1]) Lg.joints[1].rotation.x = b[1] + mid;
      if (Lg.joints[2]) Lg.joints[2].rotation.x = b[2] + low;
      else Lg.joints[1] && (Lg.joints[1].rotation.x = b[1] + mid);
      Lg.paw.rotation.x = Lg.pawBase + paw;
      // subtle sideways tuck when leaning
      Lg.joints[0].rotation.z = lean * 0.1 * (Lg.side || 1);
    }
    // body bounce + gallop pitch
    const bob = Math.abs(S(p)) * (a.bob ?? 0.06) * runAmp * (1 - air * 0.7) * (1 - sl * 0.85);
    a.body.position.y = a.baseY + bob - sl * (a.slideDrop ?? 0.3);
    const pitchRun = S(p + 0.5) * 0.055 * runAmp;
    const pitchAir = -clamp((st.vy || 0) * 0.035, -0.42, 0.4);
    const pitch = lerp(pitchRun, pitchAir, air) + sl * (a.slideTilt ?? -0.2);
    a.body.rotation.x += (pitch - a.body.rotation.x) * Math.min(1, dt * 14);
    a.body.rotation.z += (-lean * 0.3 - a.body.rotation.z) * Math.min(1, dt * 12);
    a.body.rotation.y += (lean * 0.12 * (1 - sl) - a.body.rotation.y) * Math.min(1, dt * 10);
    // head stabilises
    if (a.head) {
      const hTarget = -pitch * 0.55 + S(p + 0.2) * 0.035 * runAmp - sl * 0.32 + air * 0.1;
      a.head.rotation.x += (hTarget - a.head.rotation.x) * Math.min(1, dt * 12);
      a.head.rotation.y += (-lean * 0.22 - a.head.rotation.y) * Math.min(1, dt * 10);
    }
  }

  if (a.kind === 'penguin') {
    for (let i = 0; i < a.flippers.length; i++) {
      const sgn = i === 0 ? -1 : 1;
      const spread = sgn * (0.28 + (1 - Math.min(1, sf)) * 0.08) + sgn * S(p) * 0.2 * runAmp + sl * sgn * 0.95 - air * sgn * 1.25;
      a.flippers[i].rotation.z += (spread - a.flippers[i].rotation.z) * Math.min(1, dt * 14);
      a.flippers[i].rotation.x += ((sl * (sgn > 0 ? 0.75 : -0.75) + air * 0.45 * sgn) - a.flippers[i].rotation.x) * Math.min(1, dt * 12);
    }
    a.feet[0].rotation.x = S(p) * 0.55 * (1 - sl) * (1 - air) + air * 0.5;
    a.feet[1].rotation.x = -S(p) * 0.55 * (1 - sl) * (1 - air) + air * 0.5;
    a.feet[0].rotation.y = S(p) * 0.25 * (1 - sl);
    a.feet[1].rotation.y = -S(p) * 0.25 * (1 - sl);
    a.feet[0].position.y = 0.062 + Math.max(0, S(p)) * 0.06 * runAmp * (1 - sl) * (1 - air);
    a.feet[1].position.y = 0.062 + Math.max(0, -S(p)) * 0.06 * runAmp * (1 - sl) * (1 - air);
    a.body.position.y = a.baseY + Math.abs(S(p)) * 0.045 * runAmp * (1 - sl) + air * 0.08 - sl * 0.4;
    const pitch = sl * (a.slideTilt ?? -1.2) - clamp(((st.vy || 0) * 0.03), -0.4, 0.4) * air + air * 0.12;
    a.body.rotation.x += (pitch - a.body.rotation.x) * Math.min(1, dt * 14);
    const roll = lean * -0.3 + S(p) * 0.14 * (1 - sl) * (1 - air);
    a.body.rotation.z += (roll - a.body.rotation.z) * Math.min(1, dt * 12);
    a.body.rotation.y += (lean * 0.15 * (1 - sl) - a.body.rotation.y) * Math.min(1, dt * 10);
    if (a.head) {
      a.head.rotation.x += ((-pitch * 0.5) - a.head.rotation.x) * Math.min(1, dt * 12);
    }
  }

  if (a.kind === 'bird') {
    for (let i = 0; i < a.wings.length; i++) {
      const sgn = i === 0 ? -1 : 1;
      const flap = sgn * (0.1 + S(p * 1.7) * (0.62 + sf * 0.2) * (1 - air * 0.6) * runAmp + sl * 0.75 + air * 0.35);
      a.wings[i].rotation.z += (flap - a.wings[i].rotation.z) * Math.min(1, dt * 20);
      a.wings[i].rotation.x += ((sl * 0.55 + air * -0.25 + lean * 0.25 * sgn) - a.wings[i].rotation.x) * Math.min(1, dt * 12);
      a.wings[i].rotation.y += ((sl * sgn * 0.35) - a.wings[i].rotation.y) * Math.min(1, dt * 12);
    }
    a.body.position.y = a.baseY + S(p * 1.4) * 0.075 * runAmp * (1 - sl) - sl * 0.22 + air * 0.06;
    const pitch = -clamp((st.vy || 0) * 0.035, -0.45, 0.4) * air + sl * (a.slideTilt ?? -0.2) + S(p * 1.4 + 1.2) * 0.04;
    a.body.rotation.x += (pitch - a.body.rotation.x) * Math.min(1, dt * 14);
    a.body.rotation.z += (-lean * 0.35 - a.body.rotation.z) * Math.min(1, dt * 12);
    a.body.rotation.y += (lean * 0.18 * (1 - sl) - a.body.rotation.y) * Math.min(1, dt * 10);
    if (a.tail) {
      const t = a.tail;
      t.rotation.x = (a.tailBase ?? 0.12) + S(p * 1.7 - 0.8) * 0.1 * runAmp - air * 0.28 + sl * 0.3;
      t.rotation.y = S(p * 0.85) * 0.16 + lean * 0.45 * (1 - sl) + sl * 0.3;
      t.rotation.z = -lean * 0.25;
    }
  }

  // ---- tail (multi-segment lag) ----
  if (a.kind !== 'bird' && a.tail && a.tailSegs) {
    const segs = a.tailSegs;
    const n = segs.length;
    const amp = a.tailAmp ?? 0.14;
    const isCurl = !!a.tailCurl;
    for (let i = 0; i < n; i++) {
      const s = segs[i];
      const b = s.userData.base ?? (s.userData.base = s.rotation.x);
      const lag = p - i * 0.55;
      let w = S(lag) * amp * runAmp * (isCurl ? 0.5 : 1);
      let lift = (air * (isCurl ? 0.05 : 0.28) + sl * (isCurl ? 0.06 : 0.22)) * (i === 0 ? 1 : 0.3);
      // tail streams upward as speed grows, rudder follows lean
      lift -= Math.min(1, sf) * (isCurl ? 0 : 0.08) * (i === 0 ? 1 : 0.2);
      s.rotation.x = b - lift + w;
      s.rotation.y = S(p * 0.5 - i * 0.45) * (isCurl ? 0.04 : 0.13) * runAmp + lean * (isCurl ? 0.08 : 0.28) * (i === 0 ? 1 : 0.75) - sl * 0.12 * lean;
    }
  } else if (a.tail && !a.tailSegs) {
    // simple tail (polar puff / rabbit cotton)
    a.tail.rotation.x = (a.tailBase ?? 0) + S(p) * 0.16 * runAmp - air * 0.3 + sl * 0.25;
    a.tail.rotation.y = S(p * 0.5) * 0.16 + lean * 0.3;
  }

  // ---- ears ----
  if (a.ears) {
    for (let i = 0; i < a.ears.length; i++) {
      const e = a.ears[i];
      const sgn = i === 0 ? -1 : 1;
      const b = a.earBase ? (Array.isArray(a.earBase) ? a.earBase[i] : a.earBase) : 0;
      const flop = S(p * (a.hoppy ? 1.0 : 2.0) + i * 1.3) * (a.earFlop ?? 0.1) * runAmp;
      if (e.userData.rz === undefined) e.userData.rz = e.rotation.z;
      e.rotation.x = b + flop + air * 0.42 + sl * 0.5 + Math.min(1, sf) * 0.12;
      e.rotation.z = e.userData.rz + lean * 0.16 * sgn + S(p * 1.0 + i) * 0.04 - air * 0.12 * sgn;
    }
  }
}

export function createAnimal(id) {
  const def = ANIMALS.find((a) => a.id === id) || ANIMALS[0];
  const a = BUILDERS[def.id]();
  a.id = def.id;
  a.kind = a.kind || 'quad';
  a.phase = Math.random() * 6;
  a.slide = 0;
  a.air = 0;
  a.leanS = 0;
  a.t = 0;
  a.group.scale.setScalar(a.scale || 1);
  // ground the model so paws rest exactly on y = 0
  if (a.ground) {
    a.group.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(a.group);
    if (isFinite(bb.min.y) && Math.abs(bb.min.y) > 0.001) {
      const rig = a.body.children[0];
      rig.position.y -= bb.min.y / (a.scale || 1);
    }
  }
  a.group.name = 'animal_' + def.id;
  shadows(a.group, true, false);
  a.update = (dt, st) => animate(a, dt, st);
  return a;
}
