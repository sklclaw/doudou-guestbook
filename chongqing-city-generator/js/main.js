// 重庆 · 程序化山城生成器 — 入口
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { planCity, LM, CITY_HALF, riverDistJ, riverDistY, shoreDist, isLand, jialingSamples, yangtzeSamples } from './layout.js';
import { terrainHeightMesh as terrainHeight } from './terrain.js';
import { makeFacadeSets, makeGlowTexture } from './textures.js';
import { buildCity } from './buildings.js';
import { buildLandmarks } from './landmarks.js';
import { buildTerrain } from './terrain.js';
import { createEnvironment, computeAtmosphere } from './sky.js';
import { clamp, lerp } from './rng.js';

const state = {
  density: 0.62,
  skyline: 1.0,
  green: 0.14,
  fog: 0.85,
  seed: 2026,
  time: 18.2,
  labels: true
};

const PRESETS = {
  chaotianmen: { pos: [640, 430, -720], target: [-120, 40, -130] },
  hongyadong:  { pos: [-345, 15, -585], target: [-335, 42, -318] },
  aerial:      { pos: [820, 700, 640],  target: [-60, 0, -120] },
  nanan:       { pos: [300, 120, 900],  target: [-80, 40, 0] },
  bridge:      { pos: [-60, 70, 480],   target: [20, 42, 300] }
};
// 竖屏手机横向视角只有 ~23°：同机位要拉远 2.3×，否则地标被裁掉
const MOBILE_PRESETS = {
  chaotianmen: { pos: [1500, 920, -1500], target: [-20, 30, -100] },
  hongyadong:  { pos: [-345, 15, -720],   target: [-335, 45, -318] },
  aerial:      { pos: [1100, 900, 820],   target: [-60, 0, -120] },
  nanan:       { pos: [420, 180, 1150],   target: [-80, 40, 0] },
  bridge:      { pos: [-60, 80, 620],     target: [20, 42, 300] }
};
const isNarrow = () => window.innerWidth < 820;
const presetFor = (name) => (isNarrow() && MOBILE_PRESETS[name]) ? MOBILE_PRESETS[name] : PRESETS[name];

// ---------------------------------------------------------------- renderer / scene
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a1220);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 3, 30000);
camera.position.set(...(window.innerWidth < 820 ? MOBILE_PRESETS.chaotianmen.pos : PRESETS.chaotianmen.pos));

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(...(window.innerWidth < 820 ? MOBILE_PRESETS.chaotianmen.target : PRESETS.chaotianmen.target));
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxDistance = 8000;
controls.minDistance = 20;
controls.maxPolarAngle = Math.PI * 0.62;
controls.zoomSpeed = 0.9;
controls.rotateSpeed = 0.62;
controls.panSpeed = 0.9;
controls.update();

// 地形（静态，不随参数重建）
const terrain = buildTerrain();
scene.add(terrain.mesh);

const env = createEnvironment(scene);

// PMREM 环境图
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
envScene.add(new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), env.skyMaterial));
let envRT = null;
let envTimer = null;
function refreshEnv() {
  const atmo = computeAtmosphere(state.time);
  env.apply(atmo, 0, state.fog);
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(envScene, 0.03, 0.1, 300);
  scene.environment = envRT.texture;
}
function scheduleEnv(delay = 200) {
  if (envTimer) clearTimeout(envTimer);
  envTimer = setTimeout(() => { envTimer = null; refreshEnv(); }, delay);
}

const glowTex = makeGlowTexture();

// ---------------------------------------------------------------- world
let world = null;
let landmarkData = null;
let cityData = null;
let prevFacadeSets = null;
let labelEls = [];
let rebuildTimer = null;
let genMs = 0;
const labelsRoot = document.getElementById('labels');

function disposeObject(obj) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m.dispose();
    }
  });
}

function buildLabelDom(labels) {
  labelsRoot.innerHTML = '';
  labelEls = labels.map(l => {
    const el = document.createElement('div');
    el.className = 'map-label' + (l.cls ? ' ' + l.cls : '');
    el.innerHTML = `${l.name}<span class="en">${l.en}</span>`;
    labelsRoot.appendChild(el);
    return { el, pos: l.pos.clone(), prio: l.prio ?? 1 };
  });
}

function rebuild() {
  const t0 = performance.now();
  if (world) { scene.remove(world); disposeObject(world); world = null; }

  const facadeSets = makeFacadeSets(state.seed);
  const blocks = planCity({ seed: state.seed, density: state.density, green: state.green });

  world = new THREE.Group();
  world.name = 'world';
  const city = buildCity(blocks, state, facadeSets);
  world.add(city.root);
  landmarkData = buildLandmarks({ facadeSets, glowTex });
  world.add(landmarkData.group);
  scene.add(world);

  buildLabelDom(landmarkData.labels);
  cityData = { blocks, city, facadeSets };
  refreshEnv();
  genMs = performance.now() - t0;

  if (prevFacadeSets) prevFacadeSets.forEach(s => { s.map.dispose(); s.emissive.dispose(); });
  prevFacadeSets = [facadeSets.glass, facadeSets.concrete, facadeSets.wood];

  updateHUD();
}

function scheduleRebuild(delay = 80) {
  if (rebuildTimer) clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => { rebuildTimer = null; rebuild(); }, delay);
}

// ---------------------------------------------------------------- presets
let camTween = null;
function goPreset(name) {
  const p = presetFor(name);
  if (!p) return;
  camTween = {
    t: 0, dur: 1.5,
    fromPos: camera.position.clone(), toPos: new THREE.Vector3(...p.pos),
    fromTarget: controls.target.clone(), toTarget: new THREE.Vector3(...p.target)
  };
  document.querySelectorAll('.preset').forEach(b => b.classList.toggle('active', b.dataset.preset === name));
}
const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

// ---------------------------------------------------------------- UI
const $ = id => document.getElementById(id);
const sliders = [
  { id: 'in-density', val: 'val-density', key: 'density', fmt: v => Number(v).toFixed(2), rebuild: true },
  { id: 'in-fog', val: 'val-fog', key: 'fog', fmt: v => Number(v).toFixed(2), rebuild: false }
];
function paintSlider(el) {
  const min = parseFloat(el.min), max = parseFloat(el.max);
  const pct = ((parseFloat(el.value) - min) / (max - min)) * 100;
  el.style.setProperty('--fill', pct + '%');
}
function timeLabel(h) {
  const hh = Math.floor(h) % 24, mm = Math.floor((h - Math.floor(h)) * 60);
  const s = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  let period;
  if (h < 5.5) period = '深夜';
  else if (h < 7) period = '日出';
  else if (h < 11) period = '上午';
  else if (h < 14) period = '正午';
  else if (h < 17) period = '下午';
  else if (h < 19) period = '黄昏';
  else period = '夜景';
  return { s, period, text: `${s} · ${period}` };
}
for (const s of sliders) {
  const el = $(s.id);
  el.value = state[s.key];
  paintSlider(el);
  const out = $(s.val);
  out.textContent = s.fmt(state[s.key]);
  el.addEventListener('input', () => {
    const v = parseFloat(el.value);
    state[s.key] = v;
    paintSlider(el);
    out.textContent = s.fmt(v);
    if (s.rebuild) scheduleRebuild();
    else { updateHUD(); scheduleEnv(120); }
  });
}
$('in-seed').addEventListener('change', e => {
  state.seed = clamp(parseInt(e.target.value || '1', 10) || 1, 1, 999999);
  e.target.value = state.seed;
  scheduleRebuild(20);
});
$('btn-dice').addEventListener('click', () => {
  state.seed = Math.floor(Math.random() * 900000) + 1000;
  $('in-seed').value = state.seed;
  scheduleRebuild(20);
});
document.querySelectorAll('[data-time]').forEach(b => {
  b.addEventListener('click', () => {
    state.time = parseFloat(b.dataset.time);
    document.querySelectorAll('[data-time]').forEach(x => x.classList.toggle('active', x === b));
    updateHUD();
    scheduleEnv(80);
  });
});
document.querySelectorAll('.preset').forEach(b => {
  b.addEventListener('click', () => goPreset(b.dataset.preset));
});
$('btn-reset-view').addEventListener('click', () => goPreset('chaotianmen'));
$('in-labels').addEventListener('change', e => { state.labels = e.target.checked; });

const panel = $('panel');
$('panel-toggle').addEventListener('click', () => {
  panel.classList.toggle('open');
  $('toggle-text').textContent = panel.classList.contains('open') ? '收起面板' : '控制面板';
});

const ray = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
canvas.addEventListener('dblclick', ev => {
  const ndc = new THREE.Vector2((ev.clientX / window.innerWidth) * 2 - 1, -(ev.clientY / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (ray.ray.intersectPlane(groundPlane, hit)) {
    camTween = { t: 0, dur: 0.9, fromPos: camera.position.clone(), toPos: camera.position.clone(), fromTarget: controls.target.clone(), toTarget: hit.clone() };
  }
});

// ---------------------------------------------------------------- HUD
const hudTime = $('hud-time'), hudCount = $('hud-count'), hudFps = $('hud-fps');
function updateHUD() {
  hudTime.textContent = timeLabel(state.time).s;
  hudCount.textContent = cityData ? String(cityData.city.count + 20) : '—';
  document.querySelectorAll('[data-time]').forEach(x => {
    x.classList.toggle('active', Math.abs(parseFloat(x.dataset.time) - state.time) < 0.05);
  });
}
hudFps.textContent = '—';

// 移动端动态像素比降级（帧率保护）
let lowFpsStreak = 0;
let dprCap = 2;
function adaptDpr(fps) {
  const mobile = window.innerWidth < 820;
  const cap = mobile ? 1.25 : 2;
  if (fps < 28) lowFpsStreak++;
  else lowFpsStreak = Math.max(0, lowFpsStreak - 1);
  if (lowFpsStreak >= 4) {
    const cur = renderer.getPixelRatio();
    if (cur > 0.85) { renderer.setPixelRatio(Math.max(0.85, cur - 0.25)); lowFpsStreak = 0; }
  } else if (fps > 50 && renderer.getPixelRatio() < Math.min(cap, window.devicePixelRatio || 1)) {
    renderer.setPixelRatio(Math.min(cap, window.devicePixelRatio || 1));
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------- loop
let last = performance.now();
let elapsed = 0;
let fpsAccum = 0, fpsFrames = 0, fpsTimer = 0;
let atmo = computeAtmosphere(state.time);
const projV = new THREE.Vector3();

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = Math.min(0.3, (now - last) / 1000);
  const dt = Math.min(0.05, rawDt);
  last = now;
  elapsed += dt;

  if (camTween) {
    camTween.t += rawDt / camTween.dur;
    const k = easeInOut(Math.min(1, camTween.t));
    camera.position.lerpVectors(camTween.fromPos, camTween.toPos, k);
    controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, k);
    if (camTween.t >= 1) camTween = null;
  }
  controls.update();

  atmo = computeAtmosphere(state.time);
  env.apply(atmo, elapsed, state.fog);
  const night = atmo.night;
  renderer.toneMappingExposure = lerp(1.06, 1.18, night);
  scene.environmentIntensity = lerp(1.0, 0.32, night);

  if (cityData) {
    for (const style of Object.keys(cityData.city.materials)) {
      const m = cityData.city.materials[style];
      m.facade.emissiveIntensity = night * (style === 'glass' ? 1.05 : 0.88);
    }
  }
  if (landmarkData) landmarkData.update(dt, elapsed, night);

  // 标签投影 + 避让
  if (labelEls.length) {
    const w = window.innerWidth, h = window.innerHeight;
    const cand = [];
    for (const l of labelEls) {
      if (!state.labels) { l.el.style.display = 'none'; continue; }
      projV.copy(l.pos).project(camera);
      const visible = projV.z < 1 && projV.z > -1 && Math.abs(projV.x) < 1.02 && Math.abs(projV.y) < 1.02;
      const dist = camera.position.distanceTo(l.pos);
      if (!visible || dist > 4500) { l.el.style.display = 'none'; continue; }
      // 山体遮挡剔除：相机→标签连线上地形是否高出视线
      let blocked = false;
      for (let k = 1; k <= 9; k++) {
        const t = k / 10;
        const sx = lerp(camera.position.x, l.pos.x, t), sz = lerp(camera.position.z, l.pos.z, t);
        const sy = lerp(camera.position.y, l.pos.y, t);
        if (terrainHeight(sx, sz) > sy - 4) { blocked = true; break; }
      }
      if (blocked) { l.el.style.display = 'none'; continue; }
      cand.push({ el: l.el, dist, prio: l.prio ?? 1, x: (projV.x * 0.5 + 0.5) * w, y: (-projV.y * 0.5 + 0.5) * h });
    }
    cand.sort((a, b) => (b.prio - a.prio) || (a.dist - b.dist));
    const kept = [];
    for (const c of cand) {
      let clash = false;
      for (const k of kept) if (Math.abs(c.x - k.x) < 104 && Math.abs(c.y - k.y) < 30) { clash = true; break; }
      if (clash) { c.el.style.display = 'none'; continue; }
      kept.push(c);
      c.el.style.display = 'block';
      c.el.style.left = clamp(c.x, 70, w - 70).toFixed(1) + 'px';
      c.el.style.top = clamp(c.y, 60, h - 8).toFixed(1) + 'px';
      c.el.style.opacity = String(clamp(1.15 - c.dist / 6500, 0.4, 1));
    }
  }

  renderer.render(scene, camera);

  fpsAccum += dt; fpsFrames++; fpsTimer += dt;
  if (fpsTimer > 0.5) {
    const fps = Math.round(fpsFrames / fpsAccum);
    hudFps.textContent = String(fps);
    adaptDpr(fps);
    fpsAccum = 0; fpsFrames = 0; fpsTimer = 0;
  }
}

// ---------------------------------------------------------------- 视线走廊自检
function sightlines() {
  const cam = camera.position;
  const targets = [
    { name: 'raffles', p: new THREE.Vector3(LM.raffles[0], terrainHeight(LM.raffles[0], LM.raffles[1]) + 200, LM.raffles[1]) },
    { name: 'hongyadong', p: new THREE.Vector3(LM.hongyadong[0], 26, LM.hongyadong[1]) },
    { name: 'grandTheatre', p: new THREE.Vector3(LM.grandTheatre[0], terrainHeight(LM.grandTheatre[0], LM.grandTheatre[1]) + 20, LM.grandTheatre[1]) }
  ];
  return targets.map(t => {
    let clear = true, worst = 0;
    for (let i = 1; i < 12; i++) {
      const k = i / 12;
      const x = lerp(cam.x, t.p.x, k), z = lerp(cam.z, t.p.z, k);
      const rayY = lerp(cam.y, t.p.y, k);
      const ty = terrainHeight(x, z);
      if (ty > rayY - 6) { clear = false; worst = Math.max(worst, ty - rayY); }
    }
    return { name: t.name, clear, worst: Math.round(worst) };
  });
}

// ---------------------------------------------------------------- boot + hooks
rebuild();
requestAnimationFrame(t => { last = t; frame(t); });
const loader = document.getElementById('loading');
requestAnimationFrame(() => requestAnimationFrame(() => loader.classList.add('hide')));

window.CITY = {
  ready: true,
  state,
  presets: PRESETS,
  lastGenMs: 0,
  debug: { scene, camera, renderer, controls, terrain, env, layout: { terrainHeight, riverDistJ, riverDistY, shoreDist, isLand, jialingSamples, yangtzeSamples, LM } },
  setParam(key, value) {
    state[key] = value;
    const s = sliders.find(x => x.key === key);
    if (s) {
      const el = $(s.id);
      el.value = value; paintSlider(el);
      $(s.val).textContent = s.fmt(value);
      if (s.rebuild) scheduleRebuild(0); else { updateHUD(); scheduleEnv(0); }
    }
    return true;
  },
  setSeed(v) { state.seed = v; $('in-seed').value = v; scheduleRebuild(0); },
  setTime(h) {
    state.time = h; updateHUD(); refreshEnv();
  },
  setPreset(name) { goPreset(name); },
  jumpPreset(name) { const p = presetFor(name); if (p) { camera.position.set(...p.pos); controls.target.set(...p.target); controls.update(); } },
  getStats() {
    return {
      buildings: cityData ? cityData.city.count : 0,
      blocks: cityData ? cityData.blocks.length : 0,
      parks: cityData ? cityData.blocks.filter(b => b.kind === 'park').length : 0,
      maxH: cityData ? Math.round(cityData.city.maxH) : 0,
      floating: cityData ? cityData.city.floating : 0,
      landmarks: landmarkData ? landmarkData.labels.length : 0,
      genMs: Math.round(genMs),
      tris: renderer.info.render.triangles,
      calls: renderer.info.render.calls,
      fps: parseInt(hudFps.textContent) || 0,
      dpr: +renderer.getPixelRatio().toFixed(2),
      camera: camera.position.toArray().map(n => Math.round(n)),
      target: controls.target.toArray().map(n => Math.round(n)),
      state: { ...state },
      night: +atmo.night.toFixed(2),
      sightlines: sightlines()
    };
  }
};
