// 天空穹顶 + 两江水面 + 光照/雾 + 昼夜关键帧。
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
  col = mix(col, uHorizon, pow(1.0 - h, 6.0) * 0.55);
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(s, 600.0) * 2.2 + pow(s, 24.0) * 0.28 + pow(s, 4.0) * 0.06);
  // 山城夜景地平线辉光（暖橙）
  col += vec3(0.20, 0.10, 0.05) * uNight * exp(-h * 7.0) * 1.0;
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
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const WATER_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorld;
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
float band(float x, float a, float b, float c, float d){
  return smoothstep(a, b, x) * (1.0 - smoothstep(c, d, x));
}

void main() {
  vec2 p = vWorld.xz * 0.09;
  float w1 = noise(p + vec2(uTime * 0.24, uTime * 0.15));
  float w2 = noise(p * 2.1 - vec2(uTime * 0.32, uTime * 0.22));
  float w = w1 * 0.6 + w2 * 0.4;

  // 近处波纹强，远处平滑
  float distFade = smoothstep(1600.0, 220.0, length(cameraPosition - vWorld));
  w = mix(0.5, w, 0.32 + 0.68 * distFade);

  // 两江交汇：长江浑黄、嘉陵江青绿；朝天门以东混合；夜里都压向深蓝
  float jl = (1.0 - smoothstep(200.0, 420.0, vWorld.x)) * (1.0 - smoothstep(-90.0, 40.0, vWorld.z));
  vec3 yzDeep = vec3(0.30, 0.22, 0.10), yzShallow = vec3(0.46, 0.35, 0.17);
  vec3 jlDeep = vec3(0.04, 0.20, 0.15), jlShallow = vec3(0.09, 0.34, 0.26);
  vec3 deep = mix(mix(yzDeep, jlDeep, jl), uDeep, 0.25 + uNight * 0.62);
  vec3 shallow = mix(mix(yzShallow, jlShallow, jl), uShallow, 0.25 + uNight * 0.62);

  vec3 V = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.6);

  vec3 col = mix(deep, shallow, 0.30 + 0.45 * w);
  vec3 reflCol = mix(uHorizon, uZenith, 0.58);
  col = mix(col, reflCol, 0.10 + fres * 0.34 + 0.05 * w);
  col = mix(col, uHorizon, fres * 0.16 * (1.0 - uNight * 0.5));

  // 流带
  float streak = noise(vec2(vWorld.x * 0.012 + uTime * 0.05, vWorld.z * 0.05 + uTime * 0.3));
  col += (streak - 0.5) * 0.06 * shallow;

  // 日月高光
  vec3 N = normalize(vec3((w2 - 0.5) * 0.32, 1.0, (w1 - 0.5) * 0.32));
  vec3 R = reflect(-V, N);
  float spec = pow(max(dot(R, normalize(uSunDir)), 0.0), 90.0);
  col += uSunColor * spec * 0.85;

  // 夜景霓虹倒影（沿岸拉伸的暖色光带）
  float streakN = noise(vec2(vWorld.x * 0.09, vWorld.z * 0.022 + uTime * 0.10)) * 0.6
                + noise(vec2(vWorld.x * 0.30, vWorld.z * 0.06 - uTime * 0.16)) * 0.4;
  float sN = smoothstep(0.55, 0.90, streakN);
  // 洪崖洞（嘉陵江南岸崖壁下）
  float hong = band(vWorld.x, -470.0, -390.0, -260.0, -180.0) * band(vWorld.z, -420.0, -380.0, -290.0, -230.0);
  // 朝天门 / 来福士
  float raff = band(vWorld.x, -60.0, 50.0, 320.0, 450.0) * band(vWorld.z, -280.0, -180.0, 60.0, 160.0);
  // 江北嘴
  float jbz = band(vWorld.x, 300.0, 380.0, 640.0, 760.0) * band(vWorld.z, -500.0, -420.0, -260.0, -170.0);
  // 解放碑 / 渝中半岛南岸（长江侧）
  float yz = band(vWorld.x, -520.0, -380.0, 120.0, 260.0) * band(vWorld.z, 250.0, 330.0, 470.0, 560.0);
  float warmMask = hong * 1.0 + raff * 0.85 + jbz * 0.75 + yz * 0.55;
  vec3 neon = mix(vec3(1.0, 0.66, 0.34), vec3(1.0, 0.34, 0.22), hong);
  col += neon * warmMask * uNight * (0.26 + 1.15 * sN) * (0.55 + 0.45 * w);
  // 来福士冷白倒影（蓝白霓虹）
  col += vec3(0.55, 0.78, 1.0) * raff * uNight * (0.10 + 0.45 * smoothstep(0.62, 0.95, 1.0 - streakN)) * 0.5;

  // 夜里城市的暖色环境光映在江面上（避免整片死黑）
  col += vec3(0.22, 0.13, 0.07) * uNight * (0.45 + 0.55 * w);
  gl_FragColor = vec4(col, 1.0);
}`;

const C = (hex) => new THREE.Color(hex);

const STOPS = [
  { e: -1.00, zenith: C(0x070e20), horizon: C(0x1b2b48), sun: C(0xa8bce8), sunInt: 1.6, hemiSky: C(0x4a5f8c), hemiGround: C(0x342c1e), hemiInt: 2.0, deep: C(0x0a1e34), shallow: C(0x21476a), night: 1 },
  { e: -0.16, zenith: C(0x091226), horizon: C(0x22334f), sun: C(0xb6c6ec), sunInt: 1.6, hemiSky: C(0x4a5f8c), hemiGround: C(0x342c1e), hemiInt: 2.05, deep: C(0x0c2238), shallow: C(0x264c70), night: 1 },
  { e: -0.03, zenith: C(0x1e3168), horizon: C(0xe87a4a), sun: C(0xff8a52), sunInt: 1.4, hemiSky: C(0x6a6f96), hemiGround: C(0x3a2a20), hemiInt: 0.95, deep: C(0x1a3554), shallow: C(0x5a5c74), night: 0.68 },
  { e: 0.10, zenith: C(0x2f5fa8), horizon: C(0xffb26b), sun: C(0xffb26b), sunInt: 2.2, hemiSky: C(0x9aa6c4), hemiGround: C(0x5a4a3a), hemiInt: 0.95, deep: C(0x1a4468), shallow: C(0x3f7a9c), night: 0.22 },
  { e: 0.36, zenith: C(0x2a6cc2), horizon: C(0xb8d6f0), sun: C(0xfff2d4), sunInt: 2.7, hemiSky: C(0xbcd6f0), hemiGround: C(0x6a6355), hemiInt: 1.05, deep: C(0x1f5f82), shallow: C(0x59a8c4), night: 0 },
  { e: 1.00, zenith: C(0x2565bd), horizon: C(0xbfdcf4), sun: C(0xfff6e2), sunInt: 2.9, hemiSky: C(0xc4dcf4), hemiGround: C(0x6f6858), hemiInt: 1.1, deep: C(0x1e6185), shallow: C(0x5cb0cc), night: 0 }
];

const _c = new THREE.Color();
const _warm = new THREE.Color();
function lerpColor(out, a, b, t) { out.copy(a).lerp(b, t); return out; }

export function computeAtmosphere(hour) {
  const dayT = (hour - 6) / 12;
  const elev = Math.sin(dayT * Math.PI);
  const az = dayT * Math.PI;
  const cosE = Math.sqrt(Math.max(0, 1 - elev * elev));
  const sunDir = new THREE.Vector3(Math.cos(az) * cosE, elev, 0.42 * cosE).normalize();

  let i = 0;
  while (i < STOPS.length - 2 && elev > STOPS[i + 1].e) i++;
  const a = STOPS[i], b = STOPS[i + 1];
  const t = clamp((elev - a.e) / (b.e - a.e), 0, 1);
  const tt = t * t * (3 - 2 * t);

  const out = {
    elev, sunDir, lightDir: sunDir.clone(),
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

// 世界系 XZ 大水面（不用 rotateX 的 PlaneGeometry，避免反贴）
function waterPlane(size, y) {
  const g = new THREE.BufferGeometry();
  const h = size / 2;
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    -h, y, -h, h, y, -h, h, y, h, -h, y, h
  ], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

export function createEnvironment(scene) {
  // ---------- sky ----------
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
    uniforms: skyUniforms, side: THREE.BackSide, depthWrite: true, fog: false
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(14000, 48, 24), skyMaterial);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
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
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, uniforms: waterUniforms,
    fog: false, side: THREE.DoubleSide
  });
  const water = new THREE.Mesh(waterPlane(9000, 0.05), waterMat);
  water.name = 'two-rivers';
  water.renderOrder = 1;
  scene.add(water);

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight(0xbcd6f0, 0x6a6355, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d4, 2.4);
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

  scene.fog = new THREE.Fog(0xb8d6f0, 2000, 9000);

  function apply(atmo, elapsed, fogDensity = 1) {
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

    ambient.intensity = lerp(0.12, 0.82, atmo.night);
    ambient.color.copy(_c.setHex(0xffffff).lerp(_warm.setHex(0xffb066), atmo.night * 0.65));
    scene.fog.color.copy(atmo.horizon);
    const f = clamp(fogDensity, 0.3, 2.4);
    scene.fog.near = lerp(2300, 1700, atmo.night) / f;
    scene.fog.far = lerp(10000, 8200, atmo.night) / f;
  }

  return { sky, skyMaterial, water, waterMat, sun, hemi, ambient, apply, skyUniforms, waterUniforms };
}
