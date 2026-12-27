// Procedural PBR coat textures for the 8 animals (CanvasTexture: color + bump + roughness)
import { THREE } from './util.js';

const TEX = new Map();
const MATS = new Map();

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const v = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function C(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function softBlob(g, x, y, rx, ry, rgb, alpha, rot = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(rx, ry);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  gr.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`);
  gr.addColorStop(0.62, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha * 0.9})`);
  gr.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, 1, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// spec:
// { base, baseTop, baseBelly, dark, light, strokes, slen, salpha, sw, spots, rings, bars, scales, belly, top, bumpBase, bumpAmp, rough, metal, wrapU }
function buildTextures(key, spec) {
  const k = 'tex_' + key;
  let v = TEX.get(k);
  if (v) return v;
  const W = spec.size || 256,
    H = W;
  const R = rng(hash(key) + 17);
  const c = C(W, H),
    g = c.getContext('2d');
  const b = C(W, H),
    gb = b.getContext('2d');
  const base = hexToRgb(spec.base || '#c89050');
  const dark = hexToRgb(spec.dark || '#5a3a18');
  const light = hexToRgb(spec.light || '#f2d6a0');
  g.fillStyle = spec.base || '#c89050';
  g.fillRect(0, 0, W, H);
  gb.fillStyle = `rgb(${spec.bumpBase ?? 200},${spec.bumpBase ?? 200},${spec.bumpBase ?? 200})`;
  gb.fillRect(0, 0, W, H);

  // broad coat shading: top (u≈0.25) / belly (u≈0.75) gradients
  if (spec.baseTop) {
    const gr = g.createLinearGradient(0, 0, W, 0);
    const rgbTop = hexToRgb(spec.baseTop);
    const ts = `rgba(${rgbTop[0]},${rgbTop[1]},${rgbTop[2]},0.95)`;
    const tr = `rgba(${rgbTop[0]},${rgbTop[1]},${rgbTop[2]},0)`;
    gr.addColorStop(0, tr);
    gr.addColorStop(0.25, ts);
    gr.addColorStop(0.5, tr);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  if (spec.baseBelly) {
    const gr = g.createLinearGradient(0, 0, W, 0);
    const rgbB = hexToRgb(spec.baseBelly);
    const bs = `rgba(${rgbB[0]},${rgbB[1]},${rgbB[2]},0.97)`;
    const br = `rgba(${rgbB[0]},${rgbB[1]},${rgbB[2]},0)`;
    const w = spec.bellyW ?? 0.11;
    gr.addColorStop(Math.max(0, 0.75 - w * 2), br);
    gr.addColorStop(0.75 - w, bs);
    gr.addColorStop(0.75 + w, bs);
    gr.addColorStop(Math.min(1, 0.75 + w * 2), br);
    gr.addColorStop(0, br);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  // mottled patches
  for (let i = 0; i < 26; i++) {
    const useL = R() < 0.5;
    softBlob(g, R() * W, R() * H, 18 + R() * 34, 14 + R() * 30, useL ? light : dark, 0.06 + R() * 0.06);
  }
  // fur strokes (direction along V = canvas Y)
  const nSt = spec.strokes ?? 900;
  const slen = spec.slen ?? 10;
  const salpha = spec.salpha ?? 0.16;
  for (let i = 0; i < nSt; i++) {
    const x = R() * W,
      y = R() * H;
    const len = slen * (0.6 + R() * 0.9);
    const dx = (R() - 0.5) * 2.2;
    const isL = R() < 0.5;
    const col = isL ? light : dark;
    g.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${salpha * (0.5 + R() * 0.8)})`;
    g.lineWidth = spec.sw ?? 1.15;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + dx, y + len);
    g.stroke();
    const bv = isL ? 230 : 160;
    gb.strokeStyle = `rgba(${bv},${bv},${bv},${0.35 + R() * 0.35})`;
    gb.lineWidth = spec.sw ?? 1.15;
    gb.beginPath();
    gb.moveTo(x, y);
    gb.lineTo(x + dx, y + len);
    gb.stroke();
  }
  // feather / scale cells
  if (spec.scales) {
    const sc = spec.scales;
    const rows = sc.rows || 16,
      cols = sc.cols || 12;
    for (let r = 0; r < rows; r++) {
      for (let q = 0; q < cols; q++) {
        const x = ((q + (r % 2 ? 0.5 : 0)) * W) / cols + (R() - 0.5) * 4;
        const y = (r * H) / rows + (R() - 0.5) * 4;
        const rx = (W / cols) * 0.46,
          ry = (H / rows) * 0.46;
        g.save();
        g.translate(x, y);
        g.scale(rx, ry);
        const gr = g.createRadialGradient(0, -0.15, 0.05, 0, 0, 1.05);
        const [c1, c2] = sc.colors || [light, dark];
        gr.addColorStop(0, `rgba(${c1[0]},${c1[1]},${c1[2]},${sc.alpha ?? 0.22})`);
        gr.addColorStop(0.8, `rgba(${c2[0]},${c2[1]},${c2[2]},${sc.alpha ?? 0.22})`);
        gr.addColorStop(1, `rgba(${c2[0]},${c2[1]},${c2[2]},0)`);
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(0, 0, 1, 1.05, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
        gb.save();
        gb.translate(x, y);
        gb.scale(rx, ry);
        const bg = gb.createRadialGradient(0, -0.1, 0.05, 0, 0, 1);
        bg.addColorStop(0, 'rgba(245,245,245,0.5)');
        bg.addColorStop(0.75, 'rgba(150,150,150,0.45)');
        bg.addColorStop(1, 'rgba(150,150,150,0)');
        gb.fillStyle = bg;
        gb.beginPath();
        gb.ellipse(0, 0, 1, 1.05, 0, 0, Math.PI * 2);
        gb.fill();
        gb.restore();
      }
    }
  }
  // bars (stripes across u, e.g. falcon chest streaks, mackerel tabby)
  if (spec.bars) {
    const br = spec.bars;
    const col = hexToRgb(br.color || '#3a2a1a');
    for (let i = 0; i < (br.count || 20); i++) {
      const y = R() * H;
      const x0 = R() * W;
      const w = (br.w || 6) * (0.6 + R() * 0.8);
      const h = (br.h || 10) * (0.6 + R() * 0.8);
      softBlob(g, x0, y, w, h, col, br.alpha ?? 0.55, br.rot ?? 0);
      softBlob(gb, x0, y, w, h, [120, 120, 120], 0.4);
    }
  }
  // spots
  if (spec.spots) {
    const sp = spec.spots;
    const col = hexToRgb(sp.color || '#1f160d');
    let placed = 0,
      guard = 0;
    while (placed < (sp.count || 60) && guard++ < 4000) {
      const x = R() * W,
        y = R() * H;
      // skip the belly band (u 0.65-0.85 -> x around 0.75W) when requested
      if (sp.skipBelly && x > W * (sp.bellyFrom ?? 0.6) && x < W * (sp.bellyTo ?? 0.9)) continue;
      const rx = (sp.rx || 5) * (0.65 + R() * 0.7),
        ry = (sp.ry || 6) * (0.65 + R() * 0.7);
      softBlob(g, x, y, rx, ry, col, sp.alpha ?? 0.92, (R() - 0.5) * 1.2);
      softBlob(gb, x, y, rx, ry, [95, 95, 95], 0.55);
      placed++;
    }
  }
  // rings across v (bands along canvas Y: tail rings / zebra-like bands along the loft axis)
  if (spec.rings) {
    const rg = spec.rings;
    const col = hexToRgb(rg.color || '#2a1c10');
    const n = rg.count || 6;
    for (let i = 0; i < n; i++) {
      const y = ((i + 0.5) / n) * H;
      const h2 = (H / n) * (rg.w || 0.42);
      const gr = g.createLinearGradient(0, y - h2, 0, y + h2);
      gr.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      gr.addColorStop(0.25, `rgba(${col[0]},${col[1]},${col[2]},${rg.alpha ?? 0.9})`);
      gr.addColorStop(0.75, `rgba(${col[0]},${col[1]},${col[2]},${rg.alpha ?? 0.9})`);
      gr.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      g.fillStyle = gr;
      g.fillRect(0, y - h2, W, h2 * 2);
      gb.fillStyle = 'rgba(120,120,120,0.4)';
      gb.fillRect(0, y - h2 * 0.7, W, h2 * 1.4);
    }
  }
  // longitudinal bands along u (e.g. dorsal stripe)
  if (spec.stripesU) {
    for (const st of spec.stripesU) {
      const col = hexToRgb(st.color);
      const x = st.u * W;
      const w = (st.w || 0.05) * W;
      const gr = g.createLinearGradient(x - w, 0, x + w, 0);
      gr.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      gr.addColorStop(0.5, `rgba(${col[0]},${col[1]},${col[2]},${st.alpha ?? 0.8})`);
      gr.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      g.fillStyle = gr;
      g.fillRect(x - w, 0, w * 2, H);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(b);
  bump.colorSpace = THREE.NoColorSpace;
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = 4;
  v = { map, bump };
  TEX.set(k, v);
  return v;
}

export function coatMat(key, spec) {
  let m = MATS.get(key);
  if (m) return m;
  const t = buildTextures(key, spec);
  m = new THREE.MeshStandardMaterial({
    map: t.map,
    bumpMap: t.bump,
    roughnessMap: t.bump,
    bumpScale: spec.bumpScale ?? 0.022,
    roughness: spec.rough ?? 1.0,
    metalness: spec.metal ?? 0.0,
  });
  MATS.set(key, m);
  return m;
}

// Soft matte material for feet / beaks / claws / noses using small shared textures
const PLAIN = new Map();
export function skinMat(key, color, o = {}) {
  if (PLAIN.has(key)) return PLAIN.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.55, metalness: o.metal ?? 0 });
  if (o.emissive !== undefined) {
    m.emissive = new THREE.Color(o.emissive);
    m.emissiveIntensity = o.ei ?? 1;
  }
  if (o.trans) {
    m.transparent = true;
    m.opacity = o.opacity ?? 0.6;
  }
  if (o.side === 2) m.side = THREE.DoubleSide;
  PLAIN.set(key, m);
  return m;
}

// Species coat library ------------------------------------------------
export const COATS = {
  // ---- CHEETAH ----
  cheetah_body: {
    base: '#d79a3f', baseTop: '#c9892f', baseBelly: '#f1e2c0', dark: '#7a4a15', light: '#f4d28c',
    strokes: 1100, slen: 9, salpha: 0.14, spots: { count: 120, color: '#231a10', rx: 5.2, ry: 6.2, skipBelly: true, bellyFrom: 0.62, bellyTo: 0.88 },
  },
  cheetah_plain: { base: '#d4963d', baseTop: '#c7852c', baseBelly: '#f0e2c2', dark: '#74460f', light: '#f4d28c', strokes: 900, slen: 8, salpha: 0.15, spots: { count: 34, color: '#231a10', rx: 3.4, ry: 4.2 } },
  cheetah_tail: { base: '#d79a3f', dark: '#6e4312', light: '#f4d28c', strokes: 500, slen: 8, salpha: 0.16, rings: { count: 7, color: '#231a10', w: 0.36 }, spots: { count: 26, color: '#231a10', rx: 4, ry: 5 } },
  cheetah_belly: { base: '#f1e3c4', dark: '#c9a66a', light: '#fff6e2', strokes: 700, slen: 9, salpha: 0.14 },
  // ---- SHIBA ----
  shiba_body: { base: '#d58a3e', baseTop: '#b96c28', baseBelly: '#f6ecd9', bellyW: 0.12, dark: '#8a4a16', light: '#f6d59a', strokes: 1500, slen: 10, salpha: 0.17 },
  shiba_plain: { base: '#d58a3e', baseTop: '#c0722a', baseBelly: '#f4e6cf', bellyW: 0.1, dark: '#8a4a16', light: '#f6d59a', strokes: 1300, slen: 10, salpha: 0.17 },
  shiba_cream: { base: '#f6ecd9', dark: '#cfae7c', light: '#fffaf0', strokes: 1000, slen: 9, salpha: 0.13 },
  // ---- PENGUIN ----
  penguin_back: { base: '#1d2735', baseTop: '#26354a', dark: '#0c121b', light: '#5b7896', strokes: 500, slen: 5, salpha: 0.2, scales: { rows: 20, cols: 14, colors: [[70, 96, 124], [8, 12, 20]], alpha: 0.34 }, bumpScale: 0.03 },
  penguin_belly: { base: '#f2f4f7', baseBelly: '#fbfcfd', dark: '#bcc6d2', light: '#ffffff', strokes: 500, slen: 5, salpha: 0.16, scales: { rows: 20, cols: 14, colors: [[255, 255, 255], [170, 184, 200]], alpha: 0.3 }, bumpScale: 0.03 },
  penguin_head: { base: '#1a2331', dark: '#0a0f17', light: '#54708c', strokes: 300, slen: 4, salpha: 0.18, scales: { rows: 12, cols: 12, colors: [[66, 90, 116], [8, 12, 20]], alpha: 0.3 }, bumpScale: 0.025 },
  penguin_face: { base: '#f4f6f8', dark: '#c2ccd8', light: '#ffffff', strokes: 240, slen: 4, salpha: 0.15 },
  penguin_flipper: { base: '#1a2433', dark: '#080d15', light: '#4a627c', strokes: 420, slen: 6, salpha: 0.2, scales: { rows: 16, cols: 8, colors: [[54, 76, 100], [6, 10, 16]], alpha: 0.32 } },
  // ---- RABBIT ----
  rabbit_body: { base: '#efe9df', baseTop: '#e2d8c8', baseBelly: '#fbf8f2', dark: '#c4b49c', light: '#ffffff', strokes: 1700, slen: 9, salpha: 0.14 },
  rabbit_plain: { base: '#efe9df', dark: '#c9bba5', light: '#ffffff', strokes: 1100, slen: 8, salpha: 0.14 },
  rabbit_ear: { base: '#f6c9d0', dark: '#e39aa8', light: '#ffe6ea', strokes: 500, slen: 6, salpha: 0.16 },
  // ---- LION ----
  lion_body: { base: '#d6a043', baseTop: '#bf8930', baseBelly: '#f0e0bc', bellyW: 0.1, dark: '#8f5a1a', light: '#f3cf8a', strokes: 1500, slen: 10, salpha: 0.16 },
  lion_plain: { base: '#d6a043', baseTop: '#c48e35', dark: '#8f5a1a', light: '#f3cf8a', strokes: 1200, slen: 9, salpha: 0.16 },
  lion_cream: { base: '#f0e0bc', dark: '#cfb07a', light: '#fff6e0', strokes: 900, slen: 9, salpha: 0.14 },
  lion_mane: { base: '#8d4d1b', baseTop: '#6c3710', baseBelly: '#b06a2a', bellyW: 0.16, dark: '#3f1e07', light: '#d08a3e', strokes: 2600, slen: 16, salpha: 0.3, sw: 1.5, bumpScale: 0.045 },
  // ---- RED PANDA ----
  rp_body: { base: '#b4532a', baseTop: '#943e1c', baseBelly: '#3a251d', bellyW: 0.13, dark: '#5e2410', light: '#e08040', strokes: 1600, slen: 10, salpha: 0.17 },
  rp_plain: { base: '#b4532a', baseTop: '#a34722', dark: '#5e2410', light: '#e08040', strokes: 1300, slen: 10, salpha: 0.17 },
  rp_dark: { base: '#38241c', dark: '#160c08', light: '#6b4534', strokes: 1000, slen: 9, salpha: 0.2 },
  rp_cream: { base: '#f3e3cc', dark: '#caa682', light: '#fff8ec', strokes: 1000, slen: 9, salpha: 0.13 },
  rp_tail: { base: '#c25c2c', dark: '#6e2c12', light: '#ea8a48', strokes: 900, slen: 11, salpha: 0.2, rings: { count: 6, color: '#f5e7d2', w: 0.44, alpha: 0.95 } },
  // ---- FALCON ----
  falcon_back: { base: '#4d607a', baseTop: '#3b4c64', baseBelly: '#8ea2ba', dark: '#222d3e', light: '#94a9c2', strokes: 900, slen: 12, salpha: 0.2, bars: { count: 34, color: '#1b2434', w: 14, h: 5, alpha: 0.5, rot: 0 }, bumpScale: 0.03 },
  falcon_chest: { base: '#efe5d2', baseBelly: '#f7f0e2', dark: '#93816a', light: '#ffffff', strokes: 700, slen: 9, salpha: 0.16, bars: { count: 46, color: '#4a3a2a', w: 5, h: 8, alpha: 0.6, rot: 0.1 }, bumpScale: 0.03 },
  falcon_wing: { base: '#4a5c76', dark: '#1d2635', light: '#869ab4', strokes: 500, slen: 14, salpha: 0.22, bars: { count: 40, color: '#1a2231', w: 16, h: 4, alpha: 0.55 }, bumpScale: 0.035 },
  falcon_head: { base: '#33425a', dark: '#101620', light: '#5f7390', strokes: 420, slen: 7, salpha: 0.2, bumpScale: 0.02 },
  // ---- POLAR BEAR ----
  polar_body: { base: '#f0f1ec', baseTop: '#e3e6e2', baseBelly: '#fafbf8', dark: '#b8bec4', light: '#ffffff', strokes: 1800, slen: 11, salpha: 0.15, bumpScale: 0.035 },
  polar_plain: { base: '#f0f1ec', baseTop: '#e7e9e4', dark: '#bcc2c8', light: '#ffffff', strokes: 1400, slen: 10, salpha: 0.15, bumpScale: 0.03 },
};
