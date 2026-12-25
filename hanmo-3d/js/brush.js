// 3D 毛筆: bamboo shaft + brass ferrule + bristle tuft whose ink gradient, gloss,
// spread and bend react to ink load / water / pressure / velocity in real time.
import * as THREE from 'three';

const BRISTLE_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;

uniform float uInk;
uniform float uWet;
uniform float uStain;
uniform float uTime;
uniform vec3 uLightDir;      // view space
uniform sampler2D uFiber;

void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vViewPos);
  vec3 L = normalize(uLightDir);

  // individual hairs running from root (v=1) to tip (v=0)
  float h1 = texture2D(uFiber, vec2(vUv.x * 5.0, vUv.y * 1.6)).r;
  float h2 = texture2D(uFiber, vec2(vUv.x * 11.0 + 0.3, vUv.y * 0.8)).b;
  float hair = h1 * 0.55 + h2 * 0.45;

  vec3 cleanHair = mix(vec3(0.62, 0.53, 0.38), vec3(0.32, 0.26, 0.17), uStain);
  cleanHair *= 0.72 + 0.5 * hair;
  vec3 inkCol = vec3(0.010, 0.010, 0.014);

  // ink climbs from the tip upward with load; wet adds a little soak
  float load = clamp(uInk * 1.22 + uWet * 0.10, 0.0, 1.0);
  float inkiness = load * mix(1.55, 0.72, vUv.y) + (hair - 0.5) * 0.35 + uStain * 0.16;
  float coverage = smoothstep(0.30, 0.78, inkiness);
  vec3 col = mix(cleanHair, inkCol, coverage);

  float diff = 0.42 + 0.62 * max(dot(N, L), 0.0);
  col *= diff;

  // glossy wet ink sheen on the loaded tuft
  vec3 H = normalize(L + V);
  float gloss = pow(max(dot(N, H), 0.0), 42.0);
  float wetSpec = gloss * coverage * (0.35 + 0.65 * uWet) * 1.7;
  col += vec3(0.95, 0.95, 1.0) * wetSpec;
  // subtle rim light so the dark tuft reads against the desk
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5) * 0.12;
  col += vec3(0.55, 0.46, 0.36) * rim * (0.3 + 0.7 * (1.0 - coverage));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const BRISTLE_VERT = /* glsl */`
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;
void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

export class Brush {
  constructor({ bambooMap, fiberTex }) {
    this.group = new THREE.Group();
    this.group.name = 'brush';
    this.group.rotation.order = 'YXZ';

    // pivot at bristle base so bending / spreading swings the tuft
    this.pivot = new THREE.Group();
    this.pivot.position.set(0, 0.36, 0);
    this.group.add(this.pivot);

    const profile = [
      [0.0035, 0.0], [0.013, 0.022], [0.027, 0.065], [0.041, 0.125],
      [0.053, 0.205], [0.060, 0.275], [0.061, 0.33], [0.055, 0.36],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const bristleGeo = new THREE.LatheGeometry(profile, 28);
    this.bristleUniforms = {
      uInk: { value: 0.7 }, uWet: { value: 0.5 }, uStain: { value: 0.05 },
      uTime: { value: 0 }, uLightDir: { value: new THREE.Vector3(0.4, 0.8, 0.5) },
      uFiber: { value: fiberTex },
    };
    const bristleMat = new THREE.ShaderMaterial({
      vertexShader: BRISTLE_VERT, fragmentShader: BRISTLE_FRAG,
      uniforms: this.bristleUniforms, side: THREE.DoubleSide,
    });
    this.bristle = new THREE.Mesh(bristleGeo, bristleMat);
    this.bristle.position.y = -0.36;
    this.bristle.castShadow = true;
    this.bristle.frustumCulled = false;
    this.pivot.add(this.bristle);

    // brass ferrule
    const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.92, roughness: 0.28 });
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.061, 0.095, 24), ferruleMat);
    ferrule.position.y = 0.405; ferrule.castShadow = true;
    this.group.add(ferrule);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.051, 0.008, 8, 24), ferruleMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.455; this.group.add(ring);

    // bamboo handle
    const handleMat = new THREE.MeshStandardMaterial({ map: bambooMap, roughness: 0.52, metalness: 0.02 });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.047, 1.02, 24, 6), handleMat);
    handle.position.y = 0.96; handle.castShadow = true;
    this.group.add(handle);
    // a couple of subtle node ridges
    for (const y of [0.72, 1.12, 1.38]) {
      const n = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.0045, 6, 20), new THREE.MeshStandardMaterial({ color: 0x7c5a2c, roughness: 0.6 }));
      n.rotation.x = Math.PI / 2; n.position.y = y; this.group.add(n);
    }
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.036, 18, 12), ferruleMat);
    cap.position.y = 1.475; cap.scale.y = 0.6; this.group.add(cap);

    this.setLook(0.7, 0.5, 0.05);
    this.pose = { pressure: 0, speed: 0, vx: 0, vz: 0 };
  }

  setLook(ink, wet, stain) {
    this.bristleUniforms.uInk.value = ink;
    this.bristleUniforms.uWet.value = wet;
    this.bristleUniforms.uStain.value = stain;
  }

  setDeform(pressure, vx, vz, speed) {
    // press spreads & shortens the tuft; movement drags it behind
    const spread = 1 + 0.34 * pressure;
    this.pivot.scale.set(spread, 1 - 0.17 * pressure, spread);
    const lim = 0.55;
    const bx = Math.max(-lim, Math.min(lim, -vx * 0.10));
    const bz = Math.max(-lim, Math.min(lim, -vz * 0.10));
    this.pivot.rotation.x = bz;
    this.pivot.rotation.z = bx;
  }

  setLightDirView(v) { this.bristleUniforms.uLightDir.value.copy(v); }
}
