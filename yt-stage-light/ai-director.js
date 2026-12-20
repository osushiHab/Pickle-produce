// ai-director.js — YT Stage Light · AI Lighting Director
// ---------------------------------------------------------------------------
// 1) 楽曲特徴量（テキスト解析 / ローカル音声FFT特徴 / 手動スライダー）→ 8次元ベクトル
// 2) 自前の軽量ニューラルモデル（2隠れ層MLP・stage_ai_weights.js）をゼロ依存JS順伝播
//    → ステージ/リグ/画面形状/グルーヴ確率 + 連続パラメータ15個
// 3) 推論結果から配色・セクション構成・タイムラインJSONを生成
//
// 注意（正直な開示）:
//   MLPは「ルールベース設計（teacher）から作った合成教師データ」で学習しています。
//   実在楽曲のラベル学習モデルではありません。

import { STAGE_AI_WEIGHTS } from './stage_ai_weights.js';

export const DIRECTOR_VERSION = '1.0.0';
export const MODEL_NAME = STAGE_AI_WEIGHTS.name;
export const MODEL_VERSION = STAGE_AI_WEIGHTS.version;

export const INPUT_NAMES = STAGE_AI_WEIGHTS.inputNames;
export const INPUT_LABELS_JP = {
  bpm: 'BPM',
  energy: 'energy',
  brightness: 'brightness',
  rock: 'rock',
  electronic: 'electronic',
  acoustic: 'acoustic',
  pop: 'pop',
  dramatic: 'dramatic',
};
export const CONTINUOUS_META = STAGE_AI_WEIGHTS.continuous;
export const CLASS_GROUPS = STAGE_AI_WEIGHTS.classGroups;

export const STAGES = [
  { id: 'arena', label: 'ARENA', jp: 'ドーム/アリーナ', desc: '湾曲トラス・中央花道・大型LED・ムービングヘッド多数' },
  { id: 'club', label: 'CLUB', jp: 'ライブハウス/クラブ', desc: '低い天井・サイドタワー密配置・ストロボ強化・近距離フロア' },
  { id: 'festival', label: 'FESTIVAL', jp: '野外フェス', desc: 'ワイドアーチトラス・遠距離レーザー・夜空グラデーション' },
  { id: 'theater', label: 'THEATER', jp: 'アコースティック/劇場', desc: '温色フレネル・吊り下げアンビエント・深紅と木質' },
  { id: 'cyber', label: 'CYBER', jp: 'サイバーキューブ', desc: '発光LEDフレーム・ネオングリッド床・幾何学レーザー' },
];
export const SCREENS = [
  { id: 'curved_wide', label: 'CURVED WIDE', jp: 'ワイド湾曲パノラマ', desc: 'ドーム/アリーナ向け' },
  { id: 'triptych', label: 'TRIPTYCH', jp: '3分割マルチパネル', desc: 'ライブハウス/ロック向け' },
  { id: 'ring_halo', label: 'RING HALO', jp: '巨大円形ハローリング＋中央LED', desc: 'サイバー/EDM/ポップ向け' },
  { id: 'arch_wings', label: 'ARCH WINGS', jp: '中央メイン＋左右ウイング翼型', desc: '野外フェス向け' },
  { id: 'framed_proscenium', label: 'FRAMED PROSCENIUM', jp: '額縁型ソフトスクリーン', desc: 'アコースティック/劇場向け' },
  { id: 'floating_diamonds', label: 'FLOATING DIAMONDS', jp: '立体ダイヤ/ひし形マルチ', desc: 'エレクトロ/サイバー向け' },
];
export const GROOVES = [
  { id: 'standard', label: '4つ打ち', en: 'Standard', desc: '毎拍ドンと光る王道グルーヴ' },
  { id: 'half', label: 'ハーフタイム', en: 'Half-Time', desc: '2拍分を1拍に感じる重低音グルーヴ' },
  { id: 'double', label: '倍速', en: 'Double-Time', desc: '2倍の密度で明滅・揺れが高速化' },
  { id: 'swing', label: 'スウィング', en: 'Swing', desc: '2:1の跳ねたリズムで揺れる' },
];

export const DEFAULT_PROMPT = '華やかで疾走感のあるブラス＆ストリングス系ポップ・メジャーデビュー曲（星街すいせい×TAKU INOUE系）';

export const CHIPS = [
  { label: '星街系ブラス×ストリングス', prompt: DEFAULT_PROMPT },
  { label: 'エモいバラード', prompt: 'エモいバラード・切ないピアノとストリングス' },
  { label: 'ロックフェス', prompt: '爆音のロックフェス・疾走ギターと熱狂の観客' },
  { label: 'サイバーネオン', prompt: 'サイバーネオンのダークなエレクトロ・近未来クラブ' },
  { label: '疾走感エレクトロ', prompt: '疾走感のあるエレクトロ・アップテンポEDM' },
  { label: '王道アイドル', prompt: 'キラキラ王道アイドル・かわいいキャッチーなポップ' },
  { label: 'アコースティック', prompt: '穏やかなアコースティックライブ・生演奏の劇場バラード' },
  { label: 'ライブハウスロック', prompt: '小箱のライブハウスで聴く熱いバンドロック（暗めの照明）' },
  { label: 'ダーク・ダブステップ', prompt: 'ダークで重低音のダブステップ・不穏なベースミュージック' },
  { label: 'EDMポップ', prompt: '華やかなEDMポップ・シンセとキャッチーなサビ' },
];

// ------------------------------------------------------------------ math helpers
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clamp01 = (v) => clamp(v, 0, 1);
const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sigmoid(v) {
  if (v >= 0) {
    const e = Math.exp(-v);
    return 1 / (1 + e);
  }
  const e = Math.exp(v);
  return e / (1 + e);
}
function softmax(arr) {
  let m = -Infinity;
  for (let i = 0; i < arr.length; i++) if (arr[i] > m) m = arr[i];
  let s = 0;
  const ex = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    ex[i] = Math.exp(arr[i] - m);
    s += ex[i];
  }
  for (let i = 0; i < arr.length; i++) ex[i] /= s;
  return ex;
}

// ------------------------------------------------------------------ MLP forward pass (pure JS, zero libs)
export function featuresToArray(f) {
  if (Array.isArray(f)) return f.map((v) => clamp01(Number(v) || 0));
  return INPUT_NAMES.map((k) => clamp01(Number(f[k]) || 0));
}

/** Returns the raw 30-dim network output (15 sigmoid continuous + softmax probs). */
export function runStageAI30(features) {
  const inp = featuresToArray(features);
  const layers = STAGE_AI_WEIGHTS.weights;
  let a = inp;
  for (let l = 0; l < layers.length; l++) {
    const mat = layers[l].W;
    const bias = layers[l].b;
    const inDim = mat.length;
    const outDim = mat[0].length;
    const z = new Array(outDim);
    for (let j = 0; j < outDim; j++) {
      let sum = bias[j];
      for (let i = 0; i < inDim; i++) sum += a[i] * mat[i][j];
      z[j] = sum;
    }
    if (l < layers.length - 1) {
      for (let j = 0; j < outDim; j++) z[j] = Math.tanh(z[j]);
      a = z;
    } else {
      // output layer: continuous sigmoid + group softmax
      const out = new Array(outDim);
      const nCont = CONTINUOUS_META.length;
      for (let j = 0; j < nCont; j++) out[j] = sigmoid(z[j]);
      let idx = nCont;
      for (const g of CLASS_GROUPS) {
        const n = g.classes.length;
        const probs = softmax(z.slice(idx, idx + n));
        for (let k = 0; k < n; k++) out[idx + k] = probs[k];
        idx += n;
      }
      a = out;
    }
  }
  return a;
}

export function decodeAIOutputs(raw30) {
  const continuousNorm = raw30.slice(0, CONTINUOUS_META.length);
  const continuous = {};
  CONTINUOUS_META.forEach((m, i) => {
    let v = m.min + continuousNorm[i] * (m.max - m.min);
    if (m.int) v = Math.round(v);
    continuous[m.key] = round(v, 4);
  });
  const probs = {};
  let idx = CONTINUOUS_META.length;
  let top = {};
  for (const g of CLASS_GROUPS) {
    const n = g.classes.length;
    const slice = raw30.slice(idx, idx + n);
    idx += n;
    const obj = {};
    g.classes.forEach((c, i) => (obj[c] = round(slice[i], 6)));
    probs[g.key] = obj;
    let best = g.classes[0], bestP = -1;
    g.classes.forEach((c, i) => {
      if (slice[i] > bestP) {
        bestP = slice[i];
        best = c;
      }
    });
    top[g.key] = best;
  }
  return { continuousNorm, continuous, probs, top };
}

export function inferStageAI(features) {
  const raw = runStageAI30(features);
  const dec = decodeAIOutputs(raw);
  return { ...dec, raw };
}

// ------------------------------------------------------------------ text -> features
const LEXICON = {
  energy: [
    ['疾走', 0.26], ['激しい', 0.24], ['爆音', 0.22], ['アップテンポ', 0.22], ['ハイテンション', 0.2],
    ['フェス', 0.14], ['ドロップ', 0.14], ['全力', 0.12], ['パワフル', 0.18], ['ダンス', 0.14],
    ['fast', 0.2], ['energetic', 0.2], ['dance', 0.14], ['ロック', 0.14], ['サビ', 0.08],
    ['静か', -0.24], ['しっとり', -0.26], ['穏やか', -0.24], ['バラード', -0.2], ['アコースティック', -0.18],
    ['優しい', -0.18], ['slow', -0.2], ['chill', -0.18], ['劇場', -0.12],
  ],
  brightness: [
    ['明るい', 0.2], ['キラキラ', 0.22], ['華やか', 0.22], ['眩しい', 0.16], ['ポップ', 0.1],
    ['キュート', 0.14], ['かわいい', 0.14], ['可愛い', 0.14], ['夏', 0.12], ['晴れ', 0.1],
    ['ブラス', 0.08], ['ストリングス', 0.05], ['きらめき', 0.16], ['pop', 0.12], ['bright', 0.2],
    ['ダーク', -0.28], ['暗い', -0.26], ['暗め', -0.2], ['夜', -0.14], ['サイバー', -0.12], ['不穏', -0.22],
    ['重低音', -0.2], ['dark', -0.28], ['night', -0.14], ['深紅', -0.1], ['ライブハウス', -0.14], ['小箱', -0.12], ['garage', -0.12],
  ],
  rock: [
    ['ロック', 0.55], ['rock', 0.55], ['バンド', 0.4], ['ギター', 0.28], ['ドラム', 0.16],
    ['パンク', 0.45], ['メタル', 0.5], ['metal', 0.5], ['ラウド', 0.35], ['熱狂', 0.22],
    ['ライブハウス', 0.32], ['小箱', 0.25], ['garage', 0.3],
  ],
  electronic: [
    ['エレクトロ', 0.55], ['electro', 0.55], ['edm', 0.6], ['テクノ', 0.5], ['techno', 0.5],
    ['トランス', 0.5], ['サイバー', 0.5], ['cyber', 0.5], ['ネオン', 0.35], ['シンセ', 0.35],
    ['クラブ', 0.42], ['club', 0.42], ['ダンス', 0.24], ['ハウス', 0.35], ['ダブステップ', 0.65],
    ['dubstep', 0.65], ['重低音', 0.38], ['ベースミュージック', 0.48], ['デジタル', 0.3],
    ['電脳', 0.45], ['近未来', 0.32], ['future', 0.3], ['シンセサイザー', 0.4], ['ベース', 0.2],
  ],
  acoustic: [
    ['アコースティック', 0.6], ['acoustic', 0.6], ['ピアノ', 0.36], ['弦', 0.28], ['ストリングス', 0.22],
    ['オーケストラ', 0.45], ['バラード', 0.3], ['生演奏', 0.5], ['ジャズ', 0.35], ['劇場', 0.35],
    ['ブラス', 0.22], ['ホーン', 0.22], ['フルート', 0.2], ['クラシック', 0.45], ['弾き語り', 0.5],
    ['木吉他', 0.3], ['しっとり', 0.3], ['穏やか', 0.25], ['癒し', 0.3],
  ],
  pop: [
    ['ポップ', 0.3], ['pop', 0.3], ['アイドル', 0.45], ['idol', 0.45], ['キャッチー', 0.3],
    ['王道', 0.25], ['メジャー', 0.18], ['メジャーデビュー', 0.12], ['歌もの', 0.25], ['アニソン', 0.3],
    ['ボカロ', 0.25], ['かわいい', 0.2], ['可愛い', 0.2], ['キュート', 0.2], ['キラキラ', 0.12],
    ['華やか', 0.14], ['ブラス', 0.12], ['ストリングス', 0.05], ['メロディアス', 0.2], ['ディスコ', 0.2],
    ['シティポップ', 0.28], ['ダンスポップ', 0.3], ['cute', 0.2], ['kawaii', 0.25],
  ],
  dramatic: [
    ['壮大', 0.3], ['エモ', 0.28], ['ドラマチック', 0.3], ['映画', 0.2], ['劇的', 0.3],
    ['泣ける', 0.25], ['切ない', 0.22], ['盛り上がり', 0.16], ['サビ', 0.08], ['ラスサビ', 0.14],
    ['オーケストラ', 0.25], ['重厚', 0.28], ['疾走感', 0.1], ['ライブ', 0.12], ['アンセム', 0.22],
    ['カタルシス', 0.25], ['希望', 0.12], ['熱い', 0.18], ['メジャーデビュー', 0.14], ['ブラス', 0.1],
    ['ストリングス', 0.14], ['dramatic', 0.3], ['epic', 0.3], ['壮大感', 0.2], ['バラード', 0.12],
    ['ダーク', 0.15], ['不穏', 0.2], ['ダブステップ', 0.15],
  ],
};

const BPM_HINTS = [
  ['星街', 186], ['すいせい', 186], ['taku inoue', 186], ['タクイノウエ', 186], ['だって僕は', 186],
  ['ダブステップ', 140], ['dubstep', 140], ['ヒップホップ', 94], ['hiphop', 94], ['hip-hop', 94],
  ['バラード', 74], ['ballad', 74], ['アコースティック', 78], ['acoustic', 78], ['劇場', 82],
  ['シティポップ', 106], ['citypop', 106], ['シティ・ポップ', 106],
  ['ロック', 152], ['rock', 152], ['パンク', 168], ['メタル', 160],
  ['アイドル', 142], ['idol', 142], ['サイバー', 126], ['cyber', 126], ['ネオン', 124], ['neon', 124],
  ['テクノ', 130], ['techno', 130], ['トランス', 140], ['trance', 140], ['エレクトロ', 132], ['electro', 132],
  ['edm', 128], ['フェス', 150], ['festival', 150], ['和風', 138], ['和楽器', 138],
  ['穏やか', 78], ['癒し', 76], ['アップテンポ', 168], ['疾走', 168], ['ダンス', 126], ['クラブ', 126],
];

/** テキストから8次元の楽曲特徴量 + BPMヒント + マッチ語を推定する（オフラインのキーワード解析）。 */
export function analyzePrompt(prompt) {
  const raw = String(prompt || '').trim();
  const text = raw.toLowerCase();
  const feats = { bpm: 0.5, energy: 0.5, brightness: 0.5, rock: 0.12, electronic: 0.18, acoustic: 0.16, pop: 0.42, dramatic: 0.35 };
  const matched = {};
  for (const key of ['energy', 'brightness', 'rock', 'electronic', 'acoustic', 'pop', 'dramatic']) {
    for (const [word, w] of LEXICON[key]) {
      if (text.includes(word.toLowerCase())) {
        feats[key] += w;
        (matched[key] = matched[key] || []).push(word);
      }
    }
  }
  // ブースト: 星街すいせい×TAKU INOUE系 のブラス＆ストリングス・ポップ
  if (/(星街|すいせい|taku\s*inoue|タクイノウエ|だって僕は)/i.test(raw)) {
    feats.energy += 0.1; feats.brightness += 0.1; feats.pop += 0.12; feats.acoustic += 0.12;
    feats.dramatic += 0.12; feats.electronic += 0.12; feats.rock -= 0.04;
    (matched.bonus = matched.bonus || []).push('星街すいせい×TAKU INOUE系');
  }
  if (/(ブラス|ホーン|フルート|ストリングス|弦)/i.test(raw) && /(ポップ|pop)/i.test(raw)) {
    feats.pop += 0.08; feats.acoustic += 0.06; feats.dramatic += 0.08; feats.brightness += 0.06;
    (matched.bonus = matched.bonus || []).push('ブラス・ストリングス系ポップ');
  }
  if (/(キラキラ|華やか|メジャー)/i.test(raw)) { feats.brightness += 0.06; feats.pop += 0.05; }

  // BPM: 明示数値 > 特殊ヒント > ジャンル語
  let bpm = null;
  let bpmSource = 'default';
  const numMatch = raw.match(/(\d{2,3})\s*(?:bpm|BPM|テンポ|拍)/);
  if (numMatch) {
    const v = parseInt(numMatch[1], 10);
    if (v >= 40 && v <= 240) { bpm = v; bpmSource = 'explicit'; }
  }
  if (bpm == null) {
    for (const [word, v] of BPM_HINTS) {
      if (text.includes(word.toLowerCase())) { bpm = v; bpmSource = `hint:${word}`; break; }
    }
  }
  if (bpm == null) {
    bpm = Math.round(88 + clamp01(feats.energy) * 48); // 92..136 目安
    bpmSource = 'heuristic';
  }
  feats.bpm = clamp01((bpm - 60) / 140);
  for (const k of Object.keys(feats)) feats[k] = round(clamp(feats[k], k === 'bpm' ? 0.0 : 0.02, 1), 4);
  return { features: feats, bpm, bpmSource, matched, raw };
}

// ------------------------------------------------------------------ colors
export function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = clamp(s, 0, 1);
  l = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
export function hexToHsl(hex) {
  const h = String(hex || '#ffffff').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let hDeg = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) hDeg = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) hDeg = ((b - r) / d + 2) * 60;
    else hDeg = ((r - g) / d + 4) * 60;
  }
  return [hDeg, s, l];
}

function paletteNameFor(hue, features) {
  const h = ((hue % 360) + 360) % 360;
  if (features.acoustic > 0.55 && features.electronic < 0.35) return 'Velvet & Gold';
  if (features.rock > 0.6 && features.electronic < 0.65) return 'Crimson Stage';
  if (h < 25 || h >= 345) return 'Vivid Rose';
  if (h < 70) return 'Amber Gold';
  if (h < 150) return 'Lime Aurora';
  if (h < 210) return 'Electric Aqua';
  if (h < 262) return 'Deep Sapphire';
  if (h < 315) return 'Ultra Violet';
  return 'Neon Magenta';
}

/** AIの色相H・彩度S・コントラストC + 気質から6色パレットを生成 */
export function buildPalette(hue, saturation, contrast, features = {}, shiftDeg = 0) {
  const h = (((hue + shiftDeg) % 360) + 360) % 360;
  const s = clamp(saturation, 0.45, 1);
  const c = clamp(contrast, 0.65, 1.4);
  const warmTheater = (features.acoustic || 0) > 0.55 && (features.electronic || 0) < 0.35 && (features.pop || 0) < 0.78;
  const rockMood = (features.rock || 0) > 0.6 && (features.electronic || 0) < 0.65;
  const elecMood = (features.electronic || 0) > 0.68 && (features.pop || 0) < 0.72;

  let offsets, lightness;
  if (warmTheater) {
    offsets = [0, 26, 46, -18, 14, 0];
    lightness = [0.46, 0.52, 0.6, 0.4, 0.66, 0.94];
  } else if (rockMood) {
    offsets = [0, 24, 48, -22, 300, 0];
    lightness = [0.52, 0.56, 0.6, 0.44, 0.62, 0.96];
  } else if (elecMood) {
    offsets = [0, 192, 62, 285, 150, 0];
    lightness = [0.56, 0.58, 0.62, 0.62, 0.62, 0.97];
  } else {
    offsets = [0, 195, 54, 284, 128, 0];
    lightness = [0.55, 0.6, 0.62, 0.64, 0.62, 0.97];
  }
  const colors = offsets.map((off, i) => {
    let l = lightness[i];
    if (i < 5) l = clamp(l + (l - 0.55) * (c - 1) * 0.5, 0.3, 0.72);
    const sat = i === 5 ? 0.1 : clamp(s * (warmTheater && i === 4 ? 0.55 : 1), 0.35, 1);
    return hslToHex(h + off, sat, l);
  });
  const bg = warmTheater ? hslToHex(h + 14, 0.46, 0.05) : hslToHex(h + 228, 0.5, 0.042);
  return {
    name: paletteNameFor(h, features) + (shiftDeg ? ` · Shift ${shiftDeg > 0 ? '+' : ''}${Math.round(((shiftDeg % 360) + 360) % 360)}°` : ''),
    hue: round(h, 2),
    saturation: round(s, 3),
    contrast: round(c, 3),
    bg,
    colors,
    primary: colors[0],
    secondary: colors[1],
    accent: colors[3] || colors[2],
    meta: {
      baseHue: round(hue, 2), shiftDeg, saturation: s, contrast: c,
      acoustic: features.acoustic || 0, electronic: features.electronic || 0, rock: features.rock || 0, pop: features.pop || 0,
    },
  };
}

export function shiftPalette(palette, deltaDeg) {
  const meta = palette?.meta || {};
  const baseHue = meta.baseHue != null ? meta.baseHue : (palette?.hue || 300);
  const shift = (meta.shiftDeg || 0) + deltaDeg;
  const feats = { acoustic: meta.acoustic, electronic: meta.electronic, rock: meta.rock, pop: meta.pop };
  return buildPalette(baseHue, meta.saturation ?? palette?.saturation ?? 0.85, meta.contrast ?? palette?.contrast ?? 1.0, feats, shift);
}

// ------------------------------------------------------------------ stage/rig adaptation
export function adaptRigParams(rig, stageId, screenId) {
  const r = { ...rig };
  const C = (k, lo, hi) => { r[k] = round(clamp(Number(r[k]) || 0, lo, hi), 4); };
  switch (stageId) {
    case 'arena':
      C('headCount', 8, 16); C('spreadWidth', 16, 30); C('rigHeight', 11, 18); C('arcRadius', 2, 14);
      C('elevation', 8, 36); C('laserRays', 0, 96); C('strobeDensity', 0.02, 1); C('blinderCount', 4, 12);
      C('ledWidth', 20, 34); C('fogDensity', 0.005, 0.02); C('penlightAmp', 0.25, 0.9);
      break;
    case 'club':
      C('headCount', 6, 14); C('spreadWidth', 10, 20); C('rigHeight', 8.5, 10.6); C('arcRadius', 0, 5);
      C('elevation', 6, 26); C('laserRays', 0, 72); C('strobeDensity', 0.15, 1); C('blinderCount', 4, 12);
      C('ledWidth', 16, 26); C('fogDensity', 0.012, 0.022); C('penlightAmp', 0.3, 0.9);
      r.strobeDensity = round(clamp(r.strobeDensity + 0.12, 0, 1), 4);
      r.blinderCount = Math.min(12, r.blinderCount + 2);
      break;
    case 'festival':
      C('headCount', 8, 16); C('spreadWidth', 18, 30); C('rigHeight', 11, 18); C('arcRadius', 2, 14);
      C('elevation', 10, 40); C('laserRays', 20, 96); C('strobeDensity', 0.05, 1); C('blinderCount', 2, 12);
      C('ledWidth', 20, 34); C('fogDensity', 0.006, 0.022); C('penlightAmp', 0.25, 0.9);
      r.laserRays = Math.min(96, Math.round(r.laserRays * 1.12));
      r.fogDensity = round(clamp(r.fogDensity + 0.002, 0.004, 0.022), 4);
      break;
    case 'theater':
      C('headCount', 4, 10); C('spreadWidth', 10, 22); C('rigHeight', 9, 14); C('arcRadius', 0, 8);
      C('elevation', 14, 36); C('laserRays', 0, 12); C('strobeDensity', 0.02, 0.32); C('blinderCount', 0, 4);
      C('ledWidth', 16, 26); C('fogDensity', 0.005, 0.015); C('penlightAmp', 0.12, 0.55);
      r.strobeDensity = round(clamp(r.strobeDensity * 0.35, 0.02, 0.32), 4);
      r.blinderCount = Math.round(r.blinderCount * 0.4);
      r.penlightAmp = round(clamp(r.penlightAmp * 0.75, 0.12, 0.6), 4);
      break;
    case 'cyber':
      C('headCount', 6, 16); C('spreadWidth', 12, 26); C('rigHeight', 10, 17); C('arcRadius', 0, 8);
      C('elevation', 8, 38); C('laserRays', 12, 96); C('strobeDensity', 0.05, 1); C('blinderCount', 0, 10);
      C('ledWidth', 16, 28); C('fogDensity', 0.006, 0.018); C('penlightAmp', 0.25, 0.9);
      break;
    default:
      break;
  }
  // screen-specific gentle constraints
  if (screenId === 'ring_halo' || screenId === 'floating_diamonds') {
    r.ledWidth = round(clamp(r.ledWidth, 18, 28), 4);
  }
  r.headCount = Math.round(r.headCount);
  r.laserRays = Math.round(r.laserRays);
  r.blinderCount = Math.round(r.blinderCount);
  return r;
}

// ------------------------------------------------------------------ timeline generation
const TEMPLATE = [
  { type: 'intro', label: 'INTRO', jp: 'イントロ', weight: 2, energy: 0.26 },
  { type: 'verse', label: 'VERSE', jp: 'Aメロ', weight: 4, energy: 0.5 },
  { type: 'build', label: 'BUILD', jp: 'ビルドアップ', weight: 2, energy: 0.72 },
  { type: 'drop', label: 'DROP', jp: 'サビ / ドロップ', weight: 12, energy: 1.0 },
  { type: 'bridge', label: 'BRIDGE', jp: 'ブリッジ', weight: 3, energy: 0.4 },
  { type: 'drop', label: 'FINAL DROP', jp: 'ラスサビ', weight: 12, energy: 1.0, final: true },
  { type: 'outro', label: 'OUTRO', jp: 'アウトロ', weight: 3, energy: 0.2 },
];

const BASE_PARAMS = {
  intro: { beamPattern: 'sway', beamSpeed: 0.55, laser: 0.08, strobe: 0.0, penlight: 'wave', led: 'title', camera: 'arena' },
  verse: { beamPattern: 'cross', beamSpeed: 0.85, laser: 0.22, strobe: 0.06, penlight: 'swing', led: 'grid', camera: 'front' },
  build: { beamPattern: 'fan', beamSpeed: 1.15, laser: 0.35, strobe: 0.42, penlight: 'jump', led: 'rings', camera: 'crane' },
  drop: { beamPattern: 'chase', beamSpeed: 1.75, laser: 1.0, strobe: 0.75, penlight: 'jump', led: 'bars', camera: 'crane' },
  bridge: { beamPattern: 'sway', beamSpeed: 0.5, laser: 0.12, strobe: 0.0, penlight: 'heart', led: 'wave', camera: 'orbit' },
  outro: { beamPattern: 'sky', beamSpeed: 0.45, laser: 0.0, strobe: 0.0, penlight: 'fade', led: 'title', camera: 'arena' },
};

function stageSectionOverrides(stageId, features) {
  const en = features.energy, pp = features.pop, el = features.electronic, ac = features.acoustic, dr = features.dramatic;
  if (stageId === 'theater') {
    return {
      intro: { beamPattern: 'sky', beamSpeed: 0.32, laser: 0, strobe: 0, penlight: 'wave', led: 'title', camera: 'arena' },
      verse: { beamPattern: 'sway', beamSpeed: 0.5, laser: 0.05, strobe: 0, penlight: 'wave', led: 'wave', camera: 'front' },
      build: { beamPattern: 'fan', beamSpeed: 0.7, laser: 0.1, strobe: 0.08, penlight: 'wave', led: 'rings', camera: 'crane' },
      drop: { beamPattern: 'fan', beamSpeed: 0.8, laser: 0.2, strobe: 0.16, penlight: 'swing', led: 'wave', camera: 'orbit' },
      bridge: { beamPattern: 'sky', beamSpeed: 0.38, laser: 0.05, strobe: 0, penlight: 'heart', led: 'wave', camera: 'orbit' },
      outro: { beamPattern: 'sway', beamSpeed: 0.3, laser: 0, strobe: 0, penlight: 'fade', led: 'title', camera: 'arena' },
    };
  }
  if (stageId === 'club') {
    return {
      intro: { beamPattern: 'pulse', beamSpeed: 0.6, laser: 0.15, strobe: 0.08, penlight: 'swing', led: 'title', camera: 'front' },
      verse: { beamPattern: 'cross', beamSpeed: 1.0, laser: 0.3, strobe: 0.16, penlight: 'swing', led: 'grid', camera: 'front' },
      build: { beamPattern: 'fan', beamSpeed: 1.3, laser: 0.5, strobe: 0.55, penlight: 'jump', led: 'rings', camera: 'crane' },
      drop: { beamPattern: 'chaos', beamSpeed: 1.95, laser: 0.9, strobe: 0.92, penlight: 'jump', led: 'bars', camera: 'front' },
      bridge: { beamPattern: 'pulse', beamSpeed: 0.5, laser: 0.15, strobe: 0.04, penlight: 'heart', led: 'wave', camera: 'orbit' },
    };
  }
  if (stageId === 'festival') {
    return {
      intro: { beamPattern: 'sky', beamSpeed: 0.5, laser: 0.25, strobe: 0.04, penlight: 'wave', led: 'title', camera: 'arena' },
      verse: { beamPattern: 'fan', beamSpeed: 0.9, laser: 0.45, strobe: 0.08, penlight: 'swing', led: 'grid', camera: 'front' },
      build: { beamPattern: 'fan', beamSpeed: 1.25, laser: 0.6, strobe: 0.45, penlight: 'jump', led: 'rings', camera: 'crane' },
      drop: { beamPattern: 'chaos', beamSpeed: 1.9, laser: 1.0, strobe: 0.82, penlight: 'jump', led: 'bars', camera: 'crane' },
      bridge: { beamPattern: 'sway', beamSpeed: 0.45, laser: 0.25, strobe: 0, penlight: 'heart', led: 'wave', camera: 'orbit' },
      outro: { beamPattern: 'sky', beamSpeed: 0.4, laser: 0.1, strobe: 0, penlight: 'fade', led: 'title', camera: 'arena' },
    };
  }
  if (stageId === 'cyber') {
    return {
      intro: { beamPattern: 'pulse', beamSpeed: 0.65, laser: 0.2, strobe: 0.05, penlight: 'wave', led: 'rings', camera: 'orbit' },
      verse: { beamPattern: 'fan', beamSpeed: 1.0, laser: 0.4, strobe: 0.12, penlight: 'swing', led: 'grid', camera: 'front' },
      build: { beamPattern: 'cross', beamSpeed: 1.35, laser: 0.6, strobe: 0.5, penlight: 'jump', led: 'rings', camera: 'crane' },
      drop: { beamPattern: 'chaos', beamSpeed: 2.0, laser: 1.0, strobe: 0.8, penlight: 'jump', led: 'bars', camera: 'crane' },
      bridge: { beamPattern: 'pulse', beamSpeed: 0.5, laser: 0.25, strobe: 0.04, penlight: 'heart', led: 'wave', camera: 'orbit' },
    };
  }
  // arena
  return {
    intro: { beamPattern: 'fan', beamSpeed: 0.6, laser: 0.1, strobe: 0.02, penlight: 'wave', led: 'title', camera: 'arena' },
    verse: { beamPattern: (pp > 0.6 ? 'fan' : 'cross'), beamSpeed: 0.9, laser: 0.25, strobe: 0.06, penlight: 'swing', led: 'grid', camera: 'front' },
    build: { beamPattern: 'fan', beamSpeed: 1.25, laser: 0.4, strobe: 0.42, penlight: 'jump', led: 'rings', camera: 'crane' },
    drop: { beamPattern: (dr > 0.6 ? 'chaos' : 'chase'), beamSpeed: 1.8, laser: 0.75, strobe: 0.6, penlight: 'jump', led: 'bars', camera: 'crane' },
    bridge: { beamPattern: 'sway', beamSpeed: 0.5, laser: 0.15, strobe: 0, penlight: 'heart', led: 'wave', camera: 'orbit' },
    outro: { beamPattern: 'sky', beamSpeed: 0.45, laser: 0.05, strobe: 0, penlight: 'fade', led: 'title', camera: 'arena' },
  };
}

function distributeBars(weights, total) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (w / sum) * total);
  const floors = raw.map((v) => Math.max(1, Math.floor(v)));
  let used = floors.reduce((a, b) => a + b, 0);
  const remainders = raw.map((v, i) => ({ i, r: v - Math.floor(v) }));
  const order = [...remainders].sort((a, b) => b.r - a.r);
  let idx = 0;
  while (used < total && order.length) {
    floors[order[idx % order.length].i] += 1;
    used += 1;
    idx += 1;
  }
  while (used > total) {
    // 減らせる（2以上）要素から大きい順に減らす
    let best = -1;
    for (let i = 0; i < floors.length; i++) if (floors[i] > 1 && (best < 0 || floors[i] > floors[best])) best = i;
    if (best < 0) break;
    floors[best] -= 1;
    used -= 1;
  }
  return floors;
}

function chooseClassWithVariation(probsObj, classes, variation, rng) {
  const entries = classes.map((c) => [c, probsObj[c] || 0]).sort((a, b) => b[1] - a[1]);
  if (variation <= 0) return entries[0][0];
  if (entries.length > 1 && entries[1][1] > 0.06 && rng() < 0.48) return entries[1][0];
  if (entries.length > 2 && entries[2][1] > 0.04 && rng() < 0.22) return entries[2][0];
  return entries[0][0];
}

/**
 * AI演出タイムラインを生成。
 * opts: { prompt?, features? (object or array), bpm?, durationSec?, variation? }
 */
export function generateShow(opts = {}) {
  const prompt = String(opts.prompt || '').trim() || 'シネマティック・ライブショー';
  const analysis = analyzePrompt(prompt);
  let featuresObj = { ...analysis.features };
  if (opts.features) {
    const arr = featuresToArray(opts.features);
    INPUT_NAMES.forEach((k, i) => (featuresObj[k] = round(arr[i], 4)));
    if (featuresObj.bpm == null) featuresObj.bpm = analysis.features.bpm;
  }
  const variation = Math.max(0, Math.round(Number(opts.variation) || 0));
  const seed = hashString(prompt + '|' + JSON.stringify(featuresObj) + '|v' + variation + '|' + DIRECTOR_VERSION);
  const rng = mulberry32(seed);

  let bpm = opts.bpm != null ? Number(opts.bpm) : (opts.features && opts.features.bpmValue ? Number(opts.features.bpmValue) : analysis.bpm);
  bpm = clamp(Math.round(bpm || 120), 40, 240);

  // variation: 別解のための特徴量ジッター（BPM以外）
  let featuresForAI = { ...featuresObj };
  if (variation > 0) {
    const jr = mulberry32(seed ^ 0x9e3779b9);
    for (const k of INPUT_NAMES) {
      if (k === 'bpm') continue;
      featuresForAI[k] = round(clamp01(featuresForAI[k] + (jr() - 0.5) * 0.34 * Math.min(2, variation)), 4);
    }
  }
  const infer = inferStageAI(featuresForAI);
  let stage = infer.top.stage;
  let screen = infer.top.screen;
  let groove = infer.top.groove;
  if (variation > 0) {
    const vr = mulberry32(seed ^ 0x1234abcd);
    stage = chooseClassWithVariation(infer.probs.stage, CLASS_GROUPS[0].classes, variation, vr);
    screen = chooseClassWithVariation(infer.probs.screen, CLASS_GROUPS[1].classes, variation, vr);
    groove = chooseClassWithVariation(infer.probs.groove, CLASS_GROUPS[2].classes, variation, vr);
  }
  const aiRaw = infer.continuous;
  const rig = adaptRigParams(aiRaw, stage, screen);
  // featureObj for palette uses jittered features for variations, but keep mood stable for acoustic etc.
  const palette = buildPalette(aiRaw.hue, aiRaw.saturation, aiRaw.contrast, featuresForAI, 0);

  const barSec = 240 / bpm;
  const durationSec = Number.isFinite(opts.durationSec) && opts.durationSec > 4 ? opts.durationSec : null;
  let totalBars;
  if (durationSec) totalBars = clamp(Math.round(durationSec / barSec), TEMPLATE.length, 800);
  else totalBars = clamp(Math.round(84 / barSec), 20, 80);
  const barsArr = distributeBars(TEMPLATE.map((t) => t.weight), totalBars);
  const duration = durationSec || round(totalBars * barSec, 3);

  const overrides = stageSectionOverrides(stage, featuresForAI);
  const sections = [];
  let cursorBar = 0;
  TEMPLATE.forEach((tpl, i) => {
    const bars = barsArr[i];
    const start = round((cursorBar / totalBars) * duration, 3);
    cursorBar += bars;
    const endRaw = round((cursorBar / totalBars) * duration, 3);
    const end = i === TEMPLATE.length - 1 ? round(duration, 3) : endRaw;
    const merged = { ...BASE_PARAMS[tpl.type], ...(overrides[tpl.type] || {}) };
    const vj = 0.94 + rng() * 0.12;
    const params = {
      ...merged,
      beamSpeed: round((merged.beamSpeed || 1) * vj, 3),
      laser: round(clamp01((merged.laser || 0) * (0.94 + rng() * 0.12)), 3),
      strobe: round(clamp01((merged.strobe || 0) * (0.9 + rng() * 0.2)), 3),
      brightness: round(clamp(tpl.energy * (0.78 + 0.34 * featuresForAI.energy + 0.1 * featuresForAI.dramatic), 0.14, 1.25), 3),
    };
    if (tpl.type === 'drop' || tpl.type === 'build') {
      // groove/AI: 高エネルギーならペンライトは jump、静かな theater は swing のまま
      if (featuresForAI.energy > 0.62) params.penlight = 'jump';
      if (featuresForAI.electronic > 0.75 && (aiRaw.laserRays || 0) > 40) params.laser = round(clamp01(Math.max(params.laser, 0.7)), 3);
    }
    // colors: パレットをセクションごとにローテーション
    const n = palette.colors.length;
    const shift = (i + Math.floor(rng() * 2)) % n;
    const colors = palette.colors.map((_, k) => palette.colors[(k + shift) % n]);
    sections.push({
      id: `s${i}`,
      index: i,
      type: tpl.type,
      label: tpl.label,
      jp: tpl.jp,
      final: !!tpl.final,
      startBar: cursorBar - bars,
      bars,
      start,
      end,
      duration: round(end - start, 3),
      energy: tpl.energy,
      brightness: params.brightness,
      params,
      colors,
      bpm,
    });
  });

  const design = {
    source: 'mlp-js',
    model: { name: MODEL_NAME, version: MODEL_VERSION, arch: STAGE_AI_WEIGHTS.arch.layers.join('-') },
    variation,
    features: { ...featuresForAI },
    featuresNorm: INPUT_NAMES.map((k) => round(featuresForAI[k], 4)),
    stage,
    screen,
    groove,
    ai: {
      continuous: aiRaw,
      rig,
      probs: infer.probs,
      top: infer.top,
    },
    paletteMeta: palette.meta,
  };

  const timeline = {
    meta: {
      generator: 'YT Stage Light · AI Lighting Director',
      directorVersion: DIRECTOR_VERSION,
      model: MODEL_NAME + ' v' + MODEL_VERSION,
      createdAt: new Date().toISOString(),
      theme: prompt,
      seed,
      timing: durationSec ? 'video-matched' : 'bar-locked',
      syntheticTeacherNote: 'MLPはルールベース設計由来の合成教師データで学習（実曲ラベルではない）',
    },
    bpm,
    barSec: round(barSec, 4),
    totalBars,
    duration,
    palette,
    design,
    sections,
  };
  return timeline;
}

/** BPM変更・動画尺合わせでタイムラインの時刻を比例再計算（構造は保持） */
export function retimeTimeline(timeline, newBpm, durationSec) {
  const oldDur = timeline.duration;
  const oldBars = timeline.totalBars || Math.max(1, Math.round(oldDur / (240 / timeline.bpm)));
  const bpm = clamp(Math.round(newBpm || timeline.bpm), 40, 240);
  const barSec = 240 / bpm;
  let totalBars, newDur;
  if (durationSec && durationSec > 4) {
    newDur = durationSec;
    totalBars = clamp(Math.round(durationSec / barSec), timeline.sections.length, 800);
  } else {
    totalBars = oldBars;
    newDur = round(oldBars * barSec, 3);
  }
  const scale = newDur / oldDur;
  const sections = timeline.sections.map((s, i) => {
    const start = round(s.start * scale, 3);
    const end = i === timeline.sections.length - 1 ? round(newDur, 3) : round(s.end * scale, 3);
    return { ...s, start, end, duration: round(end - start, 3), bpm };
  });
  return {
    ...timeline,
    bpm,
    barSec: round(barSec, 4),
    totalBars,
    duration: round(newDur, 3),
    meta: { ...timeline.meta, timing: durationSec ? 'video-matched' : 'bar-locked' },
    sections,
  };
}

/** 現在時刻からセクション情報を取得 */
export function getSectionAt(timeline, time) {
  const dur = timeline.duration || 1;
  const t = clamp(time, 0, Math.max(0, dur - 1e-6));
  const secs = timeline.sections;
  let idx = secs.length - 1;
  for (let i = 0; i < secs.length; i++) {
    if (t >= secs[i].start && t < secs[i].end) { idx = i; break; }
  }
  const s = secs[idx];
  const len = Math.max(1e-6, s.end - s.start);
  return {
    section: s,
    index: idx,
    localTime: t - s.start,
    progress: clamp((t - s.start) / len, 0, 1),
    time: t,
  };
}

/**
 * リズム同期クロック（タップ位相アンカー・拍タイミングオフセット・グルーヴ対応）
 *  offsetMs > 0: ライトをその分だけ遅らせる（拍より遅れて光る）
 *  anchor: 拍0にしたいショー時刻（タップで更新）
 */
export function computeGrooveClock(time, bpm, groove = 'standard', offsetMs = 0, anchor = 0) {
  const tShifted = time - (offsetMs || 0) / 1000;
  let beat = (tShifted - (anchor || 0)) * (bpm / 60);
  if (groove === 'half') beat *= 0.5;
  else if (groove === 'double') beat *= 2;
  const beatPhase = beat - Math.floor(beat);
  const barPhase = (((beat / 4) % 1) + 1) % 1;
  let pulse, subPulse;
  if (groove === 'swing') {
    const p1 = Math.exp(-beatPhase * 9);
    const p2 = beatPhase >= 2 / 3 ? Math.exp(-(beatPhase - 2 / 3) * 14) : 0;
    pulse = Math.max(p1, 0.72 * p2);
    subPulse = Math.max(pulse, beatPhase >= 1 / 3 && beatPhase < 2 / 3 ? Math.exp(-(beatPhase - 1 / 3) * 10) * 0.35 : 0);
  } else {
    pulse = Math.exp(-beatPhase * 6.5);
    const e8 = Math.exp(-((beatPhase * 2) % 1) * 9);
    subPulse = groove === 'double' ? Math.max(pulse, e8) : 0.5 * pulse + 0.5 * e8;
  }
  return { shiftedTime: tShifted, beat, beatPhase, barPhase, pulse, subPulse };
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

// ------------------------------------------------------------------ validation (import)
function normalizeParams(p) {
  const src = p && typeof p === 'object' ? p : {};
  const beamPattern = ['sway', 'cross', 'fan', 'chase', 'chaos', 'pulse', 'sky'].includes(src.beamPattern) ? src.beamPattern : 'sway';
  const penlight = ['wave', 'swing', 'jump', 'heart', 'fade'].includes(src.penlight) ? src.penlight : 'wave';
  const led = ['title', 'grid', 'rings', 'wave', 'bars'].includes(src.led) ? src.led : 'title';
  const camera = ['arena', 'front', 'crane', 'orbit'].includes(src.camera) ? src.camera : 'arena';
  const num = (v, lo, hi, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, lo, hi) : def;
  };
  return {
    beamPattern,
    beamSpeed: num(src.beamSpeed, 0.1, 4, 1),
    laser: num(src.laser, 0, 1, 0),
    strobe: num(src.strobe, 0, 1, 0),
    penlight,
    led,
    camera,
    brightness: num(src.brightness, 0.05, 1.5, 0.8),
  };
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function normalizePalette(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const colors = Array.isArray(raw.colors) ? raw.colors.filter((c) => HEX_RE.test(String(c))) : [];
  if (colors.length < 3) return null;
  while (colors.length < 6) colors.push('#ffffff');
  const bg = HEX_RE.test(String(raw.bg)) ? raw.bg : '#04040c';
  const meta = raw.meta && typeof raw.meta === 'object' ? raw.meta : null;
  return {
    name: String(raw.name || 'Imported Palette').slice(0, 60),
    hue: Number.isFinite(Number(raw.hue)) ? Number(raw.hue) : 300,
    saturation: Number.isFinite(Number(raw.saturation)) ? clamp(Number(raw.saturation), 0.2, 1) : 0.85,
    contrast: Number.isFinite(Number(raw.contrast)) ? clamp(Number(raw.contrast), 0.5, 1.6) : 1,
    bg,
    colors: colors.slice(0, 6),
    primary: colors[0],
    secondary: colors[1],
    accent: colors[3] || colors[2],
    meta: meta || { baseHue: Number(raw.hue) || 300, shiftDeg: 0, saturation: Number(raw.saturation) || 0.85, contrast: Number(raw.contrast) || 1, acoustic: 0, electronic: 0, rock: 0, pop: 0.5 },
  };
}

function normalizeDesign(rawDesign, palette, bpm, prompt) {
  if (!rawDesign || typeof rawDesign !== 'object') return null;
  const features = { ...(rawDesign.features || {}) };
  for (const k of INPUT_NAMES) if (!Number.isFinite(Number(features[k]))) features[k] = 0.5;
  const stage = STAGES.some((s) => s.id === rawDesign.stage) ? rawDesign.stage : 'arena';
  const screen = SCREENS.some((s) => s.id === rawDesign.screen) ? rawDesign.screen : 'curved_wide';
  const groove = GROOVES.some((g) => g.id === rawDesign.groove) ? rawDesign.groove : 'standard';
  const ai = rawDesign.ai && typeof rawDesign.ai === 'object' ? rawDesign.ai : {};
  const contObj = ai.continuous && typeof ai.continuous === 'object' ? ai.continuous : {};
  const cont = {};
  CONTINUOUS_META.forEach((m) => {
    const v = Number(contObj[m.key]);
    cont[m.key] = Number.isFinite(v) ? clamp(v, m.min, m.max) : (m.min + m.max) / 2;
  });
  const rig = ai.rig && typeof ai.rig === 'object' ? adaptRigParams({ ...cont, ...ai.rig }, stage, screen) : adaptRigParams(cont, stage, screen);
  const probs = ai.probs && typeof ai.probs === 'object' ? ai.probs : {};
  return {
    source: String(rawDesign.source || 'imported'),
    model: rawDesign.model || { name: 'imported', version: '-', arch: '-' },
    variation: Number(rawDesign.variation) || 0,
    features,
    featuresNorm: INPUT_NAMES.map((k) => round(clamp01(Number(features[k]) || 0), 4)),
    stage, screen, groove,
    ai: { continuous: cont, rig, probs, top: ai.top || { stage, screen, groove } },
    paletteMeta: palette?.meta || null,
  };
}

/**
 * タイムラインJSON または アレンジメントJSON（{timeline, arrangement}）を検証。
 * returns { ok, errors, timeline, arrangement }
 */
export function validateTimeline(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['JSONのルートがオブジェクトではありません'] };
  let arrangement = null;
  let body = raw;
  if (raw.timeline && typeof raw.timeline === 'object') {
    body = raw.timeline;
    arrangement = raw.arrangement && typeof raw.arrangement === 'object' ? raw.arrangement : null;
  }
  const bpm = Number(body.bpm);
  if (!Number.isFinite(bpm) || bpm < 30 || bpm > 260) errors.push('bpm は 30〜260 の数値にしてください');
  if (!Array.isArray(body.sections) || body.sections.length === 0) {
    errors.push('sections が空です');
    return { ok: false, errors };
  }
  const palette = normalizePalette(body.palette) || buildPalette(300, 0.85, 1.0, { pop: 0.6, energy: 0.7 });
  if (!normalizePalette(body.palette)) errors.push('palette が不正のため既定パレットを使用します（続行可）');

  const secs = [];
  body.sections.forEach((s, i) => {
    if (!s || typeof s !== 'object') { errors.push(`sections[${i}] が不正です`); return; }
    const start = Number(s.start), end = Number(s.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      errors.push(`sections[${i}] の start/end が不正です`);
      return;
    }
    const type = ['intro', 'verse', 'build', 'drop', 'bridge', 'outro'].includes(s.type) ? s.type : 'verse';
    let colors = Array.isArray(s.colors) ? s.colors.filter((c) => HEX_RE.test(String(c))) : [];
    if (colors.length < 3) colors = palette.colors.slice();
    while (colors.length < 6) colors.push(palette.colors[colors.length % palette.colors.length]);
    secs.push({
      id: String(s.id || 's' + i),
      index: i,
      type,
      label: String(s.label || type.toUpperCase()).slice(0, 26),
      jp: String(s.jp || '').slice(0, 26),
      final: !!s.final,
      start: round(start, 3),
      end: round(end, 3),
      duration: round(end - start, 3),
      energy: clamp(Number.isFinite(Number(s.energy)) ? Number(s.energy) : 0.6, 0, 1.4),
      brightness: clamp(Number.isFinite(Number(s.brightness)) ? Number(s.brightness) : 0.8, 0.05, 1.5),
      params: normalizeParams(s.params),
      colors,
      bpm: Math.round(bpm),
      bars: Number.isFinite(Number(s.bars)) ? Number(s.bars) : undefined,
      startBar: Number.isFinite(Number(s.startBar)) ? Number(s.startBar) : undefined,
    });
  });
  if (errors.some((e) => e.includes('sections') || e.includes('bpm'))) return { ok: false, errors };
  secs.sort((a, b) => a.start - b.start);
  secs.forEach((s, i) => (s.index = i));
  let duration = secs[secs.length - 1].end;
  if (Number.isFinite(Number(body.duration)) && Number(body.duration) > 0) {
    duration = Math.max(duration, Number(body.duration));
  }
  const prompt = String(body.meta?.theme || 'Imported Show');
  const design = normalizeDesign(body.design, palette, bpm, prompt) || generateDesignOnly(prompt, palette, bpm);
  const timeline = {
    meta: {
      generator: String(body.meta?.generator || 'YT Stage Light · Imported'),
      directorVersion: String(body.meta?.directorVersion || DIRECTOR_VERSION),
      model: String(body.meta?.model || 'imported'),
      createdAt: String(body.meta?.createdAt || new Date().toISOString()),
      theme: prompt,
      seed: body.meta?.seed || 0,
      timing: String(body.meta?.timing || 'bar-locked'),
    },
    bpm: Math.round(bpm),
    barSec: round(240 / bpm, 4),
    totalBars: Number.isFinite(Number(body.totalBars)) && Number(body.totalBars) > 0 ? Math.round(Number(body.totalBars)) : Math.max(1, Math.round(duration / (240 / bpm))),
    duration: round(duration, 3),
    palette,
    design,
    sections: secs,
  };
  return { ok: true, errors, timeline, arrangement };
}

function generateDesignOnly(prompt, palette, bpm) {
  // 古い/外部JSONにdesignが無い場合: テキストからAI推論し、パレットだけ引き継ぐ
  const t = generateShow({ prompt, bpm });
  t.palette = palette;
  t.design.paletteMeta = palette.meta;
  return t.design;
}

export function timelineToJSON(timeline) {
  return JSON.stringify(timeline, null, 2);
}
