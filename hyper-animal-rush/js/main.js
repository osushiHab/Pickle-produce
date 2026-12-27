// Hyper Animal Rush — main game loop, UI, input, physics, spawner, FX
import { THREE, LANES, clamp, lerp, smoothstep, mod, pick, rand, randi, shuffle, gTor } from './util.js';
import { STAGES, ENDLESS_ORDER, stageMeta, buildStage } from './stages.js';
import { ANIMALS, createAnimal } from './animals.js';
import { KITS, createObstacle, createPickup } from './obstacles.js';
import { AudioSys } from './audio.js';
import { getStarTex } from './textures.js';
import { View2D } from './view2d.js';

const $ = (id) => document.getElementById(id);

// ---------------- save (individual localStorage keys) ----------------
const LS = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v === null ? d : v;
    } catch (e) {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, String(v));
    } catch (e) {}
  },
};
const save = {
  best: parseInt(LS.get('har_best', '0'), 10) || 0,
  char: LS.get('har_char', 'cheetah'),
  stage: LS.get('har_stage', 'endless'),
  volume: clamp(parseInt(LS.get('har_volume', '80'), 10) || 0, 0, 100),
  muted: LS.get('har_muted', '0') === '1',
  quality: LS.get('har_quality', 'auto'),
};
if (!ANIMALS.some((a) => a.id === save.char)) save.char = 'cheetah';
if (save.stage !== 'endless' && !STAGES.some((s) => s.id === save.stage)) save.stage = 'endless';
if (!['auto', 'high', 'low'].includes(save.quality)) save.quality = 'auto';

// ---------------- constants ----------------
const STAGE_TIME = 30;
let state = 'title';
let stage = null,
  stageId = '';
let animal = null,
  animalId = save.char;
let run = null;
let obstacles = [],
  items = [];
let stageHighlight = save.stage;
let debugGod = false;
let debugFreeze = false;
let debugNoRender = false;
let clockT = 0;
let dpr = 1,
  autoTier = 0,
  slowStreak = 0;

let renderer = null, scene = null, camera = null, dyn = null, playerRoot = null, animalHolder = null, shieldMesh = null, shieldWire = null, magnetRing = null;
let view2d = null;
let canvasEl = null;
const V = { webgl: false, lost: false };
let curFogNear = 14, curFogFar = 300;
let audio = new AudioSys();
let preview = { time: 0, worldZ: 0, speed: 23.6, camOrbit: 0 };
let camOffsetOn = false;
let lastCalls = 0;

// =========================================================
// BOOT
// =========================================================
// WebGL 立ち上げ：この端末で実績のある { canvas, antialias: true, alpha: true } を最優先（powerPreference は付けない）
function tryCreateRenderer(canvas) {
  const attempts = [
    { antialias: true, alpha: true },
    { antialias: false, alpha: true },
    { antialias: false, alpha: false, depth: true, stencil: false },
  ];
  let cv = canvas;
  for (let i = 0; i < attempts.length; i++) {
    try {
      const r = new THREE.WebGLRenderer(Object.assign({ canvas: cv }, attempts[i]));
      const gl = r.getContext ? r.getContext() : null;
      if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) {
        try { r.dispose(); } catch (e) {}
        continue;
      }
      return { renderer: r, canvas: cv, attempt: i };
    } catch (e) {
      console.warn('[HAR] WebGLRenderer attempt ' + i + ' failed:', e && e.message);
    }
  }
  // 最終手段：属性を完全デフォルトにした WebGL2 コンテキストを自前で作って Three.js に渡す
  try {
    const cv2 = document.createElement('canvas');
    cv2.id = 'gl';
    cv2.setAttribute('aria-label', canvas.getAttribute('aria-label') || 'ゲーム画面');
    if (canvas.parentNode) canvas.parentNode.replaceChild(cv2, canvas);
    let gl = null;
    try { gl = cv2.getContext('webgl2', { failIfMajorPerformanceCaveat: false }); } catch (e) { gl = null; }
    if (gl && typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      const r = new THREE.WebGLRenderer({ canvas: cv2, context: gl });
      return { renderer: r, canvas: cv2, attempt: 3, gl };
    }
  } catch (e) {
    console.warn('[HAR] manual webgl2 context failed:', e && e.message);
  }
  return null;
}

function showFallback(msg) {
  const fb = $('fallback');
  if (msg) {
    const p = fb.querySelector('p');
    if (p) p.textContent = msg;
  }
  fb.classList.add('on');
  $('boot').classList.add('hide');
}

function boot() {
  const canvas0 = $('gl');
  const res = tryCreateRenderer(canvas0);
  canvasEl = $('gl');
  if (res) {
    V.webgl = true;
    renderer = res.renderer;
    canvasEl = res.canvas;
    try {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.shadowMap.enabled = save.quality !== 'low';
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    } catch (e) {}
    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xa9c4e0, 20, 300);
    scene.background = new THREE.Color(0xa9c4e0);
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.25, 3600);
    camera.position.set(0, 3, 7);
    scene.add(camera);
    dyn = new THREE.Group();
    scene.add(dyn);
    playerRoot = new THREE.Group();
    animalHolder = new THREE.Group();
    playerRoot.add(animalHolder);
    scene.add(playerRoot);
    shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(1.3, 20, 14), new THREE.MeshBasicMaterial({ color: 0x5fd0ff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
    shieldWire = new THREE.Mesh(new THREE.SphereGeometry(1.33, 14, 10), new THREE.MeshBasicMaterial({ color: 0xaeeaff, wireframe: true, transparent: true, opacity: 0.35, depthWrite: false }));
    shieldMesh.add(shieldWire);
    shieldMesh.position.y = 0.95;
    shieldMesh.visible = false;
    playerRoot.add(shieldMesh);
    magnetRing = new THREE.Mesh(gTor(1.5, 0.05, 8, 32), new THREE.MeshBasicMaterial({ color: 0xff6ad8, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    magnetRing.rotation.x = Math.PI / 2;
    magnetRing.visible = false;
    playerRoot.add(magnetRing);
    initFx();
    initSpeedLines();
    canvasEl.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onContextLost(); }, false);
    console.info('[HAR] WebGL2 renderer ready (attempt ' + res.attempt + ') three r' + THREE.REVISION);
  } else {
    // WebGL が全滅したときだけ：高精細 2D Canvas（擬似3Dパースペクティブ）で全機能を動かす
    V.webgl = false;
    document.body.classList.add('mode2d');
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.25, 3600);
    camera.position.set(0, 3, 7);
    view2d = new View2D(canvasEl, camera);
    initFxData();
    console.warn('[HAR] WebGL unavailable -> high-detail 2D Canvas renderer active');
  }
  // ---- common init ----
  initDpr();
  setAnimal(animalId);
  preview.camOrbit = 0.6;
  ensureStage(previewStageId());
  refreshTitle();
  refreshCharUI();
  refreshQualityUI();
  refreshVer();
  bindUI();
  bindInput();
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 200));
  onResize();
  state = 'title';
  showScreen('titleScreen');
  $('boot').classList.add('hide');
  requestAnimationFrame(loop);
}

// プレイ中に WebGL コンテキストが失われた場合 → 2D レンダラーへ自動切替して続行
function onContextLost() {
  if (!V.webgl || V.lost) return;
  V.lost = true;
  V.webgl = false;
  console.warn('[HAR] WebGL context lost -> switching to high-detail 2D renderer');
  try { if (stage) stage.dispose(); } catch (e) {}
  stage = null;
  stageId = '';
  try { if (renderer) renderer.dispose(); } catch (e) {}
  renderer = null;
  scene = null;
  dyn = null;
  playerRoot = null;
  animalHolder = null;
  animal = null;
  shieldMesh = null;
  magnetRing = null;
  fxGeo = null;
  const old = $('gl');
  const nc = document.createElement('canvas');
  nc.id = 'gl';
  nc.setAttribute('aria-label', (old && old.getAttribute('aria-label')) || '爆速アニマルラッシュ ゲーム画面');
  if (old && old.parentNode) old.parentNode.replaceChild(nc, old);
  view2d = new View2D(nc, camera);
  document.body.classList.add('mode2d');
  autoTier = 1;
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  applyDpr();
  if (run && run.order && run.order[run.cycleIdx]) ensureStage(run.order[run.cycleIdx]);
  else ensureStage(previewStageId());
  refreshVer();
  flash('rgba(255,255,255,0.8)', 0.5);
  banner('2D描画モードに切替しました', 1600, true);
}

function initDpr() {
  const base = window.devicePixelRatio || 1;
  if (save.quality === 'low') {
    autoTier = 3;
    dpr = 1;
  } else if (save.quality === 'high') {
    autoTier = 0;
    dpr = Math.min(base, 2);
  } else {
    autoTier = 0;
    dpr = V.webgl ? Math.min(base, 1.75) : Math.min(base, 1.5);
  }
  applyDpr();
}

function applyDpr() {
  const w = window.innerWidth,
    h = window.innerHeight;
  if (V.webgl && renderer) {
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
  } else if (view2d) {
    view2d.resize(w, h, dpr);
  }
  camera.aspect = w / h;
  if (camOffsetOn) camera.setViewOffset(w, h, 0, h * 0.1, w, h);
  camera.updateProjectionMatrix();
}

function onResize() {
  applyDpr();
}

function refreshVer() {
  const el = $('ver');
  if (!el) return;
  el.textContent = V.webgl ? 'Three.js r' + THREE.REVISION + ' ・ 全7ステージ ・ 全8キャラ' : '2D Canvas描画モード（WebGL非対応）・ 全7ステージ ・ 全8キャラ';
}

// =========================================================
// FX: particle bursts + speed lines
// =========================================================
const FXN = 280;
const fxPos = new Float32Array(FXN * 3);
const fxCol = new Float32Array(FXN * 3);
const fxParts = [];
let fxCursor = 0;
let fxGeo, fxMat;
function initFxData() {
  for (let i = 0; i < FXN; i++) {
    fxParts.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1 });
    fxPos[i * 3 + 1] = -999;
  }
}
function initFx() {
  initFxData();
  fxGeo = new THREE.BufferGeometry();
  fxGeo.setAttribute('position', new THREE.BufferAttribute(fxPos, 3));
  fxGeo.setAttribute('color', new THREE.BufferAttribute(fxCol, 3));
  fxMat = new THREE.PointsMaterial({ size: 0.36, map: getStarTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const pts = new THREE.Points(fxGeo, fxMat);
  pts.frustumCulled = false;
  scene.add(pts);
}
const _c = new THREE.Color();
function burst(x, y, z, color, count = 10, spd = 6, up = 2, life = 0.5) {
  _c.set(color);
  for (let k = 0; k < count; k++) {
    const p = fxParts[fxCursor];
    fxCursor = (fxCursor + 1) % FXN;
    p.life = life * (0.6 + Math.random() * 0.6);
    p.max = p.life;
    p.x = x + (Math.random() - 0.5) * 0.4;
    p.y = y + (Math.random() - 0.5) * 0.4;
    p.z = z + (Math.random() - 0.5) * 0.4;
    const a = Math.random() * Math.PI * 2;
    const s = spd * (0.35 + Math.random());
    p.vx = Math.cos(a) * s;
    p.vz = Math.sin(a) * s * 0.7;
    p.vy = up * (0.3 + Math.random()) + Math.random() * 1.5;
    p.r = _c.r;
    p.g = _c.g;
    p.b = _c.b;
  }
}
function updateFx(dt) {
  for (let i = 0; i < FXN; i++) {
    const p = fxParts[i];
    if (p.life > 0) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 10 * dt;
      const f = Math.max(0, p.life / p.max);
      fxPos[i * 3] = p.x;
      fxPos[i * 3 + 1] = p.life > 0 ? p.y : -999;
      fxPos[i * 3 + 2] = p.z;
      fxCol[i * 3] = p.r * f;
      fxCol[i * 3 + 1] = p.g * f;
      fxCol[i * 3 + 2] = p.b * f;
    }
  }
  fxGeo.attributes.position.needsUpdate = true;
  fxGeo.attributes.color.needsUpdate = true;
}

// speed lines attached to camera
const SLN = 110;
let slGeo, slMat, slPts = [];
function initSpeedLines() {
  slGeo = new THREE.BufferGeometry();
  slGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SLN * 6), 3));
  slMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const ls = new THREE.LineSegments(slGeo, slMat);
  ls.frustumCulled = false;
  camera.add(ls);
  for (let i = 0; i < SLN; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 2.8 + Math.random() * 7.5;
    slPts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.68 + 0.8, z: -Math.random() * 95, sp: 0.65 + Math.random() * 0.8 });
  }
}
function updateSpeedLines(dt, speed, factor, boosting, active = true) {
  const op = active ? clamp((factor - 0.14) * 1.05, 0, 0.72) * (boosting ? 1.3 : 1) : 0;
  slMat.opacity += (op - slMat.opacity) * Math.min(1, dt * 6);
  if (slMat.opacity < 0.012) return;
  const arr = slGeo.attributes.position.array;
  const len = 1.5 + factor * 16 + (boosting ? 12 : 0);
  for (let i = 0; i < SLN; i++) {
    const p = slPts[i];
    p.z += dt * (speed * 1.7 + 30) * p.sp;
    if (p.z > 5) p.z = -96 - Math.random() * 12;
    arr[i * 6] = p.x;
    arr[i * 6 + 1] = p.y;
    arr[i * 6 + 2] = p.z;
    arr[i * 6 + 3] = p.x;
    arr[i * 6 + 4] = p.y;
    arr[i * 6 + 5] = p.z - len;
  }
  slGeo.attributes.position.needsUpdate = true;
}

// =========================================================
// STAGE / ANIMAL management
// =========================================================
function previewStageId() {
  return save.stage === 'endless' ? 'highway' : save.stage;
}

function ensureStage(id) {
  if (stage && stage.id === id) return;
  if (stage) stage.dispose();
  stageId = id;
  if (V.webgl) {
    stage = buildStage(id, renderer, { shadows: save.quality !== 'low', shadowSize: (window.devicePixelRatio || 1) > 1.5 || save.quality === 'high' ? 2048 : 1024 });
    scene.add(stage.root);
    scene.fog.color.copy(stage.fogColor);
    scene.background = stage.fogColor.clone();
    scene.environment = stage.env ? stage.env.texture : null;
    scene.environmentIntensity = stage.envIntensity ?? 0.8;
  } else {
    // 2D レンダラー用の軽量ステージ（メタ情報だけ持つ）
    stage = { id, meta: stageMeta(id), root: null, fields: [], instFields: [], own: [], fogColor: new THREE.Color(0x9db9d6), envIntensity: 0, env: null, update() {}, dispose() {} };
    if (view2d) view2d.setStage(id);
  }
}

function applyFog(speed) {
  const near = 14 + speed * 0.36;
  const far = clamp(105 + speed * 1.05, 300, 1400);
  curFogNear = near;
  curFogFar = far;
  if (V.webgl && scene && scene.fog) {
    scene.fog.near = near;
    scene.fog.far = far;
    if (stage && stage.waterUniforms) {
      stage.waterUniforms.uFogNear.value = near;
      stage.waterUniforms.uFogFar.value = far;
    }
  }
  return far;
}

function setAnimal(id) {
  animalId = id;
  if (V.webgl) {
    if (animal && animalHolder) animalHolder.remove(animal.group);
    animal = createAnimal(id);
    animalHolder.add(animal.group);
  } else if (view2d) {
    view2d.setAnimal(id);
  }
}

function selectChar(id, previewOnly = false) {
  if (!ANIMALS.some((a) => a.id === id)) return;
  setAnimal(id);
  if (!previewOnly) {
    save.char = id;
    LS.set('har_char', id);
  }
  refreshCharUI();
  refreshTitle();
}

function resetPlayer() {
  if (V.webgl) {
    playerRoot.position.set(0, 0, 0);
    playerRoot.rotation.set(0, 0, 0);
    animalHolder.position.set(0, 0, 0);
    animalHolder.rotation.set(0, 0, 0);
    shieldMesh.visible = false;
    magnetRing.visible = false;
  }
  setAnimal(animalId);
}

function clearDyn() {
  if (V.webgl && dyn) {
    while (dyn.children.length) dyn.remove(dyn.children[0]);
  }
  obstacles = [];
  items = [];
}

// =========================================================
// PREVIEW (title / select screens)
// =========================================================
function updatePreview(dt) {
  preview.time += dt;
  preview.worldZ += preview.speed * dt;
  ensureStage(previewStageId());
  applyFog(preview.speed);
  $('vignette').style.opacity = '0';
  document.body.classList.remove('boosting');
  if (V.webgl) {
    stage.update(dt, preview.worldZ, preview.speed, clockT);
    playerRoot.position.set(0, 0, 0);
    shieldMesh.visible = false;
    magnetRing.visible = false;
    slMat.opacity += (0 - slMat.opacity) * Math.min(1, dt * 8);
    animal.update(dt, { speedFactor: 0.42, jumping: false, vy: 0, sliding: false, lean: 0 });
  }
  audio.setEngine(0, false, false);
}

// =========================================================
// SPEED CURVE & HELPERS
// =========================================================
function speedAt(t) {
  if (t <= 30) return 60 + 30 * t + 0.85 * t * t; // → 1,725 km/h at 30s
  const tau = t - 30;
  return Math.min(4200, 1725 + 81 * tau + 0.55 * tau * tau);
}
function sfOf(kmh) {
  return clamp(Math.sqrt(clamp(kmh, 0, 4200) / 3000), 0, 1.22);
}

// =========================================================
// BANNERS / FLASH
// =========================================================
let bannerTO = 0,
  toastTO = 0;
function banner(text, ms = 1400, small = false) {
  const el = $('banner');
  el.textContent = text;
  el.className = 'show' + (small ? ' small' : '');
  clearTimeout(bannerTO);
  bannerTO = setTimeout(() => {
    el.className = small ? 'small' : '';
  }, ms);
}
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTO);
  toastTO = setTimeout(() => el.classList.remove('show'), 750);
}
function flash(color, alpha) {
  const el = $('flash');
  el.style.transition = 'none';
  el.style.background = color;
  el.style.opacity = String(alpha);
  requestAnimationFrame(() => {
    el.style.transition = 'opacity 0.5s';
    el.style.opacity = '0';
  });
}

// =========================================================
// RUN lifecycle
// =========================================================
function startRun() {
  audio.init();
  audio.setVolume(save.volume / 100);
  audio.setMuted(save.muted);
  audio.resume();
  audio.startMusic();
  audio.setTempo(132);

  const order = save.stage === 'endless' ? ENDLESS_ORDER.slice() : [save.stage];
  clearDyn();
  ensureStage(order[0]);
  resetPlayer();

  run = {
    order,
    endless: save.stage === 'endless',
    cycleIdx: 0,
    time: 0,
    worldZ: 0,
    kmh: 60,
    speed: 60 / 3.6,
    distance: 0,
    topKmh: 60,
    lane: 1,
    x: 0,
    y: 0,
    vy: 0,
    onGround: true,
    sliding: false,
    slideT: 0,
    slideAmt: 0,
    lean: 0,
    shield: 0,
    invT: 1.0,
    boostT: 0,
    magnetT: 0,
    slowT: 0,
    shake: 0,
    coins: 0,
    nearMiss: 0,
    smashes: 0,
    score: 0,
    rows: 0,
    nextRow: 70,
    nextStageAt: STAGE_TIME,
    coinCombo: 0,
    coinComboT: 0,
    crashT: 0,
    crashVY: 0,
    crashVX: 0,
    crashVZ: 0,
  };

  state = 'playing';
  showScreen(null);
  $('hud').classList.add('on');
  document.body.classList.add('playing');
  document.body.classList.remove('crashed', 'boosting');
  camera.fov = 62;
  applyFog(run.speed);
  if (V.webgl) stage.update(0.001, 0, run.speed, clockT);
  banner(`${stage.meta.icon} ${stage.meta.name}`, 1500);
  updateHUD(run, true);
  audio.sfx('stage');
}

function switchStage() {
  const r = run;
  r.cycleIdx = (r.cycleIdx + 1) % ENDLESS_ORDER.length;
  clearDyn();
  ensureStage(ENDLESS_ORDER[r.cycleIdx]);
  r.nextRow = r.worldZ + 100 + r.speed * 0.55;
  banner(`STAGE ${r.cycleIdx + 1}  ${stage.meta.icon} ${stage.meta.name}`, 2000);
  audio.sfx('stage');
  audio.setTempo(132 + r.cycleIdx * 6);
  flash('rgba(255,255,255,0.9)', 0.65);
}

function crash(ob) {
  if (state !== 'playing') return;
  state = 'crashing';
  const r = run;
  r.crashT = 0;
  r.crashVY = 6.5;
  r.crashVZ = 6.5;
  r.crashVX = (Math.random() - 0.5) * 3;
  r.shake = 1.0;
  audio.sfx('hit');
  audio.stopMusic();
  audio.setEngine(0, false, false);
  burst(r.x, 1.0, 0, 0xffa030, 34, 12, 5, 0.9);
  burst(r.x, 1.0, 0, 0xffffff, 12, 8, 4, 0.6);
  flash('rgba(255,90,40,0.6)', 0.55);
  document.body.classList.add('crashed');
  document.body.classList.remove('playing');
}

function updateCrash(dt) {
  const r = run;
  r.crashT += dt;
  r.crashVY -= 20 * dt;
  r.speed *= Math.pow(0.06, dt);
  r.worldZ += r.speed * dt;
  r.shake = Math.max(0, r.shake - dt * 1.8);
  applyFog(r.speed);
  if (V.webgl) {
    playerRoot.position.y += r.crashVY * dt;
    if (playerRoot.position.y < 0) {
      playerRoot.position.y = 0;
      r.crashVY = Math.abs(r.crashVY) * 0.32;
    }
    playerRoot.position.z = Math.min(8.5, playerRoot.position.z + r.crashVZ * dt);
    playerRoot.position.x += r.crashVX * dt;
    animalHolder.rotation.x -= dt * 7.5;
    animalHolder.rotation.z += dt * 5;
    stage.update(dt * 0.6, r.worldZ, r.speed, clockT);
    for (const ob of obstacles) ob.obj.position.z = r.worldZ - ob.d;
    for (const it of items) it.obj.position.z = r.worldZ - it.d;
    updateFx(dt);
    updateSpeedLines(dt, r.speed, sfOf(r.kmh), false, false);
  }
  $('vignette').style.opacity = '0.5';
  if (r.crashT > 1.15) finishRun();
}

function finishRun() {
  const r = run;
  const isBest = r.score > save.best;
  if (isBest) {
    save.best = r.score;
    LS.set('har_best', save.best);
  }
  $('overScore').textContent = r.score.toLocaleString('en-US');
  $('overBest').textContent = save.best.toLocaleString('en-US');
  $('overDist').textContent = Math.floor(r.distance).toLocaleString('en-US') + ' m';
  $('overSpeed').textContent = Math.round(r.topKmh).toLocaleString('en-US') + ' km/h';
  $('overNear').textContent = String(r.nearMiss);
  $('overCoins').textContent = String(r.coins);
  $('overStage').textContent = r.endless ? `STAGE ${r.cycleIdx + 1}・${stage.meta.name}` : stage.meta.name;
  $('overNew').classList.toggle('on', isBest && r.score > 0);
  $('overTitle').textContent = isBest && r.score > 0 ? '自己ベスト更新！' : 'クラッシュ！';
  state = 'gameover';
  $('hud').classList.remove('on');
  document.body.classList.remove('playing', 'boosting');
  audio.stopMusic();
  audio.setEngine(0, false, false);
  audio.sfx('over');
  showScreen('overScreen');
}

function togglePause() {
  if (state === 'playing') {
    state = 'paused';
    audio.setEngine(0, false, false);
    audio.stopMusic();
    audio.sfx('click');
    document.body.classList.remove('playing');
    showScreen('pauseScreen');
  } else if (state === 'paused') {
    state = 'playing';
    showScreen(null);
    document.body.classList.add('playing');
    audio.resume();
    audio.startMusic();
    audio.sfx('click');
  }
}

function toTitle() {
  audio.stopMusic();
  audio.setEngine(0, false, false);
  run = null;
  clearDyn();
  resetPlayer();
  ensureStage(previewStageId());
  $('hud').classList.remove('on');
  document.body.classList.remove('playing', 'crashed', 'boosting');
  $('vignette').style.opacity = '0';
  camera.fov = 60;
  state = 'title';
  refreshTitle();
  showScreen('titleScreen');
}

function showScreen(id) {
  for (const s of ['titleScreen', 'charScreen', 'stageScreen', 'settingsScreen', 'pauseScreen', 'overScreen']) {
    const el = $(s);
    if (el) el.classList.toggle('on', s === id);
  }
}

function openCharSelect() {
  state = 'charselect';
  preview.camOrbit = 0.9;
  ensureStage(previewStageId());
  refreshCharUI();
  showScreen('charScreen');
  audio.sfx('click');
}
function openStageSelect() {
  state = 'stageselect';
  stageHighlight = save.stage;
  ensureStage(previewStageId());
  buildStageCards();
  showScreen('stageScreen');
  audio.sfx('click');
}
function openSettings() {
  $('setVol').value = String(save.volume);
  $('setVolVal').textContent = String(save.volume);
  $('setMute').checked = save.muted;
  refreshQualityUI();
  showScreen('settingsScreen');
}

// =========================================================
// HUD
// =========================================================
let hudTick = 0;
function updateHUD(r, force = false) {
  $('hudSpeedVal').textContent = Math.round(r.kmh).toLocaleString('en-US');
  $('hudScore').textContent = r.score.toLocaleString('en-US');
  $('hudDist').textContent = Math.floor(r.distance).toLocaleString('en-US') + ' m';
  $('hudStage').textContent = r.endless ? `${r.cycleIdx + 1}/7 ${stage.meta.icon} ${stage.meta.name}` : `${stage.meta.icon} ${stage.meta.name}`;
  hudTick++;
  if (force || (hudTick & 7) === 0) {
    let html = '';
    if (r.shield > 0) html += '<span>🛡 シールド</span>';
    if (r.boostT > 0) html += `<span>⚡ ${r.boostT.toFixed(1)}s</span>`;
    if (r.magnetT > 0) html += `<span>🧲 ${Math.ceil(r.magnetT)}s</span>`;
    if (r.invT > 0.05 && r.shield <= 0 && r.boostT <= 0) html += '<span>✨ 無敵</span>';
    const el = $('hudPw');
    if (el.__h !== html) {
      el.innerHTML = html;
      el.__h = html;
    }
  }
}

// =========================================================
// PLAYER ACTIONS
// =========================================================
function actMove(dir) {
  if (state !== 'playing') return;
  const r = run;
  const nl = clamp(r.lane + dir, 0, 2);
  if (nl !== r.lane) {
    r.lane = nl;
    audio.sfx('swish');
  }
}
function actJump() {
  if (state !== 'playing') return;
  const r = run;
  if (r.onGround) {
    r.vy = 9.9;
    r.onGround = false;
    r.sliding = false;
    r.slideT = 0;
    audio.sfx('jump');
    burst(r.x, 0.1, 0.1, 0xe8f0fa, 6, 3, 1.5, 0.3);
  }
}
function actSlide() {
  if (state !== 'playing') return;
  const r = run;
  if (r.onGround) {
    if (!r.sliding) audio.sfx('slide');
    r.sliding = true;
    r.slideT = 0.66;
  } else {
    r.vy = Math.min(r.vy, -17);
  }
}

// =========================================================
// SPAWNER
// =========================================================
function weighted(list) {
  let tot = 0;
  for (const [, w] of list) tot += w;
  let x = Math.random() * tot;
  for (const [k, w] of list) {
    x -= w;
    if (x <= 0) return k;
  }
  return list[0][0];
}

function spawnObstacle(type, lane, d, opts = {}) {
  const ob = createObstacle(type, opts.variant);
  ob.d = d;
  ob.lane = lane;
  ob.baseX = LANES[lane];
  ob.x = ob.baseX;
  ob.nearDone = false;
  ob.smashed = false;
  ob.used = false;
  ob.mover = opts.mover || null;
  ob.obj.position.set(ob.x, 0, -100);
  ob.obj.visible = true;
  if (V.webgl && dyn) dyn.add(ob.obj);
  obstacles.push(ob);
  return ob;
}

function spawnItem(type, lane, d, y = 1.15) {
  const it = createPickup(type);
  it.lane = lane;
  it.x = LANES[lane];
  it.baseY = type === 'gate' ? 1.4 : y;
  it.d = d;
  it.taken = false;
  it.tT = 0;
  if (type === 'gate') it.hw = 1.05;
  it.obj.position.set(it.x, it.baseY, -100);
  if (V.webgl && dyn) dyn.add(it.obj);
  items.push(it);
  return it;
}

function spawnRowAt(d, gap, tArr) {
  const r = run;
  const kit = KITS[stage.id];
  const hasSlider = kit.sliders && kit.sliders.length > 0;
  const hasMover = !!kit.mover;
  let pat;
  if (r.time < 7) pat = 'single';
  else if (r.time < 14) pat = Math.random() < 0.62 ? 'single' : hasSlider && Math.random() < 0.4 ? 'wideSlide' : 'double';
  else {
    pat = weighted([
      ['single', 21],
      ['double', 16],
      ['wideSlide', hasSlider ? 13 : 0],
      ['wideJump', 13],
      ['blockSlide', hasSlider ? 10 : 0],
      ['jumpBlock', 10],
      ['triple', tArr > 24 && hasSlider ? 7 : 0],
      ['mover', tArr > 16 && hasMover ? 9 : 0],
    ]);
  }
  const L = shuffle([0, 1, 2]);
  let free = [0, 1, 2];
  let bigHL = 0;
  let rowKind = pat;
  const V = () => randi(0, 5);
  if (pat === 'single') {
    const lane = L[0];
    const ob = spawnObstacle(pick(kit.blockers), lane, d, { variant: V() });
    bigHL = Math.max(bigHL, ob.hl);
    free = [L[1], L[2]];
  } else if (pat === 'double') {
    const b1 = spawnObstacle(pick(kit.blockers), L[0], d, { variant: V() });
    const b2 = spawnObstacle(pick(kit.blockers), L[1], d, { variant: V() });
    bigHL = Math.max(b1.hl, b2.hl);
    free = [L[2]];
  } else if (pat === 'wideSlide') {
    for (const ln of [0, 1, 2]) spawnObstacle(pick(kit.sliders), ln, d, { variant: randi(0, 1) });
    free = [0, 1, 2];
  } else if (pat === 'wideJump') {
    for (const ln of [0, 1, 2]) spawnObstacle(pick(kit.jumpers), ln, d, { variant: randi(0, 1) });
    free = [0, 1, 2];
  } else if (pat === 'blockSlide') {
    const bl = spawnObstacle(pick(kit.blockers), L[0], d, { variant: V() });
    bigHL = Math.max(bigHL, bl.hl);
    spawnObstacle(pick(kit.sliders), L[1], d, { variant: randi(0, 1) });
    spawnObstacle(pick(kit.sliders), L[2], d, { variant: randi(0, 1) });
    free = [L[0]];
  } else if (pat === 'jumpBlock') {
    spawnObstacle(pick(kit.jumpers), L[0], d, { variant: randi(0, 1) });
    const bl = spawnObstacle(pick(kit.blockers), L[1], d, { variant: V() });
    bigHL = Math.max(bigHL, bl.hl);
    free = [L[2], L[0]];
  } else if (pat === 'triple') {
    const b1 = spawnObstacle(pick(kit.blockers), L[0], d, { variant: V() });
    const b2 = spawnObstacle(pick(kit.blockers), L[1], d, { variant: V() });
    spawnObstacle(pick(kit.sliders), L[2], d, { variant: randi(0, 1) });
    bigHL = Math.max(b1.hl, b2.hl);
    free = [L[2]];
  } else if (pat === 'mover') {
    const a = randi(0, 1);
    spawnObstacle(kit.mover, a, d, { variant: V(), mover: { l0: a, l1: a + 1 } });
    free = [a === 0 ? 2 : 0];
    bigHL = 2.5;
  }

  // ---- items ----
  const t0 = tArr;
  if (rowKind === 'wideJump') {
    // coin arc over the hurdle
    const lane = L[0];
    const n = 5;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const y = 1.35 + Math.sin(u * Math.PI) * 1.35;
      spawnItem('coin', lane, d + (u - 0.5) * 5.0, y);
    }
    return;
  }
  if (bigHL > 4.5) return; // long vehicle: keep the gap clean
  const mid = d + gap * 0.54;
  const lanePick = pick(free);
  const rv = Math.random();
  if (rv < 0.2) {
    // pickup
    let type;
    if (stage.id === 'saturn' && Math.random() < 0.45) type = 'gate';
    else type = weighted([
      ['shield', 36],
      ['boost', 32],
      ['magnet', 32],
    ]);
    spawnItem(type, lanePick, mid, type === 'gate' ? 1.4 : 1.2);
  } else if (rv < 0.94) {
    const n = 5;
    const spacing = Math.max(4.2, 0.06 * speedAt(t0) * 3.6 * 0.283);
    // spacing in metres scaled with current speed (keeps a steady visual stream)
    const sp = Math.max(4.2, Math.min(46, (speedAt(t0) / 3.6) * 0.075));
    for (let i = 0; i < n; i++) spawnItem('coin', lanePick, mid + (i - (n - 1) / 2) * sp, 1.15);
  }
  // ocean wave ramp occasionally
  if (kit.ramps && r.rows > 3 && Math.random() < 0.3) {
    spawnObstacle(kit.ramps[0], pick(free), mid + gap * 0.01, {});
  }
}

function spawnLoop() {
  const r = run;
  const ahead = curFogFar + 95;
  let guard = 0;
  while (r.nextRow < r.worldZ + ahead && guard++ < 40) {
    const d = r.nextRow;
    const tArr = r.time + Math.max(0.1, (d - r.worldZ) / Math.max(1, r.speed));
    const gapT = Math.max(0.8, 1.25 - Math.min(0.38, tArr * 0.0055) - (r.endless ? r.cycleIdx * 0.02 : 0));
    const gap = Math.max(24, (speedAt(tArr) / 3.6) * gapT);
    spawnRowAt(d, gap, tArr);
    r.rows++;
    r.nextRow = d + gap;
  }
}

// =========================================================
// ITEMS
// =========================================================
function collectItem(it) {
  const r = run;
  if (it.type === 'coin') {
    r.coins++;
    r.coinCombo++;
    r.coinComboT = 1.1;
    audio.sfx('coin');
    burst(it.x, it.baseY, 0, 0xffd24a, 7, 5, 2, 0.35);
  } else if (it.type === 'shield') {
    r.shield = 1;
    audio.sfx('power');
    banner('🛡 シールド！', 900, true);
    burst(r.x, 1.2, 0, 0x5fd0ff, 18, 8, 3, 0.5);
  } else if (it.type === 'boost') {
    r.boostT = Math.max(r.boostT, 4.2);
    audio.sfx('boost');
    banner('⚡ ブースト！！', 1000, true);
    flash('rgba(255,160,50,0.4)', 0.35);
  } else if (it.type === 'magnet') {
    r.magnetT = 9;
    audio.sfx('power');
    banner('🧲 マグネット！', 900, true);
  } else if (it.type === 'gate') {
    r.boostT = Math.max(r.boostT, 3.8);
    audio.sfx('boost');
    banner('🌀 重力加速ゲート！', 1000, true);
    flash('rgba(170,120,255,0.45)', 0.35);
    burst(r.x, 1.2, 0, 0xb07bff, 24, 10, 3, 0.6);
  }
  it.taken = true;
  it.tT = 0;
}

function updateItems(dt, w0, w1) {
  const r = run;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.taken) {
      it.tT += dt * 6.5;
      if (it.tT >= 1) {
        if (V.webgl && dyn) dyn.remove(it.obj);
        items.splice(i, 1);
        continue;
      }
      it.obj.position.set(lerp(it.x, r.x, it.tT), lerp(it.baseY, r.y + 1.1, it.tT), lerp(it.obj.position.z, 0, it.tT));
      it.obj.scale.setScalar(1 - it.tT * 0.6);
      continue;
    }
    const zc = it.d - w1; // distance ahead of player
    if (zc < -10) {
      if (V.webgl && dyn) dyn.remove(it.obj);
      items.splice(i, 1);
      continue;
    }
    const isCoin = it.type === 'coin';
    if (r.magnetT > 0 && isCoin && zc < 32 && zc > -2) {
      const k = Math.min(1, dt * 9);
      it.x += (r.x - it.x) * k;
      it.baseY += (r.y + 1.0 - it.baseY) * k;
      it.d -= dt * Math.min(60, r.speed * 0.6);
    }
    it.obj.position.set(it.x, it.baseY + Math.sin(r.time * 4 + it.d * 0.1) * 0.07, zc);
    if (it.update) it.update(clockT + it.d * 0.01, dt);

    const zHit = 1.0;
    if (w1 >= it.d - zHit && w0 <= it.d + zHit) {
      const lat = Math.abs(r.x - it.x) < it.hw + 0.5;
      const pTop = r.y + (r.sliding ? 0.85 : 1.68);
      const vert = it.baseY > r.y - 0.55 && it.baseY < pTop + 0.45;
      if (lat && vert) collectItem(it);
    }
  }
}

// =========================================================
// OBSTACLES
// =========================================================
function smashOb(ob) {
  const r = run;
  ob.smashed = true;
  ob.obj.visible = false;
  r.smashes++;
  r.shake = Math.max(r.shake, 0.45);
  audio.sfx('smash');
  burst(ob.x, 1.1, 0, 0xffc060, 22, 13, 5, 0.6);
  toast('SMASH! +50');
}
function absorbOb(ob) {
  const r = run;
  ob.smashed = true;
  ob.obj.visible = false;
  r.shield = 0;
  r.invT = 1.4;
  r.shake = Math.max(r.shake, 0.6);
  audio.sfx('power');
  flash('rgba(110,210,255,0.55)', 0.45);
  banner('🛡 シールドが守った！', 1100, true);
  burst(ob.x, 1.0, 0, 0x6fd6ff, 24, 10, 4, 0.6);
}
function nearMiss(ob) {
  const r = run;
  r.nearMiss++;
  r.shake = Math.max(r.shake, 0.22);
  r.slowT = Math.max(r.slowT, 0.09);
  audio.sfx('near');
  burst(ob.x, 0.95, 0.2, 0xffe6a0, 9, 7, 2.5, 0.4);
  toast('ニアミス！ +25');
}

function updateObstacles(dt, w0, w1) {
  const r = run;
  const pTop = r.y + (r.sliding ? 0.84 : 1.6);
  const invincible = r.boostT > 0 || r.invT > 0;
  for (let i = obstacles.length - 1; i >= 0; i--) {
    const ob = obstacles[i];
    let ox = ob.baseX;
    if (ob.mover) ox = lerp(LANES[ob.mover.l0], LANES[ob.mover.l1], smoothstep(80, 24, ob.d - w1));
    ob.x = ox;
    const zc = w1 - ob.d;
    ob.obj.position.set(ox, 0, zc);
    if (ob.update && !ob.smashed) ob.update(r.time, dt);
    if (ob.d < w1 - 70) {
      if (V.webgl && dyn) dyn.remove(ob.obj);
      obstacles.splice(i, 1);
      continue;
    }
    if (ob.smashed) continue;
    const zh = ob.hl + 0.42;
    if (w1 >= ob.d - zh && w0 <= ob.d + zh) {
      const latHit = Math.abs(r.x - ox) < ob.hw + 0.42;
      if (latHit) {
        if (ob.action === 'ramp') {
          if (!ob.used && r.onGround && r.y < 0.3) {
            ob.used = true;
            r.vy = 14.8;
            r.onGround = false;
            r.sliding = false;
            r.slideT = 0;
            audio.sfx('jump');
            burst(r.x, 0.4, 0.1, 0x9fe4ff, 16, 7, 4, 0.5);
            toast('ビッグジャンプ！');
          }
        } else {
          const vertHit = r.y < ob.y1 - 0.04 && pTop > ob.y0 + 0.04;
          if (vertHit) {
            if (debugGod) {
              // test mode: ignore damage
            } else if (invincible) {
              smashOb(ob);
            } else if (r.shield > 0) {
              absorbOb(ob);
            } else {
              crash(ob);
              return;
            }
          }
        }
      }
    }
    if (!ob.nearDone && w1 >= ob.d - zh) {
      ob.nearDone = true;
      if (ob.action !== 'ramp' && !ob.smashed && !(r.boostT > 0) && Math.abs(r.x - ox) < ob.hw + 0.42 + 2.2) nearMiss(ob);
    }
  }
}

// =========================================================
// UPDATE RUN
// =========================================================
function updateRun(realDt) {
  const r = run;
  let dt = realDt;
  if (r.slowT > 0) {
    r.slowT -= realDt;
    dt *= 0.55;
  }
  r.time += dt;
  const boosting = r.boostT > 0;
  r.kmh = speedAt(r.time) * (boosting ? 1.75 : 1);
  r.speed = r.kmh / 3.6;
  if (r.kmh > r.topKmh) r.topKmh = r.kmh;

  if (r.boostT > 0) r.boostT = Math.max(0, r.boostT - dt);
  if (r.magnetT > 0) r.magnetT -= dt;
  if (r.invT > 0) r.invT -= dt;
  r.shake = Math.max(0, r.shake - dt * 2.4);
  if (r.coinComboT > 0) {
    r.coinComboT -= dt;
    if (r.coinComboT <= 0) r.coinCombo = 0;
  }

  if (r.sliding) {
    r.slideT -= dt;
    if (r.slideT <= 0) r.sliding = false;
  }
  const tx = LANES[r.lane];
  r.x += (tx - r.x) * (1 - Math.exp(-dt * 17));
  r.lean += (clamp((tx - r.x) * 0.95, -1, 1) - r.lean) * Math.min(1, dt * 12);

  if (!r.onGround) {
    r.vy -= 26 * dt;
    r.y += r.vy * dt;
    if (r.y <= 0) {
      r.y = 0;
      r.vy = 0;
      r.onGround = true;
      burst(r.x, 0.12, 0.2, 0xdfe8f2, 7, 3, 1.2, 0.32);
    }
  }
  r.slideAmt += ((r.sliding ? 1 : 0) - r.slideAmt) * Math.min(1, dt * 14);

  const w0 = r.worldZ;
  r.worldZ += r.speed * dt;
  const w1 = r.worldZ;
  r.distance += r.speed * dt;

  updateItems(dt, w0, w1);
  if (debugGod) {
    // still animate obstacles without collisions
    for (const ob of obstacles) {
      let ox = ob.baseX;
      if (ob.mover) ox = lerp(LANES[ob.mover.l0], LANES[ob.mover.l1], smoothstep(80, 24, ob.d - w1));
      ob.x = ox;
      ob.obj.position.set(ox, 0, w1 - ob.d);
      if (ob.update) ob.update(r.time, dt);
    }
    if (obstacles.length && obstacles[0].d < w1 - 70) obstacles = obstacles.filter((o) => o.d >= w1 - 70);
  } else {
    updateObstacles(dt, w0, w1);
  }
  if (state !== 'playing') return;

  r.score = Math.floor(r.distance) + r.coins * 10 + r.nearMiss * 25 + r.smashes * 50;

  spawnLoop();
  if (r.endless && r.time >= r.nextStageAt) {
    r.nextStageAt += STAGE_TIME;
    switchStage();
  }

  applyFog(r.speed);
  const sf = sfOf(r.kmh);
  if (V.webgl) {
    stage.update(dt, r.worldZ, r.speed, clockT);
    playerRoot.position.set(r.x, r.y, 0);
    animal.update(dt, { speedFactor: sf, jumping: !r.onGround, vy: r.vy, sliding: r.sliding, lean: r.lean });
    shieldMesh.visible = r.shield > 0;
    if (shieldMesh.visible) {
      shieldMesh.scale.setScalar(1 + Math.sin(clockT * 6) * 0.035);
      shieldWire.rotation.y += dt * 1.2;
    }
    magnetRing.visible = r.magnetT > 0;
    if (magnetRing.visible) {
      magnetRing.rotation.z += dt * 4;
      magnetRing.position.y = r.y + 0.55;
    }
    updateSpeedLines(dt, r.speed, sf, boosting, true);
  }
  $('vignette').style.opacity = clamp((sf - 0.3) * 0.95, 0, 0.82).toFixed(2);
  document.body.classList.toggle('boosting', boosting);
  updateHUD(r);
  audio.setEngine(sf, boosting, true);
}

// =========================================================
// CAMERA
// =========================================================
function updateCamera(dt) {
  const w = window.innerWidth,
    h = window.innerHeight;
  if (state === 'charselect') {
    if (!camOffsetOn) {
      camOffsetOn = true;
      camera.setViewOffset(w, h, 0, h * 0.1, w, h);
      camera.updateProjectionMatrix();
    }
    preview.camOrbit += dt * 0.72;
    const aspect = w / h;
    const narrow = aspect < 0.7;
    if (narrow) {
      // portrait: sweep an ellipse that stays inside the road so the guardrail never blocks the model
      camera.position.set(Math.sin(preview.camOrbit) * 3.05, 1.55 + Math.sin(preview.camOrbit * 0.7) * 0.45, 7.35 + Math.cos(preview.camOrbit) * 1.35);
    } else {
      const rad = aspect < 1.2 ? 5.8 : 4.35;
      camera.position.set(Math.sin(preview.camOrbit) * rad, 1.2 + Math.sin(preview.camOrbit * 0.7) * 0.42, Math.cos(preview.camOrbit) * rad);
    }
    camera.lookAt(0, narrow ? 0.82 : 0.78, 0);
    if (Math.abs(camera.fov - 40) > 0.05) {
      camera.fov = 40;
      camera.updateProjectionMatrix();
    }
    return;
  }
  if (camOffsetOn) {
    camOffsetOn = false;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  if (run && (state === 'playing' || state === 'paused' || state === 'gameover' || state === 'crashing')) {
    const r = run;
    const sf = sfOf(r.kmh);
    const crashing = state === 'crashing' && !!playerRoot;
    const px = crashing ? playerRoot.position.x : r.x;
    const py = crashing ? playerRoot.position.y : r.y;
    const sh = r.shake || 0;
    const sx = (Math.random() - 0.5) * sh * 0.55;
    const sy = (Math.random() - 0.5) * sh * 0.55;
    camera.position.set(px * 0.55 + sx, 3.15 + py * 0.22 - r.slideAmt * 0.22 + sy, 7.4 + sf * 0.6);
    camera.lookAt(px * 0.32, 1.45 + py * 0.25, -14);
    if (state === 'playing') camera.rotation.z += -r.lean * 0.03;
    let fov = 60 + sf * 34 + (r.boostT > 0 && state === 'playing' ? 7 : 0);
    if (state === 'paused' || state === 'gameover') fov = camera.fov;
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 5);
    camera.updateProjectionMatrix();
    return;
  }
  // title / stage select: gentle chase cam
  camera.position.set(Math.sin(preview.time * 0.33) * 0.55, 2.95 + Math.sin(preview.time * 0.5) * 0.12, 6.9);
  camera.lookAt(0, 1.3, -12);
  if (Math.abs(camera.fov - 60) > 0.05) {
    camera.fov += (60 - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }
}

// =========================================================
// UI BUILDERS
// =========================================================
function refreshTitle() {
  $('titleBestVal').textContent = save.best.toLocaleString('en-US');
  const a = ANIMALS.find((x) => x.id === animalId) || ANIMALS[0];
  const sName = save.stage === 'endless' ? '🔁 エンドレス縦断' : (() => { const m = stageMeta(save.stage); return `${m.icon} ${m.name}`; })();
  $('titleSelected').textContent = `${a.emoji} ${a.name} ｜ ${sName}`;
}

function refreshCharUI() {
  const a = ANIMALS.find((x) => x.id === animalId) || ANIMALS[0];
  $('charEmoji').textContent = a.emoji;
  $('charName').textContent = a.name;
  $('charTag').textContent = a.tag;
  $('charDesc').textContent = a.desc;
  document.querySelectorAll('#charChips .chip').forEach((c) => c.classList.toggle('active', c.dataset.id === animalId));
}

function buildCharChips() {
  const box = $('charChips');
  box.innerHTML = '';
  for (const a of ANIMALS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (a.id === animalId ? ' active' : '');
    b.dataset.id = a.id;
    b.setAttribute('role', 'tab');
    b.innerHTML = `<span>${a.emoji}</span><span>${a.name}</span>`;
    b.addEventListener('click', () => {
      selectChar(a.id);
      audio.sfx('click');
    });
    box.appendChild(b);
  }
}

function buildStageCards() {
  const box = $('stageList');
  box.innerHTML = '';
  const list = [{ id: 'endless', icon: '🔁', name: 'エンドレス縦断', en: 'ENDLESS WORLD TOUR', desc: '7ステージを順番に駆け抜ける！だんだん爆速になるエンドレスモード。' }].concat(
    STAGES.map((s) => ({ id: s.id, icon: s.icon, name: s.name, en: s.en.toUpperCase(), desc: s.desc }))
  );
  for (const it of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'stage-card' + (it.id === save.stage ? ' active' : '');
    b.dataset.id = it.id;
    b.setAttribute('role', 'option');
    b.innerHTML = `<div class="s-ico">${it.icon}</div><div class="s-body"><div class="s-name">${it.name}<span class="s-en">${it.en}</span></div><div class="s-desc">${it.desc}</div></div>`;
    b.addEventListener('click', () => {
      save.stage = it.id;
      stageHighlight = it.id;
      LS.set('har_stage', it.id);
      document.querySelectorAll('#stageList .stage-card').forEach((c) => c.classList.toggle('active', c.dataset.id === it.id));
      ensureStage(previewStageId());
      refreshTitle();
      audio.sfx('click');
    });
    box.appendChild(b);
  }
}

function refreshQualityUI() {
  document.querySelectorAll('#setQuality button').forEach((b) => b.classList.toggle('active', b.dataset.q === save.quality));
}

function applyQualitySetting() {
  initDpr();
  autoTier = save.quality === 'low' ? 3 : 0;
  // shadows toggle requires rebuilding the current (WebGL) stage
  if (V.webgl && stage) {
    const cur = stage.id;
    stage.dispose();
    stage = null;
    ensureStage(cur);
  }
}

// =========================================================
// INPUT
// =========================================================
let sw = null;
function bindInput() {
  window.addEventListener('keydown', (e) => {
    const k = e.code;
    if (['ArrowUp', 'ArrowDown', 'Space', 'ArrowLeft', 'ArrowRight'].includes(k) && (state === 'playing' || state === 'title')) e.preventDefault();
    if (state === 'playing') {
      if (k === 'ArrowLeft' || k === 'KeyA') actMove(-1);
      else if (k === 'ArrowRight' || k === 'KeyD') actMove(1);
      else if (k === 'ArrowUp' || k === 'KeyW' || k === 'Space') actJump();
      else if (k === 'ArrowDown' || k === 'KeyS') actSlide();
      else if (k === 'KeyP' || k === 'Escape') togglePause();
      else if (k === 'KeyR') startRun();
    } else if (state === 'paused') {
      if (k === 'KeyP' || k === 'Escape' || k === 'Enter') togglePause();
      else if (k === 'KeyR') startRun();
    } else if (state === 'gameover') {
      if (k === 'KeyR' || k === 'Enter') startRun();
    } else if (state === 'title') {
      if (k === 'Enter' || k === 'Space') startRun();
    } else if (state === 'charselect' || state === 'stageselect') {
      if (k === 'Escape') toTitle();
    } else if (state === 'settings') {
      if (k === 'Escape') {
        save.volume = clamp(parseInt($('setVol').value, 10) || 0, 0, 100);
        LS.set('har_volume', save.volume);
        save.muted = $('setMute').checked;
        LS.set('har_muted', save.muted ? '1' : '0');
        showScreen('titleScreen');
      }
    }
  });

  // スワイプは window で受ける（HUD のボタン類は除外）。2D 切替で canvas が差し替わっても有効
  window.addEventListener('pointerdown', (e) => {
    if (state !== 'playing') return;
    if (e.target && e.target.closest && e.target.closest('button, input, a')) return;
    sw = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  window.addEventListener('pointerup', (e) => {
    if (!sw || state !== 'playing' || e.pointerId !== sw.id) {
      sw = null;
      return;
    }
    const dx = e.clientX - sw.x,
      dy = e.clientY - sw.y;
    sw = null;
    const ax = Math.abs(dx),
      ay = Math.abs(dy);
    if (ax < 22 && ay < 22) return;
    if (ax > ay) actMove(dx > 0 ? 1 : -1);
    else if (dy < 0) actJump();
    else actSlide();
  });
  window.addEventListener('pointercancel', () => {
    sw = null;
  });

  window.addEventListener(
    'pointerdown',
    () => {
      if (!audio.ready) {
        audio.init();
        audio.setVolume(save.volume / 100);
        audio.setMuted(save.muted);
      }
      audio.resume();
    },
    { capture: true }
  );

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') togglePause();
  });
}

function bindUI() {
  const click = (id, fn) => {
    const el = $(id);
    if (el) el.addEventListener('click', fn);
  };
  click('btnStart', () => {
    audio.init();
    audio.setVolume(save.volume / 100);
    audio.setMuted(save.muted);
    audio.resume();
    audio.sfx('click');
    startRun();
  });
  click('btnChar', () => {
    audio.sfx('click');
    buildCharChips();
    openCharSelect();
  });
  click('btnStage', () => {
    openStageSelect();
  });
  click('btnSettings', () => {
    audio.sfx('click');
    openSettings();
  });
  click('setClose', () => {
    save.volume = clamp(parseInt($('setVol').value, 10) || 0, 0, 100);
    LS.set('har_volume', save.volume);
    save.muted = $('setMute').checked;
    LS.set('har_muted', save.muted ? '1' : '0');
    audio.sfx('click');
    showScreen('titleScreen');
  });
  $('setVol').addEventListener('input', (e) => {
    save.volume = clamp(parseInt(e.target.value, 10) || 0, 0, 100);
    $('setVolVal').textContent = String(save.volume);
    audio.setVolume(save.volume / 100);
  });
  $('setVol').addEventListener('change', () => {
    LS.set('har_volume', save.volume);
  });
  $('setMute').addEventListener('change', (e) => {
    save.muted = e.target.checked;
    audio.setMuted(save.muted);
    LS.set('har_muted', save.muted ? '1' : '0');
  });
  document.querySelectorAll('#setQuality button').forEach((b) =>
    b.addEventListener('click', () => {
      save.quality = b.dataset.q;
      LS.set('har_quality', save.quality);
      refreshQualityUI();
      applyQualitySetting();
      audio.sfx('click');
    })
  );
  click('charBack', () => {
    audio.sfx('click');
    toTitle();
  });
  click('charPick', () => {
    audio.sfx('click');
    toTitle();
  });
  click('stageBack', () => {
    audio.sfx('click');
    toTitle();
  });
  click('stagePick', () => {
    audio.sfx('click');
    toTitle();
  });
  click('btnPause', () => togglePause());
  click('btnResume', () => togglePause());
  click('btnPauseRetry', () => {
    audio.sfx('click');
    startRun();
  });
  click('btnPauseTitle', () => {
    audio.sfx('click');
    toTitle();
  });
  click('btnRetry', () => {
    audio.sfx('click');
    startRun();
  });
  click('btnOverSelect', () => {
    audio.sfx('click');
    toTitle();
  });
  document.querySelectorAll('#touchCtl button').forEach((b) => {
    const act = b.dataset.act;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (act === 'left') actMove(-1);
      else if (act === 'right') actMove(1);
      else if (act === 'up') actJump();
      else actSlide();
    });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });
}

// =========================================================
// MAIN LOOP
// =========================================================
let lastT = 0,
  fpsAcc = 0,
  fpsN = 0;

function adaptQuality(avg) {
  if (save.quality !== 'auto' || debugGod || state !== 'playing') return;
  if (avg > 0.033) slowStreak++;
  else slowStreak = Math.max(0, slowStreak - 1);
  if (slowStreak >= 3 && autoTier < 3) {
    slowStreak = 0;
    autoTier++;
    const base = window.devicePixelRatio || 1;
    if (V.webgl) dpr = autoTier === 1 ? Math.min(base, 1.25) : autoTier === 2 ? 0.85 : 0.65;
    else dpr = autoTier === 1 ? Math.min(base, 1.25) : autoTier === 2 ? 1.0 : 0.75;
    applyDpr();
  }
}

function loop(now) {
  requestAnimationFrame(loop);
  if (!lastT) lastT = now;
  const realDt = Math.min(0.06, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;
  clockT += realDt;

  if (state === 'playing') {
    if (!debugFreeze) updateRun(realDt);
  } else if (state === 'crashing') {
    if (!debugFreeze) updateCrash(realDt);
  }
  else if (state === 'title' || state === 'charselect' || state === 'stageselect' || state === 'settings') updatePreview(realDt);
  // paused / gameover: world frozen

  updateCamera(realDt);
  audio.musicTick();
  if (debugNoRender) {
    // test hook: keep last frame
  } else if (V.webgl && renderer && scene) {
    updateFx(realDt);
    renderer.render(scene, camera);
    lastCalls = renderer.info.render.calls;
  } else if (view2d) {
    view2d.draw(realDt, { state, run, obstacles, items, preview, clockT, animalId, fx: fxParts });
    lastCalls = view2d.lastCalls || 0;
  }

  if (state === 'playing') {
    fpsAcc += realDt;
    fpsN++;
    if (fpsN >= 45) {
      adaptQuality(fpsAcc / fpsN);
      fpsAcc = 0;
      fpsN = 0;
    }
  }
}

// =========================================================
// DEBUG / TEST API
// =========================================================
function advance(sec) {
  let left = sec,
    guard = 0;
  while (left > 0.0001 && guard++ < 200000) {
    const step = Math.min(1 / 60, left);
    left -= step;
    clockT += step;
    if (state === 'playing') updateRun(step);
    else if (state === 'crashing') updateCrash(step);
    else break;
  }
  if (run && stage) {
    applyFog(run.speed);
    stage.update(0.0001, run.worldZ, run.speed, clockT);
  }
}

window.__har = {
  version: () => 'three r' + THREE.REVISION,
  state: () => ({
    state,
    stageId,
    animalId,
    char: save.char,
    stage: save.stage,
    best: save.best,
    quality: save.quality,
    dpr,
    fov: camera.fov,
    calls: lastCalls,
    run: run
      ? {
          time: +run.time.toFixed(3),
          kmh: +run.kmh.toFixed(1),
          distance: Math.round(run.distance),
          score: run.score,
          lane: run.lane,
          x: +run.x.toFixed(2),
          y: +run.y.toFixed(2),
          onGround: run.onGround,
          sliding: run.sliding,
          coins: run.coins,
          nearMiss: run.nearMiss,
          smashes: run.smashes,
          cycleIdx: run.cycleIdx,
          boostT: +run.boostT.toFixed(2),
          shield: run.shield,
          magnetT: +run.magnetT.toFixed(2),
          rows: run.rows,
          obstacles: obstacles.length,
          items: items.length,
          topKmh: Math.round(run.topKmh),
          endless: run.endless,
        }
      : null,
  }),
  start: (o = {}) => {
    if (o.char) selectChar(o.char, true);
    if (o.stage) {
      save.stage = o.stage;
      stageHighlight = o.stage;
    }
    startRun();
    if (o.time) advance(o.time);
  },
  advance,
  god: (b) => {
    debugGod = !!b;
  },
  freeze: (b) => {
    debugFreeze = !!b;
  },
  render: (b) => {
    debugNoRender = !b;
  },
  clearFx: () => {
    for (const p of fxParts) p.life = 0;
  },
  setStage: (id) => ensureStage(id),
  selectChar: (id) => selectChar(id, false),
  setSaveStage: (id) => {
    save.stage = id;
    LS.set('har_stage', id);
  },
  clearSave: () => {
    for (const k of ['har_best', 'har_char', 'har_stage', 'har_volume', 'har_muted', 'har_quality']) {
      try {
        localStorage.removeItem(k);
      } catch (e) {}
    }
  },
  forceCrash: () => {
    if (state === 'playing' && run) crash(null);
  },
  spawn: (type, lane, ahead) => {
    if (state !== 'playing' || !run) return null;
    return spawnObstacle(type, lane, run.worldZ + ahead, { variant: 0 }).d;
  },
  spawnItem: (type, lane, ahead, y) => {
    if (state !== 'playing' || !run) return null;
    return spawnItem(type, lane, run.worldZ + ahead, y).d;
  },
  obs: () =>
    obstacles
      .map((o) => ({ type: o.type, lane: o.lane, ahead: +(o.d - (run ? run.worldZ : 0)).toFixed(2), action: o.action, hl: o.hl, x: +o.x.toFixed(2), smashed: o.smashed }))
      .filter((o) => o.ahead > -25 && o.ahead < 500),
  buff: (type, v) => {
    if (!run) return;
    if (type === 'shield') run.shield = v ?? 1;
    if (type === 'boost') run.boostT = v ?? 4;
    if (type === 'magnet') run.magnetT = v ?? 8;
    if (type === 'inv') run.invT = v ?? 0;
  },
  togglePause,
  openChar: () => {
    buildCharChips();
    openCharSelect();
  },
  openStage: () => openStageSelect(),
  toTitle,
  info: () =>
    V.webgl && renderer
      ? { mode: 'webgl', calls: lastCalls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, programs: renderer.info.programs ? renderer.info.programs.length : 0 }
      : { mode: '2d', calls: lastCalls, canvas: view2d ? [view2d.W, view2d.H, view2d.dpr] : null },
  mode: () => (V.webgl ? 'webgl' : '2d'),
  setQuality: (q) => {
    save.quality = q;
    applyQualitySetting();
  },
};

// =========================================================
// GO
// =========================================================
try {
  boot();
} catch (e) {
  console.error('[HAR] boot failed', e);
  showFallback();
}
