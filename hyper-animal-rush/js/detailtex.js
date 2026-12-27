// Procedural PBR detail textures for vehicles, obstacles & environment props
import { THREE } from './util.js';

const TEX = new Map();
const MATS = new Map();

function C(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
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
function mkTex(c, srgb) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function noisy(g, W, H, R, base, amp, alpha = 1) {
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (R() - 0.5) * amp;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    if (alpha < 1) d[i + 3] = Math.min(255, d[i + 3] * alpha);
  }
  g.putImageData(img, 0, 0);
}

// ---------------- draw functions: return { c, b } canvases ----------------
const DRAW = {
  // container: vertical corrugation ribs (neutral light -> tinted by material color)
  corrugated(W, H, R) {
    const c = C(W, H),
      g = c.getContext('2d');
    const b = C(W, H),
      gb = b.getContext('2d');
    g.fillStyle = '#eceef0';
    g.fillRect(0, 0, W, H);
    gb.fillStyle = '#808080';
    gb.fillRect(0, 0, W, H);
    const ribs = 16,
      rw = W / ribs;
    for (let i = 0; i < ribs; i++) {
      const x = i * rw;
      const gr = g.createLinearGradient(x, 0, x + rw, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0.28)');
      gr.addColorStop(0.25, 'rgba(255,255,255,0.5)');
      gr.addColorStop(0.6, 'rgba(255,255,255,0.12)');
      gr.addColorStop(1, 'rgba(0,0,0,0.3)');
      g.fillStyle = gr;
      g.fillRect(x, 0, rw, H);
      const bg = gb.createLinearGradient(x, 0, x + rw, 0);
      bg.addColorStop(0, '#3a3a3a');
      bg.addColorStop(0.3, '#f0f0f0');
      bg.addColorStop(0.7, '#c8c8c8');
      bg.addColorStop(1, '#383838');
      gb.fillStyle = bg;
      gb.fillRect(x, 0, rw, H);
    }
    // horizontal top/bottom rails
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 0, W, 10);
    g.fillRect(0, H - 12, W, 12);
    // scuffs & rust streaks
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(60,45,30,${0.04 + R() * 0.08})`;
      const x = R() * W;
      g.fillRect(x, H * (0.5 + R() * 0.45), 2 + R() * 5, 20 + R() * 70);
    }
    noisy(g, W, H, R, 0, 26);
    noisy(gb, W, H, R, 0, 40);
    return { c, b };
  },
  // ship hull plates with seams, rivets, waterline streaks
  hull(W, H, R) {
    const c = C(W, H),
      g = c.getContext('2d');
    const b = C(W, H),
      gb = b.getContext('2d');
    g.fillStyle = '#e4e8ec';
    g.fillRect(0, 0, W, H);
    gb.fillStyle = '#909090';
    gb.fillRect(0, 0, W, H);
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      const y = (r / rows) * H;
      g.fillStyle = 'rgba(30,40,52,0.35)';
      g.fillRect(0, y, W, 2.5);
      gb.fillStyle = '#505050';
      gb.fillRect(0, y, W, 3);
      for (let i = 0; i < 20; i++) {
        const x = ((i + (r % 2 ? 0.5 : 0)) * W) / 20;
        g.fillStyle = 'rgba(30,40,52,0.28)';
        g.fillRect(x, y, 2, H / rows);
      }
      for (let i = 0; i < 60; i++) {
        const x = (i / 60) * W;
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.fillRect(x, y + 5, 2, 2);
        gb.fillStyle = '#e0e0e0';
        gb.fillRect(x, y + 5, 2, 2);
      }
    }
    // waterline: bottom darker + rust streaks
    const gr = g.createLinearGradient(0, H * 0.72, 0, H);
    gr.addColorStop(0, 'rgba(40,60,80,0)');
    gr.addColorStop(1, 'rgba(30,50,72,0.55)');
    g.fillStyle = gr;
    g.fillRect(0, H * 0.72, W, H * 0.28);
    for (let i = 0; i < 18; i++) {
      g.fillStyle = `rgba(140,80,40,${0.06 + R() * 0.08})`;
      g.fillRect(R() * W, H * (0.55 + R() * 0.4), 2 + R() * 3, 20 + R() * 60);
    }
    noisy(g, W, H, R, 0, 18);
    return { c, b };
  },
  // rubber tyre / track tread
  rubber(W, H, R) {
    const c = C(W, H),
      g = c.getContext('2d');
    const b = C(W, H),
      gb = b.getContext('2d');
    g.fillStyle = '#3c3f45';
    g.fillRect(0, 0, W, H);
    gb.fillStyle = '#707070';
    gb.fillRect(0, 0, W, H);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const x = (i / n) * W;
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(x, 0, W / n * 0.42, H);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(x + W / n * 0.45, 0, 3, H);
      gb.fillStyle = '#f0f0f0';
      gb.fillRect(x, 0, W / n * 0.42, H);
    }
    for (let y = 0; y < H; y += 32) {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(0, y, W, 4);
    }
    noisy(g, W, H, R, 0, 22);
    return { c, b };
  },
  // rock: neutral grey albedo + strong bump (craters, cracks)
  rock(W, H, R) {
    const c = C(W, H),
      g = c.getContext('2d');
    const b = C(W, H),
      gb = b.getContext('2d');
    g.fillStyle = '#c9c4bc';
    g.fillRect(0, 0, W, H);
    gb.fillStyle = '#808080';
    gb.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) {
      const x = R() * W,
        y = R() * H,
        r = 8 + R() * 34;
      const light = R() < 0.5;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, light ? 'rgba(255,250,240,0.22)' : 'rgba(40,34,28,0.26)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
      const bg = gb.createRadialGradient(x, y, 0, x, y, r);
      bg.addColorStop(0, light ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.45)');
      bg.addColorStop(1, 'rgba(128,128,128,0)');
      gb.fillStyle = bg;
      gb.beginPath();
      gb.arc(x, y, r, 0, 7);
      gb.fill();
    }
    // craters
    for (let i = 0; i < 9; i++) {
      const x = R() * W,
        y = R() * H,
        r = 10 + R() * 26;
      g.strokeStyle = 'rgba(255,250,240,0.35)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, r, 0.15, 2.6);
      g.stroke();
      g.strokeStyle = 'rgba(30,24,20,0.4)';
      g.beginPath();
      g.arc(x, y, r * 0.9, 2.9, 5.6);
      g.stroke();
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(30,24,20,0.35)');
      gr.addColorStop(1, 'rgba(30,24,20,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
      const bg = gb.createRadialGradient(x, y, 0, x, y, r);
      bg.addColorStop(0, 'rgba(0,0,0,0.6)');
      bg.addColorStop(0.75, 'rgba(255,255,255,0.45)');
      bg.addColorStop(1, 'rgba(128,128,128,0)');
      gb.fillStyle = bg;
      gb.beginPath();
      gb.arc(x, y, r, 0, 7);
      gb.fill();
    }
    // cracks
    g.strokeStyle = 'rgba(30,24,20,0.45)';
    gb.strokeStyle = 'rgba(20,20,20,0.6)';
    for (let i = 0; i < 10; i++) {
      let x = R() * W,
        y = R() * H;
      g.lineWidth = 1.4;
      gb.lineWidth = 2.2;
      g.beginPath();
      gb.beginPath();
      g.moveTo(x, y);
      gb.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (R() - 0.5) * 34;
        y += (R() - 0.5) * 34;
        g.lineTo(x, y);
        gb.lineTo(x, y);
      }
      g.stroke();
      gb.stroke();
    }
    noisy(g, W, H, R, 0, 30);
    noisy(gb, W, H, R, 0, 70);
    return { c, b };
  },
  // ice: bright blue-white with cracks and facets
  ice(W, H, R) {
    const c = C(W, H),
      g = c.getContext('2d');
    const b = C(W, H),
      gb = b.getContext('2d');
    g.fillStyle = '#dff4ff';
    g.fillRect(0, 0, W, H);
    gb.fillStyle = '#a0a0a0';
    gb.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) {
      const x = R() * W,
        y = R() * H,
        r = 14 + R() * 46;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, R() < 0.5 ? 'rgba(255,255,255,0.65)' : 'rgba(120,190,240,0.35)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
    for (let i = 0; i < 20; i++) {
      let x = R() * W,
        y = R() * H;
      g.strokeStyle = `rgba(255,255,255,${0.45 + R() * 0.4})`;
      g.lineWidth = 1 + R() * 1.6;
      g.beginPath();
      g.moveTo(x, y);
      gb.strokeStyle = 'rgba(240,240,240,0.7)';
      gb.lineWidth = 1.5;
      gb.beginPath();
      gb.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (R() - 0.5) * 60;
        y += (R() - 0.5) * 60;
        g.lineTo(x, y);
        gb.lineTo(x, y);
      }
      g.stroke();
      gb.stroke();
    }
    noisy(g, W, H, R, 0, 14);
    return { c, b };
  },
  // solar panel cells
  solar(W, H, R) {
    const c = C(W, H),
      g = c.getContext('2d');
    const b = C(W, H),
      gb = b.getContext('2d');
    g.fillStyle = '#0b2466';
    g.fillRect(0, 0, W, H);
    gb.fillStyle = '#909090';
    gb.fillRect(0, 0, W, H);
    const cols = 6,
      rows = 4;
    for (let r = 0; r < rows; r++) {
      for (let q = 0; q < cols; q++) {
        const x = (q / cols) * W + 3,
          y = (r / rows) * H + 3,
          w = W / cols - 6,
          h = H / rows - 6;
        const gr = g.createLinearGradient(x, y, x + w, y + h);
        const k = R();
        gr.addColorStop(0, `rgb(${16 + k * 22},${54 + k * 36},${140 + k * 60})`);
        gr.addColorStop(1, `rgb(${8 + k * 12},${30 + k * 20},${96 + k * 40})`);
        g.fillStyle = gr;
        g.fillRect(x, y, w, h);
        gb.fillStyle = '#c0c0c0';
        gb.fillRect(x + 2, y + 2, w - 4, h - 4);
        g.strokeStyle = 'rgba(180,210,255,0.28)';
        g.lineWidth = 1;
        for (let l = 1; l < 3; l++) {
          g.beginPath();
          g.moveTo(x, y + (h * l) / 3);
          g.lineTo(x + w, y + (h * l) / 3);
          g.stroke();
        }
      }
    }
    g.strokeStyle = '#c8d2e0';
    g.lineWidth = 5;
    g.strokeRect(1, 1, W - 2, H - 2);
    return { c, b };
  },
  // aircraft / train painted body panels (neutral light -> tinted)
  panel(W, H, R) {
    const c = C(W, H),
      g = c.getContext('2d');
    const b = C(W, H),
      gb = b.getContext('2d');
    g.fillStyle = '#f2f4f6';
    g.fillRect(0, 0, W, H);
    gb.fillStyle = '#989898';
    gb.fillRect(0, 0, W, H);
    for (let i = 0; i < 3; i++) {
      const y = ((i + 0.5) / 3) * H;
      g.fillStyle = 'rgba(40,50,64,0.22)';
      g.fillRect(0, y, W, 1.6);
      gb.fillStyle = '#606060';
      gb.fillRect(0, y, W, 2.5);
      for (let k = 0; k < 24; k++) {
        const x = ((k + (i % 2 ? 0.5 : 0)) / 24) * W;
        g.fillStyle = 'rgba(40,50,64,0.2)';
        g.fillRect(x, y - H / 6, 1.4, H / 3);
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.fillRect(x - 2, y - 6, 2, 2);
      }
    }
    noisy(g, W, H, R, 0, 8);
    return { c, b };
  },
};

function getDetailTex(name) {
  let t = TEX.get(name);
  if (t) return t;
  const R = rng(hash(name) + 3);
  const d = DRAW[name](256, 256, R);
  t = { map: mkTex(d.c, true), bump: mkTex(d.b, false) };
  // separate text/pattern names (balloon_xxx) all use the 'balloon' drawer below
  TEX.set(name, t);
  return t;
}

// generate dedicated textures (custom draw) and cache
export function customTex(key, drawFn, W = 256, H = 256) {
  let t = TEX.get(key);
  if (t) return t;
  const R = rng(hash(key) + 11);
  const c = C(W, H),
    g = c.getContext('2d');
  const b = C(W, H),
    gb = b.getContext('2d');
  drawFn(g, gb, W, H, R);
  t = { map: mkTex(c, true), bump: mkTex(b, false) };
  TEX.set(key, t);
  return t;
}

// detail-material: cached MeshStandardMaterial using a generated texture, tinted by `color`
export function dmat(name, color, o = {}) {
  const key = `${name}|${color}|${o.rough ?? ''}|${o.metal ?? ''}|${o.ei ?? ''}|${o.trans ? o.opacity ?? 0.6 : ''}|${o.rep ?? ''}|${o.side ?? ''}`;
  let m = MATS.get(key);
  if (m) return m;
  const t = getDetailTex(name);
  const map = t.map.clone(),
    bump = t.bump.clone();
  map.needsUpdate = true;
  bump.needsUpdate = true;
  const rx = o.rx ?? 1,
    ry = o.ry ?? 1;
  map.repeat.set(rx, ry);
  bump.repeat.set(rx, ry);
  m = new THREE.MeshStandardMaterial({
    map,
    bumpMap: bump,
    bumpScale: o.bumpScale ?? 0.03,
    color,
    roughness: o.rough ?? 0.6,
    metalness: o.metal ?? 0.15,
  });
  if (o.emissive !== undefined) {
    m.emissive = new THREE.Color(o.emissive);
    m.emissiveIntensity = o.ei ?? 1;
    m.emissiveMap = map;
  }
  if (o.trans) {
    m.transparent = true;
    m.opacity = o.opacity ?? 0.7;
  }
  if (o.side === 2) m.side = THREE.DoubleSide;
  MATS.set(key, m);
  return m;
}

// sidebar/emissive window band (e.g. train, bus, airliner windows) : returns material with emissiveMap
export function windowBandMat(kind, o = {}) {
  const key = `winband|${kind}|${JSON.stringify(o)}`;
  let m = MATS.get(key);
  if (m) return m;
  const t = customTex('wb|' + key, (g, gb, W, H, R) => {
    g.fillStyle = o.frame || '#cfd6dd';
    g.fillRect(0, 0, W, H);
    gb.fillStyle = '#909090';
    gb.fillRect(0, 0, W, H);
    const cols = o.cols ?? 8,
      rows = o.rows ?? 1;
    for (let r = 0; r < rows; r++)
      for (let q = 0; q < cols; q++) {
        const x = (q / cols) * W + 5,
          y = (r / rows) * H + 8,
          w = W / cols - 10,
          h = H / rows - 16;
        const gr = g.createLinearGradient(x, y, x + w * 0.3, y + h);
        gr.addColorStop(0, o.lit || '#9fd8ff');
        gr.addColorStop(0.35, o.glass || '#12202e');
        gr.addColorStop(1, o.glass2 || '#0a141e');
        g.fillStyle = gr;
        g.fillRect(x, y, w, h);
        g.strokeStyle = 'rgba(0,0,0,0.5)';
        g.lineWidth = 2;
        g.strokeRect(x, y, w, h);
        gb.fillStyle = '#404040';
        gb.fillRect(x + 2, y + 2, w - 4, h - 4);
      }
  });
  const map = t.map.clone();
  map.needsUpdate = true;
  map.repeat.set(o.rx ?? 1, o.ry ?? 1);
  m = new THREE.MeshStandardMaterial({
    map,
    bumpMap: t.bump,
    bumpScale: 0.02,
    color: o.color ?? 0xffffff,
    roughness: o.rough ?? 0.18,
    metalness: 0.55,
    emissive: new THREE.Color(o.emissive ?? 0xbfe4ff),
    emissiveMap: map,
    emissiveIntensity: o.ei ?? 0.65,
  });
  MATS.set(key, m);
  return m;
}

// balloon envelope with coloured gores
export function balloonMat(c1, c2) {
  const key = `balloon|${c1}|${c2}`;
  let m = MATS.get(key);
  if (m) return m;
  const t = customTex(key, (g, gb, W, H, R) => {
    gb.fillStyle = '#909090';
    gb.fillRect(0, 0, W, H);
    const gores = 8;
    for (let i = 0; i < gores; i++) {
      g.fillStyle = i % 2 ? c2 : c1;
      g.fillRect((i / gores) * W, 0, W / gores + 1, H);
      // seam shading
      const gr = g.createLinearGradient((i / gores) * W, 0, ((i + 1) / gores) * W, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0.28)');
      gr.addColorStop(0.18, 'rgba(255,255,255,0.12)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0)');
      gr.addColorStop(0.82, 'rgba(0,0,0,0.1)');
      gr.addColorStop(1, 'rgba(0,0,0,0.3)');
      g.fillStyle = gr;
      g.fillRect((i / gores) * W, 0, W / gores + 1, H);
      gb.fillStyle = 'rgba(50,50,50,0.5)';
      gb.fillRect((i / gores) * W, 0, 3, H);
    }
    for (let y = 0; y < H; y += 42) {
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.fillRect(0, y, W, 2);
      gb.fillStyle = '#5a5a5a';
      gb.fillRect(0, y, W, 2);
    }
  });
  m = new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 0.03, roughness: 0.62, metalness: 0.02 });
  MATS.set(key, m);
  return m;
}

// soft glass material (shared)
export function glassMat(dark = 0x0a1522, o = {}) {
  const key = `glass|${dark}|${o.rough ?? 0.06}|${o.metal ?? 0.72}|${o.opacity ?? 0}`;
  let m = MATS.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: dark, roughness: o.rough ?? 0.06, metalness: o.metal ?? 0.72 });
    if (o.opacity) {
      m.transparent = true;
      m.opacity = o.opacity;
    }
    MATS.set(key, m);
  }
  return m;
}

// asphalt-like brushed metal (for trains body etc.)
export function metalMat(color, rough = 0.3, metal = 0.6) {
  const key = `metal|${color}|${rough}|${metal}`;
  let m = MATS.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    MATS.set(key, m);
  }
  return m;
}
