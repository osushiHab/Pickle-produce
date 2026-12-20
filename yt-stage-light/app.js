// app.js — YT Stage Light · Application controller
// ---------------------------------------------------------------------------
// - Demo clock / YouTube IFrame API sync / Local audio Web Audio FFT modes
// - Rhythm sync controller (tap tempo, beat phase anchor, ±50ms offset, groove)
// - Live arrange triggers & section override
// - AI Director (MLP inference in JS) + stage/screen selection & rebuild
// - JSON export/import (timeline + arrangement settings)

import {
  CHIPS, DEFAULT_PROMPT, INPUT_NAMES, INPUT_LABELS_JP, CONTINUOUS_META, CLASS_GROUPS,
  STAGES, SCREENS, GROOVES, DIRECTOR_VERSION, MODEL_NAME, MODEL_VERSION,
  analyzePrompt, generateShow, retimeTimeline, validateTimeline, getSectionAt, computeGrooveClock,
  inferStageAI, runStageAI30, adaptRigParams, shiftPalette, formatTime, clamp,
} from './ai-director.js';
import { ArenaStage, CAMERA_MODES } from './stage.js';
import { STAGE_AI_WEIGHTS } from './stage_ai_weights.js';

const $ = (id) => document.getElementById(id);

export const SAMPLE_YT_URL = 'https://youtu.be/vPuFd6XJcM4?si=3sG1y4XB0JAKHI26';
export const SAMPLE_YT_ID = 'vPuFd6XJcM4';
export const SAMPLE_PIAPRO_URL = 'https://piapro.jp/t/m4r_';

const SHORT_STAGE_JP = { arena: 'ドーム', club: 'クラブ', festival: 'フェス', theater: '劇場', cyber: 'サイバー' };
const SHORT_SCREEN_JP = { curved_wide: '湾曲', triptych: '3分割', ring_halo: 'リング', arch_wings: '翼', framed_proscenium: '額縁', floating_diamonds: 'ダイヤ' };
const SHORT_SCREEN_EN = { curved_wide: 'CURVED', triptych: 'TRIPTYCH', ring_halo: 'RING', arch_wings: 'ARCH', framed_proscenium: 'FRAME', floating_diamonds: 'DIAMOND' };
const STAGE_DEFAULT_SCREEN = { arena: 'curved_wide', club: 'triptych', festival: 'arch_wings', theater: 'framed_proscenium', cyber: 'ring_halo' };
const FEATURE_JP = { bpm: 'ビート', energy: 'エネルギー', brightness: '明るさ', rock: 'ロック感', electronic: 'エレクトロ感', acoustic: 'アコースティック感', pop: 'ポップ度', dramatic: 'ドラマ性' };
const FEATURE_ORDER = ['bpm', 'energy', 'brightness', 'rock', 'electronic', 'acoustic', 'pop', 'dramatic'];

// ------------------------------------------------------------------ YouTube URL parser (5 formats)
export function parseYouTubeUrl(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) return { ok: false, error: 'YouTubeのURLを入力してください' };
  let candidate = raw;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) candidate = 'https://' + candidate;
  let url;
  try { url = new URL(candidate); } catch { return { ok: false, error: 'URLの形式が正しくありません' }; }
  const host = url.hostname.replace(/^www\./i, '').toLowerCase();
  let id = null, format = null;
  if (host === 'youtu.be') {
    const parts = url.pathname.split('/').filter(Boolean);
    id = parts[0] || null; format = 'youtu.be';
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'watch') { id = url.searchParams.get('v'); format = 'watch'; }
    else if (parts[0] === 'shorts') { id = parts[1] || null; format = 'shorts'; }
    else if (parts[0] === 'live') { id = parts[1] || null; format = 'live'; }
    else if (parts[0] === 'embed') { id = parts[1] || null; format = 'embed'; }
    else if (parts[0] === 'playlist') return { ok: false, error: 'プレイリストURLは未対応です。動画のURLを入力してください' };
    else if (parts[0] === 'channel' || parts[0] === 'c' || parts[0].startsWith('@')) return { ok: false, error: 'チャンネルURLからは動画IDを取得できません' };
    else return { ok: false, error: '未対応のYouTube URL形式です（watch / youtu.be / shorts / live / embed に対応）' };
  } else {
    return { ok: false, error: 'YouTubeのURLではありません（youtube.com / youtu.be）' };
  }
  if (!id) return { ok: false, error: '動画IDを取得できませんでした' };
  id = String(id).split(/[?&#/]/)[0];
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return { ok: false, error: '動画ID（11文字）が正しくありません' };
  return { ok: true, id, format, url: `https://www.youtube.com/watch?v=${id}`, embedUrl: `https://www.youtube.com/embed/${id}` };
}

// forward declaration filled in init
let stage = null;
let threeSource = 'cdn';
let canvas = null;

const state = {
  ready: false,
  mode: 'demo', // demo | youtube | local
  playing: true,
  time: 0,
  intensitySlider: 70,
  intensity: 1.05,
  cameraMode: 'auto',
  autoCamera: true,
  groove: 'standard',
  grooveManual: false,
  beatOffsetMs: 0,
  beatAnchor: 0,
  prompt: DEFAULT_PROMPT,
  features: {},
  featureSource: 'text',
  stageOverride: null,
  screenOverride: null,
  sectionOverride: null,
  variation: 0,
  colorShiftCount: 0,
  timeline: null,
  effectiveRig: null,
  triggers: { strobeHold: false, strobeUntil: 0, blinderHold: false, blinderUntil: 0, laserHold: false, laserUntil: 0, blackout: false },
  audio: { active: false, low: 0, mid: 0, high: 0, level: 0, pulse: 0 },
  yt: { player: null, ready: false, playerEverReady: false, playerState: -1, duration: 0, videoId: null, error: null, loop: true, metaApplied: false, lastMetaCheck: 0 },
  local: { ctx: null, el: null, source: null, analyser: null, freq: null, url: null, name: '', duration: 0, avgLow: 0.15, pulse: 0, smoothLow: 0, smoothMid: 0, smoothHigh: 0 },
  dragging: false,
  dragTime: 0,
  uiHidden: false,
  currentView: null,
  isMobile: false,
  taps: [],
};

let ytApiPromise = null;
let reinferTimer = null;
let toastTimer = null;
let lastHud = 0;
let lastFftUi = 0;
const uiRefs = {};

// ------------------------------------------------------------------ small helpers
function showToast(msg, type = 'info') {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.dataset.type = type;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}
function hexA(hex, a) {
  const h = String(hex || '#ffffff').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  return '#' + full + Math.round(clamp(a, 0, 1) * 255).toString(16).padStart(2, '0');
}
function round3(v) { return Math.round(v * 1000) / 1000; }
function fmtDur(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function currentMediaDuration() {
  if (state.mode === 'youtube' && state.yt.duration > 5) return state.yt.duration;
  if (state.mode === 'local' && state.local.duration > 4) return state.local.duration;
  return null;
}
function effectiveStageId() { return state.stageOverride || state.timeline.design.stage; }
function effectiveScreenId() { return state.screenOverride || state.timeline.design.screen; }
function featuresNormFromState() {
  const f = state.features || {};
  return INPUT_NAMES.map((k) => clamp(Number(f[k]) || 0, 0, 1));
}

// ------------------------------------------------------------------ three.js loader (CDN + local fallback)
async function loadThree() {
  try {
    const mod = await import('three');
    return { THREE: mod, source: 'cdn' };
  } catch (err) {
    console.warn('[YT Stage Light] CDN Three.js load failed; falling back to local vendor copy.', err);
    const mod = await import('./vendor/three.module.js');
    return { THREE: mod, source: 'local' };
  }
}

// ------------------------------------------------------------------ static UI construction
function buildStaticUI() {
  // chips
  const chipRow = $('chipRow');
  CHIPS.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (i === 0 ? ' active' : '');
    b.textContent = c.label;
    b.dataset.prompt = c.prompt;
    b.addEventListener('click', () => {
      $('promptInput').value = c.prompt;
      generateFromPrompt(c.prompt);
    });
    chipRow.appendChild(b);
  });

  // stage buttons
  const stageGrid = $('stageGrid');
  STAGES.forEach((s) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pick-btn stage-btn';
    b.dataset.stage = s.id;
    b.title = `${s.jp} — ${s.desc}`;
    b.innerHTML = `<span class="pb-main">${s.label}</span><span class="pb-sub">${SHORT_STAGE_JP[s.id]}</span>`;
    b.addEventListener('click', () => manualSelectStage(s.id));
    stageGrid.appendChild(b);
  });

  // screen buttons
  const screenGrid = $('screenGrid');
  SCREENS.forEach((s) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pick-btn screen-btn';
    b.dataset.screen = s.id;
    b.title = `${s.jp} — ${s.desc}`;
    b.innerHTML = `<span class="pb-main">${SHORT_SCREEN_EN[s.id]}</span><span class="pb-sub">${SHORT_SCREEN_JP[s.id]}</span>`;
    b.addEventListener('click', () => manualSelectScreen(s.id));
    screenGrid.appendChild(b);
  });

  // groove buttons
  const grooveGrid = $('grooveGrid');
  GROOVES.forEach((g) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pick-btn groove-btn';
    b.dataset.groove = g.id;
    b.title = g.desc;
    b.innerHTML = `<span class="pb-main">${g.label}</span><span class="pb-sub">${g.en}</span>`;
    b.addEventListener('click', () => selectGroove(g.id, true));
    grooveGrid.appendChild(b);
  });

  // section override buttons
  const secGrid = $('sectionOverrideGrid');
  const secOpts = [
    ['auto', 'AUTO'], ['intro', 'Intro'], ['verse', 'Verse'], ['build', 'Build'],
    ['drop', 'Drop'], ['bridge', 'Bridge'], ['outro', 'Outro'],
  ];
  secOpts.forEach(([id, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sec-btn' + (id === 'auto' ? ' active' : '');
    b.dataset.section = id;
    b.textContent = label;
    b.addEventListener('click', () => selectSectionOverride(id));
    secGrid.appendChild(b);
  });

  // camera buttons
  const camGrid = $('cameraGrid');
  CAMERA_MODES.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cam-btn';
    b.dataset.cam = c.id;
    b.title = `${c.en} — ${c.jp}`;
    b.textContent = c.label;
    b.addEventListener('click', () => selectCamera(c.id));
    camGrid.appendChild(b);
  });

  // feature sliders
  const fs = $('featureSliders');
  FEATURE_ORDER.forEach((k) => {
    const row = document.createElement('div');
    row.className = 'feat-row';
    row.dataset.feat = k;
    const label = document.createElement('label');
    label.className = 'feat-label';
    label.htmlFor = 'feat_' + k;
    label.innerHTML = `<span class="feat-en">${k === 'bpm' ? 'BPM' : INPUT_LABELS_JP[k]}</span><span class="feat-jp">${FEATURE_JP[k]}</span>`;
    const input = document.createElement('input');
    input.type = 'range';
    input.id = 'feat_' + k;
    if (k === 'bpm') { input.min = '60'; input.max = '200'; input.step = '1'; }
    else { input.min = '0'; input.max = '100'; input.step = '1'; }
    input.className = 'feat-range';
    const val = document.createElement('span');
    val.className = 'feat-val';
    val.id = 'featVal_' + k;
    row.appendChild(label); row.appendChild(input); row.appendChild(val);
    fs.appendChild(row);
    input.addEventListener('input', () => onFeatureSlider(k, input.value));
  });

  // triggers
  bindHoldTrigger($('trigStrobe'), 'strobe');
  bindHoldTrigger($('trigLaser'), 'laser');
  $('trigBlinder').addEventListener('click', () => {
    const ns = performance.now() / 1000;
    state.triggers.blinderUntil = ns + 0.95;
    const b = $('trigBlinder');
    b.classList.add('active');
    setTimeout(() => b.classList.remove('active'), 450);
  });
  $('trigBlackout').addEventListener('click', () => {
    state.triggers.blackout = !state.triggers.blackout;
    syncTriggerButtons();
    showToast(state.triggers.blackout ? 'Blackout ON（暗転）' : 'Blackout OFF（復帰）');
  });
  $('trigColorShift').addEventListener('click', () => applyColorShift());

  // transport & timeline
  $('btnPlay').addEventListener('click', togglePlay);
  const bar = $('timelineBar');
  bar.addEventListener('pointerdown', onTimelineDown);
  bar.addEventListener('pointermove', onTimelineMove);
  bar.addEventListener('pointerup', onTimelineUp);
  bar.addEventListener('pointercancel', onTimelineUp);
  bar.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { seekTo(state.time - 5); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { seekTo(state.time + 5); e.preventDefault(); }
  });

  // prompt
  $('btnGenerate').addEventListener('click', () => generateFromPrompt($('promptInput').value));
  $('promptInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); generateFromPrompt($('promptInput').value); } });

  // rhythm
  $('btnBpmMinus').addEventListener('click', () => setBpm(state.timeline.bpm - 1));
  $('btnBpmPlus').addEventListener('click', () => setBpm(state.timeline.bpm + 1));
  $('bpmInput').addEventListener('change', (e) => setBpm(e.target.value));
  $('bpmInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); setBpm(e.target.value); e.target.blur(); } });
  $('btnTapTempo').addEventListener('click', handleTap);
  $('btnOffsetMinus').addEventListener('click', () => adjustBeatOffset(-50));
  $('btnOffsetPlus').addEventListener('click', () => adjustBeatOffset(50));
  $('btnResetBeat').addEventListener('click', resetBeat);

  // intensity & camera
  $('intensityRange').addEventListener('input', (e) => {
    state.intensitySlider = Number(e.target.value);
    state.intensity = 0.35 + (state.intensitySlider / 100) * 1.0;
    $('intensityVal').textContent = `${state.intensitySlider}%`;
  });
  $('autoCamToggle').addEventListener('change', (e) => {
    state.autoCamera = !!e.target.checked;
    if (state.autoCamera) state.cameraMode = 'auto';
    else if (state.cameraMode === 'auto') state.cameraMode = 'arena';
    syncCameraUI();
  });

  // stage / screen AI reset
  $('btnAiStage').addEventListener('click', () => {
    state.stageOverride = null;
    state.screenOverride = null;
    rebuildStage();
    syncStageScreenUI();
    showToast('ステージ / 画面をAI推論に戻しました');
  });

  // variation
  $('btnVariation').addEventListener('click', () => generateVariation());

  // YouTube
  $('btnLoadYt').addEventListener('click', () => submitYouTubeUrl($('ytUrl').value));
  $('ytUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitYouTubeUrl($('ytUrl').value); } });
  $('ytCollapseBtn').addEventListener('click', () => setYtCollapsed(!$('ytDock').classList.contains('collapsed')));
  $('btnDemoMode').addEventListener('click', enterDemoMode);

  // local audio
  const dz = $('dropZone');
  dz.addEventListener('click', () => $('audioFile').click());
  dz.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('audioFile').click(); } });
  $('audioFile').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) setupLocalAudio(file);
    e.target.value = '';
  });
  ['dragenter', 'dragover'].forEach((ev) => {
    window.addEventListener(ev, (e) => { e.preventDefault(); if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) dz.classList.add('dragging'); });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    window.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('dragging'); });
  });
  window.addEventListener('drop', (e) => {
    const files = e.dataTransfer && e.dataTransfer.files;
    if (files && files.length) setupLocalAudio(files[0]);
  });

  // JSON
  $('btnExportJson').addEventListener('click', () => exportBundle());
  $('btnImportJson').addEventListener('click', () => $('jsonFile').click());
  $('jsonFile').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      importBundleString(text);
    } catch (err) {
      showToast('JSONファイルの読み込みに失敗しました', 'error');
    }
  });

  // UI hide / panel / appreciation
  $('btnHideUI').addEventListener('click', () => setUIHidden(true));
  const appEl = $('app');
  appEl.addEventListener('click', (e) => {
    if (state.uiHidden) { e.preventDefault(); e.stopPropagation(); setUIHidden(false); }
  }, true);
  $('btnPanelToggle').addEventListener('click', () => togglePanel());
  $('panelClose').addEventListener('click', () => closePanel());

  // keyboard
  window.addEventListener('keydown', onKeyDown);
}

function bindHoldTrigger(btn, kind) {
  let downAt = 0;
  const start = (e) => {
    e.preventDefault();
    downAt = performance.now();
    if (kind === 'strobe') state.triggers.strobeHold = true;
    else state.triggers.laserHold = true;
    btn.classList.add('active');
    try { btn.setPointerCapture(e.pointerId); } catch {}
  };
  const end = () => {
    if (!downAt) return;
    const dur = (performance.now() - downAt) / 1000;
    downAt = 0;
    const ns = performance.now() / 1000;
    if (kind === 'strobe') {
      state.triggers.strobeHold = false;
      state.triggers.strobeUntil = Math.max(state.triggers.strobeUntil, ns + Math.max(0.9, 1.35 - Math.min(dur, 1)));
    } else {
      state.triggers.laserHold = false;
      state.triggers.laserUntil = Math.max(state.triggers.laserUntil, ns + Math.max(1.0, 1.8 - Math.min(dur, 1)));
    }
    btn.classList.remove('active');
  };
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointercancel', end);
  btn.addEventListener('lostpointercapture', end);
  btn.addEventListener('click', (e) => {
    if (e.detail === 0) {
      // keyboard activation
      const ns = performance.now() / 1000;
      if (kind === 'strobe') state.triggers.strobeUntil = ns + 1.2;
      else state.triggers.laserUntil = ns + 1.6;
      btn.classList.add('active');
      setTimeout(() => btn.classList.remove('active'), 350);
    }
  });
}

// ------------------------------------------------------------------ palette / design UI
function applyPaletteUI(pal) {
  const root = document.documentElement;
  const cols = pal.colors || [];
  root.style.setProperty('--c0', cols[0] || '#00e5ff');
  root.style.setProperty('--c1', cols[1] || '#ff3bd4');
  root.style.setProperty('--c2', cols[3] || cols[2] || '#ffe45c');
  root.style.setProperty('--c3', cols[4] || '#ffffff');
  root.style.setProperty('--bg', pal.bg || '#04030d');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', pal.bg || '#04030d');
}

function rebuildStage() {
  if (!stage || !state.timeline) return;
  const stageId = effectiveStageId();
  const screenId = effectiveScreenId();
  const base = state.timeline.design.ai.continuous;
  const rig = adaptRigParams(base, stageId, screenId);
  state.effectiveRig = rig;
  stage.buildStageRig(stageId, { screenId, params: rig, palette: state.timeline.palette });
  updateDesignBadges();
}

function updateDesignBadges() {
  if (!state.timeline) return;
  const s = STAGES.find((x) => x.id === effectiveStageId()) || STAGES[0];
  const sc = SCREENS.find((x) => x.id === effectiveScreenId()) || SCREENS[0];
  $('designBadge').textContent = `${s.label} · ${sc.label}`;
  const mode = state.mode === 'youtube' ? 'YOUTUBE SYNC' : state.mode === 'local' ? 'LOCAL FFT' : 'DEMO LOOP';
  const badge = $('modeBadge');
  badge.textContent = mode;
  badge.dataset.mode = state.mode;
}

function syncStageScreenUI() {
  const effS = effectiveStageId(), effSc = effectiveScreenId();
  const aiS = state.timeline.design.stage, aiSc = state.timeline.design.screen;
  document.querySelectorAll('.stage-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.stage === effS);
    b.classList.toggle('manual', b.dataset.stage === effS && state.stageOverride && state.stageOverride !== aiS);
  });
  document.querySelectorAll('.screen-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.screen === effSc);
    b.classList.toggle('manual', b.dataset.screen === effSc && state.screenOverride && state.screenOverride !== aiSc);
  });
  const sTop = state.timeline.design.ai.probs.stage ? Math.round((state.timeline.design.ai.probs.stage[aiS] || 0) * 100) : 0;
  const scTop = state.timeline.design.ai.probs.screen ? Math.round((state.timeline.design.ai.probs.screen[aiSc] || 0) * 100) : 0;
  const aiLabel = `${(STAGES.find((x) => x.id === aiS) || {}).label || aiS} (${sTop}%) / ${SHORT_SCREEN_EN[aiSc] || aiSc} (${scTop}%)`;
  let note = `AI推論: ${aiLabel}`;
  if (state.stageOverride || state.screenOverride) {
    note += ` — 手動上書き中: ${(STAGES.find((x) => x.id === effS) || {}).label} / ${SHORT_SCREEN_EN[effSc]}`;
  }
  $('designNote').textContent = note;
}

function manualSelectStage(id) {
  if (!STAGES.some((s) => s.id === id)) return;
  state.stageOverride = id;
  state.screenOverride = STAGE_DEFAULT_SCREEN[id] || state.screenOverride;
  rebuildStage();
  syncStageScreenUI();
  updateRationaleUI();
  showToast(`ステージ: ${(STAGES.find((s) => s.id === id) || {}).jp} / 画面: ${SHORT_SCREEN_JP[state.screenOverride]}`);
}
function manualSelectScreen(id) {
  if (!SCREENS.some((s) => s.id === id)) return;
  state.screenOverride = id;
  rebuildStage();
  syncStageScreenUI();
  showToast(`LED画面: ${(SCREENS.find((s) => s.id === id) || {}).jp}`);
}

// ------------------------------------------------------------------ AI Director actions
function applyTimeline(timeline, opts = {}) {
  state.timeline = timeline;
  state.groove = opts.keepGroove && state.grooveManual ? state.groove : timeline.design.groove;
  if (!opts.keepGroove) state.grooveManual = false;
  if (opts.resetTime) { state.time = 0; state.beatAnchor = 0; }
  if (opts.resetOverrides) { state.stageOverride = null; state.screenOverride = null; state.sectionOverride = null; }
  applyPaletteUI(timeline.palette);
  buildTimelineBar();
  if (opts.rebuild !== false) rebuildStage();
  else updateDesignBadges();
  syncAllUI();
  updateRationaleUI();
}

function generateFromPrompt(rawPrompt) {
  const prompt = String(rawPrompt || '').trim() || DEFAULT_PROMPT;
  const analysis = analyzePrompt(prompt);
  state.prompt = prompt;
  $('promptInput').value = prompt;
  state.features = { ...analysis.features };
  state.featureSource = 'text';
  state.variation = 0;
  state.colorShiftCount = 0;
  state.stageOverride = null;
  state.screenOverride = null;
  state.sectionOverride = null;
  state.grooveManual = false;
  const durationSec = currentMediaDuration();
  const timeline = generateShow({ prompt, features: state.features, bpm: analysis.bpm, durationSec, variation: 0 });
  const keepTime = state.mode === 'youtube' || state.mode === 'local';
  applyTimeline(timeline, { resetTime: !keepTime, keepGroove: false });
  if (keepTime) state.time = clamp(state.time, 0, timeline.duration - 0.01);
  state.intensitySlider = 70; state.intensity = 1.05;
  $('intensityRange').value = '70';
  $('intensityVal').textContent = '70%';
  updateChipActive();
  const st = STAGES.find((s) => s.id === timeline.design.stage);
  const sc = SCREENS.find((s) => s.id === timeline.design.screen);
  showToast(`AI演出を生成: ${st.label} / ${sc.label} / ${timeline.design.groove.toUpperCase()} / ${timeline.bpm} BPM`, 'success');
}

function updateChipActive() {
  document.querySelectorAll('.chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.prompt === state.prompt || c.dataset.prompt === $('promptInput').value);
  });
}

function generateVariation() {
  if (!state.timeline) return;
  state.variation = (state.timeline.design.variation || 0) + 1;
  state.stageOverride = null;
  state.screenOverride = null;
  state.grooveManual = false;
  const durationSec = currentMediaDuration();
  const timeline = generateShow({
    prompt: state.prompt,
    features: state.features,
    bpm: state.timeline.bpm,
    durationSec,
    variation: state.variation,
  });
  applyTimeline(timeline, { keepTime: true, keepGroove: false });
  showToast(`別の解釈 #${state.variation} を生成: ${(STAGES.find((s) => s.id === timeline.design.stage) || {}).label} / ${SHORT_SCREEN_EN[timeline.design.screen]} / ${timeline.design.groove.toUpperCase()}`, 'success');
}

function onFeatureSlider(key, rawValue) {
  const v = Number(rawValue);
  if (key === 'bpm') {
    setBpm(v);
    state.features.bpm = clamp((state.timeline.bpm - 60) / 140, 0, 1);
    return;
  }
  const val = clamp(v / 100, 0.02, 1);
  state.features[key] = round3(val);
  state.featureSource = 'manual';
  const valEl = $('featVal_' + key);
  if (valEl) valEl.textContent = String(v);
  clearTimeout(reinferTimer);
  reinferTimer = setTimeout(() => reinferFromFeatures(), 170);
}

function reinferFromFeatures() {
  if (!state.timeline) return;
  const durationSec = currentMediaDuration();
  const timeline = generateShow({
    prompt: state.prompt,
    features: state.features,
    bpm: state.timeline.bpm,
    durationSec,
    variation: 0, // 手動特徴量変更は素直に再推論
  });
  state.variation = 0;
  applyTimeline(timeline, { keepTime: true, keepGroove: true });
}

// ------------------------------------------------------------------ timeline bar
function buildTimelineBar() {
  const segs = $('tlSegs');
  if (!segs || !state.timeline) return;
  segs.innerHTML = '';
  const tl = state.timeline;
  tl.sections.forEach((s) => {
    const el = document.createElement('div');
    el.className = 'tl-seg';
    const cols = Array.isArray(s.colors) && s.colors.length >= 3 ? s.colors : tl.palette.colors;
    el.style.flexGrow = String(Math.max(0.01, s.end - s.start));
    el.style.background = `linear-gradient(90deg, ${hexA(cols[0], 0.62)}, ${hexA(cols[1], 0.62)})`;
    el.dataset.type = s.type;
    const span = document.createElement('span');
    span.textContent = s.label.replace('FINAL ', '');
    el.appendChild(span);
    segs.appendChild(el);
  });
}

function timeFromPointer(e) {
  const bar = $('timelineBar');
  const rect = bar.getBoundingClientRect();
  const frac = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  return frac * state.timeline.duration;
}
function onTimelineDown(e) {
  e.preventDefault();
  try { $('timelineBar').setPointerCapture(e.pointerId); } catch {}
  state.dragging = true;
  state.dragTime = timeFromPointer(e);
  $('timelineBar').classList.add('dragging');
  if (state.mode !== 'youtube') state.time = state.dragTime;
}
function onTimelineMove(e) {
  if (!state.dragging) return;
  state.dragTime = timeFromPointer(e);
  if (state.mode !== 'youtube') state.time = state.dragTime;
}
function onTimelineUp() {
  if (!state.dragging) return;
  state.dragging = false;
  $('timelineBar').classList.remove('dragging');
  const t = state.dragTime != null ? state.dragTime : state.time;
  seekTo(t);
}

function seekTo(t) {
  if (!state.timeline) return;
  t = clamp(Number(t) || 0, 0, Math.max(0, state.timeline.duration - 0.001));
  state.time = t;
  if (state.mode === 'youtube' && state.yt.ready && state.yt.player) {
    try { state.yt.player.seekTo(t, true); } catch {}
  } else if (state.mode === 'local' && state.local.el) {
    try { state.local.el.currentTime = t; } catch {}
  }
}

// ------------------------------------------------------------------ rhythm controller
function setBpm(rawBpm, opts = {}) {
  if (!state.timeline) return;
  const bpm = clamp(Math.round(Number(rawBpm) || state.timeline.bpm), 40, 240);
  const oldDur = state.timeline.duration;
  const frac = oldDur > 0 ? state.time / oldDur : 0;
  const durationSec = currentMediaDuration();
  const next = retimeTimeline(state.timeline, bpm, durationSec);
  next.design.features.bpm = round3(clamp((bpm - 60) / 140, 0, 1));
  next.design.featuresNorm[0] = next.design.features.bpm;
  state.features.bpm = next.design.features.bpm;
  state.timeline = next;
  if (state.mode === 'demo') {
    state.time = clamp(frac * next.duration, 0, next.duration - 0.001);
    if (state.beatAnchor) state.beatAnchor = state.beatAnchor * (next.duration / oldDur);
  } else {
    state.time = clamp(state.time, 0, next.duration - 0.001);
  }
  applyTimeline(next, { keepGroove: true, rebuild: false });
  if (opts.fromTap) {
    const b = $('bpmInput');
    b.classList.remove('pulse');
    void b.offsetWidth;
    b.classList.add('pulse');
  }
}

function handleTap() {
  const now = performance.now();
  const taps = state.taps;
  if (taps.length && now - taps[taps.length - 1] > 2200) taps.length = 0;
  taps.push(now);
  if (taps.length > 8) taps.shift();
  $('tapCount').textContent = taps.length >= 2 ? `×${taps.length}` : '';
  // ごく軽い視覚フィードバック
  const b = $('btnTapTempo');
  b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse');
  // tap の瞬間に拍位相をリセット（offset考慮）
  state.beatAnchor = state.time - state.beatOffsetMs / 1000;
  if (taps.length >= 2) {
    const ints = [];
    for (let i = 1; i < taps.length; i++) ints.push(taps[i] - taps[i - 1]);
    // 直近4〜8タップ（最大7区間）の平均
    const use = ints.slice(-7);
    const avg = use.reduce((a, v) => a + v, 0) / use.length;
    const bpm = Math.round(60000 / avg);
    if (Number.isFinite(bpm) && bpm >= 40 && bpm <= 240) {
      setBpm(bpm, { fromTap: true });
      if (taps.length >= 4) showToast(`タップテンポ: ${bpm} BPM（直近${taps.length}タップ平均・拍位相リセット）`);
    }
  } else {
    showToast('TAPを続けてください（4回以上で安定）');
  }
}

function adjustBeatOffset(delta) {
  state.beatOffsetMs = clamp((state.beatOffsetMs || 0) + delta, -500, 500);
  $('offsetValue').textContent = `${state.beatOffsetMs >= 0 ? '+' : ''}${state.beatOffsetMs} ms`;
}
function resetBeat() {
  state.beatOffsetMs = 0;
  state.beatAnchor = state.time;
  $('offsetValue').textContent = '+0 ms';
  showToast('拍タイミングをリセット（オフセット0ms・現在位置で拍0）');
}

function selectGroove(id, manual) {
  if (!GROOVES.some((g) => g.id === id)) return;
  state.groove = id;
  if (manual) state.grooveManual = true;
  syncGrooveUI();
  if (manual) showToast(`グルーヴ: ${(GROOVES.find((g) => g.id === id) || {}).label}（${(GROOVES.find((g) => g.id === id) || {}).en}）`);
}

// ------------------------------------------------------------------ live arrange
function selectSectionOverride(id) {
  if (id === 'auto') {
    state.sectionOverride = null;
    syncSectionOverrideUI();
    showToast('展開: AUTO（タイムライン同期に戻る）');
    return;
  }
  if (!state.timeline.sections.some((s) => s.type === id)) {
    showToast('この展開は現在のタイムラインに存在しません', 'error');
    return;
  }
  state.sectionOverride = id;
  syncSectionOverrideUI();
  showToast(`展開を手動切替: ${id.toUpperCase()}`);
}

function applyColorShift() {
  if (!state.timeline) return;
  const delta = 47 + ((state.colorShiftCount * 29) % 83);
  state.colorShiftCount += 1;
  const pal = shiftPalette(state.timeline.palette, delta);
  state.timeline.palette = pal;
  state.timeline.design.paletteMeta = pal.meta;
  // セクション配色も再ローテーション
  const cols = pal.colors;
  state.timeline.sections.forEach((s, i) => {
    s.colors = cols.map((_, k) => cols[(k + i) % cols.length]);
  });
  applyPaletteUI(pal);
  buildTimelineBar();
  updateRationaleUI();
  showToast(`Color Shift: ${pal.name}`);
}

// ------------------------------------------------------------------ YouTube
function loadYoutubeScript() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) { done = true; ytApiPromise = null; reject(new Error('YouTube IFrame API の読み込みがタイムアウトしました')); }
    }, 12000);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      try { if (typeof prev === 'function') prev(); } catch {}
      if (!done) { done = true; clearTimeout(timer); resolve(window.YT); }
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    tag.onerror = () => {
      if (!done) { done = true; clearTimeout(timer); ytApiPromise = null; reject(new Error('YouTube IFrame API の読み込みに失敗しました')); }
    };
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

function setYtError(msg) { const el = $('ytError'); if (el) el.textContent = msg || ''; }
function updateYTStatus(msg) { const el = $('ytStatus'); if (el) el.textContent = msg; }
function showYtDock(show) { $('ytDock').classList.toggle('hidden', !show); }
function setYtCollapsed(collapsed) {
  const dock = $('ytDock');
  dock.classList.toggle('collapsed', collapsed);
  const btn = $('ytCollapseBtn');
  btn.textContent = collapsed ? '▸' : '▾';
  btn.setAttribute('aria-expanded', String(!collapsed));
}
function setLoadBtnBusy(busy) {
  const b = $('btnLoadYt');
  if (!b) return;
  b.disabled = !!busy;
  b.textContent = busy ? '読込中…' : '同期';
}

function onYTReady(ev) {
  const p = (ev && ev.target) || state.yt.player;
  state.yt.player = p;
  state.yt.ready = true;
  state.yt.playerEverReady = true;
  state.yt.error = null;
  refreshYTMetadata(true);
  updateYTStatus('準備完了 — 同期開始');
  updateModeBadge();
  try { if (state.yt.player && typeof state.yt.player.playVideo === 'function') state.yt.player.playVideo(); } catch {}
}

function refreshYTMetadata(force = false) {
  const p = state.yt.player;
  if (!p) return;
  let dur = 0, title = '';
  try { dur = Number(p.getDuration()) || 0; } catch {}
  try { const d = typeof p.getVideoData === 'function' ? p.getVideoData() : null; if (d && d.title) title = d.title; } catch {}
  if (title) $('ytTitle').textContent = title;
  if (dur > 4 && (force || Math.abs(dur - state.yt.duration) > 0.6)) {
    state.yt.duration = dur;
    const cur = state.timeline;
    if (Math.abs(cur.duration - dur) > 0.8) {
      // 動画尺に合わせてセクション境界を比例再計算（AI設計そのまま）
      state.timeline = retimeTimeline(cur, cur.bpm, dur);
      buildTimelineBar();
      updateRationaleUI();
    }
  }
}

function onYTStateChange(ev) {
  const s = ev && ev.data;
  state.yt.playerState = s;
  if (s === 1) {
    state.playing = true;
    updateYTStatus('再生中 — タイムコード同期');
    refreshYTMetadata();
  } else if (s === 2) {
    state.playing = false;
    updateYTStatus('一時停止');
  } else if (s === 3) {
    updateYTStatus('バッファ中…');
  } else if (s === 0) {
    state.playing = false;
    if (state.yt.loop) {
      updateYTStatus('終了 → リピート再生');
      showToast('YouTube動画をリピート再生', 'info');
      try { state.yt.player.seekTo(0, true); state.yt.player.playVideo(); } catch {}
    } else {
      updateYTStatus('終了');
    }
  } else if (s === 5) {
    state.playing = false;
    updateYTStatus('キュー済み — 再生待ち');
    refreshYTMetadata();
  } else if (s === -1) {
    updateYTStatus('待機中');
  }
  updatePlayIcon();
}

function onYTError(ev) {
  const code = ev && ev.data;
  const map = {
    2: '動画IDが無効です',
    5: 'HTML5プレイヤーで再生できません',
    100: '動画が見つかりません（非公開・削除済みの可能性）',
    101: 'この動画は埋め込み再生が許可されていません',
    150: 'この動画は埋め込み再生が許可されていません',
  };
  const msg = map[code] || `YouTubeプレイヤーエラー (${code})`;
  state.yt.error = msg;
  state.yt.ready = false;
  setYtError('YouTube: ' + msg);
  updateYTStatus('エラー: ' + msg);
  showToast('YouTube: ' + msg + ' — デモモードで継続します', 'error');
  state.mode = 'demo';
  state.playing = true;
  state.beatAnchor = 0;
  updateModeBadge();
  updatePlayIcon();
}

async function submitYouTubeUrl(raw) {
  const parsed = parseYouTubeUrl(raw);
  if (!parsed.ok) {
    setYtError(parsed.error);
    $('ytUrl').setAttribute('aria-invalid', 'true');
    showToast(parsed.error, 'error');
    return { ok: false, error: parsed.error };
  }
  $('ytUrl').removeAttribute('aria-invalid');
  const res = await attachYouTube(parsed.id);
  return { ...res, parsed };
}

async function attachYouTube(videoId) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(String(videoId))) return { ok: false, error: 'invalid id' };
  state.yt.error = null;
  setYtError('');
  showYtDock(true);
  setYtCollapsed(false);
  $('ytTitle').textContent = 'YouTube · ' + videoId;
  updateYTStatus('プレイヤー準備中…');
  setLoadBtnBusy(true);
  try {
    await loadYoutubeScript();
  } catch (err) {
    const msg = 'YouTube IFrame APIの読み込みに失敗しました（ネットワーク等をご確認ください）';
    setYtError(msg); updateYTStatus('読込失敗'); showToast(msg, 'error');
    setLoadBtnBusy(false); showYtDock(false);
    return { ok: false, error: msg };
  }
  if (state.local.el) { try { state.local.el.pause(); } catch {} }
  state.mode = 'youtube';
  state.yt.videoId = videoId;
  state.yt.ready = false;
  state.yt.playerState = -1;
  state.yt.duration = 0;
  state.yt.metaApplied = false;
  state.playing = false;
  state.beatAnchor = 0;
  state.audio.active = false;
  updateModeBadge(); updatePlayIcon();

  return await new Promise((resolve) => {
    let settled = false;
    const finish = (r) => { if (!settled) { settled = true; setLoadBtnBusy(false); resolve(r); } };
    try {
      if (state.yt.player && state.yt.playerEverReady && typeof state.yt.player.loadVideoById === 'function') {
        state.yt.ready = true;
        try { state.yt.player.loadVideoById(videoId); } catch {}
        refreshYTMetadata(true);
        finish({ ok: true, reused: true, videoId });
      } else {
        state.yt.player = new window.YT.Player('ytMount', {
          width: '100%',
          height: '100%',
          videoId,
          playerVars: { autoplay: 1, rel: 0, modestbranding: 1, playsinline: 1, enablejsapi: 1, origin: window.location.origin },
          events: {
            onReady: (ev) => { onYTReady(ev); finish({ ok: true, ready: true, videoId }); },
            onStateChange: (ev) => onYTStateChange(ev),
            onError: (ev) => { onYTError(ev); finish({ ok: false, error: state.yt.error }); },
          },
        });
      }
    } catch (err) {
      const msg = 'YouTubeプレイヤーの初期化に失敗しました: ' + (err.message || err);
      setYtError(msg); showToast(msg, 'error'); state.mode = 'demo'; state.playing = true; updateModeBadge(); updatePlayIcon();
      finish({ ok: false, error: msg });
    }
    setTimeout(() => finish({ ok: true, pending: true, videoId }), 6000);
  });
}

function enterDemoMode() {
  if (state.local.el) { try { state.local.el.pause(); } catch {} }
  if (state.yt.player && state.yt.ready) { try { state.yt.player.pauseVideo(); } catch {} }
  state.mode = 'demo';
  state.playing = true;
  state.beatAnchor = 0;
  state.audio.active = false;
  state.yt.ready = false;
  updateModeBadge();
  updatePlayIcon();
  updateYTStatus('待機中（デモモード）');
  // デモ用の尺（メディア尺ではなくバー基準）でAI演出を再生成
  const timeline = generateShow({
    prompt: state.prompt,
    features: state.features,
    bpm: state.timeline.bpm,
    durationSec: null,
    variation: state.variation,
  });
  applyTimeline(timeline, { resetTime: true, keepGroove: state.grooveManual });
  showToast('デモモード（内部時計）に切替');
}

// ------------------------------------------------------------------ local audio + FFT
async function setupLocalAudio(file) {
  if (!file) return { ok: false, error: 'no file' };
  const okType = /audio|mp3|wav|m4a|ogg|flac|aac/i.test((file.type || '') + ' ' + (file.name || ''));
  if (!okType) { showToast('音声ファイル（WAV / MP3など）を選択してください', 'error'); return { ok: false, error: 'unsupported type' }; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = state.local.ctx || new AC();
    if (ctx.state === 'suspended') { try { await ctx.resume(); } catch {} }
    if (state.yt.player && state.yt.ready) { try { state.yt.player.pauseVideo(); } catch {} }
    if (state.local.source) { try { state.local.source.disconnect(); } catch {} }
    if (state.local.el) { try { state.local.el.pause(); } catch {} }
    if (state.local.url) { try { URL.revokeObjectURL(state.local.url); } catch {} }
    const url = URL.createObjectURL(file);
    const el = new Audio(url);
    el.loop = true; el.preload = 'auto';
    const source = ctx.createMediaElementSource(el);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.78;
    analyser.minDecibels = -85;
    analyser.maxDecibels = -18;
    source.connect(analyser);
    analyser.connect(ctx.destination);
    const freq = new Uint8Array(analyser.frequencyBinCount);
    state.local = { ...state.local, ctx, el, source, analyser, freq, url, name: file.name, duration: 0, avgLow: 0.15, pulse: 0, smoothLow: 0, smoothMid: 0, smoothHigh: 0 };

    await new Promise((resolve) => {
      let done = false;
      const fin = () => { if (!done) { done = true; resolve(); } };
      el.addEventListener('loadedmetadata', fin, { once: true });
      el.addEventListener('error', fin, { once: true });
      setTimeout(fin, 2500);
    });
    state.local.duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;

    // 特徴量推定（FFT/簡易解析）
    let fftFeatures = null;
    try {
      const buf = await file.arrayBuffer();
      const audioBuf = await ctx.decodeAudioData(buf.slice(0));
      fftFeatures = estimateAudioFeatures(audioBuf);
      if (!state.local.duration) state.local.duration = Number(audioBuf.duration) || 0;
    } catch (err) {
      console.warn('[YT Stage Light] decodeAudioData failed:', err);
    }

    state.mode = 'local';
    state.playing = false;
    state.beatAnchor = 0;
    state.variation = 0;
    state.colorShiftCount = 0;
    state.stageOverride = null;
    state.screenOverride = null;
    state.sectionOverride = null;
    state.grooveManual = false;

    const features = { ...state.features };
    if (fftFeatures) {
      features.energy = fftFeatures.energy;
      features.brightness = fftFeatures.brightness;
      features.dramatic = fftFeatures.dramatic;
      state.featureSource = 'fft';
    }
    state.features = features;
    const bpm = state.timeline ? state.timeline.bpm : analyzePrompt(state.prompt).bpm;
    const tl = generateShow({ prompt: state.prompt, features, bpm, durationSec: state.local.duration || null, variation: 0 });
    state.time = 0;
    applyTimeline(tl, { resetTime: true, keepGroove: false });
    $('intensityRange').value = String(state.intensitySlider);
    $('intensityVal').textContent = `${state.intensitySlider}%`;
    $('localInfo').textContent = `${file.name} / ${fmtDur(state.local.duration)} / FFT特徴: energy ${Math.round(features.energy * 100)}・brightness ${Math.round(features.brightness * 100)}・dramatic ${Math.round(features.dramatic * 100)}` + (fftFeatures ? `（centroid ${Math.round(fftFeatures.centroidHz)}Hz）` : '');
    updateModeBadge();
    try { await ctx.resume(); await el.play(); state.playing = true; }
    catch (err) { showToast('音源を読み込みました。▶ ボタンで再生してください', 'info'); }
    updatePlayIcon();
    showToast('ローカル音源をFFT解析 — リアルタイムFFTリアクティブに切替', 'success');
    return { ok: true, features: { ...state.features }, duration: state.local.duration, fft: fftFeatures };
  } catch (err) {
    console.error('[YT Stage Light] local audio error', err);
    showToast('音声の読み込みに失敗しました: ' + (err.message || err), 'error');
    return { ok: false, error: String(err.message || err) };
  }
}

function estimateAudioFeatures(buf) {
  const chCount = buf.numberOfChannels;
  const sr = buf.sampleRate;
  const len = Math.min(buf.length, sr * 120);
  const data = new Float32Array(len);
  for (let c = 0; c < chCount; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < len; i++) data[i] += ch[i] / chCount;
  }
  const win = 1024;
  const hop = Math.max(win, Math.floor(len / 36));
  const rmsList = [], centroidList = [];
  const bins = [];
  for (let k = 0; k < 22; k++) {
    const f = 60 * Math.pow(10000 / 60, k / 21);
    bins.push({ f, w: (2 * Math.PI * f) / sr });
  }
  const hann = new Float32Array(win);
  for (let i = 0; i < win; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (win - 1));
  for (let s = 0; s + win < len; s += hop) {
    let sum = 0;
    for (let i = 0; i < win; i++) { const v = data[s + i]; sum += v * v; }
    const rms = Math.sqrt(sum / win);
    if (rms < 1e-5) continue;
    rmsList.push(rms);
    let num = 0, den = 0;
    for (const b of bins) {
      let re = 0, im = 0;
      for (let i = 0; i < win; i += 2) {
        const v = data[s + i] * hann[i];
        const ang = b.w * i;
        re += v * Math.cos(ang);
        im -= v * Math.sin(ang);
      }
      const mag = Math.sqrt(re * re + im * im);
      num += mag * b.f;
      den += mag;
    }
    centroidList.push(den > 1e-6 ? num / den : 0);
  }
  if (!rmsList.length) return { energy: 0.3, brightness: 0.4, dramatic: 0.3, centroidHz: 1000, rmsMean: 0, dynamicRange: 0 };
  const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const rmsMean = mean(rmsList), rmsMax = Math.max(...rmsList), rmsMin = Math.min(...rmsList);
  const centroid = mean(centroidList);
  const energy = clamp(rmsMean * 5.5, 0.12, 0.98);
  const brightness = clamp((centroid - 450) / (3200 - 450), 0.04, 0.98);
  const dyn = (rmsMax - rmsMin) / (rmsMax + 1e-6);
  const dramatic = clamp(0.18 + dyn * 0.72 + clamp((centroid - 800) / 4000, 0, 0.2), 0.08, 0.98);
  return {
    energy: round3(energy), brightness: round3(brightness), dramatic: round3(dramatic),
    centroidHz: Math.round(centroid * 10) / 10, rmsMean: Math.round(rmsMean * 10000) / 10000, dynamicRange: round3(dyn),
  };
}

function computeAudioRealtime(dt) {
  const loc = state.local;
  if (!loc.analyser || !loc.freq) return;
  loc.analyser.getByteFrequencyData(loc.freq);
  const f = loc.freq;
  const n = f.length;
  const avg = (i0, i1) => {
    let s = 0, cnt = 0;
    const a = Math.max(1, i0), b = Math.min(n, i1);
    for (let i = a; i < b; i++) { s += f[i]; cnt++; }
    return cnt ? s / cnt / 255 : 0;
  };
  const low = clamp(avg(1, 5) * 2.0, 0, 1.3);
  const mid = clamp(avg(5, 40) * 1.9, 0, 1.3);
  const high = clamp(avg(40, 140) * 2.6, 0, 1.3);
  const k = 1 - Math.exp(-dt * 16);
  loc.smoothLow += (low - loc.smoothLow) * k;
  loc.smoothMid += (mid - loc.smoothMid) * k;
  loc.smoothHigh += (high - loc.smoothHigh) * k;
  loc.avgLow += (low - loc.avgLow) * Math.min(1, dt * 1.2);
  loc.pulse *= Math.exp(-dt * 7.5);
  if (low > loc.avgLow * 1.28 + 0.06 && low > 0.2) loc.pulse = Math.min(1, 0.6 + low * 0.5);
  const level = clamp((loc.smoothLow * 1.1 + loc.smoothMid + loc.smoothHigh * 0.8) / 3, 0, 1.2);
  state.audio = {
    active: true,
    low: clamp(loc.smoothLow, 0, 1.2), mid: clamp(loc.smoothMid, 0, 1.2), high: clamp(loc.smoothHigh, 0, 1.2),
    level: clamp(level, 0, 1.2), pulse: clamp(loc.pulse, 0, 1),
  };
}

function updateFftMeters() {
  const a = state.audio;
  if (!a || !a.active) {
    if ($('fftLow')) { $('fftLow').style.width = '0%'; $('fftMid').style.width = '0%'; $('fftHigh').style.width = '0%'; }
    return;
  }
  const pct = (v) => `${Math.round(clamp(v, 0, 1.2) / 1.2 * 100)}%`;
  if ($('fftLow')) { $('fftLow').style.width = pct(a.low); $('fftMid').style.width = pct(a.mid); $('fftHigh').style.width = pct(a.high); }
}

// ------------------------------------------------------------------ JSON export / import
function buildExportBundle() {
  return {
    app: 'yt-stage-light',
    kind: 'arrangement',
    version: '1.0',
    exportedAt: new Date().toISOString(),
    note: 'timeline = AI演出タイムライン / arrangement = リズム・ライブアレンジ設定',
    timeline: state.timeline,
    arrangement: {
      prompt: state.prompt,
      features: { ...state.features },
      featureSource: state.featureSource,
      groove: state.groove,
      grooveManual: !!state.grooveManual,
      beatOffsetMs: state.beatOffsetMs,
      beatAnchor: state.beatAnchor,
      intensity: state.intensitySlider,
      cameraMode: state.autoCamera ? 'auto' : state.cameraMode,
      autoCamera: state.autoCamera,
      stageOverride: state.stageOverride,
      screenOverride: state.screenOverride,
      sectionOverride: state.sectionOverride,
      variation: state.variation,
      colorShiftCount: state.colorShiftCount,
    },
  };
}

function exportBundle() {
  const bundle = buildExportBundle();
  const data = JSON.stringify(bundle, null, 2);
  try {
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yt-stage-light-arrangement-${bundle.timeline.design.stage}-${bundle.timeline.bpm}bpm.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  } catch (err) { console.warn('download failed', err); }
  showToast('演出＋アレンジ設定をJSON書き出ししました', 'success');
  return data;
}

function importBundleString(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch (err) {
    showToast('JSONの解析に失敗しました', 'error');
    return { ok: false, error: 'parse' };
  }
  const res = validateTimeline(parsed);
  if (!res.ok) {
    showToast('JSON読み込みエラー: ' + (res.errors && res.errors[0] ? res.errors[0] : '形式が不正です'), 'error');
    return { ok: false, errors: res.errors };
  }
  const arr = res.arrangement || {};
  let timeline = res.timeline;
  const mediaDur = currentMediaDuration();
  if (mediaDur && state.mode !== 'demo') timeline = retimeTimeline(timeline, timeline.bpm, mediaDur);
  state.timeline = timeline;
  state.prompt = timeline.meta.theme;
  $('promptInput').value = state.prompt;
  state.features = arr.features && typeof arr.features === 'object' ? { ...arr.features } : { ...timeline.design.features };
  INPUT_NAMES.forEach((k) => { if (!Number.isFinite(Number(state.features[k]))) state.features[k] = timeline.design.features[k] ?? 0.5; });
  state.featureSource = arr.featureSource || 'manual';
  state.groove = GROOVES.some((g) => g.id === arr.groove) ? arr.groove : timeline.design.groove;
  state.grooveManual = !!arr.grooveManual || (!!arr.groove && arr.groove !== timeline.design.groove);
  state.beatOffsetMs = clamp(Number(arr.beatOffsetMs) || 0, -500, 500);
  state.beatAnchor = Number.isFinite(Number(arr.beatAnchor)) ? Number(arr.beatAnchor) : 0;
  state.intensitySlider = clamp(Number.isFinite(Number(arr.intensity)) ? Number(arr.intensity) : 70, 0, 100);
  state.intensity = 0.35 + (state.intensitySlider / 100) * 1.0;
  state.autoCamera = arr.autoCamera !== false;
  state.cameraMode = state.autoCamera ? 'auto' : (CAMERA_MODES.some((c) => c.id === arr.cameraMode && c.id !== 'auto') ? arr.cameraMode : 'arena');
  state.stageOverride = STAGES.some((s) => s.id === arr.stageOverride) ? arr.stageOverride : null;
  state.screenOverride = SCREENS.some((s) => s.id === arr.screenOverride) ? arr.screenOverride : null;
  state.sectionOverride = ['intro', 'verse', 'build', 'drop', 'bridge', 'outro'].includes(arr.sectionOverride) ? arr.sectionOverride : null;
  state.variation = timeline.design.variation || 0;
  state.colorShiftCount = Number(arr.colorShiftCount) || 0;
  state.triggers.blackout = false;
  state.time = state.mode === 'demo' ? 0 : clamp(state.time, 0, timeline.duration - 0.01);
  applyPaletteUI(timeline.palette);
  buildTimelineBar();
  rebuildStage();
  syncAllUI();
  updateRationaleUI();
  updateChipActive();
  updateModeBadge();
  showToast('演出＋アレンジ設定をJSONから復元しました', 'success');
  return { ok: true, errors: res.errors };
}

// ------------------------------------------------------------------ UI sync functions
function syncAllUI() {
  if (!state.timeline) return;
  $('bpmInput').value = String(state.timeline.bpm);
  $('offsetValue').textContent = `${state.beatOffsetMs >= 0 ? '+' : ''}${state.beatOffsetMs} ms`;
  $('intensityRange').value = String(state.intensitySlider);
  $('intensityVal').textContent = `${state.intensitySlider}%`;
  syncGrooveUI();
  syncCameraUI();
  syncStageScreenUI();
  syncSectionOverrideUI();
  syncTriggerButtons();
  syncFeatureSliders();
  updateDesignBadges();
  updatePlayIcon();
  updateChipActive();
  $('promptInput').value = state.prompt;
}

function syncGrooveUI() {
  document.querySelectorAll('.groove-btn').forEach((b) => b.classList.toggle('active', b.dataset.groove === state.groove));
}
function syncCameraUI() {
  document.querySelectorAll('.cam-btn').forEach((b) => {
    const active = state.autoCamera ? b.dataset.cam === 'auto' : b.dataset.cam === state.cameraMode;
    b.classList.toggle('active', active);
  });
  $('autoCamToggle').checked = !!state.autoCamera;
}
function syncSectionOverrideUI() {
  document.querySelectorAll('.sec-btn').forEach((b) => {
    b.classList.toggle('active', (state.sectionOverride || 'auto') === b.dataset.section);
  });
}
function syncTriggerButtons() {
  $('trigBlackout').classList.toggle('active', !!state.triggers.blackout);
  $('trigBlackout').setAttribute('aria-pressed', String(!!state.triggers.blackout));
}
function syncFeatureSliders() {
  if (!state.timeline) return;
  FEATURE_ORDER.forEach((k) => {
    const input = $('feat_' + k);
    const val = $('featVal_' + k);
    if (!input) return;
    if (k === 'bpm') {
      input.value = String(state.timeline.bpm);
      if (val) val.textContent = String(state.timeline.bpm);
    } else {
      const v = Math.round(clamp(Number(state.features[k]) || 0, 0, 1) * 100);
      input.value = String(v);
      if (val) val.textContent = String(v);
    }
  });
  const tag = $('aiModelTag');
  if (tag) tag.textContent = `MLP ${STAGE_AI_WEIGHTS.arch.layers.join('-')} · ${MODEL_VERSION}` + ` · 入力: ${state.featureSource === 'fft' ? 'FFT特徴' : state.featureSource === 'manual' ? '手動スライダー' : 'テキスト解析'}`;
}
function updateRationaleUI() {
  if (!state.timeline) return;
  syncFeatureSliders();
  const d = state.timeline.design;
  const probs = d.ai.probs || {};
  const groups = [
    { key: 'stage', label: 'STAGE', classes: STAGES.map((s) => [s.id, s.label]) },
    { key: 'screen', label: 'SCREEN', classes: SCREENS.map((s) => [s.id, SHORT_SCREEN_EN[s.id]]) },
    { key: 'groove', label: 'GROOVE', classes: GROOVES.map((g) => [g.id, g.en]) },
  ];
  const wrap = $('aiProbs');
  let html = '';
  for (const g of groups) {
    const pg = probs[g.key] || {};
    html += `<div class="prob-group" data-group="${g.key}"><div class="prob-group-title">${g.label} 確率</div>`;
    g.classes.forEach(([id, label]) => {
      const p = clamp(Number(pg[id]) || 0, 0, 1);
      const isTop = (d.top && d.top[g.key] === id);
      html += `<div class="prob-row${isTop ? ' top' : ''}" data-group="${g.key}" data-class="${id}"><span class="prob-name">${label}</span><div class="prob-track"><div class="prob-fill" style="width:${(p * 100).toFixed(0)}%"></div></div><span class="prob-pct">${(p * 100).toFixed(0)}%</span></div>`;
    });
    html += '</div>';
  }
  wrap.innerHTML = html;
  const rig = state.effectiveRig || d.ai.rig || d.ai.continuous;
  const cont = d.ai.continuous;
  const rigEl = $('rigSummary');
  if (rigEl && rig) {
    const items = [
      ['ヘッド数', `${rig.headCount} 基`],
      ['配置幅', `${rig.spreadWidth.toFixed(1)} m`],
      ['リグ高さ', `${rig.rigHeight.toFixed(1)} m`],
      ['円弧半径', `${rig.arcRadius.toFixed(1)} m`],
      ['仰角', `${Math.round(rig.elevation)}°`],
      ['レーザー', `${rig.laserRays} 本`],
      ['ストロボ密度', rig.strobeDensity.toFixed(2)],
      ['ブラインダー', `${rig.blinderCount} 基`],
      ['LEDサイズ', `${rig.ledWidth.toFixed(1)} m`],
      ['LED曲率', rig.ledCurvature.toFixed(2)],
      ['フォグ濃度', rig.fogDensity.toFixed(4)],
      ['ペンライト振幅', rig.penlightAmp.toFixed(2)],
      ['H', `${Math.round(cont.hue)}°`],
      ['S', `${Math.round(cont.saturation * 100)}%`],
      ['C', cont.contrast.toFixed(2)],
    ];
    rigEl.innerHTML = `<div class="rig-title">AIが生成した照明・リグ配置（実効値）</div><div class="rig-grid">${items.map(([k, v]) => `<div class="rig-item"><span class="rig-k">${k}</span><span class="rig-v">${v}</span></div>`).join('')}</div>`;
  }
}

function updateModeBadge() {
  updateDesignBadges();
}

function updatePlayIcon() {
  const icon = $('playIcon');
  const btn = $('btnPlay');
  if (!icon || !btn) return;
  icon.textContent = state.playing ? '❚❚' : '▶';
  btn.setAttribute('aria-label', state.playing ? '一時停止' : '再生');
  btn.classList.toggle('playing', !!state.playing);
}

async function togglePlay() {
  if (state.mode === 'youtube') {
    if (!state.yt.player || !state.yt.ready) { showToast('先にYouTube URLを同期してください', 'info'); return; }
    try {
      if (state.yt.playerState === 1) state.yt.player.pauseVideo();
      else state.yt.player.playVideo();
    } catch (err) { showToast('YouTubeプレイヤーを操作できませんでした', 'error'); }
    return;
  }
  if (state.mode === 'local') {
    const el = state.local.el;
    if (!el) return;
    if (el.paused) {
      try { await state.local.ctx.resume(); await el.play(); state.playing = true; } catch (err) { showToast('音源を再生できませんでした', 'error'); }
    } else { el.pause(); state.playing = false; }
    updatePlayIcon();
    return;
  }
  state.playing = !state.playing;
  updatePlayIcon();
}

// ------------------------------------------------------------------ UI hide / panel / camera
function setUIHidden(hidden) {
  state.uiHidden = !!hidden;
  document.body.classList.toggle('ui-hidden', state.uiHidden);
  $('btnHideUI').setAttribute('aria-pressed', String(state.uiHidden));
  if (state.uiHidden) closePanel(true);
}
function togglePanel(force) {
  const panel = $('panel');
  const open = force != null ? !!force : !panel.classList.contains('open');
  panel.classList.toggle('open', open);
  $('btnPanelToggle').setAttribute('aria-expanded', String(open));
  $('btnPanelToggle').textContent = open ? '閉じる' : 'AI演出';
}
function closePanel(silent) {
  const panel = $('panel');
  if (panel && panel.classList.contains('open')) {
    panel.classList.remove('open');
    $('btnPanelToggle').setAttribute('aria-expanded', 'false');
    $('btnPanelToggle').textContent = 'AI演出';
  }
}
function selectCamera(id) {
  if (!CAMERA_MODES.some((c) => c.id === id)) return;
  if (id === 'auto') { state.autoCamera = true; state.cameraMode = 'auto'; }
  else { state.autoCamera = false; state.cameraMode = id; }
  syncCameraUI();
  const cm = CAMERA_MODES.find((c) => c.id === id);
  showToast(`カメラ: ${cm.en} / ${cm.jp}`);
}

function onKeyDown(e) {
  const tag = (e.target && e.target.tagName ? e.target.tagName : '').toUpperCase();
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable);
  if (typing) { if (e.key === 'Escape') e.target.blur(); return; }
  if (tag === 'BUTTON') { /* let native button keys work */ }
  if (e.code === 'Space' && tag !== 'BUTTON') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'h' || e.key === 'H') { e.preventDefault(); setUIHidden(!state.uiHidden); }
  else if (e.key === 'Escape') { setUIHidden(false); closePanel(); }
  else if (e.key >= '1' && e.key <= '5') { const cm = CAMERA_MODES[Number(e.key) - 1]; if (cm) selectCamera(cm.id); }
  else if (e.key === 'ArrowLeft') { seekTo(state.time - 5); }
  else if (e.key === 'ArrowRight') { seekTo(state.time + 5); }
  else if (e.key === 't' || e.key === 'T') { handleTap(); }
}

// ------------------------------------------------------------------ frame loop
let lastNow = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!stage || !state.timeline) return;
  const dt = Math.min(0.06, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  const realTime = now / 1000;
  const tl = state.timeline;

  // ---------- clock / media sync
  if (state.dragging) {
    // visual preview handled below via displayTime
  } else if (state.mode === 'youtube') {
    if (state.yt.ready && state.yt.player) {
      let ct = NaN;
      try { ct = Number(state.yt.player.getCurrentTime()); } catch {}
      if (Number.isFinite(ct) && ct >= 0) state.time = ct;
      state.playing = state.yt.playerState === 1;
      if (now - state.yt.lastMetaCheck > 800) {
        state.yt.lastMetaCheck = now;
        refreshYTMetadata();
      }
    }
  } else if (state.mode === 'local') {
    const el = state.local.el;
    if (el) {
      state.time = el.currentTime || 0;
      state.playing = !el.paused && !el.ended;
      computeAudioRealtime(dt);
    }
  } else {
    state.audio.active = false;
    if (state.playing) {
      state.time += dt;
      const dur = tl.duration || 1;
      if (state.time >= dur) state.time = state.time % dur;
    }
  }

  const displayTime = state.dragging ? state.dragTime : state.time;
  const view = getSectionAt(tl, clamp(displayTime, 0, tl.duration));
  let visualSection = view.section, visualIndex = view.index, overrideActive = false;
  if (state.sectionOverride) {
    const os = tl.sections.find((s) => s.type === state.sectionOverride);
    if (os) { visualSection = os; visualIndex = os.index; overrideActive = true; }
    else { state.sectionOverride = null; }
  }
  state.currentView = { ...view, section: visualSection, index: visualIndex, overrideActive };

  // ---------- groove clock
  const groove = state.groove || tl.design.groove || 'standard';
  const clock = computeGrooveClock(displayTime, tl.bpm, groove, state.beatOffsetMs, state.beatAnchor);

  // ---------- triggers
  const trig = state.triggers;
  const blinderRemain = Math.max(0, trig.blinderUntil - realTime) + (trig.blinderHold ? 1 : 0);
  const triggers = {
    blackout: trig.blackout,
    strobe: trig.strobeHold || realTime < trig.strobeUntil,
    laser: trig.laserHold || realTime < trig.laserUntil,
    blinder: trig.blinderHold || realTime < trig.blinderUntil,
    blinderAmount: clamp(blinderRemain / 0.85, 0, 1),
  };

  const camMode = state.autoCamera ? 'auto' : state.cameraMode;
  if (!stage.contextLost) {
    stage.update(dt, {
      time: displayTime,
      bpm: tl.bpm,
      section: visualSection,
      sectionIndex: visualIndex,
      sectionProgress: view.progress,
      sectionElapsed: view.localTime,
      beat: clock.beat,
      beatPhase: clock.beatPhase,
      barPhase: clock.barPhase,
      pulse: clock.pulse,
      subPulse: clock.subPulse,
      groove,
      intensity: state.intensity,
      palette: tl.palette,
      audio: state.audio,
      triggers,
      cameraMode: camMode,
      realTime,
      theme: tl.meta.theme || state.prompt,
      viewYaw: (!state.isMobile && !state.uiHidden) ? 0.14 : 0,
    });
    stage.render();
  }

  // ---------- DOM overlays
  const flashEl = $('flash');
  if (flashEl) flashEl.style.opacity = String(Math.min(0.26, stage.flashValue * 0.13).toFixed(3));
  const pct = tl.duration > 0 ? (displayTime / tl.duration) * 100 : 0;
  const ph = $('playhead');
  if (ph) ph.style.left = `${clamp(pct, 0, 100).toFixed(3)}%`;
  const beatDot = document.querySelector('.beat-dot');
  if (beatDot) {
    const p = clamp(clock.pulse, 0, 1);
    beatDot.style.opacity = String(0.35 + 0.65 * p);
    beatDot.style.transform = `scale(${(0.8 + 0.8 * p).toFixed(2)})`;
    if (beatDot.dataset.currentGroove !== groove) {
      beatDot.dataset.currentGroove = groove;
      beatDot.title = groove;
    }
  }
  if (now - lastHud > 110) {
    lastHud = now;
    updateHud(view, visualSection, overrideActive, clock, displayTime);
    updateFftMeters();
  }
}

function updateHud(view, visualSection, overrideActive, clock, displayTime) {
  const tl = state.timeline;
  if (!tl) return;
  const secBadge = $('sectionBadge');
  if (secBadge) secBadge.textContent = visualSection.label + (overrideActive ? ' · MANUAL' : '');
  const secNow = $('sectionNow');
  if (secNow) secNow.textContent = `${visualSection.label} · ${visualSection.jp || ''}`;
  const ov = $('overrideNow');
  if (ov) {
    ov.classList.toggle('hidden', !overrideActive);
    if (overrideActive) ov.textContent = `MANUAL: ${visualSection.label}`;
  }
  const timeNow = $('timeNow');
  if (timeNow) timeNow.textContent = `${formatTime(displayTime)} / ${formatTime(tl.duration)}`;
  const bpmText = $('bpmText');
  if (bpmText) bpmText.textContent = `${tl.bpm} BPM`;
  const bar = $('timelineBar');
  if (bar) bar.setAttribute('aria-valuenow', String(Math.round(displayTime)));
  if (displayTime > state.time + 0.5 || displayTime < state.time - 0.5) {
    // dragging preview handled elsewhere
  }
}

// ------------------------------------------------------------------ resize & init
function resize() {
  if (!stage) return;
  const w = window.innerWidth, h = window.innerHeight;
  stage.resize(w, h);
  state.isMobile = w <= 760;
  if ($('panel')) {
    // desktop always shows the panel via CSS; mobile uses bottom-sheet toggle
  }
}

async function init() {
  state.isMobile = window.innerWidth <= 760;
  buildStaticUI();
  $('ytUrl').value = SAMPLE_YT_URL;
  $('promptInput').value = DEFAULT_PROMPT;

  const loaded = await loadThree();
  const THREE = loaded.THREE;
  threeSource = loaded.source;
  canvas = $('stage');
  stage = new ArenaStage(THREE, canvas, {
    isMobile: state.isMobile,
    penlightCount: state.isMobile ? 420 : 700,
    onContextLost: (kind) => {
      if (kind === 'lost') showToast('WebGLコンテキストが失われました — 復旧を待機します', 'error');
      else showToast('WebGL復旧 — 描画を再開しました');
    },
  });
  window.addEventListener('resize', resize);
  resize();

  // initial AI show from DEFAULT_PROMPT (星街すいせい×TAKU INOUE系 ブラス＆ストリングス・ポップ)
  const analysis = analyzePrompt(DEFAULT_PROMPT);
  state.prompt = DEFAULT_PROMPT;
  state.features = { ...analysis.features };
  state.featureSource = 'text';
  state.intensitySlider = 70;
  state.intensity = 1.05;
  state.grooveManual = false;
  const timeline = generateShow({ prompt: DEFAULT_PROMPT, features: state.features, bpm: analysis.bpm, durationSec: null, variation: 0 });
  state.features.bpm = timeline.design.features.bpm;
  state.timeline = timeline;
  state.groove = timeline.design.groove;
  state.variation = 0;
  applyPaletteUI(timeline.palette);
  buildTimelineBar();
  rebuildStage();
  syncAllUI();
  updateRationaleUI();
  updateModeBadge();
  updatePlayIcon();
  state.ready = true;
  lastNow = performance.now();

  // public API for verification & debugging
  window.__ytStage = buildAPI(THREE);
  requestAnimationFrame(frame);
}

function getSnapshot() {
  const tl = state.timeline;
  const v = state.currentView;
  return {
    mode: state.mode, playing: state.playing, time: state.time, duration: tl ? tl.duration : 0,
    bpm: tl ? tl.bpm : 0, groove: state.groove, grooveManual: state.grooveManual,
    beatOffsetMs: state.beatOffsetMs, beatAnchor: state.beatAnchor,
    intensitySlider: state.intensitySlider, intensity: state.intensity,
    cameraMode: state.cameraMode, autoCamera: state.autoCamera,
    effectiveCamera: stage ? stage.effectiveCamera : null,
    stageId: stage ? stage.stageId : null, screenId: stage ? stage.screenId : null,
    stageOverride: state.stageOverride, screenOverride: state.screenOverride,
    sectionOverride: state.sectionOverride,
    sectionType: v ? v.section.type : null, sectionLabel: v ? v.section.label : null,
    overrideActive: v ? !!v.overrideActive : false,
    fixtures: stage ? stage.fixtures.length : 0,
    laserRays: stage ? stage.lasers.reduce((a, e) => a + e.rays, 0) : 0,
    laserAmount: stage ? stage.laserAmount : 0,
    strobeAmount: stage ? stage.strobeAmount : 0,
    flash: stage ? stage.flashValue : 0,
    penlights: stage ? stage.penlightCount : 0,
    blinders: stage ? stage.strobeSprites.length : 0,
    blackout: !!state.triggers.blackout,
    rigBuilds: stage ? stage.buildCount : 0,
    params: stage ? { ...stage.params } : null,
    effectiveRig: state.effectiveRig ? { ...state.effectiveRig } : null,
    webgl: stage ? {
      contextLost: stage.contextLost,
      lostCount: stage.contextLostCount,
      memory: { ...stage.renderer.info.memory },
      render: { ...stage.renderer.info.render },
    } : null,
    design: tl ? tl.design : null,
    palette: tl ? tl.palette : null,
    features: { ...state.features },
    featureSource: state.featureSource,
    audioActive: !!state.audio.active,
    audio: { ...state.audio },
    yt: { ready: state.yt.ready, state: state.yt.playerState, duration: state.yt.duration, videoId: state.yt.videoId, error: state.yt.error },
    local: { name: state.local.name, duration: state.local.duration },
    variation: state.variation,
    colorShiftCount: state.colorShiftCount,
    uiHidden: state.uiHidden,
    featuresNorm: featuresNormFromState(),
    timeline: tl,
  };
}

function buildAPI(THREE) {
  return {
    get ready() { return state.ready; },
    get state() { return state; },
    get stage() { return stage; },
    get timeline() { return state.timeline; },
    THREE,
    get threeRevision() { return THREE.REVISION; },
    get threeSource() { return threeSource; },
    parseYouTubeUrl, analyzePrompt, generateShow, retimeTimeline, validateTimeline, getSectionAt, computeGrooveClock, inferStageAI, runStageAI30, adaptRigParams, shiftPalette, formatTime,
    CHIPS, STAGES, SCREENS, GROOVES, DEFAULT_PROMPT, SAMPLE_YT_URL, SAMPLE_YT_ID, SAMPLE_PIAPRO_URL,
    getSnapshot, seek: seekTo, setBpm, handleTap, applyColorShift, togglePlay, setUIHidden,
    buildExportBundle, exportBundle, importBundleString,
    getTimelineJSON: () => JSON.stringify(state.timeline, null, 2),
    rebuildStage, enterDemoMode, submitYouTubeUrl, attachYouTube, setupLocalAudio,
    selectGroove, selectSectionOverride, selectCamera, generateFromPrompt, generateVariation, resetBeat, adjustBeatOffset,
    estimateAudioFeatures,
    getStageMemory: () => (stage ? { ...stage.renderer.info.memory } : null),
  };
}

init().catch((err) => {
  console.error('[YT Stage Light] init failed', err);
  const el = $('toast');
  if (el) { el.textContent = '初期化に失敗しました: ' + (err && err.message ? err.message : err); el.classList.add('show'); }
});
