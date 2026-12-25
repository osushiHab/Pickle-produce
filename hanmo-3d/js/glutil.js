// Shared GPU helpers: fullscreen pass, render target creation with float fallback.
import * as THREE from 'three';

export function supportsHalfFloat(renderer) {
  try {
    const ext = renderer.extensions;
    return !!(ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'));
  } catch (e) { return false; }
}

export function makeRT(w, h, halfFloat, filter) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: filter || THREE.LinearFilter,
    magFilter: filter || THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  rt.texture.colorSpace = THREE.NoColorSpace;
  return rt;
}

export function halfToFloat(h) {
  const s = (h & 0x8000) >> 15;
  const e = (h & 0x7C00) >> 10;
  const f = h & 0x03FF;
  if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
  if (e === 0x1F) return f ? NaN : (s ? -1 : 1) * Infinity;
  return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
}

export class FullscreenPass {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }
  render(material, target) {
    const r = this.renderer;
    this.quad.material = material;
    const prevAuto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(target || null);
    r.render(this.scene, this.cam);
    r.autoClear = prevAuto;
    r.setRenderTarget(null);
  }
}

export const QUAD_VERT = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;
