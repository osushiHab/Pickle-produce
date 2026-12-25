// 2D wave + ink-plume simulation for the water bowl (筆洗) and the inkstone pool (墨池).
// Channels: R = wave height (encoded), G = ink concentration (0..1).
// Two-texture ping-pong wave equation: h' = 2h - h_prev + k * lap(h), damped.
import * as THREE from 'three';
import { makeRT, FullscreenPass, QUAD_VERT, halfToFloat } from './glutil.js';

const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;

uniform sampler2D uCur;
uniform sampler2D uPrev;
uniform vec2 uTexel;
uniform float uHOff;
uniform float uHScale;
uniform float uWaveK;
uniform float uDamp;
uniform float uInkDiff;
uniform float uInkDecay;
uniform float uDt;
uniform float uCircle;        // 1 = bowl (circular damping), 0 = pool

uniform vec4 uPush;           // xy = centre (uv), z = radius(uv), w = strength
uniform vec2 uVel;            // stir velocity (uv / frame)
uniform float uStir;          // 0..1 advection strength
uniform vec4 uInkSrc;         // xy = centre, z = radius, w = ink per frame

float hAt(vec2 p) { return (texture2D(uCur, p).r - uHOff) / uHScale; }

void main() {
  vec2 p = vUv;
  vec4 cur = texture2D(uCur, p);
  vec4 prev = texture2D(uPrev, p);
  float h = (cur.r - uHOff) / uHScale;
  float hp = (prev.r - uHOff) / uHScale;

  float hl = hAt(p - vec2(uTexel.x, 0.0));
  float hr = hAt(p + vec2(uTexel.x, 0.0));
  float hd = hAt(p - vec2(0.0, uTexel.y));
  float hu = hAt(p + vec2(0.0, uTexel.y));
  float lap = hl + hr + hd + hu - 4.0 * h;

  float hN = (2.0 * h - hp) + uWaveK * lap * min(uDt, 1.25);
  hN *= pow(uDamp, uDt);

  // (the simulated square is larger than the visible bowl water disc, so the
  //  clamp-to-edge reflection happens at the square border = natural rim bounce)

  // brush disturbance
  float pd = length(p - uPush.xy) / max(uPush.z, 1e-4);
  float push = exp(-pd * pd * 1.8) * uPush.w;
  hN += push;

  // ink advection + diffusion
  float ink = cur.g;
  if (uStir > 0.001) {
    vec2 src = clamp(p - uVel, 0.0, 1.0);
    float ad = texture2D(uCur, src).g;
    ink = mix(ink, ad, clamp(uStir, 0.0, 0.92));
  }
  float il = texture2D(uCur, p - vec2(uTexel.x, 0.0)).g;
  float ir = texture2D(uCur, p + vec2(uTexel.x, 0.0)).g;
  float id = texture2D(uCur, p - vec2(0.0, uTexel.y)).g;
  float iu = texture2D(uCur, p + vec2(0.0, uTexel.y)).g;
  ink += uInkDiff * uDt * (il + ir + id + iu - 4.0 * ink);

  float idist = length(p - uInkSrc.xy) / max(uInkSrc.z, 1e-4);
  ink += uInkSrc.w * exp(-idist * idist * 1.6) * uDt;
  ink = max(0.0, ink * (1.0 - uInkDecay * uDt));
  ink = clamp(ink, 0.0, 1.0);

  gl_FragColor = vec4(hN * uHScale + uHOff, ink, 0.0, 1.0);
}
`;

export class FluidSim {
  constructor(renderer, size = 256, opts = {}) {
    this.renderer = renderer;
    this.half = opts.halfFloat !== false;
    this.size = size;
    this.rtA = makeRT(size, size, this.half);
    this.rtB = makeRT(size, size, this.half);
    this.rtC = makeRT(size, size, this.half);
    this.cur = this.rtA;      // h_n, ink
    this.prev = this.rtB;     // h_{n-1}
    this.write = this.rtC;    // h_{n+1} (never sampled while being written)
    this.pass = new FullscreenPass(renderer);
    this.hOff = this.half ? 0.0 : 0.5;
    this.hScale = this.half ? 1.0 : 0.25;
    this.uniforms = {
      uCur: { value: null },
      uPrev: { value: null },
      uTexel: { value: new THREE.Vector2(1 / size, 1 / size) },
      uHOff: { value: this.hOff },
      uHScale: { value: this.hScale },
      uWaveK: { value: opts.waveK ?? 0.19 },
      uDamp: { value: opts.damp ?? 0.992 },
      uInkDiff: { value: opts.inkDiff ?? 0.085 },
      uInkDecay: { value: opts.inkDecay ?? 0.00025 },
      uDt: { value: 1.0 },
      uCircle: { value: opts.circle ? 1.0 : 0.0 },
      uPush: { value: new THREE.Vector4(0.5, 0.5, 0.05, 0.0) },
      uVel: { value: new THREE.Vector2(0, 0) },
      uStir: { value: 0.0 },
      uInkSrc: { value: new THREE.Vector4(0.5, 0.5, 0.05, 0.0) },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
    });
    // clear pass: R = uHOff (0 for float, 0.5 for byte-encoded heights)
    this.clearMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: `precision highp float; varying vec2 vUv; uniform float uOff; void main(){ gl_FragColor = vec4(uOff, 0.0, 0.0, 1.0); }`,
      uniforms: { uOff: { value: this.hOff } },
      depthTest: false, depthWrite: false,
    });
    this.clear();
  }

  get texture() { return this.cur.texture; }

  clear() {
    this.pass.render(this.clearMat, this.rtA);
    this.pass.render(this.clearMat, this.rtB);
    this.pass.render(this.clearMat, this.rtC);
  }

  step(p = {}) {
    const u = this.uniforms;
    u.uDt.value = Math.min(Math.max(p.dt ?? 1, 0.35), 1.8);
    if (p.push) u.uPush.value.set(p.push.x, p.push.y, p.push.r, p.push.strength);
    else u.uPush.value.w = 0;
    if (p.vel) u.uVel.value.set(p.vel.x, p.vel.y); else u.uVel.value.set(0, 0);
    u.uStir.value = p.stir ?? 0;
    if (p.ink) u.uInkSrc.value.set(p.ink.x, p.ink.y, p.ink.r, p.ink.amount);
    else u.uInkSrc.value.w = 0;
    u.uCur.value = this.cur.texture;
    u.uPrev.value = this.prev.texture;
    this.pass.render(this.material, this.write); // write h_{n+1}
    const oldPrev = this.prev;
    this.prev = this.cur;
    this.cur = this.write;
    this.write = oldPrev;
  }

  heightAt(u, v) {
    const x = Math.min(this.size - 1, Math.max(0, Math.round(u * (this.size - 1))));
    const y = Math.min(this.size - 1, Math.max(0, Math.round((1 - v) * (this.size - 1))));
    if (this.half) {
      const buf = new Uint16Array(4);
      this.renderer.readRenderTargetPixels(this.cur, x, y, 1, 1, buf);
      return { h: halfToFloat(buf[0]), ink: halfToFloat(buf[1]) };
    }
    const buf = new Uint8Array(4);
    this.renderer.readRenderTargetPixels(this.cur, x, y, 1, 1, buf);
    return { h: (buf[0] / 255 - this.hOff) / this.hScale, ink: buf[1] / 255 };
  }

  // max |h| and mean ink sampled on a grid (debug/tests)
  stats() {
    let maxH = 0, ink = 0, n = 0;
    for (let gy = 0; gy < 16; gy++) for (let gx = 0; gx < 16; gx++) {
      const s = this.heightAt((gx + 0.5) / 16, (gy + 0.5) / 16);
      maxH = Math.max(maxH, Math.abs(s.h)); ink += s.ink; n++;
    }
    return { maxH, ink: ink / n };
  }
}
