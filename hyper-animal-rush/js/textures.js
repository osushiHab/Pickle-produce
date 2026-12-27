// Procedural canvas textures (PBR-ish: color + bump + windows + signs)
import { THREE, ROAD_LEN } from './util.js';

const TC = new Map();
const cache = (k, f) => {
  let v = TC.get(k);
  if (!v) {
    v = f();
    TC.set(k, v);
  }
  return v;
};
function C(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function T(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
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
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

function fillNoise(g, W, H, fn) {
  const img = g.createImageData(W, H);
  const d = img.data;
  let i = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i += 4) {
      const c = fn(x, y);
      d[i] = c[0];
      d[i + 1] = c[1];
      d[i + 2] = c[2];
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}
function fillRectNoise(g, x0, y0, w, h, fn) {
  const img = g.createImageData(w, h);
  const d = img.data;
  let i = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const c = fn(x0 + x, y0 + y);
      d[i] = c[0];
      d[i + 1] = c[1];
      d[i + 2] = c[2];
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, x0, y0);
}

// ================= ROAD TEXTURES =================
// canvas maps world x in [-4.2, 4.2] across width 512, V along the track
const TILES = { highway: 16, shinkansen: 12, skyway: 10, cyber: 12, alpine: 14, saturn: 18 };

function neonLine(g, x, color, w, y0, y1, blur = 16, alpha = 1) {
  g.save();
  g.shadowColor = color;
  g.shadowBlur = blur;
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.fillRect(x - w / 2, y0, w, y1 - y0);
  g.restore();
}

function drawHighway(W, H, g, gb, R, px) {
  fillNoise(g, W, H, () => {
    const v = 62 + R() * 24;
    return [v, v + 2, v + 6];
  });
  for (let i = 0; i < 90; i++) {
    g.fillStyle = R() < 0.5 ? `rgba(12,13,17,${0.04 + R() * 0.07})` : `rgba(160,165,172,${0.03 + R() * 0.05})`;
    g.beginPath();
    g.ellipse(R() * W, R() * H, 20 + R() * 70, 30 + R() * 90, R() * 3, 0, 7);
    g.fill();
  }
  for (const lx of [-2.2, 0, 2.2])
    for (const o of [-0.62, 0.62]) {
      g.fillStyle = 'rgba(8,8,12,0.18)';
      g.fillRect(px(lx + o) - 17, 0, 34, H);
    }
  g.strokeStyle = 'rgba(12,12,16,0.4)';
  g.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    g.beginPath();
    let x = R() * W,
      y = R() * H;
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (R() - 0.5) * 50;
      y += 20 + R() * 45;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const wearV = (x0, w) => {
    for (let y = 0; y < H; y += 4) {
      g.fillStyle = `rgba(238,240,243,${0.72 + R() * 0.25})`;
      g.fillRect(x0, y, w, 4);
    }
  };
  wearV(px(-3.62) - 5, 11);
  wearV(px(3.62) - 6, 11);
  for (const lx of [-1.1, 1.1])
    for (const y0 of [0, 512]) {
      for (let y = y0; y < y0 + 192; y += 4) {
        g.fillStyle = `rgba(240,242,246,${0.82 + R() * 0.16})`;
        g.fillRect(px(lx) - 5, y, 10, 4);
      }
    }
  fillNoise(gb, W, H, () => {
    const v = 128 + (R() - 0.5) * 70;
    return [v, v, v];
  });
  gb.fillStyle = '#d8d8d8';
  gb.fillRect(px(-3.62) - 5, 0, 11, H);
  gb.fillRect(px(3.62) - 6, 0, 11, H);
  for (const lx of [-1.1, 1.1]) for (const y0 of [0, 512]) gb.fillRect(px(lx) - 5, y0, 10, 192);
}

function drawShinkansen(W, H, g, gb, R, px) {
  fillNoise(g, W, H, () => {
    const v = 136 + R() * 16;
    return [v, v + 2, v + 5];
  });
  g.fillStyle = 'rgba(70,74,80,0.55)';
  g.fillRect(0, 0, W, 3);
  g.fillRect(0, 512, W, 3);
  g.fillStyle = 'rgba(86,90,97,0.55)';
  g.fillRect(0, 0, px(-3.25), H);
  g.fillRect(px(3.25), 0, W - px(3.25), H);
  g.fillStyle = 'rgba(205,208,212,0.35)';
  g.fillRect(0, 0, 6, H);
  g.fillRect(W - 6, 0, 6, H);
  // ballast + sleepers + rails per lane
  const bandHalf = 1.04;
  const step = H / 21;
  for (const lx of [-2.2, 0, 2.2]) {
    const x0 = Math.round(px(lx - bandHalf));
    const x1 = Math.round(px(lx + bandHalf));
    const bw = x1 - x0;
    fillRectNoise(g, x0, 0, bw, H, () => {
      const v = 96 + R() * 44;
      return [v + 6, v, v - 8];
    });
    // sleepers
    for (let k = 0; k < 21; k++) {
      const y = Math.round(k * step);
      g.fillStyle = `rgba(52,42,34,${0.85 + R() * 0.1})`;
      g.fillRect(x0 + 4, y, bw - 8, 11);
      g.fillStyle = 'rgba(120,100,80,0.35)';
      g.fillRect(x0 + 4, y, bw - 8, 2);
    }
    // rails
    for (const o of [-0.55, 0.55]) {
      const rx = px(lx + o);
      g.fillStyle = '#1d2229';
      g.fillRect(rx - 4, 0, 8, H);
      g.fillStyle = '#c9d2dc';
      g.fillRect(rx - 1, 0, 2, H);
    }
  }
  fillNoise(gb, W, H, () => {
    const v = 120 + (R() - 0.5) * 110;
    return [v, v, v];
  });
  for (const lx of [-2.2, 0, 2.2])
    for (const o of [-0.55, 0.55]) {
      gb.fillStyle = '#ffffff';
      gb.fillRect(px(lx + o) - 4, 0, 8, H);
    }
}

function drawSkyway(W, H, g, gb, R, px) {
  fillNoise(g, W, H, () => {
    const v = R();
    return [8 + v * 10, 32 + v * 16, 62 + v * 22];
  });
  for (const lx of [-2.2, 0, 2.2]) {
    g.fillStyle = 'rgba(80,180,255,0.10)';
    g.fillRect(px(lx) - 46, 0, 92, H);
  }
  for (let y = 0; y < H; y += 256) {
    g.fillStyle = 'rgba(140,225,255,0.35)';
    g.fillRect(0, y, W, 2);
  }
  // glowing deck edge rails
  neonLine(g, px(-3.72), '#8fe9ff', 8, 0, H, 20);
  neonLine(g, px(3.72), '#8fe9ff', 8, 0, H, 20);
  // lane divider dashes
  for (const lx of [-1.1, 1.1])
    for (const y0 of [0, 512]) neonLine(g, px(lx), '#a9f3ff', 8, y0, y0 + 200, 18, 0.95);
  // faint hex-ish rivets
  for (let i = 0; i < 120; i++) {
    g.fillStyle = 'rgba(160,225,255,0.22)';
    g.beginPath();
    g.arc(R() * W, R() * H, 1.5 + R() * 2.5, 0, 7);
    g.fill();
  }
  fillNoise(gb, W, H, () => {
    const v = 128 + (R() - 0.5) * 24;
    return [v, v, v];
  });
}

function drawCyber(W, H, g, gb, R, px) {
  fillNoise(g, W, H, () => {
    const v = 15 + R() * 13;
    return [v, v + 1, v + 7];
  });
  for (let i = 0; i < 46; i++) {
    g.fillStyle = `rgba(60,90,160,${0.05 + R() * 0.08})`;
    g.beginPath();
    g.ellipse(R() * W, R() * H, 24 + R() * 70, 14 + R() * 50, R() * 3, 0, 7);
    g.fill();
  }
  // wet subtle streaks
  for (let i = 0; i < 25; i++) {
    g.fillStyle = `rgba(120,140,200,${0.03 + R() * 0.04})`;
    g.fillRect(R() * W, R() * H, 3 + R() * 10, 80 + R() * 240);
  }
  neonLine(g, px(-3.6), '#8a5cff', 6, 0, H, 14, 0.8);
  neonLine(g, px(3.6), '#8a5cff', 6, 0, H, 14, 0.8);
  for (const y0 of [0, 512]) {
    neonLine(g, px(-1.1), '#ff49d6', 9, y0, y0 + 200, 20);
    neonLine(g, px(1.1), '#35e8ff', 9, y0, y0 + 200, 20);
  }
  fillNoise(gb, W, H, () => {
    const v = 128 + (R() - 0.5) * 50;
    return [v, v, v];
  });
}

function drawAlpine(W, H, g, gb, R, px) {
  fillNoise(g, W, H, () => {
    const v = R();
    return [214 + v * 30, 224 + v * 26, 238 + v * 16];
  });
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(130,165,210,${0.05 + R() * 0.09})`;
    g.beginPath();
    g.ellipse(R() * W, R() * H, 30 + R() * 80, 40 + R() * 120, R() * 3, 0, 7);
    g.fill();
  }
  g.fillStyle = 'rgba(175,220,250,0.22)';
  g.fillRect(px(-1.1), 0, px(1.1) - px(-1.1), H);
  // ski grooves
  for (const lx of [-2.2, 0, 2.2])
    for (const o of [-0.58, -0.24, 0.24, 0.58]) {
      g.fillStyle = 'rgba(122,155,196,0.55)';
      g.fillRect(px(lx + o) - 3, 0, 5, H);
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.fillRect(px(lx + o) + 2, 0, 2, H);
    }
  g.fillStyle = 'rgba(120,150,190,0.5)';
  g.fillRect(px(-3.75) - 3, 0, 6, H);
  g.fillRect(px(3.75) - 3, 0, 6, H);
  fillNoise(gb, W, H, () => {
    const v = 128 + (R() - 0.5) * 90;
    return [v, v, v];
  });
}

function drawSaturn(W, H, g, gb, R, px) {
  fillNoise(g, W, H, () => {
    const v = R();
    return [26 + v * 22, 40 + v * 28, 70 + v * 44];
  });
  for (let i = 0; i < 1100; i++) {
    const s = 0.8 + R() * 2.4;
    g.fillStyle = R() < 0.62 ? `rgba(200,240,255,${0.25 + R() * 0.65})` : `rgba(196,158,116,${0.2 + R() * 0.45})`;
    g.fillRect(R() * W, R() * H, s, s);
  }
  for (let i = 0; i < 16; i++) {
    g.fillStyle = `rgba(150,190,255,${0.05 + R() * 0.06})`;
    g.beginPath();
    g.ellipse(R() * W, R() * H, 30 + R() * 90, 20 + R() * 60, R() * 3, 0, 7);
    g.fill();
  }
  neonLine(g, px(-3.7), '#c9a8ff', 6, 0, H, 16, 0.85);
  neonLine(g, px(3.7), '#c9a8ff', 6, 0, H, 16, 0.85);
  for (const y0 of [0, 512]) {
    neonLine(g, px(-1.1), '#8ff3ff', 7, y0, y0 + 210, 16, 0.92);
    neonLine(g, px(1.1), '#8ff3ff', 7, y0, y0 + 210, 16, 0.92);
  }
  fillNoise(gb, W, H, () => {
    const v = 128 + (R() - 0.5) * 80;
    return [v, v, v];
  });
}

const DRAW = { highway: drawHighway, shinkansen: drawShinkansen, skyway: drawSkyway, cyber: drawCyber, alpine: drawAlpine, saturn: drawSaturn };

export function getRoad(kind) {
  return cache('road_' + kind, () => {
    const tile = TILES[kind] || 16;
    const W = 512,
      H = 1024;
    const c = C(W, H),
      g = c.getContext('2d');
    const b = C(W, H),
      gb = b.getContext('2d');
    const R = rng(hash(kind) + 7);
    const px = (x) => ((x + 4.2) / 8.4) * W;
    DRAW[kind](W, H, g, gb, R, px);
    const map = T(c, true);
    const bump = T(b, false);
    map.wrapS = bump.wrapS = THREE.ClampToEdgeWrapping;
    map.wrapT = bump.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1, ROAD_LEN / tile);
    bump.repeat.set(1, ROAD_LEN / tile);
    return { map, bump, tile };
  });
}

// ocean lane glow overlay (width 6.4 world units, tile 10m)
export function getLaneGlow() {
  return cache('laneglow', () => {
    const W = 256,
      H = 512;
    const c = C(W, H),
      g = c.getContext('2d');
    const px = (x) => ((x + 3.2) / 6.4) * W;
    neonLine(g, px(-3.05), '#bff4ff', 5, 0, H, 14, 0.8);
    neonLine(g, px(3.05), '#bff4ff', 5, 0, H, 14, 0.8);
    for (const lx of [-1.1, 1.1]) for (const y0 of [0, 256]) neonLine(g, px(lx), '#d9fbff', 7, y0, y0 + 130, 16, 0.9);
    const map = T(c, true);
    map.wrapS = THREE.ClampToEdgeWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1, ROAD_LEN / 10);
    return { map, tile: 10 };
  });
}

// ================= SKY / FX SPRITES =================
export function getGlowTex() {
  return cache('glow', () => {
    const S = 128,
      c = C(S, S),
      g = c.getContext('2d');
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.65)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.15)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    return T(c, true);
  });
}

export function getCloudTex() {
  return cache('cloud', () => {
    const S = 256,
      c = C(S, S),
      g = c.getContext('2d');
    const R = rng(4242);
    for (let i = 0; i < 30; i++) {
      const x = 52 + R() * 152,
        y = 128 + (R() - 0.5) * 92,
        r = 22 + R() * 44;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.5)');
      gr.addColorStop(0.55, 'rgba(255,255,255,0.22)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
    return T(c, true);
  });
}

export function getCloudMat(color = 0xffffff, opacity = 0.85) {
  const key = `cmat|${color}|${opacity}`;
  return cache(key, () => {
    const m = new THREE.SpriteMaterial({ map: getCloudTex(), color, transparent: true, opacity, depthWrite: false, fog: true });
    return m;
  });
}

// ================= BUILDING WINDOWS =================
export const WINDOW_STYLE = {
  day: { facade: '#5b6878', band: '#48535f', dark: '#232c38', lit: ['#ffe28a', '#fff0c0'], litProb: 0.16, ei: 0.45, rough: 0.6 },
  night: { facade: '#141622', band: '#0d0f18', dark: '#07080e', lit: ['#ffd27a', '#ffe9b0', '#7fd8ff'], litProb: 0.42, ei: 1.9, rough: 0.5 },
  neon: { facade: '#18132a', band: '#0f0b1c', dark: '#080612', lit: ['#ff59d8', '#42e8ff', '#ffe07a', '#b07bff'], litProb: 0.4, ei: 2.4, rough: 0.5 },
  snowy: { facade: '#8792a3', band: '#6f7a8b', dark: '#39434f', lit: ['#ffe2a0'], litProb: 0.28, ei: 1.0, rough: 0.7 },
  sunset: { facade: '#4a4157', band: '#352d42', dark: '#221d2c', lit: ['#ffc978', '#ffac6b'], litProb: 0.3, ei: 1.3, rough: 0.65 },
  ocean: { facade: '#7c8aa0', band: '#5f6c82', dark: '#2c3544', lit: ['#ffe6a8'], litProb: 0.2, ei: 0.5, rough: 0.65 },
};

function getWindowTex(kind) {
  return cache('wintex_' + kind, () => {
    const st = WINDOW_STYLE[kind];
    const W = 128,
      H = 256;
    const c = C(W, H),
      g = c.getContext('2d');
    const R = rng(hash(kind) + 99);
    g.fillStyle = st.facade;
    g.fillRect(0, 0, W, H);
    const cols = 6,
      rows = 12;
    const cw = W / cols,
      ch = H / rows;
    for (let r = 0; r < rows; r++) {
      g.fillStyle = st.band;
      g.fillRect(0, r * ch, W, 2);
      for (let q = 0; q < cols; q++) {
        const lit = R() < st.litProb;
        g.fillStyle = lit ? st.lit[Math.floor(R() * st.lit.length)] : st.dark;
        g.globalAlpha = lit ? 0.85 + R() * 0.15 : 0.82;
        g.fillRect(q * cw + 3, r * ch + 4, cw - 6, ch - 8);
        g.globalAlpha = 1;
      }
    }
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, 0, 3, H);
    g.fillRect(W - 3, 0, 3, H);
    const t = T(c, true);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

export function getWindowMat(kind, rx = 2, ry = 3) {
  return cache(`winmat|${kind}|${rx}|${ry}`, () => {
    const st = WINDOW_STYLE[kind];
    const map = getWindowTex(kind).clone();
    map.needsUpdate = true;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(rx, ry);
    return new THREE.MeshStandardMaterial({
      map,
      bumpMap: map,
      bumpScale: 0.015,
      roughnessMap: map,
      emissive: 0xffffff,
      emissiveMap: map,
      emissiveIntensity: st.ei,
      roughness: 1.0,
      metalness: 0.38,
    });
  });
}

// ================= SIGNS =================
export function getSignMat(lines, opts = {}) {
  const key = 'sign|' + lines.join('/') + '|' + JSON.stringify(opts);
  return cache(key, () => {
    const W = 512,
      H = Math.round(512 / (opts.aspect || 2.2));
    const c = C(W, H),
      g = c.getContext('2d');
    const bg = opts.bg || '#0a7a3c',
      fg = opts.fg || '#ffffff';
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = fg;
    g.lineWidth = 8;
    g.strokeRect(10, 10, W - 20, H - 20);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const arr = Array.isArray(lines) ? lines : [lines];
    const fs = Math.min(H / (arr.length + 0.4), 92);
    g.font = `900 ${fs}px "Arial Black", "Hiragino Sans", system-ui, sans-serif`;
    arr.forEach((t, i) => g.fillText(t, W / 2, (H * (i + 0.5)) / arr.length));
    const map = T(c, true);
    return new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: opts.ei ?? 0.45, roughness: 0.55, metalness: 0.1 });
  });
}

// ================= SATURN =================
export function getSaturnTex() {
  return cache('saturn', () => {
    const W = 512,
      H = 256;
    const c = C(W, H),
      g = c.getContext('2d');
    const R = rng(1234);
    const pal = [
      [236, 219, 178],
      [214, 186, 134],
      [201, 168, 110],
      [240, 228, 198],
      [184, 146, 94],
      [226, 206, 160],
    ];
    for (let y = 0; y < H; y++) {
      const band = Math.sin(y * 0.11 + Math.sin(y * 0.031) * 2.0) * 0.5 + 0.5;
      const c1 = pal[Math.floor((Math.sin(y * 0.07) * 0.5 + 0.5) * (pal.length - 1))];
      const c2 = pal[(Math.floor((Math.sin(y * 0.07) * 0.5 + 0.5) * (pal.length - 1)) + 1) % pal.length];
      const t = band;
      g.fillStyle = `rgb(${c1[0] + (c2[0] - c1[0]) * t | 0},${c1[1] + (c2[1] - c1[1]) * t | 0},${c1[2] + (c2[2] - c1[2]) * t | 0})`;
      g.fillRect(0, y, W, 1);
    }
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(255,250,235,${0.04 + R() * 0.06})`;
      g.fillRect(0, R() * H, W, 2 + R() * 5);
    }
    const t = T(c, true);
    t.wrapS = THREE.RepeatWrapping;
    return t;
  });
}

export function getRingTex() {
  return cache('ring', () => {
    const S = 1024;
    const c = C(S, S),
      g = c.getContext('2d');
    const R = rng(777);
    const cx = S / 2,
      cy = S / 2;
    const tilt = 0.30;
    const inner = 0.42 * (S / 2),
      outer = 0.98 * (S / 2);
    g.lineCap = 'butt';
    for (let r = inner; r < outer; r += 1) {
      const u = (r - inner) / (outer - inner);
      let a = 0.5 + 0.38 * Math.sin(u * 34.0) * Math.sin(u * 7.3);
      if (u > 0.56 && u < 0.63) a *= 0.08; // Cassini division
      if (u < 0.05) a *= u / 0.05;
      if (u > 0.96) a *= (1 - u) / 0.04;
      a = Math.max(0, Math.min(0.85, a));
      const shade = 190 + Math.floor(Math.sin(u * 22) * 30);
      g.strokeStyle = `rgba(${shade + 30},${shade + 8},${shade - 36},${a})`;
      g.lineWidth = 1.6;
      g.beginPath();
      g.ellipse(cx, cy, r, r * tilt, 0, 0, Math.PI * 2);
      g.stroke();
    }
    return T(c, true);
  });
}

// soft radial alpha texture for placeholder icons / glow sprites
export function getStarTex() {
  return cache('star', () => {
    const S = 32,
      c = C(S, S),
      g = c.getContext('2d');
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.6)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    return T(c, true);
  });
}
