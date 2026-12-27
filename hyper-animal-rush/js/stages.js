// 7 procedural stages: sky, lights, environment map, scrolling road & scenery fields
import {
  THREE, ROAD_W, ROAD_LEN, ROAD_CENTER_Z, clamp, lerp, mod, rand, seeded,
  gBox, gCyl, gSph, gCone, gCap, gTor, gPlane, gIco, gOcta, gExtrude, gLathe, gTube, loftGeo, mergeGeos, mat, mesh, grp, shadows,
} from './util.js';
import {
  getRoad, getLaneGlow, getWindowMat, getSignMat, getGlowTex, getCloudMat, getSaturnTex, getRingTex, getStarTex,
} from './textures.js';
import { dmat, customTex, glassMat, metalMat } from './detailtex.js';

export const STAGES = [
  { id: 'highway', name: '首都高・高速道路', en: 'Metropolitan Highway', icon: '🛣️', desc: '高層ビルを望む3車線の都市高速。車・トラック・バス・工事バリケードをかわせ。', color: '#3d8dff' },
  { id: 'shinkansen', name: '新幹線高架', en: 'Shinkansen Viaduct', icon: '🚄', desc: '富士山を望む高架をぶっ飛ばせ！対向する新幹線に轢かれるな。', color: '#48b7ff' },
  { id: 'ocean', name: '航路・海', en: 'Ocean Shipping Lane', icon: '🌊', desc: '夕焼けの海原を水上疾走。コンテナ船・クレーン・ブイ・丸太を避けろ。', color: '#ff8a3d' },
  { id: 'skyway', name: '空路・雲海', en: 'Skyway Cloud Sea', icon: '☁️', desc: '雲海の上の光の架け橋。旅客機・気球・雷雲コアに注意。', color: '#6fd3ff' },
  { id: 'cyber', name: '夜間ネオンブリッジ', en: 'Cyber Night Bridge', icon: '🌃', desc: 'ネオン輝く夜の吊り橋。ドローンと夜間トラックをかわせ。', color: '#ff4fd8' },
  { id: 'alpine', name: '雪山ロープウェイ', en: 'Alpine Ice Express', icon: '🏔️', desc: '吹雪の氷河を駆け抜けろ。雪上車・雪崩岩・つららアーチに注意。', color: '#bfe3ff' },
  { id: 'saturn', name: '土星の隕石の輪っか', en: 'Saturn Rings', icon: '🪐', desc: '土星のリングベルトを疾走！回転アステロイドを避け、重力加速ゲートへ。', color: '#c9a8ff' },
];
export const ENDLESS_ORDER = ['highway', 'shinkansen', 'ocean', 'skyway', 'cyber', 'alpine', 'saturn'];

const round1 = (v) => Math.round(v * 2) / 2;
const COOL = {};

// ---------- sky dome ----------
function makeSky(st, o) {
  const geo = new THREE.SphereGeometry(1900, 32, 20);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(o.top) },
      horizon: { value: new THREE.Color(o.horizon) },
      bottom: { value: new THREE.Color(o.bottom ?? o.horizon) },
      sunDir: { value: new THREE.Vector3(...(o.sunDir ?? [0.3, 0.3, -0.9])).normalize() },
      sunColor: { value: new THREE.Color(o.sunColor ?? 0xffffff) },
      sunSize: { value: o.sunSize ?? 0.9992 },
      sunGlow: { value: o.sunGlow ?? 0.4 },
      exponent: { value: o.exponent ?? 0.55 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor;
      uniform float sunSize; uniform float sunGlow; uniform float exponent; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(horizon, top, pow(clamp(h, 0.0, 1.0), exponent));
        col = mix(col, bottom, clamp(-h * 4.0, 0.0, 1.0));
        float sd = max(dot(d, normalize(sunDir)), 0.0);
        float disc = smoothstep(sunSize, sunSize + 0.0012, sd);
        col += sunColor * (disc * 1.8 + pow(sd, 200.0) * 0.7 + pow(sd, 10.0) * sunGlow * 0.6);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(geo, m);
  dome.position.y = -30;
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  st.root.add(dome);
  st.own.push(geo, m);
  return dome;
}

function addSun(st, color, intensity, off = [-15, 32, -6], tgt = [0, 0, -22], size = 30, far = 150) {  const L = new THREE.DirectionalLight(color, intensity);
  L.position.set(...off);
  L.target.position.set(...tgt);
  L.castShadow = st.shadows;
  if (st.shadows) {
    const ms = st.shadowSize || 1024;
    L.shadow.mapSize.set(ms, ms);
    const c = L.shadow.camera;
    c.left = -size;
    c.right = size;
    c.top = size;
    c.bottom = -size;
    c.near = 1;
    c.far = far;
    L.shadow.bias = -0.0006;
    L.shadow.normalBias = 0.03;
  }
  st.root.add(L);
  st.root.add(L.target);
  return L;
}

// subtle cool/warm rim light from behind the camera to lift silhouettes
function addRim(st, color, intensity, pos = [0, 9, 20]) {
  const L2 = new THREE.DirectionalLight(color, intensity);
  L2.position.set(...pos);
  L2.target.position.set(0, 1, -8);
  L2.castShadow = false;
  st.root.add(L2);
  st.root.add(L2.target);
  return L2;
}

function makeEnv(renderer, id, o) {
  if (COOL['env_' + id]) return COOL['env_' + id];
  const pm = new THREE.PMREMGenerator(renderer);
  const es = new THREE.Scene();
  const geo = new THREE.SphereGeometry(40, 24, 16);
  const a = new THREE.Color(o.top),
    b = new THREE.Color(o.horizon),
    c = new THREE.Color(o.bottom ?? o.horizon);
  const pos = geo.attributes.position;
  const arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 40;
    const col = y >= 0 ? b.clone().lerp(a, Math.pow(y, 0.65)) : b.clone().lerp(c, clamp(-y * 2.2, 0, 1));
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  const mm = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  es.add(new THREE.Mesh(geo, mm));
  const sunCol = new THREE.Color(o.sun ?? 0xffffff).multiplyScalar(o.sunBoost ?? 5);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(3, 12, 8), new THREE.MeshBasicMaterial({ color: sunCol }));
  sun.position.set(...(o.sunDir ?? [0.3, 0.4, -0.85])).normalize().multiplyScalar(32);
  es.add(sun);
  if (o.extras) o.extras(es);
  const rt = pm.fromScene(es, 0.03, 0.1, 200);
  pm.dispose();
  geo.dispose();
  mm.dispose();
  COOL['env_' + id] = rt;
  return rt;
}

// ---------- road & strips ----------
function addRoad(st, kind, o = {}) {
  const rd = getRoad(kind);
  const m = new THREE.MeshStandardMaterial({ map: rd.map, bumpMap: rd.bump, bumpScale: o.bumpScale ?? 0.07, roughness: o.rough ?? 0.88, metalness: o.metal ?? 0.05 });
  if (o.emissive) {
    m.emissive = new THREE.Color(0xffffff);
    m.emissiveMap = rd.map;
    m.emissiveIntensity = o.emissive;
  }
  const geo = new THREE.PlaneGeometry(ROAD_W, ROAD_LEN);
  const road = new THREE.Mesh(geo, m);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, o.y ?? 0, ROAD_CENTER_Z);
  road.receiveShadow = true;
  st.root.add(road);
  st.own.push(geo, m);
  st.road = () => {
    const off = -mod(st.worldZ / rd.tile, 1);
    rd.map.offset.y = off;
    rd.bump.offset.y = off;
  };
  return road;
}

function addStrip(st, color, x, y, w, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.92, metalness: o.metal ?? 0.02 });
  const geo = new THREE.PlaneGeometry(w, ROAD_LEN);
  const p = new THREE.Mesh(geo, m);
  p.rotation.x = -Math.PI / 2;
  p.position.set(x, y, ROAD_CENTER_Z);
  p.receiveShadow = true;
  st.root.add(p);
  st.own.push(geo, m);
  return p;
}

// ---------- scrolling fields ----------
function makeField(st, count, spacing, build) {
  const L = count * spacing;
  const items = [];
  for (let i = 0; i < count; i++) {
    const o = build(i);
    if (!o) continue;
    st.root.add(o);
    items.push({ o, d: i * spacing });
  }
  st.fields.push({ items, L });
  return items;
}

function makeInstField(st, count, spacing, geo, material, offsets) {
  const L = count * spacing;
  const im = new THREE.InstancedMesh(geo, material, count * offsets.length);
  im.frustumCulled = false;
  im.castShadow = false;
  im.receiveShadow = false;
  st.root.add(im);
  st.instFields.push({ im, count, spacing, L, offsets, dummy: new THREE.Object3D() });
  return im;
}

function building(x, z, w, h, d, kind, baseY = 0, st = null) {
  const rx = Math.max(1, Math.round(w / 6)),
    ry = Math.max(2, Math.round(h / 7));
  const grp = new THREE.Group();
  grp.add(mesh(gBox(round1(w), round1(h), round1(d)), getWindowMat(kind, rx, ry), 0, baseY + h / 2, 0));
  // rooftop slab + parapet + AC units + tank + antenna (merged -> single draw call)
  const R = seeded(Math.abs(Math.round(x * 13 + z * 7 + w * 3 + h * 5)) + 5);
  const items = [];
  const topY = baseY + h;
  items.push({ geo: gBox(round1(w + 0.7), 0.55, round1(d + 0.7)), y: topY + 0.28 });
  items.push({ geo: gBox(round1(w + 0.1), 0.6, round1(d + 0.1)), y: topY + 0.85 });
  const nAC = 1 + Math.floor(R() * 2);
  for (let i = 0; i < nAC; i++) items.push({ geo: gBox(2.2, 1.1, 1.7), x: round1((R() - 0.5) * w * 0.5), y: topY + 1.7, z: round1((R() - 0.5) * d * 0.4) });
  if (h > 24 && R() < 0.65) items.push({ geo: gCyl(1.1, 1.1, 2.2, 10), x: round1((R() - 0.5) * w * 0.3), y: topY + 2.25, z: round1((R() - 0.5) * d * 0.3) });
  if (h > 28) {
    const ax = round1((R() - 0.5) * w * 0.4),
      az = round1((R() - 0.5) * d * 0.3);
    items.push({ geo: gBox(0.24, 6.4, 0.24), x: ax, y: topY + 4.3, z: az });
    items.push({ geo: gBox(2.2, 0.12, 0.12), x: ax, y: topY + 6.6, z: az });
    items.push({ geo: gBox(1.4, 0.1, 0.1), x: ax, y: topY + 5.8, z: az });
    if (kind === 'neon' || kind === 'night' || kind === 'sunset') items.push({ geo: gBox(0.3, 0.3, 0.3), x: ax, y: topY + 7.7, z: az });
  }
  const neonKind = kind === 'neon' || kind === 'night';
  const roofCol = neonKind ? 0x252a45 : kind === 'snowy' ? 0x9aa6b6 : kind === 'sunset' ? 0x4a4158 : 0x5b6472;
  const roofKey = 'roof|' + roofCol + '|' + (neonKind ? 'n' : 'd');
  let roofMatR = ROOFM.get(roofKey);
  if (!roofMatR) {
    roofMatR = dmat('panel', roofCol, { rough: 0.72, metal: neonKind ? 0.35 : 0.12, rx: 1.2, ry: 1.2, bumpScale: 0.03, emissive: neonKind ? 0x1a2050 : undefined, ei: neonKind ? 0.5 : 0 });
    ROOFM.set(roofKey, roofMatR);
  }
  const roofGeo = mergeGeos(null, items);
  if (st && st.own) st.own.push(roofGeo);
  grp.add(mesh(roofGeo, roofMatR));
  grp.position.set(x, 0, z);
  return grp;
}
const ROOFM = new Map();

// displaced mountain geometry (cached)
const MGEO = new Map();
function mountainGeo(r, h, seed, seg = 10) {
  const k = `${r}|${h}|${seed}|${seg}`;
  if (MGEO.has(k)) return MGEO.get(k);
  const g = new THREE.ConeGeometry(r, h, seg, 5, false);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const t = (y + h / 2) / h;
    const ang = Math.atan2(z, x);
    const n = 1 + (0.2 * Math.cos(ang * 3 + seed) + 0.1 * Math.cos(ang * 5 - seed * 2.1)) * (1 - t) + 0.035 * Math.cos(y * 0.11 + seed);
    pos.setXYZ(i, x * n, y + Math.sin(ang * 4 + seed) * 0.03 * h * (1 - t), z * n);
  }
  g.computeVertexNormals();
  MGEO.set(k, g);
  return g;
}
// detailed rock geometry for Saturn scenery
const SG = new Map();
function rockGeo(seed, r = 1) {
  const k = seed + '_' + r;
  if (SG.has(k)) return SG.get(k);
  const g = new THREE.IcosahedronGeometry(r, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const n = 0.76 + 0.36 * Math.abs(Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 + seed * 1.3) + Math.sin(z * 3.3 + seed * 0.7) * 0.5) + 0.12 * Math.cos(x * 6.3 + y * 5.1 + seed);
    pos.setXYZ(i, x * n, y * n, z * n);
  }
  g.computeVertexNormals();
  SG.set(k, g);
  return g;
}

function glowSprite(st, color, x, y, z, scale, opacity = 0.8) {
  const m = new THREE.SpriteMaterial({ map: getGlowTex(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const s = new THREE.Sprite(m);
  s.position.set(x, y, z);
  s.scale.setScalar(scale);
  st.root.add(s);
  st.own.push(m);
  return s;
}

function addStars(st, count, size = 2.0, tint = 0xffffff) {
  const geo = new THREE.BufferGeometry();
  const arr = new Float32Array(count * 3);
  const R = seeded(4242);
  for (let i = 0; i < count; i++) {
    const th = R() * Math.PI * 2;
    const ph = Math.acos(R() * 1.6 - 0.6); // mostly upper
    const r = 1550;
    arr[i * 3] = r * Math.sin(ph) * Math.cos(th);
    arr[i * 3 + 1] = r * Math.cos(ph);
    arr[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const m = new THREE.PointsMaterial({ color: tint, size, sizeAttenuation: false, map: getStarTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const p = new THREE.Points(geo, m);
  p.frustumCulled = false;
  st.root.add(p);
  st.own.push(geo, m);
  return p;
}

// =========================================================
// 1. HIGHWAY
// =========================================================
function buildHighway(st) {
  st.fogColor = new THREE.Color(0xa9c4e0);
  st.envIntensity = 0.85;
  makeSky(st, { top: 0x2a6cc4, horizon: 0xc2dbf4, bottom: 0xa8c2da, sunDir: [-0.38, 0.34, -0.86], sunColor: 0xfff2d8, sunSize: 0.999, sunGlow: 0.6, exponent: 0.55 });
  st.root.add(new THREE.HemisphereLight(0xd6e8ff, 0x69717c, 1.1));
  st.sun = addSun(st, 0xfff1dd, 2.7);
  st.env = makeEnv(st.renderer, 'highway', { top: 0x3f7fd0, horizon: 0xcfe3f7, bottom: 0x6a737e, sun: 0xfff1dd, sunDir: [-0.38, 0.34, -0.86] });
  glowSprite(st, 0xfff4d8, -460, 330, -1250, 520, 0.5);

  addStrip(st, 0x6f7784, 0, -0.08, 140, { rough: 1 });
  addStrip(st, 0x9aa1aa, -5.15, -0.015, 1.9);
  addStrip(st, 0x9aa1aa, 5.15, -0.015, 1.9);
  addRoad(st, 'highway', { rough: 0.86, bumpScale: 0.085 });

  // guardrails: W-beam + tubular top rail + posts with amber reflectors
  for (const sx of [-1, 1]) {
    st.root.add(mesh(gBox(0.09, 0.3, ROAD_LEN), mat(0xe2e7eb, { rough: 0.22, metal: 0.85 }), sx * 4.12, 0.72, ROAD_CENTER_Z));
    st.root.add(mesh(gBox(0.06, 0.16, ROAD_LEN), mat(0xc2c9cf, { rough: 0.3, metal: 0.8 }), sx * 4.12, 0.42, ROAD_CENTER_Z));
    const topRail = mesh(gCyl(0.055, 0.055, ROAD_LEN, 8), mat(0xdde3e8, { rough: 0.2, metal: 0.88 }), sx * 4.2, 0.9, ROAD_CENTER_Z);
    topRail.rotation.x = Math.PI / 2;
    st.root.add(topRail);
    const topRail2 = mesh(gCyl(0.03, 0.03, ROAD_LEN, 6), mat(0xb9c1c8, { rough: 0.3, metal: 0.8 }), sx * 4.2, 1.02, ROAD_CENTER_Z);
    topRail2.rotation.x = Math.PI / 2;
    st.root.add(topRail2);
  }
  makeInstField(st, 220, 6.5, gBox(0.1, 0.85, 0.12), mat(0x8f98a2, { rough: 0.45, metal: 0.6 }), [[-4.2, 0.42, 0], [4.2, 0.42, 0]]);
  makeInstField(st, 220, 6.5, gBox(0.14, 0.08, 0.14), mat(0x7c858f, { rough: 0.45, metal: 0.6 }), [[-4.2, 0.87, 0], [4.2, 0.87, 0]]);
  makeInstField(st, 220, 6.5, gBox(0.05, 0.12, 0.05), mat(0xffb020, { emissive: 0xff9a10, ei: 1.4, rough: 0.4 }), [[-4.13, 0.73, 0], [4.13, 0.73, 0]]);
  // road studs on lane lines
  makeInstField(st, 220, 6.5, gBox(0.1, 0.04, 0.14), mat(0xffd24a, { emissive: 0xffb000, ei: 0.7 }), [[-1.1, 0.03, 0], [1.1, 0.03, 0]]);

  // sound barrier walls (left/right alternating)
  const wallM = mat(0x8fa7bd, { rough: 0.4, metal: 0.3, trans: true, opacity: 0.82 });
  const wallFrame = mat(0x6f7f90, { rough: 0.5, metal: 0.4 });
  makeField(st, 12, 130, (i) => {
    const g = new THREE.Group();
    const s = i % 2 ? 1 : -1;
    g.add(mesh(gBox(0.18, 3.0, 22), wallM, s * 5.9, 1.6, 0));
    for (const dz of [-11, 0, 11]) g.add(mesh(gBox(0.35, 3.3, 0.4), wallFrame, s * 5.9, 1.65, dz));
    return g;
  });

  // streetlight arches
  const poleM = mat(0x8a949e, { rough: 0.35, metal: 0.7 });
  const lampM = mat(0xfff4d6, { emissive: 0xffe9b0, ei: 2.2, rough: 0.4 });
  makeField(st, 13, 125, () => {
    const g = new THREE.Group();
    for (const sx of [-4.4, 4.4]) g.add(mesh(gCyl(0.1, 0.14, 6.8, 10), poleM, sx, 3.4, 0));
    g.add(mesh(gBox(9.2, 0.2, 0.24), poleM, 0, 6.8, 0));
    for (const lx of [-2.2, 0, 2.2]) g.add(mesh(gBox(0.9, 0.1, 0.3), lampM, lx, 6.66, 0));
    return g;
  });

  // overhead sign gantries
  const gantry = (t1, t2) => () => {
    const g = new THREE.Group();
    for (const sx of [-4.8, 4.8]) g.add(mesh(gBox(0.3, 7.2, 0.3), poleM, sx, 3.6, 0));
    g.add(mesh(gBox(10.4, 0.5, 0.4), poleM, 0, 6.9, 0));
    g.add(mesh(gBox(2.7, 1.5, 0.12), getSignMat(t1, { aspect: 1.8, bg: '#0a7a3c' }), -1.9, 5.7, 0));
    g.add(mesh(gBox(2.7, 1.5, 0.12), getSignMat(t2, { aspect: 1.8, bg: '#0b5ea8' }), 1.9, 5.7, 0));
    return g;
  };
  makeField(st, 9, 190, gantry(['↑ SHINJUKU', '新宿 3 km'], ['→ GINZA', '銀座 2 km']));

  // city skyline both sides
  const R = seeded(101);
  makeField(st, 16, 100, () => {
    const g = new THREE.Group();
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        if (k === 1 && R() < 0.3) continue;
        const w = 11 + R() * 10,
          h = 18 + R() * 46,
          d = 10 + R() * 8;
        const x = sx * (11.5 + k * 13 + R() * 7);
        g.add(building(x, -k * 13, w, h, d, 'day', -0.1, st));
      }
    }
    return g;
  });
}

// =========================================================
// 2. SHINKANSEN VIADUCT
// =========================================================
function buildShinkansen(st) {
  st.fogColor = new THREE.Color(0xcfe2f5);
  st.envIntensity = 0.9;
  makeSky(st, { top: 0x2466c8, horizon: 0xd2e8fc, bottom: 0xa9c0d4, sunDir: [-0.3, 0.42, -0.85], sunColor: 0xfff6e4, sunSize: 0.9992, sunGlow: 0.55, exponent: 0.55 });
  st.root.add(new THREE.HemisphereLight(0xd9ebff, 0x77808a, 1.08));
  st.sun = addSun(st, 0xfff6e8, 2.75);
  st.env = makeEnv(st.renderer, 'shinkansen', { top: 0x3f7fd8, horizon: 0xd8ecff, bottom: 0x7f8a96, sun: 0xfff6e8, sunDir: [-0.3, 0.42, -0.85] });

  // ground far below
  addStrip(st, 0x6d7f6a, 0, -16, 400, { rough: 1 });
  addRoad(st, 'shinkansen', { rough: 0.85, bumpScale: 0.09 });
  // deck fascia & walls
  const conc = mat(0xb3b8bf, { rough: 0.85 });
  const concD = mat(0x8d939b, { rough: 0.9 });
  for (const sx of [-1, 1]) {
    st.root.add(mesh(gBox(0.36, 1.0, ROAD_LEN), conc, sx * 4.38, 0.5, ROAD_CENTER_Z));
    st.root.add(mesh(gBox(0.5, 2.6, ROAD_LEN), concD, sx * 4.66, -0.9, ROAD_CENTER_Z));
  }
  st.root.add(mesh(gBox(3.0, 2.2, ROAD_LEN), concD, 0, -1.1, ROAD_CENTER_Z));
  // piers with cap beams & bearing pads
  makeField(st, 16, 100, () => {
    const g = new THREE.Group();
    g.add(mesh(gBox(3.6, 15, 2.4), concD, 0, -9.6, 0));
    g.add(mesh(gBox(4.0, 0.5, 2.7), conc, 0, -2.9, 0));
    g.add(mesh(gBox(6.2, 1.1, 2.8), conc, 0, -2.4, 0));
    g.add(mesh(gBox(6.8, 0.6, 3.2), concD, 0, -16.2, 0));
    for (const sx of [-2.3, -0.8, 0.8, 2.3]) g.add(mesh(gBox(0.7, 0.22, 0.9), mat(0x4a4f57, { rough: 0.7, metal: 0.3 }), sx, -1.75, 0));
    return g;
  });

  // catenary poles + arms
  const steel = mat(0x8d96a0, { rough: 0.4, metal: 0.65 });
  makeField(st, 18, 90, () => {
    const g = new THREE.Group();
    for (const sx of [-1, 1]) {
      g.add(mesh(gCyl(0.1, 0.14, 7.2, 10), steel, sx * 4.95, 3.6, 0));
      g.add(mesh(gBox(2.4, 0.1, 0.1), steel, sx * 3.75, 6.35, 0));
      g.add(mesh(gCyl(0.07, 0.07, 0.16, 8), mat(0x9b5b3a, { rough: 0.4 }), sx * 2.75, 6.22, 0));
    }
    return g;
  });
  // overhead wires
  const wireM = mat(0x2b3038, { rough: 0.5, metal: 0.5 });
  for (const lx of [-2.2, 0, 2.2]) {
    st.root.add(mesh(gBox(0.035, 0.035, ROAD_LEN), wireM, lx, 5.95, ROAD_CENTER_Z));
    st.root.add(mesh(gBox(0.03, 0.03, ROAD_LEN), wireM, lx, 6.38, ROAD_CENTER_Z));
  }

  // trackside buildings below
  const RB = seeded(202);
  makeField(st, 14, 115, () => {
    const g = new THREE.Group();
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const w = 12 + RB() * 10,
          h = 26 + RB() * 42,
          d = 12 + RB() * 8;
        const x = sx * (20 + k * 20 + RB() * 10);
        g.add(building(x, -k * 16, w, h, d, 'day', -16, st));
        if (RB() < 0.4) g.add(mesh(gBox(0.3, 6, 0.3), mat(0x8a949e, { metal: 0.5, rough: 0.4 }), x, -16 + h + 3, -k * 16));
      }
    }
    return g;
  });

  // Mt Fuji & ridges (displaced mountains, far, unaffected by fog)
  const fuji = mesh(mountainGeo(470, 430, 3, 14), new THREE.MeshBasicMaterial({ color: 0x93acd0, fog: false }), -170, 199, -1340);
  st.root.add(fuji);
  const snowCap = mesh(mountainGeo(150, 150, 8, 14), new THREE.MeshBasicMaterial({ color: 0xf6f9ff, fog: false }), -170, 334, -1340);
  st.root.add(snowCap);
  st.own.push(fuji.geometry, fuji.material, snowCap.geometry, snowCap.material);
  const ridgeM = new THREE.MeshBasicMaterial({ color: 0x9db6d6, fog: false });
  st.own.push(ridgeM);
  let ri = 1;
  for (const [x, z, r, h] of [[300, -1250, 260, 190], [-420, -1300, 300, 230], [80, -1400, 220, 150], [520, -1380, 300, 210]]) {
    const rg = mesh(mountainGeo(r, h, ri++, 8), ridgeM, x, h / 2 - 16, z);
    st.root.add(rg);
  }
  // clouds
  const cm = getCloudMat(0xffffff, 0.82);
  for (let i = 0; i < 12; i++) {
    const s = new THREE.Sprite(cm);
    s.position.set(-700 + ((i * 197) % 1400), 150 + ((i * 53) % 160), -700 - ((i * 137) % 550));
    s.scale.set(150 + (i % 4) * 60, 70 + (i % 3) * 30, 1);
    st.root.add(s);
  }
  glowSprite(st, 0xfff8e8, -400, 520, -1300, 480, 0.55);
}

// =========================================================
// 3. OCEAN SHIPPING LANE
// =========================================================
function buildOcean(st) {
  st.fogColor = new THREE.Color(0xffb98c);
  st.envIntensity = 0.8;
  makeSky(st, { top: 0x1b3a80, horizon: 0xffa650, bottom: 0xff9a52, sunDir: [0.1, 0.05, -0.99], sunColor: 0xfff0b4, sunSize: 0.9992, sunGlow: 0.9, exponent: 0.5 });
  st.root.add(new THREE.HemisphereLight(0xffc896, 0x1c3a5e, 0.8));
  st.sun = addSun(st, 0xffb36a, 1.9, [10, 24, -18], [0, 0, -22], 32, 160);
  st.env = makeEnv(st.renderer, 'ocean', { top: 0x244a8a, horizon: 0xffb06a, bottom: 0x1a3a60, sun: 0xffd08a, sunDir: [0.1, 0.05, -0.99] });
  addRim(st, 0xffd9a8, 0.55, [4, 8, 18]);
  glowSprite(st, 0xffd890, 130, 95, -1400, 520, 0.62);

  // ---- animated water shader ----
  st.waterUniforms = {
    uTime: { value: 0 },
    uFogNear: { value: 100 },
    uFogFar: { value: 400 },
    uFogColor: { value: new THREE.Color(0xffb98c) },
    uDeep: { value: new THREE.Color(0x0b2a52) },
    uShallow: { value: new THREE.Color(0x1f6a96) },
    uSky: { value: new THREE.Color(0xffc88a) },
    uSun: { value: new THREE.Color(0xfff0c0) },
    uSunDir: { value: new THREE.Vector3(0.1, 0.05, -0.99).normalize() },
    uFoam: { value: new THREE.Color(0xffffff) },
  };
  const wgeo = new THREE.PlaneGeometry(900, 1560, 110, 110);
  const wmat = new THREE.ShaderMaterial({
    uniforms: st.waterUniforms,
    vertexShader: `
      uniform float uTime; varying vec3 vWorld; varying vec3 vView;
      float waveH(vec2 p, float t){
        float h = 0.0;
        h += sin(p.x*0.11 + p.y*0.07 + t*1.05) * 0.30;
        h += sin(p.x*0.27 - p.y*0.19 + t*1.65) * 0.15;
        h += sin(p.x*0.55 + p.y*0.41 + t*2.5) * 0.07;
        h += sin(p.x*1.1 - p.y*0.8 + t*3.3) * 0.03;
        return h;
      }
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        wp.y += waveH(wp.xz, uTime);
        vWorld = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vView = mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uTime; uniform float uFogNear; uniform float uFogFar;
      uniform vec3 uFogColor; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky; uniform vec3 uSun; uniform vec3 uSunDir; uniform vec3 uFoam;
      varying vec3 vWorld; varying vec3 vView;
      float waveH(vec2 p, float t){
        float h = 0.0;
        h += sin(p.x*0.11 + p.y*0.07 + t*1.05) * 0.30;
        h += sin(p.x*0.27 - p.y*0.19 + t*1.65) * 0.15;
        h += sin(p.x*0.55 + p.y*0.41 + t*2.5) * 0.07;
        h += sin(p.x*1.1 - p.y*0.8 + t*3.3) * 0.03;
        return h;
      }
      void main(){
        vec2 p = vWorld.xz;
        float t = uTime;
        float e = 0.4;
        float h0 = waveH(p, t);
        float hx = waveH(p + vec2(e, 0.0), t);
        float hz = waveH(p + vec2(0.0, e), t);
        vec3 n = normalize(vec3((h0 - hx) * 1.6, e, (h0 - hz) * 1.6));
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 4.0);
        fres = mix(0.05, 1.0, clamp(fres, 0.0, 1.0));
        vec3 col = mix(uDeep, uShallow, clamp(h0 * 0.9 + 0.5, 0.0, 1.0));
        col = mix(col, uSky, fres * 0.8);
        vec3 sd = normalize(uSunDir);
        vec3 r = reflect(-sd, n);
        float rs = max(dot(r, viewDir), 0.0);
        col += uSun * pow(rs, 240.0) * 3.4;
        col += uSun * pow(rs, 14.0) * 0.28;
        float crest = smoothstep(0.36, 0.6, h0 + waveH(p * 2.3 + 4.0, t * 1.6) * 0.35);
        float streak = smoothstep(0.5, 0.95, sin(p.y * 0.55 + p.x * 0.3 + t * 1.3 + sin(p.x * 0.6) * 2.0) * 0.5 + 0.5);
        col = mix(col, uFoam, crest * streak * 0.55);
        float dist = length(vView);
        float fogF = smoothstep(uFogNear, uFogFar, dist);
        col = mix(col, uFogColor, fogF);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const water = new THREE.Mesh(wgeo, wmat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.02, ROAD_CENTER_Z);
  water.frustumCulled = false;
  st.root.add(water);
  st.own.push(wgeo, wmat);

  // lane glow overlay
  const lg = getLaneGlow();
  const lgMat = new THREE.MeshBasicMaterial({ map: lg.map, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  const lgGeo = new THREE.PlaneGeometry(6.4, ROAD_LEN);
  const laneGlow = new THREE.Mesh(lgGeo, lgMat);
  laneGlow.rotation.x = -Math.PI / 2;
  laneGlow.position.set(0, 0.09, ROAD_CENTER_Z);
  st.root.add(laneGlow);
  st.own.push(lgGeo, lgMat);

  // buoys along the channel edges (bobbing)
  const buoyG = () => {
    const g = new THREE.Group();
    g.add(mesh(gSph(0.5, 10), mat(0xff5a2a, { rough: 0.5 }), 0, 0.1, 0));
    g.add(mesh(gCone(0.3, 0.9, 8), mat(0xf4f4f4, { rough: 0.5 }), 0, 0.8, 0));
    g.add(mesh(gSph(0.12, 8), mat(0x7fffd0, { emissive: 0x30ffb0, ei: 2.2 }), 0, 1.35, 0));
    return g;
  };
  makeField(st, 20, 80, (i) => {
    const g = new THREE.Group();
    const l = buoyG(),
      r = buoyG();
    l.position.set(-7.2, 0, 0);
    r.position.set(7.2, 0, 0);
    g.add(l, r);
    return g;
  });

  // lighthouses on rocky islets
  const lhM = mat(0xf2f4f6, { rough: 0.7 });
  const lhR = mat(0xd23b3b, { rough: 0.6 });
  makeField(st, 4, 400, (i) => {
    const g = new THREE.Group();
    const s = i % 2 ? 1 : -1;
    const x = s * 26;
    g.add(mesh(gCone(7, 3.2, 10), mat(0x4a4f58, { rough: 1, flat: true }), x, 0.6, 0));
    g.add(mesh(gCyl(1.1, 1.6, 12, 12), lhM, x, 7.2, 0));
    g.add(mesh(gCyl(1.15, 1.15, 2.2, 12), lhR, x, 5.5, 0));
    g.add(mesh(gCyl(1.3, 1.3, 0.5, 12), lhR, x, 13.4, 0));
    g.add(mesh(gSph(0.9, 10), mat(0xfff2b0, { emissive: 0xffe08a, ei: 2.6 }), x, 14.4, 0));
    return g;
  });

  // distant islands (displaced volcanic peaks)
  const islM = mat(0x2f4a5e, { rough: 1, flat: true });
  let ii = 1;
  for (const [x, z, r, h] of [[-220, -1050, 170, 52], [240, -1180, 220, 70], [-340, -1320, 260, 92], [120, -1380, 150, 40], [-90, -1420, 200, 58]]) {
    const m = mesh(mountainGeo(r, h, ii++, 9), islM, x, h / 2 - 1, z);
    m.rotation.y = x;
    st.root.add(m);
  }

  // far container ships on the sides
  makeField(st, 4, 400, (i) => {
    const g = new THREE.Group();
    const s = i % 2 ? 1 : -1;
    const x = s * (34 + (i % 3) * 8);
    const hullC = i % 2 ? 0x7c2d26 : 0x1f3a5e;
    g.add(mesh(gBox(9, 4.2, 42), mat(hullC, { rough: 0.6 }), x, 1.9, 0));
    g.add(mesh(gBox(8.6, 1.2, 42), mat(0xdfe3e8, { rough: 0.5 }), x, 4.2, 0));
    const cols = [0xd23b3b, 0x2f6fd0, 0x3fa66b, 0xe3a41d, 0xf2f4f6];
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < 2; c++) {
        if ((r * 2 + c + i) % 7 === 5) continue;
        g.add(mesh(gBox(3.9, 2.3, 5.4), mat(cols[(r * 2 + c + i) % cols.length], { rough: 0.55 }), x + (c - 0.5) * 4.0, 6.0, -10 + r * 5.6));
      }
    g.add(mesh(gBox(7, 7.5, 5), mat(0xf2f4f6, { rough: 0.5 }), x, 8.4, 17));
    g.add(mesh(gCyl(1.4, 1.6, 4.4, 10), mat(0x2b2f38, { rough: 0.5 }), x, 15, 18));
    return g;
  });

  // sunset clouds
  const cmS = new THREE.SpriteMaterial({ map: getCloudMat(0xffffff, 0.8).map, color: 0xffb880, transparent: true, opacity: 0.65, depthWrite: false, fog: false });
  st.own.push(cmS);
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(cmS);
    s.position.set(-800 + ((i * 211) % 1600), 130 + ((i * 47) % 170), -900 - ((i * 157) % 500));
    s.scale.set(190 + (i % 4) * 70, 70 + (i % 3) * 24, 1);
    st.root.add(s);
  }
  glowSprite(st, 0xff9a4a, 130, 40, -1380, 900, 0.45);

  st.custom = (dt, worldZ, speed, time) => {
    st.waterUniforms.uTime.value = time;
    const off = -mod(worldZ / lg.tile, 1);
    lg.map.offset.y = off;
    st.waterUniforms.uFogNear.value = st.fogNear ?? 100;
    st.waterUniforms.uFogFar.value = st.fogFar ?? 400;
    if (laneGlow) laneGlow.position.y = 0.09 + Math.sin(time * 1.3) * 0.04;
  };
}

// =========================================================
// 4. SKYWAY CLOUD SEA
// =========================================================
function buildSkyway(st) {
  st.fogColor = new THREE.Color(0xbfe2ff);
  st.envIntensity = 0.95;
  makeSky(st, { top: 0x14409a, horizon: 0xb2e0ff, bottom: 0xd8efff, sunDir: [0.25, 0.5, -0.83], sunColor: 0xfff8e8, sunSize: 0.9992, sunGlow: 0.85, exponent: 0.5 });
  st.root.add(new THREE.HemisphereLight(0xe2f3ff, 0x8ab0d8, 1.15));
  st.sun = addSun(st, 0xfff6e0, 2.85);
  st.env = makeEnv(st.renderer, 'skyway', { top: 0x2a6fd8, horizon: 0xcfeaff, bottom: 0xb0d8f8, sun: 0xfffbe8, sunDir: [0.25, 0.5, -0.83] });
  glowSprite(st, 0xfffbe8, 380, 640, -1200, 560, 0.75);

  // cloud sea floor
  const cTex = getCloudMat(0xffffff, 0.9).map.clone();
  cTex.needsUpdate = true;
  cTex.wrapS = cTex.wrapT = THREE.RepeatWrapping;
  cTex.repeat.set(14, 22);
  cTex.offset.set(0.2, 0);
  const seaMat = new THREE.MeshBasicMaterial({ map: cTex, color: 0xd7ecff, fog: true });
  const seaGeo = new THREE.PlaneGeometry(1000, 1900);
  const sea = new THREE.Mesh(seaGeo, seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -26, -700);
  st.root.add(sea);
  st.own.push(cTex, seaMat, seaGeo);

  addRoad(st, 'skyway', { rough: 0.32, metal: 0.45, bumpScale: 0.02, emissive: 0.55 });
  // glowing deck rails
  for (const sx of [-1, 1]) {
    st.root.add(mesh(gBox(0.16, 0.22, ROAD_LEN), mat(0x9fe9ff, { emissive: 0x6fd6ff, ei: 1.8, rough: 0.3 }), sx * 3.86, 0.12, ROAD_CENTER_Z));
    st.root.add(mesh(gBox(0.06, 0.9, ROAD_LEN), mat(0xbfe9ff, { rough: 0.2, metal: 0.6, trans: true, opacity: 0.55 }), sx * 3.96, 0.55, ROAD_CENTER_Z));
  }
  // light arches
  makeField(st, 32, 50, (i) => {
    const g = new THREE.Group();
    const col = i % 2 ? 0x8fe9ff : 0xc9a8ff;
    const tor = mesh(gTor(4.5, 0.1, 8, 36), mat(col, { emissive: col, ei: 2.2, rough: 0.3 }), 0, 0.05, 0);
    tor.scale.set(1, 0.62, 1);
    g.add(tor);
    for (const sx of [-4.4, 4.4]) g.add(mesh(gBox(0.3, 0.2, 0.6), mat(0xdfe9f2, { rough: 0.3, metal: 0.7 }), sx, 0.08, 0));
    return g;
  });
  // cloud puffs drifting below and beside the bridge
  const cm = getCloudMat(0xffffff, 0.9);
  const R = seeded(303);
  makeField(st, 28, 58, (i) => {
    const g = new THREE.Group();
    for (let k = 0; k < 2; k++) {
      const s = new THREE.Sprite(cm);
      const side = R() < 0.5 ? -1 : 1;
      const x = R() < 0.3 ? (R() - 0.5) * 30 : side * (9 + R() * 22);
      s.position.set(x, -7 + R() * 12, 0);
      const sc = 14 + R() * 20;
      s.scale.set(sc, sc * 0.55, 1);
      g.add(s);
    }
    return g;
  });
  // sky traffic lights
  makeField(st, 24, 67, (i) => {
    const g = new THREE.Group();
    const col = i % 3 === 0 ? 0xff5050 : 0x7ff2ff;
    const m = mat(col, { emissive: col, ei: 2.6, rough: 0.4 });
    for (const sx of [-1, 1]) {
      const s = mesh(gSph(0.16, 8), m, sx * (8 + (i % 5) * 2.5), 2.5 + ((i * 7) % 6), 0);
      g.add(s);
    }
    return g;
  });
  // distant floating islands/clouds high in the sky
  const cm2 = new THREE.SpriteMaterial({ map: getCloudMat(0xffffff, 0.9).map, color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
  st.own.push(cm2);
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(cm2);
    s.position.set(-800 + ((i * 233) % 1600), 40 + ((i * 67) % 220), -700 - ((i * 149) % 600));
    s.scale.set(180 + (i % 4) * 70, 80 + (i % 3) * 30, 1);
    st.root.add(s);
  }
}

// =========================================================
// 5. CYBER NIGHT BRIDGE
// =========================================================
function buildCyber(st) {
  st.fogColor = new THREE.Color(0x1a1238);
  st.envIntensity = 0.5;
  makeSky(st, { top: 0x05061a, horizon: 0x3c1a66, bottom: 0x0e0820, sunDir: [0, 0.2, -1], sunSize: 2.0, sunGlow: 0, exponent: 0.6 });
  addStars(st, 700, 2.0, 0xdfe6ff);
  st.root.add(new THREE.HemisphereLight(0x7a6cff, 0x1a1030, 0.6));
  st.sun = addSun(st, 0xa8b8ff, 1.0);
  addRim(st, 0x7fd8ff, 0.75, [-3, 6, 18]);
  st.env = makeEnv(st.renderer, 'cyber', {
    top: 0x0a0c28, horizon: 0x6a2490, bottom: 0x120a22, sun: 0xc0a0ff, sunDir: [0, 0.5, -0.8], sunBoost: 2.5,
    extras: (es) => {
      for (const [x, y, c] of [[-18, 6, 0xff40d0], [18, 8, 0x30e0ff], [0, 16, 0xff5080], [-24, 12, 0x7050ff]]) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(2.4, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(6) }));
        s.position.set(x, y, -20);
        es.add(s);
      }
    },
  });
  glowSprite(st, 0xcfd6ff, -420, 560, -1400, 300, 0.7);
  // neon point lights near the track
  const pl1 = new THREE.PointLight(0xff3fd0, 42, 46, 1.6);
  pl1.position.set(-6.5, 5.5, -16);
  st.root.add(pl1);
  const pl2 = new THREE.PointLight(0x35e8ff, 42, 46, 1.6);
  pl2.position.set(6.5, 5.5, -16);
  st.root.add(pl2);

  addRoad(st, 'cyber', { rough: 0.24, metal: 0.55, bumpScale: 0.035, emissive: 0.42 });
  // side neon rails
  for (const sx of [-1, 1]) {
    const col = sx < 0 ? 0xff3fd0 : 0x35e8ff;
    st.root.add(mesh(gBox(0.14, 0.16, ROAD_LEN), mat(col, { emissive: col, ei: 2.4, rough: 0.3 }), sx * 3.88, 0.85, ROAD_CENTER_Z));
    st.root.add(mesh(gBox(0.24, 0.7, ROAD_LEN), mat(0x161a2a, { rough: 0.4, metal: 0.6 }), sx * 3.98, 0.35, ROAD_CENTER_Z));
  }
  // suspension towers + cables
  const towerM = mat(0x2a3050, { rough: 0.35, metal: 0.6, emissive: 0x1a2050, ei: 0.4 });
  const cableM = mat(0x5c6cb0, { rough: 0.3, metal: 0.8, emissive: 0x303a80, ei: 0.5 });
  makeField(st, 4, 400, () => {
    const g = new THREE.Group();
    for (const sx of [-1, 1]) {
      g.add(mesh(gBox(0.7, 34, 0.7), towerM, sx * 5.4, 17, 0));
      g.add(mesh(gBox(0.5, 1.5, 0.5), mat(0xff3fd0, { emissive: 0xff3fd0, ei: 2.4 }), sx * 5.4, 34.4, 0));
      g.add(mesh(gBox(0.5, 0.5, 0.5), mat(0x35e8ff, { emissive: 0x35e8ff, ei: 2.6 }), sx * 5.4, 22, 0.4));
      g.add(mesh(gBox(0.5, 0.5, 0.5), mat(0x35e8ff, { emissive: 0x35e8ff, ei: 2.6 }), sx * 5.4, 14, 0.4));
    }
    for (const y of [16, 26, 33]) g.add(mesh(gBox(11.4, 0.5, 0.5), towerM, 0, y, 0));
    g.add(mesh(gBox(11.4, 0.3, 0.3), mat(0xff3fd0, { emissive: 0xff3fd0, ei: 2.0 }), 0, 26.35, 0));
    return g;
  });
  for (const sx of [-1, 1]) st.root.add(mesh(gBox(0.12, 0.12, ROAD_LEN), cableM, sx * 4.35, 6.4, ROAD_CENTER_Z));
  makeInstField(st, 200, 8, gBox(0.03, 5.6, 0.03), cableM, [[-4.35, 3.3, 0], [4.35, 3.3, 0]]);

  // neon arches
  makeField(st, 26, 62, (i) => {
    const g = new THREE.Group();
    const col = i % 2 ? 0xff3fd0 : 0x35e8ff;
    const tor = mesh(gTor(4.4, 0.09, 8, 36), mat(col, { emissive: col, ei: 2.4, rough: 0.3 }), 0, 0.05, 0);
    tor.scale.set(1, 0.62, 1);
    g.add(tor);
    const tor2 = mesh(gTor(4.1, 0.04, 6, 32), mat(i % 2 ? 0x35e8ff : 0xff3fd0, { emissive: i % 2 ? 0x35e8ff : 0xff3fd0, ei: 2.0, rough: 0.3 }), 0, 0.05, 0);
    tor2.scale.set(1, 0.62, 1);
    g.add(tor2);
    return g;
  });

  // city towers with neon windows
  const R = seeded(505);
  makeField(st, 16, 100, () => {
    const g = new THREE.Group();
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        if (k === 1 && R() < 0.4) continue;
        const w = 11 + R() * 10,
          h = 22 + R() * 46,
          d = 10 + R() * 8;
        const x = sx * (18 + k * 18 + R() * 9);
        g.add(building(x, -k * 16, w, h, d, 'neon', -0.1, st));
        const billCol = [0xff3fd0, 0x35e8ff, 0xffe14a, 0xb07bff][Math.floor(R() * 4)];
        const bill = mesh(gBox(w * 0.7, h * 0.16, 0.3), mat(billCol, { emissive: billCol, ei: 1.9, rough: 0.4 }), x, h * (0.5 + R() * 0.3), -k * 16 + d / 2 + 0.2);
        g.add(bill);
      }
    }
    return g;
  });
  // glowing street-side billboards
  makeField(st, 16, 100, (i) => {
    const g = new THREE.Group();
    const s = i % 2 ? 1 : -1;
    const col = [0xff3fd0, 0x35e8ff, 0xffe14a, 0x7fff8a][i % 4];
    g.add(mesh(gCyl(0.14, 0.16, 4.4, 8), towerM, s * 5.4, 2.2, 0));
    const board = mesh(gBox(2.4, 1.5, 0.16), mat(col, { emissive: col, ei: 2.0, rough: 0.35 }), s * 5.4, 4.6, 0);
    board.rotation.y = s * 0.5;
    g.add(board);
    return g;
  });
}

// =========================================================
// 6. ALPINE ICE EXPRESS
// =========================================================
function buildAlpine(st) {
  st.fogColor = new THREE.Color(0xe4edf7);
  st.envIntensity = 0.9;
  makeSky(st, { top: 0x4676b8, horizon: 0xe6f0fb, bottom: 0xdbe6f2, sunDir: [0.18, 0.5, -0.85], sunColor: 0xfffaf0, sunSize: 0.9994, sunGlow: 0.45, exponent: 0.62 });
  st.root.add(new THREE.HemisphereLight(0xf0f6ff, 0x9fb0c4, 1.2));
  st.sun = addSun(st, 0xfff4e0, 2.3);
  addRim(st, 0xdcefff, 0.4, [0, 10, 20]);
  st.env = makeEnv(st.renderer, 'alpine', { top: 0x8fb0d8, horizon: 0xeaf2fa, bottom: 0xcfdbe8, sun: 0xfffaf0, sunDir: [0.18, 0.5, -0.85] });
  glowSprite(st, 0xffffff, 260, 600, -1300, 300, 0.22);

  addStrip(st, 0xe4eef8, 0, -0.08, 160, { rough: 0.9 });
  addStrip(st, 0xd5e3f2, -9, -0.02, 10, { rough: 0.85 });
  addStrip(st, 0xd5e3f2, 9, -0.02, 10, { rough: 0.85 });
  addRoad(st, 'alpine', { rough: 0.62, metal: 0.08, bumpScale: 0.055, emissive: 0.06 });

  // snowbanks along the edge (low-poly icosahedron lumps)
  makeInstField(st, 190, 8, gIco(0.62, 0), mat(0xf4f9ff, { rough: 0.85, flat: true }), [[-4.55, 0.05, 0, 0, 0, 0, 1.0], [4.55, 0.05, 0, 0, 0, 0, 1.0], [-4.9, 0.1, 3.4, 0, 1, 0, 1.25], [4.9, 0.1, 3.4, 0, 2, 0, 1.25]]);

  // snowy pine trees
  const RB = seeded(606);
  const trunkM = mat(0x5b4632, { rough: 0.9 });
  const pineM = mat(0x1f5244, { rough: 0.85, flat: true });
  const snowM = mat(0xf4f9ff, { rough: 0.85, flat: true });
  makeField(st, 20, 80, () => {
    const g = new THREE.Group();
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      const x = s * (8 + RB() * 16);
      const z = (RB() - 0.5) * 30;
      const sc = 0.9 + RB() * 1.0;
      const t = new THREE.Group();
      t.add(mesh(gCyl(0.16, 0.22, 1.4, 8), trunkM, 0, 0.7, 0));
      for (let lv = 0; lv < 2; lv++) {
        t.add(mesh(gCone(1.2 - lv * 0.36, 1.7, 8), pineM, 0, 1.85 + lv * 1.15, 0));
        t.add(mesh(gCone(0.8 - lv * 0.24, 0.5, 8), snowM, 0, 2.32 + lv * 1.15, 0));
      }
      t.position.set(x, 0, z);
      t.scale.setScalar(sc);
      t.rotation.y = RB() * 3;
      g.add(t);
    }
    return g;
  });

  // ropeway pylons + hanging gondolas (decor)
  const steel = mat(0x7d8792, { rough: 0.45, metal: 0.6 });
  const gondM = mat(0xd23b3b, { rough: 0.45, metal: 0.2 });
  makeField(st, 6, 260, (i) => {
    const g = new THREE.Group();
    for (const sx of [-1, 1]) {
      g.add(mesh(gCyl(0.18, 0.26, 13, 8), steel, sx * 10.5, 6.5, 0));
      g.add(mesh(gBox(1.2, 0.2, 1.2), steel, sx * 10.5, 13.1, 0));
    }
    g.add(mesh(gBox(21, 0.05, 0.05), mat(0x2b3038, { rough: 0.5, metal: 0.5 }), 0, 12.4, 0));
    for (const [x, z] of [[-4.5, 0], [3.5, 12]]) {
      g.add(mesh(gBox(0.06, 0.7, 0.06), steel, x, 12.0, z));
      g.add(mesh(gBox(1.0, 0.9, 0.9), gondM, x, 11.2, z));
      g.add(mesh(gBox(1.02, 0.36, 0.92), mat(0x0c141d, { rough: 0.1, metal: 0.6 }), x, 11.3, z));
    }
    return g;
  });

  // far snowy peaks (displaced mountains with snow caps)
  const peakM = new THREE.MeshBasicMaterial({ color: 0xb8c9de, fog: false });
  const snowPeakM = new THREE.MeshBasicMaterial({ color: 0xf7fbff, fog: false });
  st.own.push(peakM, snowPeakM);
  let pi2 = 1;
  for (const [x, z, r, h] of [[-330, -1200, 300, 380], [340, -1250, 280, 330], [-60, -1380, 250, 290], [600, -1300, 320, 360], [-620, -1320, 320, 350]]) {
    const sd = pi2++;
    const p = mesh(mountainGeo(r, h, sd, 10), peakM, x, h / 2 - 12, z);
    p.rotation.y = x * 0.01;
    st.root.add(p);
    const cap = mesh(mountainGeo(r * 0.42, h * 0.32, sd + 9, 10), snowPeakM, x, h - h * 0.17 - 12, z);
    st.root.add(cap);
  }
  // gentle cloud haze
  const cm = getCloudMat(0xffffff, 0.55);
  for (let i = 0; i < 10; i++) {
    const s = new THREE.Sprite(cm);
    s.position.set(-700 + ((i * 199) % 1400), 130 + ((i * 59) % 150), -800 - ((i * 131) % 450));
    s.scale.set(220 + (i % 3) * 80, 90 + (i % 3) * 30, 1);
    st.root.add(s);
  }

  // falling snow (Points)
  const SN = 700;
  const sgeo = new THREE.BufferGeometry();
  const sp = new Float32Array(SN * 3);
  const RS = seeded(707);
  for (let i = 0; i < SN; i++) {
    sp[i * 3] = (RS() - 0.5) * 60;
    sp[i * 3 + 1] = RS() * 30;
    sp[i * 3 + 2] = 8 - RS() * 90;
  }
  sgeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const smat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.24, map: getStarTex(), transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true, fog: false });
  const snow = new THREE.Points(sgeo, smat);
  snow.frustumCulled = false;
  st.root.add(snow);
  st.own.push(sgeo, smat);
  st.custom = (dt, worldZ, speed) => {
    const arr = sgeo.attributes.position.array;
    const sf = clamp(speed / 700, 0, 1.3);
    for (let i = 0; i < SN; i++) {
      arr[i * 3 + 1] -= dt * (2.5 + sf * 9);
      arr[i * 3] += Math.sin(worldZ * 0.01 + i) * dt * 1.2;
      arr[i * 3 + 2] += dt * speed * 0.25;
      if (arr[i * 3 + 1] < 0) arr[i * 3 + 1] = 30;
      if (arr[i * 3 + 2] > 8) arr[i * 3 + 2] = -82;
    }
    sgeo.attributes.position.needsUpdate = true;
  };
}

// =========================================================
// 7. SATURN RINGS
// =========================================================
function buildSaturn(st) {
  st.fogColor = new THREE.Color(0x0c1430);
  st.envIntensity = 0.75;
  makeSky(st, { top: 0x03030c, horizon: 0x0d1234, bottom: 0x050510, sunDir: [0.3, 0.36, -0.88], sunColor: 0xfff4e0, sunSize: 0.9997, sunGlow: 0.5, exponent: 0.6 });
  addStars(st, 1100, 2.4, 0xdfe8ff);
  addStars(st, 300, 1.4, 0xa0c8ff);
  st.root.add(new THREE.HemisphereLight(0x8fa8ff, 0x201830, 0.55));
  st.sun = addSun(st, 0xfff0dd, 2.4, [16, 34, -14], [0, 0, -22], 34, 160);
  addRim(st, 0x9fb8ff, 0.85, [-2, 9, 20]);
  st.env = makeEnv(st.renderer, 'saturn', { top: 0x0a1034, horizon: 0x2c3f74, bottom: 0x1a2040, sun: 0xfff0dd, sunDir: [0.3, 0.36, -0.88], sunBoost: 4 });

  // Saturn + rings as a huge backdrop
  const planet = new THREE.Group();
  planet.position.set(560, 270, -1750);
  const sTex = getSaturnTex();
  const pMat = new THREE.MeshBasicMaterial({ map: sTex, fog: false });
  const pMesh = new THREE.Mesh(new THREE.SphereGeometry(340, 48, 32), pMat);
  planet.add(pMesh);
  const rTex = getRingTex();
  const rMat = new THREE.MeshBasicMaterial({ map: rTex, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const rMesh = new THREE.Mesh(new THREE.PlaneGeometry(1560, 1560), rMat);
  rMesh.position.set(0, 0, 40);
  rMesh.rotation.z = -0.32;
  planet.add(rMesh);
  const rBack = new THREE.Mesh(new THREE.PlaneGeometry(1560, 1560), rMat);
  rBack.position.set(0, 0, -345);
  rBack.rotation.z = -0.32;
  planet.add(rBack);
  st.root.add(planet);
  st.own.push(pMesh.geometry, pMat, rMesh.geometry, rMat);
  glowSprite(st, 0x8fa8ff, 560, 270, -1500, 1300, 0.3);
  // small moon
  const moon = mesh(gSph(55, 20), new THREE.MeshBasicMaterial({ color: 0xcfc8ba, fog: false }), -520, 420, -1500);
  st.root.add(moon);
  st.own.push(moon.material);

  addStrip(st, 0x2a3654, 0, -0.2, 120, { rough: 0.8, metal: 0.2 });
  addRoad(st, 'saturn', { rough: 0.5, metal: 0.28, bumpScale: 0.05, emissive: 0.3 });
  // glowing belt edges
  for (const sx of [-1, 1]) {
    st.root.add(mesh(gBox(0.12, 0.12, ROAD_LEN), mat(0xc9a8ff, { emissive: 0xb07bff, ei: 2.2, rough: 0.3 }), sx * 3.86, 0.12, ROAD_CENTER_Z));
    st.root.add(mesh(gBox(0.08, 0.08, ROAD_LEN), mat(0x8ff3ff, { emissive: 0x6fe0ff, ei: 1.6, rough: 0.3 }), sx * 4.6, 0.06, ROAD_CENTER_Z));
  }
  // floating ice shards along the belt edges (instanced)
  const iceM = mat(0xcfefff, { rough: 0.1, metal: 0.2, emissive: 0x3fa8ff, ei: 0.28, trans: true, opacity: 0.9 });
  const R = seeded(808);
  const offs = [];
  for (let k = 0; k < 6; k++) {
    const s = k % 2 ? 1 : -1;
    offs.push([s * (5.5 + R() * 9), 0.2 + R() * 1.5, R() * 20, 0, R() * 3, 0, 0.35 + R() * 0.9]);
  }
  makeInstField(st, 70, 23, gOcta(0.6), iceM, offs);
  // floating asteroids decor (textured displaced rocks)
  const rockM = dmat('rock', 0x96897a, { rough: 0.95, metal: 0.05, rx: 2, ry: 2, bumpScale: 0.09 });
  const rockM2 = dmat('rock', 0x74685b, { rough: 0.95, metal: 0.05, rx: 2, ry: 2, bumpScale: 0.09 });
  let rk = 1;
  makeField(st, 24, 66, (i) => {
    const g = new THREE.Group();
    for (let k = 0; k < 2; k++) {
      const s = (i + k) % 2 ? 1 : -1;
      const m = mesh(rockGeo(rk++, 1.6), k ? rockM2 : rockM, s * (9 + R() * 14), 2 + R() * 7, (R() - 0.5) * 30);
      m.scale.set(1 + R() * 0.8, 0.8 + R() * 0.6, 1 + R() * 0.8);
      m.rotation.set(R() * 3, R() * 3, R() * 3);
      g.add(m);
    }
    return g;
  });
  // crystal arches over the belt
  makeField(st, 16, 100, (i) => {
    const g = new THREE.Group();
    const col = i % 2 ? 0xb07bff : 0x8ff3ff;
    const tor = mesh(gTor(4.5, 0.12, 8, 36), mat(col, { emissive: col, ei: 2.2, rough: 0.3 }), 0, 0.05, 0);
    tor.scale.set(1, 0.62, 1);
    g.add(tor);
    for (let k = 0; k < 5; k++) {
      const s = k % 2 ? 1 : -1;
      const c = mesh(gOcta(0.5), iceM, s * (4.3 + (k % 3) * 0.5), 0.6 + (k % 3) * 1.2, 0);
      c.scale.set(0.5, 1.4 + (k % 2) * 0.6, 0.5);
      c.rotation.z = s * 0.4;
      g.add(c);
    }
    return g;
  });
}

const BUILDERS = { highway: buildHighway, shinkansen: buildShinkansen, ocean: buildOcean, skyway: buildSkyway, cyber: buildCyber, alpine: buildAlpine, saturn: buildSaturn };

export function stageMeta(id) {
  return STAGES.find((s) => s.id === id) || STAGES[0];
}

export function buildStage(id, renderer, opts = {}) {
  const meta = stageMeta(id);
  const st = {
    id: meta.id,
    meta,
    renderer,
    shadows: opts.shadows !== false,
    shadowSize: opts.shadowSize || 1024,
    root: new THREE.Group(),
    fields: [],
    instFields: [],
    own: [],
    worldZ: 0,
  };
  st.root.name = 'stage_' + id;
  BUILDERS[meta.id](st);

  const update = (dt, worldZ, speed, time) => {
    st.worldZ = worldZ;
    if (st.road) st.road();
    for (const f of st.fields) {
      for (const it of f.items) it.o.position.z = -mod(it.d - worldZ, f.L);
    }
    for (const f of st.instFields) {
      const { im, count, spacing, L, offsets, dummy } = f;
      let idx = 0;
      for (let i = 0; i < count; i++) {
        const z0 = -mod(i * spacing - worldZ, L);
        for (const o of offsets) {
          dummy.position.set(o[0], o[1], z0 + (o[2] || 0));
          dummy.rotation.set(o[3] || 0, o[4] || 0, o[5] || 0);
          const sc = o[6] || 1;
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          im.setMatrixAt(idx++, dummy.matrix);
        }
      }
      im.instanceMatrix.needsUpdate = true;
    }
    if (st.custom) st.custom(dt, worldZ, speed, time);
  };
  const dispose = () => {
    if (st.root.parent) st.root.parent.remove(st.root);
    for (const x of st.own) {
      try {
        if (x && x.dispose) x.dispose();
      } catch (e) {}
    }
    st.fields = [];
    st.instFields = [];
    st.own = [];
  };
  return { ...st, update, dispose };
}
