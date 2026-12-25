// Xuan-paper ink simulation on the GPU.
// Channels: R = water, G = wet ink (mobile), B = dry ink (fixed on fiber), A = unused.
// Ping-pong HalfFloat render targets (auto-fallback to UnsignedByte on WebGL2 devices
// without EXT_color_buffer_half_float / EXT_color_buffer_float).
import * as THREE from 'three';
import { makeRT, FullscreenPass, QUAD_VERT, halfToFloat } from './glutil.js';

const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;

uniform sampler2D uState;
uniform sampler2D uFiber;
uniform vec2 uTexel;
uniform float uDt;         // frame units (1.0 = 1/60s)
uniform float uPaper;      // 0 = raw xuan (生宣), 1 = sized (熟宣)
uniform float uAspect;

uniform vec2 uA;           // dab segment start (uv)
uniform vec2 uB;           // dab segment end (uv)
uniform float uDabOn;
uniform float uDabR;       // radius (uv-y units)
uniform float uDabInk;
uniform float uDabWater;
uniform float uDabDry;
uniform float uSeed;
uniform float uTaper;
uniform float uInkSat;     // max wet ink stored (1.0)

float segDist(vec2 p, vec2 a, vec2 b, out float t) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
  t = h;
  return length(pa - ba * h);
}

void main() {
  vec2 p = vUv;
  vec4 c = texture2D(uState, p);
  float w = c.r, ink = c.g, dry = c.b;

  vec3 f1 = texture2D(uFiber, p * vec2(3.1, 2.2) + vec2(0.13, 0.71)).rgb;
  vec3 f2 = texture2D(uFiber, p * vec2(9.0, 6.4) + vec2(0.37, 0.11)).rgb;
  float fnoise = clamp(f1.r * 0.55 + f2.g * 0.30 + f1.b * 0.25, 0.0, 1.0);

  vec2 e = uTexel;
  vec4 cl = texture2D(uState, p - vec2(e.x, 0.0));
  vec4 cr = texture2D(uState, p + vec2(e.x, 0.0));
  vec4 cd = texture2D(uState, p - vec2(0.0, e.y));
  vec4 cu = texture2D(uState, p + vec2(0.0, e.y));

  float lapW = cl.r + cr.r + cd.r + cu.r - 4.0 * w;
  float lapI = cl.g + cr.g + cd.g + cu.g - 4.0 * ink;

  // --- capillary diffusion (anisotropic, fiber modulated) -----------------
  float kGen = mix(0.20, 0.020, uPaper);           // raw spreads strongly, sized barely
  float perm = mix(0.42, 1.55, fnoise);
  float kw = kGen * perm;
  float kwDt = min(kw * uDt, 0.215);               // explicit-scheme stability clamp
  float wN = w + kwDt * lapW;

  // long horizontal fibers (xuan paper is laid with fibers mostly along one axis):
  // add wispy bleed along the fibers, strong only on raw paper
  vec2 longOff = vec2(0.0125, 0.0);
  float wl = texture2D(uState, p - longOff).r;
  float wr = texture2D(uState, p + longOff).r;
  float wisp = (wl + wr - 2.0 * w) * f1.r;
  wN += min(uDt * wisp * mix(0.55, 0.05, uPaper), 0.10);

  // ink diffusion: follows water; edge (low water) gets less mobile
  float mobile = clamp(0.30 + 1.0 * w, 0.0, 1.0);
  float kIDt = min(kw * 1.05 * uDt, 0.20);
  float iN = ink + kIDt * lapI * mobile;
  // ink carried with water flow (toward drier paper) concentrates at wet fringe
  vec2 gradW = vec2(cr.r - cl.r, cu.r - cd.r) * 0.5;
  vec2 gradI = vec2(cr.g - cl.g, cu.g - cd.g) * 0.5;
  iN += dot(gradW, gradI) * (1.6 * mobile) * mix(1.0, 0.3, uPaper);

  // wet edge darkening (coffee ring): where water drops sharply next to wet paper,
  // pigment piles up along the boundary
  float ringMask = smoothstep(0.02, 0.12, w) * (1.0 - smoothstep(0.28, 0.75, w));
  float steep = clamp(length(gradW) * 18.0, 0.0, 1.0);
  iN += uDt * ringMask * steep * ink * mix(0.085, 0.03, uPaper);

  // --- evaporation & fixation --------------------------------------------
  float evap = uDt * mix(0.0019, 0.0017, uPaper) * smoothstep(0.0, 0.06, w);
  wN = max(0.0, wN - evap);

  float edge = 1.0 - smoothstep(0.0, 0.55, wN);   // drier -> fixes faster
  float fix = clamp(uDt * mix(0.0022, 0.045, edge) * (1.0 - 0.35 * wN), 0.0, 1.0);
  float fixAmt = max(iN, 0.0) * fix;
  float dN = dry + fixAmt;
  iN -= fixAmt;

  // --- brush dab injection (capsule segment a->b) -------------------------
  if (uDabOn > 0.5) {
    vec2 pa = vec2(p.x * uAspect, p.y);
    vec2 a = vec2(uA.x * uAspect, uA.y);
    vec2 b = vec2(uB.x * uAspect, uB.y);
    float t;
    float d = segDist(pa, a, b, t);
    float r = max(uDabR * uTaper, 1e-4);
    float fall = smoothstep(r, r * 0.32, d);
    fall *= 0.86 + 0.30 * fnoise;
    float core = smoothstep(r * 0.95, r * 0.25, d);

    vec2 dir = normalize(b - a + vec2(1e-6, 0.0));
    vec2 perp = vec2(-dir.y, dir.x);
    float across = dot(pa - mix(a, b, t), perp) / r;   // -1..1 across the bristle width

    // multi-strand bristles: fine noise bands running along stroke direction
    float sA = texture2D(uFiber, vec2(across * 0.33 + 0.5, uSeed + t * 0.12)).b;
    float sB = texture2D(uFiber, vec2(across * 1.45 + 0.5, uSeed * 2.3 + t * 0.06)).r;
    float strand = sA * 0.45 + sB * 0.55;              // 0..1
    float dryAmt = clamp(uDabDry, 0.0, 1.0);
    float thr = dryAmt * 0.82 - 0.04;
    float pattern = mix(1.0, smoothstep(thr, thr + 0.30, strand + 0.10), dryAmt);
    // brush edge is thinner than the centre (round tuft)
    float tuft = fall * mix(0.5, 1.0, core) * (1.0 - 0.55 * across * across);

    wN = clamp(wN + uDabWater * tuft * uDt * 0.19, 0.0, 1.0);
    iN = clamp(iN + uDabInk * tuft * pattern * uDt * 0.40, 0.0, uInkSat);
  }

  wN = clamp(wN, 0.0, 1.0);
  iN = clamp(iN, 0.0, uInkSat);
  dN = clamp(dN, 0.0, 1.0);
  gl_FragColor = vec4(wN, iN, dN, 1.0);
}
`;

export class InkSim {
  constructor(renderer, fiberTex, opts = {}) {
    this.renderer = renderer;
    this.half = opts.halfFloat !== false;
    this.w = opts.width || 512;
    this.h = opts.height || 362;
    this.aspect = opts.aspect || (2.9 / 2.05);
    this.rtA = makeRT(this.w, this.h, this.half);
    this.rtB = makeRT(this.w, this.h, this.half);
    this.read = this.rtA;
    this.write = this.rtB;
    this.pass = new FullscreenPass(renderer);

    this.uniforms = {
      uState: { value: null },
      uFiber: { value: fiberTex },
      uTexel: { value: new THREE.Vector2(1 / this.w, 1 / this.h) },
      uDt: { value: 1.0 },
      uPaper: { value: 0.0 },
      uAspect: { value: this.aspect },
      uA: { value: new THREE.Vector2(0.5, 0.5) },
      uB: { value: new THREE.Vector2(0.5, 0.5) },
      uDabOn: { value: 0.0 },
      uDabR: { value: 0.05 },
      uDabInk: { value: 0.0 },
      uDabWater: { value: 0.0 },
      uDabDry: { value: 0.0 },
      uSeed: { value: 0.0 },
      uTaper: { value: 1.0 },
      uInkSat: { value: 0.82 },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
    });
    this.clear();
  }

  get texture() { return this.read.texture; }

  clear() {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.rtA); r.setClearColor(0x000000, 0); r.clear(true, false, false);
    r.setRenderTarget(this.rtB); r.clear(true, false, false);
    r.setRenderTarget(prev);
  }

  // params: { dt, paper, dab:{on,ax,ay,bx,by,r,ink,water,dry,seed,taper} }
  step(params) {
    const u = this.uniforms;
    u.uDt.value = Math.min(Math.max(params.dt, 0.35), 1.8);
    u.uPaper.value = params.paper;
    const d = params.dab;
    if (d && d.on) {
      u.uDabOn.value = 1.0;
      u.uA.value.set(d.ax, d.ay); u.uB.value.set(d.bx, d.by);
      u.uDabR.value = d.r; u.uDabInk.value = d.ink; u.uDabWater.value = d.water;
      u.uDabDry.value = d.dry; u.uSeed.value = d.seed; u.uTaper.value = d.taper;
    } else {
      u.uDabOn.value = 0.0;
    }
    u.uState.value = this.read.texture;
    this.pass.render(this.material, this.write);
    const t = this.read; this.read = this.write; this.write = t;
    return this.read;
  }

  // One GPU readback of the whole state (fast, avoids many small readPixels).
  readAll() {
    const n = this.w * this.h * 4;
    if (this.half) {
      const buf = new Uint16Array(n);
      this.renderer.readRenderTargetPixels(this.read, 0, 0, this.w, this.h, buf);
      return { buf, half: true };
    }
    const buf = new Uint8Array(n);
    this.renderer.readRenderTargetPixels(this.read, 0, 0, this.w, this.h, buf);
    return { buf, half: false };
  }

  _val(all, idx) {
    return all.half ? halfToFloat(all.buf[idx]) : all.buf[idx] / 255;
  }

  // Debug / test readback: returns {water, wet, dry} at uv (0..1)
  sampleAt(u, v) {
    const x = Math.min(this.w - 1, Math.max(0, Math.round(u * (this.w - 1))));
    const y = Math.min(this.h - 1, Math.max(0, Math.round(v * (this.h - 1)))); // RT row 0 = uv.y 0
    if (this.half) {
      const buf = new Uint16Array(4);
      this.renderer.readRenderTargetPixels(this.read, x, y, 1, 1, buf);
      return { water: halfToFloat(buf[0]), wet: halfToFloat(buf[1]), dry: halfToFloat(buf[2]) };
    }
    const buf = new Uint8Array(4);
    this.renderer.readRenderTargetPixels(this.read, x, y, 1, 1, buf);
    return { water: buf[0] / 255, wet: buf[1] / 255, dry: buf[2] / 255 };
  }

  // Grid summary in ONE readback: mean water/wet/dry, peaks, and ink spread around (cx,cy).
  analyze(cx = 0.5, cy = 0.5, N = 56, thr = 0.012) {
    const all = this.readAll();
    const w = this.w, h = this.h;
    let sw = 0, si = 0, sd = 0, n = 0, mw = 0, mi = 0, md = 0;
    let count = 0, sum = 0, maxD = 0, peak = 0;
    const aspect = this.aspect;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const px = Math.min(w - 1, Math.floor((i + 0.5) / N * w));
        const py = Math.min(h - 1, Math.floor((j + 0.5) / N * h));
        const idx = (py * w + px) * 4;
        const wa = this._val(all, idx), we = this._val(all, idx + 1), dr = this._val(all, idx + 2);
        sw += wa; si += we; sd += dr; n++;
        mw = Math.max(mw, wa); mi = Math.max(mi, we); md = Math.max(md, dr);
        const a = we + dr * 1.28;
        peak = Math.max(peak, a);
        if (a > thr) {
          const u = (i + 0.5) / N, v = (j + 0.5) / N;
          const d = Math.hypot((u - cx) * aspect, v - cy);
          count++; sum += d; maxD = Math.max(maxD, d);
        }
      }
    }
    // full-resolution ink extent (pixels) around (cx, cy)
    let fcount = 0, fsum = 0, fmax = 0;
    if (N > 0) {
      for (let py = 0; py < h; py += 2) {
        for (let px = 0; px < w; px += 2) {
          const idx = ((py * w) + px) * 4;
          const a = this._val(all, idx + 1) + this._val(all, idx + 2) * 1.28;
          if (a > 0.008) {
            const u = (px + 0.5) / w, v = (py + 0.5) / h;
            const d = Math.hypot((u - cx) * aspect, v - cy);
            fcount++; fsum += d; fmax = Math.max(fmax, d);
          }
        }
      }
    }
    return {
      energy: { water: sw / n, wet: si / n, dry: sd / n, maxWet: mi, maxDry: md },
      spread: {
        count, meanDist: count ? +(sum / count).toFixed(4) : 0, maxDist: +maxD.toFixed(4), peak: +peak.toFixed(3),
        px: fcount, pxMeanR: fcount ? +(fsum / fcount).toFixed(5) : 0, pxMaxR: +fmax.toFixed(4),
      },
    };
  }

  energy() { return this.analyze().energy; }
}
