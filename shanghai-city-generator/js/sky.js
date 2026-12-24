// Sky dome, lighting rig and procedural Huangpu / Suzhou Creek water.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './rng.js';

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
}`;

const SKY_FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uNight;
uniform float uTime;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y * 1.1, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.46));
  // horizon haze
  col = mix(col, uHorizon, pow(1.0 - h, 6.0) * 0.55);
  // sun / moon disc + glow
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(s, 600.0) * 2.2 + pow(s, 24.0) * 0.28 + pow(s, 4.0) * 0.06);
  // night city glow along the horizon
  col += vec3(0.30, 0.15, 0.07) * uNight * exp(-h * 8.0) * 0.9;
  // stars
  float starVis = smoothstep(0.45, 0.95, uNight);
  if (starVis > 0.01 && d.y > 0.015) {
    vec2 uv = vec2(atan(d.z, d.x) * 1.9, asin(clamp(d.y, -1.0, 1.0)) * 1.9) * 60.0;
    vec2 id = floor(uv);
    float n = hash(id);
    vec2 f = fract(uv) - 0.5;
    float star = smoothstep(0.28, 0.0, length(f)) * step(0.975, n);
    float tw = 0.55 + 0.45 * sin(uTime * 1.8 + n * 90.0);
    col += vec3(0.82, 0.88, 1.0) * star * tw * starVis * smoothstep(0.02, 0.25, d.y) * 0.85;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const WATER_VERT = /* glsl */`
varying vec3 vWorld;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const WATER_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorld;
varying vec2 vUv;
uniform vec3 uZenith;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uNight;
uniform float uTime;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 p = vWorld.xz * 0.11;
  float w1 = noise(p + vec2(uTime * 0.26, uTime * 0.16));
  float w2 = noise(p * 2.15 - vec2(uTime * 0.34, uTime * 0.24));
  float w = w1 * 0.6 + w2 * 0.4;

  vec3 V = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.6);

  // far water is smoother (avoid noisy mottling at distance)
  float distFade = smoothstep(1500.0, 200.0, length(cameraPosition - vWorld));
  w = mix(0.5, w, 0.35 + 0.65 * distFade);

  vec3 col = mix(uDeep, uShallow, 0.30 + 0.45 * w);
  // reflected sky: zenith-heavy mix keeps dusk water blue-grey instead of muddy orange
  vec3 reflCol = mix(uHorizon, uZenith, 0.58);
  col = mix(col, reflCol, 0.10 + fres * 0.34 + 0.05 * w);
  // thin warm sunset sheen at grazing angles
  col = mix(col, uHorizon, fres * 0.16 * (1.0 - uNight * 0.5));

  // flow streaks along the river (vUv.y runs with the channel)
  float streak = noise(vec2(vUv.x * 22.0 + uTime * 0.2, vUv.y * 1.4 + uTime * 0.45));
  col += (streak - 0.5) * 0.07 * uShallow;

  // sun / moon glint
  vec3 N = normalize(vec3((w2 - 0.5) * 0.32, 1.0, (w1 - 0.5) * 0.32));
  vec3 R = reflect(-V, N);
  float spec = pow(max(dot(R, normalize(uSunDir)), 0.0), 90.0);
  col += uSunColor * spec * 0.85;

  // night: elongated light reflections (stretched along the river axis)
  float streakN = noise(vec2(vWorld.x * 0.10, vWorld.z * 0.025 + uTime * 0.12)) * 0.6
                + noise(vec2(vWorld.x * 0.34, vWorld.z * 0.07 - uTime * 0.18)) * 0.4;
  col += vec3(1.0, 0.68, 0.36) * smoothstep(0.60, 0.92, streakN) * uNight * 0.26 * (0.4 + w);
  // broad warm reflection band of the Lujiazui skyline on the bend
  float lujX = smoothstep(-140.0, 220.0, vWorld.x);
  float lujZ = smoothstep(-1420.0, -980.0, vWorld.z) * (1.0 - smoothstep(-520.0, -120.0, vWorld.z));
  float band = lujX * lujZ;
  col += vec3(1.0, 0.60, 0.26) * band * uNight * (0.12 + 0.50 * smoothstep(0.30, 0.85, streakN)) * (0.5 + 0.5 * w);

  gl_FragColor = vec4(col, 1.0);
}`;

const C = (hex) => new THREE.Color(hex);

// keyframes over sun elevation sin(e)
const STOPS = [
  { e: -1.00, zenith: C(0x060c1c), horizon: C(0x16243e), sun: C(0xa8bce8), sunInt: 1.0, hemiSky: C(0x42557e), hemiGround: C(0x30281a), hemiInt: 1.35, deep: C(0x0a1e34), shallow: C(0x21476a), night: 1 },
  { e: -0.16, zenith: C(0x081022), horizon: C(0x1c2c48), sun: C(0xb6c6ec), sunInt: 1.0, hemiSky: C(0x465a84), hemiGround: C(0x322a1c), hemiInt: 1.38, deep: C(0x0c2238), shallow: C(0x264c70), night: 1 },
  { e: -0.03, zenith: C(0x1e3168), horizon: C(0xe87a4a), sun: C(0xff8a52), sunInt: 1.4,  hemiSky: C(0x6a6f96), hemiGround: C(0x3a2a20), hemiInt: 0.95, deep: C(0x1a3554), shallow: C(0x5a5c74), night: 0.68 },
  { e:  0.10, zenith: C(0x2f5fa8), horizon: C(0xffb26b), sun: C(0xffb26b), sunInt: 2.2,  hemiSky: C(0x9aa6c4), hemiGround: C(0x5a4a3a), hemiInt: 0.95, deep: C(0x1a4468), shallow: C(0x3f7a9c), night: 0.22 },
  { e:  0.36, zenith: C(0x2a6cc2), horizon: C(0xb8d6f0), sun: C(0xfff2d4), sunInt: 2.7,  hemiSky: C(0xbcd6f0), hemiGround: C(0x6a6355), hemiInt: 1.05, deep: C(0x1f5f82), shallow: C(0x59a8c4), night: 0 },
  { e:  1.00, zenith: C(0x2565bd), horizon: C(0xbfdcf4), sun: C(0xfff6e2), sunInt: 2.9,  hemiSky: C(0xc4dcf4), hemiGround: C(0x6f6858), hemiInt: 1.1, deep: C(0x1e6185), shallow: C(0x5cb0cc), night: 0 }
];

const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function lerpColor(out, a, b, t) { out.copy(a).lerp(b, t); return out; }

export function computeAtmosphere(hour) {
  const dayT = (hour - 6) / 12;             // 0 at 06:00, 1 at 18:00
  const elev = Math.sin(dayT * Math.PI);    // -1..1
  const az = dayT * Math.PI;                // east → west
  const cosE = Math.sqrt(Math.max(0, 1 - elev * elev));
  const sunDir = new THREE.Vector3(Math.cos(az) * cosE, elev, 0.42 * cosE).normalize();

  let i = 0;
  while (i < STOPS.length - 2 && elev > STOPS[i + 1].e) i++;
  const a = STOPS[i], b = STOPS[i + 1];
  const t = clamp((elev - a.e) / (b.e - a.e), 0, 1);
  const tt = t * t * (3 - 2 * t);

  const out = {
    elev,
    sunDir,
    lightDir: sunDir.clone(),
    zenith: new THREE.Color(), horizon: new THREE.Color(), sunColor: new THREE.Color(),
    hemiSky: new THREE.Color(), hemiGround: new THREE.Color(),
    deep: new THREE.Color(), shallow: new THREE.Color(),
    sunInt: lerp(a.sunInt, b.sunInt, tt),
    hemiInt: lerp(a.hemiInt, b.hemiInt, tt),
    night: lerp(a.night, b.night, tt)
  };
  lerpColor(out.zenith, a.zenith, b.zenith, tt);
  lerpColor(out.horizon, a.horizon, b.horizon, tt);
  lerpColor(out.sunColor, a.sun, b.sun, tt);
  lerpColor(out.hemiSky, a.hemiSky, b.hemiSky, tt);
  lerpColor(out.hemiGround, a.hemiGround, b.hemiGround, tt);
  lerpColor(out.deep, a.deep, b.deep, tt);
  lerpColor(out.shallow, a.shallow, b.shallow, tt);
  if (elev < 0) out.lightDir = sunDir.clone().negate();
  return out;
}

function waterRibbon(samples, halfFn, y) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const nx = -s.tz, nz = s.tx;
    const hw = halfFn(s);
    pos.push(s.x + nx * hw, y, s.z + nz * hw, s.x - nx * hw, y, s.z - nz * hw);
    uv.push(0, i / 6, 1, i / 6);
    if (i < samples.length - 1) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createEnvironment(scene, { riverSamples, creekSamples }) {
  // ---------- sky dome ----------
  const skyUniforms = {
    uZenith: { value: new THREE.Color(0x2a6cc2) },
    uHorizon: { value: new THREE.Color(0xb8d6f0) },
    uSunColor: { value: new THREE.Color(0xfff2d4) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uNight: { value: 0 },
    uTime: { value: 0 }
  };
  const skyMaterial = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
    uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(12000, 48, 24), skyMaterial);
  sky.frustumCulled = false;
  scene.add(sky);

  // ---------- water ----------
  const waterUniforms = {
    uZenith: { value: new THREE.Color(0x2a6cc2) },
    uDeep: { value: new THREE.Color(0x1b4a66) },
    uShallow: { value: new THREE.Color(0x3f86a2) },
    uHorizon: { value: new THREE.Color(0xb8d6f0) },
    uSunColor: { value: new THREE.Color(0xfff2d4) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uNight: { value: 0 },
    uTime: { value: 0 }
  };
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, uniforms: waterUniforms, fog: false, side: THREE.DoubleSide
  });
  const river = new THREE.Mesh(waterRibbon(riverSamples, s => s.half + 16, 0.55), waterMat);
  river.name = 'huangpu';
  river.renderOrder = 1;
  scene.add(river);
  const creek = new THREE.Mesh(waterRibbon(creekSamples, () => 42, 0.5), waterMat);
  creek.name = 'suzhou-creek';
  creek.renderOrder = 1;
  scene.add(creek);

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight(0xbcd6f0, 0x6a6355, 1.05);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d4, 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -1500; sc.right = 1500; sc.top = 1500; sc.bottom = -1500;
  sc.near = 100; sc.far = 5200;
  sc.updateProjectionMatrix();
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 1.6;
  scene.add(sun);
  scene.add(sun.target);
  const ambient = new THREE.AmbientLight(0xffffff, 0.12);
  scene.add(ambient);

  scene.fog = new THREE.Fog(0xb8d6f0, 2400, 9500);

  function apply(atmo, elapsed) {
    skyUniforms.uZenith.value.copy(atmo.zenith);
    skyUniforms.uHorizon.value.copy(atmo.horizon);
    skyUniforms.uSunColor.value.copy(atmo.sunColor);
    skyUniforms.uSunDir.value.copy(atmo.sunDir);
    skyUniforms.uNight.value = atmo.night;
    skyUniforms.uTime.value = elapsed;

    waterUniforms.uZenith.value.copy(atmo.zenith);
    waterUniforms.uDeep.value.copy(atmo.deep);
    waterUniforms.uShallow.value.copy(atmo.shallow);
    waterUniforms.uHorizon.value.copy(atmo.horizon);
    waterUniforms.uSunColor.value.copy(atmo.sunColor);
    waterUniforms.uSunDir.value.copy(atmo.sunDir);
    waterUniforms.uNight.value = atmo.night;
    waterUniforms.uTime.value = elapsed;

    hemi.color.copy(atmo.hemiSky);
    hemi.groundColor.copy(atmo.hemiGround);
    hemi.intensity = atmo.hemiInt;

    sun.color.copy(atmo.sunColor);
    sun.intensity = atmo.sunInt;
    sun.position.copy(atmo.lightDir).multiplyScalar(1800);
    sun.target.position.set(0, 0, 0);
    sun.target.updateMatrixWorld();

    ambient.intensity = lerp(0.12, 0.22, atmo.night);
    scene.fog.color.copy(atmo.horizon);
    scene.fog.near = lerp(2400, 1700, atmo.night);
    scene.fog.far = lerp(9500, 7200, atmo.night);
  }

  return { sky, skyMaterial, river, creek, waterMat, sun, hemi, ambient, apply, skyUniforms, waterUniforms };
}
