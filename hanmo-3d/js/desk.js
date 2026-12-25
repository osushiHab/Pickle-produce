// The 3D calligraphy desk: procedural PBR wood desk, xuan paper, carved inkstone
// with ink pool, porcelain water bowl, brass paperweight, and the paper display shader.
import * as THREE from 'three';
import { makeFiberTexture, makeWoodTextures, makeBambooTexture, makeStoneTextures, makeEnvTexture } from './textures.js';

export const PAPER = { x: -0.42, z: 0.0, w: 2.9, d: 2.05, y: 0.03 };

const PAPER_VERT = /* glsl */`
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const PAPER_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
varying vec3 vWorld;

uniform sampler2D tState;
uniform sampler2D tFiber;
uniform sampler2D tGuide;
uniform vec2 uTexel;
uniform vec3 uLightDirW;
uniform vec3 uLightColor;
uniform vec3 uCamPos;
uniform float uAmbient;
uniform float uGuideOn;
uniform float uGridOn;
uniform vec4 uCell;       // xy = cell min (uv), zw = cell size (uv)
uniform float uPaper;

void main() {
  vec4 c = texture2D(tState, vUv);
  float w = c.r, wet = c.g, dry = c.b;

  // --- xuan paper surface: fibre clouds, long strands, flecks -------------
  vec3 f1 = texture2D(tFiber, vUv * vec2(2.7, 1.95)).rgb;
  vec3 f2 = texture2D(tFiber, vUv * vec2(9.0, 6.5) + vec2(0.17, 0.43)).rgb;
  vec3 f3 = texture2D(tFiber, vUv * vec2(26.0, 18.5) + vec2(0.51, 0.07)).rgb;
  float grain = f1.r * 0.42 + f1.b * 0.22 + f2.g * 0.24 + f2.r * 0.12;
  vec3 paper = vec3(0.845, 0.685, 0.435);            // warm ivory (linear)
  paper *= 0.79 + 0.42 * grain;
  paper -= vec3(0.045, 0.040, 0.030) * smoothstep(0.52, 0.90, f2.b) * 0.7;
  paper += vec3(0.030, 0.026, 0.020) * smoothstep(0.58, 0.95, f3.r) * 0.55;
  // warm window-light falloff across the sheet (brighter upper-left)
  paper *= 0.93 + 0.11 * smoothstep(0.0, 1.0, 1.0 - length((vUv - vec2(0.32, 0.74)) * vec2(1.0, 1.25)));
  // sized paper is a touch smoother / brighter
  paper *= mix(1.0, 1.04, uPaper);

  // --- ink: Beer-Lambert absorption ---------------------------------------
  float inkAmt = wet * 1.0 + dry * 1.28;
  vec3 absorb = vec3(6.5, 6.85, 5.95);
  vec3 trans = exp(-absorb * inkAmt);
  vec3 col = paper * trans;

  // wet paper is slightly darker
  float wetMask = smoothstep(0.04, 0.42, w);
  col *= mix(1.0, 0.74, clamp(w * 1.5, 0.0, 1.0));

  // --- lighting ------------------------------------------------------------
  vec3 L = normalize(uLightDirW);
  float ndl = max(dot(vec3(0.0, 1.0, 0.0), L), 0.0);
  col *= uAmbient + (1.0 - uAmbient) * ndl;

  // wet sheen: perturb normal by the water film gradient
  float wl = texture2D(tState, vUv - vec2(uTexel.x, 0.0)).r;
  float wr = texture2D(tState, vUv + vec2(uTexel.x, 0.0)).r;
  float wd = texture2D(tState, vUv - vec2(0.0, uTexel.y)).r;
  float wu = texture2D(tState, vUv + vec2(0.0, uTexel.y)).r;
  vec3 N = normalize(vec3(-(wr - wl) * 34.0, 1.0, (wu - wd) * 34.0));
  vec3 V = normalize(uCamPos - vWorld);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 110.0) * wetMask * 0.42;
  float sheen = pow(1.0 - max(dot(N, V), 0.0), 4.0) * wetMask * 0.025;
  col += uLightColor * (spec + sheen);

  // gentle edge shading of the sheet
  vec2 ed = min(vUv, 1.0 - vUv);
  col *= 0.84 + 0.16 * smoothstep(0.0, 0.010, min(ed.x, ed.y));

  // --- 田字格 practice grid ------------------------------------------------
  if (uGridOn > 0.5) {
    vec2 q = (vUv - uCell.xy) / uCell.zw;
    float inside = step(-0.004, q.x) * step(q.x, 1.004) * step(-0.004, q.y) * step(q.y, 1.004);
    float dq = min(min(abs(q.x), abs(q.x - 1.0)), min(abs(q.y), abs(q.y - 1.0)));
    float dc = min(abs(q.x - 0.5), abs(q.y - 0.5));
    float la = (1.0 - smoothstep(0.0020, 0.0060, dq)) * 0.80;
    float lc = (1.0 - smoothstep(0.0014, 0.0048, dc)) * 0.52;
    float ga = max(la, lc) * inside * uGridOn;
    col = mix(col, paper * vec3(0.70, 0.20, 0.13), ga * 0.72);
  }

  // --- お手本 guide glyph (vermilion) -------------------------------------
  if (uGuideOn > 0.001) {
    vec2 q = (vUv - uCell.xy) / uCell.zw;
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
      float g = texture2D(tGuide, q).a;
      vec3 verm = vec3(0.60, 0.115, 0.070);
      col = mix(col, paper * verm * 1.18, g * uGuideOn * 0.70);
    }
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const POOL_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
varying vec3 vWorld;
uniform sampler2D uFluid;
uniform vec2 uTexel;
uniform float uHOff;
uniform float uHScale;
uniform vec3 uLightDirW;
uniform vec3 uCamPos;

float hAt(vec2 p) { return (texture2D(uFluid, p).r - uHOff) / uHScale; }

void main() {
  vec2 p = vUv;
  float hl = hAt(p - vec2(uTexel.x, 0.0));
  float hr = hAt(p + vec2(uTexel.x, 0.0));
  float hd = hAt(p - vec2(0.0, uTexel.y));
  float hu = hAt(p + vec2(0.0, uTexel.y));
  vec3 N = normalize(vec3(-(hr - hl) * 70.0, 1.0, (hu - hd) * 70.0));
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uLightDirW);
  vec3 R = reflect(-V, N);

  vec3 envWindow = normalize(vec3(-0.45, 0.74, 0.50));
  float win = smoothstep(0.45, 0.96, dot(R, envWindow));
  vec3 env = mix(vec3(0.035, 0.028, 0.022), vec3(1.35, 1.16, 0.88), win);

  vec3 base = vec3(0.0055, 0.0055, 0.0080);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  float spec = pow(max(dot(R, L), 0.0), 160.0);
  vec3 col = base + env * (0.22 + 0.78 * fres) * 0.78 + vec3(1.0, 0.93, 0.80) * spec * 2.4;

  float slope = length(vec2(hr - hl, hu - hd));
  col += vec3(0.95, 0.86, 0.72) * smoothstep(0.0012, 0.020, slope) * 0.30;

  // meniscus highlight toward the rim
  float rim = smoothstep(0.42, 0.50, length(p - 0.5));
  col += vec3(0.30, 0.26, 0.20) * rim * 0.35;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const WATER_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
varying vec3 vWorld;
uniform sampler2D uFluid;
uniform vec2 uTexel;
uniform float uHOff;
uniform float uHScale;
uniform vec3 uLightDirW;
uniform vec3 uCamPos;
uniform vec3 uTint;

float hAt(vec2 p) { return (texture2D(uFluid, p).r - uHOff) / uHScale; }

void main() {
  vec2 p = vUv;
  vec4 c = texture2D(uFluid, p);
  float ink = c.g;
  float hl = hAt(p - vec2(uTexel.x, 0.0));
  float hr = hAt(p + vec2(uTexel.x, 0.0));
  float hd = hAt(p - vec2(0.0, uTexel.y));
  float hu = hAt(p + vec2(0.0, uTexel.y));
  float hc = (c.r - uHOff) / uHScale;
  vec3 N = normalize(vec3(-(hr - hl) * 240.0, 1.0, (hu - hd) * 240.0));
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uLightDirW);
  vec3 R = reflect(-V, N);

  // pale celadon water, ink plume darkens it (Beer-Lambert)
  vec3 waterCol = uTint * vec3(0.42, 0.62, 0.68);
  vec3 trans = exp(-ink * 9.0 * vec3(1.0, 0.95, 0.86));
  vec3 col = waterCol * trans;

  float rd = length(p - 0.5) * 2.0;
  col *= 1.0 - 0.28 * rd * rd;

  float diff = 0.62 + 0.5 * max(dot(N, L), 0.0);
  col *= diff;

  float spec = pow(max(dot(R, L), 0.0), 170.0) * 0.55;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 sky = mix(vec3(0.20, 0.15, 0.10), vec3(0.95, 0.88, 0.76), smoothstep(-0.2, 0.85, R.y));
  col = mix(col, sky, fres * 0.06);
  col += vec3(1.0, 0.96, 0.88) * spec;

  // ripple crest glints + height shading
  col *= 1.0 + clamp(hc * 6.0, -0.30, 0.30);
  float slope = length(vec2(hr - hl, hu - hd));
  col += vec3(0.90, 0.95, 0.97) * smoothstep(0.0028, 0.032, slope) * 0.24;

  gl_FragColor = vec4(col, 0.93);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const MATCAP_VERT = PAPER_VERT;

export class Desk {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    // warm dark studio backdrop (radial gradient, replaces the flat void)
    {
      const c = document.createElement('canvas'); c.width = 512; c.height = 512;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(256, 320, 30, 256, 320, 540);
      g.addColorStop(0, '#3b2c1e'); g.addColorStop(0.5, '#1f160f'); g.addColorStop(1, '#0a0705');
      x.fillStyle = g; x.fillRect(0, 0, 512, 512);
      const bg = new THREE.CanvasTexture(c); bg.colorSpace = THREE.SRGBColorSpace;
      this.scene.background = bg;
    }

    this.fiberTex = makeFiberTexture(512);
    const wood = makeWoodTextures();
    this.bambooMap = makeBambooTexture();
    const stone = makeStoneTextures();

    // environment reflections
    this.envRT = null;
    this.rebuildEnvironment(renderer);

    // ---- lights ----
    this.scene.add(new THREE.HemisphereLight(0xfff0dc, 0x2a1a10, 0.62));
    this.lightDir = new THREE.Vector3(-0.52, 0.78, 0.36).normalize(); // world dir TO light
    const key = new THREE.DirectionalLight(0xfff0d6, 2.35);
    key.position.copy(this.lightDir).multiplyScalar(9);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    this.keyLight = key;
    key.shadow.camera.left = -4.2; key.shadow.camera.right = 4.2;
    key.shadow.camera.top = 3.8; key.shadow.camera.bottom = -3.8;
    key.shadow.camera.near = 1; key.shadow.camera.far = 20;
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 3;
    this.scene.add(key); this.scene.add(key.target);
    const fill = new THREE.DirectionalLight(0xffd6aa, 0.42);
    fill.position.set(4.5, 3.0, -2.5);
    this.scene.add(fill);
    this.lamp = new THREE.PointLight(0xffc384, 2.2, 5.5, 1.8);
    this.lamp.position.set(1.2, 1.05, 1.3);
    this.scene.add(this.lamp);

    // ---- desk ----
    const deskMat = new THREE.MeshStandardMaterial({
      map: wood.map, bumpMap: wood.bump, bumpScale: 0.9, roughness: 0.6, metalness: 0.02,
      color: 0xcfae8a,
    });
    wood.map.repeat.set(2.2, 1.7); wood.bump.repeat.set(2.2, 1.7);
    const desk = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.3, 6.0), deskMat);
    desk.position.set(0.15, -0.15, 0.15);
    desk.receiveShadow = true; desk.castShadow = true;
    this.scene.add(desk);

    // ---- paper ----
    const paperGeo = new THREE.PlaneGeometry(PAPER.w, PAPER.d, 1, 1);
    this.paperUniforms = {
      tState: { value: null },
      tFiber: { value: this.fiberTex },
      tGuide: { value: null },
      uTexel: { value: new THREE.Vector2(1 / 512, 1 / 362) },
      uLightDirW: { value: this.lightDir.clone() },
      uLightColor: { value: new THREE.Color(0xfff2dd) },
      uCamPos: { value: new THREE.Vector3() },
      uAmbient: { value: 0.60 },
      uGuideOn: { value: 0.0 },
      uGridOn: { value: 0.0 },
      uCell: { value: new THREE.Vector4(0.5 - 0.24, 0.16, 0.48, 0.68) },
      uPaper: { value: 0.0 },
    };
    this.paperMat = new THREE.ShaderMaterial({
      vertexShader: PAPER_VERT, fragmentShader: PAPER_FRAG, uniforms: this.paperUniforms,
    });
    this.paper = new THREE.Mesh(paperGeo, this.paperMat);
    this.paper.rotation.x = -Math.PI / 2;
    this.paper.position.set(PAPER.x, PAPER.y, PAPER.z);
    this.paper.receiveShadow = false;
    this.paper.name = 'paper';
    this.scene.add(this.paper);

    // paper block (visible edge thickness, stacked sheets)
    const edgeTex = this.makeEdgeTexture();
    const edgeMat = new THREE.MeshStandardMaterial({ map: edgeTex, roughness: 0.92, metalness: 0, color: 0xe8dcc4 });
    const block = new THREE.Mesh(new THREE.BoxGeometry(PAPER.w, 0.02, PAPER.d), edgeMat);
    block.position.set(PAPER.x, PAPER.y - 0.011, PAPER.z);
    block.castShadow = true; block.receiveShadow = true;
    this.scene.add(block);
    // a second sheet peeking out underneath
    const under = new THREE.Mesh(new THREE.BoxGeometry(PAPER.w + 0.04, 0.006, PAPER.d + 0.03),
      new THREE.MeshStandardMaterial({ color: 0xdccdb0, roughness: 0.95 }));
    under.position.set(PAPER.x + 0.012, PAPER.y - 0.024, PAPER.z - 0.01);
    under.rotation.y = 0.012; under.castShadow = true;
    this.scene.add(under);

    // ---- guide canvas texture (お手本) ----
    this.guideCanvas = document.createElement('canvas');
    this.guideCanvas.width = this.guideCanvas.height = 512;
    this.guideTex = new THREE.CanvasTexture(this.guideCanvas);
    this.guideTex.colorSpace = THREE.NoColorSpace;
    this.paperUniforms.tGuide.value = this.guideTex;
    this.guideChar = null;

    // ---- inkstone ----
    this.inkstone = new THREE.Group();
    this.inkstone.name = 'inkstone';
    const stoneMat = new THREE.MeshStandardMaterial({ map: stone.map, bumpMap: stone.bump, bumpScale: 0.7, roughness: 0.52, metalness: 0.08, color: 0x9a9aa8 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.15, 0.66), stoneMat);
    slab.position.y = 0.075; slab.castShadow = true; slab.receiveShadow = true;
    this.inkstone.add(slab);
    // carved rim around the ink pool
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x2a2a33, roughness: 0.38, metalness: 0.1 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 12, 56), rimMat);
    rim.rotation.x = Math.PI / 2; rim.scale.set(0.345, 0.215, 0.6); rim.position.set(-0.12, 0.150, -0.02);
    rim.castShadow = true; this.inkstone.add(rim);
    // ink pool liquid surface
    this.poolFluidTex = null;
    this.poolUniforms = {
      uFluid: { value: null }, uTexel: { value: new THREE.Vector2(1 / 128, 1 / 128) },
      uHOff: { value: 0 }, uHScale: { value: 1 },
      uLightDirW: { value: this.lightDir.clone() }, uCamPos: { value: new THREE.Vector3() },
    };
    const poolMat = new THREE.ShaderMaterial({ vertexShader: PAPER_VERT, fragmentShader: POOL_FRAG, uniforms: this.poolUniforms });
    const poolGeo = new THREE.CircleGeometry(1, 48);
    this.poolMesh = new THREE.Mesh(poolGeo, poolMat);
    this.poolMesh.rotation.x = -Math.PI / 2;
    this.poolMesh.scale.set(0.335, 0.205, 1);
    this.poolMesh.position.set(-0.12, 0.104, -0.02);
    this.poolMesh.name = 'pool';
    this.inkstone.add(this.poolMesh);
    // 縁: raised ridge to wipe off excess ink
    this.edgeMesh = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.085),
      new THREE.MeshStandardMaterial({ color: 0x34343e, roughness: 0.33, metalness: 0.12 }));
    this.edgeMesh.position.set(0, 0.158, 0.268);
    this.edgeMesh.castShadow = true; this.edgeMesh.name = 'inkEdge';
    this.inkstone.add(this.edgeMesh);
    // grinding slope (slightly raised slab right of pool)
    const slope = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.40),
      new THREE.MeshStandardMaterial({ map: stone.map, roughness: 0.42, metalness: 0.08, color: 0x8e8e9c }));
    slope.position.set(0.375, 0.158, -0.05); slope.rotation.z = 0.055; slope.castShadow = true;
    this.inkstone.add(slope);
    this.scene.add(this.inkstone);

    // ---- water bowl ----
    this.bowl = new THREE.Group();
    this.bowl.name = 'bowl';
    const prof = [
      [0.09, 0.0], [0.20, 0.018], [0.29, 0.085], [0.34, 0.18], [0.352, 0.25], [0.338, 0.263],
      [0.325, 0.252], [0.313, 0.195], [0.272, 0.112], [0.195, 0.052], [0.09, 0.032], [0.0, 0.028],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const bowlGeo = new THREE.LatheGeometry(prof, 56);
    const porcelain = new THREE.MeshPhysicalMaterial({
      color: 0xf1f4ef, roughness: 0.16, metalness: 0.0, clearcoat: 0.9, clearcoatRoughness: 0.08,
      side: THREE.DoubleSide, envMapIntensity: 1.0,
    });
    const bowlMesh = new THREE.Mesh(bowlGeo, porcelain);
    bowlMesh.castShadow = true; bowlMesh.receiveShadow = true;
    this.bowl.add(bowlMesh);
    // blue rim rings (sometsuke)
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x2b4a86, roughness: 0.22, metalness: 0.05 });
    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.342, 0.0045, 8, 64), blueMat);
    rimRing.rotation.x = Math.PI / 2; rimRing.position.y = 0.262; this.bowl.add(rimRing);
    const bandRing = new THREE.Mesh(new THREE.TorusGeometry(0.316, 0.0035, 8, 64), blueMat);
    bandRing.rotation.x = Math.PI / 2; bandRing.position.y = 0.225; this.bowl.add(bandRing);

    this.bowlUniforms = {
      uFluid: { value: null }, uTexel: { value: new THREE.Vector2(1 / 256, 1 / 256) },
      uHOff: { value: 0 }, uHScale: { value: 1 },
      uLightDirW: { value: this.lightDir.clone() }, uCamPos: { value: new THREE.Vector3() },
      uTint: { value: new THREE.Color(0.96, 0.99, 1.0) },
    };
    const waterMat = new THREE.ShaderMaterial({
      vertexShader: PAPER_VERT, fragmentShader: WATER_FRAG, uniforms: this.bowlUniforms,
      transparent: true, depthWrite: false,
    });
    this.waterMesh = new THREE.Mesh(new THREE.CircleGeometry(0.316, 56), waterMat);
    this.waterMesh.rotation.x = -Math.PI / 2;
    this.waterMesh.position.y = 0.168;
    this.waterMesh.scale.set(0.918, 0.918, 1);
    this.waterMesh.name = 'bowlWater';
    this.waterMesh.renderOrder = 3;
    this.bowl.add(this.waterMesh);
    this.scene.add(this.bowl);

    // ---- brass paperweight on the paper's upper edge ----
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9a04c, metalness: 0.92, roughness: 0.24 });
    const pw = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.038, 0.085), brass);
    bar.castShadow = true; pw.add(bar);
    for (const sx of [-0.71, 0.71]) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 18), brass);
      knob.position.set(sx, 0.02, 0); knob.castShadow = true; pw.add(knob);
    }
    pw.position.set(PAPER.x, PAPER.y + 0.026, PAPER.z - PAPER.d / 2 + 0.075);
    this.paperweight = pw;
    this.scene.add(pw);

    // ---- small brush rest (ceramic ridge) ----
    const restMat = new THREE.MeshPhysicalMaterial({ color: 0xe8ece6, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 });
    const rest = new THREE.Group();
    const rb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.11), restMat);
    rb.castShadow = true; rest.add(rb);
    for (const sx of [-0.16, 0.16]) {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.07, 16), restMat);
      h.rotation.z = Math.PI / 2; h.position.set(sx, 0.055, 0); h.castShadow = true; rest.add(h);
    }
    this.rest = rest;
    this.scene.add(rest);

    this.layout = { portrait: null };
    this.setLayout(false);

    // interactive meshes list with world positions computed on demand
    this.raycastTargets = [this.paper, this.poolMesh, this.edgeMesh, this.waterMesh];
  }

  setLowSpec() {
    if (this.keyLight && this.keyLight.shadow) {
      this.keyLight.shadow.mapSize.set(512, 512);
      if (this.keyLight.shadow.map) { this.keyLight.shadow.map.dispose(); this.keyLight.shadow.map = null; }
    }
  }

  rebuildEnvironment(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = makeEnvTexture();
    if (this.envRT) { try { this.envRT.dispose(); } catch (e) { /* */ } }
    this.envRT = pmrem.fromEquirectangular(envTex);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.62;
    envTex.dispose(); pmrem.dispose();
  }

  makeEdgeTexture() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#d9c9aa'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 120; i++) {
      x.fillStyle = `rgba(120,96,64,${0.05 + Math.random() * 0.16})`;
      x.fillRect(0, Math.random() * 256, 256, 0.6 + Math.random() * 1.2);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1);
    return t;
  }

  // landscape: desktop objects to the right of the paper
  // portrait : objects gathered in a tray below the paper (like the iPad app)
  setLayout(portrait) {
    if (this.layout.portrait === portrait) return;
    this.layout.portrait = portrait;
    if (!portrait) {
      this.inkstone.position.set(2.08, 0.0, -0.52);
      this.inkstone.rotation.y = -0.06;
      this.bowl.position.set(2.16, 0.0, 0.62);
      this.rest.position.set(1.52, 0.0, 1.38);
      this.rest.rotation.y = 0.5;
      this.lamp.position.set(1.5, 1.0, 1.2);
      this.lamp.intensity = 2.2;
    } else {
      this.inkstone.position.set(-0.78, 0.0, 1.82);
      this.inkstone.rotation.y = 0.0;
      this.inkstone.scale.setScalar(0.84);
      this.bowl.position.set(0.66, 0.0, 1.80);
      this.bowl.scale.setScalar(0.86);
      this.rest.position.set(1.55, 0.0, 1.78);
      this.rest.rotation.y = 1.57;
      this.lamp.position.set(0.2, 1.2, 1.9);
      this.lamp.intensity = 2.4;
    }
  }

  // Draw お手本 glyph into the guide canvas (white on transparent; tinted in shader)
  setGuide(ch, visible) {
    if (ch === this.guideChar && visible === (this.paperUniforms.uGuideOn.value > 0.01)) return;
    if (ch !== this.guideChar) {
      this.guideChar = ch;
      const c = this.guideCanvas, x = c.getContext('2d');
      x.clearRect(0, 0, 512, 512);
      if (ch) {
        x.fillStyle = '#fff';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = '600 420px "Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP","Noto Serif CJK KR","Noto Serif JP","IPAGothic",serif';
        x.fillText(ch, 256, 272);
      }
      this.guideTex.needsUpdate = true;
    }
    this.paperUniforms.uGuideOn.value = visible ? 1.0 : 0.0;
  }

  setGuideAlpha(a) { this.targetGuideAlpha = a; }

  updateUniforms(camera, elapsed) {
    this.paperUniforms.uCamPos.value.copy(camera.position);
    this.poolUniforms.uCamPos.value.copy(camera.position);
    this.bowlUniforms.uCamPos.value.copy(camera.position);
  }
}
