// stage.js — YT Stage Light · Three.js Stage Builder & Real-time Renderer
// ---------------------------------------------------------------------------
// THREE is injected by app.js (so the app can try CDN importmap "three" first,
// and fall back to a local vendored copy of three@0.187.0).
//
// buildStageRig(presetId, { screenId, params, palette }) で
//   arena / club / festival / theater / cyber の5種類のステージ＆リグと
//   curved_wide / triptych / ring_halo / arch_wings / framed_proscenium / floating_diamonds
//   の6種類のLED画面形状を動的に組替え（旧リグはジオメトリ/マテリアル/テクスチャを丁寧にdispose）。

export const CAMERA_MODES = [
  { id: 'auto', label: 'AUTO', en: 'Auto Director', jp: '自動監督' },
  { id: 'arena', label: 'ARENA', en: 'Arena', jp: 'アリーナ' },
  { id: 'front', label: 'FRONT', en: 'Front Row', jp: '最前' },
  { id: 'crane', label: 'CRANE', en: 'Crane', jp: 'クレーン' },
  { id: 'orbit', label: 'DRONE', en: 'Drone Orbit', jp: 'ドローン周回' },
];

export const DEFAULT_RIG_PARAMS = {
  headCount: 12, spreadWidth: 24, rigHeight: 13.5, arcRadius: 8, elevation: 20,
  laserRays: 48, strobeDensity: 0.6, blinderCount: 8, ledWidth: 26, ledCurvature: 0.55,
  fogDensity: 0.011, penlightAmp: 0.5, hue: 320, saturation: 0.9, contrast: 1.1,
};

const STAGE_CAMERA = {
  arena: { dist: 34, height: 8.6, targetY: 5.4, fov: 55, frontZ: 13.4 },
  club: { dist: 21, height: 5.4, targetY: 4.2, fov: 58, frontZ: 10.2 },
  festival: { dist: 40, height: 10.0, targetY: 6.2, fov: 54, frontZ: 14.8 },
  theater: { dist: 26, height: 6.4, targetY: 4.9, fov: 52, frontZ: 12.6 },
  cyber: { dist: 30, height: 8.0, targetY: 5.5, fov: 54, frontZ: 13.2 },
};

const STAGE_BEAM_STYLE = {
  // outerR / coreR: cone base radius, length: beam length, outerOp/coreOp: opacity multipliers
  arena: { outerR: 2.25, coreR: 0.72, length: 27, outerOp: 1.0, coreOp: 1.0, soft: 0 },
  club: { outerR: 1.85, coreR: 0.6, length: 18, outerOp: 1.05, coreOp: 1.05, soft: 0 },
  festival: { outerR: 2.55, coreR: 0.82, length: 32, outerOp: 1.0, coreOp: 1.0, soft: 0 },
  theater: { outerR: 3.2, coreR: 1.05, length: 17, outerOp: 0.62, coreOp: 0.5, soft: 1 },
  cyber: { outerR: 1.45, coreR: 0.46, length: 24, outerOp: 1.1, coreOp: 1.15, soft: 0 },
};

const DEFAULT_PALETTE = {
  bg: '#040312',
  colors: ['#00e5ff', '#ff3bd4', '#5b6cff', '#ffe45c', '#ffffff', '#8b5cff'],
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
function hash2(a, b) {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function fitFont(ctx, text, maxWidth, startSize, weight, family) {
  let size = startSize;
  ctx.font = `${weight} ${size}px ${family}`;
  const w = ctx.measureText(text).width || 1;
  if (w > maxWidth) {
    size = Math.max(9, Math.floor((size * maxWidth) / w));
    ctx.font = `${weight} ${size}px ${family}`;
  }
  return size;
}

export class ArenaStage {
  constructor(THREE, canvas, opts = {}) {
    this.THREE = THREE;
    this.canvas = canvas;
    this.isMobile = !!opts.isMobile;
    this.penlightBaseCount = opts.penlightCount || (this.isMobile ? 420 : 700);
    this.onContextLost = opts.onContextLost || null;

    this.stageId = null;
    this.screenId = 'curved_wide';
    this.params = { ...DEFAULT_RIG_PARAMS };
    this.rigInfo = { cam: STAGE_CAMERA.arena, beam: STAGE_BEAM_STYLE.arena, stageTop: 1.2, stageW: 31, stageD: 19, crowd: {} };
    this.buildCount = 0;
    this.contextLost = false;
    this.contextLostCount = 0;
    this._staleRig = false;
    this.isSoftwareGL = false;
    this.softwareRenderer = '';
    this._contextRestorePending = false;

    // lists rebuilt per rig
    this.fixtures = [];
    this.lasers = [];
    this.strobeSprites = [];
    this.pendants = [];
    this.ornaments = [];
    this.ledMats = [];
    this.ledAccents = [];
    this.ledSpinners = [];
    this.floating = [];
    this.smokeSprites = [];
    this.floorUniforms = null;
    this.screenHalo = null;
    this.penMesh = null;
    this.penData = [];
    this.penlightCount = 0;
    this.rigGroup = null;

    // runtime perf/state
    this.time = 0;
    this.flashValue = 0;
    this.laserAmount = 0;
    this.strobeAmount = 0;
    this.effectiveCamera = 'arena';
    this.autoCamPreset = 'arena';
    this._camInit = false;
    this._curPos = new THREE.Vector3(0, 9, 34);
    this._curTarget = new THREE.Vector3(0, 5.4, -1.5);
    this._curFov = 55;
    this._desPos = new THREE.Vector3();
    this._desTarget = new THREE.Vector3();
    this._lastLedDraw = -1;
    this._lastLedTime = -1;
    this._colorCache = new Map();
    this._tmpColor = new THREE.Color();
    this._tmpColor2 = new THREE.Color();
    this._dummy = new THREE.Object3D();
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._down = new THREE.Vector3(0, -1, 0);
    this._q1 = new THREE.Quaternion();

    this.curPal = {
      bg: new THREE.Color(DEFAULT_PALETTE.bg),
      colors: DEFAULT_PALETTE.colors.map((c) => new THREE.Color(c)),
    };

    this._initRenderer();
    this._initScene();
    this._initSharedTextures();
    this._initLEDCanvas();
    this._initDust();

    // default first rig
    this.buildStageRig('arena', { screenId: 'curved_wide', params: DEFAULT_RIG_PARAMS, palette: DEFAULT_PALETTE });
  }

  // ============================================================ init
  _initRenderer() {
    const THREE = this.THREE;
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      this.softwareRenderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
      this.isSoftwareGL = /swiftshader|llvmpipe|software/i.test(this.softwareRenderer);
    } catch (e) { this.softwareRenderer = ''; this.isSoftwareGL = false; }
    // 低性能/ソフトウェアGLでは内部解像度を少し落として安定描画（見た目はCSSで等倍表示）
    this.basePixelRatio = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.6 : 1.9) * (this.isSoftwareGL ? 0.8 : 1);
    renderer.setPixelRatio(this.basePixelRatio);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = renderer;

    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.contextLostCount += 1;
      this._staleRig = true;
      this._contextRestorePending = true;
      if (this.onContextLost) this.onContextLost('lost');
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this._staleRig = false;
      this._contextRestorePending = false;
      this._camInit = false;
      this._lastLedTime = -1;
      this._lastLedDraw = -1;
      // 共有テクスチャは再アップロードが必要
      try { this.ledTexture.needsUpdate = true; } catch (e) {}
      if (this.onContextLost) this.onContextLost('restored');
    });
  }

  _initScene() {
    const THREE = this.THREE;
    this.scene = new THREE.Scene();
    this.bgColor = new THREE.Color(DEFAULT_PALETTE.bg);
    this.scene.background = this.bgColor;
    this.scene.fog = new THREE.FogExp2(0x040312, 0.0105);
    this.camera = new THREE.PerspectiveCamera(55, 16 / 10, 0.1, 260);
    this.scene.add(this.camera);

    this.hemi = new THREE.HemisphereLight(0x9db4ff, 0x180a2a, 1.15);
    this.scene.add(this.hemi);
    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
    this.dirLight.position.set(8, 22, 24);
    this.scene.add(this.dirLight);
    this.rimLight = new THREE.DirectionalLight(0x7a5cff, 0.8);
    this.rimLight.position.set(-16, 10, -14);
    this.scene.add(this.rimLight);
  }

  _initSharedTextures() {
    const THREE = this.THREE;
    // radial glow
    {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.22, 'rgba(255,255,255,.72)');
      g.addColorStop(0.5, 'rgba(255,255,255,.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.userData.shared = true;
      this.radialTex = t;
    }
    // strobe burst
    {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      g.addColorStop(0, 'rgba(255,255,240,1)');
      g.addColorStop(0.16, 'rgba(255,250,230,.9)');
      g.addColorStop(0.4, 'rgba(255,240,210,.28)');
      g.addColorStop(1, 'rgba(255,240,210,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      ctx.translate(128, 128);
      for (let i = 0; i < 16; i++) {
        ctx.rotate((Math.PI * 2) / 16);
        const lg = ctx.createLinearGradient(0, 0, 120, 0);
        lg.addColorStop(0, 'rgba(255,255,245,.85)');
        lg.addColorStop(1, 'rgba(255,255,245,0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(6, -4);
        ctx.lineTo(126, 0);
        ctx.lineTo(6, 4);
        ctx.closePath();
        ctx.fill();
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.userData.shared = true;
      this.burstTex = t;
    }
    // penlight (soft vertical capsule glow)
    {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 128;
      const ctx = c.getContext('2d');
      const gx = ctx.createLinearGradient(0, 0, 64, 0);
      gx.addColorStop(0, 'rgba(255,255,255,0)');
      gx.addColorStop(0.26, 'rgba(255,255,255,.35)');
      gx.addColorStop(0.5, 'rgba(255,255,255,1)');
      gx.addColorStop(0.74, 'rgba(255,255,255,.35)');
      gx.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gx;
      ctx.fillRect(0, 0, 64, 128);
      ctx.globalCompositeOperation = 'destination-in';
      const gy = ctx.createLinearGradient(0, 0, 0, 128);
      gy.addColorStop(0, 'rgba(255,255,255,0)');
      gy.addColorStop(0.12, 'rgba(255,255,255,.85)');
      gy.addColorStop(0.5, 'rgba(255,255,255,1)');
      gy.addColorStop(0.88, 'rgba(255,255,255,.85)');
      gy.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gy;
      ctx.fillRect(0, 0, 64, 128);
      ctx.globalCompositeOperation = 'source-over';
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.userData.shared = true;
      this.penTex = t;
    }
  }

  _initLEDCanvas() {
    const THREE = this.THREE;
    this.ledW = 1024;
    this.ledH = 352;
    const c = document.createElement('canvas');
    c.width = this.ledW;
    c.height = this.ledH;
    this.ledCanvas = c;
    this.ledCtx = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.userData.shared = true;
    this.ledTexture = tex;
    this.ledInterval = this.isMobile ? 1 / 16 : 1 / 22;
  }

  _initDust() {
    const THREE = this.THREE;
    const N = this.isMobile ? 170 : 260;
    const rng = makeRng(9911);
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rng() * 2 - 1) * 28;
      pos[i * 3 + 1] = 1.5 + rng() * 20;
      pos[i * 3 + 2] = -8 + rng() * 42;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.34, map: this.radialTex, transparent: true, opacity: 0.42,
      blending: THREE.AdditiveBlending, depthWrite: false, color: 0xbfd4ff,
      sizeAttenuation: true, toneMapped: false, fog: false,
    });
    this.dust = new THREE.Points(geo, mat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  // ============================================================ resources / dispose
  _col(hex) {
    if (hex && hex.isColor) return hex;
    let c = this._colorCache.get(hex);
    if (!c) {
      c = new this.THREE.Color(hex || '#ffffff');
      this._colorCache.set(hex, c);
    }
    return c;
  }

  _disposeRig() {
    if (this.rigGroup) {
      if (this._staleRig) {
        // WebGLコンテキスト消失後は旧コンテキストのGLオブジェクトを削除できないため、参照だけ外す
        this.rigGroup.clear();
        this.scene.remove(this.rigGroup);
        this.rigGroup = null;
        this._staleRig = false;
        this._contextRestorePending = false;
      } else {
        this.rigGroup.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
          for (const m of mats) {
            for (const k in m) {
              const v = m[k];
              if (v && v.isTexture && !v.userData.shared) v.dispose();
            }
            if (m.uniforms) {
              for (const k in m.uniforms) {
                const v = m.uniforms[k] && m.uniforms[k].value;
                if (v && v.isTexture && !v.userData.shared) v.dispose();
              }
            }
            m.dispose();
          }
        });
        this.rigGroup.clear();
        this.scene.remove(this.rigGroup);
        this.rigGroup = null;
      }
    }
    this.fixtures = [];
    this.lasers = [];
    this.strobeSprites = [];
    this.pendants = [];
    this.ornaments = [];
    this.ledMats = [];
    this.ledAccents = [];
    this.ledSpinners = [];
    this.floating = [];
    this.smokeSprites = [];
    this.screenHalo = null;
    this.penMesh = null;
    this.penData = [];
    this.penlightCount = 0;
    this.floorUniforms = null;
    this.fogUniformBase = null;
    if (this.renderer && this.renderer.renderLists && this.renderer.renderLists.dispose) this.renderer.renderLists.dispose();
  }

  // ============================================================ public: buildStageRig
  buildStageRig(presetId = 'arena', options = {}) {
    const ALLOWED = ['arena', 'club', 'festival', 'theater', 'cyber'];
    const stageId = ALLOWED.includes(presetId) ? presetId : 'arena';
    const screenId = options.screenId || {
      arena: 'curved_wide', club: 'triptych', festival: 'arch_wings', theater: 'framed_proscenium', cyber: 'ring_halo',
    }[stageId];
    const params = { ...DEFAULT_RIG_PARAMS, ...(options.params || {}) };
    params.headCount = Math.round(clamp(params.headCount, 4, 16));
    params.laserRays = Math.round(clamp(params.laserRays, 0, 96));
    params.blinderCount = Math.round(clamp(params.blinderCount, 0, 12));
    params.spreadWidth = clamp(params.spreadWidth, 10, 30);
    params.rigHeight = clamp(params.rigHeight, 8.5, 18);
    params.arcRadius = clamp(params.arcRadius, 0, 14);
    params.fogDensity = clamp(params.fogDensity, 0.004, 0.022);
    params.ledWidth = clamp(params.ledWidth, 16, 34);
    params.ledCurvature = clamp(params.ledCurvature, 0, 1);
    params.penlightAmp = clamp(params.penlightAmp, 0.12, 0.9);

    // apply palette now so first frame is right
    if (options.palette) this._snapPalette(options.palette);

    this._disposeRig();
    this.stageId = stageId;
    this.screenId = screenId;
    this.params = params;
    this.buildCount += 1;
    this._camInit = false;
    this._lastLedDraw = -1;

    // reset LED texture transform (curved_wide sets its own)
    const tex = this.ledTexture;
    tex.wrapS = this.THREE.ClampToEdgeWrapping;
    tex.repeat.x = 1;
    tex.offset.x = 0;

    this.rigGroup = new this.THREE.Group();
    this.rigGroup.name = 'rig_' + stageId;
    this.scene.add(this.rigGroup);

    const cam = { ...STAGE_CAMERA[stageId] };
    const beam = { ...STAGE_BEAM_STYLE[stageId] };
    this.rigInfo = {
      cam, beam,
      stageTop: stageId === 'club' ? 1.0 : stageId === 'theater' ? 1.1 : stageId === 'festival' ? 1.4 : 1.2,
      stageW: stageId === 'club' ? 22 : stageId === 'theater' ? 26 : stageId === 'festival' ? 34 : stageId === 'cyber' ? 28 : 31,
      stageD: stageId === 'club' ? 17 : 19,
      crowd: {},
      trussMat: null,
    };

    if (stageId === 'arena') this._buildRigArena();
    else if (stageId === 'club') this._buildRigClub();
    else if (stageId === 'festival') this._buildRigFestival();
    else if (stageId === 'theater') this._buildRigTheater();
    else this._buildRigCyber();

    // LED screen last (so halo/dynamic mats known)
    this._buildLEDScreen(screenId);

    // penlights
    this._buildPenlights();

    // fog & background
    this.scene.fog.density = this.params.fogDensity;
    this.scene.fog.color.copy(this.curPal.bg);

    return {
      stageId,
      screenId,
      headCount: this.fixtures.length,
      laserRays: this.lasers.reduce((a, e) => a + e.rays, 0),
      blinderCount: this.strobeSprites.length,
      penlights: this.penlightCount,
      rigHeight: this.params.rigHeight,
      spreadWidth: this.params.spreadWidth,
    };
  }

  _snapPalette(palette) {
    const THREE = this.THREE;
    const p = palette || DEFAULT_PALETTE;
    this.curPal.bg.set(p.bg || DEFAULT_PALETTE.bg);
    const cols = p.colors && p.colors.length >= 3 ? p.colors : DEFAULT_PALETTE.colors;
    this.curPal.colors.forEach((c, i) => c.set(cols[i % cols.length]));
    if (!this.bgColor) {
      this.bgColor = new THREE.Color(p.bg || DEFAULT_PALETTE.bg);
    } else {
      this.bgColor.copy(this.curPal.bg);
    }
  }

  // ============================================================ truss helper
  _trussCollector() {
    const bars = [];
    const add = (ax, ay, az, bx, by, bz, th = 0.12) => {
      bars.push([ax, ay, az, bx, by, bz, th]);
    };
    return { bars, add };
  }
  _commitTruss(bars, color = 0x272c42) {
    const THREE = this.THREE;
    if (!bars.length) return null;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color, metalness: 0.84, roughness: 0.33, emissive: 0x0a0d1a, emissiveIntensity: 0.85,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, bars.length);
    const up = new THREE.Vector3(0, 1, 0);
    const vA = new THREE.Vector3(), vB = new THREE.Vector3(), mid = new THREE.Vector3(), dir = new THREE.Vector3();
    const q = new THREE.Quaternion(), s = new THREE.Vector3(), m = new THREE.Matrix4();
    bars.forEach((b, i) => {
      vA.set(b[0], b[1], b[2]);
      vB.set(b[3], b[4], b[5]);
      mid.addVectors(vA, vB).multiplyScalar(0.5);
      dir.subVectors(vB, vA);
      const len = dir.length() || 0.001;
      dir.multiplyScalar(1 / len);
      q.setFromUnitVectors(up, dir);
      s.set(b[6], len, b[6]);
      m.compose(mid, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    this.rigGroup.add(mesh);
    return mesh;
  }
  _trussX(add, x0, x1, y, z, depth = 0.6, height = 0.6, th = 0.11) {
    const hy = height / 2, dz = depth / 2;
    for (const dy of [-hy, hy]) {
      for (const dzv of [-dz, dz]) add(x0, y + dy, z + dzv, x1, y + dy, z + dzv, th * 1.15);
    }
    const n = Math.max(2, Math.round((x1 - x0) / 1.25));
    for (let i = 0; i < n; i++) {
      const xa = x0 + ((x1 - x0) * i) / n;
      const xb = x0 + ((x1 - x0) * (i + 1)) / n;
      const dir = i % 2 ? 1 : -1;
      for (const dzv of [-dz, dz]) {
        add(xa, y - hy * dir, z + dzv, xb, y + hy * dir, z + dzv, th * 0.7);
      }
    }
  }
  _trussTower(add, x, z, y0, y1, dx = 0.34, dz = 0.34, th = 0.11) {
    for (const sx of [-dx, dx]) {
      for (const sz of [-dz, dz]) add(x + sx, y0, z + sz, x + sx, y1, z + sz, th * 1.1);
    }
    const n = Math.max(2, Math.round((y1 - y0) / 1.15));
    for (let i = 0; i < n; i++) {
      const ya = y0 + ((y1 - y0) * i) / n;
      const yb = y0 + ((y1 - y0) * (i + 1)) / n;
      const dir = i % 2 ? 1 : -1;
      add(x - dx * dir, ya, z + dz, x + dx * dir, yb, z + dz, th * 0.7);
      add(x - dx * dir, ya, z - dz, x + dx * dir, yb, z - dz, th * 0.7);
    }
  }
  _trussPolyline(add, pts, depth = 0.56, height = 0.56, th = 0.12) {
    // pts: array of [x,y,z]; builds a 4-chord truss along the polyline
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      for (const dy of [-height / 2, height / 2]) for (const dz of [-depth / 2, depth / 2]) {
        add(a[0], a[1] + dy, a[2] + dz, b[0], b[1] + dy, b[2] + dz, th * 1.12);
      }
      const dir = i % 2 ? 1 : -1;
      add(a[0], a[1] - (height / 2) * dir, a[2] + depth / 2, b[0], b[1] + (height / 2) * dir, b[2] + depth / 2, th * 0.7);
      add(a[0], a[1] - (height / 2) * dir, a[2] - depth / 2, b[0], b[1] + (height / 2) * dir, b[2] - depth / 2, th * 0.7);
    }
  }

  // ============================================================ floor & base
  _makeFloorMaterial(shade) {
    const THREE = this.THREE;
    const pal = this.curPal;
    const P = (i, def) => (pal.colors[i] ? pal.colors[i].getHex() : def);
    const cfg = {
      arena: { a: 0x07060f, b: 0x111329, grid: 0x4050a0, gs: 0.28, plank: 0, neon: 0 },
      club: { a: 0x050509, b: 0x0e0d1a, grid: 0x35407a, gs: 0.24, plank: 0, neon: 0 },
      festival: { a: 0x070812, b: 0x141a30, grid: 0x5666b8, gs: 0.2, plank: 0, neon: 0 },
      theater: { a: 0x1d0e08, b: 0x40200f, grid: 0xb08948, gs: 0.16, plank: 1, neon: 0 },
      cyber: { a: 0x05030f, b: 0x12082a, grid: P(0, 0x00e5ff), gs: 0.62, plank: 0, neon: 1 },
    }[shade];
    const uniforms = {
      uBaseA: { value: new THREE.Color(cfg.a) },
      uBaseB: { value: new THREE.Color(cfg.b) },
      uGrid: { value: new THREE.Color(cfg.grid) },
      uGlow: { value: pal.colors[0].clone() },
      uTime: { value: 0 },
      uGridStrength: { value: cfg.gs },
      uPlank: { value: cfg.plank },
      uNeon: { value: cfg.neon },
      uPools: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 1)) },
      uPoolCols: { value: Array.from({ length: 16 }, () => new THREE.Color(0, 0, 0)) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `uniform vec3 uBaseA; uniform vec3 uBaseB; uniform vec3 uGrid; uniform vec3 uGlow;
        uniform float uTime; uniform float uGridStrength; uniform float uPlank; uniform float uNeon;
        uniform vec4 uPools[16]; uniform vec3 uPoolCols[16];
        varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xz;
          vec3 col = mix(uBaseA, uBaseB, smoothstep(9.0, -9.0, p.y));
          if (uPlank > 0.5) {
            float pl = smoothstep(0.93, 0.995, abs(fract(p.y * 0.8) - 0.5) * 2.0);
            float grain = sin(p.y * 26.0 + sin(p.x * 2.2) * 0.7) * 0.5 + 0.5;
            col += uBaseB * (0.28 * grain + 0.22);
            col *= 1.0 - pl * 0.38;
          }
          vec2 gv = p / (uNeon > 0.5 ? 1.25 : 1.55);
          vec2 gg = abs(fract(gv - 0.5) - 0.5) / fwidth(gv);
          float line = 1.0 - min(min(gg.x, gg.y), 1.0);
          col += uGrid * line * uGridStrength;
          for (int i = 0; i < 16; i++) {
            vec2 d = p - uPools[i].xy;
            float r = max(uPools[i].w, 0.4);
            float dist2 = dot(d, d) / (r * r);
            float core = exp(-dist2 * 3.0);
            float halo = exp(-dist2 * 0.52);
            col += uPoolCols[i] * uPools[i].z * (core * 0.9 + halo * 0.26);
          }
          float refl = smoothstep(3.5, -9.0, p.y) * 0.15;
          float streak = 0.55 + 0.45 * sin(p.x * 1.35 + uTime * 1.2) * sin(p.x * 0.45 - uTime * 0.7);
          col += uGlow * refl * streak;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.floorUniforms = uniforms;
    return mat;
  }

  _buildBaseFloor(shade, width, depth, zCenter, extraPlanes = []) {
    const THREE = this.THREE;
    const top = this.rigInfo.stageTop;
    const floorMat = this._makeFloorMaterial(shade);
    // stage body
    const bodyMat = new THREE.MeshStandardMaterial({ color: shade === 'theater' ? 0x1c0e09 : 0x0a0c16, metalness: 0.55, roughness: 0.48 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, top, depth), bodyMat);
    body.position.set(0, top / 2, zCenter);
    this.rigGroup.add(body);
    // glossy top
    const topMesh = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.08, depth - 0.08), floorMat);
    topMesh.rotation.x = -Math.PI / 2;
    topMesh.position.set(0, top + 0.002, zCenter);
    this.rigGroup.add(topMesh);
    for (const ex of extraPlanes) {
      let geo;
      if (ex.circle) geo = new THREE.CircleGeometry(ex.r, 40);
      else geo = new THREE.PlaneGeometry(ex.w, ex.d);
      const m = new THREE.Mesh(geo, floorMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(ex.x || 0, top + 0.004, ex.z);
      this.rigGroup.add(m);
      const bodyH = top;
      if (ex.circle) {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(ex.r, ex.r, bodyH, 32), bodyMat);
        cyl.position.set(ex.x || 0, bodyH / 2, ex.z);
        this.rigGroup.add(cyl);
      } else {
        const b = new THREE.Mesh(new THREE.BoxGeometry(ex.w, bodyH, ex.d), bodyMat);
        b.position.set(ex.x || 0, bodyH / 2, ex.z);
        this.rigGroup.add(b);
      }
    }
    // front edge (strip added by strip helper)
    this.floorMat = floorMat;
    this.floorShade = shade;
    return { floorMat, bodyMat };
  }

  _makeGlowBar(w, h, d, x, y, z, colorIdx = 0, opacity = 0.95) {
    const THREE = this.THREE;
    const mat = new THREE.MeshBasicMaterial({
      color: this.curPal.colors[colorIdx % 6].clone(), toneMapped: false, transparent: true,
      opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    this.rigGroup.add(mesh);
    this.ledAccents.push({ mat, colorIdx, opBase: opacity, opScale: 1 });
    return mesh;
  }

  // ============================================================ fixtures
  _makeBeamGeometry() {
    const THREE = this.THREE;
    // unit cone: apex at y=0, base at y=-1, radius 1 (mesh scale => R, L, R)
    const geo = new THREE.CylinderGeometry(0.018, 1, 1, 22, 1, true);
    geo.translate(0, -0.5, 0);
    return geo;
  }
  _makeBeamMaterial() {
    const THREE = this.THREE;
    return new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xffffff) }, uOpacity: { value: 0 } },
      vertexShader: `varying float vAlong; varying vec3 vNormalV; varying vec3 vViewV;
        void main() {
          vAlong = clamp(-position.y, 0.0, 1.0);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormalV = normalize(normalMatrix * normal);
          vViewV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity;
        varying float vAlong; varying vec3 vNormalV; varying vec3 vViewV;
        void main() {
          float fade = pow(clamp(1.0 - vAlong, 0.0, 1.0), 1.35);
          float facing = abs(dot(normalize(vNormalV), normalize(vViewV)));
          float vol = pow(facing, 1.4);
          float alpha = (0.10 + 0.90 * fade) * (0.16 + 0.84 * vol) * uOpacity;
          gl_FragColor = vec4(uColor * (0.62 + 0.55 * fade), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: true,
    });
  }

  _buildFixtures(defs) {
    const THREE = this.THREE;
    const beam = this.rigInfo.beam;
    const outerGeo = this._makeBeamGeometry();
    const innerGeo = this._makeBeamGeometry();
    const bodyGeo = new THREE.BoxGeometry(0.72, 0.68, 0.72);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x141722, metalness: 0.75, roughness: 0.4 });
    const isTheater = this.stageId === 'theater';
    const lensGeo = new THREE.SphereGeometry(0.2, 12, 10);

    for (let i = 0; i < defs.length; i++) {
      const d = defs[i];
      const outerMat = this._makeBeamMaterial();
      const innerMat = this._makeBeamMaterial();
      const outer = new THREE.Mesh(outerGeo, outerMat);
      const inner = new THREE.Mesh(innerGeo, innerMat);
      outer.matrixAutoUpdate = true;
      inner.matrixAutoUpdate = true;
      outer.frustumCulled = false;
      inner.frustumCulled = false;
      outer.renderOrder = 4;
      inner.renderOrder = 5;
      this.rigGroup.add(outer);
      this.rigGroup.add(inner);

      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.set(d.x, d.y + 0.42, d.z);
      this.rigGroup.add(body);
      const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(d.x, d.y - 0.08, d.z);
      lens.scale.setScalar(isTheater ? 1.35 : 1);
      this.rigGroup.add(lens);
      const glowMat = new THREE.SpriteMaterial({
        map: this.radialTex, color: 0xffffff, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
      });
      const glow = new THREE.Sprite(glowMat);
      glow.position.set(d.x, d.y - 0.08, d.z);
      glow.scale.set(2.6, 2.6, 1);
      glow.renderOrder = 6;
      this.rigGroup.add(glow);

      this.fixtures.push({
        index: i,
        pos: new THREE.Vector3(d.x, d.y, d.z),
        outer, inner, outerMat, innerMat, lensMat, glow, glowMat,
        color: new THREE.Color(0xffffff),
        dir: new THREE.Vector3(0, -1, 0),
        hit: new THREE.Vector2(0, 0),
        hitValid: false,
        phase: i * 1.37,
      });
    }
  }

  // ============================================================ lasers
  _buildLasers(emitters) {
    const THREE = this.THREE;
    const total = this.params.laserRays;
    if (total <= 0 || !emitters.length) return;
    const nE = emitters.length;
    const base = Math.floor(total / nE);
    let rem = total - base * nE;
    emitters.forEach((em, ei) => {
      let rays = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
      if (rays <= 0) return;
      rays = Math.min(rays, 28);
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(rays * 6);
      const col = new Float32Array(rays * 6);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
      const mat = new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
      });
      const lines = new THREE.LineSegments(geo, mat);
      lines.frustumCulled = false;
      lines.renderOrder = 7;
      lines.visible = false;
      this.rigGroup.add(lines);
      // emitter glow
      const glowMat = new THREE.SpriteMaterial({
        map: this.radialTex, color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
      });
      const glow = new THREE.Sprite(glowMat);
      glow.position.set(em.x, em.y, em.z);
      glow.scale.set(1.8, 1.8, 1);
      glow.renderOrder = 6;
      this.rigGroup.add(glow);
      this.lasers.push({
        ei, origin: new THREE.Vector3(em.x, em.y, em.z), rays, lines, mat, glow, glowMat,
        posAttr: geo.attributes.position, colAttr: geo.attributes.color,
        side: em.side || 0, kind: em.kind || 'fan', seed: ei * 7.3 + 1.7,
      });
    });
  }

  // ============================================================ strobes / blinders
  _buildStrobeBank(positions, colorHex = '#fff4df') {
    const THREE = this.THREE;
    positions.forEach((p, i) => {
      const mat = new THREE.SpriteMaterial({
        map: this.burstTex, color: new THREE.Color(colorHex), transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, fog: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(p.x, p.y, p.z);
      sp.scale.set(5, 5, 1);
      sp.renderOrder = 8;
      this.rigGroup.add(sp);
      this.strobeSprites.push({ sprite: sp, mat, baseScale: 4.6 + (i % 2) * 0.4 });
    });
  }

  // ============================================================ LED screen shapes
  _makeLEDMaterial(side) {
    const THREE = this.THREE;
    const mat = new THREE.MeshBasicMaterial({ map: this.ledTexture, toneMapped: false, side: side || THREE.FrontSide, fog: false });
    this.ledMats.push(mat);
    return mat;
  }
  _slicePlane(w, h, u0, u1, v0 = 0, v1 = 1) {
    const THREE = this.THREE;
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const x = uv.getX(i), y = uv.getY(i);
      uv.setXY(i, u0 + x * (u1 - u0), v0 + y * (v1 - v0));
    }
    uv.needsUpdate = true;
    return geo;
  }
  _addScreenHalo(y, z, sx, sy, colorIdx = 0) {
    const THREE = this.THREE;
    const mat = new THREE.SpriteMaterial({
      map: this.radialTex, color: this.curPal.colors[colorIdx % 6].clone(), transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, fog: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(0, y, z);
    sp.scale.set(sx, sy, 1);
    sp.renderOrder = 2;
    this.rigGroup.add(sp);
    this.screenHalo = sp;
  }
  _addDarkBacking(w, h, x, y, z, rotZ = 0) {
    const THREE = this.THREE;
    const mat = new THREE.MeshBasicMaterial({ color: 0x06060d, toneMapped: true, fog: true });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    if (rotZ) mesh.rotation.z = rotZ;
    this.rigGroup.add(mesh);
    return mesh;
  }

  _buildLEDScreen(shapeId) {
    const THREE = this.THREE;
    const top = this.rigInfo.stageTop;
    const W = this.params.ledWidth;
    this.ledCompact = false;
    this.ledSafeWidth = 780;
    if (shapeId === 'triptych') {
      const H = clamp(this.params.rigHeight - 2.6, 4.8, 7.8);
      const yC = top + 0.5 + H / 2;
      const zC = -8.9;
      const cw = W * 0.54, sw = W * 0.21, gap = 0.3, ang = 0.24;
      this._addDarkBacking(W * 1.04, H + 0.75, 0, yC, -9.18);
      const m = this._makeLEDMaterial(THREE.FrontSide);
      const center = new THREE.Mesh(this._slicePlane(cw, H, 0.23, 0.77), m);
      center.position.set(0, yC, zC);
      this.rigGroup.add(center);
      const left = new THREE.Mesh(this._slicePlane(sw, H, 0.015, 0.225), m);
      left.position.set(-(cw / 2 + gap + (sw / 2) * Math.cos(ang)), yC, zC + 0.15 + (sw / 2) * Math.sin(ang) * 0.4);
      left.rotation.y = ang;
      this.rigGroup.add(left);
      const right = new THREE.Mesh(this._slicePlane(sw, H, 0.775, 0.985), m);
      right.position.set(cw / 2 + gap + (sw / 2) * Math.cos(ang), yC, zC + 0.15 + (sw / 2) * Math.sin(ang) * 0.4);
      right.rotation.y = -ang;
      this.rigGroup.add(right);
      // dark frames between
      for (const sx of [-1, 1]) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.16, H + 0.2, 0.3), new THREE.MeshStandardMaterial({ color: 0x0b0c14, metalness: 0.7, roughness: 0.5 }));
        frame.position.set(sx * (cw / 2 + 0.02), yC, zC - 0.05);
        this.rigGroup.add(frame);
      }
      this._addScreenHalo(yC, -8.6, W * 1.3, H * 2.0, 0);
      this.ledSafeWidth = 470;
    } else if (shapeId === 'arch_wings') {
      const H = clamp(this.params.rigHeight - 3.4, 5.2, 8.2);
      const yC = top + 0.55 + H / 2;
      const zC = -8.9;
      const mainW = W * 0.5, wingW = W * 0.25, wingH = H * 0.86;
      const angY = 0.36, angZ = 0.1;
      this._addDarkBacking(W * 1.02, H + 0.7, 0, yC, -9.2);
      const m = this._makeLEDMaterial(THREE.FrontSide);
      const main = new THREE.Mesh(this._slicePlane(mainW, H, 0.24, 0.76), m);
      main.position.set(0, yC, zC);
      this.rigGroup.add(main);
      const lw = new THREE.Mesh(this._slicePlane(wingW, wingH, 0.005, 0.235), m);
      lw.rotation.set(0, angY, -angZ);
      lw.position.set(-(mainW / 2 + (wingW / 2) * Math.cos(angY)), yC + 0.35, zC + (wingW / 2) * Math.sin(angY));
      this.rigGroup.add(lw);
      const rw = new THREE.Mesh(this._slicePlane(wingW, wingH, 0.765, 0.995), m);
      rw.rotation.set(0, -angY, angZ);
      rw.position.set(mainW / 2 + (wingW / 2) * Math.cos(angY), yC + 0.35, zC + (wingW / 2) * Math.sin(angY));
      this.rigGroup.add(rw);
      this._addScreenHalo(yC, -8.6, W * 1.38, H * 2.1, 0);
      this.ledSafeWidth = 470;
    } else if (shapeId === 'ring_halo') {
      const Wr = clamp(W, 18, 28);
      const rc = clamp(Wr * 0.19, 3.1, 5.0);
      const cy = top + 5.6;
      const Rring = rc * 1.95;
      const discGeo = new THREE.CircleGeometry(rc, 64);
      const uv = discGeo.attributes.uv;
      const u0 = 0.328125, uw = 0.34375;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, u0 + uv.getX(i) * uw, uv.getY(i));
      }
      uv.needsUpdate = true;
      const m = this._makeLEDMaterial(THREE.FrontSide);
      const disc = new THREE.Mesh(discGeo, m);
      disc.position.set(0, cy, -8.9);
      this.rigGroup.add(disc);
      // backing disc
      this._addDarkBacking(rc * 2.25, rc * 2.25, 0, cy, -9.15);
      // main halo torus
      const ringMat = new THREE.MeshBasicMaterial({ color: this.curPal.colors[0].clone(), toneMapped: false, fog: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(Rring, 0.24, 10, 84), ringMat);
      ring.position.set(0, cy, -9.25);
      this.rigGroup.add(ring);
      this.ledAccents.push({ mat: ringMat, colorIdx: 0, opBase: 1, opScale: 1, pulse: true });
      const glowMat = new THREE.MeshBasicMaterial({
        color: this.curPal.colors[1].clone(), transparent: true, opacity: 0.26, toneMapped: false,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      });
      const glowRing = new THREE.Mesh(new THREE.TorusGeometry(Rring, 0.72, 10, 72), glowMat);
      glowRing.position.set(0, cy, -9.32);
      this.rigGroup.add(glowRing);
      this.ledAccents.push({ mat: glowMat, colorIdx: 1, opBase: 0.26, opScale: 1, pulse: true });
      // rotating chase arcs
      const arcCols = [1, 3, 4];
      for (let i = 0; i < 3; i++) {
        const am = new THREE.MeshBasicMaterial({
          color: this.curPal.colors[arcCols[i]].clone(), transparent: true, opacity: 0.9, toneMapped: false,
          blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
        });
        const arc = new THREE.Mesh(new THREE.TorusGeometry(Rring, 0.38, 8, 26, 1.4), am);
        arc.position.set(0, cy, -9.08);
        arc.rotation.z = (i * Math.PI * 2) / 3;
        this.rigGroup.add(arc);
        this.ledSpinners.push({ mesh: arc, speed: 0.85 * (i % 2 ? -1 : 1), phase: i * 2.1 });
        this.ledAccents.push({ mat: am, colorIdx: arcCols[i], opBase: 0.9, opScale: 1, pulse: true });
      }
      this._addScreenHalo(cy, -8.5, Rring * 3.2, Rring * 3.2, 0);
      this.ledCompact = true;
      this.ledSafeWidth = 296;
    } else if (shapeId === 'framed_proscenium') {
      const Wf = clamp(W, 16, 26);
      const sw = Wf * 0.72, sh = clamp(this.params.rigHeight - 3.4, 4.8, 7.3);
      const yC = top + 0.6 + sh / 2;
      const m = this._makeLEDMaterial(THREE.FrontSide);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), m);
      scr.position.set(0, yC, -9.0);
      this.rigGroup.add(scr);
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a1710, metalness: 0.35, roughness: 0.55 });
      const goldMat = new THREE.MeshBasicMaterial({ color: 0xc9a25e, toneMapped: true });
      const addBarF = (w, h, x, y, mat) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.4), mat);
        b.position.set(x, y, -8.96);
        this.rigGroup.add(b);
      };
      addBarF(sw + 1.2, 0.55, 0, yC + sh / 2 + 0.3, frameMat);
      addBarF(sw + 1.2, 0.55, 0, yC - sh / 2 - 0.3, frameMat);
      addBarF(0.55, sh + 1.1, -sw / 2 - 0.3, yC, frameMat);
      addBarF(0.55, sh + 1.1, sw / 2 + 0.3, yC, frameMat);
      addBarF(sw + 0.6, 0.09, 0, yC + sh / 2 + 0.06, goldMat);
      addBarF(sw + 0.6, 0.09, 0, yC - sh / 2 - 0.06, goldMat);
      addBarF(0.09, sh + 0.4, -sw / 2 - 0.06, yC, goldMat);
      addBarF(0.09, sh + 0.4, sw / 2 + 0.06, yC, goldMat);
      this._addScreenHalo(yC, -8.5, sw * 1.9, sh * 2.4, 2);
      this.ledSafeWidth = 760;
    } else if (shapeId === 'floating_diamonds') {
      const Wd = clamp(W, 18, 28);
      const sz = clamp(Wd * 0.22, 4.8, 6.6);
      const cy = top + 5.4;
      const m = this._makeLEDMaterial(THREE.FrontSide);
      const center = new THREE.Mesh(this._slicePlane(sz, sz, 0.328125, 0.671875, 0, 1), m);
      center.rotation.z = Math.PI / 4;
      center.position.set(0, cy, -8.9);
      this.rigGroup.add(center);
      this._addDarkBacking(sz * 1.48, sz * 1.48, 0, cy, -9.14, Math.PI / 4);
      this.floating.push({ mesh: center, baseY: cy, phase: 0, amp: 0.12 });
      const addDiamondGlow = (x, y, s, ci) => {
        const gm = new THREE.SpriteMaterial({
          map: this.radialTex, color: this.curPal.colors[ci % 6].clone(), transparent: true, opacity: 0.24,
          blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
        });
        const g = new THREE.Sprite(gm);
        g.position.set(x, y, -8.95);
        g.scale.set(s * 2.3, s * 2.3, 1);
        g.renderOrder = 2;
        this.rigGroup.add(g);
        this.ledAccents.push({ mat: gm, colorIdx: ci, opBase: 0.24, opScale: 1, pulse: true });
      };
      const sides = [
        { x: -Wd * 0.29, y: cy + 2.15, size: 2.8, u0: 0.03, u1: 0.27 },
        { x: -Wd * 0.36, y: cy - 1.9, size: 2.1, u0: 0.08, u1: 0.21 },
        { x: Wd * 0.29, y: cy + 2.15, size: 2.8, u0: 0.73, u1: 0.97 },
        { x: Wd * 0.36, y: cy - 1.9, size: 2.1, u0: 0.79, u1: 0.92 },
      ];
      sides.forEach((s, i) => {
        addDiamondGlow(s.x, s.y, s.size, i % 4);
        const mesh = new THREE.Mesh(this._slicePlane(s.size, s.size, s.u0, s.u1, 0, 1), m);
        mesh.rotation.z = Math.PI / 4;
        mesh.position.set(s.x, s.y, -8.72);
        this.rigGroup.add(mesh);
        this._addDarkBacking(s.size * 1.48, s.size * 1.48, s.x, s.y, -8.98, Math.PI / 4);
        this.floating.push({ mesh, baseY: s.y, phase: i * 1.7 + 0.8, amp: 0.16 + i * 0.02 });
      });
      this._addScreenHalo(cy, -8.5, Wd * 1.15, 14, 0);
      this.ledCompact = true;
      this.ledSafeWidth = 296;
    } else {
      // curved_wide (default)
      const curv = clamp(this.params.ledCurvature, 0, 1);
      const theta = 0.55 + curv * 1.15;
      const R = W / theta;
      const H = clamp(this.params.rigHeight - 4.2, 5.4, 8.8);
      const yC = top + 0.55 + H / 2;
      const zCenter = -8.9 + R;
      const geo = new THREE.CylinderGeometry(R, R, H, 72, 1, true, Math.PI - theta / 2, theta);
      const mat = this._makeLEDMaterial(THREE.BackSide);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, yC, zCenter);
      this.rigGroup.add(mesh);
      // dark backing shell slightly larger
      const back = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.35, R + 0.35, H + 0.5, 48, 1, true, Math.PI - theta / 2 - 0.03, theta + 0.06), new THREE.MeshBasicMaterial({ color: 0x05050b, side: THREE.BackSide, fog: true }));
      back.position.set(0, yC, zCenter);
      this.rigGroup.add(back);
      // mirror u for concave view
      this.ledTexture.wrapS = THREE.RepeatWrapping;
      this.ledTexture.repeat.x = -1;
      this.ledTexture.offset.x = 1;
      this._addScreenHalo(yC, -8.55, W * 1.42, H * 2.15, 0);
      this.ledSafeWidth = 800;
    }
    // force first draw soon
    this._lastLedTime = -1;
  }

  // ============================================================ penlights
  _buildPenlights() {
    const THREE = this.THREE;
    const stageId = this.stageId;
    const crowdCfg = {
      arena: { xHalf: 20, z0: 11.4, z1: 35, scale: 1.0, skip: (x, z) => (Math.abs(x) < 2.9 && z < 22.6) || (Math.hypot(x, z - 21.2) < 3.8) },
      club: { xHalf: 12.5, z0: 8.8, z1: 24.5, scale: 0.85, skip: null },
      festival: { xHalf: 23, z0: 10.6, z1: 40, scale: 1.08, skip: null },
      theater: { xHalf: 13, z0: 9.4, z1: 25, scale: 0.52, skip: null },
      cyber: { xHalf: 17, z0: 10.5, z1: 31, scale: 0.95, skip: null },
    }[stageId];
    this.rigInfo.crowd = crowdCfg;
    const count = Math.min(800, Math.max(120, Math.round(this.penlightBaseCount * crowdCfg.scale)));
    const rng = makeRng(stageId === 'theater' ? 77 : stageId === 'club' ? 33 : 42 + stageId.length * 7);
    const pts = [];
    let guard = 0;
    while (pts.length < count && guard < count * 12) {
      guard++;
      const x = (rng() * 2 - 1) * crowdCfg.xHalf;
      const z = crowdCfg.z0 + rng() * (crowdCfg.z1 - crowdCfg.z0);
      if (crowdCfg.skip && crowdCfg.skip(x, z)) continue;
      // edge fade: thin out far edges
      const edge = 1 - Math.abs(x) / (crowdCfg.xHalf * 1.12);
      if (rng() > 0.45 + edge * 0.55) continue;
      pts.push({
        x, z,
        phase: rng() * Math.PI * 2,
        scale: 0.82 + rng() * 0.42,
        baseY: (stageId === 'theater' ? 0.72 : 0.86) + rng() * 0.46,
        group: Math.floor((x + 24) / 4.2) + Math.floor(z / 6.5),
        tiltSeed: rng() * 2 - 1,
      });
    }
    const geo = new THREE.PlaneGeometry(0.36, 1.24);
    const mat = new THREE.MeshBasicMaterial({
      map: this.penTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      toneMapped: false, side: THREE.DoubleSide, fog: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, pts.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < pts.length; i++) mesh.setColorAt(i, white);
    mesh.instanceColor.needsUpdate = true;
    this.rigGroup.add(mesh);
    this.penMesh = mesh;
    this.penData = pts;
    this.penlightCount = pts.length;
  }

  // ============================================================ shared extras
  _addSpeakerStack(x, z, h = 6.2, w = 2.6, d = 2.4, faceZ = 1) {
    const THREE = this.THREE;
    const mat = new THREE.MeshStandardMaterial({ color: 0x0a0b12, metalness: 0.35, roughness: 0.7 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    box.position.set(x, this.rigInfo.stageTop + h / 2, z);
    this.rigGroup.add(box);
    const n = 4;
    for (let i = 0; i < n; i++) {
      const ringMat = new THREE.MeshBasicMaterial({ color: this.curPal.colors[2 % 6].clone(), toneMapped: false, transparent: true, opacity: 0.5 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(w * 0.26, 0.045, 6, 20), ringMat);
      ring.position.set(x, this.rigInfo.stageTop + h / 2 + (i - (n - 1) / 2) * (h * 0.21), z + faceZ * (d / 2 + 0.03));
      this.rigGroup.add(ring);
      this.ledAccents.push({ mat: ringMat, colorIdx: 2, opBase: 0.45, opScale: 1, pulse: false });
    }
  }

  // ============================================================ STAGE: arena
  _buildRigArena() {
    const THREE = this.THREE;
    const p = this.params;
    const top = this.rigInfo.stageTop;
    const W = p.spreadWidth, H = p.rigHeight;
    this._buildBaseFloor('arena', 31, 19, -0.5, [
      { w: 3.2, d: 12.2, x: 0, z: 15.1 },
      { circle: true, r: 3.3, x: 0, z: 21.3 },
    ]);
    // stage front & runway strips
    this._makeGlowBar(30.6, 0.2, 0.1, 0, top - 0.28, 9.06, 0, 0.9);
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        const z = 9.6 + k * 2.1;
        this._makeGlowBar(0.09, 0.12, 1.7, sx * 1.66, top - 0.14, z + 0.75, 1, 0.8);
      }
    }
    const rimMat = new THREE.MeshBasicMaterial({ color: this.curPal.colors[0].clone(), toneMapped: false, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.065, 8, 56), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, top - 0.12, 21.3);
    this.rigGroup.add(rim);
    this.ledAccents.push({ mat: rimMat, colorIdx: 0, opBase: 0.85, opScale: 1, pulse: true });

    // truss
    const { bars, add } = this._trussCollector();
    const x0 = -(W / 2 + 1.4), x1 = W / 2 + 1.4;
    this._trussX(add, x0, x1, H, 2.4, 0.62, 0.62);
    this._trussX(add, x0, x1, H, -4.8, 0.62, 0.62);
    for (const sx of [-1, 1]) {
      this._trussTower(add, sx * (W / 2 + 1.5), -1.2, top, H + 0.35, 0.36, 0.9, 0.13);
    }
    // curved overhead arc following fixture curve
    const nPts = 18;
    const arcPts = [];
    for (let i = 0; i <= nPts; i++) {
      const t = i / nPts;
      arcPts.push([(t - 0.5) * W, H + 0.55 + 0.25 * Math.cos((t - 0.5) * Math.PI), 2.2 - Math.sin(t * Math.PI) * (p.arcRadius * 0.42)]);
    }
    this._trussPolyline(add, arcPts, 0.56, 0.56, 0.12);
    // two dome ribs behind
    for (const zr of [-7.5, -2.8]) {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        pts.push([(t - 0.5) * W * 0.94, H + 0.4 + 1.4 * Math.sin(t * Math.PI), zr]);
      }
      this._trussPolyline(add, pts, 0.4, 0.4, 0.09);
    }
    this._commitTruss(bars);

    // speaker stacks
    for (const sx of [-1, 1]) this._addSpeakerStack(sx * 16.4, 1.6, 6.4, 2.7, 2.5, 1);

    // fixtures along arc
    const n = p.headCount;
    const defs = [];
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      const x = (t - 0.5) * W;
      const z = 2.2 - Math.sin(t * Math.PI) * (p.arcRadius * 0.42);
      defs.push({ x, y: H - 0.5, z });
    }
    this._buildFixtures(defs);

    this._buildLasers([
      { x: -(W * 0.42), y: H - 0.5, z: 2.3, side: -1, kind: 'fan' },
      { x: W * 0.42, y: H - 0.5, z: 2.3, side: 1, kind: 'fan' },
      { x: -(W * 0.3), y: H - 0.5, z: -4.6, side: -1, kind: 'fan' },
      { x: W * 0.3, y: H - 0.5, z: -4.6, side: 1, kind: 'fan' },
    ]);

    // blinders / strobes along front truss
    const sp = [];
    for (let i = 0; i < p.blinderCount; i++) {
      const t = p.blinderCount === 1 ? 0.5 : i / (p.blinderCount - 1);
      sp.push({ x: (t - 0.5) * (W * 0.92), y: H + 0.15, z: 3.0 });
    }
    this._buildStrobeBank(sp);
  }

  // ============================================================ STAGE: club
  _buildRigClub() {
    const THREE = this.THREE;
    const p = this.params;
    const top = this.rigInfo.stageTop;
    const W = p.spreadWidth, H = p.rigHeight;
    this._buildBaseFloor('club', 22, 17, -0.75);
    this._makeGlowBar(21.6, 0.18, 0.1, 0, top - 0.24, 7.78, 0, 0.9);
    // back wall to close the room behind screen
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x07070d, metalness: 0.2, roughness: 0.8 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(24, H + 1.5, 0.5), wallMat);
    wall.position.set(0, (H + 1.5) / 2, -9.4);
    this.rigGroup.add(wall);
    // side dark pylons (kept behind stage line so cameras stay clear)
    for (const sx of [-1, 1]) {
      const pyl = new THREE.Mesh(new THREE.BoxGeometry(0.9, H + 1.2, 6.5), wallMat);
      pyl.position.set(sx * 11.6, (H + 1.2) / 2, -4.2);
      this.rigGroup.add(pyl);
    }
    // truss: front/back + dense side towers + ceiling crossing
    const { bars, add } = this._trussCollector();
    const x0 = -(W / 2 + 0.9), x1 = W / 2 + 0.9;
    this._trussX(add, x0, x1, H, 1.9, 0.55, 0.55, 0.11);
    this._trussX(add, x0, x1, H, -2.7, 0.55, 0.55, 0.11);
    for (const sx of [-1, 1]) {
      for (const tz of [1.9, -2.7]) {
        this._trussTower(add, sx * (W / 2 + 1.0), tz, top, H + 0.35, 0.32, 0.32, 0.11);
      }
      // ceiling cross beam depth
      add(sx * (W / 2 + 1.0), H, 1.9, sx * (W / 2 + 1.0), H, -2.7, 0.16);
    }
    add(-(W / 2 + 1.0), H + 0.3, 1.9, W / 2 + 1.0, H + 0.3, 1.9, 0.12);
    add(-(W / 2 + 1.0), H + 0.3, -2.7, W / 2 + 1.0, H + 0.3, -2.7, 0.12);
    this._commitTruss(bars, 0x23273a);

    // side tower LED strips (vertical neon bars)
    for (const sx of [-1, 1]) {
      for (const tz of [1.9, -2.7]) {
        this._makeGlowBar(0.16, H - top - 1.2, 0.16, sx * (W / 2 + 1.34), top + (H - top - 1.2) / 2, tz, sx > 0 ? 0 : 1, 0.75);
      }
    }
    // DJ booth with neon front
    const boothMat = new THREE.MeshStandardMaterial({ color: 0x0c0d16, metalness: 0.6, roughness: 0.4 });
    const booth = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.35, 2.0), boothMat);
    booth.position.set(0, top + 0.675, 3.4);
    this.rigGroup.add(booth);
    this._makeGlowBar(5.2, 0.12, 0.06, 0, top + 0.92, 4.42, 3, 0.95);
    this._makeGlowBar(4.4, 0.06, 0.06, 0, top + 0.25, 4.42, 0, 0.8);
    for (const sx of [-1, 1]) this._addSpeakerStack(sx * 9.6, 4.4, 3.4, 1.7, 1.6, 1);

    // fixtures: front/back rows
    const n = p.headCount;
    const defs = [];
    const nFront = Math.ceil(n / 2);
    const xSpread = Math.min(W, 18);
    for (let i = 0; i < n; i++) {
      const front = i < nFront;
      const j = front ? i : i - nFront;
      const cnt = front ? nFront : n - nFront;
      const t = cnt === 1 ? 0.5 : j / (cnt - 1);
      defs.push({
        x: (t - 0.5) * xSpread * 0.94,
        y: H - 0.55,
        z: front ? 1.9 : -2.7,
      });
    }
    this._buildFixtures(defs);

    this._buildLasers([
      { x: -(W / 2 + 0.4), y: H - 0.9, z: 1.9, side: -1, kind: 'crisscross' },
      { x: W / 2 + 0.4, y: H - 0.9, z: 1.9, side: 1, kind: 'crisscross' },
      { x: -(W / 2 + 0.4), y: H - 1.9, z: -2.7, side: -1, kind: 'crisscross' },
      { x: W / 2 + 0.4, y: H - 1.9, z: -2.7, side: 1, kind: 'crisscross' },
    ]);

    const sp = [];
    for (let i = 0; i < p.blinderCount; i++) {
      const t = p.blinderCount === 1 ? 0.5 : i / (p.blinderCount - 1);
      sp.push({ x: (t - 0.5) * (xSpread * 0.96), y: H + 0.1, z: 2.35 });
    }
    this._buildStrobeBank(sp);
  }

  // ============================================================ STAGE: festival
  _buildRigFestival() {
    const THREE = this.THREE;
    const p = this.params;
    const top = this.rigInfo.stageTop;
    const W = p.spreadWidth, H = p.rigHeight;
    this._buildBaseFloor('festival', 34, 20, -1.0);
    this._makeGlowBar(33.4, 0.2, 0.12, 0, top - 0.28, 9.06, 0, 0.9);

    // night sky gradient backdrop
    {
      const c = document.createElement('canvas');
      c.width = 1024; c.height = 512;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0, '#03031a');
      g.addColorStop(0.35, '#0a0b3c');
      g.addColorStop(0.6, '#2a1466');
      g.addColorStop(0.78, '#7a2b7c');
      g.addColorStop(0.9, '#e0607a');
      g.addColorStop(1, '#ff9a5c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1024, 512);
      const rng = makeRng(5150);
      for (let i = 0; i < 260; i++) {
        const x = rng() * 1024, y = rng() * 330;
        const r = rng() * 1.5 + 0.4;
        const a = 0.35 + rng() * 0.6;
        ctx.fillStyle = `rgba(230,235,255,${a.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      const hg = ctx.createRadialGradient(512, 430, 10, 512, 430, 420);
      hg.addColorStop(0, 'rgba(255,170,120,.35)');
      hg.addColorStop(1, 'rgba(255,170,120,0)');
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, 1024, 512);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.skyTexture = tex;
      const mat = new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false, toneMapped: false });
      const sky = new THREE.Mesh(new THREE.PlaneGeometry(170, 62), mat);
      sky.position.set(0, 22, -36);
      sky.renderOrder = -10;
      this.rigGroup.add(sky);
    }

    // arch towers + parabolic truss arch + front straight truss
    const { bars, add } = this._trussCollector();
    const archHalf = W * 0.68;
    for (const sx of [-1, 1]) this._trussTower(add, sx * archHalf, 1.6, 0.2, H + 1.2, 0.55, 0.55, 0.16);
    const archPts = [];
    const N = 22;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const u = t * 2 - 1;
      archPts.push([u * archHalf, H + 1.0 + 2.6 * (1 - u * u), 1.6]);
    }
    this._trussPolyline(add, archPts, 0.85, 0.75, 0.16);
    this._trussX(add, -W * 0.55, W * 0.55, H, 2.4, 0.55, 0.55, 0.12);
    // side ground legs
    for (const sx of [-1, 1]) add(sx * archHalf, 0.2, 1.6, sx * archHalf, H + 1.0, 1.6, 0.2);
    this._commitTruss(bars, 0x2a3048);

    for (const sx of [-1, 1]) this._addSpeakerStack(sx * 18.2, 2.0, 7.0, 3.0, 2.8, 1);

    // fixtures along arch
    const n = p.headCount;
    const defs = [];
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      const u = (t - 0.5) * 1.36; // within ±0.68
      const uc = clamp(u, -0.68, 0.68);
      const x = (uc / 0.68) * archHalf * 0.94;
      const y = H + 0.9 + 2.3 * (1 - (uc / 0.68) ** 2) - 0.55;
      defs.push({ x, y, z: 1.6 });
    }
    this._buildFixtures(defs);

    this._buildLasers([
      { x: -archHalf, y: H - 0.2, z: 2.0, side: -1, kind: 'fanlong' },
      { x: archHalf, y: H - 0.2, z: 2.0, side: 1, kind: 'fanlong' },
      { x: -W * 0.34, y: H - 0.5, z: 2.6, side: -1, kind: 'fanlong' },
      { x: W * 0.34, y: H - 0.5, z: 2.6, side: 1, kind: 'fanlong' },
      { x: 0, y: H + 2.4, z: 0.8, side: 0, kind: 'fanlong' },
    ]);

    const sp = [];
    for (let i = 0; i < p.blinderCount; i++) {
      const t = p.blinderCount === 1 ? 0.5 : i / (p.blinderCount - 1);
      sp.push({ x: (t - 0.5) * (W * 1.08), y: H + 0.15, z: 2.9 });
    }
    this._buildStrobeBank(sp);

    // ground smoke sprites
    const rng = makeRng(808);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.radialTex, color: this.curPal.colors[i % 6].clone(), transparent: true, opacity: 0.07,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
      });
      const s = new THREE.Sprite(mat);
      const baseX = -16 + i * 10.6;
      s.position.set(baseX, 2.4, 7.5 + rng() * 4);
      s.scale.set(26, 9, 1);
      this.rigGroup.add(s);
      this.smokeSprites.push({ sprite: s, mat, baseX, phase: rng() * 6.28, drift: 2.5 + rng() * 2 });
    }
  }

  // ============================================================ STAGE: theater
  _buildRigTheater() {
    const THREE = this.THREE;
    const p = this.params;
    const top = this.rigInfo.stageTop;
    const W = p.spreadWidth, H = p.rigHeight;
    this._buildBaseFloor('theater', 26, 17, -0.5);
    this._makeGlowBar(25.4, 0.14, 0.12, 0, top - 0.2, 8.06, 2, 0.85);

    // proscenium arch: wood columns + top beam + gold trims
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x2a1510, metalness: 0.3, roughness: 0.6 });
    const goldMat = new THREE.MeshBasicMaterial({ color: 0xc9a25e, toneMapped: true });
    const colH = 11.6;
    for (const sx of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(2.2, colH, 2.0), woodMat);
      col.position.set(sx * 11.9, colH / 2, 2.4);
      this.rigGroup.add(col);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.12, colH - 0.6, 0.14), goldMat);
      trim.position.set(sx * 10.78, colH / 2, 3.42);
      this.rigGroup.add(trim);
      // inner gold pilaster
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.45, colH - 1.4, 0.25), new THREE.MeshStandardMaterial({ color: 0x4a2318, metalness: 0.35, roughness: 0.5 }));
      pil.position.set(sx * 10.4, (colH - 1.4) / 2 + 0.5, 2.0);
      this.rigGroup.add(pil);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(26, 2.1, 2.0), woodMat);
    beam.position.set(0, colH - 1.05, 2.4);
    this.rigGroup.add(beam);
    const trimH = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.12, 0.14), goldMat);
    trimH.position.set(0, colH - 1.25, 3.42);
    this.rigGroup.add(trimH);

    // crimson velvet curtains (procedural folds)
    const curtainCanvas = document.createElement('canvas');
    curtainCanvas.width = 512; curtainCanvas.height = 512;
    {
      const ctx = curtainCanvas.getContext('2d');
      const rng = makeRng(3131);
      for (let x = 0; x < 512; x++) {
        const fold = 0.55 + 0.45 * Math.sin(x * 0.085 + Math.sin(x * 0.021) * 1.5);
        const v = Math.floor(38 + fold * 78);
        ctx.fillStyle = `rgb(${Math.floor(v * 1.55)}, ${Math.floor(v * 0.2)}, ${Math.floor(v * 0.32)})`;
        ctx.fillRect(x, 0, 1, 512);
      }
      const grad = ctx.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, 'rgba(0,0,0,.35)');
      grad.addColorStop(0.3, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,.45)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
      // tiny deterministic texture
      for (let i = 0; i < 600; i++) {
        ctx.fillStyle = `rgba(255,190,150,${(rng() * 0.04).toFixed(3)})`;
        ctx.fillRect(rng() * 512, rng() * 512, 2, 2);
      }
    }
    const curtainTex = new THREE.CanvasTexture(curtainCanvas);
    curtainTex.colorSpace = THREE.SRGBColorSpace;
    const curtainMat = new THREE.MeshStandardMaterial({ map: curtainTex, roughness: 0.85, metalness: 0.05, side: THREE.DoubleSide });
    const sideCurtainW = 4.4, sideCurtainH = 10.2;
    for (const sx of [-1, 1]) {
      const cur = new THREE.Mesh(new THREE.PlaneGeometry(sideCurtainW, sideCurtainH), curtainMat);
      cur.position.set(sx * (10.4 - sideCurtainW / 2), top + sideCurtainH / 2, 2.08);
      cur.rotation.y = sx * -0.12;
      this.rigGroup.add(cur);
    }
    const valance = new THREE.Mesh(new THREE.PlaneGeometry(21.2, 1.9), curtainMat);
    valance.position.set(0, colH - 2.4, 2.0);
    this.rigGroup.add(valance);

    // lighting bridge truss (front)
    const { bars, add } = this._trussCollector();
    const x0 = -(W / 2 + 1.0), x1 = W / 2 + 1.0;
    this._trussX(add, x0, x1, H, 2.15, 0.48, 0.48, 0.1);
    for (const sx of [-1, 1]) this._trussTower(add, sx * (W / 2 + 1.0), 2.15, H - 0.5, colH - 0.1, 0.2, 0.2, 0.07);
    this._commitTruss(bars, 0x241410);

    // fresnel fixtures
    const n = p.headCount;
    const defs = [];
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      defs.push({ x: (t - 0.5) * Math.min(W, 20), y: H - 0.55, z: 2.15 });
    }
    this._buildFixtures(defs);

    // hanging ambient pendant lights
    const rng = makeRng(186);
    for (let i = 0; i < 7; i++) {
      const x = -8.4 + i * 2.8 + (rng() - 0.5) * 0.8;
      const z = -0.8 + rng() * 3.6;
      const baseY = 5.4 + Math.sin(i * 1.3) * 1.4 + rng() * 1.2;
      const cableMat = new THREE.LineBasicMaterial({ color: 0x2a1d12, transparent: true, opacity: 0.7 });
      const cg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, baseY, z), new THREE.Vector3(x, colH - 2.2, z)]);
      const cable = new THREE.Line(cg, cableMat);
      this.rigGroup.add(cable);
      const orbMat = new THREE.MeshBasicMaterial({ color: 0xffe2b8, toneMapped: false });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), orbMat);
      orb.position.set(x, baseY, z);
      this.rigGroup.add(orb);
      const haloMat = new THREE.SpriteMaterial({
        map: this.radialTex, color: 0xffc98a, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(x, baseY, z);
      halo.scale.set(3.2, 3.2, 1);
      halo.renderOrder = 5;
      this.rigGroup.add(halo);
      this.pendants.push({ orb, halo, haloMat, baseY, x, z, phase: rng() * 6.28, speed: 0.5 + rng() * 0.4 });
    }

    // subtle footlight glow sprites along stage lip
    for (let i = 0; i < 9; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.radialTex, color: 0xffc98a, transparent: true, opacity: 0.35,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
      });
      const s = new THREE.Sprite(mat);
      s.position.set(-9.0 + i * 2.25, top + 0.16, 8.15);
      s.scale.set(1.1, 1.1, 1);
      this.rigGroup.add(s);
      this.pendants.push({ orb: null, halo: s, haloMat: mat, baseY: 0, x: 0, z: 0, phase: i * 0.7, speed: 0.6, footlight: true });
    }

    // lasers: low-key warm emitters at sides
    this._buildLasers([
      { x: -(W / 2 + 0.2), y: H - 0.6, z: 2.25, side: -1, kind: 'soft' },
      { x: W / 2 + 0.2, y: H - 0.6, z: 2.25, side: 1, kind: 'soft' },
    ]);
    // a few warm blinders (if AI requested)
    const sp = [];
    for (let i = 0; i < p.blinderCount; i++) {
      const t = p.blinderCount === 1 ? 0.5 : i / (p.blinderCount - 1);
      sp.push({ x: (t - 0.5) * Math.min(W, 20), y: H + 0.12, z: 2.65 });
    }
    if (sp.length) this._buildStrobeBank(sp, '#ffd9a8');
  }

  // ============================================================ STAGE: cyber
  _buildRigCyber() {
    const THREE = this.THREE;
    const p = this.params;
    const top = this.rigInfo.stageTop;
    const W = p.spreadWidth, H = p.rigHeight;
    this._buildBaseFloor('cyber', 28, 18, -0.5);
    this._makeGlowBar(27.4, 0.16, 0.12, 0, top - 0.22, 8.56, 0, 0.95);
    // stage side neon rails
    for (const sx of [-1, 1]) this._makeGlowBar(0.1, 0.14, 17.2, sx * 13.7, top - 0.12, -0.5, 1, 0.8);

    // cyber cube frames (nested glowing portals)
    const frames = [
      { xF: W * 0.5 + 1.2, y0: top, y1: H + 0.5, z: 2.4, cA: 0, cB: 1, thick: 0.2 },
      { xF: W * 0.42, y0: top, y1: H * 0.88, z: -2.4, cA: 1, cB: 2, thick: 0.15 },
      { xF: W * 0.33, y0: top, y1: H * 0.72, z: -6.4, cA: 2, cB: 0, thick: 0.12 },
    ];
    frames.forEach((f) => {
      const z = f.z, y0 = f.y0, y1 = f.y1, xF = f.xF, th = f.thick;
      this._makeGlowBar(th, y1 - y0, th, -xF, (y0 + y1) / 2, z, f.cA, 0.95);
      this._makeGlowBar(th, y1 - y0, th, xF, (y0 + y1) / 2, z, f.cB, 0.95);
      this._makeGlowBar(xF * 2 + th, th, th, 0, y1, z, f.cA, 0.95);
      this._makeGlowBar(xF * 2 + th, th, th, 0, y0, z, f.cB, 0.9);
    });

    // truss support grid (dark metal) at rig height
    const { bars, add } = this._trussCollector();
    this._trussX(add, -(W / 2 + 0.8), W / 2 + 0.8, H, 1.4, 0.45, 0.45, 0.09);
    this._trussX(add, -(W / 2 + 0.8), W / 2 + 0.8, H, -2.4, 0.45, 0.45, 0.09);
    for (const sx of [-1, 1]) {
      add(sx * (W * 0.42), H, 1.4, sx * (W * 0.42), H, -2.4, 0.14);
      add(sx * (W * 0.33), top, -6.4, sx * (W * 0.33), H * 0.72, -6.4, 0.12);
    }
    this._commitTruss(bars, 0x1a1b2c);

    // rotating wireframe ornaments
    const orbGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(2.2, 2.2, 2.2));
    for (const [ox, oy, oz] of [[-(W * 0.5 + 3.4), 6.4, 1.0], [W * 0.5 + 3.4, 6.4, 1.0]]) {
      const mat = new THREE.LineBasicMaterial({ color: this.curPal.colors[1].clone(), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
      const orb = new THREE.LineSegments(orbGeo, mat);
      orb.position.set(ox, oy, oz);
      this.rigGroup.add(orb);
      this.ornaments.push({ mesh: orb, mat, colorIdx: 1, speed: ox < 0 ? 0.52 : -0.47, baseY: oy });
    }

    // fixtures: top row + side columns
    const n = p.headCount;
    const defs = [];
    const nTop = Math.ceil(n * 0.6);
    for (let i = 0; i < nTop; i++) {
      const t = nTop === 1 ? 0.5 : i / (nTop - 1);
      defs.push({ x: (t - 0.5) * W * 0.86, y: H - 0.55, z: 1.4 });
    }
    const rest = n - nTop;
    for (let i = 0; i < rest; i++) {
      const side = i % 2 ? 1 : -1;
      const row = Math.floor(i / 2);
      defs.push({ x: side * (W * 0.46), y: H * (0.66 - row * 0.16), z: 2.0 });
    }
    this._buildFixtures(defs);

    this._buildLasers([
      { x: -(W * 0.5 + 1.2), y: H + 0.2, z: 2.4, side: -1, kind: 'geo' },
      { x: W * 0.5 + 1.2, y: H + 0.2, z: 2.4, side: 1, kind: 'geo' },
      { x: -(W * 0.42), y: H * 0.85, z: -2.4, side: -1, kind: 'geo' },
      { x: W * 0.42, y: H * 0.85, z: -2.4, side: 1, kind: 'geo' },
    ]);

    const sp = [];
    for (let i = 0; i < p.blinderCount; i++) {
      const t = p.blinderCount === 1 ? 0.5 : i / (p.blinderCount - 1);
      sp.push({ x: (t - 0.5) * (W * 0.9), y: H + 0.12, z: 2.15 });
    }
    if (sp.length) this._buildStrobeBank(sp, '#e8f6ff');
  }

  // ============================================================ update
  update(dt, state) {
    const THREE = this.THREE;
    dt = clamp(dt, 0.001, 0.08);
    this.time = state.time || 0;
    const pal = state.palette || DEFAULT_PALETTE;
    const kPal = 1 - Math.exp(-dt * 3.2);
    this.curPal.bg.lerp(this._col(pal.bg || DEFAULT_PALETTE.bg), kPal);
    for (let i = 0; i < 6; i++) {
      const hex = (pal.colors && pal.colors[i % pal.colors.length]) || '#ffffff';
      this.curPal.colors[i].lerp(this._col(hex), kPal);
    }

    const sec = state.section || { params: {}, energy: 1, colors: pal.colors };
    const sp = sec.params || {};
    const params = this.params;
    const bpm = state.bpm || 120;
    const beat = state.beat != null ? state.beat : (state.time * bpm) / 60;
    const beatPhase = state.beatPhase != null ? state.beatPhase : beat - Math.floor(beat);
    const pulse = state.pulse != null ? state.pulse : Math.exp(-beatPhase * 6.5);
    const subPulse = state.subPulse != null ? state.subPulse : pulse;
    const groove = state.groove || 'standard';
    const intensity = state.intensity != null ? state.intensity : 1;
    const audio = state.audio && state.audio.active ? state.audio : null;
    const audioBoost = audio ? 0.82 + 0.32 * audio.level + 0.3 * audio.pulse : 1;
    const trg = state.triggers || {};
    const blackout = !!trg.blackout;
    const bo = blackout ? 0.0 : 1;
    const realTime = state.realTime != null ? state.realTime : performance.now() / 1000;
    const contrast = params.contrast || 1;

    const secColors = (sec.colors && sec.colors.length >= 3) ? sec.colors : pal.colors;
    const env = {
      dt, t: state.time, sec, sp, params, bpm, beat, beatPhase, pulse, subPulse, groove,
      intensity, audio, audioBoost, trg, blackout, bo, realTime, contrast, secColors,
      colorsReady: secColors.map((c) => this._col(c)),
      energy: sec.energy != null ? sec.energy : 0.8,
      progress: state.sectionProgress != null ? state.sectionProgress : 0,
      theme: state.theme || '',
      gMul: groove === 'half' ? 0.55 : groove === 'double' ? 1.75 : 1.0,
      mBeat: beat, mPhase: beatPhase,
    };
    if (groove === 'swing') {
      const swung = Math.floor(beat) + (beatPhase < 2 / 3 ? beatPhase * 0.75 : 0.5 + (beatPhase - 2 / 3) * 1.5);
      env.mBeat = swung;
      env.mPhase = swung - Math.floor(swung);
    }

    // Scene lights / fog / background
    this.scene.background.copy(this.curPal.bg);
    this.scene.fog.color.copy(this.curPal.bg);
    this.scene.fog.density = lerp(this.scene.fog.density, params.fogDensity * (1 + 0.25 * (audio ? audio.level : 0)), 1 - Math.exp(-dt * 3));
    this.hemi.intensity = (0.95 + 0.22 * pulse) * bo;
    this.dirLight.intensity = 1.15 * bo;
    this.rimLight.intensity = 0.75 * bo;

    // flash / strobe calculation
    let flash = 0;
    if (!blackout) {
      const strobeDens = clamp(params.strobeDensity, 0.02, 1);
      const secStrobe = sp.strobe != null ? sp.strobe : 0;
      let sEnv = Math.pow(clamp(subPulse, 0, 1), 1.5) * (0.3 + 0.7 * secStrobe) * strobeDens;
      if (sec.type === 'build') {
        sEnv *= 0.25 + 0.75 * env.progress;
        if (env.progress > 0.7) {
          const h = hash2(Math.floor(beat * 4), 3.3);
          sEnv = Math.max(sEnv, h > 0.45 ? 0.75 * (0.3 + 0.7 * env.progress) : 0.05);
        }
      }
      sEnv *= 0.75 + 0.35 * (audio ? audio.level : 1);
      let trigEnv = 0;
      if (trg.strobe) {
        const s = Math.sin(realTime * Math.PI * 2 * 12);
        trigEnv = s > -0.1 ? 1 : 0.04;
      }
      let blinderEnv = trg.blinderAmount != null ? clamp(trg.blinderAmount, 0, 1) : trg.blinder ? 1 : 0;
      if (blinderEnv > 0) {
        blinderEnv = clamp(blinderEnv * (0.65 + 0.35 * Math.abs(Math.sin(realTime * 26))), 0, 1.2);
      }
      flash = clamp(Math.max(sEnv, trigEnv * (0.75 + 0.25 * strobeDens), blinderEnv), 0, 1.3);
    }
    this.flashValue = flash;
    this.strobeAmount = flash;
    this.renderer.toneMappingExposure = (0.92 + 0.24 * contrast) * (blackout ? 0.25 : 1) + flash * 0.22;

    this._updateFixtures(env);
    this._updateLasers(env);
    this._updateStrobes(env, flash);
    this._updateLED(env, dt);
    this._updatePenlights(env);
    this._updateExtras(env, dt);
    this._updateCamera(dt, state);
  }

  _computeBeamTarget(f, n, env) {
    const { t, sp, params, sec } = env;
    const beat = env.mBeat != null ? env.mBeat : env.beat;
    const pat = sp.beamPattern || 'sway';
    const speed = sp.beamSpeed || 1;
    const tt = t * speed * (env.gMul || 1);
    const idx = f.index;
    const floorY = this.rigInfo.stageTop;
    const W = params.spreadWidth * 0.42;
    let tx = 0, ty = floorY, tz = 8;
    switch (pat) {
      case 'sway': {
        tx = Math.sin(tt * 0.7 + idx * 0.55) * W + Math.sin(tt * 0.31 + idx) * 2.5;
        tz = 2.5 + Math.cos(tt * 0.45 + idx * 0.7) * 6.5;
        break;
      }
      case 'cross': {
        const side = idx % 2 ? 1 : -1;
        tx = -side * (3.5 + W * 0.82 * (0.5 + 0.5 * Math.sin(tt * 0.8 + idx * 0.9)));
        tz = 4 + 7 * (0.5 + 0.5 * Math.sin(tt * 0.6 + idx * 1.1));
        break;
      }
      case 'fan': {
        const spread = n === 1 ? 0 : (idx / (n - 1)) * 2 - 1;
        tx = spread * (W * 0.72 + 5 * Math.sin(tt * 0.5));
        tz = 3 + 8 * (0.5 + 0.5 * Math.cos(tt * 0.35 + idx * 0.2));
        break;
      }
      case 'chase': {
        const step = Math.floor(beat);
        const frac = beat - step;
        const tgt = (s) => [((hash2(idx * 17 + 5, s * 31 + 7) * 2 - 1) * W * 0.95), 3.5 + hash2(idx * 7 + 11, s * 13 + 3) * 8.5];
        const a = tgt(step - 1), b = tgt(step);
        const e = smooth(clamp(frac * 3.2, 0, 1));
        tx = lerp(a[0], b[0], e);
        tz = lerp(a[1], b[1], e);
        break;
      }
      case 'chaos': {
        const step = Math.floor(beat * 2);
        const frac = beat * 2 - step;
        const tgt = (s) => [((hash2(idx * 23 + 3, s * 41 + 9) * 2 - 1) * W * 1.05), 2.5 + hash2(idx * 11 + 13, s * 19 + 5) * 10.5];
        const a = tgt(step - 1), b = tgt(step);
        const e = smooth(clamp(frac * 3.6, 0, 1));
        tx = lerp(a[0], b[0], e);
        tz = lerp(a[1], b[1], e);
        break;
      }
      case 'pulse': {
        const out = 0.5 + 0.5 * Math.sin(tt * 0.6 + idx * 0.9);
        tx = Math.sin(idx * 1.7 + 0.8) * W * 0.9 * (0.35 + 0.65 * out);
        tz = 3 + 7 * out;
        break;
      }
      case 'sky':
      default: {
        tx = Math.sin(tt * 0.5 + idx * 0.8) * (params.spreadWidth * 0.8);
        ty = 15 + Math.sin(tt * 0.4 + idx) * 4;
        tz = 11 + Math.cos(tt * 0.3 + idx * 0.5) * 6;
        break;
      }
    }
    return [tx, ty, tz];
  }

  _updateFixtures(env) {
    const THREE = this.THREE;
    const { dt, t, sec, sp, params, beat, pulse, subPulse, intensity, audio, audioBoost, bo, contrast, colorsReady, energy, progress, gMul } = env;
    const beam = this.rigInfo.beam;
    const n = this.fixtures.length;
    const kCol = 1 - Math.exp(-dt * 6);
    const pools = this.floorUniforms ? this.floorUniforms.uPools.value : null;
    const poolCols = this.floorUniforms ? this.floorUniforms.uPoolCols.value : null;
    const top = this.rigInfo.stageTop;
    const isTheater = this.stageId === 'theater';
    const isCyber = this.stageId === 'cyber';
    const brightBase = (sp.brightness != null ? sp.brightness : 0.75) * intensity * (0.82 + 0.18 * contrast) * audioBoost * bo;
    // pattern-level breathing
    const patBreath = 0.86 + 0.14 * Math.sin(t * 3.1 + 1.2);

    for (let i = 0; i < n; i++) {
      const f = this.fixtures[i];
      // color
      const targetCol = colorsReady[(i + (sec.index || 0)) % colorsReady.length];
      f.color.lerp(targetCol, kCol);
      // target & direction
      const [tx, ty, tz] = this._computeBeamTarget(f, n, env);
      this._v1.set(tx, ty, tz);
      this._v2.copy(this._v1).sub(f.pos);
      const dist = this._v2.length() || 1;
      this._v2.multiplyScalar(1 / dist);
      f.dir.copy(this._v2);
      const dir = f.dir;

      // cone transforms
      const L = beam.length;
      this._q1.setFromUnitVectors(this._down, dir);
      const flicker = 0.88 + 0.12 * Math.sin(t * 7 + f.phase);
      // fade dim fixtures in intro/outro for depth? keep all visible but reduce on low energy
      const energyScale = 0.55 + 0.45 * clamp(energy, 0, 1);
      const pulseBoost = 0.86 + 0.22 * pulse;
      const outerOp = (isTheater ? 0.15 : 0.165) * beam.outerOp * brightBase * flicker * patBreath * energyScale * pulseBoost;
      const coreOp = (isTheater ? 0.34 : 0.54) * beam.coreOp * brightBase * flicker * patBreath * pulseBoost;
      const rScale = isTheater ? (1.0 + 0.15 * Math.sin(t * 0.5 + i)) : 1.0;

      f.outer.quaternion.copy(this._q1);
      f.outer.position.copy(f.pos);
      f.outer.scale.set(beam.outerR * rScale, L, beam.outerR * rScale);
      f.outerMat.uniforms.uColor.value.copy(f.color);
      f.outerMat.uniforms.uOpacity.value = outerOp;

      f.inner.quaternion.copy(this._q1);
      f.inner.position.copy(f.pos);
      f.inner.scale.set(beam.coreR, L * 0.96, beam.coreR);
      f.innerMat.uniforms.uColor.value.copy(f.color);
      f.innerMat.uniforms.uOpacity.value = coreOp;

      // lens + halo
      f.lensMat.color.copy(f.color).multiplyScalar((0.9 + 0.5 * pulse) * clamp(brightBase + 0.2, 0, 1.6));
      f.glowMat.color.copy(f.color);
      f.glowMat.opacity = clamp((0.55 + 0.35 * pulse) * clamp(brightBase, 0.15, 1.2), 0, 1);
      const gs = (isTheater ? 3.0 : 2.3) * (0.9 + 0.25 * pulse + (f.index % 2) * 0.05);
      f.glow.scale.set(gs, gs, 1);

      // floor pool intersection
      let hitValid = false;
      if (dir.y < -0.06) {
        const tHit = (top - f.pos.y) / dir.y;
        if (tHit > 0) {
          const hx = f.pos.x + dir.x * tHit;
          const hz = f.pos.z + dir.z * tHit;
          if (Math.abs(hx) < this.rigInfo.stageW / 2 - 0.3 && hz > -9.5 && hz < 8.7) {
            f.hit.set(hx, hz);
            hitValid = true;
          }
        }
      }
      f.hitValid = hitValid;
      if (pools && i < 16) {
        if (hitValid) {
          const pr = isTheater ? 3.2 : 2.4;
          pools[i].set(f.hit.x, f.hit.y, (isTheater ? 0.55 : 0.7) * brightBase * (0.65 + 0.35 * pulse) * energyScale, pr);
          poolCols[i].copy(f.color);
        } else {
          pools[i].w = 1;
          pools[i].z = 0;
        }
      }
    }
    if (pools) {
      for (let i = n; i < 16; i++) pools[i].set(0, 0, 0, 1);
    }
    // floor glow uniform
    if (this.floorUniforms) {
      this.floorUniforms.uTime.value = t;
      this.floorUniforms.uGlow.value.copy(this.curPal.colors[0]);
      this.floorUniforms.uGrid.value.copy(isCyber ? this.curPal.colors[0] : this._col(this.floorShade === 'theater' ? '#b08948' : this.stageId === 'festival' ? '#5666b8' : '#4050a0'));
    }
  }

  _updateLasers(env) {
    const THREE = this.THREE;
    const { t, sp, params, pulse, intensity, audio, audioBoost, bo, trg, realTime, colorsReady, blackout, beat } = env;
    if (!this.lasers.length) {
      this.laserAmount = 0;
      return;
    }
    let amt = (sp.laser != null ? sp.laser : 0) * (0.55 + 0.45 * pulse) * clamp(intensity, 0.3, 1.4) * audioBoost;
    const trigLaser = !!trg.laser;
    if (trigLaser) amt = 1;
    if (this.stageId === 'theater' && !trigLaser) amt *= 0.42;
    if (blackout) amt = 0;
    amt = clamp(amt, 0, 1);
    this.laserAmount = amt;
    const speedMul = 0.62 + 0.45 * (sp.beamSpeed || 1) * (0.85 + 0.15 * pulse) * (trigLaser ? 1.35 : 1);
    const c = this.curPal.colors;
    const tmpCol = this._tmpColor;

    for (let ei = 0; ei < this.lasers.length; ei++) {
      const em = this.lasers[ei];
      if (amt <= 0.015) {
        em.lines.visible = false;
        em.glowMat.opacity = 0;
        continue;
      }
      em.lines.visible = true;
      em.mat.opacity = clamp(amt * 1.15, 0, 1);
      em.glowMat.opacity = clamp(amt * 0.6, 0, 1);
      em.glowMat.color.copy(c[ei % 4]);
      const pos = em.posAttr.array;
      const col = em.colAttr.array;
      const N = em.rays;
      const kind = em.kind;
      const tt = t * speedMul * (env.gMul || 1);
      const ox = em.origin.x, oy = em.origin.y, oz = em.origin.z;

      for (let j = 0; j < N; j++) {
        const u = N === 1 ? 0.5 : j / (N - 1);
        const off = u * 2 - 1;
        let dx, dy, dz, len;
        if (kind === 'geo') {
          // rotating vertical fans forming geometric bow-tie / diamond shapes
          const alpha = off * 1.15 + 0.15 * Math.sin(tt * 1.3 + j * 0.4);
          const phi = tt * 0.55 * (em.side || 1) + ei * 0.9 + 0.4 * Math.sin(tt * 0.31 + j * 0.3);
          const d0x = Math.sin(phi) * (em.side || 1), d0z = Math.cos(phi) + 0.35;
          dx = Math.cos(alpha) * d0x;
          dy = Math.sin(alpha) + 0.05;
          dz = Math.cos(alpha) * d0z;
          len = 46;
        } else if (kind === 'crisscross') {
          const yawC = -(em.side || 1) * (0.55 + 0.2 * Math.sin(tt * 0.4 + ei * 1.7));
          const yaw = yawC + off * (0.5 + 0.22 * Math.sin(tt * 0.7 + ei)) + 0.15 * Math.sin(tt * 1.1 + j);
          const elC = 0.1 + 0.2 * Math.sin(tt * 0.5 + ei * 2.1);
          const el = elC + off * 0.16 + 0.06 * Math.sin(tt * 0.9 + j * 0.9);
          dx = Math.sin(yaw) * Math.cos(el);
          dy = Math.sin(el) + 0.02;
          dz = Math.cos(yaw) * Math.cos(el);
          len = 24;
        } else if (kind === 'soft') {
          const yawC = -(em.side || 1) * (0.25 + 0.1 * Math.sin(tt * 0.35 + ei * 1.3));
          const yaw = yawC + off * (0.4 + 0.12 * Math.sin(tt * 0.4 + ei));
          const el = 0.12 + off * 0.12 + 0.05 * Math.sin(tt * 0.6 + j * 0.8);
          dx = Math.sin(yaw) * Math.cos(el);
          dy = Math.sin(el) + 0.02;
          dz = Math.cos(yaw) * Math.cos(el);
          len = 26;
        } else {
          // fan / fanlong: big fans sweeping over the crowd into the night sky
          const long = kind === 'fanlong';
          const yawC = -(em.side || 0) * (0.45 + 0.22 * Math.sin(tt * 0.3 + ei * 1.7)) + (em.side === 0 ? 0.15 * Math.sin(tt * 0.5) : 0);
          const span = long ? 0.68 : 0.58;
          const yaw = yawC + off * (span + 0.2 * Math.sin(tt * 0.5 + ei)) + 0.1 * Math.sin(tt * 0.9 + j);
          const elC = long ? 0.2 : 0.09 + 0.14 * Math.sin(tt * 0.4 + ei * 2.1);
          const el = elC + off * (long ? 0.2 : 0.12) + 0.07 * Math.sin(tt * 0.8 + j * 0.9);
          dx = Math.sin(yaw) * Math.cos(el);
          dy = Math.sin(el) + 0.015;
          dz = Math.cos(yaw) * Math.cos(el);
          len = long ? 74 : 40;
        }
        const inv = 1 / (Math.hypot(dx, dy, dz) || 1);
        dx *= inv; dy *= inv; dz *= inv;
        const k6 = j * 6;
        pos[k6] = ox; pos[k6 + 1] = oy; pos[k6 + 2] = oz;
        pos[k6 + 3] = ox + dx * len; pos[k6 + 4] = oy + dy * len; pos[k6 + 5] = oz + dz * len;
        const ci = (((Math.floor(j / 2) + ei + Math.floor(beat * 0.5)) % 4) + 4) % 4;
        tmpCol.copy(c[ci]);
        const bri = 1.65;
        col[k6] = tmpCol.r * bri; col[k6 + 1] = tmpCol.g * bri; col[k6 + 2] = tmpCol.b * bri;
        col[k6 + 3] = tmpCol.r * 0.4; col[k6 + 4] = tmpCol.g * 0.4; col[k6 + 5] = tmpCol.b * 0.4;
      }
      em.posAttr.needsUpdate = true;
      em.colAttr.needsUpdate = true;
    }
  }

  _updateStrobes(env, flash) {
    const { pulse, audio, energy } = env;
    const f = clamp(flash, 0, 1.3);
    const basePulse = 0.25 + 0.75 * Math.pow(clamp(pulse, 0, 1), 2);
    for (let i = 0; i < this.strobeSprites.length; i++) {
      const s = this.strobeSprites[i];
      const op = clamp(f * (0.75 + 0.25 * basePulse), 0, 1);
      s.mat.opacity = op;
      const sc = s.baseScale + f * 4.2 + (audio ? audio.level * 0.5 : 0);
      s.sprite.scale.set(sc, sc, 1);
    }
  }

  // ============================================================ LED drawing
  _updateLED(env, dt) {
    const THREE = this.THREE;
    const { t, sp, pulse, audio, intensity } = env;
    // halo & accents
    if (this.screenHalo) {
      this.screenHalo.material.color.copy(this.curPal.colors[0]);
      this.screenHalo.material.opacity = (0.13 + 0.1 * pulse + (audio ? audio.level * 0.07 : 0)) * env.bo;
    }
    for (const a of this.ledAccents) {
      a.mat.color.copy(this.curPal.colors[a.colorIdx % 6]);
      a.mat.opacity = clamp(a.opBase * (a.pulse ? 0.65 + 0.35 * pulse : 1) * (0.6 + 0.4 * clamp(intensity, 0.3, 1.4)), 0, 1) * env.bo;
    }
    for (const spn of this.ledSpinners) {
      spn.mesh.rotation.z = spn.phase + t * spn.speed;
      spn.mesh.material.opacity = clamp(0.55 + 0.45 * pulse, 0, 1) * env.bo;
    }
    for (const f of this.floating) {
      f.mesh.position.y = f.baseY + Math.sin(t * 0.9 + f.phase) * f.amp;
    }
    // LED material brightness (blackout)
    for (const m of this.ledMats) m.color.setScalar(env.blackout ? 0.015 : 1);
    // redraw canvas
    if (t !== this._lastLedTime || this._lastLedDraw < 0) {
      const now = performance.now() / 1000;
      if (this._lastLedDraw < 0 || now - this._lastLedDraw >= this.ledInterval || Math.abs(t - this._lastLedTime) > 0.12) {
        this._lastLedTime = t;
        this._lastLedDraw = now;
        this._drawLED(env);
        this.ledTexture.needsUpdate = true;
      }
    }
  }

  _drawLED(env) {
    const THREE = this.THREE;
    const ctx = this.ledCtx;
    const W = this.ledW, H = this.ledH;
    const { t, sp, pulse, audio, sec, bpm, energy, progress } = env;
    const compact = this.ledCompact;
    const safeW = this.ledSafeWidth || 700;
    const mode = sp.led || 'title';
    const cols = this.curPal.colors.map((c) => '#' + c.getHexString());
    const bgStyle = '#' + this.curPal.bg.getHexString();
    const K = 1 - Math.exp(-0.008 * 1); // noop

    // 1. background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#020308');
    bgGrad.addColorStop(0.5, '#05040f');
    bgGrad.addColorStop(1, '#03030a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);
    const tint = ctx.createRadialGradient(W / 2, H * 0.46, 10, W / 2, H * 0.46, W * 0.8);
    tint.addColorStop(0, cols[0] + '66');
    tint.addColorStop(0.55, cols[1] + '22');
    tint.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.55 + 0.25 * pulse;
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;

    // 2. grid (perspective-ish scrolling)
    const gridAlpha = (mode === 'grid' ? 0.19 : 0.085) + 0.03 * energy;
    ctx.lineWidth = 1;
    ctx.strokeStyle = cols[0];
    ctx.globalAlpha = gridAlpha;
    ctx.beginPath();
    const gs = 48;
    const offX = (t * 14) % gs, offY = (t * 9) % gs;
    for (let x = -offX; x < W; x += gs) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = -offY + (H * 0.15); y < H; y += gs * 0.72) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 3. expanding rings
    const cx = W / 2, cy = H * 0.46;
    const ringSpeed = (mode === 'rings' ? 95 : 55) * (0.6 + 0.6 * energy);
    for (let i = 0; i < 4; i++) {
      const r = ((t * ringSpeed + i * 105) % 420) + 8;
      const a = (1 - r / 440) * (mode === 'rings' ? 0.55 : 0.32);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = cols[i % 4];
      ctx.globalAlpha = clamp(a * (0.7 + 0.4 * pulse), 0, 1);
      ctx.lineWidth = mode === 'rings' ? 3.5 : 2;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 4. waveforms
    const waveAmp = H * (mode === 'wave' ? 0.2 : 0.125) * (0.35 + 0.65 * energy) * (1 + (audio ? audio.level * 0.5 : 0));
    for (let l = 0; l < 3; l++) {
      ctx.beginPath();
      const speed = (1.6 + l * 0.55) * (0.55 + 0.75 * energy);
      for (let x = 0; x <= W; x += 14) {
        const px = (x / W) * 2 - 1;
        const envX = 1 - Math.abs(px) * 0.55;
        let y = H * 0.5 + Math.sin(x * (0.017 + l * 0.006) + t * speed + l * 2.1) * waveAmp * envX
          * Math.sin(x * 0.0055 + t * 0.65 + l * 1.3);
        if (audio) y += (audio[['low', 'mid', 'high'][l]] || 0) * Math.sin(x * 0.05 + t * 9 + l) * waveAmp * 0.35;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = cols[(l + 1) % 4];
      ctx.globalAlpha = 0.42 + 0.15 * l;
      ctx.lineWidth = l === 1 ? 3 : 2;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 5. spectrum bars along bottom
    const bars = compact ? 24 : 52;
    const areaW = compact ? Math.min(342, safeW + 30) : W - 90;
    const bx0 = (W - areaW) / 2;
    const baseY = H - 22;
    const maxH = H * (compact ? 0.2 : 0.3);
    const bw = areaW / bars;
    for (let i = 0; i < bars; i++) {
      const u = i / (bars - 1);
      let v = 0.24 + 0.76 * energy;
      const osc = 0.38 + 0.62 * Math.abs(Math.sin(t * (2.6 + energy * 2.2) + i * 0.73) * Math.sin(t * 1.27 + i * 0.29));
      v *= osc;
      if (audio) {
        const band = u < 0.33 ? audio.low : u < 0.66 ? audio.mid : audio.high;
        v = lerp(v, clamp(band, 0, 1.1), 0.72);
      }
      v = clamp(v * (0.85 + 0.35 * pulse), 0.03, 1.1);
      const h = Math.max(2, v * maxH);
      const x = bx0 + i * bw;
      const ci = Math.min(4, Math.floor(u * 5));
      ctx.fillStyle = cols[ci];
      ctx.globalAlpha = 0.8;
      ctx.fillRect(x + bw * 0.14, baseY - h, bw * 0.72, h);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + bw * 0.14, baseY - h, bw * 0.72, 2);
    }
    ctx.globalAlpha = 1;

    // 6. Text
    const family = '"Arial Black", Impact, "Helvetica Neue", Arial, "Hiragino Sans", "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const themeFull = String(env.theme || '').replace(/\s+/g, ' ').trim();
    const themeTxt = themeFull.length > 28 ? themeFull.slice(0, 27) + '…' : themeFull;
    const bigTxt = String(sec.label || 'LIVE');
    const subTxt = `${sec.jp || ''}  ·  ${bpm} BPM`;

    // theme small (top)
    const themeY = compact ? 56 : 46;
    fitFont(ctx, themeTxt, safeW, compact ? 20 : 25, 700, family);
    ctx.fillStyle = 'rgba(255,255,255,.78)';
    ctx.fillText(themeTxt, W / 2, themeY);

    // big label with glow
    ctx.save();
    const bigStart = compact ? 78 : 112;
    const bigSize = fitFont(ctx, bigTxt, safeW, bigStart, 900, family);
    const bigY = compact ? H * 0.44 : H * 0.45;
    ctx.font = `900 ${bigSize}px ${family}`;
    ctx.shadowColor = cols[0];
    ctx.shadowBlur = 22 + 18 * pulse;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(bigTxt, W / 2, bigY);
    ctx.restore();
    ctx.save();
    ctx.font = `900 ${bigSize}px ${family}`;
    ctx.strokeStyle = cols[1];
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.8;
    ctx.strokeText(bigTxt, W / 2, bigY);
    ctx.restore();

    // sub label
    fitFont(ctx, subTxt, safeW, compact ? 18 : 24, 700, family);
    ctx.fillStyle = cols[2];
    ctx.fillText(subTxt, W / 2, bigY + bigSize * 0.58 + (compact ? 6 : 10));

    // progress line
    ctx.fillStyle = cols[0];
    ctx.globalAlpha = 0.75;
    ctx.fillRect(0, H - 5, W * clamp(progress, 0, 1), 3);
    ctx.globalAlpha = 1;

    // 7. scanlines
    ctx.fillStyle = 'rgba(0,0,0,.12)';
    for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1.4);

    // 8. outside section flash tint
    if (this.flashValue > 0.35) {
      ctx.fillStyle = `rgba(255,255,255,${(this.flashValue * 0.12).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ============================================================ penlights
  _updatePenlights(env) {
    const THREE = this.THREE;
    const mesh = this.penMesh;
    if (!mesh) return;
    const { dt, t, sp, params, beat, pulse, intensity, audio, bo, colorsReady, energy, progress } = env;
    const mBeat = env.mBeat, mPhase = env.mPhase;
    const data = this.penData;
    const n = colorsReady.length;
    const mode = sp.penlight || 'wave';
    const camPos = this.camera.position;
    const dummy = this._dummy;
    const col = this._tmpColor;
    const ampBase = params.penlightAmp || 0.5;
    const intensityFactor = clamp(intensity, 0.3, 1.4);
    const audioW = audio ? 0.85 + audio.level * 0.35 : 1;
    const beatFreq = t * 0;
    // wave: one sway per 2 beats
    const waveSpeed = grooveWaveSpeed(env);
    const jumpMode = mode === 'jump';
    const swingMode = mode === 'swing';
    const fadeMode = mode === 'fade';
    const heartMode = mode === 'heart';

    for (let i = 0; i < data.length; i++) {
      const p = data[i];
      const wavePhase = mBeat * waveSpeed + p.phase * 0.35 + p.x * 0.16;
      let wave = Math.sin(wavePhase);
      let bounce = 0;
      if (jumpMode) {
        bounce = Math.pow(Math.max(0, Math.sin(mPhase * Math.PI)), 1.6) * (1.05 + 0.45 * energy) * (0.55 + 0.45 * ampBase * 1.4);
      }
      let amp = ampBase * (0.52 + 0.28 * energy);
      if (swingMode) amp *= 1.15;
      if (fadeMode) amp *= Math.max(0.15, 1 - progress * 0.7);
      if (heartMode) amp *= 0.6;
      const swayX = Math.sin(beat * waveSpeed * 0.5 + p.phase) * (swingMode ? 0.34 : 0.1) * (0.4 + ampBase);
      let y = p.baseY + wave * amp * (fadeMode ? 0.5 : 0.75) + bounce + Math.abs(swayX) * 0.2;
      const tilt = Math.sin(wavePhase + 0.5) * (swingMode ? 0.38 : 0.18) + p.tiltSeed * 0.05;
      const x = p.x + swayX;
      const rotY = Math.atan2(camPos.x - x, camPos.z - p.z);

      dummy.position.set(x, y, p.z);
      dummy.rotation.set(0, rotY, tilt);
      const s = p.scale * (this.stageId === 'festival' ? 1.12 : this.stageId === 'club' ? 0.95 : 1);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // color
      let ci;
      if (jumpMode) ci = (p.group + Math.floor(mBeat * 2)) % n;
      else if (heartMode) ci = (p.x < 0 ? 0 : 1 + (Math.floor(Math.abs(p.x) / 5) % 2)) % n;
      else ci = (p.group + Math.floor(mBeat * 0.5)) % n;
      const src = colorsReady[((ci % n) + n) % n];
      let br;
      if (jumpMode) br = 0.72 + 0.38 * energy + 0.25 * pulse;
      else if (fadeMode) br = (0.4 + 0.3 * (1 - progress)) * (0.7 + 0.3 * pulse);
      else br = 0.58 + 0.26 * energy + 0.22 * pulse;
      if (swingMode) br *= 0.92;
      if (heartMode) br *= 0.78;
      br *= (0.82 + 0.3 * amplitude01(ampBase)) * audioW * (this.stageId === 'theater' ? 0.72 : 1) * bo * (0.75 + 0.35 * intensityFactor);
      col.copy(src).multiplyScalar(br);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  // ============================================================ extras (pendants / ornaments / smoke / dust)
  _updateExtras(env, dt) {
    const THREE = this.THREE;
    const { t, pulse, audio, energy, bo, intensity, beat, realTime, blackout } = env;
    // theater pendants
    for (const pd of this.pendants) {
      if (pd.orb) {
        const y = pd.baseY + Math.sin(t * pd.speed + pd.phase) * 0.14;
        pd.orb.position.y = y;
        pd.halo.position.y = y;
        if (!pd.orbMat) pd.orbMat = pd.orb.material;
        const glow = (0.55 + 0.25 * pulse + 0.15 * energy) * bo;
        pd.haloMat.opacity = clamp(glow * 0.62, 0, 1);
        const sc = 2.9 + pulse * 0.5 + (audio ? audio.level * 0.8 : 0);
        pd.halo.scale.set(sc, sc, 1);
        pd.orbMat.color.setRGB(1, 0.86, 0.68).multiplyScalar(clamp(0.75 + 0.4 * pulse, 0, 1.2) * (blackout ? 0.06 : 1));
      } else if (pd.footlight) {
        pd.haloMat.opacity = clamp((0.26 + 0.18 * pulse) * bo, 0, 1);
      }
    }
    // cyber ornaments
    for (const o of this.ornaments) {
      o.mesh.rotation.y = t * o.speed + 0.4;
      o.mesh.rotation.x = t * o.speed * 0.62;
      o.mesh.position.y = o.baseY + Math.sin(t * 0.7 + o.baseY) * 0.35;
      o.mat.color.copy(this.curPal.colors[o.colorIdx % 6]);
      o.mat.opacity = clamp((0.55 + 0.4 * pulse) * bo, 0, 1);
    }
    // festival smoke
    for (const sm of this.smokeSprites) {
      sm.sprite.position.x = sm.baseX + Math.sin(t * 0.12 + sm.phase) * sm.drift;
      sm.mat.color.copy(this.curPal.colors[Math.round(sm.baseX) % 6 < 0 ? 0 : Math.abs(Math.round(sm.baseX)) % 4]);
      sm.mat.opacity = clamp((0.05 + 0.04 * pulse + (audio ? audio.level * 0.04 : 0)) * bo * (0.6 + 0.4 * intensity), 0, 1);
    }
    // dust
    if (this.dust) {
      this.dust.rotation.y = t * 0.012;
      this.dust.material.opacity = clamp((0.3 + 0.12 * pulse + (audio ? audio.level * 0.1 : 0)) * bo, 0, 1);
      this.dust.material.color.copy(this.curPal.colors[2 % 6]).lerp(this._tmpColor2.setRGB(1, 1, 1), 0.55);
    }
  }

  // ============================================================ camera
  _cameraPresetPos(mode, t, outPos, outTarget) {
    const C = this.rigInfo.cam;
    const aspect = this.aspect || 1.6;
    const k = aspect < 0.9 ? Math.min(1.95, Math.sqrt(0.95 / aspect)) : 1;
    const fovAdd = aspect < 0.65 ? 12 : aspect < 0.95 ? 5 : 0;
    const nx = Math.sin(t * 0.21) * 0.35, ny = Math.sin(t * 0.17 + 1) * 0.18;
    let fov = C.fov;
    switch (mode) {
      case 'front': {
        const y = C.height * 0.26 + 0.9;
        const z = C.frontZ + (k - 1) * 4.5;
        outPos.set(Math.sin(t * 0.33) * 1.8 + nx, y, z + Math.sin(t * 0.27) * 0.5);
        outTarget.set(0, C.targetY + 1.0 + ny, -4.5);
        fov = C.fov + 5 + fovAdd;
        break;
      }
      case 'crane': {
        outPos.set(
          Math.sin(t * 0.26) * C.dist * 0.42 * (0.9 + 0.1 * k) + nx,
          C.height * 1.85 + (k - 1) * 1.6 + Math.sin(t * 0.2) * 0.8,
          C.dist * 0.78 * (k * 0.85 + 0.15) + ny
        );
        outTarget.set(Math.sin(t * 0.16) * 1.5, C.targetY, -2.2);
        fov = C.fov - 4 + fovAdd;
        break;
      }
      case 'orbit': {
        const ang = Math.sin(t * 0.17) * 0.85;
        const R = C.dist * 0.96 * k;
        outPos.set(
          Math.sin(ang) * R + nx,
          C.height * 1.28 + Math.sin(t * 0.33) * 1.5 + (k - 1) * 1.2,
          Math.cos(ang) * R + 2 + ny
        );
        outTarget.set(0, C.targetY, -2.2);
        fov = C.fov + fovAdd - 1;
        break;
      }
      case 'arena':
      default: {
        outPos.set(
          Math.sin(t * 0.1) * 2.2 + nx,
          C.height * (1 + (k - 1) * 0.42) + Math.sin(t * 0.23) * 0.25,
          C.dist * k + Math.sin(t * 0.13) * 1.2
        );
        outTarget.set(0, C.targetY + ny, -1.5);
        fov = C.fov + fovAdd;
        break;
      }
    }
    return fov;
  }

  _pickAutoPreset(state) {
    const sec = state.section || {};
    const p = sec.params || {};
    const base = ['arena', 'front', 'crane', 'orbit'].includes(p.camera) ? p.camera : 'arena';
    const elapsed = Math.max(0, state.sectionElapsed != null ? state.sectionElapsed : (state.time || 0) - (sec.start || 0));
    const barSec = (60 / (state.bpm || 120)) * 4;
    const energy = sec.energy != null ? sec.energy : 0.6;
    if (energy >= 0.8) {
      const seq = [base, 'front', 'crane', 'orbit', 'arena', 'front'];
      return seq[Math.floor(elapsed / (barSec * 4)) % seq.length];
    }
    if (energy >= 0.65) {
      const prog = state.sectionProgress || 0;
      return prog > 0.55 ? 'crane' : prog > 0.25 ? 'arena' : base;
    }
    return base;
  }

  _updateCamera(dt, state) {
    const mode = state.cameraMode || 'auto';
    const preset = mode === 'auto' ? this._pickAutoPreset(state) : mode;
    this.effectiveCamera = preset;
    this.autoCamPreset = preset;
    const fov = this._cameraPresetPos(preset, this.time, this._desPos, this._desTarget);
    if (!this._camInit) {
      this._camInit = true;
      this._curPos.copy(this._desPos);
      this._curTarget.copy(this._desTarget);
      this._curFov = fov;
    } else {
      const speed = mode === 'auto' ? 2.3 : 3.4;
      const k = 1 - Math.exp(-dt * speed);
      this._curPos.lerp(this._desPos, k);
      this._curTarget.lerp(this._desTarget, k);
      this._curFov = lerp(this._curFov, fov, k);
    }
    this.camera.position.copy(this._curPos);
    this.camera.lookAt(this._curTarget);
    if (state.viewYaw) this.camera.rotateY(state.viewYaw);
    if (Math.abs(this.camera.fov - this._curFov) > 0.01) {
      this.camera.fov = this._curFov;
      this.camera.updateProjectionMatrix();
    }
  }

  // ============================================================ resize & render
  resize(w, h) {
    const rw = Math.max(1, w), rh = Math.max(1, h);
    this.renderer.setSize(rw, rh, false);
    this.aspect = rw / rh;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}

// helper: wave speed multiplier from groove (beat already scaled in app; swing alters phase feel)
function grooveWaveSpeed(env) {
  return 1.0; // beat passed already groove-adjusted; wave uses beat directly
}
function amplitude01(a) {
  return clamp((a - 0.12) / (0.9 - 0.12), 0, 1);
}
