// High-detail 2D Canvas pseudo-3D renderer (fallback when WebGL is unavailable)
// Uses the same THREEE.PerspectiveCamera for projection, so FOV zoom / camera orbit work identically.
import { THREE, clamp, lerp, smoothstep, mod, seeded } from './util.js';
import { stageMeta } from './stages.js';
import { ANIMALS } from './animals.js';

const TAU = Math.PI * 2;

// ---------------- color helpers ----------------
const colCache = new Map();
function parseHex(hex) {
  if (hex[0] !== '#') return [255, 255, 255];
  let h = hex.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(hex, k) {
  const key = hex + '|' + k;
  let v = colCache.get(key);
  if (v) return v;
  const [r, g, b] = parseHex(hex);
  const f = (c) => Math.round(k <= 1 ? c * k : c + (255 - c) * Math.min(1, k - 1));
  v = `rgb(${f(r)},${f(g)},${f(b)})`;
  colCache.set(key, v);
  return v;
}
function alpha(hex, a) {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r},${g},${b},${clamp(a, 0, 1).toFixed(3)})`;
}
function mixHex(a, b, t) {
  const A = parseHex(a), B = parseHex(b);
  const f = (i) => Math.round(A[i] + (B[i] - A[i]) * t);
  return `rgb(${f(0)},${f(1)},${f(2)})`;
}
const h1 = (i, s) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ---------------- themes ----------------
const TH = {
  highway: {
    sky: ['#2a6cc4', '#79b1e8', '#c8dff6'], fog: '#bcd5ec',
    ground: '#6f7784', shoulder: '#9aa1aa', road: ['#59606a', '#43484f'],
    line: '#f4f6f8', edge: '#e6eaee', bank: '#8f98a2',
    sun: { x: 0.26, y: 0.42, r: 52, c: '#fff6dc' },
    win: 'day',
  },
  shinkansen: {
    sky: ['#2466c8', '#86bcf0', '#d6ebfd'], fog: '#cfe2f5',
    ground: '#6d7f6a', shoulder: '#b3b8bf', road: ['#989ca3', '#80868d'],
    line: '#e9edf2', edge: '#d6dbe1', bank: '#aab0b8', track: true,
    sun: { x: 0.26, y: 0.42, r: 48, c: '#fff8e8' },
    win: 'day',
  },
  ocean: {
    sky: ['#1b3a80', '#b8604e', '#ffa650'], fog: '#ffb98c',
    water: ['#e8a070', '#4a6f8c', '#1d4a76', '#0e2c54'], line: '#d9fbff',
    sun: { x: 0.56, y: 0.555, r: 66, c: '#fff2bc' },
    win: 'ocean',
  },
  skyway: {
    sky: ['#14409a', '#4d94dd', '#bfe4ff'], fog: '#c4e4ff',
    ground: '#cfe6ff', road: ['#3a76c6', '#1c468c'], line: '#a9f3ff', edge: '#8fe9ff', glow: true,
    sun: { x: 0.78, y: 0.16, r: 46, c: '#fffbe8' },
    win: 'day',
  },
  cyber: {
    sky: ['#05061a', '#170f3c', '#4d1f6e'], fog: '#241344',
    night: true, ground: '#141830', road: ['#232a40', '#0f1322'],
    line: '#35e8ff', edge: '#ff3fd0', glow: true,
    win: 'neon',
  },
  alpine: {
    sky: ['#3f6fb0', '#9fc0e0', '#e8f1fa'], fog: '#e6eef7',
    ground: '#e4eef8', shoulder: '#d5e3f2', road: ['#f6f9fd', '#e0eaf5'],
    line: '#8fb0d2', edge: '#9fb8d4', bank: '#f6faff',
    sun: { x: 0.74, y: 0.14, r: 40, c: '#ffffff' },
    win: 'snowy',
  },
  saturn: {
    sky: ['#03030c', '#0a0f2a', '#141a3a'], fog: '#0f1738',
    night: true, space: true, ground: '#232f4a', road: ['#42547e', '#1e2944'],
    line: '#8ff3ff', edge: '#c9a8ff', glow: true, bank: '#3a4a78',
    win: 'neon',
  },
};

// window pattern canvases
const winCanvas = new Map();
function getWinCanvas(kind) {
  let c = winCanvas.get(kind);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = 64;
  c.height = 96;
  const g = c.getContext('2d');
  const st = {
    day: ['#5b6878', '#232c38', ['#ffe28a', '#fff0c0'], 0.16],
    night: ['#141622', '#07080e', ['#ffd27a', '#7fe9ff'], 0.42],
    neon: ['#1a1430', '#080612', ['#ff59d8', '#42e8ff', '#ffe07a'], 0.42],
    ocean: ['#7c8aa0', '#2c3544', ['#ffe6a8'], 0.2],
    snowy: ['#8792a3', '#39434f', ['#ffe2a0'], 0.28],
  }[kind] || ['#5b6878', '#232c38', ['#ffe28a'], 0.16];
  g.fillStyle = st[0];
  g.fillRect(0, 0, 64, 96);
  const R = seeded(kind.length * 131 + 7);
  for (let r = 0; r < 8; r++) {
    for (let q = 0; q < 4; q++) {
      const lit = R() < st[3];
      g.fillStyle = lit ? st[2][Math.floor(R() * st[2].length)] : st[1];
      g.globalAlpha = lit ? 0.95 : 0.85;
      g.fillRect(q * 16 + 3, r * 12 + 3, 10, 6);
      g.globalAlpha = 1;
    }
  }
  winCanvas.set(kind, c);
  return c;
}

// ---------------- projection ----------------
const _v = new THREE.Vector3();
function makeProj(camera, W, H) {
  camera.updateMatrixWorld();
  const inv = camera.matrixWorldInverse;
  const f = H / 2 / Math.tan((camera.fov * Math.PI) / 360);
  const pr = {
    W, H, f,
    camX: camera.position.x,
    camY: camera.position.y,
    camZ: camera.position.z,
    p(x, y, z) {
      _v.set(x, y, z).applyMatrix4(inv);
      if (_v.z > -0.2) return null;
      const d = -_v.z;
      return { x: W / 2 + (_v.x * f) / d, y: H / 2 - (_v.y * f) / d, s: f / d, d };
    },
  };
  return pr;
}

function quad(ctx, a, b, c, d, fill) {
  if (!a || !b || !c || !d) return;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
function glow(ctx, x, y, r, color, a = 1) {
  if (r <= 0.5) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, alpha(color, 0.85 * a));
  g.addColorStop(0.45, alpha(color, 0.3 * a));
  g.addColorStop(1, alpha(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}
function box3(ctx, pr, cx, cy, cz, sx, sy, sz, col, opts = {}) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
  if (z1 > pr.camZ - 0.5) return null;
  const f00 = pr.p(x0, y0, z1), f10 = pr.p(x1, y0, z1), f11 = pr.p(x1, y1, z1), f01 = pr.p(x0, y1, z1);
  if (!f00 || !f10 || !f11 || !f01) return null;
  if (opts.fogF > 0.02) col = shade(col, 0);
  // side face
  if (pr.camX < x0) {
    const b00 = pr.p(x0, y0, z0), b01 = pr.p(x0, y1, z0);
    if (b00 && b01) quad(ctx, f00, b00, b01, f01, shade(col, 0.72));
  } else if (pr.camX > x1) {
    const b10 = pr.p(x1, y0, z0), b11 = pr.p(x1, y1, z0);
    if (b10 && b11) quad(ctx, f10, b10, b11, f11, shade(col, 0.72));
  }
  // top face
  if (pr.camY > y1) {
    const b01 = pr.p(x0, y1, z0), b11 = pr.p(x1, y1, z0);
    if (b01 && b11) quad(ctx, f01, f11, b11, b01, shade(col, 1.28));
  }
  // front face
  ctx.beginPath();
  ctx.moveTo(f00.x, f00.y);
  ctx.lineTo(f10.x, f10.y);
  ctx.lineTo(f11.x, f11.y);
  ctx.lineTo(f01.x, f01.y);
  ctx.closePath();
  if (opts.pattern) {
    const pat = ctx.createPattern(opts.pattern, 'repeat');
    if (pat && pat.setTransform) {
      const k = clamp((pr.f / Math.max(1, pr.camZ - z1)) * 0.095, 0.12, 3);
      try {
        pat.setTransform(new DOMMatrix().scale(k, k));
      } catch (e) {}
    }
    ctx.fillStyle = pat || col;
    ctx.fill();
    if (opts.tint) {
      ctx.fillStyle = opts.tint;
      ctx.fill();
    }
  } else {
    ctx.fillStyle = col;
    ctx.fill();
  }
  if (opts.fogF > 0.02) {
    ctx.fillStyle = alpha(opts.fog || '#ffffff', opts.fogF);
    ctx.fill();
  }
  if (opts.stroke) {
    ctx.strokeStyle = opts.stroke;
    ctx.lineWidth = opts.lw || 1;
    ctx.stroke();
  }
  return { f00, f10, f11, f01 };
}
function ell3(ctx, pr, x, y, z, r, fill, opts = {}) {
  const p = pr.p(x, y, z);
  if (!p) return null;
  const R = r * p.s;
  ctx.beginPath();
  if (opts.ellipse) ctx.ellipse(p.x, p.y, R * opts.ellipse[0], R * opts.ellipse[1], opts.rot || 0, 0, TAU);
  else ctx.arc(p.x, p.y, R, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (opts.stroke) {
    ctx.strokeStyle = opts.stroke;
    ctx.lineWidth = opts.lw || 1;
    ctx.stroke();
  }
  return p;
}

// =========================================================
// BACKDROPS (screen space)
// =========================================================
function drawBackdrop(ctx, W, H, id, horizonY, camX, camY, t, gs) {
  const th = TH[id];
  const hy = clamp(horizonY, H * 0.2, H * 0.75);
  const g = ctx.createLinearGradient(0, 0, 0, hy + 40);
  g.addColorStop(0, th.sky[0]);
  g.addColorStop(0.55, th.sky[1]);
  g.addColorStop(1, th.sky[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // sun / moon glow
  if (th.sun) {
    const sx = W * th.sun.x - camX * 14, sy = hy - (id === 'ocean' ? 6 : hy * 0.42 - H * 0.08);
    const R = th.sun.r * (W / 390);
    glow(ctx, sx, sy, R * 4.2, th.sun.c, 0.5);
    ctx.fillStyle = th.sun.c;
    ctx.beginPath();
    ctx.arc(sx, sy, R * 0.5, 0, TAU);
    ctx.fill();
  }
  // stars for night / space
  if (th.night) {
    const R = seeded(id.length * 77 + 3);
    ctx.save();
    for (let i = 0; i < 130; i++) {
      const x = (R() * 1.4 - 0.2) * W - camX * 6 * (0.4 + R());
      const y = R() * hy * 0.95;
      const tw = 0.5 + 0.5 * Math.sin(t * (1 + R() * 2) + i);
      ctx.fillStyle = `rgba(230,238,255,${0.35 + tw * 0.6})`;
      const s = 0.8 + R() * 1.6;
      ctx.fillRect(mod(x, W), y, s, s);
    }
    ctx.restore();
  }

  const px = -camX * 10;
  if (id === 'shinkansen') {
    // Mt Fuji + ridges
    const bx = -160 + px * 0.6, by = hy + 4;
    const fw = W * 1.25, fh = H * 0.24;
    ctx.fillStyle = '#8fa9cf';
    ctx.beginPath();
    ctx.moveTo(bx - fw / 2, by);
    ctx.quadraticCurveTo(bx - fw * 0.12, by - fh * 0.75, bx, by - fh);
    ctx.quadraticCurveTo(bx + fw * 0.12, by - fh * 0.75, bx + fw / 2, by);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f4f8ff';
    ctx.beginPath();
    ctx.moveTo(bx - fw * 0.15, by - fh * 0.66);
    ctx.lineTo(bx, by - fh);
    ctx.lineTo(bx + fw * 0.15, by - fh * 0.66);
    ctx.lineTo(bx + fw * 0.06, by - fh * 0.62);
    ctx.lineTo(bx - fw * 0.05, by - fh * 0.7);
    ctx.closePath();
    ctx.fill();
    // ridges
    ctx.fillStyle = '#9db6d6';
    for (const [rx, rw, rh] of [[0.08, 0.3, 0.08], [0.85, 0.34, 0.1], [0.45, 0.22, 0.055]]) {
      const x = rx * W + px * 0.8;
      ctx.beginPath();
      ctx.moveTo(x - rw * W, by);
      ctx.lineTo(x, by - rh * H);
      ctx.lineTo(x + rw * W, by);
      ctx.closePath();
      ctx.fill();
    }
    drawClouds(ctx, W, hy, t, camX, 6, '#ffffff', 0.75);
  } else if (id === 'highway') {
    // pale far skyline + clouds
    ctx.fillStyle = 'rgba(160,185,215,0.55)';
    const R = seeded(11);
    for (let i = 0; i < 26; i++) {
      const bw = 14 + R() * 26, bh = 14 + R() * 46;
      const x = mod(i * 34 + R() * 18 + px * 0.5, W + 60) - 30;
      ctx.fillRect(x, hy - bh, bw, bh + 4);
    }
    drawClouds(ctx, W, hy, t, camX, 4, '#ffffff', 0.6);
  } else if (id === 'ocean') {
    // islands + sunset clouds
    ctx.fillStyle = '#6a4658';
    for (const [rx, rw, rh] of [[0.16, 0.2, 0.035], [0.82, 0.26, 0.05], [0.52, 0.12, 0.02]]) {
      const x = rx * W + px * 0.7;
      ctx.beginPath();
      ctx.moveTo(x - rw * W, hy);
      ctx.quadraticCurveTo(x - rw * W * 0.3, hy - rh * H * 1.6, x, hy - rh * H);
      ctx.quadraticCurveTo(x + rw * W * 0.4, hy - rh * H * 1.4, x + rw * W, hy);
      ctx.closePath();
      ctx.fill();
    }
    drawClouds(ctx, W, hy, t, camX, 7, '#ffc088', 0.6, true);
  } else if (id === 'skyway') {
    // high cloud banks + cloud sea edge
    drawClouds(ctx, W, hy, t, camX, 6, '#ffffff', 0.85, true);
    for (let i = 0; i < 9; i++) {
      const x = mod(i * 62 + px * 0.9, W + 120) - 60;
      const r = 34 + ((i * 37) % 26);
      const cg = ctx.createRadialGradient(x, hy + 14, r * 0.1, x, hy + 14, r * 1.3);
      cg.addColorStop(0, 'rgba(255,255,255,0.95)');
      cg.addColorStop(0.6, 'rgba(235,246,255,0.55)');
      cg.addColorStop(1, 'rgba(235,246,255,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(x, hy + 14, r * 1.3, r * 0.5, 0, 0, TAU);
      ctx.fill();
    }
  } else if (id === 'cyber') {
    // moon glow + far neon skyline
    glow(ctx, W * 0.18 - camX * 12, hy * 0.42, W * 0.3, '#cfd6ff', 0.55);
    ctx.fillStyle = '#cfd6ff';
    ctx.beginPath();
    ctx.arc(W * 0.18 - camX * 12, hy * 0.42, W * 0.045, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#0d0a24';
    const R = seeded(22);
    for (let i = 0; i < 30; i++) {
      const bw = 18 + R() * 30, bh = 26 + R() * 90;
      const x = mod(i * 40 + R() * 20 + px * 0.6, W + 80) - 40;
      ctx.fillRect(x, hy - bh, bw, bh + 4);
      const c = ['#ff3fd0', '#35e8ff', '#ffe14a', '#b07bff'][i % 4];
      ctx.fillStyle = alpha(c, 0.55);
      ctx.fillRect(x + 4, hy - bh * 0.6, bw - 8, 3);
      ctx.fillStyle = '#0d0a24';
    }
    ctx.fillStyle = 'rgba(255,63,208,0.14)';
    ctx.fillRect(0, hy - 50, W, 50);
  } else if (id === 'alpine') {
    // snowy peaks
    const peaks = [[0.12, 0.26, 0.2], [0.88, 0.3, 0.23], [0.45, 0.2, 0.14], [0.66, 0.24, 0.17]];
    for (const [rx, rw, rh] of peaks) {
      const x = rx * W + px * 0.7;
      ctx.fillStyle = '#b9cde4';
      ctx.beginPath();
      ctx.moveTo(x - rw * W, hy + 4);
      ctx.lineTo(x, hy - rh * H);
      ctx.lineTo(x + rw * W, hy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f6faff';
      ctx.beginPath();
      ctx.moveTo(x - rw * W * 0.34, hy - rh * H * 0.66);
      ctx.lineTo(x, hy - rh * H);
      ctx.lineTo(x + rw * W * 0.34, hy - rh * H * 0.66);
      ctx.lineTo(x + rw * W * 0.12, hy - rh * H * 0.6);
      ctx.lineTo(x - rw * W * 0.08, hy - rh * H * 0.7);
      ctx.closePath();
      ctx.fill();
    }
    drawClouds(ctx, W, hy, t, camX, 5, '#ffffff', 0.45, true);
  } else if (id === 'saturn') {
    // Saturn planet + rings
    const R0 = Math.min(W * 0.34, hy * 0.62, H * 0.3);
    const sx = W * 1.0 - camX * 16, sy = hy - R0 * 0.92;
    // ring back half
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.32);
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = ['rgba(236,214,164,0.55)', 'rgba(214,184,130,0.42)', 'rgba(240,228,198,0.32)'][k];
      ctx.lineWidth = R0 * (0.16 - k * 0.035);
      ctx.beginPath();
      ctx.ellipse(0, 0, R0 * (1.55 - k * 0.14), R0 * (1.55 - k * 0.14) * 0.3, 0, 0, TAU);
      ctx.stroke();
    }
    // planet
    const pg = ctx.createLinearGradient(-R0, -R0, R0, R0);
    pg.addColorStop(0, '#f2e4c0');
    pg.addColorStop(0.45, '#d9bd88');
    pg.addColorStop(0.75, '#a98652');
    pg.addColorStop(1, '#4a3a26');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(0, 0, R0, 0, TAU);
    ctx.fill();
    // bands
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R0, 0, TAU);
    ctx.clip();
    for (let b = 0; b < 7; b++) {
      ctx.fillStyle = ['rgba(250,235,200,0.25)', 'rgba(150,112,66,0.25)', 'rgba(230,205,160,0.3)'][b % 3];
      ctx.fillRect(-R0, -R0 + (b * R0 * 2) / 7, R0 * 2, R0 * 0.16);
    }
    ctx.restore();
    // ring front
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = ['rgba(236,214,164,0.6)', 'rgba(214,184,130,0.45)', 'rgba(240,228,198,0.3)'][k];
      ctx.lineWidth = R0 * (0.1 - k * 0.02);
      ctx.beginPath();
      ctx.ellipse(0, 0, R0 * (1.5 - k * 0.1), R0 * (1.5 - k * 0.1) * 0.3, 0, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();
    glow(ctx, sx, sy, R0 * 2.2, '#8fa8ff', 0.22);
    // tiny moon
    ctx.fillStyle = '#cfc8ba';
    ctx.beginPath();
    ctx.arc(W * 0.1 - camX * 12, hy * 0.5, 9, 0, TAU);
    ctx.fill();
  }
}

function drawClouds(ctx, W, hy, t, camX, n, color, a, streak = false) {
  const R = seeded(n * 97 + 5);
  const [cr, cg, cb] = parseHex(color);
  ctx.save();
  for (let i = 0; i < n; i++) {
    const cx = mod(R() * (W + 300) - camX * 6 * (0.5 + R()) + t * 4 * (0.3 + R()), W + 300) - 150;
    const cy = hy * (0.16 + R() * 0.5);
    const rw = 70 + R() * 100;
    const aa = a * (0.55 + R() * 0.4);
    for (let k = 0; k < 4; k++) {
      const px = cx + (k - 1.5) * rw * 0.4;
      const py = cy + Math.sin(k * 1.7 + i) * rw * 0.06;
      const rr = rw * (0.46 + 0.12 * (k % 2));
      const g = ctx.createRadialGradient(px, py, rr * 0.08, px, py, rr);
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${aa.toFixed(3)})`);
      g.addColorStop(0.55, `rgba(${cr},${cg},${cb},${(aa * 0.4).toFixed(3)})`);
      g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(px, py, rr, rr * (streak ? 0.34 : 0.46), 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

// =========================================================
// GROUND / ROAD
// =========================================================
function drawDashes(ctx, pr, worldZ, farD, xs, w, color, on = 3, off = 5, glowR = 0) {
  const period = on + off;
  const camZ = pr.camZ;
  const endM = worldZ + farD;
  ctx.save();
  if (glowR) {
    ctx.shadowColor = color;
    ctx.shadowBlur = glowR;
  }
  ctx.fillStyle = color;
  // skip dashes that are behind the camera bottom (z near camZ)
  let d = Math.floor(worldZ / period) * period;
  while (d < endM) {
    const zA = worldZ - d;
    const zB = worldZ - (d + on);
    if (zA > camZ - 1.0) {
      d += period;
      continue;
    }
    for (const x of xs) {
      const a = pr.p(x - w / 2, 0.02, zA), b = pr.p(x + w / 2, 0.02, zA), c = pr.p(x + w / 2, 0.02, zB), e = pr.p(x - w / 2, 0.02, zB);
      if (!a || !b || !c || !e) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(e.x, e.y);
      ctx.closePath();
      ctx.fill();
    }
    d += period;
  }
  ctx.restore();
}

function drawGround(ctx, pr, id, worldZ, hy, t) {
  const th = TH[id];
  const W = pr.W, H = pr.H;
  const camZ = pr.camZ;
  const farZ = -1350;
  const nearZ = camZ - 2.6;
  const farD = 900;
  if (id === 'ocean') {
    // water
    const y0 = hy;
    const wg = ctx.createLinearGradient(0, y0, 0, H);
    wg.addColorStop(0, '#f0a870');
    wg.addColorStop(0.1, '#9a7f88');
    wg.addColorStop(0.3, '#3a6288');
    wg.addColorStop(0.65, '#1d4a76');
    wg.addColorStop(1, '#0e2c54');
    ctx.fillStyle = wg;
    ctx.fillRect(0, y0, W, H - y0);
    // sun glitter column
    const sunX = W * th.sun.x - pr.camX * 14;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < 26; j++) {
      const u = j / 26;
      const yy = y0 + Math.pow(u, 2.0) * (H - y0);
      const ww = (18 + u * 150) * (0.5 + 0.5 * Math.sin(t * 3 + j * 1.7));
      ctx.fillStyle = `rgba(255,224,156,${0.42 * (1 - u * 0.75)})`;
      ctx.fillRect(sunX - ww / 2 + Math.sin(t * 1.4 + j) * 8 * u, yy, ww, 1.5 + u * 3.5);
    }
    ctx.restore();
    // rolling wave streaks
    ctx.save();
    for (let j = 0; j < 34; j++) {
      const u = (j + 0.5) / 34;
      const yy = y0 + Math.pow(u, 2.2) * (H - y0) + 2;
      const ph = t * (1.2 + u * 2) + j * 1.3 - worldZ * 0.02 * (0.4 + u);
      const seg = W / 9;
      for (let k = 0; k < 9; k++) {
        const xx = mod(k * seg + Math.sin(ph + k) * 20 + j * 37, W + 120) - 60;
        const ww = seg * (0.25 + u * 0.5);
        ctx.fillStyle = `rgba(210,235,250,${0.05 + u * 0.13})`;
        ctx.fillRect(xx, yy, ww, 1 + u * 2.5);
      }
    }
    ctx.restore();
    // lane glow (pseudo 3D strips)
    drawDashes(ctx, pr, worldZ, 700, [-1.1, 1.1], 0.16, '#d9fbff', 3.2, 4.5, 14);
    for (const ex of [-3.05, 3.05]) {
      const a = pr.p(ex - 0.05, 0.03, nearZ), b = pr.p(ex + 0.05, 0.03, nearZ), c = pr.p(ex + 0.05, 0.03, -900), e = pr.p(ex - 0.05, 0.03, -900);
      quad(ctx, a, b, c, e, 'rgba(191,244,255,0.55)');
    }
    return;
  }

  // ground plane (full width)
  const gy = -0.06;
  const gNearL = pr.p(-120, gy, nearZ), gNearR = pr.p(120, gy, nearZ);
  ctx.fillStyle = th.ground;
  ctx.fillRect(0, hy, W, H - hy);
  // gradient near
  const gg = ctx.createLinearGradient(0, hy, 0, H);
  gg.addColorStop(0, alpha(th.fog, 0.75));
  gg.addColorStop(0.18, alpha(th.fog, 0.15));
  gg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gg;
  ctx.fillRect(0, hy, W, H - hy);

  // side shoulders
  if (th.shoulder) {
    for (const s of [-1, 1]) {
      const a = pr.p(s * 4.2, 0, nearZ), b = pr.p(s * 6.1, 0, nearZ), c = pr.p(s * 6.1, 0, -1000), e = pr.p(s * 4.2, 0, -1000);
      quad(ctx, a, b, c, e, th.shoulder);
    }
  }
  // road surface
  const rA = pr.p(-4.2, 0, nearZ), rB = pr.p(4.2, 0, nearZ), rC = pr.p(4.2, 0, -1200), rD = pr.p(-4.2, 0, -1200);
  if (rA && rB && rC && rD) {
    const rg = ctx.createLinearGradient(0, rC.y, 0, rA.y);
    rg.addColorStop(0, mixHex(th.road[1], th.fog, 0.85));
    rg.addColorStop(0.25, mixHex(th.road[1], th.fog, 0.35));
    rg.addColorStop(1, th.road[1]);
    quad(ctx, rA, rB, rC, rD, rg);
    // subtle center lighter band
    const cA = pr.p(-2.9, 0, nearZ), cB = pr.p(2.9, 0, nearZ), cC = pr.p(2.9, 0, -900), cD = pr.p(-2.9, 0, -900);
    quad(ctx, cA, cB, cC, cD, alpha(th.road[0], 0.25));
  }
  // edge lines
  for (const ex of [-3.58, 3.58]) {
    const a = pr.p(ex - 0.07, 0.012, nearZ), b = pr.p(ex + 0.07, 0.012, nearZ), c = pr.p(ex + 0.07, 0.012, -1100), e = pr.p(ex - 0.07, 0.012, -1100);
    quad(ctx, a, b, c, e, th.edge);
  }

  if (id === 'shinkansen') {
    // ballast bands per lane
    for (const lx of [-2.2, 0, 2.2]) {
      const a = pr.p(lx - 1.04, 0.01, nearZ), b = pr.p(lx + 1.04, 0.01, nearZ), c = pr.p(lx + 0.75, 0.01, -900), e = pr.p(lx - 0.75, 0.01, -900);
      quad(ctx, a, b, c, e, 'rgba(96,86,74,0.55)');
    }
    // sleepers
    ctx.save();
    ctx.fillStyle = 'rgba(48,38,30,0.85)';
    const camZn = camZ;
    let d = Math.floor(worldZ / 1.3) * 1.3;
    let n = 0;
    while (n < 150 && d < worldZ + 420) {
      const z = worldZ - d;
      if (z < camZn - 1.5) {
        const sc = pr.f / Math.max(1.5, camZn - z);
        if (sc > 26) break;
        for (const lx of [-2.2, 0, 2.2]) {
          const a = pr.p(lx - 0.92, 0.015, z), b = pr.p(lx + 0.92, 0.015, z), c = pr.p(lx + 0.92, 0.015, z - 0.22), e = pr.p(lx - 0.92, 0.015, z - 0.22);
          quad(ctx, a, b, c, e, 'rgba(48,38,30,0.8)');
        }
      }
      d += 1.3;
      n++;
    }
    ctx.restore();
    // rails
    for (const lx of [-2.2, 0, 2.2]) {
      for (const o of [-0.55, 0.55]) {
        const a = pr.p(lx + o - 0.055, 0.05, nearZ), b = pr.p(lx + o + 0.055, 0.05, nearZ), c = pr.p(lx + o + 0.045, 0.05, -1000), e = pr.p(lx + o - 0.045, 0.05, -1000);
        quad(ctx, a, b, c, e, '#20252c');
        const a2 = pr.p(lx + o - 0.018, 0.062, nearZ), b2 = pr.p(lx + o + 0.018, 0.062, nearZ), c2 = pr.p(lx + o + 0.014, 0.062, -900), e2 = pr.p(lx + o - 0.014, 0.062, -900);
        quad(ctx, a2, b2, c2, e2, 'rgba(210,220,230,0.85)');
      }
    }
    // deck side walls (raised)
    for (const s of [-1, 1]) {
      const t0 = pr.p(s * 4.25, 1.0, nearZ), t1 = pr.p(s * 4.62, 1.0, nearZ), f0 = pr.p(s * 4.25, 1.0, -900), f1 = pr.p(s * 4.62, 1.0, -900);
      const b0 = pr.p(s * 4.25, 0, nearZ), b1 = pr.p(s * 4.62, 0, nearZ);
      if (t0 && t1 && f0 && f1 && b0 && b1) {
        quad(ctx, t0, t1, f1, f0, '#b9bec6');
        quad(ctx, s < 0 ? t0 : t1, s < 0 ? b0 : b1, s < 0 ? b0 : b1, s < 0 ? t0 : t1, 'rgba(0,0,0,0)');
      }
      // inner wall face
      const wi0 = pr.p(s * 4.25, 0, nearZ), wi1 = pr.p(s * 4.25, 1.0, nearZ), wi2 = pr.p(s * 4.25, 1.0, -900), wi3 = pr.p(s * 4.25, 0, -900);
      quad(ctx, wi0, wi1, wi2, wi3, '#9aa0a8');
    }
    return;
  }

  // lane dashes
  const glowR = th.glow ? 12 : 0;
  drawDashes(ctx, pr, worldZ, 800, [-1.1, 1.1], 0.15, th.line, 3.2, 4.8, glowR);

  if (id === 'highway') {
    // guard rails (long boxes at x ±4.12, h 0.3 at y 0.72)
    for (const s of [-1, 1]) {
      const a = pr.p(s * 4.12 - 0.05, 0.57, nearZ), b = pr.p(s * 4.12 + 0.05, 0.57, nearZ), c = pr.p(s * 4.12 + 0.05, 0.57, -700), e = pr.p(s * 4.12 - 0.05, 0.57, -700);
      const a2 = pr.p(s * 4.12 - 0.05, 0.87, nearZ), b2 = pr.p(s * 4.12 + 0.05, 0.87, nearZ), c2 = pr.p(s * 4.12 + 0.05, 0.87, -700), e2 = pr.p(s * 4.12 - 0.05, 0.87, -700);
      quad(ctx, a, b, c, e, '#c2c9cf');
      quad(ctx, a2, b2, c2, e2, '#e6ebef');
    }
    // reflector studs
    drawDashes(ctx, pr, worldZ, 400, [-1.1, 1.1], 0.12, '#ffd24a', 0.4, 6.1, 8);
  } else if (id === 'cyber') {
    // neon edges
    for (const s of [-1, 1]) {
      const col = s < 0 ? th.edge : th.line;
      ctx.save();
      ctx.shadowColor = col;
      ctx.shadowBlur = 14;
      const a = pr.p(s * 3.86 - 0.07, 0.01, nearZ), b = pr.p(s * 3.86 + 0.07, 0.01, nearZ), c = pr.p(s * 3.86 + 0.05, 0.01, -900), e = pr.p(s * 3.86 - 0.05, 0.01, -900);
      quad(ctx, a, b, c, e, col);
      ctx.restore();
    }
    // wet reflections blobs
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const u = (i + 0.5) / 6;
      const p = pr.p((i % 2 ? 1 : -1) * (1.3 + (i % 3) * 0.8), 0.01, -4 - u * 40);
      if (p) glow(ctx, p.x, p.y, p.s * 2.2, i % 2 ? '#35e8ff' : '#ff3fd0', 0.12);
    }
    ctx.restore();
  } else if (id === 'skyway') {
    // glowing edges
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.shadowColor = th.edge;
      ctx.shadowBlur = 14;
      const a = pr.p(s * 3.86 - 0.09, 0.02, nearZ), b = pr.p(s * 3.86 + 0.09, 0.02, nearZ), c = pr.p(s * 3.86 + 0.05, 0.02, -900), e = pr.p(s * 3.86 - 0.05, 0.02, -900);
      quad(ctx, a, b, c, e, '#d9f6ff');
      ctx.restore();
    }
  } else if (id === 'alpine') {
    // snow banks: dotted lumps along edges
    const period = 4;
    let d = Math.floor((worldZ - 10) / period) * period;
    while (d < worldZ + 160) {
      const z = worldZ - d;
      if (z < camZ - 1.5) {
        for (const s of [-1, 1]) ell3(ctx, pr, s * 4.7, 0.05, z, 0.6, '#f8fcff', { ellipse: [1.1, 0.55] });
      }
      d += period;
    }
  } else if (id === 'saturn') {
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.shadowColor = th.edge;
      ctx.shadowBlur = 12;
      const a = pr.p(s * 3.86 - 0.07, 0.02, nearZ), b = pr.p(s * 3.86 + 0.07, 0.02, nearZ), c = pr.p(s * 3.86 + 0.04, 0.02, -900), e = pr.p(s * 3.86 - 0.04, 0.02, -900);
      quad(ctx, a, b, c, e, s < 0 ? '#c9a8ff' : '#c9a8ff');
      ctx.restore();
    }
  }
}

// =========================================================
// PROPS
// =========================================================
function fogOf(pr, z, near = 90, far = 620) {
  const dist = pr.camZ - z;
  return clamp((dist - near) / far, 0, 0.94);
}

function drawProps(ctx, pr, id, worldZ, t) {
  const th = TH[id];
  if (id === 'highway') propsCity(ctx, pr, th, worldZ, 100, 0, 760, 'ridge');
  else if (id === 'shinkansen') propsCity(ctx, pr, th, worldZ, 115, 0, 760, 'viaduct');
  else if (id === 'ocean') propsOcean(ctx, pr, th, worldZ, t);
  else if (id === 'skyway') propsSkyway(ctx, pr, th, worldZ, t);
  else if (id === 'cyber') propsCyber(ctx, pr, th, worldZ, t);
  else if (id === 'alpine') propsAlpine(ctx, pr, th, worldZ, t);
  else if (id === 'saturn') propsSaturn(ctx, pr, th, worldZ, t);
}

function drawBuilding(ctx, pr, x, z, w, h, d, kind, baseY, fogF, fogHex) {
  if (pr.camZ - z < -1100) return;
  const pat = getWinCanvas(kind);
  box3(ctx, pr, x, baseY + h / 2, z, w, h, d, '#4a5568', { pattern: pat, fogF, fog: fogHex });
}

function propsCity(ctx, pr, th, worldZ, S, baseY, farD, mode) {
  const camZ = pr.camZ;
  const i0 = Math.floor((worldZ - 20) / S), i1 = Math.floor((worldZ + farD) / S);
  for (let i = i1; i >= i0; i--) {
    const z = worldZ - i * S;
    const dist = camZ - z;
    if (dist < -60 || dist > farD + camZ) continue;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        if (k === 1 && h1(i * 3 + k, side + 5) < 0.45) continue;
        const w = 11 + h1(i + k * 7, side + 1) * 10;
        const h = 16 + h1(i * 5 + k, side + 2) * 46;
        const d = 10 + h1(i * 2 + k, side + 3) * 8;
        const x = side * (mode === 'viaduct' ? 16 + k * 16 + h1(i + k, side + 4) * 8 : 13 + k * 13 + h1(i + k, side + 4) * 7);
        const zz = z - k * (mode === 'viaduct' ? 16 : 13);
        drawBuilding(ctx, pr, x, zz, w, h, d, th.win, mode === 'viaduct' ? baseY - 36 : -0.1, fogOf(pr, zz, 60, 700), th.fog);
      }
    }
  }
  if (mode === 'viaduct') {
    // catenary poles + wires
    const PS = 90;
    const j0 = Math.floor((worldZ - 20) / PS), j1 = Math.floor((worldZ + 700) / PS);
    for (let j = j0; j <= j1; j++) {
      const z = worldZ - j * PS;
      if (camZ - z < 1.5) continue;
      const f = fogOf(pr, z, 80, 500);
      for (const s of [-1, 1]) {
        box3(ctx, pr, s * 4.95, 3.6, z, 0.16, 7.2, 0.16, mixHex('#8d96a0', th.fog, f));
        box3(ctx, pr, s * 3.75, 6.35, z, 2.4, 0.12, 0.12, mixHex('#8d96a0', th.fog, f));
      }
    }
    // wires (straight projected lines)
    ctx.save();
    ctx.strokeStyle = 'rgba(40,46,56,0.8)';
    ctx.lineWidth = 1.2;
    for (const lx of [-2.2, 0, 2.2]) {
      for (const wy of [5.95, 6.38]) {
        const a = pr.p(lx, wy, camZ - 3), b = pr.p(lx, wy, -900);
        if (a && b) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
    // piers
    const PS2 = 100;
    const p0 = Math.floor((worldZ - 20) / PS2), p1 = Math.floor((worldZ + 600) / PS2);
    for (let j = p1; j >= p0; j--) {
      const z = worldZ - j * PS2;
      if (camZ - z < 2) continue;
      const f = fogOf(pr, z, 60, 600);
      box3(ctx, pr, 0, -9.4, z, 3.4, 15, 2.2, mixHex('#8d939b', th.fog, f));
    }
  } else if (mode === 'ridge') {
    // streetlight arches every 125 m
    const PS = 125;
    const j0 = Math.floor((worldZ - 20) / PS), j1 = Math.floor((worldZ + 760) / PS);
    for (let j = j1; j >= j0; j--) {
      const z = worldZ - j * PS;
      if (camZ - z < 2) continue;
      const f = fogOf(pr, z, 80, 560);
      const pm = mixHex('#8a949e', th.fog, f);
      for (const s of [-4.4, 4.4]) box3(ctx, pr, s, 3.4, z, 0.2, 6.8, 0.2, pm);
      box3(ctx, pr, 0, 6.8, z, 9.2, 0.22, 0.24, pm);
      for (const lx of [-2.2, 0, 2.2]) {
        const p = pr.p(lx, 6.62, z);
        if (p) {
          const s2 = pr.f / Math.max(1, camZ - z);
          glow(ctx, p.x, p.y, Math.max(3, s2 * 1.1), '#ffe9b0', 0.5 * (1 - f));
          ctx.fillStyle = mixHex('#fff4d6', th.fog, f);
          ctx.fillRect(p.x - Math.max(2, s2 * 0.42), p.y - Math.max(1, s2 * 0.05), Math.max(4, s2 * 0.84), Math.max(1.5, s2 * 0.1));
        }
      }
    }
    // sound barrier segments (every 3rd cell on alternating side)
    const BS = 130;
    const b0 = Math.floor((worldZ - 20) / BS), b1 = Math.floor((worldZ + 500) / BS);
    for (let j = b1; j >= b0; j--) {
      if (j % 2 === 0) continue;
      const z = worldZ - j * BS;
      if (camZ - z < 2) continue;
      const f = fogOf(pr, z, 60, 500);
      const s = j % 4 === 1 ? -1 : 1;
      ctx.save();
      ctx.globalAlpha = 0.84;
      box3(ctx, pr, s * 5.9, 1.55, z, 0.2, 3.1, 22, mixHex('#8fa7bd', th.fog, f));
      ctx.restore();
    }
    // sign gantries every 2 cells
    const GS = 200;
    const g0 = Math.floor((worldZ - 10) / GS), g1 = Math.floor((worldZ + 520) / GS);
    for (let j = g1; j >= g0; j--) {
      const z = worldZ - j * GS;
      if (camZ - z < 3) continue;
      const f = fogOf(pr, z, 80, 460);
      const pm = mixHex('#8a949e', th.fog, f);
      for (const s of [-4.8, 4.8]) box3(ctx, pr, s, 3.6, z, 0.3, 7.2, 0.3, pm);
      box3(ctx, pr, 0, 6.9, z, 10.4, 0.5, 0.4, pm);
      box3(ctx, pr, -1.9, 5.7, z + 0.2, 2.7, 1.5, 0.12, mixHex('#0a7a3c', th.fog, f));
      box3(ctx, pr, 1.9, 5.7, z + 0.2, 2.7, 1.5, 0.12, mixHex('#0b5ea8', th.fog, f));
    }
  }
}

function propsOcean(ctx, pr, th, worldZ, t) {
  const camZ = pr.camZ;
  // channel buoys every 80 m
  const S = 80;
  const i0 = Math.floor((worldZ - 10) / S), i1 = Math.floor((worldZ + 520) / S);
  for (let i = i1; i >= i0; i--) {
    const z = worldZ - i * S;
    if (camZ - z < 1.5) continue;
    const f = fogOf(pr, z, 80, 480);
    const bob = Math.sin(t * 2 + i) * 0.1;
    for (const s of [-1, 1]) {
      const col = s < 0 ? '#ff5a2a' : '#28d26a';
      box3(ctx, pr, s * 7.2, 0.18 + bob, z, 1.0, 0.4, 1.0, mixHex(col, th.fog, f));
      ell3(ctx, pr, s * 7.2, 0.95 + bob, z, 0.42, mixHex(col, th.fog, f));
      const p = pr.p(s * 7.2, 1.6 + bob, z);
      if (p) glow(ctx, p.x, p.y, Math.max(2, p.s * 0.9), col, 0.65 * (1 - f));
    }
  }
  // lighthouses every 400 m (offset 200)
  const LS = 400;
  const l0 = Math.floor((worldZ + 60) / LS), l1 = Math.floor((worldZ + 900) / LS);
  for (let j = l1; j >= l0; j--) {
    const z = worldZ - (j * LS + 200);
    if (camZ - z < 4) continue;
    const f = fogOf(pr, z, 100, 800);
    const s = j % 2 ? 1 : -1;
    const x = s * 26;
    box3(ctx, pr, x, 0.8, z, 14, 3.2, 10, mixHex('#4a4f58', th.fog, f));
    box3(ctx, pr, x, 7.4, z, 2.6, 12, 2.6, mixHex('#f2f4f6', th.fog, f));
    box3(ctx, pr, x, 5.6, z, 2.8, 2.0, 2.8, mixHex('#d23b3b', th.fog, f));
    ell3(ctx, pr, x, 14.4, z, 1.0, '#fff2b0');
    const p = pr.p(x, 14.4, z);
    if (p) glow(ctx, p.x, p.y, p.s * 3, '#ffe08a', 0.6 * (1 - f));
  }
  // far container ships
  const SS = 400;
  const s0 = Math.floor((worldZ + 100) / SS), s1 = Math.floor((worldZ + 1100) / SS);
  for (let j = s1; j >= s0; j--) {
    const z = worldZ - (j * SS + 40);
    if (camZ - z < 5) continue;
    const f = fogOf(pr, z, 140, 860);
    const s = j % 2 ? 1 : -1;
    const x = s * (36 + (j % 3) * 8);
    box3(ctx, pr, x, 1.8, z, 9, 4, 40, mixHex('#7c2d26', th.fog, f));
    box3(ctx, pr, x, 4.2, z, 8.6, 1.0, 40, mixHex('#dfe3e8', th.fog, f));
    const cols = ['#d23b3b', '#2f6fd0', '#3fa66b', '#e3a41d', '#f2f4f6'];
    for (let r = 0; r < 6; r++) box3(ctx, pr, x, 6.0, z - 12 + r * 5, 7.4, 2.3, 4.2, mixHex(cols[(r + j) % 5], th.fog, f));
    box3(ctx, pr, x, 8.6, z + 16, 7, 7, 5, mixHex('#f2f4f6', th.fog, f));
  }
}

function arch2D(ctx, pr, x, y, z, R, col, glowR, squash = 0.62) {
  const c = pr.p(x, y, z);
  if (!c) return;
  const rx = R * c.s, ry = R * c.s * squash;
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = Math.max(1.2, c.s * 0.16);
  if (glowR) {
    ctx.shadowColor = col;
    ctx.shadowBlur = glowR;
  }
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, rx, ry, 0, Math.PI, TAU);
  ctx.stroke();
  ctx.restore();
}

function propsSkyway(ctx, pr, th, worldZ, t) {
  const camZ = pr.camZ;
  const W2 = pr.W / 2;
  const hzp = pr.p(0, 0, -9000);
  const hy = hzp ? hzp.y : pr.H * 0.42;
  // cloud puffs floating below the bridge (kept under the horizon band so the deck stays clear)
  const CS = 58;
  const c0 = Math.floor((worldZ - 10) / CS), c1 = Math.floor((worldZ + 700) / CS);
  for (let i = c1; i >= c0; i--) {
    const z = worldZ - i * CS;
    if (camZ - z < 2) continue;
    const f = fogOf(pr, z, 120, 640);
    for (let k = 0; k < 2; k++) {
      const s = h1(i * 2 + k, 3) < 0.5 ? -1 : 1;
      const x = s * (13 + h1(i + k, 4) * 26);
      const y = -12 + h1(i * 3 + k, 5) * 7;
      const p = pr.p(x, y, z);
      if (!p || p.y < hy + 8) continue;
      const r = Math.min(150, (8 + h1(i + k * 9, 6) * 10) * p.s * 0.5);
      if (r < 1) continue;
      if (Math.abs(p.x - W2) < 4.6 * p.s + r * 1.05) continue;
      const cg = ctx.createRadialGradient(p.x, p.y, r * 0.05, p.x, p.y, r);
      cg.addColorStop(0, `rgba(255,255,255,${(0.9 * (1 - f)).toFixed(3)})`);
      cg.addColorStop(0.55, `rgba(228,244,255,${(0.5 * (1 - f)).toFixed(3)})`);
      cg.addColorStop(1, 'rgba(228,244,255,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * 0.5, 0, 0, TAU);
      ctx.fill();
    }
  }
  // light arches every 62 m
  const AS = 62;
  const a0 = Math.floor((worldZ - 10) / AS), a1 = Math.floor((worldZ + 640) / AS);
  for (let i = a1; i >= a0; i--) {
    const z = worldZ - i * AS;
    if (camZ - z < 2) continue;
    const f = fogOf(pr, z, 100, 560);
    const col = i % 2 ? '#8fe9ff' : '#c9a8ff';
    arch2D(ctx, pr, 0, 0.05, z, 4.5, mixHex(col, th.fog, f), 10 * (1 - f), 0.62);
  }
  // traffic lights
  const TS = 67;
  const t0 = Math.floor((worldZ - 10) / TS), t1 = Math.floor((worldZ + 420) / TS);
  for (let i = t1; i >= t0; i--) {
    const z = worldZ - i * TS;
    if (camZ - z < 2) continue;
    const f = fogOf(pr, z, 80, 420);
    for (const s of [-1, 1]) {
      const p = pr.p(s * (8 + (i % 5) * 2.5), 2.5 + ((i * 7) % 6), z);
      if (p) glow(ctx, p.x, p.y, Math.max(2, p.s * 0.7), i % 3 === 0 ? '#ff5050' : '#7ff2ff', 0.7 * (1 - f));
    }
  }
}

function propsCyber(ctx, pr, th, worldZ, t) {
  const camZ = pr.camZ;
  // neon arches
  const AS = 62;
  const a0 = Math.floor((worldZ - 10) / AS), a1 = Math.floor((worldZ + 640) / AS);
  for (let i = a1; i >= a0; i--) {
    const z = worldZ - i * AS;
    if (camZ - z < 2) continue;
    const f = fogOf(pr, z, 100, 560);
    const col = i % 2 ? '#ff3fd0' : '#35e8ff';
    arch2D(ctx, pr, 0, 0.05, z, 4.4, mixHex(col, th.fog, f), 12 * (1 - f), 0.62);
  }
  // suspension towers every 400 m
  const TS = 400;
  const t0 = Math.floor((worldZ + 40) / TS), t1 = Math.floor((worldZ + 1200) / TS);
  for (let i = t1; i >= t0; i--) {
    const z = worldZ - i * TS;
    if (camZ - z < 4) continue;
    const f = fogOf(pr, z, 100, 800);
    const m = mixHex('#2a3050', th.fog, f);
    for (const s of [-1, 1]) box3(ctx, pr, s * 5.4, 17, z, 0.8, 34, 0.8, m);
    for (const y of [16, 26, 33]) box3(ctx, pr, 0, y, z, 11.4, 0.6, 0.6, m);
    for (const s of [-1, 1]) {
      const p = pr.p(s * 5.4, 34.5, z);
      if (p) glow(ctx, p.x, p.y, Math.max(2, p.s * 1.5), '#ff3fd0', 0.7 * (1 - f));
    }
  }
  // cables + hangers
  ctx.save();
  ctx.strokeStyle = 'rgba(120,136,200,0.75)';
  ctx.lineWidth = 1.5;
  for (const s of [-1, 1]) {
    const a = pr.p(s * 4.35, 6.4, camZ - 2.5), b = pr.p(s * 4.35, 6.4, -800);
    if (a && b) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  ctx.restore();
  // buildings w/ neon windows
  const BS = 100;
  const b0 = Math.floor((worldZ - 20) / BS), b1 = Math.floor((worldZ + 620) / BS);
  for (let i = b1; i >= b0; i--) {
    const z = worldZ - i * BS;
    if (camZ - z < 3) continue;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        if (k === 1 && h1(i * 3 + k, side + 5) < 0.4) continue;
        const w = 11 + h1(i + k * 7, side + 1) * 10;
        const h = 22 + h1(i * 5 + k, side + 2) * 46;
        const d = 10 + h1(i * 2 + k, side + 3) * 8;
        const x = side * (13 + k * 14 + h1(i + k, side + 4) * 7);
        const zz = z - k * 13;
        drawBuilding(ctx, pr, x, zz, w, h, d, th.win, -0.1, fogOf(pr, zz, 60, 620), th.fog);
        // billboard
        const bc = ['#ff3fd0', '#35e8ff', '#ffe14a', '#b07bff'][(i + k) % 4];
        const p = pr.p(x, h * 0.62, zz + d / 2 + 0.4);
        if (p) {
          const s2 = p.s;
          glow(ctx, p.x, p.y, Math.max(3, s2 * w * 0.9), bc, 0.35 * (1 - fogOf(pr, zz, 60, 620)));
          ctx.fillStyle = mixHex(bc, th.fog, fogOf(pr, zz, 60, 620) * 0.7);
          ctx.fillRect(p.x - s2 * w * 0.36, p.y - s2 * h * 0.09, s2 * w * 0.72, s2 * h * 0.18);
        }
      }
    }
  }
  // street neon boards
  const NS = 100;
  const n0 = Math.floor((worldZ - 10) / NS), n1 = Math.floor((worldZ + 360) / NS);
  for (let i = n1; i >= n0; i--) {
    const z = worldZ - i * NS;
    if (camZ - z < 2) continue;
    const f = fogOf(pr, z, 60, 380);
    const s = i % 2 ? 1 : -1;
    const col = ['#ff3fd0', '#35e8ff', '#ffe14a', '#7fff8a'][i % 4];
    box3(ctx, pr, s * 5.4, 2.2, z, 0.3, 4.4, 0.3, mixHex('#2a3050', th.fog, f));
    box3(ctx, pr, s * 5.4, 4.6, z + 0.2, 2.2, 1.4, 0.16, mixHex(col, th.fog, f * 0.6));
  }
}

function propsAlpine(ctx, pr, th, worldZ, t) {
  const camZ = pr.camZ;
  // pines every 80m
  const PS = 80;
  const p0 = Math.floor((worldZ - 10) / PS), p1 = Math.floor((worldZ + 620) / PS);
  for (let i = p1; i >= p0; i--) {
    const z = worldZ - i * PS;
    if (camZ - z < 2) continue;
    const f = fogOf(pr, z, 70, 560);
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      const x = s * (8 + h1(i + k, 3) * 16);
      const zz = z - h1(i * 2 + k, 4) * 30;
      const sc = 0.9 + h1(i * 3 + k, 5);
      const base = pr.p(x, 0, zz);
      if (!base) continue;
      const u = base.s * sc;
      ctx.fillStyle = mixHex('#5b4632', th.fog, f);
      ctx.fillRect(base.x - 0.16 * u, base.y - 1.5 * u, 0.32 * u, 1.5 * u);
      for (let lv = 0; lv < 2; lv++) {
        const y0 = 1.1 + lv * 1.15;
        ctx.fillStyle = mixHex('#1f5244', th.fog, f);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y - (y0 + 2.2) * u);
        ctx.lineTo(base.x + (1.2 - lv * 0.36) * u, base.y - y0 * u);
        ctx.lineTo(base.x - (1.2 - lv * 0.36) * u, base.y - y0 * u);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = mixHex('#f4f9ff', th.fog, f);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y - (y0 + 2.2) * u);
        ctx.lineTo(base.x + (0.5 - lv * 0.16) * u, base.y - (y0 + 1.15) * u);
        ctx.lineTo(base.x - (0.5 - lv * 0.16) * u, base.y - (y0 + 1.15) * u);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  // ropeway pylons every 260m
  const RS = 260;
  const r0 = Math.floor((worldZ - 10) / RS), r1 = Math.floor((worldZ + 700) / RS);
  for (let i = r1; i >= r0; i--) {
    const z = worldZ - i * RS;
    if (camZ - z < 3) continue;
    const f = fogOf(pr, z, 90, 620);
    for (const s of [-1, 1]) box3(ctx, pr, s * 10.5, 6.5, z, 0.5, 13, 0.5, mixHex('#7d8792', th.fog, f));
    ctx.strokeStyle = mixHex('#2b3038', th.fog, f);
    ctx.lineWidth = Math.max(1, (pr.f / Math.max(1, camZ - z)) * 0.06);
    const a = pr.p(-10.5, 12.4, z), b = pr.p(10.5, 12.4, z);
    if (a && b) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (const gx of [-4.5, 3.5]) {
      box3(ctx, pr, gx, 12.0, z, 0.12, 0.7, 0.12, mixHex('#7d8792', th.fog, f));
      box3(ctx, pr, gx, 11.2, z, 1.0, 0.9, 0.9, mixHex('#d23b3b', th.fog, f));
    }
  }
  // falling snow
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  const R = seeded(707);
  for (let i = 0; i < 70; i++) {
    const x = mod(R() * ctx.canvas.width - t * 40 * (0.5 + R()), ctx.canvas.width);
    const y = mod(R() * ctx.canvas.height + t * (90 + R() * 160), ctx.canvas.height);
    const r = 1 + R() * 1.8;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function propsSaturn(ctx, pr, th, worldZ, t) {
  const camZ = pr.camZ;
  // crystal arches every 100 m
  const AS = 100;
  const a0 = Math.floor((worldZ - 10) / AS), a1 = Math.floor((worldZ + 640) / AS);
  for (let i = a1; i >= a0; i--) {
    const z = worldZ - i * AS;
    if (camZ - z < 2) continue;
    const f = fogOf(pr, z, 100, 560);
    const col = i % 2 ? '#b07bff' : '#8ff3ff';
    arch2D(ctx, pr, 0, 0.05, z, 4.5, mixHex(col, th.fog, f), 12 * (1 - f), 0.62);
  }
  // floating ice shards along the edges every 23m
  const IS = 23;
  const i0 = Math.floor((worldZ - 10) / IS), i1 = Math.floor((worldZ + 320) / IS);
  for (let i = i1; i >= i0; i--) {
    const z = worldZ - i * IS;
    if (camZ - z < 1.5) continue;
    const f = fogOf(pr, z, 70, 380);
    for (let k = 0; k < 3; k++) {
      const s = (i + k) % 2 ? 1 : -1;
      const x = s * (5.5 + h1(i * 3 + k, 2) * 9);
      const y = 0.5 + h1(i + k, 3) * 1.6;
      const p = pr.p(x, y, z - h1(i + k, 4) * 18);
      if (!p) continue;
      const u = p.s * (0.4 + h1(i * 2 + k, 5) * 0.9);
      if (u < 1.2) continue;
      ctx.fillStyle = mixHex('#cfefff', th.fog, f * 0.8);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - u);
      ctx.lineTo(p.x + u * 0.5, p.y);
      ctx.lineTo(p.x, p.y + u * 0.9);
      ctx.lineTo(p.x - u * 0.5, p.y);
      ctx.closePath();
      ctx.fill();
    }
  }
  // floating asteroids
  const RS = 66;
  const r0 = Math.floor((worldZ - 10) / RS), r1 = Math.floor((worldZ + 520) / RS);
  for (let i = r1; i >= r0; i--) {
    const z = worldZ - i * RS;
    if (camZ - z < 3) continue;
    const f = fogOf(pr, z, 90, 480);
    for (let k = 0; k < 2; k++) {
      const s = (i + k) % 2 ? 1 : -1;
      const x = s * (9 + h1(i + k * 7, 2) * 14);
      const y = 2 + h1(i * 5 + k, 3) * 7;
      const zz = z - h1(i * 2 + k, 4) * 30;
      const p = pr.p(x, y, zz);
      if (!p) continue;
      const R = p.s * (1.4 + h1(i + k, 5) * 1.6);
      if (R < 1.5) continue;
      ctx.fillStyle = mixHex(k ? '#6e6258' : '#8a7d70', th.fog, f);
      ctx.beginPath();
      for (let v = 0; v < 7; v++) {
        const a = (v / 7) * TAU + t * 0.4 + i;
        const rr = R * (0.72 + 0.3 * Math.sin(v * 2.3 + i * 1.7));
        const px = p.x + Math.cos(a) * rr, py = p.y + Math.sin(a) * rr * 0.9;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
}

// =========================================================
// OBSTACLES
// =========================================================
const OB_COL = {
  car: ['#d23b3b', '#2f6fd0', '#3fa66b', '#e8e8ea', '#e3a41d', '#7b4bd6'],
};

function wheels2D(ctx, pr, cx, cz, halfW, zOff = 0, r = 0.3) {
  for (const s of [-1, 1]) ell3(ctx, pr, cx + s * (halfW - 0.08), r, cz + zOff, r, '#15161a', { ellipse: [0.55, 1] });
}
function tailLights(ctx, pr, cx, y, z, col = '#ff2a2a', sx = 0.58) {
  for (const s of [-1, 1]) {
    const p = pr.p(cx + s * sx, y, z);
    if (p) {
      glow(ctx, p.x, p.y, Math.max(2.5, p.s * 0.85), col, 0.7);
      ctx.fillStyle = col;
      const u = p.s * 0.2;
      if (u > 0.8) ctx.fillRect(p.x - u, p.y - u * 0.35, u * 2, u * 0.7);
    }
  }
}
function headLights(ctx, pr, cx, y, z, col = '#fff4d0', sx = 0.58, big = false) {
  for (const s of [-1, 1]) {
    const p = pr.p(cx + s * sx, y, z);
    if (p) glow(ctx, p.x, p.y, Math.max(3, p.s * (big ? 2.2 : 0.9)), col, 0.85);
  }
}

function drawObstacle2D(ctx, pr, ob, worldZ, t) {
  const zc = worldZ - ob.d;
  const cx = ob.x;
  if (zc - ob.hl > pr.camZ - 0.8) return; // behind camera
  if (zc + ob.hl < -(pr.camZ + 1350)) return;
  const f = fogOf(pr, zc, 90, 600);
  const tint = (c) => (f > 0.02 ? mixHex(c, TH_FOG, f * 0.92) : c);
  TH_FOG = curFogHex;
  const type = ob.type;
  // shared vehicle builders
  if (type === 'car' || type === 'neonCar' || type === 'mover') {
    const col = type === 'neonCar' ? ['#1a1e2c', '#2a1f4a', '#14263a', '#3a1a2a'][ob.variant % 4] : OB_COL.car[(ob.variant || 0) % 6];
    const neon = ['#35e8ff', '#ff3fd0', '#ffe14a', '#7fff8a'][ob.variant % 4];
    box3(ctx, pr, cx, 0.36, zc, 1.86, 0.26, 4.0, tint('#181a1f'));
    box3(ctx, pr, cx, 0.62, zc, 1.82, 0.5, 4.2, tint(col));
    box3(ctx, pr, cx, 1.08, zc + 0.1, 1.56, 0.5, 2.15, tint('#0e1620'));
    box3(ctx, pr, cx, 1.36, zc + 0.1, 1.64, 0.1, 2.25, tint(col));
    wheels2D(ctx, pr, cx, zc + 1.35, 0.92, 0, 0.3);
    if (type === 'neonCar') {
      box3(ctx, pr, cx, 0.68, zc + 2.13, 1.5, 0.08, 0.08, neon);
      box3(ctx, pr, cx, 0.2, zc, 1.5, 0.06, 3.8, neon);
    }
    tailLights(ctx, pr, cx, 0.72, zc + 2.12 + 0.03);
    return;
  }
  if (type === 'truck' || type === 'nightTruck') {
    const tc = type === 'nightTruck' ? '#1b2030' : ['#e9ecef', '#2f6fd0', '#d23b3b', '#3fa66b', '#f0b323'][(ob.variant || 0) % 5];
    const cc = type === 'nightTruck' ? '#262d48' : ['#2f6fd0', '#d23b3b', '#e9ecef', '#2b2f38'][(ob.variant || 0) % 4];
    const neon = ob.variant % 2 ? '#ff3fd0' : '#35e8ff';
    box3(ctx, pr, cx, 1.8, zc + 0.95, 2.05, 2.3, 6.2, tint(tc));
    box3(ctx, pr, cx, 3.02, zc + 0.95, 2.07, 0.16, 6.2, tint(shadeHex(tc, 1.2)));
    box3(ctx, pr, cx, 1.32, zc + 0.95 + 3.05 + 0.95, 1.95, 1.7, 1.9, tint(cc));
    box3(ctx, pr, cx, 0.42, zc - 3.1, 2.0, 0.3, 1.0, tint('#22252c'));
    wheels2D(ctx, pr, cx, zc + 1.8, 0.98, 0, 0.42);
    if (type === 'nightTruck') {
      for (const s of [-1, 1]) box3(ctx, pr, cx + s * 1.04, 0.62, zc + 0.95, 0.06, 0.14, 5.9, neon);
      box3(ctx, pr, cx, 2.85, zc + 4.06, 1.4, 0.1, 0.06, '#ff2a3a');
    }
    tailLights(ctx, pr, cx, 0.8, zc + 4.06 + 0.03, '#ff2424', 0.7);
    return;
  }
  if (type === 'bus') {
    const col = ['#f2f4f6', '#2f8fd0', '#e6b422', '#d04a3a'][(ob.variant || 0) % 4];
    box3(ctx, pr, cx, 0.55, zc, 2.16, 0.3, 9.0, tint('#3a3f48'));
    box3(ctx, pr, cx, 1.72, zc, 2.15, 2.5, 9.2, tint(col));
    box3(ctx, pr, cx, 2.3, zc + 0.1, 2.17, 0.72, 8.2, tint('#0c141d'));
    box3(ctx, pr, cx, 2.35, zc + 4.62, 1.95, 0.6, 0.06, tint('#0c141d'));
    wheels2D(ctx, pr, cx, zc + 3.1, 1.02, 0, 0.46);
    tailLights(ctx, pr, cx, 0.95, zc + 4.64, '#ff2a2a', 0.75);
    return;
  }
  if (type === 'van') {
    const neon = ob.variant % 2 ? '#ff3fd0' : '#35e8ff';
    box3(ctx, pr, cx, 0.4, zc, 1.94, 0.28, 4.2, tint('#161a26'));
    box3(ctx, pr, cx, 1.12, zc + 0.1, 1.92, 1.55, 4.4, tint('#222a44'));
    box3(ctx, pr, cx, 1.55, zc + 2.33, 1.7, 0.45, 0.06, tint('#0c1420'));
    for (const s of [-1, 1]) box3(ctx, pr, cx + s * 0.97, 0.62, zc + 0.1, 0.06, 0.1, 4.0, neon);
    box3(ctx, pr, cx, 1.92, zc + 2.34, 1.4, 0.08, 0.06, neon);
    wheels2D(ctx, pr, cx, zc + 1.4, 0.92, 0, 0.32);
    tailLights(ctx, pr, cx, 0.9, zc + 2.35, '#ff2424', 0.62);
    return;
  }
  if (type === 'shinkansen') {
    // oncoming long white train, nose toward camera
    const fz = zc + ob.hl; // nose z
    // body
    box3(ctx, pr, cx, 1.98, zc - 3.5, 1.9, 1.9, 24, tint('#f2f5f8'));
    // blue stripe
    box3(ctx, pr, cx, 1.86, zc - 3.5, 1.94, 0.2, 24, tint('#1d5bd8'));
    box3(ctx, pr, cx, 2.32, zc - 3.5, 1.82, 0.55, 22, tint('#0a1522'));
    // nose (tapered pyramid-ish)
    const pTop = pr.p(cx, 2.9, fz - 2), pBot = pr.p(cx, 1.05, fz - 2), pL = pr.p(cx - 0.95, 1.98, fz - 2), pR = pr.p(cx + 0.95, 1.98, fz - 2), pTip = pr.p(cx, 1.5, fz + 5.2);
    if (pTop && pBot && pL && pR && pTip) {
      quad(ctx, pTop, pR, pTip, pTip, tint('#dfe5ec'));
      quad(ctx, pTop, pL, pTip, pTip, tint('#f2f5f8'));
      quad(ctx, pBot, pR, pTip, pTip, tint('#9aa4b0'));
      quad(ctx, pBot, pL, pTip, pTip, tint('#c6ced8'));
      // cockpit glass
      const p1 = pr.p(cx - 0.5, 2.5, fz + 1.6), p2 = pr.p(cx + 0.5, 2.5, fz + 1.6), p3 = pr.p(cx + 0.28, 1.95, fz + 4.2), p4 = pr.p(cx - 0.28, 1.95, fz + 4.2);
      quad(ctx, p1, p2, p3, p4, tint('#0a1522'));
    }
    headLights(ctx, pr, cx, 1.6, fz + 4.6, '#fff8d8', 0.42, true);
    // undercarriage
    box3(ctx, pr, cx, 0.55, zc + 2, 1.9, 0.55, 2.4, tint('#14171c'));
    return;
  }
  if (type === 'trolley') {
    box3(ctx, pr, cx, 0.78, zc, 1.7, 0.62, 3.3, tint('#f2c41d'));
    box3(ctx, pr, cx, 0.5, zc, 1.74, 0.18, 3.34, tint('#1a1a1a'));
    box3(ctx, pr, cx, 1.35, zc - 0.8, 1.2, 0.55, 0.9, tint('#2a2e36'));
    box3(ctx, pr, cx, 1.32, zc + 0.9, 1.5, 0.5, 1.2, tint('#3a6b2a'));
    ell3(ctx, pr, cx, 1.82, zc - 0.8, 0.16, '#ffa020');
    tailLights(ctx, pr, cx, 0.92, zc + 1.69, '#ff3020', 0.55);
    return;
  }
  if (type === 'signalPole') {
    box3(ctx, pr, cx, 1.5, zc, 0.18, 2.8, 0.18, tint('#9199a2'));
    box3(ctx, pr, cx, 2.35, zc, 0.62, 1.25, 0.3, tint('#1b1e24'));
    ell3(ctx, pr, cx, 2.78, zc + 0.16, 0.14, '#24e07a');
    ell3(ctx, pr, cx, 2.35, zc + 0.16, 0.14, '#ffc81c');
    ell3(ctx, pr, cx, 1.92, zc + 0.16, 0.14, '#ff3030');
    const p = pr.p(cx, 2.78, zc + 0.2);
    if (p) glow(ctx, p.x, p.y, Math.max(3, p.s * 1.2), '#24e07a', 0.5);
    return;
  }
  if (type === 'catenaryArch' || type === 'icicleArch' || type === 'crane' || type === 'lowSign' || type === 'gondola' || type === 'satelliteDebris') {
    return drawOverhead2D(ctx, pr, ob, zc, tint, t);
  }
  if (type === 'gate') {
    box3(ctx, pr, cx, 0.63, zc, 1.84, 0.3, 0.1, '#f2c41d');
    for (let k = 0; k < 4; k++) box3(ctx, pr, cx - 0.69 + k * 0.46, 0.63, zc + 0.06, 0.2, 0.32, 0.02, '#1a1a1a');
    for (const s of [-0.88, 0.88]) box3(ctx, pr, cx + s, 0.42, zc, 0.1, 0.84, 0.1, tint('#d0d5da'));
    ell3(ctx, pr, cx, 0.86, zc, 0.12, '#ffb020');
    return;
  }
  if (type === 'cones') {
    for (const [ox, oz] of [[-0.62, 0.15], [0, -0.25], [0.62, 0.15]]) {
      const p = pr.p(cx + ox, 0.33, zc + oz);
      if (!p) continue;
      const u = p.s;
      ctx.fillStyle = tint('#ff6a1a');
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 0.3 * u);
      ctx.lineTo(p.x + 0.2 * u, p.y + 0.26 * u);
      ctx.lineTo(p.x - 0.2 * u, p.y + 0.26 * u);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = tint('#f4f4f4');
      ctx.fillRect(p.x - 0.11 * u, p.y - 0.02 * u, 0.22 * u, 0.09 * u);
    }
    box3(ctx, pr, cx, 0.72, zc, 1.9, 0.26, 0.1, '#f2c41d');
    for (let k = 0; k < 4; k++) box3(ctx, pr, cx - 0.71 + k * 0.475, 0.72, zc + 0.05, 0.24, 0.28, 0.02, '#1a1a1a');
    return;
  }
  if (type === 'barrier') {
    box3(ctx, pr, cx, 0.62, zc, 1.86, 0.34, 0.1, '#f2c41d');
    for (let k = 0; k < 4; k++) box3(ctx, pr, cx - 0.7 + k * 0.465, 0.62, zc + 0.05, 0.235, 0.36, 0.02, '#1a1a1a');
    for (const s of [-0.8, 0.8]) box3(ctx, pr, cx + s, 0.41, zc, 0.1, 0.82, 0.1, tint('#d8dde2'));
    ell3(ctx, pr, cx, 0.86, zc, 0.12, '#ffb020');
    return;
  }
  if (type === 'containerShip') {
    box3(ctx, pr, cx, 0.5, zc, 1.95, 0.95, 11.0, tint('#7c2d26'));
    box3(ctx, pr, cx, 1.06, zc, 1.95, 0.3, 11.0, tint('#dfe3e8'));
    const cols = ['#d23b3b', '#2f6fd0', '#3fa66b', '#e3a41d', '#f2f4f6', '#8a4bd1'];
    for (let row = 0; row < 4; row++)
      for (let lv = 0; lv < 2; lv++) box3(ctx, pr, cx, 1.62 + lv * 0.62, zc - 2.4 + row * 1.85, 1.78, 0.58, 1.72, tint(cols[(row * 2 + lv + (ob.variant || 0)) % 6]));
    box3(ctx, pr, cx, 2.5, zc + 4.6, 1.7, 1.7, 1.3, tint('#f2f4f6'));
    box3(ctx, pr, cx, 3.55, zc + 4.7, 0.7, 0.8, 0.7, tint('#2b2f38'));
    tailLights(ctx, pr, cx, 2.55, zc + 5.28, '#fff0c0', 0.6);
    return;
  }
  if (type === 'cruiser') {
    box3(ctx, pr, cx, 0.45, zc, 1.55, 0.55, 4.4, tint(ob.variant % 2 ? '#2f6fd0' : '#f4f6f8'));
    box3(ctx, pr, cx, 1.0, zc + 0.15, 1.15, 0.65, 1.7, tint('#f4f6f8'));
    box3(ctx, pr, cx, 1.3, zc + 0.15, 1.2, 0.1, 1.9, tint('#2f6fd0'));
    box3(ctx, pr, cx, 1.6, zc + 0.5, 0.6, 0.45, 0.6, tint('#f4f6f8'));
    const p = pr.p(cx, 2.3, zc + 0.55);
    if (p) glow(ctx, p.x, p.y, Math.max(2, p.s * 0.8), '#22e0ff', 0.7);
    tailLights(ctx, pr, cx, 0.5, zc + 2.22, '#ff2828', 0.5);
    return;
  }
  if (type === 'buoy') {
    const col = (ob.variant || 0) % 2 === 0 ? '#ff3b30' : '#28d26a';
    box3(ctx, pr, cx, 0.16, zc, 1.12, 0.36, 1.12, tint(col));
    const p = pr.p(cx, 0.95, zc);
    if (p) {
      const u = p.s;
      ctx.fillStyle = tint(col);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 0.5 * u);
      ctx.lineTo(p.x + 0.4 * u, p.y + 0.5 * u);
      ctx.lineTo(p.x - 0.4 * u, p.y + 0.5 * u);
      ctx.closePath();
      ctx.fill();
    }
    ell3(ctx, pr, cx, 1.8, zc, 0.16, col);
    const l = pr.p(cx, 1.8, zc);
    if (l) glow(ctx, l.x, l.y, Math.max(3, l.s * 1.4), col, 0.75);
    return;
  }
  if (type === 'driftLog') {
    const fz = zc;
    ctx.fillStyle = tint('#6b4a2b');
    for (const [ox, oy, w] of [[-0.5, 0.27, 0.52], [0.05, 0.27, 0.52], [0.58, 0.27, 0.48], [-0.1, 0.68, 0.4]]) {
      const p = pr.p(cx + ox, oy, fz);
      if (!p) continue;
      const r = p.s * w * 0.5;
      ctx.fillStyle = tint('#6b4a2b');
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * 0.9, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = tint('#c9a36b');
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.55, 0, TAU);
      ctx.fill();
    }
    return;
  }
  if (type === 'mineFloat' || type === 'boulder' || type === 'asteroid' || type === 'rockWall') {
    const col = type === 'mineFloat' ? '#2c313b' : type === 'boulder' ? '#7e7468' : type === 'rockWall' ? '#84786c' : '#8a7d70';
    const r = ob.hw * (type === 'rockWall' ? 1.0 : 0.95);
    if (type === 'rockWall') {
      ell3(ctx, pr, cx, 0.66, zc, 0.88, tint('#84786c'));
      ell3(ctx, pr, cx - 0.42, 0.42, zc, 0.5, tint('#655a50'));
      ell3(ctx, pr, cx + 0.46, 0.5, zc, 0.55, tint('#655a50'));
      ell3(ctx, pr, cx, 1.42, zc, 0.68, tint(col));
      ell3(ctx, pr, cx + 0.1, 1.98, zc, 0.46, tint('#655a50'));
      return;
    }
    if (type === 'mineFloat') {
      ell3(ctx, pr, cx, 0.12, zc, 0.62, tint('#f2c41d'), { ellipse: [1, 0.3] });
      ell3(ctx, pr, cx, 0.66, zc, 0.42, tint('#2c313b'));
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + t;
        const p = pr.p(cx + Math.cos(a) * 0.5, 0.66 + Math.sin(a) * 0.5, zc);
        if (p) {
          ctx.fillStyle = tint('#d23b3b');
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1.5, p.s * 0.09), 0, TAU);
          ctx.fill();
        }
      }
      ell3(ctx, pr, cx, 1.1, zc, 0.11, '#ff3020');
      const l = pr.p(cx, 1.1, zc);
      if (l) glow(ctx, l.x, l.y, Math.max(3, l.s * 1.2), '#ff4030', 0.75);
      return;
    }
    // asterisk/rock sphere
    const p = pr.p(cx, type === 'boulder' ? 0.8 : 0.84, zc);
    if (!p) return;
    const R = r * p.s;
    const g = ctx.createRadialGradient(p.x - R * 0.35, p.y - R * 0.4, R * 0.1, p.x, p.y, R);
    g.addColorStop(0, tint(shadeHex(col, 1.35)));
    g.addColorStop(0.55, tint(col));
    g.addColorStop(1, tint(shadeHex(col, 0.5)));
    ctx.fillStyle = g;
    ctx.beginPath();
    if (type === 'asteroid') {
      for (let v = 0; v < 8; v++) {
        const a = (v / 8) * TAU + t * 0.5;
        const rr = R * (0.82 + 0.24 * Math.sin(v * 2.7 + (ob.variant || 0)));
        const px = p.x + Math.cos(a) * rr, py = p.y + Math.sin(a) * rr;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else ctx.ellipse(p.x, p.y, R * 1.02, R * 0.98, 0, 0, TAU);
    ctx.fill();
    if (type === 'boulder') ell3(ctx, pr, cx, 1.24, zc, 0.6, tint('#f2f6fb'), { ellipse: [1.05, 0.4] });
    if (type === 'asteroid') ell3(ctx, pr, cx + 0.42, 0.45, zc + 0.3, 0.2, tint('#6e6258'));
    return;
  }
  if (type === 'iceCluster' || type === 'icePillar') {
    const h = type === 'iceCluster' ? 0.95 : 2.65;
    const p = pr.p(cx, 0.05, zc);
    if (!p) return;
    const u = p.s;
    const shards = type === 'iceCluster' ? [[-0.5, 0.65, 0.26], [0.48, 0.72, 0.3], [0, 0.95, 0.42], [0.15, 0.6, 0.24], [-0.2, 0.55, 0.22]] : [[-0.5, 1.5, 0.32], [0.48, 1.75, 0.36], [0, 2.5, 0.62], [0.15, 1.0, 0.28]];
    shards.forEach(([ox, hh, ww], k) => {
      const b = pr.p(cx + ox, 0, zc);
      if (!b) return;
      const top = b.y - hh * u;
      ctx.fillStyle = tint(k % 2 ? '#e8f8ff' : '#cfefff');
      ctx.beginPath();
      ctx.moveTo(b.x, top);
      ctx.lineTo(b.x + ww * u, b.y - hh * u * 0.45);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(b.x - ww * u, b.y - hh * u * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.moveTo(b.x, top);
      ctx.lineTo(b.x + ww * u * 0.45, b.y - hh * u * 0.5);
      ctx.lineTo(b.x, b.y - hh * u * 0.1);
      ctx.closePath();
      ctx.fill();
    });
    if (type === 'icePillar') ell3(ctx, pr, cx, 0.12, zc, 0.6, tint('#f4f8fc'), { ellipse: [1.1, 0.32] });
    return;
  }
  if (type === 'airliner') {
    // fuselage nose toward -z (receding), tail fin up
    box3(ctx, pr, cx, 0.98, zc, 1.3, 1.2, 14, tint('#f4f6f9'));
    box3(ctx, pr, cx, 0.9, zc, 1.34, 0.16, 14, tint('#2f6fd0'));
    for (const s of [-1, 1]) {
      box3(ctx, pr, cx + s * 0.95, 0.84, zc + 0.6, 1.0, 0.1, 1.9, tint('#f4f6f9'));
      box3(ctx, pr, cx + s * 0.62, 0.56, zc - 0.2, 0.5, 0.5, 1.1, tint('#d0d6dd'));
    }
    box3(ctx, pr, cx, 1.95, zc + 5.9, 0.14, 1.2, 1.0, tint('#2f6fd0'));
    box3(ctx, pr, cx, 1.12, zc + 6.1, 1.75, 0.08, 0.62, tint('#f4f6f9'));
    ell3(ctx, pr, cx, 1.28, zc - 6.6, 0.4, tint('#0a1522'), { ellipse: [1.15, 0.55] });
    const l1 = pr.p(cx, 2.38, zc + 6.2), l2 = pr.p(cx - 0.72, 0.85, zc + 1.3), l3 = pr.p(cx + 0.72, 0.85, zc + 1.3);
    if (l1) glow(ctx, l1.x, l1.y, Math.max(2, l1.s * 0.7), '#ff3030', 0.8);
    if (l2) glow(ctx, l2.x, l2.y, Math.max(2, l2.s * 0.8), '#ffffff', 0.7);
    if (l3) glow(ctx, l3.x, l3.y, Math.max(2, l3.s * 0.8), '#ffffff', 0.7);
    return;
  }
  if (type === 'propPlane') {
    const col = ['#e8483a', '#2f8fd0', '#f2c41d', '#3fa66b'][(ob.variant || 0) % 4];
    box3(ctx, pr, cx, 1.0, zc, 0.8, 0.7, 4.0, tint(col));
    box3(ctx, pr, cx, 1.1, zc - 0.3, 1.95, 0.1, 0.72, tint('#f4f6f8'));
    box3(ctx, pr, cx, 1.5, zc + 1.9, 0.12, 0.6, 0.5, tint(col));
    box3(ctx, pr, cx, 1.2, zc + 1.95, 1.0, 0.08, 0.4, tint('#f4f6f8'));
    const p = pr.p(cx, 1.0, zc - 2.15);
    if (p) {
      const u = p.s;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(t * 28);
      ctx.strokeStyle = 'rgba(32,36,43,0.55)';
      ctx.lineWidth = Math.max(1.5, u * 0.08);
      for (let k = 0; k < 3; k++) {
        ctx.rotate(TAU / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -0.68 * u);
        ctx.stroke();
      }
      ctx.restore();
    }
    ell3(ctx, pr, cx, 1.26, zc - 0.9, 0.3, tint('#0a1522'), { ellipse: [1, 0.7] });
    return;
  }
  if (type === 'balloon') {
    const cols = [['#e8483a', '#f2c41d'], ['#2f8fd0', '#ffffff'], ['#8a4bd1', '#f2c41d'], ['#3fa66b', '#ff8a3d']];
    const [c1, c2] = cols[(ob.variant || 0) % cols.length];
    const p = pr.p(cx, 2.2, zc);
    if (!p) return;
    const R = p.s * 0.95;
    ctx.fillStyle = tint(c1);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, R, R * 1.1, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = tint(c2);
    ctx.fillRect(p.x - R * 0.95, p.y + R * 0.1, R * 1.9, R * 0.16);
    ctx.fillRect(p.x - R * 0.7, p.y - R * 0.52, R * 1.4, R * 0.1);
    ctx.fillStyle = tint('#9a6a3a');
    ctx.fillRect(p.x - R * 0.24, p.y + R * 1.3, R * 0.48, R * 0.34);
    const g = pr.p(cx, 1.38, zc);
    if (g) glow(ctx, g.x, g.y, Math.max(3, g.s * 1.0), '#ffa040', 0.75);
    return;
  }
  if (type === 'birdFlock') {
    for (let k = 0; k < 6; k++) {
      const ox = -0.72 + (k % 3) * 0.62;
      const p = pr.p(cx + ox, 0.62 + (k % 2) * 0.16, zc - (k % 2) * 0.5);
      if (!p) continue;
      const u = p.s * 0.5;
      const flap = Math.sin(t * 14 + k * 1.7) * 0.7;
      ctx.strokeStyle = tint('#3a4250');
      ctx.lineWidth = Math.max(1.5, u * 0.28);
      ctx.beginPath();
      ctx.moveTo(p.x - u, p.y - flap * u);
      ctx.quadraticCurveTo(p.x - u * 0.4, p.y - u * 0.3, p.x, p.y);
      ctx.quadraticCurveTo(p.x + u * 0.4, p.y - u * 0.3, p.x + u, p.y - flap * u);
      ctx.stroke();
    }
    return;
  }
  if (type === 'stormCloud') {
    const fl = Math.max(0, Math.sin(t * 9 + 1.3) * Math.sin(t * 3.1));
    for (const [ox, oy, r] of [[0, 1.9, 0.72], [-0.6, 1.6, 0.54], [0.62, 1.7, 0.56], [0.1, 1.45, 0.5], [-0.15, 2.3, 0.5]]) ell3(ctx, pr, cx + ox, oy, zc, r, tint('#2c3348'));
    if (fl > 0.7) {
      const p = pr.p(cx, 1.2, zc + 0.3);
      if (p) glow(ctx, p.x, p.y, p.s * 2.2, '#bfe6ff', 0.85);
    }
    return;
  }
  if (type === 'droneSquad' || type === 'drone') {
    const n = type === 'drone' ? 1 : 3;
    for (let k = 0; k < n; k++) {
      const ox = n === 1 ? 0 : (k - 1) * 0.58;
      const p = pr.p(cx + ox, 1.58 + Math.sin(t * 4 + k * 2) * 0.05, zc + (k - 1) * 0.15);
      if (!p) continue;
      const u = p.s * (type === 'drone' ? 0.5 : 0.34);
      ctx.fillStyle = tint('#2a2e36');
      ctx.fillRect(p.x - u * 0.5, p.y - u * 0.22, u, u * 0.42);
      ctx.strokeStyle = 'rgba(160,170,180,0.6)';
      ctx.lineWidth = Math.max(1, u * 0.12);
      const spin = Math.abs(Math.sin(t * 40 + k));
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - u * 0.1);
        ctx.lineTo(p.x + s * u * 1.2, p.y - u * 0.28);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(p.x + s * u * 1.2, p.y - u * 0.3, u * 0.5, u * 0.12 * (0.4 + spin * 0.6), 0, 0, TAU);
        ctx.stroke();
      }
      const lc = k % 2 ? '#35e8ff' : '#ff3a3a';
      glow(ctx, p.x, p.y, u * (type === 'drone' ? 1.6 : 0.9), type === 'drone' ? '#ff3fd0' : lc, 0.75);
    }
    return;
  }
  if (type === 'laserGate') {
    for (const s of [-0.98, 0.98]) box3(ctx, pr, cx + s, 0.43, zc, 0.14, 0.86, 0.2, tint('#2c3350'));
    const a = pr.p(cx - 0.93, 0.8, zc), b = pr.p(cx + 0.93, 0.8, zc);
    if (a && b) {
      ctx.save();
      ctx.strokeStyle = '#ff3fd0';
      ctx.shadowColor = '#ff3fd0';
      ctx.shadowBlur = 14;
      ctx.lineWidth = Math.max(2, a.s * 0.07);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + a.s * 0.38);
      ctx.lineTo(b.x, b.y + b.s * 0.38);
      ctx.lineWidth = Math.max(1.5, a.s * 0.045);
      ctx.stroke();
      ctx.restore();
    }
    return;
  }
  if (type === 'holoSign') {
    const col = (ob.variant || 0) % 2 ? '#35e8ff' : '#ff3fd0';
    for (const s of [-1, 1]) box3(ctx, pr, cx + s, 1.25, zc, 0.1, 2.5, 0.1, tint('#2c3350'));
    const fl = 0.62 + Math.sin(t * 23) * 0.1 + (Math.sin(t * 3.7) > 0.96 ? -0.35 : 0);
    ctx.save();
    ctx.globalAlpha = clamp(fl, 0.15, 1);
    box3(ctx, pr, cx, 1.78, zc, 1.9, 0.95, 0.06, col);
    ctx.restore();
    const p = pr.p(cx, 1.78, zc + 0.2);
    if (p) glow(ctx, p.x, p.y, Math.max(4, p.s * 2.2), col, 0.35);
    for (let k = 0; k < 3; k++) {
      const q = pr.p(cx - 0.1, 2.02 - k * 0.22, zc + 0.05);
      if (q) ctx.fillRect(q.x - q.s * 0.55, q.y - q.s * 0.04, q.s * (1.1 - k * 0.25), q.s * 0.08);
    }
    return;
  }
  if (type === 'snowcat') {
    box3(ctx, pr, cx, 0.34, zc, 2.3, 0.62, 4.5, tint('#1a1c20'));
    box3(ctx, pr, cx, 1.15, zc, 2.0, 1.1, 4.6, tint('#d2452a'));
    box3(ctx, pr, cx, 1.95, zc - 0.55, 1.76, 0.95, 1.7, tint('#e9edf2'));
    box3(ctx, pr, cx, 2.05, zc - 0.62, 1.78, 0.5, 1.35, tint('#0c141d'));
    box3(ctx, pr, cx, 0.52, zc - 2.62, 2.35, 0.65, 0.2, tint('#f2c41d'));
    ell3(ctx, pr, cx, 2.55, zc - 0.4, 0.16, '#ffa020');
    tailLights(ctx, pr, cx, 1.3, zc + 2.32, '#ff3020', 0.65);
    return;
  }
  if (type === 'snowDrift') {
    const p = pr.p(cx, 0, zc);
    if (!p) return;
    const R = p.s;
    const g = ctx.createRadialGradient(p.x, p.y - R * 0.5, R * 0.1, p.x, p.y - R * 0.2, R);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.6, tint('#f3f7fc'));
    g.addColorStop(1, tint('#c8d8ea'));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, R * 0.98, R * 0.86, 0, Math.PI, TAU);
    ctx.fill();
    ctx.fillStyle = tint('#e8483a');
    ctx.fillRect(p.x + R * 0.1, p.y - R * 1.1, R * 0.08, R * 0.5);
    return;
  }
  if (type === 'waveRamp') {
    const p = pr.p(cx, 0, zc);
    if (!p) return;
    const R = p.s;
    const g = ctx.createRadialGradient(p.x, p.y - R * 0.3, R * 0.1, p.x, p.y, R);
    g.addColorStop(0, 'rgba(220,246,255,0.95)');
    g.addColorStop(0.6, 'rgba(127,216,255,0.85)');
    g.addColorStop(1, 'rgba(60,150,220,0.25)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, R * 1.0, R * 0.74, 0, Math.PI, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    for (const [ox, oy, r] of [[-0.45, 0.5, 0.24], [0.1, 0.62, 0.28], [0.5, 0.46, 0.22]]) {
      ctx.beginPath();
      ctx.arc(p.x + ox * R, p.y - oy * R, r * R, 0, TAU);
      ctx.fill();
    }
    const q = pr.p(cx, 0.9, zc);
    if (q) glow(ctx, q.x, q.y, R * 0.8, '#8fe9ff', 0.5 * (0.6 + 0.4 * Math.sin(t * 4)));
    return;
  }
}

let TH_FOG = '#ffffff';
let curFogHex = '#ffffff';
function shadeHex(hex, k) {
  const [r, g, b] = parseHex(hex);
  const f = (c) => Math.round(k <= 1 ? c * k : c + (255 - c) * Math.min(1, k - 1));
  return '#' + [f(r), f(g), f(b)].map((x) => clamp(x, 0, 255).toString(16).padStart(2, '0')).join('');
}

function drawOverhead2D(ctx, pr, ob, zc, tint, t) {
  const cx = ob.x;
  const type = ob.type;
  // two posts at lane edges + hanging structure bottom at ~1.15
  const postCol = type === 'crane' ? '#e08a22' : type === 'lowSign' ? '#8f979f' : type === 'gondola' ? '#9aa3ad' : type === 'satelliteDebris' ? '#9aa3ad' : type === 'icicleArch' ? '#8f97a2' : '#8d96a0';
  for (const s of [-1.02, 1.02]) box3(ctx, pr, cx + s, 1.25, zc, 0.14, 2.5, 0.14, tint(postCol));
  if (type === 'lowSign') {
    box3(ctx, pr, cx, 1.78, zc, 2.0, 0.9, 0.1, tint('#0a7a3c'));
    box3(ctx, pr, cx, 1.78, zc + 0.07, 1.8, 0.12, 0.02, tint('#ffffff'));
    box3(ctx, pr, cx, 2.27, zc, 2.06, 0.07, 0.14, tint(postCol));
  } else if (type === 'catenaryArch') {
    box3(ctx, pr, cx, 1.42, zc, 2.24, 0.3, 0.3, tint('#2a6fb0'));
    box3(ctx, pr, cx, 1.3, zc, 2.0, 0.14, 0.32, '#f2c41d');
    for (const ox of [-0.7, -0.35, 0, 0.35, 0.7]) box3(ctx, pr, cx + ox, 1.17, zc, 0.1, 0.2, 0.1, tint('#d9dee4'));
  } else if (type === 'crane') {
    box3(ctx, pr, cx, 2.2, zc, 2.3, 0.34, 0.34, tint('#e08a22'));
    box3(ctx, pr, cx, 1.28, zc, 2.0, 0.24, 0.26, '#f2c41d');
    box3(ctx, pr, cx, 1.3, zc + 0.05, 1.3, 0.34, 0.3, tint('#2f6fd0'));
    for (let k = 0; k < 4; k++) box3(ctx, pr, cx - 0.7 + k * 0.46, 1.28, zc + 0.14, 0.22, 0.26, 0.02, '#1a1a1a');
  } else if (type === 'icicleArch') {
    box3(ctx, pr, cx, 2.12, zc, 2.3, 0.3, 0.34, tint('#8f97a2'));
    for (let k = 0; k < 7; k++) {
      const ox = -0.9 + k * 0.3;
      const hh = 0.45 + ((k * 53) % 10) * 0.055;
      const p = pr.p(cx + ox, 1.97, zc + 0.05);
      if (!p) continue;
      const u = p.s;
      ctx.fillStyle = tint('#cfefff');
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + hh * u);
      ctx.lineTo(p.x + 0.09 * u, p.y);
      ctx.lineTo(p.x - 0.09 * u, p.y);
      ctx.closePath();
      ctx.fill();
    }
  } else if (type === 'gondola') {
    box3(ctx, pr, cx, 2.62, zc, 2.6, 0.06, 0.06, tint('#9aa3ad'));
    box3(ctx, pr, cx, 2.2, zc, 0.08, 0.5, 0.08, tint('#9aa3ad'));
    box3(ctx, pr, cx, 1.6, zc, 0.95, 0.8, 0.8, tint('#d23b3b'));
    box3(ctx, pr, cx, 1.72, zc + 0.02, 0.97, 0.34, 0.82, tint('#0c141d'));
    ell3(ctx, pr, cx, 1.36, zc + 0.42, 0.07, '#fff0c0');
  } else if (type === 'satelliteDebris') {
    box3(ctx, pr, cx, 1.62, zc, 1.1, 0.3, 0.3, tint('#d8dde2'));
    for (const s of [-1, 1]) for (let k = 0; k < 2; k++) box3(ctx, pr, cx + s * (0.85 + k * 0.54), 1.56 - k * 0.12, zc, 0.52, 0.08, 0.72, tint('#1a3f9a'));
    box3(ctx, pr, cx, 1.14, zc, 0.5, 0.2, 0.4, tint('#e8ecef'));
    ell3(ctx, pr, cx + 0.35, 1.68, zc, 0.07, '#ff4040');
  }
}

// =========================================================
// ITEMS
// =========================================================
function drawItem2D(ctx, pr, it, worldZ, t) {
  const zc = worldZ - it.d;
  if (it.taken || zc > pr.camZ - 0.8 || zc < -900) return;
  const y = it.baseY + Math.sin(t * 4 + it.d * 0.1) * 0.07;
  const p = pr.p(it.x, y, zc);
  if (!p) return;
  const u = p.s;
  const r = u * (it.type === 'gate' ? 0.95 : 0.36);
  if (r < 1.2) return;
  if (it.type === 'coin') {
    const spin = Math.max(0.28, Math.abs(Math.cos(t * 4.2 + it.d)));
    glow(ctx, p.x, p.y, r * 2.4, '#ffc840', 0.4);
    ctx.fillStyle = '#c98a12';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * spin * 1.08, r * 1.08, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * spin, r, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffe98a';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 0.6 * spin, r * 0.6, 0, 0, TAU);
    ctx.fill();
  } else if (it.type === 'shield') {
    glow(ctx, p.x, p.y, r * 2.8, '#5fc8ff', 0.5);
    ctx.fillStyle = '#4fc3ff';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x + r * 0.72, p.y);
    ctx.lineTo(p.x, p.y + r);
    ctx.lineTo(p.x - r * 0.72, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#bfeaff';
    ctx.lineWidth = Math.max(1.5, r * 0.16);
    ctx.stroke();
  } else if (it.type === 'boost') {
    glow(ctx, p.x, p.y, r * 2.8, '#ffa030', 0.5);
    ctx.fillStyle = '#ff8a1f';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r * 1.15);
    ctx.lineTo(p.x + r * 0.62, p.y);
    ctx.lineTo(p.x, p.y + r * 0.15);
    ctx.lineTo(p.x - r * 0.62, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe14a';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + r * 0.15);
    ctx.lineTo(p.x + r * 0.62, p.y);
    ctx.lineTo(p.x, p.y + r * 1.15);
    ctx.lineTo(p.x - r * 0.62, p.y);
    ctx.closePath();
    ctx.fill();
  } else if (it.type === 'magnet') {
    glow(ctx, p.x, p.y, r * 2.6, '#ff5a5a', 0.45);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.sin(t * 2) * 0.25);
    ctx.strokeStyle = '#e83a3a';
    ctx.lineWidth = Math.max(2.5, r * 0.52);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(0, r * 0.1, r * 0.72, Math.PI, 0);
    ctx.stroke();
    ctx.strokeStyle = '#3a7fe8';
    ctx.beginPath();
    ctx.moveTo(-r * 0.72, r * 0.1);
    ctx.lineTo(-r * 0.72, r * 0.62);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r * 0.72, r * 0.1);
    ctx.lineTo(r * 0.72, r * 0.62);
    ctx.stroke();
    ctx.restore();
  } else if (it.type === 'gate') {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.strokeStyle = '#b07bff';
    ctx.shadowColor = '#8a4bff';
    ctx.shadowBlur = 20;
    ctx.lineWidth = Math.max(3, r * 0.13);
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r, 0, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = '#8ff3ff';
    ctx.shadowColor = '#4fd8ff';
    ctx.lineWidth = Math.max(2, r * 0.06);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.74, r * 0.74, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
    glow(ctx, p.x, p.y, r * 2.4, '#a070ff', 0.4);
  }
}

// =========================================================
// ANIMAL (2D cartoon, drawn in world-units with y-up)
// =========================================================
const A2D = {
  cheetah: { body: '#d9942f', belly: '#f4e3bd', dark: '#241a12', ear: 'round', tail: 'long', spots: true, sc: 1.0, legs: 0.5, earB: '#241a12' },
  shiba: { body: '#d4853a', belly: '#f6ead6', dark: '#2a2320', ear: 'point', tail: 'curl', sc: 0.95, legs: 0.36 },
  penguin: { body: '#222c3c', belly: '#f4f6f8', dark: '#141c28', beak: '#f59a1e', kind: 'penguin', sc: 0.92 },
  rabbit: { body: '#f3eee6', belly: '#ffffff', dark: '#2a2422', pink: '#f0a7b4', ear: 'long', tail: 'puff', sc: 0.95, legs: 0.42 },
  lion: { body: '#d9a13b', belly: '#f2dfb8', dark: '#2a1c10', mane: '#9a5a1e', ear: 'round', tail: 'tuft', sc: 1.06, legs: 0.48 },
  redpanda: { body: '#b04f2a', belly: '#f3e3cc', dark: '#3a241c', ear: 'round', tail: 'ring', sc: 0.93, legs: 0.42, earB: '#f3e3cc' },
  falcon: { body: '#46586f', belly: '#f0e6d8', dark: '#232c3a', beak: '#f2b233', kind: 'bird', sc: 1.02 },
  polar: { body: '#f2f3f0', belly: '#cfd6da', dark: '#1c1c1c', ear: 'round', tail: 'puff', sc: 1.12, legs: 0.52 },
};

function limb(ctx, x, y, w, len, ang, col) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(-w / 2, 0, w, len, w / 2) : ctx.rect(-w / 2, 0, w, len);
  ctx.fill();
  ctx.restore();
}

// drawn around (0,0)=feet, y up is negative in canvas, so we flip internally
function drawAnimal(ctx, id, sx, sy, unit, pose) {
  const a = A2D[id] || A2D.cheetah;
  const sc = a.sc;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(unit * sc, -unit * sc);
  if (pose.crash !== undefined && pose.crash >= 0) {
    const k = Math.min(1, pose.crash * 1.1);
    ctx.translate(0, 0.8 * Math.sin(Math.min(Math.PI, pose.crash * 2.4)) + k * 0.4);
    ctx.translate(0, -0.8);
    ctx.rotate(pose.crash * 8);
    ctx.translate(0, 0.8);
  } else {
    ctx.translate(0, pose.lift);
    ctx.rotate(-pose.lean * 0.16);
    if (pose.air > 0.01) ctx.rotate(clamp(pose.vy * 0.028, -0.4, 0.38) * pose.air);
    // slide squash
    const sl = pose.slide;
    ctx.scale(1 + sl * 0.16, 1 - sl * 0.46);
  }
  const ph = pose.phase;
  const sf = pose.sf || 0.5;
  const air = pose.air || 0;
  const sl = pose.slide || 0;
  const runA = 0.55 + 0.45 * Math.min(1, sf + 0.15);

  // shadow (in screen-ish coords: drawn before flip scaling issues avoided by drawing ellipse at y=0)
  ctx.save();
  ctx.scale(1, -1);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 0.03, 0.5, 0.13, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  if (a.kind === 'penguin') {
    drawPenguin2D(ctx, a, ph, air, sl, runA, pose);
    ctx.restore();
    return;
  }
  if (a.kind === 'bird') {
    drawFalcon2D(ctx, a, ph, air, sl, runA, pose);
    ctx.restore();
    return;
  }

  // ---- quadruped (seen from behind / 3-4) ----
  // tail
  if (a.tail === 'long') {
    ctx.strokeStyle = a.body;
    ctx.lineWidth = 0.13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0.95);
    ctx.quadraticCurveTo(0.12 + Math.sin(ph * 0.5) * 0.1, 1.25, 0.2 + Math.sin(ph * 0.5 + 0.6) * 0.22, 1.42 - sl * 0.5);
    ctx.stroke();
    ctx.strokeStyle = a.dark;
    ctx.lineWidth = 0.11;
    ctx.setLineDash([0.1, 0.12]);
    ctx.beginPath();
    ctx.moveTo(0.04, 1.02);
    ctx.quadraticCurveTo(0.12 + Math.sin(ph * 0.5) * 0.1, 1.25, 0.2 + Math.sin(ph * 0.5 + 0.6) * 0.22, 1.42 - sl * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (a.tail === 'curl') {
    ctx.strokeStyle = a.body;
    ctx.lineWidth = 0.14;
    ctx.beginPath();
    ctx.arc(0.16, 1.22, 0.16, Math.PI * 0.2, Math.PI * 1.9);
    ctx.stroke();
    ctx.fillStyle = a.belly;
    ctx.beginPath();
    ctx.arc(0.1, 1.33, 0.07, 0, TAU);
    ctx.fill();
  } else if (a.tail === 'puff') {
    ctx.fillStyle = a.body === '#f3eee6' ? '#ffffff' : a.belly;
    ctx.beginPath();
    ctx.arc(0.02, 0.98, 0.14, 0, TAU);
    ctx.fill();
  } else if (a.tail === 'tuft') {
    ctx.strokeStyle = a.body;
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(0, 1.0);
    ctx.lineTo(0.14 + Math.sin(ph) * 0.08, 1.3);
    ctx.stroke();
    ctx.fillStyle = a.mane;
    ctx.beginPath();
    ctx.arc(0.14 + Math.sin(ph) * 0.08, 1.32, 0.1, 0, TAU);
    ctx.fill();
  } else if (a.tail === 'ring') {
    ctx.save();
    ctx.translate(0.08, 0.96);
    ctx.rotate(0.75 + Math.sin(ph * 0.5) * 0.2 - sl * 0.8);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 === 0 ? a.body : a.belly;
      ctx.beginPath();
      ctx.ellipse(0, 0.12 + i * 0.17, 0.125 - i * 0.008, 0.1, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // hind legs
  const legW = 0.15;
  const hipY = 0.62;
  const swingA = Math.sin(ph) * 0.55 * runA;
  const swingB = Math.sin(ph + Math.PI) * 0.55 * runA;
  const tuck = air * 0.8;
  const legCol = a.dark && (id === 'redpanda') ? a.dark : a.body;
  limb(ctx, -0.2, hipY, legW, a.legs, (swingA - tuck) * (1 - sl) + sl * 1.15, legCol);
  limb(ctx, 0.2, hipY, legW, a.legs, (swingB - tuck) * (1 - sl) + sl * 1.15, legCol);
  // paws
  ctx.fillStyle = id === 'cheetah' || id === 'shiba' ? a.belly : legCol;
  ctx.beginPath();
  ctx.ellipse(-0.2 - Math.sin((swingA - tuck) * (1 - sl) + sl * 1.15) * a.legs * 0.8, 0.07 + (1 - Math.abs(Math.sin(ph))) * 0, 0.09, 0.055, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0.2 - Math.sin((swingB - tuck) * (1 - sl) + sl * 1.15) * a.legs * 0.8, 0.07, 0.09, 0.055, 0, 0, TAU);
  ctx.fill();

  // body (ellipse) + tummy
  ctx.fillStyle = a.body;
  ctx.beginPath();
  ctx.ellipse(0, 0.86, 0.34, 0.44 + Math.sin(ph * 2) * 0.015, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = a.belly;
  ctx.beginPath();
  ctx.ellipse(0, 0.68, 0.22, 0.24, 0, 0, TAU);
  ctx.fill();
  if (a.spots) {
    ctx.fillStyle = a.dark;
    for (const [x, y, r] of [[-0.2, 1.0, 0.045], [0.18, 1.06, 0.05], [-0.08, 1.16, 0.04], [0.22, 0.9, 0.04], [-0.24, 0.88, 0.038], [0.05, 1.02, 0.035], [-0.16, 0.8, 0.035], [0.12, 0.8, 0.032]]) {
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.2, r, 0, 0, TAU);
      ctx.fill();
    }
  }
  if (id === 'redpanda') {
    ctx.fillStyle = a.dark;
    ctx.beginPath();
    ctx.ellipse(0, 1.05, 0.2, 0.18, 0, 0, TAU);
    ctx.fill();
  }
  // front paws peeking at sides
  limb(ctx, -0.27, 0.72, 0.11, 0.34, 0.25 + swingB * 0.7, legCol);
  limb(ctx, 0.27, 0.72, 0.11, 0.34, 0.25 + swingA * 0.7, legCol);

  // mane ring
  if (a.mane) {
    ctx.fillStyle = a.mane;
    ctx.beginPath();
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * TAU;
      const rr = 0.34 + (k % 2) * 0.07;
      const px = 0 + Math.cos(ang) * rr, py = 1.3 + Math.sin(ang) * rr * 0.92;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  // head
  const bobY = Math.abs(Math.sin(ph)) * 0.03 * runA;
  const hy = 1.3 + bobY;
  ctx.fillStyle = a.body;
  ctx.beginPath();
  ctx.arc(0, hy, 0.235, 0, TAU);
  ctx.fill();
  if (id === 'shiba' || id === 'redpanda') {
    ctx.fillStyle = a.belly;
    ctx.beginPath();
    ctx.ellipse(-0.14, hy - 0.05, 0.1, 0.09, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.14, hy - 0.05, 0.1, 0.09, 0, 0, TAU);
    ctx.fill();
    if (id === 'redpanda') {
      ctx.beginPath();
      ctx.ellipse(0, hy + 0.06, 0.055, 0.04, 0, 0, TAU);
      ctx.fill();
    }
  }
  // ears
  if (a.ear === 'round') {
    for (const s of [-1, 1]) {
      ctx.fillStyle = a.earB || a.body;
      ctx.beginPath();
      ctx.arc(s * 0.175, hy + 0.17 - air * 0.05, 0.085, 0, TAU);
      ctx.fill();
      if (a.earB) {
        ctx.fillStyle = a.dark;
        ctx.beginPath();
        ctx.arc(s * 0.175, hy + 0.165, 0.045, 0, TAU);
        ctx.fill();
      }
    }
  } else if (a.ear === 'point') {
    for (const s of [-1, 1]) {
      ctx.fillStyle = a.body;
      ctx.beginPath();
      ctx.moveTo(s * 0.08, hy + 0.16);
      ctx.lineTo(s * 0.2, hy + 0.42 - air * 0.08);
      ctx.lineTo(s * 0.26, hy + 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = a.belly;
      ctx.beginPath();
      ctx.moveTo(s * 0.12, hy + 0.17);
      ctx.lineTo(s * 0.19, hy + 0.33 - air * 0.06);
      ctx.lineTo(s * 0.22, hy + 0.15);
      ctx.closePath();
      ctx.fill();
    }
  } else if (a.ear === 'long') {
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(s * 0.085, hy + 0.16);
      ctx.rotate(s * 0.14 - sl * 0.6 - air * 0.15 + Math.sin(ph * 2 + s) * 0.07);
      ctx.fillStyle = a.body;
      ctx.beginPath();
      ctx.ellipse(0, 0.26, 0.065, 0.28, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = a.pink;
      ctx.beginPath();
      ctx.ellipse(0, 0.25, 0.034, 0.2, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }
  // eyes (tiny, 3/4 view)
  ctx.fillStyle = a.dark;
  ctx.beginPath();
  ctx.arc(-0.15, hy + 0.02, 0.032, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.15, hy + 0.02, 0.032, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-0.14, hy + 0.035, 0.011, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.16, hy + 0.035, 0.011, 0, TAU);
  ctx.fill();
  if (id === 'cheetah') {
    ctx.strokeStyle = a.dark;
    ctx.lineWidth = 0.022;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 0.13, hy - 0.01);
      ctx.lineTo(s * 0.1, hy - 0.12);
      ctx.stroke();
    }
  }
  if (id === 'lion' || id === 'redpanda') {
    ctx.fillStyle = id === 'lion' ? '#f2dfb8' : '#f3e3cc';
    ctx.beginPath();
    ctx.ellipse(0, hy - 0.08, 0.1, 0.075, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawPenguin2D(ctx, a, ph, air, sl, runA, pose) {
  const wad = Math.sin(ph) * 0.13 * (1 - sl) * (1 - air);
  ctx.save();
  ctx.translate(0, 0.85);
  ctx.rotate(wad * 0.5 + sl * 0.9);
  ctx.translate(0, -0.85);
  // feet
  ctx.fillStyle = a.beak;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * 0.16, 0.04 + Math.max(0, Math.sin(ph + (s > 0 ? Math.PI : 0))) * 0.06, 0.12, 0.055, 0, 0, TAU);
    ctx.fill();
  }
  // body
  ctx.fillStyle = a.body;
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 0.33, 0.46, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = a.belly;
  ctx.beginPath();
  ctx.ellipse(0, 0.76, 0.25, 0.38, 0, 0, TAU);
  ctx.fill();
  // flippers
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(s * 0.3, 0.98);
    ctx.rotate(s * (0.35 + Math.sin(ph) * 0.25 + sl * 0.9 - air * 1.1));
    ctx.fillStyle = a.dark;
    ctx.beginPath();
    ctx.ellipse(0, -0.2, 0.07, 0.22, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  // head
  ctx.fillStyle = a.body;
  ctx.beginPath();
  ctx.arc(0, 1.3, 0.235, 0, TAU);
  ctx.fill();
  ctx.fillStyle = a.belly;
  ctx.beginPath();
  ctx.ellipse(-0.09, 1.3, 0.095, 0.11, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0.09, 1.3, 0.095, 0.11, 0, 0, TAU);
  ctx.fill();
  // beak (3/4)
  ctx.fillStyle = a.beak;
  ctx.beginPath();
  ctx.moveTo(0.04, 1.29);
  ctx.lineTo(0.26, 1.24);
  ctx.lineTo(0.04, 1.2);
  ctx.closePath();
  ctx.fill();
  // eyes
  ctx.fillStyle = '#101014';
  ctx.beginPath();
  ctx.arc(-0.11, 1.33, 0.03, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.07, 1.33, 0.03, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawFalcon2D(ctx, a, ph, air, sl, runA, pose) {
  // tail fan
  ctx.fillStyle = a.dark;
  for (let k = -1; k <= 1; k++) {
    ctx.save();
    ctx.translate(0, 0.72);
    ctx.rotate(k * 0.22 + Math.sin(ph * 1.7) * 0.06);
    ctx.fillRect(-0.07, -0.36, 0.14, 0.42);
    ctx.restore();
  }
  // tucked talons
  ctx.fillStyle = a.beak;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * 0.11, 0.5, 0.05, 0.11, 0, 0, TAU);
    ctx.fill();
  }
  // wings
  const flap = Math.sin(ph * 2.1) * (0.62 + (pose.sf || 0.5) * 0.2) * (1 - air * 0.5) - sl * 0.5;
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(s * 0.16, 0.92);
    ctx.rotate(s * (-0.15 - flap));
    ctx.fillStyle = a.body;
    ctx.beginPath();
    ctx.moveTo(0, -0.08);
    ctx.quadraticCurveTo(s * 0.5, 0.05, s * 0.95, -0.2);
    ctx.lineTo(s * 0.88, 0.04);
    ctx.quadraticCurveTo(s * 0.45, 0.28, 0, 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = a.dark;
    ctx.beginPath();
    ctx.moveTo(s * 0.5, -0.08);
    ctx.lineTo(s * 0.95, -0.2);
    ctx.lineTo(s * 0.88, 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // body
  ctx.fillStyle = a.body;
  ctx.beginPath();
  ctx.ellipse(0, 0.82, 0.22, 0.34, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = a.belly;
  ctx.beginPath();
  ctx.ellipse(0, 0.72, 0.16, 0.24, 0, 0, TAU);
  ctx.fill();
  // head
  ctx.fillStyle = a.body;
  ctx.beginPath();
  ctx.arc(0, 1.24, 0.18, 0, TAU);
  ctx.fill();
  ctx.fillStyle = a.dark;
  ctx.beginPath();
  ctx.arc(0, 1.3, 0.165, Math.PI, TAU);
  ctx.fill();
  ctx.fillStyle = a.beak;
  ctx.beginPath();
  ctx.moveTo(0.02, 1.24);
  ctx.lineTo(0.24, 1.2);
  ctx.lineTo(0.03, 1.14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd21c';
  ctx.beginPath();
  ctx.arc(-0.1, 1.24, 0.03, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.08, 1.24, 0.03, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#0a0a0a';
  ctx.beginPath();
  ctx.arc(-0.1, 1.24, 0.016, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.08, 1.24, 0.016, 0, TAU);
  ctx.fill();
}

// =========================================================
// FX
// =========================================================
function updateParticles(parts, dt) {
  for (const p of parts) {
    if (p.life > 0) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 10 * dt;
    }
  }
}
function drawFx2D(ctx, pr, parts) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of parts) {
    if (p.life <= 0) continue;
    const q = pr.p(p.x, p.y, p.z);
    if (!q) continue;
    const a = clamp(p.life / p.max, 0, 1);
    const r = Math.max(1.4, q.s * 0.16);
    ctx.fillStyle = `rgba(${Math.round(p.r * 255)},${Math.round(p.g * 255)},${Math.round(p.b * 255)},${a.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(q.x, q.y, r * (0.5 + a * 0.6), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawSpeedLines2D(ctx, W, H, sf, boosting, t, cx, cy) {
  const a = clamp((sf - 0.14) * 1.0, 0, 0.72) * (boosting ? 1.3 : 1);
  if (a < 0.02) return;
  const N = 46;
  const R = seeded(99);
  const maxR = Math.hypot(W, H) * 0.62;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let i = 0; i < N; i++) {
    const ang = R() * TAU;
    const seed = R();
    const sp = 0.8 + R() * 1.2;
    const ph = mod(seed + t * sp * (0.5 + sf * 2.4), 1);
    const r0 = maxR * (0.18 + ph * 0.85);
    const len = maxR * (0.07 + sf * 0.2) * (0.4 + ph);
    const x0 = cx + Math.cos(ang) * r0;
    const y0 = cy + Math.sin(ang) * r0 * 0.95;
    const x1 = cx + Math.cos(ang) * (r0 + len);
    const y1 = cy + Math.sin(ang) * (r0 + len) * 0.95;
    ctx.strokeStyle = `rgba(255,255,255,${(a * ph * 0.85).toFixed(3)})`;
    ctx.lineWidth = (1 + ph * 2.4 * (0.5 + sf)) * (W / 390);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

// =========================================================
// VIEW CLASS
// =========================================================
export class View2D {
  constructor(canvas, camera) {
    this.canvas = canvas;
    this.camera = camera;
    this.ctx = canvas.getContext('2d');
    this.W = 390;
    this.H = 844;
    this.dpr = 1;
    this.stageId = 'highway';
    this.animalId = 'cheetah';
    this.t = 0;
    this.phase = 0;
    this.prevState = '';
  }
  setStage(id) {
    this.stageId = id;
  }
  setAnimal(id) {
    this.animalId = id;
  }
  resize(w, h, dpr) {
    this.W = w;
    this.H = h;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  draw(dt, gs) {
    const ctx = this.ctx;
    const W = this.W, H = this.H;
    const id = this.stageId;
    const th = TH[id];
    curFogHex = th.fog;
    this.t += dt;
    if (gs.fx) updateParticles(gs.fx, dt);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (gs.state === 'charselect') {
      this.drawCharSelect(ctx, W, H, dt, gs);
      return;
    }
    const pr = makeProj(this.camera, W, H);
    const st = gs.state;
    const r = gs.run;
    const inRun = r && (st === 'playing' || st === 'paused' || st === 'gameover' || st === 'crashing');
    const worldZ = inRun ? r.worldZ : gs.preview.worldZ;
    const speed = inRun ? r.speed : gs.preview.speed;
    const kmh = inRun ? r.kmh : 24 * 3.6;
    const sf = clamp(Math.sqrt(clamp(kmh, 0, 4200) / 3000), 0, 1.22);

    const hp = pr.p(0, 0, -9000);
    const horizonY = hp ? hp.y : H * 0.42;
    drawBackdrop(ctx, W, H, id, horizonY, pr.camX, pr.camY, this.t, gs);
    drawGround(ctx, pr, id, worldZ, horizonY, this.t);
    drawProps(ctx, pr, id, worldZ, this.t);

    if (inRun) {
      for (const it of gs.items) drawItem2D(ctx, pr, it, worldZ, this.t);
      const obs = gs.obstacles.filter((o) => !o.smashed && o.obj && o.obj.visible !== false).sort((a, b) => b.d - a.d);
      for (const ob of obs) drawObstacle2D(ctx, pr, ob, worldZ, this.t);
    }

    // player
    const air = r && !r.onGround ? 1 : 0;
    const sl = r ? r.slideAmt || 0 : 0;
    this.phase += dt * (7.5 + 15 * Math.min(1.25, sf)) * (1 - sl * 0.6) * (1 - air * 0.35);
    const sleepF = inRun && st === 'paused' ? 0 : 1;
    const playPhase = this.phase;
    const feet = pr.p(0, 0, 0);
    if (feet) {
      const sx = feet.x, sy = feet.y, unit = feet.s;
      if (inRun && r) {
        const px = r.x * 0.55 * 0 + r.x; // player x
        const pj = pr.p(px, 0, 0);
        if (pj) {
          if (r.shield > 0) {
            ctx.save();
            ctx.strokeStyle = 'rgba(95,208,255,0.85)';
            ctx.fillStyle = 'rgba(95,208,255,0.14)';
            ctx.lineWidth = 2.5;
            const cr = pj.s * 1.15 * (1 + Math.sin(this.t * 6) * 0.03);
            ctx.beginPath();
            ctx.arc(pj.x, pj.y - pj.s * 0.85, cr, 0, TAU);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
          if (r.magnetT > 0) {
            ctx.save();
            ctx.strokeStyle = 'rgba(255,106,216,0.75)';
            ctx.setLineDash([8, 8]);
            ctx.lineDashOffset = -this.t * 40;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(pj.x, pj.y, pj.s * 1.5, pj.s * 0.42, 0, 0, TAU);
            ctx.stroke();
            ctx.restore();
          }
          drawAnimal(ctx, this.animalId, pj.x, pj.y, pj.s, {
            lift: r.y,
            phase: playPhase,
            sf,
            slide: sl,
            air,
            vy: r.vy,
            lean: r.lean,
            crash: st === 'crashing' ? r.crashT : -1,
          });
        }
      } else {
        // preview run (title / stage select)
        drawAnimal(ctx, this.animalId, sx, sy, unit, { lift: 0, phase: playPhase, sf: 0.42, slide: 0, air: 0, vy: 0, lean: 0, crash: -1 });
      }
    }

    if (gs.fx) drawFx2D(ctx, pr, gs.fx);
    const vp = pr.p(0, 1.4, -600) || { x: W / 2, y: H / 2 };
    drawSpeedLines2D(ctx, W, H, sf, !!r && r.boostT > 0 && st === 'playing', this.t, vp.x, vp.y);
    if (r && r.boostT > 0 && st === 'playing') {
      const g2 = ctx.createRadialGradient(W / 2, H / 2, W * 0.25, W / 2, H / 2, H * 0.62);
      g2.addColorStop(0, 'rgba(255,140,30,0)');
      g2.addColorStop(1, 'rgba(255,110,20,0.28)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, W, H);
    }
  }

  drawCharSelect(ctx, W, H, dt, gs) {
    const id = this.stageId;
    const th = TH[id];
    // themed backdrop
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, th.sky[0]);
    g.addColorStop(0.55, th.sky[1]);
    g.addColorStop(1, th.sky[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (th.night) {
      const R = seeded(31);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(230,238,255,${0.3 + 0.6 * R()})`;
        ctx.fillRect(R() * W, R() * H * 0.8, 1.5, 1.5);
      }
    }
    // stage tone floor
    const fy = H * 0.66;
    const fg = ctx.createLinearGradient(0, fy, 0, H);
    fg.addColorStop(0, mixHex(th.fog, th.road[0], 0.35));
    fg.addColorStop(1, th.road[1]);
    ctx.fillStyle = fg;
    ctx.fillRect(0, fy, W, H - fy);
    // podium glow
    const cx = W / 2, cy = fy + 26;
    glow(ctx, cx, cy, W * 0.55, th.glow || th.night ? '#9fe9ff' : '#ffe9a8', 0.45);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.ellipse(0, 0, W * 0.36, W * 0.09, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, W * 0.36, W * 0.09, 0, 0, TAU);
    ctx.stroke();
    // rotating ring
    const rot = this.t * 0.9;
    ctx.setLineDash([14, 18]);
    ctx.lineDashOffset = -rot * 40;
    ctx.strokeStyle = th.glow || th.night ? '#8fe9ff' : '#ffe08a';
    ctx.beginPath();
    ctx.ellipse(0, 0, W * 0.42, W * 0.11, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // big animal portrait, turning (flip) with orbit
    const orbit = gs.preview.camOrbit || 0;
    const flip = Math.sin(orbit);
    const bob = Math.sin(this.t * 2.2) * 6;
    const sfP = 0.45;
    this.phase += dt * 9;
    ctx.save();
    ctx.translate(cx, cy - 4 + bob);
    ctx.scale(flip >= 0 ? 1 : -1, 1);
    ctx.scale(1 - Math.abs(flip) * 0.12, 1);
    const unit = W * 0.24;
    drawAnimal(ctx, this.animalId, 0, 0, unit, { lift: 0, phase: this.phase, sf: sfP, slide: 0, air: 0, vy: 0, lean: 0, crash: -1 });
    ctx.restore();
    // soft vignette bottom
    const vg = ctx.createLinearGradient(0, H * 0.5, 0, H);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(4,8,20,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, H * 0.5, W, H * 0.5);
  }
}
