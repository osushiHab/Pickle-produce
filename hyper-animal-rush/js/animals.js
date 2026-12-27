// Procedural 3D animals with run / jump / slide animation
import { THREE, gBox, gCyl, gSph, gCone, gCap, gTor, mat, mesh, clamp, lerp, shadows } from './util.js';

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

function legPivot(x, hipY, z, r, len, legMat, pawMat, pawR) {
  const g = new THREE.Group();
  g.position.set(x, hipY, z);
  const l = mesh(gCap(r, len, 8), legMat);
  l.position.y = -(len * 0.5 + r * 0.45);
  g.add(l);
  if (pawMat) {
    const p = mesh(gSph(pawR ?? r * 1.05, 8), pawMat);
    p.position.set(0, -(len + r * 1.3), -r * 0.35);
    p.scale.set(1, 0.62, 1.35);
    g.add(p);
  }
  return g;
}

function eye(head, x, y, z, r = 0.038) {
  const e = mesh(gSph(r, 10), mat(0x101014, { rough: 0.15 }));
  e.position.set(x, y, z);
  head.add(e);
  const h = mesh(gSph(r * 0.32, 6), mat(0xffffff, { rough: 0.2 }));
  h.position.set(x + Math.sign(x || 1) * r * 0.25, y + r * 0.3, z - r * 0.75);
  head.add(h);
}

// ---------------- CHEETAH ----------------
function buildCheetah() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const orange = mat(0xd9942f, { rough: 0.85 });
  const cream = mat(0xf4e3bd, { rough: 0.9 });
  const dark = mat(0x241a12, { rough: 0.8 });
  const baseY = 1.0;
  body.position.y = baseY;

  const torso = mesh(gCap(0.29, 0.5, 12), orange);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 1.0, 0.02);
  torso.scale.set(0.92, 1, 0.95);
  body.add(torso);
  const chest = mesh(gSph(0.27, 14), orange);
  chest.position.set(0, 1.02, -0.36);
  chest.scale.set(0.9, 0.96, 0.9);
  body.add(chest);
  const belly = mesh(gSph(0.23, 12), cream);
  belly.position.set(0, 0.86, 0.0);
  belly.scale.set(0.8, 0.55, 1.5);
  body.add(belly);

  const head = new THREE.Group();
  head.position.set(0, 1.25, -0.64);
  body.add(head);
  head.add(mesh(gSph(0.23, 16), orange));
  const snout = mesh(gSph(0.125, 12), cream);
  snout.position.set(0, -0.06, -0.18);
  snout.scale.set(1, 0.82, 1.08);
  head.add(snout);
  const nose = mesh(gSph(0.04, 8), dark);
  nose.position.set(0, -0.03, -0.295);
  head.add(nose);
  eye(head, -0.11, 0.055, -0.185);
  eye(head, 0.11, 0.055, -0.185);
  // tear marks
  for (const s of [-1, 1]) {
    const m = mesh(gBox(0.022, 0.11, 0.03), dark);
    m.position.set(s * 0.095, -0.035, -0.235);
    m.rotation.x = 0.35;
    head.add(m);
  }
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.15, 0.185, 0.03);
    const em = mesh(gSph(0.075, 10), orange);
    em.scale.set(1, 1.05, 0.5);
    ear.add(em);
    const inn = mesh(gSph(0.045, 8), dark);
    inn.position.z = 0.028;
    ear.add(inn);
    head.add(ear);
    ears.push(ear);
  }
  // spots
  const spotGeo = gSph(0.05, 6);
  for (let i = 0; i < 26; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -0.4 + (Math.floor(i / 2) % 13) * 0.068;
    const y = 1.07 + 0.1 * Math.cos(i * 1.7);
    const sp = mesh(spotGeo, dark);
    sp.position.set(side * (0.265 - Math.abs(y - 1.05) * 0.5), y, z);
    sp.scale.set(0.35, 0.25, 1.25);
    body.add(sp);
  }
  // legs
  const fl = legPivot(-0.19, 0.74, -0.36, 0.085, 0.46, orange, cream, 0.085);
  const fr = legPivot(0.19, 0.74, -0.36, 0.085, 0.46, orange, cream, 0.085);
  const bl = legPivot(-0.2, 0.74, 0.4, 0.09, 0.46, orange, cream, 0.088);
  const br = legPivot(0.2, 0.74, 0.4, 0.09, 0.46, orange, cream, 0.088);
  body.add(fl, fr, bl, br);
  // tail
  const tail = new THREE.Group();
  tail.position.set(0, 1.06, 0.48);
  const tc = mesh(gCap(0.058, 0.5, 8), orange);
  tc.rotation.x = Math.PI / 2;
  tc.position.z = 0.3;
  tail.add(tc);
  for (const z of [0.14, 0.3, 0.46, 0.6]) {
    const ring = mesh(gCyl(0.064, 0.064, 0.055, 10), dark);
    ring.rotation.x = Math.PI / 2;
    ring.position.z = z;
    tail.add(ring);
  }
  body.add(tail);
  return { group, body, baseY, legs: { fl, fr, bl, br }, ears, tail, tailBase: 0.16, scale: 1.0, slideDrop: 0.4 };
}

// ---------------- SHIBA ----------------
function buildShiba() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const tan = mat(0xd4853a, { rough: 0.9 });
  const cream = mat(0xf6ead6, { rough: 0.92 });
  const dark = mat(0x2a2320, { rough: 0.7 });
  const baseY = 0.92;
  body.position.y = baseY;

  const torso = mesh(gCap(0.3, 0.34, 12), tan);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 0.96, 0.02);
  torso.scale.set(0.95, 1, 1);
  body.add(torso);
  const belly = mesh(gSph(0.24, 12), cream);
  belly.position.set(0, 0.82, -0.02);
  belly.scale.set(0.82, 0.55, 1.3);
  body.add(belly);

  const head = new THREE.Group();
  head.position.set(0, 1.19, -0.5);
  body.add(head);
  head.add(mesh(gSph(0.25, 16), tan));
  for (const s of [-1, 1]) {
    const ch = mesh(gSph(0.13, 10), cream);
    ch.position.set(s * 0.1, -0.075, -0.13);
    ch.scale.set(0.95, 0.82, 0.9);
    head.add(ch);
  }
  const muzz = mesh(gSph(0.11, 10), cream);
  muzz.position.set(0, -0.07, -0.21);
  muzz.scale.set(1, 0.8, 1);
  head.add(muzz);
  const nose = mesh(gSph(0.042, 8), dark);
  nose.position.set(0, -0.035, -0.305);
  head.add(nose);
  eye(head, -0.11, 0.06, -0.2, 0.036);
  eye(head, 0.11, 0.06, -0.2, 0.036);
  for (const s of [-1, 1]) {
    const br = mesh(gSph(0.035, 6), cream);
    br.position.set(s * 0.08, 0.135, -0.195);
    head.add(br);
  }
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.15, 0.17, 0.02);
    ear.rotation.z = -s * 0.18;
    const outer = mesh(gCone(0.095, 0.22, 8), tan);
    outer.position.y = 0.11;
    ear.add(outer);
    const inner = mesh(gCone(0.055, 0.14, 6), cream);
    inner.position.set(0, 0.09, -0.035);
    ear.add(inner);
    head.add(ear);
    ears.push(ear);
  }
  const fl = legPivot(-0.18, 0.62, -0.3, 0.09, 0.32, tan, cream, 0.09);
  const fr = legPivot(0.18, 0.62, -0.3, 0.09, 0.32, tan, cream, 0.09);
  const bl = legPivot(-0.19, 0.62, 0.34, 0.095, 0.32, tan, cream, 0.095);
  const br = legPivot(0.19, 0.62, 0.34, 0.095, 0.32, tan, cream, 0.095);
  body.add(fl, fr, bl, br);

  const tail = new THREE.Group();
  tail.position.set(0.06, 1.17, 0.38);
  const curl = mesh(gTor(0.155, 0.068, 8, 18, 5.0), tan);
  curl.rotation.y = Math.PI / 2;
  curl.rotation.z = 0.5;
  curl.position.set(0, 0.09, 0.09);
  tail.add(curl);
  const tip = mesh(gSph(0.06, 8), cream);
  tip.position.set(0, 0.19, 0.19);
  tail.add(tip);
  body.add(tail);
  return { group, body, baseY, legs: { fl, fr, bl, br }, ears, tail, tailBase: 0, scale: 0.94, slideDrop: 0.36, legAmp: 0.95 };
}

// ---------------- PENGUIN ----------------
function buildPenguin() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const dark = mat(0x222c3c, { rough: 0.55 });
  const white = mat(0xf4f6f8, { rough: 0.7 });
  const orange = mat(0xf59a1e, { rough: 0.5, metal: 0.1 });
  const baseY = 0.0;
  body.position.y = baseY;

  const torso = mesh(gSph(0.36, 18), dark);
  torso.position.set(0, 0.82, 0.02);
  torso.scale.set(0.88, 1.28, 0.82);
  body.add(torso);
  const belly = mesh(gSph(0.3, 16), white);
  belly.position.set(0, 0.78, -0.13);
  belly.scale.set(0.78, 1.08, 0.68);
  body.add(belly);

  const head = new THREE.Group();
  head.position.set(0, 1.3, -0.05);
  body.add(head);
  head.add(mesh(gSph(0.235, 16), dark));
  for (const s of [-1, 1]) {
    const f = mesh(gSph(0.1, 10), white);
    f.position.set(s * 0.08, 0.02, -0.15);
    f.scale.set(0.9, 1, 0.6);
    head.add(f);
  }
  eye(head, -0.085, 0.045, -0.21, 0.034);
  eye(head, 0.085, 0.045, -0.21, 0.034);
  const beak = mesh(gCone(0.07, 0.2, 10), orange);
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, -0.02, -0.33);
  head.add(beak);
  // flippers
  const flippers = [];
  for (const s of [-1, 1]) {
    const fg = new THREE.Group();
    fg.position.set(s * 0.32, 1.02, 0);
    const fm = mesh(gBox(0.055, 0.44, 0.2), dark);
    fm.position.y = -0.21;
    fg.add(fm);
    body.add(fg);
    flippers.push(fg);
  }
  // feet
  const feet = [];
  for (const s of [-1, 1]) {
    const fg = new THREE.Group();
    fg.position.set(s * 0.15, 0.07, 0.0);
    const fm = mesh(gBox(0.19, 0.055, 0.31), orange);
    fm.position.set(0, -0.03, -0.09);
    fg.add(fm);
    body.add(fg);
    feet.push(fg);
  }
  const tailCone = mesh(gCone(0.09, 0.2, 8), dark);
  tailCone.rotation.x = 2.25;
  tailCone.position.set(0, 0.3, 0.33);
  body.add(tailCone);

  return { group, body, baseY, kind: 'penguin', flippers, feet, ears: null, tail: null, scale: 0.96, slideTilt: 0.95 };
}

// ---------------- RABBIT ----------------
function buildRabbit() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const white = mat(0xf3eee6, { rough: 0.92 });
  const pink = mat(0xf0a7b4, { rough: 0.8 });
  const dark = mat(0x2a2422, { rough: 0.35 });
  const baseY = 0.88;
  body.position.y = baseY;

  const torso = mesh(gCap(0.26, 0.34, 12), white);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 0.9, 0.02);
  torso.scale.set(0.95, 1, 1);
  body.add(torso);
  const chest = mesh(gSph(0.23, 12), white);
  chest.position.set(0, 0.98, -0.24);
  body.add(chest);

  const head = new THREE.Group();
  head.position.set(0, 1.16, -0.43);
  body.add(head);
  head.add(mesh(gSph(0.225, 16), white));
  for (const s of [-1, 1]) {
    const ch = mesh(gSph(0.09, 10), white);
    ch.position.set(s * 0.1, -0.055, -0.13);
    head.add(ch);
  }
  const muzz = mesh(gSph(0.085, 10), white);
  muzz.position.set(0, -0.055, -0.185);
  muzz.scale.set(1.1, 0.8, 0.9);
  head.add(muzz);
  const nose = mesh(gSph(0.035, 8), pink);
  nose.position.set(0, -0.02, -0.265);
  head.add(nose);
  eye(head, -0.105, 0.045, -0.175, 0.036);
  eye(head, 0.105, 0.045, -0.175, 0.036);

  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.085, 0.13, 0.02);
    ear.rotation.z = -s * 0.12;
    const outer = mesh(gCap(0.055, 0.42, 8), white);
    outer.position.y = 0.25;
    ear.add(outer);
    const inner = mesh(gCap(0.032, 0.33, 8), pink);
    inner.position.set(0, 0.24, -0.036);
    ear.add(inner);
    head.add(ear);
    ears.push(ear);
  }
  const fl = legPivot(-0.15, 0.68, -0.3, 0.068, 0.28, white, null);
  const fr = legPivot(0.15, 0.68, -0.3, 0.068, 0.28, white, null);
  const bl = legPivot(-0.19, 0.64, 0.33, 0.115, 0.26, white, null);
  const br = legPivot(0.19, 0.64, 0.33, 0.115, 0.26, white, null);
  // big hind feet
  for (const b of [bl, br]) {
    const foot = mesh(gSph(0.12, 10), white);
    foot.position.set(0, -0.38, -0.07);
    foot.scale.set(0.9, 0.5, 1.9);
    b.add(foot);
  }
  body.add(fl, fr, bl, br);

  const tail = new THREE.Group();
  tail.position.set(0, 0.96, 0.4);
  const tb = mesh(gSph(0.125, 10), white);
  tb.position.set(0, 0.03, 0.08);
  tail.add(tb);
  body.add(tail);
  return { group, body, baseY, legs: { fl, fr, bl, br }, ears, tail, tailBase: 0.1, scale: 0.96, slideDrop: 0.34, legAmp: 1.05, tuckMul: 1.0 };
}

// ---------------- LION ----------------
function buildLion() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const gold = mat(0xd9a13b, { rough: 0.88 });
  const mane = mat(0x9a5a1e, { rough: 0.95 });
  const cream = mat(0xf2dfb8, { rough: 0.9 });
  const dark = mat(0x2a1c10, { rough: 0.7 });
  const baseY = 1.02;
  body.position.y = baseY;

  const torso = mesh(gCap(0.32, 0.5, 12), gold);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 1.05, 0.05);
  body.add(torso);
  const chestL = mesh(gSph(0.3, 14), gold);
  chestL.position.set(0, 1.07, -0.36);
  body.add(chestL);
  const belly = mesh(gSph(0.25, 12), cream);
  belly.position.set(0, 0.89, 0.0);
  belly.scale.set(0.8, 0.52, 1.4);
  body.add(belly);

  const head = new THREE.Group();
  head.position.set(0, 1.3, -0.6);
  body.add(head);
  const ring = mesh(gTor(0.31, 0.14, 8, 18), mane);
  ring.position.set(0, 0.0, 0.06);
  head.add(ring);
  const backMane = mesh(gSph(0.33, 14), mane);
  backMane.position.set(0, 0.02, 0.14);
  head.add(backMane);
  // fluffy mane tufts
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const tf = mesh(gSph(0.105, 8), mane);
    tf.position.set(Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.05);
    head.add(tf);
  }
  head.add(mesh(gSph(0.23, 16), gold));
  const muzz = mesh(gSph(0.13, 12), cream);
  muzz.position.set(0, -0.06, -0.2);
  muzz.scale.set(1.05, 0.85, 1);
  head.add(muzz);
  const nose = mesh(gSph(0.05, 8), dark);
  nose.position.set(0, -0.035, -0.31);
  head.add(nose);
  eye(head, -0.11, 0.055, -0.195, 0.036);
  eye(head, 0.11, 0.055, -0.195, 0.036);
  for (const s of [-1, 1]) {
    const ear = mesh(gSph(0.07, 8), gold);
    ear.position.set(s * 0.17, 0.22, -0.02);
    ear.scale.set(1, 1, 0.5);
    head.add(ear);
  }
  const fl = legPivot(-0.2, 0.78, -0.36, 0.1, 0.46, gold, gold, 0.105);
  const fr = legPivot(0.2, 0.78, -0.36, 0.1, 0.46, gold, gold, 0.105);
  const bl = legPivot(-0.21, 0.78, 0.42, 0.1, 0.46, gold, gold, 0.105);
  const br = legPivot(0.21, 0.78, 0.42, 0.1, 0.46, gold, gold, 0.105);
  body.add(fl, fr, bl, br);

  const tail = new THREE.Group();
  tail.position.set(0, 1.1, 0.52);
  const tc = mesh(gCap(0.045, 0.46, 8), gold);
  tc.rotation.x = Math.PI / 2;
  tc.position.z = 0.26;
  tail.add(tc);
  const tuft = mesh(gSph(0.09, 8), mane);
  tuft.position.z = 0.55;
  tail.add(tuft);
  body.add(tail);
  return { group, body, baseY, legs: { fl, fr, bl, br }, ears: null, tail, tailBase: 0.36, scale: 1.08, slideDrop: 0.44, legAmp: 0.9 };
}

// ---------------- RED PANDA ----------------
function buildRedPanda() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const rust = mat(0xb04f2a, { rough: 0.92 });
  const cream = mat(0xf3e3cc, { rough: 0.92 });
  const dark = mat(0x3a241c, { rough: 0.85 });
  const baseY = 0.92;
  body.position.y = baseY;

  const torso = mesh(gCap(0.27, 0.38, 12), rust);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 0.95, 0.02);
  torso.scale.set(0.95, 1, 1);
  body.add(torso);
  const backStripe = mesh(gSph(0.2, 10), dark);
  backStripe.position.set(0, 1.08, 0.1);
  backStripe.scale.set(0.7, 0.4, 1.25);
  body.add(backStripe);

  const head = new THREE.Group();
  head.position.set(0, 1.16, -0.47);
  body.add(head);
  head.add(mesh(gSph(0.235, 16), rust));
  for (const s of [-1, 1]) {
    const ch = mesh(gSph(0.1, 10), cream);
    ch.position.set(s * 0.105, -0.06, -0.14);
    ch.scale.set(0.9, 0.95, 0.8);
    head.add(ch);
    const brow = mesh(gSph(0.04, 6), cream);
    brow.position.set(s * 0.09, 0.1, -0.195);
    head.add(brow);
  }
  const muzz = mesh(gSph(0.1, 10), cream);
  muzz.position.set(0, -0.055, -0.205);
  muzz.scale.set(1.05, 0.8, 0.95);
  head.add(muzz);
  const nose = mesh(gSph(0.04, 8), dark);
  nose.position.set(0, -0.025, -0.295);
  head.add(nose);
  eye(head, -0.105, 0.05, -0.185, 0.036);
  eye(head, 0.105, 0.05, -0.185, 0.036);
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.17, 0.17, 0.02);
    const wti = mesh(gSph(0.085, 10), cream);
    wti.scale.set(1, 1, 0.5);
    ear.add(wti);
    const inn = mesh(gSph(0.05, 8), dark);
    inn.position.set(0, 0, 0.03);
    ear.add(inn);
    head.add(ear);
    ears.push(ear);
  }
  const fl = legPivot(-0.17, 0.68, -0.32, 0.085, 0.36, dark, dark, 0.088);
  const fr = legPivot(0.17, 0.68, -0.32, 0.085, 0.36, dark, dark, 0.088);
  const bl = legPivot(-0.18, 0.68, 0.35, 0.09, 0.36, dark, dark, 0.09);
  const br = legPivot(0.18, 0.68, 0.35, 0.09, 0.36, dark, dark, 0.09);
  body.add(fl, fr, bl, br);

  // ringed fluffy tail
  const tail = new THREE.Group();
  tail.position.set(0, 1.0, 0.44);
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const r0 = 0.115 - i * 0.006;
    const r1 = 0.11 - i * 0.006;
    const seg = mesh(gCyl(r1, r0, 0.17, 12), i % 2 === 0 ? rust : cream);
    seg.rotation.x = Math.PI / 2;
    seg.position.set(0, i * 0.035, 0.1 + i * 0.155);
    tail.add(seg);
  }
  const tip = mesh(gSph(0.095, 10), cream);
  tip.position.set(0, 0.2, 1.03);
  tail.add(tip);
  body.add(tail);
  return { group, body, baseY, legs: { fl, fr, bl, br }, ears, tail, tailBase: 0.28, scale: 0.92, slideDrop: 0.34, legAmp: 0.95 };
}

// ---------------- FALCON ----------------
function buildFalcon() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const slate = mat(0x46586f, { rough: 0.7 });
  const dark = mat(0x232c3a, { rough: 0.65 });
  const cream = mat(0xf0e6d8, { rough: 0.85 });
  const yellow = mat(0xf2b233, { rough: 0.4 });
  const baseY = 1.0;
  body.position.y = baseY;

  const torso = mesh(gCap(0.205, 0.44, 12), slate);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 1.06, 0.0);
  torso.scale.set(1, 0.95, 1);
  body.add(torso);
  const chest = mesh(gSph(0.175, 12), cream);
  chest.position.set(0, 0.98, -0.24);
  chest.scale.set(0.92, 1, 0.9);
  body.add(chest);
  // back markings
  for (let i = 0; i < 5; i++) {
    const bar = mesh(gBox(0.3, 0.03, 0.05), dark);
    bar.position.set(0, 1.24 - i * 0.02, -0.12 + i * 0.11);
    body.add(bar);
  }

  const head = new THREE.Group();
  head.position.set(0, 1.29, -0.46);
  body.add(head);
  head.add(mesh(gSph(0.185, 16), slate));
  const helmet = mesh(gSph(0.165, 12), dark);
  helmet.position.set(0, 0.055, 0.04);
  helmet.scale.set(1.08, 0.82, 1.15);
  head.add(helmet);
  for (const s of [-1, 1]) {
    const ch = mesh(gSph(0.07, 8), cream);
    ch.position.set(s * 0.1, -0.05, -0.08);
    head.add(ch);
    const ey = mesh(gSph(0.04, 8), yellow);
    ey.position.set(s * 0.1, 0.01, -0.14);
    head.add(ey);
    const pu = mesh(gSph(0.022, 6), mat(0x0a0a0a));
    pu.position.set(s * 0.1, 0.01, -0.172);
    head.add(pu);
  }
  const beak = mesh(gCone(0.06, 0.18, 10), yellow);
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, -0.045, -0.24);
  head.add(beak);
  const hook = mesh(gSph(0.028, 6), dark);
  hook.position.set(0, -0.075, -0.32);
  head.add(hook);

  // wings
  const wings = [];
  for (const s of [-1, 1]) {
    const wg = new THREE.Group();
    wg.position.set(s * 0.17, 1.14, -0.05);
    const inner = mesh(gBox(0.95, 0.035, 0.44), slate);
    inner.position.set(s * 0.47, 0, 0);
    wg.add(inner);
    for (let k = 0; k < 3; k++) {
      const f = mesh(gBox(0.5, 0.03, 0.12), dark);
      f.position.set(s * (0.98 + k * 0.02), 0, -0.14 + k * 0.13);
      f.rotation.y = -s * (0.22 - k * 0.22);
      wg.add(f);
    }
    const lead = mesh(gBox(0.9, 0.045, 0.06), dark);
    lead.position.set(s * 0.45, 0, -0.22);
    wg.add(lead);
    body.add(wg);
    wings.push(wg);
  }
  // tail fan
  const tail = new THREE.Group();
  tail.position.set(0, 1.02, 0.4);
  for (let k = -1; k <= 1; k++) {
    const f = mesh(gBox(0.16, 0.03, 0.48), k === 0 ? slate : dark);
    f.position.set(k * 0.13, 0, 0.2);
    f.rotation.y = k * 0.25;
    tail.add(f);
  }
  body.add(tail);
  // tucked talons
  for (const s of [-1, 1]) {
    const l = mesh(gCap(0.04, 0.16, 6), yellow);
    l.position.set(s * 0.11, 0.72, 0.06);
    l.rotation.x = 0.9;
    body.add(l);
    const c = mesh(gSph(0.055, 6), dark);
    c.position.set(s * 0.11, 0.63, -0.02);
    body.add(c);
  }
  return { group, body, baseY, kind: 'bird', wings, tail, tailBase: 0.18, scale: 1.04, slideDrop: 0.3, ears: null };
}

// ---------------- POLAR BEAR ----------------
function buildPolar() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const white = mat(0xf2f3f0, { rough: 0.92 });
  const shade = mat(0xcfd6da, { rough: 0.9 });
  const dark = mat(0x1c1c1c, { rough: 0.4 });
  const baseY = 1.06;
  body.position.y = baseY;

  const torso = mesh(gCap(0.39, 0.52, 14), white);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 1.08, 0.04);
  torso.scale.set(0.95, 1, 1);
  body.add(torso);
  const shoulder = mesh(gSph(0.36, 14), white);
  shoulder.position.set(0, 1.12, -0.38);
  body.add(shoulder);
  const belly = mesh(gSph(0.3, 12), shade);
  belly.position.set(0, 0.9, 0.0);
  belly.scale.set(0.8, 0.5, 1.3);
  body.add(belly);

  const head = new THREE.Group();
  head.position.set(0, 1.4, -0.62);
  body.add(head);
  head.add(mesh(gSph(0.27, 16), white));
  const muzz = mesh(gSph(0.15, 12), white);
  muzz.position.set(0, -0.06, -0.2);
  muzz.scale.set(1.05, 0.85, 1.1);
  head.add(muzz);
  const nose = mesh(gSph(0.055, 8), dark);
  nose.position.set(0, -0.03, -0.34);
  head.add(nose);
  eye(head, -0.11, 0.06, -0.225, 0.036);
  eye(head, 0.11, 0.06, -0.225, 0.036);
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.19, 0.22, 0.03);
    const eo = mesh(gSph(0.078, 10), white);
    eo.scale.set(1, 1, 0.6);
    ear.add(eo);
    const ei = mesh(gSph(0.045, 8), shade);
    ei.position.z = 0.03;
    ear.add(ei);
    head.add(ear);
    ears.push(ear);
  }
  const fl = legPivot(-0.23, 0.76, -0.4, 0.135, 0.46, white, white, 0.14);
  const fr = legPivot(0.23, 0.76, -0.4, 0.135, 0.46, white, white, 0.14);
  const bl = legPivot(-0.24, 0.76, 0.44, 0.14, 0.46, white, white, 0.145);
  const br = legPivot(0.24, 0.76, 0.44, 0.14, 0.46, white, white, 0.145);
  body.add(fl, fr, bl, br);

  const tail = new THREE.Group();
  tail.position.set(0, 1.16, 0.62);
  const tb = mesh(gSph(0.1, 8), white);
  tb.position.z = 0.04;
  tail.add(tb);
  body.add(tail);
  return { group, body, baseY, legs: { fl, fr, bl, br }, ears, tail, tailBase: 0.1, scale: 1.13, slideDrop: 0.5, legAmp: 0.82 };
}

const BUILDERS = {
  cheetah: buildCheetah,
  shiba: buildShiba,
  penguin: buildPenguin,
  rabbit: buildRabbit,
  lion: buildLion,
  redpanda: buildRedPanda,
  falcon: buildFalcon,
  polar: buildPolar,
};

function animate(a, dt, st) {
  const sf = clamp(st.speedFactor, 0, 1.4);
  a.t += dt;
  a.slide += ((st.sliding ? 1 : 0) - a.slide) * Math.min(1, dt * 16);
  a.air += ((st.jumping ? 1 : 0) - a.air) * Math.min(1, dt * 15);
  a.leanS += (st.lean - a.leanS) * Math.min(1, dt * 10);
  const sl = a.slide,
    air = a.air,
    lean = a.leanS;
  const rate = 7.5 + 15 * Math.min(1.25, sf);
  a.phase += dt * rate * (1 - sl * 0.6) * (1 - air * 0.35);
  const p = a.phase;
  const runAmp = 0.55 + 0.45 * Math.min(1, sf + 0.15);

  if (a.legs) {
    for (const k of ['fl', 'fr', 'bl', 'br']) {
      const L = a.legs[k];
      if (!L) continue;
      const front = k[0] === 'f';
      const ph = (front ? 0.55 : -0.55) + (k[1] === 'l' ? 0.32 : 0) * (front ? 1 : -1);
      const run = Math.sin(p + ph) * 0.9 * runAmp * (a.legAmp ?? 1);
      const tuck = front ? 1.05 : -1.0;
      const slidePose = front ? 1.35 : -1.15;
      let target = lerp(run, tuck, air);
      target = lerp(target, slidePose, sl);
      L.rotation.x += (target - L.rotation.x) * Math.min(1, dt * 20);
    }
  }

  if (a.kind === 'quad' || a.kind === 'bird') {
    const bob = Math.abs(Math.sin(p)) * 0.075 * runAmp * (1 - air) * (1 - sl * 0.8);
    a.body.position.y = a.baseY + bob - sl * (a.slideDrop ?? 0.4);
    const pitch = -clamp(st.vy * 0.03, -0.45, 0.4) * air + sl * (a.slideTilt ?? 0.28);
    a.body.rotation.x += (pitch - a.body.rotation.x) * Math.min(1, dt * 14);
  }

  const rollTarget = -lean * 0.3 + (a.kind === 'penguin' ? Math.sin(p) * 0.13 * (1 - sl) * (1 - air) : 0);
  a.body.rotation.z += (rollTarget - a.body.rotation.z) * Math.min(1, dt * 12);

  if (a.tail) {
    const base = a.tailBase ?? 0;
    a.tail.rotation.x = base + Math.sin(p * 1.0) * 0.14 * runAmp - air * 0.35 + sl * 0.35;
    a.tail.rotation.y = Math.sin(p * 0.5) * 0.28 + lean * 0.4;
  }
  if (a.ears) {
    for (let i = 0; i < a.ears.length; i++) {
      const e = a.ears[i];
      const b = a.earBase ? (Array.isArray(a.earBase) ? a.earBase[i] : a.earBase) : 0;
      e.rotation.x = b + Math.sin(p * 2 + i * 1.3) * 0.12 * runAmp - air * 0.5 - sl * 0.55;
    }
  }
  if (a.kind === 'penguin') {
    for (let i = 0; i < a.flippers.length; i++) {
      const sgn = i === 0 ? -1 : 1;
      const spread = sgn * (0.28 + (1 - Math.min(1, sf)) * 0.08) + sgn * Math.sin(p) * 0.18 + sl * sgn * 0.95 - air * sgn * 1.25;
      a.flippers[i].rotation.z += (spread - a.flippers[i].rotation.z) * Math.min(1, dt * 14);
    }
    a.feet[0].rotation.x = Math.sin(p) * 0.55 * (1 - sl) * (1 - air) + air * 0.5;
    a.feet[1].rotation.x = -Math.sin(p) * 0.55 * (1 - sl) * (1 - air) + air * 0.5;
    a.body.position.y = a.baseY + Math.abs(Math.sin(p)) * 0.04 - sl * 0.34;
    const pitch = sl * 0.95 - clamp(st.vy * 0.03, -0.4, 0.4) * air;
    a.body.rotation.x += (pitch - a.body.rotation.x) * Math.min(1, dt * 14);
  }
  if (a.kind === 'bird') {
    for (let i = 0; i < a.wings.length; i++) {
      const sgn = i === 0 ? -1 : 1;
      const flap = sgn * (0.12 + Math.sin(p * 2.1) * (0.62 + sf * 0.22) * (1 - air * 0.55) + sl * 0.75);
      a.wings[i].rotation.z += (flap - a.wings[i].rotation.z) * Math.min(1, dt * 22);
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
  a.group.name = 'animal_' + def.id;
  shadows(a.group, true, false);
  a.update = (dt, st) => animate(a, dt, st);
  return a;
}
