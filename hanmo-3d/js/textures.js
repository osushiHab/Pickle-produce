// Procedural textures (no external assets). Canvas 2D + DataTexture.
import * as THREE from 'three';

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/* ------------------------------------------------------------------ */
/* Xuan paper fiber map:  R = long fibers, G = fine grain, B = short fibers */
/* ------------------------------------------------------------------ */
export function makeFiberTexture(size = 512) {
  const rnd = mulberry32(20261225);
  const cr = makeCanvas(size, size), cg = makeCanvas(size, size), cb = makeCanvas(size, size);
  const xr = cr.getContext('2d'), xg = cg.getContext('2d'), xb = cb.getContext('2d');
  for (const x of [xr, xg, xb]) { x.fillStyle = '#000'; x.fillRect(0, 0, size, size); }

  const drawFibers = (ctx, count, minLen, maxLen, angleJitter, baseAngle, alphaMax, widthMax) => {
    for (let i = 0; i < count; i++) {
      const x0 = rnd() * size, y0 = rnd() * size;
      const ang = baseAngle + (rnd() - 0.5) * angleJitter;
      const len = minLen + rnd() * (maxLen - minLen);
      const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
      const bend = (rnd() - 0.5) * len * 0.28;
      const a = 0.06 + rnd() * alphaMax;
      ctx.strokeStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      ctx.lineWidth = 0.5 + rnd() * widthMax;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const sx = x0 + ox, sy = y0 + oy;
          if (sx < -len || sx > size + len || sy < -len || sy > size + len) continue;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(sx + dx * 0.5 - dy / len * bend, sy + dy * 0.5 + dx / len * bend, sx + dx, sy + dy);
          ctx.stroke();
        }
      }
    }
  };
  // R: long horizontal-biased fibers
  drawFibers(xr, 1500, 26, 130, 0.5, 0, 0.42, 1.3);
  drawFibers(xr, 280, 30, 120, 2.6, 1.2, 0.30, 1.0);
  // B: shorter cross fibers (more vertical bias)
  drawFibers(xb, 1100, 10, 46, 1.0, Math.PI / 2, 0.42, 1.0);
  drawFibers(xb, 420, 12, 40, 2.4, 0.2, 0.3, 0.8);

  // G: fine grain noise, lightly blurred
  const gi = xg.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const v = 40 + rnd() * 140;
      gi.data[i] = gi.data[i + 1] = gi.data[i + 2] = v; gi.data[i + 3] = 255;
    }
  }
  xg.putImageData(gi, 0, 0);
  // soften noise with low-alpha overlay of shifted copies
  xg.globalAlpha = 0.5; xg.drawImage(cg, 1, 1); xg.globalAlpha = 1;

  const R = xr.getImageData(0, 0, size, size).data;
  const G = xg.getImageData(0, 0, size, size).data;
  const B = xb.getImageData(0, 0, size, size).data;
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    out[i * 4] = R[i * 4];
    out[i * 4 + 1] = G[i * 4];
    out[i * 4 + 2] = B[i * 4];
    out[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* Warm walnut desk wood: color + bump + roughness                      */
/* ------------------------------------------------------------------ */
export function makeWoodTextures() {
  const W = 1024, H = 512;
  const rnd = mulberry32(777);
  const c = makeCanvas(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#6c4527'); g.addColorStop(0.5, '#7a4f2c'); g.addColorStop(1, '#5e3a20');
  x.fillStyle = g; x.fillRect(0, 0, W, H);

  // broad color bands
  for (let i = 0; i < 26; i++) {
    const y = rnd() * H, h = 6 + rnd() * 34;
    x.fillStyle = `rgba(${rnd() > 0.5 ? '40,22,10' : '160,110,64'},${(0.04 + rnd() * 0.08).toFixed(3)})`;
    x.fillRect(0, y, W, h);
  }
  // wavy grain lines
  for (let i = 0; i < 190; i++) {
    const y0 = rnd() * H;
    const amp = 3 + rnd() * 14, freq = 0.002 + rnd() * 0.008, ph = rnd() * 6.28;
    const dark = rnd() > 0.35;
    x.strokeStyle = dark ? `rgba(38,20,8,${(0.08 + rnd() * 0.22).toFixed(3)})`
                         : `rgba(190,135,80,${(0.04 + rnd() * 0.12).toFixed(3)})`;
    x.lineWidth = 0.6 + rnd() * 2.4;
    x.beginPath();
    for (let px = 0; px <= W; px += 8) {
      const y = y0 + Math.sin(px * freq + ph) * amp + Math.sin(px * freq * 3.1 + ph * 2) * amp * 0.25;
      if (px === 0) x.moveTo(px, y); else x.lineTo(px, y);
    }
    x.stroke();
  }
  // knots
  for (let k = 0; k < 3; k++) {
    const kx = 120 + rnd() * (W - 240), ky = 60 + rnd() * (H - 120);
    for (let r = 4; r < 52; r += 4) {
      x.strokeStyle = `rgba(40,22,10,${(0.22 - r * 0.003).toFixed(3)})`;
      x.lineWidth = 1.2;
      x.beginPath(); x.ellipse(kx, ky, r * 2.1, r * 0.85, 0.1, 0, Math.PI * 2); x.stroke();
    }
    x.fillStyle = 'rgba(32,17,8,.5)';
    x.beginPath(); x.ellipse(kx, ky, 9, 4.5, 0.1, 0, Math.PI * 2); x.fill();
  }
  // fine pores
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = `rgba(30,16,6,${(0.05 + rnd() * 0.12).toFixed(3)})`;
    x.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 5, 0.8);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  // grayscale bump from same pattern
  const cb = makeCanvas(W, H), xb = cb.getContext('2d');
  xb.drawImage(c, 0, 0);
  const im = xb.getImageData(0, 0, W, H);
  for (let i = 0; i < im.data.length; i += 4) {
    const l = (im.data[i] * 0.3 + im.data[i + 1] * 0.5 + im.data[i + 2] * 0.2);
    im.data[i] = im.data[i + 1] = im.data[i + 2] = l;
  }
  xb.putImageData(im, 0, 0);
  const bump = new THREE.CanvasTexture(cb);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;

  return { map, bump };
}

/* ------------------------------------------------------------------ */
/* Bamboo handle strip                                                 */
/* ------------------------------------------------------------------ */
export function makeBambooTexture() {
  const W = 128, H = 512;
  const rnd = mulberry32(99);
  const c = makeCanvas(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#8a6a3a'); g.addColorStop(0.32, '#d2b178'); g.addColorStop(0.55, '#e0c48d');
  g.addColorStop(0.8, '#c09a5e'); g.addColorStop(1, '#7d5d32');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    x.strokeStyle = `rgba(${rnd() > 0.5 ? '90,65,30' : '245,225,180'},${(0.05 + rnd() * 0.12).toFixed(3)})`;
    x.lineWidth = 0.5 + rnd() * 1.5;
    const px = rnd() * W;
    x.beginPath(); x.moveTo(px, 0); x.lineTo(px + (rnd() - 0.5) * 8, H); x.stroke();
  }
  // bamboo nodes
  for (const fy of [0.16, 0.5, 0.84]) {
    const y = H * fy;
    const ng = x.createLinearGradient(0, y - 7, 0, y + 7);
    ng.addColorStop(0, 'rgba(70,45,18,0)'); ng.addColorStop(0.42, 'rgba(70,45,18,.55)');
    ng.addColorStop(0.5, 'rgba(40,24,8,.85)'); ng.addColorStop(0.6, 'rgba(240,220,170,.5)');
    ng.addColorStop(1, 'rgba(70,45,18,0)');
    x.fillStyle = ng; x.fillRect(0, y - 7, W, 14);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/* ------------------------------------------------------------------ */
/* Dark carved slate for the inkstone                                  */
/* ------------------------------------------------------------------ */
export function makeStoneTextures() {
  const S = 256;
  const rnd = mulberry32(4242);
  const c = makeCanvas(S, S), x = c.getContext('2d');
  x.fillStyle = '#1b1b20'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 5200; i++) {
    const v = rnd();
    x.fillStyle = v > 0.72 ? `rgba(110,112,126,${(0.05 + rnd() * 0.22).toFixed(3)})`
                           : `rgba(6,6,10,${(0.1 + rnd() * 0.3).toFixed(3)})`;
    const s = 0.5 + rnd() * 2.4;
    x.fillRect(rnd() * S, rnd() * S, s, s);
  }
  for (let i = 0; i < 26; i++) {
    x.strokeStyle = `rgba(120,120,135,${(0.04 + rnd() * 0.08).toFixed(3)})`;
    x.lineWidth = 0.6 + rnd();
    x.beginPath();
    let px = rnd() * S, py = rnd() * S;
    x.moveTo(px, py);
    for (let k = 0; k < 5; k++) { px += (rnd() - 0.5) * 60; py += (rnd() - 0.5) * 26; x.lineTo(px, py); }
    x.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(2, 1.4);
  const bump = new THREE.CanvasTexture(c);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(2, 1.4);
  return { map, bump };
}

/* ------------------------------------------------------------------ */
/* Desk environment equirect (warm window light) for PBR reflections    */
/* ------------------------------------------------------------------ */
export function makeEnvTexture() {
  const W = 512, H = 256;
  const c = makeCanvas(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#3a2a1c'); g.addColorStop(0.42, '#6b4f33'); g.addColorStop(0.55, '#2a1d12'); g.addColorStop(1, '#0d0906');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // window (upper left) soft bright rectangle
  const wg = x.createRadialGradient(120, 70, 4, 120, 70, 120);
  wg.addColorStop(0, 'rgba(255,247,228,1)'); wg.addColorStop(0.35, 'rgba(255,236,200,.75)'); wg.addColorStop(1, 'rgba(255,220,170,0)');
  x.fillStyle = wg; x.fillRect(0, 0, 300, 190);
  x.fillStyle = 'rgba(255,250,238,.92)'; x.fillRect(62, 34, 96, 72);
  x.strokeStyle = 'rgba(60,40,24,.9)'; x.lineWidth = 4;
  x.strokeRect(62, 34, 96, 72); x.beginPath(); x.moveTo(110, 34); x.lineTo(110, 106); x.moveTo(62, 70); x.lineTo(158, 70); x.stroke();
  // subtle warm bounce
  x.fillStyle = 'rgba(255,200,130,.16)'; x.fillRect(0, 150, W, 60);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
