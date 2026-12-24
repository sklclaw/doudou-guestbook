// 上海 · 程序化城市生成器 — entry point
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { planCity, riverSamples, creekSamples, CITY_HALF } from './layout.js';
import { makeFacadeSets, makeGroundTexture, makeGlowTexture, makeClockTexture } from './textures.js';
import { buildCity } from './buildings.js';
import { buildLandmarks } from './landmarks.js';
import { createEnvironment, computeAtmosphere } from './sky.js';
import { clamp, lerp } from './rng.js';

// ---------------------------------------------------------------- state
const state = {
  density: 0.62,
  skyline: 1.0,
  green: 0.22,
  seed: 2026,
  time: 17.7,
  labels: true
};

const PRESETS = {
  bund:     { pos: [-322, 46, 90], target: [350, 172, -660] },
  lujiazui: { pos: [0, 250, -80], target: [560, 250, -800] },
  aerial:   { pos: [-560, 560, 640], target: [280, 60, -560] },
  creek:    { pos: [-10, 235, -495], target: [-290, 0, -688] },
  bundrow:  { pos: [-120, 105, 430], target: [-430, 20, -380] },
  bridge:   { pos: [-180, 190, 1620], target: [76, 40, 980] },
  top:      { pos: [0.1, 2700, -300.1], target: [0, 0, -300] }
};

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

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 3, 26000);
camera.position.set(...PRESETS.bund.pos);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(...PRESETS.bund.target);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxDistance = 7000;
controls.minDistance = 25;
controls.maxPolarAngle = Math.PI * 0.62;
controls.zoomSpeed = 0.9;
controls.rotateSpeed = 0.62;
controls.panSpeed = 0.9;
controls.update();

const env = createEnvironment(scene, { riverSamples, creekSamples });

// procedural PMREM environment map (sky shader → reflections on glass & metal)
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
envScene.add(new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), env.skyMaterial));
let envRT = null;
let envTimer = null;
function refreshEnv() {
  const atmo = computeAtmosphere(state.time);
  env.apply(atmo, 0);
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(envScene, 0.03, 0.1, 300);
  scene.environment = envRT.texture;
}
function scheduleEnv(delay = 220) {
  if (envTimer) clearTimeout(envTimer);
  envTimer = setTimeout(() => { envTimer = null; refreshEnv(); }, delay);
}

// ---------------------------------------------------------------- shared procedural textures
const glowTex = makeGlowTexture();
const clockTex = makeClockTexture();

// ---------------------------------------------------------------- world build
let world = null;
let groundMesh = null;
let landmarkData = null;
let cityData = null;
let labelEls = [];
let rebuildTimer = null;
let genMs = 0;

const labelsRoot = document.getElementById('labels');

function disposeObject(obj) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        for (const k of ['map', 'emissiveMap']) {
          if (m[k] && !m[k].__shared) { /* textures owned by facadeSets, disposed below */ }
        }
        m.dispose();
      }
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
  if (groundMesh) {
    scene.remove(groundMesh);
    groundMesh.geometry.dispose();
    if (groundMesh.material.map) groundMesh.material.map.dispose();
    groundMesh.material.dispose();
    groundMesh = null;
  }

  const facadeSets = makeFacadeSets(state.seed);
  const blocks = planCity({ seed: state.seed, density: state.density, green: state.green });

  const groundTex = makeGroundTexture(blocks, state.seed);
  groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(CITY_HALF * 2, CITY_HALF * 2),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.96, metalness: 0.02 })
  );
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = true;
  groundMesh.name = 'ground';
  scene.add(groundMesh);

  world = new THREE.Group();
  world.name = 'world';
  const city = buildCity(blocks, state, facadeSets);
  world.add(city.root);
  landmarkData = buildLandmarks({ facadeSets, glowTex, clockTex, blocks });
  world.add(landmarkData.group);
  scene.add(world);

  buildLabelDom(landmarkData.labels);
  cityData = { blocks, city, facadeSets };
  refreshEnv();
  genMs = performance.now() - t0;

  // facade textures belong to the previous generation — dispose them now
  if (prevFacadeSets) prevFacadeSets.forEach(s => { s.map.dispose(); s.emissive.dispose(); });
  prevFacadeSets = [facadeSets.glass, facadeSets.stone, facadeSets.concrete];

  updateHUD();
  if (window.CITY) window.CITY.lastGenMs = Math.round(genMs);
}

let prevFacadeSets = null;

function scheduleRebuild(delay = 90) {
  if (rebuildTimer) clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => { rebuildTimer = null; rebuild(); }, delay);
}

// ---------------------------------------------------------------- camera presets
let camTween = null;
function goPreset(name) {
  const p = PRESETS[name];
  if (!p) return;
  camTween = {
    t: 0, dur: 1.5,
    fromPos: camera.position.clone(), toPos: new THREE.Vector3(...p.pos),
    fromTarget: controls.target.clone(), toTarget: new THREE.Vector3(...p.target)
  };
  document.querySelectorAll('.preset').forEach(b => b.classList.toggle('active', b.dataset.preset === name));
}

const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

// ---------------------------------------------------------------- UI bindings
const $ = id => document.getElementById(id);
const sliders = [
  { id: 'in-density', val: 'val-density', key: 'density', fmt: v => Number(v).toFixed(2), rebuild: true },
  { id: 'in-skyline', val: 'val-skyline', key: 'skyline', fmt: v => Number(v).toFixed(2) + '×', rebuild: true },
  { id: 'in-green', val: 'val-green', key: 'green', fmt: v => Math.round(v * 100) + '%', rebuild: true },
  { id: 'in-time', val: 'val-time', key: 'time', fmt: null, rebuild: false }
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
  if (s.key === 'time') out.textContent = timeLabel(state.time).text;
  else out.textContent = s.fmt(state[s.key]);

  el.addEventListener('input', () => {
    const v = parseFloat(el.value);
    state[s.key] = v;
    paintSlider(el);
    if (s.key === 'time') {
      out.textContent = timeLabel(v).text;
      updateHUD();
      scheduleEnv(180);
    } else {
      out.textContent = s.fmt(v);
      scheduleRebuild();
    }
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
    const el = $('in-time');
    el.value = state.time; paintSlider(el);
    $('val-time').textContent = timeLabel(state.time).text;
    updateHUD();
  });
});

document.querySelectorAll('.preset').forEach(b => {
  b.addEventListener('click', () => goPreset(b.dataset.preset));
});

$('btn-reset-view').addEventListener('click', () => goPreset('bund'));

$('in-labels').addEventListener('change', e => {
  state.labels = e.target.checked;
});

const panel = $('panel');
$('panel-toggle').addEventListener('click', () => {
  panel.classList.toggle('open');
  $('toggle-text').textContent = panel.classList.contains('open') ? '收起面板' : '控制面板';
});

// double click → move orbit target to ground point
const ray = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
canvas.addEventListener('dblclick', ev => {
  const ndc = new THREE.Vector2((ev.clientX / window.innerWidth) * 2 - 1, -(ev.clientY / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (ray.ray.intersectPlane(groundPlane, hit)) {
    camTween = {
      t: 0, dur: 0.9,
      fromPos: camera.position.clone(), toPos: camera.position.clone(),
      fromTarget: controls.target.clone(), toTarget: hit.clone()
    };
  }
});

// ---------------------------------------------------------------- HUD
const hudTime = $('hud-time'), hudCount = $('hud-count'), hudFps = $('hud-fps');
function updateHUD() {
  hudTime.textContent = timeLabel(state.time).s;
  hudCount.textContent = cityData ? String(cityData.city.count + 16) : '—';
}
hudFps.textContent = '—';

// ---------------------------------------------------------------- resize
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

  // camera tween (uses real elapsed time so it finishes on time at any FPS)
  if (camTween) {
    camTween.t += rawDt / camTween.dur;
    const k = easeInOut(Math.min(1, camTween.t));
    camera.position.lerpVectors(camTween.fromPos, camTween.toPos, k);
    controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, k);
    if (camTween.t >= 1) camTween = null;
  }
  controls.update();

  // atmosphere
  atmo = computeAtmosphere(state.time);
  env.apply(atmo, elapsed);
  const night = atmo.night;
  renderer.toneMappingExposure = lerp(1.18, 1.06, night);
  scene.environmentIntensity = lerp(1.0, 0.32, night);

  // emissive / animated world
  if (cityData) {
    for (const style of Object.keys(cityData.city.materials)) {
      const m = cityData.city.materials[style];
      m.facade.emissiveIntensity = night * (style === 'glass' ? 0.78 : 0.66);
    }
  }
  if (landmarkData) landmarkData.update(dt, elapsed, night);

  // labels (with simple screen-space collision avoidance)
  if (labelEls.length) {
    const w = window.innerWidth, h = window.innerHeight;
    const cand = [];
    for (const l of labelEls) {
      if (!state.labels) { l.el.style.display = 'none'; continue; }
      projV.copy(l.pos).project(camera);
      const visible = projV.z < 1 && projV.z > -1 && Math.abs(projV.x) < 1.02 && Math.abs(projV.y) < 1.02;
      const dist = camera.position.distanceTo(l.pos);
      if (!visible || dist > 6500) { l.el.style.display = 'none'; continue; }
      cand.push({
        el: l.el, dist, prio: l.prio ?? 1,
        x: (projV.x * 0.5 + 0.5) * w,
        y: (-projV.y * 0.5 + 0.5) * h
      });
    }
    cand.sort((a, b) => (b.prio - a.prio) || (a.dist - b.dist));
    const kept = [];
    for (const c of cand) {
      let clash = false;
      for (const k of kept) {
        if (Math.abs(c.x - k.x) < 108 && Math.abs(c.y - k.y) < 30) { clash = true; break; }
      }
      if (clash) { c.el.style.display = 'none'; continue; }
      kept.push(c);
      c.el.style.display = 'block';
      c.el.style.left = clamp(c.x, 78, w - 78).toFixed(1) + 'px';
      c.el.style.top = clamp(c.y, 62, h - 8).toFixed(1) + 'px';
      c.el.style.opacity = String(clamp(1.15 - c.dist / 6000, 0.4, 1));
    }
  }

  renderer.render(scene, camera);

  // fps
  fpsAccum += dt; fpsFrames++; fpsTimer += dt;
  if (fpsTimer > 0.5) {
    hudFps.textContent = String(Math.round(fpsFrames / fpsAccum));
    fpsAccum = 0; fpsFrames = 0; fpsTimer = 0;
  }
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
  debug: { scene, camera, renderer, controls },
  setParam(key, value) {
    state[key] = value;
    const s = sliders.find(x => x.key === key);
    if (s) {
      const el = $(s.id);
      el.value = value; paintSlider(el);
      if (s.key === 'time') { $(s.val).textContent = timeLabel(value).text; updateHUD(); }
      else { $(s.val).textContent = s.fmt(value); scheduleRebuild(0); }
    }
    return true;
  },
  setSeed(v) { state.seed = v; $('in-seed').value = v; scheduleRebuild(0); },
  setTime(h) { this.setParam('time', h); },
  setPreset(name) { goPreset(name); },
  jumpPreset(name) { const p = PRESETS[name]; if (p) { camera.position.set(...p.pos); controls.target.set(...p.target); controls.update(); } },
  getStats() {
    return {
      buildings: cityData ? cityData.city.count : 0,
      blocks: cityData ? cityData.blocks.length : 0,
      parks: cityData ? cityData.blocks.filter(b => b.kind === 'park').length : 0,
      maxH: cityData ? Math.round(cityData.city.maxH) : 0,
      landmarks: landmarkData ? landmarkData.labels.length : 0,
      genMs: Math.round(genMs),
      tris: renderer.info.render.triangles,
      calls: renderer.info.render.calls,
      fps: parseInt(hudFps.textContent) || 0,
      camera: camera.position.toArray().map(n => Math.round(n)),
      target: controls.target.toArray().map(n => Math.round(n)),
      state: { ...state },
      night: +atmo.night.toFixed(2)
    };
  }
};
