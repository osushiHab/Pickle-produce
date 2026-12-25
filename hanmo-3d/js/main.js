// 翰墨 — 水墨書道デスク (Three.js r187)
// Main loop: scene wiring, pointer → brush, ink simulation, bowl/inkstone fluids,
// cameras, replay, drill-mode integration, HUD.
import * as THREE from 'three';
import { Desk, PAPER } from './desk.js';
import { InkSim } from './ink-sim.js';
import { FluidSim } from './fluid-sim.js';
import { Brush } from './brush.js';
import { KanjiDrill } from './drill.js';
import { supportsHalfFloat } from './glutil.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function fatal(msg) {
  const b = document.createElement('div');
  b.className = 'err-banner'; b.textContent = msg;
  document.body.appendChild(b);
  $('loading')?.classList.add('hide');
}

const canvas = $('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL2 not available');
} catch (e) {
  fatal('WebGL2 対応ブラウザが必要です: ' + e.message);
  throw e;
}
// detect software rasterisers (SwiftShader / llvmpipe) and drop to a lighter profile
let GPU_NAME = '';
try {
  const _gl = renderer.getContext();
  const _dbg = _gl.getExtension('WEBGL_debug_renderer_info');
  if (_dbg) GPU_NAME = String(_gl.getParameter(_dbg.UNMASKED_RENDERER_WEBGL) || '');
} catch (e) { /* */ }
const LOW_SPEC = /swiftshader|llvmpipe|software|basic render/i.test(GPU_NAME);
renderer.setPixelRatio(LOW_SPEC ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const halfFloat = supportsHalfFloat(renderer);
const desk = new Desk(renderer);
const { scene } = desk;
if (LOW_SPEC) desk.setLowSpec();

const isPortrait = () => window.innerWidth / window.innerHeight < 0.85;
const mobile = () => Math.min(window.innerWidth, window.innerHeight) < 760;

// ---------------- simulations ----------------
const inkSim = new InkSim(renderer, desk.fiberTex, {
  halfFloat,
  width: LOW_SPEC ? 320 : 448,
  height: LOW_SPEC ? 226 : 317,
  aspect: PAPER.w / PAPER.d,
});
const bowlFluid = new FluidSim(renderer, LOW_SPEC ? 96 : 128, { halfFloat, circle: true, waveK: 0.36, damp: 0.992, inkDiff: 0.075, inkDecay: 0.00018 });
const poolFluid = new FluidSim(renderer, LOW_SPEC ? 64 : 96, { halfFloat, circle: false, waveK: 0.36, damp: 0.985, inkDiff: 0.0, inkDecay: 0.0 });

desk.bowlUniforms.uTexel.value.set(1 / bowlFluid.size, 1 / bowlFluid.size);
desk.bowlUniforms.uHOff.value = bowlFluid.hOff;
desk.bowlUniforms.uHScale.value = bowlFluid.hScale;
desk.poolUniforms.uTexel.value.set(1 / poolFluid.size, 1 / poolFluid.size);
desk.poolUniforms.uHOff.value = poolFluid.hOff;
desk.poolUniforms.uHScale.value = poolFluid.hScale;
desk.paperUniforms.uTexel.value.set(1 / inkSim.w, 1 / inkSim.h);

// ---------------- brush ----------------
const brush = new Brush({ bambooMap: desk.bambooMap, fiberTex: desk.fiberTex });
brush.group.scale.setScalar(0.8);
scene.add(brush.group);

// ---------------- camera ----------------
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.05, 80);
const camNow = { pos: new THREE.Vector3(0, 4, 3), look: new THREE.Vector3(PAPER.x, 0, 0) };
const camGoal = { pos: new THREE.Vector3(0, 4, 3), look: new THREE.Vector3(PAPER.x, 0, 0) };
const orbit = { theta: 0.0, phi: 0.80, dist: 7.8, distGoal: 7.8, target: new THREE.Vector3(0.35, 0, 0.25) };
function initOrbit() {
  orbit.theta = 0.0; orbit.phi = isPortrait() ? 0.64 : 0.78;
  orbit.distGoal = isPortrait() ? 8.2 : 6.6; orbit.dist = orbit.distGoal;
}

// ---------------- state ----------------
const SIZE_R = [0.034, 0.052, 0.078];          // brush radius in uv-y units (小・中・大)
const SIZE_COST = [0.8, 1.0, 1.35];
const S = {
  mode: 'free', paperType: 0, brushSize: 1, ink: 0.82, water: 0.55, stain: 0.04,
  cam: 'desk',
  clientX: 0, clientY: 0, pointerInside: false, down: false, pointerType: 'mouse',
  penPressure: 0.5, pressureBase: 0.56,
  hit: null, hitUv: new THREE.Vector2(0.5, 0.5), hitPoint: new THREE.Vector3(),
  hoverWorld: new THREE.Vector3(),
  drawing: false, lastUv: new THREE.Vector2(), curUv: new THREE.Vector2(), targetUv: new THREE.Vector2(), strokeSpeed: 0, strokeAge: 0,
  holdTime: 0, action: null, actionUv: new THREE.Vector2(), lastActionUv: new THREE.Vector2(),
  auto: null, entryImpulse: 0,
  taperT: 0, taperDur: 0.09, taperUv: new THREE.Vector2(), taperR: 0.04, taperInk: 0.6, taperWater: 0.5, taperDry: 0,
  orbitDrag: false, lastOrbit: { x: 0, y: 0 },
  toasts: {}, replay: null,
};
let strokeSeed = 1.13;
let simSteps = 0;
let brushPos = new THREE.Vector3(1.5, 0.35, 1.4);
let brushVel = new THREE.Vector2(0, 0);
let prevBrushWorld = new THREE.Vector3(1.5, 0.35, 1.4);

// ---------------- recording (筆順リプレイ) ----------------
const rec = { strokes: [], active: null, t0: 0, lastT: 0 };

// ---------------- toast ----------------
let toastTimer = null;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1500);
}
function toastOnce(key, msg) {
  if (S.toasts[key]) return; S.toasts[key] = true; toast(msg);
  setTimeout(() => { S.toasts[key] = false; }, 4000);
}

// ---------------- HUD ----------------
const hud = {
  inkBar: $('inkBar'), inkVal: $('inkVal'), waterBar: $('waterBar'), waterVal: $('waterVal'),
  lastInk: -1, lastWater: -1,
};
function updateHUD() {
  const i = Math.round(S.ink * 100), w = Math.round(S.water * 100);
  if (i !== hud.lastInk) { hud.lastInk = i; hud.inkBar.style.width = i + '%'; hud.inkVal.textContent = i + '%'; }
  if (w !== hud.lastWater) { hud.lastWater = w; hud.waterBar.style.width = w + '%'; hud.waterVal.textContent = w + '%'; }
}

function setPaperType(t, quiet) {
  S.paperType = t;
  desk.paperUniforms.uPaper.value = t;
  for (const b of $('paperSeg').querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.paper) === t);
  if (!quiet) toast(t === 0 ? '生宣（よくにじむ）' : '熟宣（にじみ控えめ・くっきり）');
}
function setBrushSize(i) {
  S.brushSize = i;
  for (const b of $('sizeSeg').querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.size) === i);
}
function setCam(name) {
  S.cam = name;
  for (const b of $('camSeg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.cam === name);
  if (name === 'desk') initOrbit();
  computeCameraGoal();
}
function setMode(mode) {
  S.mode = mode;
  for (const b of $('modeSeg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.mode === mode);
  $('drill').hidden = (mode !== 'drill');
  document.body.classList.toggle('mode-drill', mode === 'drill');
  if (mode === 'drill') {
    desk.paperUniforms.uGridOn.value = 1.0;
    const cellY = 0.68, cellX = cellY / (PAPER.w / PAPER.d);
    desk.paperUniforms.uCell.value.set(0.5 - cellX / 2, 0.5 - cellY / 2, cellX, cellY);
    if (S.cam !== 'write') setCam('write'); else computeCameraGoal();
    drill.next();
  } else {
    desk.paperUniforms.uGridOn.value = 0.0;
    desk.setGuide(null, false);
    computeCameraGoal();
  }
}

// ---------------- camera presets ----------------
function computeCameraGoal() {
  const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
  const portrait = isPortrait();
  camera.fov = (S.cam === 'write' && portrait) ? 50 : 42;
  camera.aspect = aspect; camera.updateProjectionMatrix();
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

  if (S.cam === 'write') {
    const look = new THREE.Vector3(portrait ? PAPER.x : 0.16, 0,
      S.mode === 'drill' ? (portrait ? -0.18 : -0.20) : (portrait ? 0.30 : -0.02));
    const dW = ((portrait ? PAPER.w * 0.985 : 4.55) / 2) / (t * aspect);
    const dH = ((portrait ? 3.3 : PAPER.d * 1.10) / 2) / t;
    const d = Math.max(dW, dH);
    const dir = new THREE.Vector3(0, 0.935, 0.355).normalize();
    camGoal.look.copy(look);
    camGoal.pos.copy(look).addScaledVector(dir, d);
  } else if (S.cam === 'desk') {
    orbit.target.set(portrait ? 0.10 : 0.52, 0.0, portrait ? 0.92 : 0.30);
    const sp = new THREE.Vector3(
      Math.sin(orbit.phi) * Math.sin(orbit.theta),
      Math.cos(orbit.phi),
      Math.sin(orbit.phi) * Math.cos(orbit.theta)
    ).multiplyScalar(orbit.dist);
    camGoal.look.copy(orbit.target);
    camGoal.pos.copy(orbit.target).add(sp);
  } else { // bowl close-up
    const bc = new THREE.Vector3();
    desk.waterMesh.getWorldPosition(bc);
    const look = bc.clone().add(new THREE.Vector3(0, 0.055, 0));
    const fitW = (0.78 / 2) / (t * aspect);
    const d = Math.max(1.7, fitW);
    const dir = new THREE.Vector3(0.32, 1.0, 0.62).normalize();
    camGoal.look.copy(look);
    camGoal.pos.copy(look).addScaledVector(dir, d);
  }
}

// ---------------- pointer -> raycast ----------------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const paperPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PAPER.y);
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpV3 = new THREE.Vector3();

function paperUvFromPoint(p) {
  return { x: (p.x - PAPER.x) / PAPER.w + 0.5, y: 0.5 - (p.z - PAPER.z) / PAPER.d };
}
function currentPoolUv(point) {
  const c = tmpV.copy(desk.inkstone.position);
  const sc = desk.inkstone.scale.x;
  // pool mesh local offset (-0.12, 0.104, -0.02), scale (0.335, 0.205)
  const cx = c.x + (-0.12) * sc, cz = c.z + (-0.02) * sc;
  const u = (point.x - cx) / (2 * 0.335 * sc) + 0.5;
  const v = 0.5 - (point.z - cz) / (2 * 0.205 * sc);
  return { u: clamp(u, 0, 1), v: clamp(v, 0, 1) };
}
function currentBowlUv(point) {
  const c = desk.bowl.position, sc = desk.bowl.scale.x;
  const R = 0.316 * 0.918 * sc;
  const u = (point.x - c.x) / (2 * R) + 0.5;
  const v = 0.5 - (point.z - c.z) / (2 * R);
  return { u: clamp(u, 0, 1), v: clamp(v, 0, 1) };
}

function updateRaycast() {
  if (!S.pointerInside) { S.hit = null; return; }
  ndc.set((S.clientX / window.innerWidth) * 2 - 1, -(S.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(desk.raycastTargets, false);
  S.hit = null;
  if (hits.length) {
    const h = hits[0];
    S.hitPoint.copy(h.point);
    if (h.object === desk.paper) {
      const uv = paperUvFromPoint(h.point);
      S.hit = 'paper'; S.hitUv.set(uv.x, uv.y);
    } else if (h.object === desk.poolMesh) {
      S.hit = 'pool'; const uv = currentPoolUv(h.point); S.hitUv.set(uv.u, uv.v);
    } else if (h.object === desk.edgeMesh) {
      S.hit = 'edge'; S.hitUv.set(0.5, 0.5);
    } else if (h.object === desk.waterMesh) {
      S.hit = 'water'; const uv = currentBowlUv(h.point); S.hitUv.set(uv.u, uv.v);
    }
  } else {
    // free desk plane for hovering
    const hit = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.03), tmpV2);
    if (hit) S.hoverWorld.copy(hit); else S.hoverWorld.copy(S.hitPoint);
  }
}

// ---------------- pointer events ----------------
function onPointerDown(e) {
  if (S.replay) return;
  if (e.button !== undefined && e.button !== 0) return;
  S.clientX = e.clientX; S.clientY = e.clientY; S.pointerInside = true; S.pointerType = e.pointerType || 'mouse';
  S.penPressure = e.pressure || 0.5;
  updateRaycast();
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* */ }
  if (S.auto) { S.auto = null; }

  if (S.hit === 'paper') {
    S.down = true; S.drawing = true; S.holdTime = 0; S.strokeAge = 0;
    const uv = paperUvFromPoint(S.hitPoint);
    S.lastUv.set(clamp(uv.x, 0, 1), clamp(uv.y, 0, 1));
    S.curUv.copy(S.lastUv); S.targetUv.copy(S.lastUv);
    strokeSeed = (strokeSeed * 7.13 + 0.37) % 97.0;
    S.taperT = 0;
    const p0 = S.pointerType === 'pen' ? clamp(0.22 + S.penPressure * 1.45, 0.15, 1.0) : S.pressureBase;
    S.lastR = SIZE_R[S.brushSize] * (0.50 + 0.62 * p0) * 0.86;
    S.lastDry = clamp((1 - S.ink) * 1.02 - S.water * 0.14, 0, 1);
    S.lastPressure = p0;
    if (S.mode === 'drill' && drill) drill.notePractice();
    // start recording a stroke
    if (!rec.t0) rec.t0 = performance.now();
    rec.active = { paperType: S.paperType, size: S.brushSize, seed: strokeSeed, points: [] };
    rec.strokes.push(rec.active);
    rec.active.points.push({ t: performance.now() - rec.t0, x: S.lastUv.x, y: S.lastUv.y, r: 0.001, ink: 0, water: 0, dry: 0 });
    rec.lastT = performance.now() - rec.t0;
  } else if (S.hit === 'pool' || S.hit === 'edge' || S.hit === 'water') {
    S.down = true; S.action = S.hit; S.actionUv.copy(S.hitUv); S.lastActionUv.copy(S.hitUv); S.entryImpulse = 0.05;
  } else if (S.cam === 'desk') {
    S.orbitDrag = true; S.lastOrbit.x = e.clientX; S.lastOrbit.y = e.clientY;
  }
}

function onPointerMove(e) {
  S.clientX = e.clientX; S.clientY = e.clientY; S.pointerInside = true;
  if (e.pointerType) S.pointerType = e.pointerType;
  if (e.pointerType === 'pen' || e.pointerType === 'touch') S.penPressure = e.pressure || 0.5;
  if (S.orbitDrag) {
    const dx = e.clientX - S.lastOrbit.x, dy = e.clientY - S.lastOrbit.y;
    S.lastOrbit.x = e.clientX; S.lastOrbit.y = e.clientY;
    orbit.theta -= dx * 0.005;
    orbit.phi = clamp(orbit.phi - dy * 0.004, 0.22, 1.32);
    computeCameraGoal();
  }
}

function onPointerUp(e) {
  if (S.orbitDrag) { S.orbitDrag = false; }
  if (S.drawing) {
    // 収筆 taper
    S.taperT = S.taperDur;
    S.taperUv.copy(S.curUv);
    S.taperR = S.lastR || SIZE_R[S.brushSize];
    S.taperInk = Math.max(0.05, S.ink);
    S.taperWater = 0.35 + 0.65 * S.water;
    S.taperDry = S.lastDry || 0;
    rec.active = null;
  }
  S.drawing = false; S.down = false; S.action = null; S.holdTime = 0;
  S.entryImpulse = 0;
}

canvas.addEventListener('pointerdown', onPointerDown);
canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerup', onPointerUp);
canvas.addEventListener('pointercancel', onPointerUp);
canvas.addEventListener('pointerleave', () => { if (!S.down) S.pointerInside = false; });
canvas.addEventListener('pointerenter', () => { S.pointerInside = true; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (S.cam === 'desk') {
    orbit.distGoal = clamp(orbit.distGoal * (1 + Math.sign(e.deltaY) * 0.08), 3.0, 14.0);
    orbit.dist = orbit.distGoal;
    computeCameraGoal();
  } else {
    S.pressureBase = clamp(S.pressureBase - Math.sign(e.deltaY) * 0.05, 0.25, 1.0);
    toast(`筆圧 ${Math.round(S.pressureBase * 100)}%`);
  }
}, { passive: false });

// ---------------- instrument logic (inkstone / edge / bowl) ----------------
let actionStirSpeed = 0;

function beginAuto(kind, dur) {
  if (S.replay) return;
  S.auto = { kind, t: 0, dur };
  S.entryImpulse = 0.05;
  S.lastActionUv.set(0.5, 0.5);
  updateRaycastToObject(kind);
}

function updateRaycastToObject(kind) {
  if (kind === 'pool') {
    desk.poolMesh.getWorldPosition(tmpV3);
    const uv = currentPoolUv(tmpV3);
    S.actionUv.set(uv.u, uv.v);
  } else if (kind === 'water') {
    desk.waterMesh.getWorldPosition(tmpV3);
    const uv = currentBowlUv(tmpV3);
    S.actionUv.set(uv.u, uv.v);
  }
}

function applyInstrument(kind, uv, dt, speedUv) {
  actionStirSpeed = speedUv;
  if (kind === 'pool') {
    const before = S.ink;
    S.ink = Math.min(1, S.ink + dt * 4.2);
    S.water = lerp(S.water, Math.max(S.water, 0.62), Math.min(1, dt * 4));
    S.stain = Math.min(1, S.stain + dt * 0.5);
    if (before < 0.93 && S.ink >= 0.93) toastOnce('dip', '墨をたっぷり含みました');
    if (S.ink < 0.05) toastOnce('dip2', '墨を含ませました');
  } else if (kind === 'edge') {
    const before = S.ink;
    S.ink = Math.max(0.18, S.ink - dt * 2.7);
    if (before > 0.26 && S.ink <= 0.26) toastOnce('scrape', '余分な墨を縁で落としました');
  } else if (kind === 'water') {
    const reduce = dt * (0.62 + Math.min(2.5, speedUv * 14) * 1.6 + S.ink * 0.25);
    const dInk = Math.min(S.ink, reduce);
    S.ink -= dInk;
    S.water = Math.min(1, S.water + dt * 2.2);
    S.stain = Math.max(0.035, S.stain - dt * 0.05);
    if (dInk > 0.001) bowl.inkPerFrame += dInk * 1.9;
    if (S.ink <= 0.01) toastOnce('washed', '筆をきれいに洗いました');
  }
}

// per-frame fluid disturbance buffers
const bowl = { push: 0, inkPerFrame: 0, velX: 0, velY: 0, stir: 0, active: false };
const pool = { push: 0, velX: 0, velY: 0, stir: 0, active: false };

// ---------------- drill ----------------
let drill = null;
const drillEls = {
  section: $('drill'), gradeSeg: $('gradeSeg'), dGradeBadge: $('dGradeBadge'), dStrokes: $('dStrokes'),
  dRadical: $('dRadical'), dChar: $('dChar'), dOn: $('dOn'), dKun: $('dKun'), dMeaning: $('dMeaning'),
  dReveal: $('dReveal'), dTrace: $('dTrace'), dDone: $('dDone'), dAgain: $('dAgain'), dNext: $('dNext'), dStats: $('dStats'),
};

async function initDrill() {
  const res = await fetch('./kanji-data.json');
  const data = (await res.json()).kanji;
  drill = new KanjiDrill(data, drillEls, {
    onNewQuestion: (ch, showGuide) => {
      if (S.mode !== 'drill') return;
      inkSim.clear();
      // ひたすら書けるよう、墨が少なければ自動で含ませる
      if (S.ink < 0.3) { S.ink = 0.86; S.water = Math.max(S.water, 0.55); }
      desk.setGuide(showGuide ? ch : null, !!showGuide);
      S.taperT = 0;
      if (rec.active) { rec.active = null; }
    },
    onGuide: (ch, visible) => {
      if (S.mode !== 'drill') return;
      desk.setGuide(visible ? ch : null, !!visible);
    },
    onClearPaper: () => { inkSim.clear(); S.taperT = 0; },
    onDone: (ch) => { toast(`「${ch}」を覚えました ✓`); },
  });
  window.__hanmo.drillReady = true;
}

// ---------------- infographic: replay ----------------
function startReplay() {
  if (S.replay) { stopReplay(); return; }
  if (!rec.strokes.length || !rec.strokes.some((s) => s.points.length > 2)) { toast('まだ書いた筆跡がありません'); return; }
  // 筆順タイムライン: ストローク間の長い待ち時間は 650ms に圧縮してテンポよく再生
  const strokes = rec.strokes.filter((st) => st.points.length >= 2);
  let outT = 0, prevT = null;
  for (const st of strokes) {
    st._rts = [];
    for (const p of st.points) {
      if (prevT === null) outT = 0;
      else outT += Math.min(Math.max(8, p.t - prevT), 450);
      prevT = p.t;
      st._rts.push(outT);
    }
    st._i = 0; st._done = false;
  }
  // keep the whole replay within 20 s
  if (outT > 20000) {
    const k = 20000 / outT;
    for (const st of strokes) st._rts = st._rts.map((t) => t * k);
    outT = 20000;
  }
  inkSim.clear();
  S.replay = { t0: performance.now(), dur: outT, prevPaper: S.paperType, strokes };
  setPaperType(strokes[0].paperType, true);
  S.drawing = false; S.action = null; S.taperT = 0; S.auto = null;
  $('replayBadge').hidden = false;
  toast('筆順リプレイを再生します');
}
function stopReplay() {
  if (!S.replay) return;
  setPaperType(S.replay.prevPaper, true);
  S.replay = null;
  $('replayBadge').hidden = true;
}
function stepReplay(now, dt) {
  const rp = S.replay; if (!rp) return;
  const rt = now - rp.t0;
  let dab = null;
  for (const st of rp.strokes) {
    const pts = st.points, ts = st._rts; if (!pts.length) continue;
    if (rt < ts[0]) continue;
    while (st._i < pts.length - 1 && ts[st._i + 1] <= rt) st._i++;
    if (st._i >= pts.length - 1) {
      if (!st._done && rt < ts[pts.length - 1] + 70) {
        const p = pts[pts.length - 1];
        st._done = true;
        const taper = 1 - clamp((rt - ts[pts.length - 1]) / 70, 0, 1) * 0.7;
        dab = { on: true, ax: p.x, ay: p.y, bx: p.x, by: p.y, r: p.r, ink: p.ink, water: p.water, dry: p.dry, seed: st.seed, taper };
      }
      continue;
    }
    const a = pts[st._i], b = pts[st._i + 1];
    const f = clamp((rt - ts[st._i]) / Math.max(1, ts[st._i + 1] - ts[st._i]), 0, 1);
    dab = {
      on: true, ax: a.x, ay: a.y,
      bx: lerp(a.x, b.x, f), by: lerp(a.y, b.y, f),
      r: lerp(a.r, b.r, f), ink: lerp(a.ink, b.ink, f), water: lerp(a.water, b.water, f), dry: lerp(a.dry, b.dry, f),
      seed: st.seed, taper: 1,
    };
  }
  if (rt > rp.dur + 500) { stopReplay(); return; }
  return dab;
}

// ---------------- PNG save ----------------
function savePNG() {
  renderer.render(scene, camera);
  canvas.toBlob((blob) => {
    if (!blob) { toast('PNGを保存できませんでした'); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const ts = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    a.download = `hanmo-${ts}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('PNGを保存しました');
  }, 'image/png');
}

// ---------------- UI bindings ----------------
$('modeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.mode !== S.mode) setMode(b.dataset.mode);
});
$('camSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  setCam(b.dataset.cam);
});
$('paperSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  setPaperType(Number(b.dataset.paper));
});
$('sizeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  setBrushSize(Number(b.dataset.size));
});
$('dDip').addEventListener('click', () => beginAuto('pool', 0.55));
$('dWash').addEventListener('click', () => beginAuto('water', 1.1));
$('btnDip').addEventListener('click', () => beginAuto('pool', 0.55));
$('btnScrape').addEventListener('click', () => beginAuto('edge', 0.5));
$('btnWash').addEventListener('click', () => beginAuto('water', 1.1));
$('btnReplay').addEventListener('click', startReplay);
$('btnClear').addEventListener('click', () => {
  inkSim.clear(); S.taperT = 0;
  if (S.mode === 'drill' && drill) { drill.practicedThisQ = false; }
  toast('新しい紙を敷きました');
});
$('btnSave').addEventListener('click', savePNG);

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  desk.setLayout(isPortrait());
  computeCameraGoal();
});

function applyDeparture(deskObj, dt) {
  if (!deskObj._depart) return;
  deskObj._depart.t -= dt;
  if (deskObj._depart.t <= 0) { deskObj._depart = null; return; }
  const k = deskObj._depart.t / deskObj._depart.dur;
  deskObj.position.y = deskObj._baseY + Math.sin(k * Math.PI) * deskObj._depart.lift;
}

// ---------------- main loop ----------------
let lastNow = performance.now();
let elapsed = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dtMs = Math.min(50, now - lastNow); lastNow = now;
  const dt = dtMs / 1000;
  elapsed += dt;
  const fdt = clamp(dt * 60, 0.4, 1.8);
  if (!S.replay) updateRaycast();

  // ---------- replay overrides pointer ----------
  let replayDab = null;
  if (S.replay) replayDab = stepReplay(now, dt);

  // ---------- brush target & actions ----------
  const targetPos = tmpV.copy(brushPos); // reuse
  let wantRest = false;
  let hoverLift = 0.16;
  let applyKind = null, applyUv = S.actionUv;
  let targetSet = false;
  const goto = new THREE.Vector3();

  if (S.auto) {
    S.auto.t += dt;
    const kind = S.auto.kind;
    updateRaycastToObject(kind === 'edge' ? 'edge' : kind);
    if (kind === 'pool') {
      desk.poolMesh.getWorldPosition(tmpV2);
      goto.copy(tmpV2); goto.y += 0.03 + Math.sin(Math.min(1, S.auto.t / 0.14) * Math.PI / 2) * 0.02;
      applyKind = 'pool';
    } else if (kind === 'water') {
      desk.waterMesh.getWorldPosition(tmpV2);
      goto.copy(tmpV2); goto.x += Math.sin(S.auto.t * 8.5) * 0.075; goto.z += Math.cos(S.auto.t * 8.5) * 0.055;
      goto.y -= 0.045;
      applyKind = 'water';
    } else {
      desk.edgeMesh.getWorldPosition(tmpV2);
      goto.copy(tmpV2); goto.y += 0.045; goto.x += Math.sin(S.auto.t * 14) * 0.28;
      applyKind = 'edge';
    }
    targetSet = true; hoverLift = 0;
    if (S.auto.t >= S.auto.dur) { S.auto = null; S.entryImpulse = 0; }
  } else if (S.drawing) {
    // continue stroke along the paper plane
    if (S.pointerInside) {
      ndc.set((S.clientX / window.innerWidth) * 2 - 1, -(S.clientY / window.innerHeight) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.ray.intersectPlane(paperPlane, tmpV2);
      if (hit) {
        const uv = paperUvFromPoint(hit);
        S.targetUv.set(clamp(uv.x, -0.03, 1.03), clamp(uv.y, -0.03, 1.03));
      }
    }
    const kUv = 1 - Math.exp(-dt * 42);
    S.curUv.lerp(S.targetUv, kUv);
    goto.set(PAPER.x + (S.curUv.x - 0.5) * PAPER.w, PAPER.y + 0.006, PAPER.z + (0.5 - S.curUv.y) * PAPER.d);
    targetSet = true; hoverLift = 0;
  } else if (S.hit === 'pool') {
    goto.copy(S.hitPoint); goto.y = desk.poolMesh.getWorldPosition(tmpV2).y + 0.05;
    if (S.down) { goto.y -= 0.045; applyKind = 'pool'; }
    targetSet = true; hoverLift = 0;
  } else if (S.hit === 'edge') {
    goto.copy(S.hitPoint); goto.y += 0.055;
    if (S.down) { goto.y -= 0.012; applyKind = 'edge'; }
    targetSet = true; hoverLift = 0;
  } else if (S.hit === 'water') {
    desk.waterMesh.getWorldPosition(tmpV2);
    goto.copy(S.hitPoint);
    if (S.down) { goto.y = tmpV2.y - 0.045; applyKind = 'water'; }
    else { goto.y = tmpV2.y + 0.13; }
    targetSet = true; hoverLift = 0;
  } else if (S.hit === 'paper') {
    goto.copy(S.hitPoint); goto.y = PAPER.y + 0.15;
    targetSet = true;
  } else if (S.pointerInside && S.hoverWorld.lengthSq() > 0) {
    goto.copy(S.hoverWorld); goto.y = 0.24;
    targetSet = true;
  }
  if (!targetSet) {
    // rest above the ceramic brush rest
    goto.copy(desk.rest.position); goto.y += 0.17;
  }

  // smooth brush follow
  const kFollow = 1 - Math.exp(-dt * 22);
  const prevX = brushPos.x, prevZ = brushPos.z, prevY = brushPos.y;
  brushPos.lerp(goto, targetSet ? kFollow : 1 - Math.exp(-dt * 4));
  const instVX = (brushPos.x - prevX) / Math.max(dt, 1e-4);
  const instVZ = (brushPos.z - prevZ) / Math.max(dt, 1e-4);
  brushVel.set(lerp(brushVel.x, instVX, 0.35), lerp(brushVel.y, instVZ, 0.35));

  // ---------- active paint action (pointer held on object or auto) ----------
  if (applyKind) {
    if (S.down || S.auto) {
      S.actionUv.copy(S.hitUv);
      if (applyKind === 'pool') {
        const uv = S.auto ? S.actionUv : S.hitUv;
        // use actual brush-point projected uv for auto
      }
      const uvNow = (S.auto && applyKind === 'water') ? currentBowlUv(goto) :
                    (S.auto && applyKind === 'pool') ? currentPoolUv(goto) :
                    (S.auto && applyKind === 'edge') ? { u: 0.5, v: 0.5 } : { u: S.hitUv.x, v: S.hitUv.y };
      const uvChanged = Math.hypot(uvNow.u - S.lastActionUv.x, uvNow.v - S.lastActionUv.y);
      const speedUv = uvChanged / Math.max(dt, 1e-4);
      applyInstrument(applyKind, uvNow, dt, speedUv);
      // fluids
      if (applyKind === 'pool') {
        pool.active = true;
        pool.push += S.entryImpulse * 0.075 + speedUv * 0.010 + 0.00035;
        pool.velX = (uvNow.u - S.lastActionUv.x); pool.velY = (uvNow.v - S.lastActionUv.y);
        pool.stir = clamp(Math.hypot(pool.velX, pool.velY) * 20, 0, 0.8);
        pool.u = uvNow.u; pool.v = uvNow.v;
      } else if (applyKind === 'water') {
        bowl.active = true;
        bowl.push += S.entryImpulse * 0.075 + speedUv * 0.011 + 0.00035;
        bowl.velX = (uvNow.u - S.lastActionUv.x); bowl.velY = (uvNow.v - S.lastActionUv.y);
        bowl.stir = clamp(Math.hypot(bowl.velX, bowl.velY) * 22, 0, 0.82);
        bowl.u = uvNow.u; bowl.v = uvNow.v;
      }
      S.lastActionUv.set(uvNow.u, uvNow.v);
      S.entryImpulse *= Math.exp(-dt * 12);
    }
  }

  // ---------- stroke stamping ----------
  let dab = null;
  S.lastR = S.lastR || SIZE_R[S.brushSize];
  if (S.drawing && !S.replay) {
    S.strokeAge += dt;
    const aspect = PAPER.w / PAPER.d;
    const du = Math.hypot((S.curUv.x - S.lastUv.x) * aspect, S.curUv.y - S.lastUv.y);
    const speedRaw = du / Math.max(dt, 1e-4);
    S.strokeSpeed = lerp(S.strokeSpeed, speedRaw, 0.45);
    const speed = S.strokeSpeed; // uv-y units / s

    // pressure: pen pressure, mouse base + press-and-hold deepening
    let pressure;
    if (S.pointerType === 'pen') pressure = clamp(0.22 + S.penPressure * 1.45, 0.15, 1.0);
    else pressure = S.pressureBase + Math.min(1, S.holdTime * 1.8) * 0.4 * clamp(1 - speed * 0.8, 0, 1);
    pressure = clamp(pressure, 0.15, 1.0);

    // start/stop ramp (起筆: pointed start, 収筆 handled after release)
    const startRamp = clamp(S.strokeAge / 0.055, 0.34, 1);
    const sizeBase = SIZE_R[S.brushSize];
    const r = sizeBase * (0.50 + 0.62 * pressure) * (1 - 0.22 * clamp(speed / 1.4, 0, 1)) * startRamp;
    const dry = clamp((1 - S.ink) * 1.02 + clamp(speed - 0.95, 0, 2.5) * 0.26 - S.water * 0.14, 0, 1);
    const inkDep = Math.max(0.045, S.ink);
    const waterDep = 0.30 + 0.70 * S.water;
    S.lastR = r; S.lastDry = dry; S.lastPressure = pressure;

    dab = {
      on: true, ax: S.lastUv.x, ay: S.lastUv.y, bx: S.curUv.x, by: S.curUv.y,
      r, ink: inkDep, water: waterDep, dry, seed: strokeSeed, taper: startRamp,
    };

    // ink / water consumption
    const cost = SIZE_COST[S.brushSize];
    S.ink = Math.max(0, S.ink - dt * (0.010 + speed * 0.050 + pressure * 0.016) * cost);
    S.water = Math.max(0, S.water - dt * 0.018);

    // press-and-hold accumulation
    if (speed < 0.16) S.holdTime += dt; else S.holdTime = Math.max(0, S.holdTime - dt * 2);

    // record
    if (rec.active) {
      const t = now - rec.t0;
      rec.active.points.push({ t, x: S.curUv.x, y: S.curUv.y, r, ink: inkDep, water: waterDep, dry });
      rec.lastT = t;
    }
    S.lastUv.copy(S.curUv);

    if (S.ink <= 0.02) toastOnce('noink', '墨がなくなりました — 硯に筆を浸して墨を含ませましょう');
  } else if (S.taperT > 0 && !S.replay) {
    S.taperT -= dt;
    const k = clamp(S.taperT / S.taperDur, 0, 1);
    dab = {
      on: true, ax: S.taperUv.x, ay: S.taperUv.y, bx: S.taperUv.x, by: S.taperUv.y,
      r: S.taperR * (0.35 + 0.65 * k), ink: S.taperInk * 0.8, water: S.taperWater, dry: S.taperDry,
      seed: strokeSeed, taper: Math.max(0.2, k),
    };
  } else if (replayDab) {
    dab = replayDab;
  }

  // ---------- simulation step ----------
  inkSim.step({ dt: fdt, paper: S.paperType, dab });
  simSteps++;

  // fluids
  const pushBase = S.entryImpulse;
  bowlFluid.step({
    dt: fdt,
    push: bowl.active ? { x: bowl.u ?? 0.5, y: bowl.v ?? 0.5, r: 0.05, strength: bowl.push } : { x: 0.5, y: 0.5, r: 0.1, strength: 0 },
    vel: { x: bowl.velX, y: bowl.velY }, stir: bowl.stir,
    ink: bowl.active && bowl.inkPerFrame > 0 ? { x: bowl.u ?? 0.5, y: bowl.v ?? 0.5, r: 0.11, amount: bowl.inkPerFrame } : null,
  });
  poolFluid.step({
    dt: fdt,
    push: pool.active ? { x: pool.u ?? 0.5, y: pool.v ?? 0.5, r: 0.055, strength: pool.push } : { x: 0.5, y: 0.5, r: 0.1, strength: 0 },
    vel: { x: pool.velX, y: pool.velY }, stir: pool.stir,
  });
  bowl.active = false; bowl.push *= 0.55; bowl.inkPerFrame = 0; bowl.velX = 0; bowl.velY = 0; bowl.stir = 0;
  pool.active = false; pool.push *= 0.55; pool.velX = 0; pool.velY = 0; pool.stir = 0;

  // ---------- GPU uniforms from sims ----------
  desk.paperUniforms.tState.value = inkSim.texture;
  desk.poolUniforms.uFluid.value = poolFluid.texture;
  desk.bowlUniforms.uFluid.value = bowlFluid.texture;

  // ---------- brush mesh pose ----------
  brush.group.position.copy(brushPos);
  const movedSpeed = Math.hypot(brushVel.x, brushVel.y);
  const tiltX = 0.24 + clamp(-brushVel.y * 0.045, -0.16, 0.16) + (S.drawing ? 0.05 : 0);
  const tiltZ = -0.12 + clamp(-brushVel.x * 0.045, -0.16, 0.16);
  brush.group.rotation.x = lerp(brush.group.rotation.x, tiltX, 0.2);
  brush.group.rotation.z = lerp(brush.group.rotation.z, tiltZ, 0.2);
  const pressVis = (S.drawing || (S.auto && (S.auto.kind === 'pool' || S.auto.kind === 'water' || S.auto.kind === 'edge'))) ? (S.lastPressure ?? 0.6) : 0.0;
  brush.setDeform(pressVis, brushVel.x, brushVel.y, movedSpeed);
  brush.setLook(S.ink, S.water, S.stain);
  brush.bristleUniforms.uTime.value = elapsed;

  // ---------- camera ----------
  if (S.cam === 'desk' && S.orbitDrag) computeCameraGoal();
  const kCam = 1 - Math.exp(-dt * 4.6);
  camNow.pos.lerp(camGoal.pos, kCam);
  camNow.look.lerp(camGoal.look, kCam);
  camera.position.copy(camNow.pos);
  camera.lookAt(camNow.look);
  camera.updateMatrixWorld();

  desk.updateUniforms(camera, elapsed);
  brush.setLightDirView(tmpV.copy(desk.lightDir).transformDirection(camera.matrixWorldInverse));

  updateHUD();
  renderer.render(scene, camera);
}

// ---------------- boot ----------------
function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  desk.setLayout(isPortrait());
  computeCameraGoal();
  camNow.pos.copy(camGoal.pos); camNow.look.copy(camGoal.look);
  camera.position.copy(camNow.pos); camera.lookAt(camNow.look);
}

window.__hanmo = {
  three: THREE.REVISION,
  package: '0.187.0',
  halfFloat,
  webgl2: renderer.capabilities.isWebGL2,
  gpu: GPU_NAME, lowSpec: LOW_SPEC,
  simSize: [inkSim.w, inkSim.h],
  state: () => ({
    mode: S.mode, paperType: S.paperType, brushSize: S.brushSize, ink: +S.ink.toFixed(3), water: +S.water.toFixed(3),
    cam: S.cam, drawing: S.drawing, hit: S.hit, action: S.action || (S.auto ? S.auto.kind : null),
    replay: !!S.replay, replayDur: S.replay ? Math.round(S.replay.dur) : 0, replayT: S.replay ? Math.round(performance.now() - S.replay.t0) : 0, auto: S.auto ? S.auto.kind : null, simSteps: simSteps, strokes: rec.strokes.length, pressureBase: S.pressureBase,
    camPos: camera.position.toArray().map((v) => +v.toFixed(2)),
  }),
  drillState: () => (drill ? drill.state() : null),
  projectUv: (u, v) => {
    const p = new THREE.Vector3(PAPER.x + (u - 0.5) * PAPER.w, PAPER.y, PAPER.z + (0.5 - v) * PAPER.d);
    p.project(camera);
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight };
  },
  projectPoint: (x, y, z) => {
    const p = new THREE.Vector3(x, y, z); p.project(camera);
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight };
  },
  projectObject: (name) => {
    if (name === 'pool') { const p = new THREE.Vector3(); desk.poolMesh.getWorldPosition(p); return window.__hanmo.projectPoint(p.x, p.y, p.z); }
    if (name === 'edge') { const p = new THREE.Vector3(); desk.edgeMesh.getWorldPosition(p); return window.__hanmo.projectPoint(p.x, p.y + 0.02, p.z); }
    if (name === 'bowl') { const p = new THREE.Vector3(); desk.waterMesh.getWorldPosition(p); return window.__hanmo.projectPoint(p.x, p.y, p.z); }
    return null;
  },
  simSample: (u, v) => inkSim.sampleAt(u, v),
  simEnergy: () => inkSim.energy(),
  simStepsGet: () => simSteps,
  guide: () => ({ char: desk.guideChar, on: desk.paperUniforms.uGuideOn.value, grid: desk.paperUniforms.uGridOn.value, paper: desk.paperUniforms.uPaper.value }),
  inkSpread: (cx = 0.5, cy = 0.5) => inkSim.analyze(cx, cy).spread,
  simAnalyze: (cx = 0.5, cy = 0.5) => inkSim.analyze(cx, cy),
  fluidStats: () => ({ bowl: bowlFluid.stats(), pool: poolFluid.stats() }),
  clearPaper: () => inkSim.clear(),
  dip: () => beginAuto('pool', 0.55),
  scrape: () => beginAuto('edge', 0.5),
  wash: () => beginAuto('water', 1.1),
  repaint: () => renderer.render(scene, camera),
  ready: false,
};

window.addEventListener('error', (e) => { console.error('window error:', e.message); });
// WebGL context loss resilience (mobile browsers / GPU resets)
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); window.__hanmoCtxLost = (window.__hanmoCtxLost || 0) + 1; });
canvas.addEventListener('webglcontextrestored', () => {
  // Render-target handles cannot be trusted after a GPU reset: reload for a clean desk.
  setTimeout(() => { try { window.location.reload(); } catch (e) { /* */ } }, 250);
});

// boot
initOrbit();
resize();
requestAnimationFrame((t) => { lastNow = t; frame(t); });
initDrill().then(() => {
  window.__hanmo.ready = true;
  setTimeout(() => $('loading')?.classList.add('hide'), 250);
}).catch((e) => {
  console.error('kanji data load failed', e);
  window.__hanmo.ready = true;
  $('loading')?.classList.add('hide');
});
