import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStationSign, createDashboard } from './canvas_layers.js';

const MODES = {
  dusk: {
    label: '黄昏', top: '#25233f', horizon: '#d98b62', sun: '#ffb072',
    seaDeep: '#171c2d', seaLight: '#5f5268', highlight: '#ffc08a',
    fog: '#3a3548', fogDensity: 0.019, hemiSky: '#b5a0b6', hemiGround: '#171c2a',
    hemi: 1.15, sunIntensity: 2.2, exposure: 1.02, lamp: 28, bloom: 0.38,
  },
  blue: {
    label: '蓝调时刻', top: '#050b1b', horizon: '#173754', sun: '#8ea9d2',
    seaDeep: '#030c18', seaLight: '#123047', highlight: '#b7d3e8',
    fog: '#0b1d2d', fogDensity: 0.026, hemiSky: '#4b6f9c', hemiGround: '#071018',
    hemi: 0.82, sunIntensity: 1.35, exposure: 1.08, lamp: 42, bloom: 0.56,
  },
  dawn: {
    label: '凌晨', top: '#102630', horizon: '#688f91', sun: '#b9d9d3',
    seaDeep: '#071a22', seaLight: '#2d5559', highlight: '#c5e3dc',
    fog: '#29464d', fogDensity: 0.035, hemiSky: '#8bb9b7', hemiGround: '#0c2025',
    hemi: 1.28, sunIntensity: 1.55, exposure: 1.0, lamp: 24, bloom: 0.3,
  },
};

function makeOcean() {
  const uniforms = {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color(MODES.blue.seaDeep) },
    uLight: { value: new THREE.Color(MODES.blue.seaLight) },
    uHighlight: { value: new THREE.Color(MODES.blue.highlight) },
    uFogColor: { value: new THREE.Color(MODES.blue.fog) },
    uFogDensity: { value: MODES.blue.fogDensity },
    uLampA: { value: new THREE.Vector3() },
    uLampB: { value: new THREE.Vector3() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      float wave(vec2 p) {
        return sin(p.x * .34 + uTime * .62) * .10
             + sin(p.y * .48 - uTime * .48 + p.x * .11) * .065
             + sin((p.x + p.y) * .82 + uTime * .92) * .026;
      }
      void main() {
        vec3 p = position;
        vec4 world = modelMatrix * vec4(p, 1.0);
        float e = wave(world.xz);
        world.y += e;
        float dx = cos(world.x * .34 + uTime * .62) * .034
                 + cos((world.x + world.z) * .82 + uTime * .92) * .021;
        float dz = cos(world.z * .48 - uTime * .48 + world.x * .11) * .031
                 + cos((world.x + world.z) * .82 + uTime * .92) * .021;
        vNormalW = normalize(vec3(-dx, 1.0, -dz));
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uLight;
      uniform vec3 uHighlight;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uLampA;
      uniform vec3 uLampB;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      float lampSpec(vec3 lightPos) {
        vec3 n = normalize(vNormalW);
        vec3 viewDir = normalize(cameraPosition - vWorld);
        vec3 lightDir = normalize(lightPos - vWorld);
        vec3 halfDir = normalize(viewDir + lightDir);
        float spec = pow(max(dot(n, halfDir), 0.0), 92.0);
        float atten = 1.0 / (1.0 + dot(lightPos - vWorld, lightPos - vWorld) * .055);
        return spec * atten;
      }
      void main() {
        vec3 n = normalize(vNormalW);
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
        float ripple = sin(vWorld.x * 1.8 + vWorld.z * 1.3 + uTime) * .5 + .5;
        vec3 color = mix(uDeep, uLight, .22 + fresnel * .58 + ripple * .035);
        float reflection = lampSpec(uLampA) + lampSpec(uLampB);
        color += uHighlight * reflection * 3.6;
        float moon = pow(max(dot(n, normalize(viewDir + normalize(vec3(-.3, .8, -.4)))), 0.0), 160.0);
        color += uHighlight * moon * .34;
        float distanceToCamera = length(cameraPosition - vWorld);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * distanceToCamera * distanceToCamera);
        color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 240, 96, 96), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0;
  mesh.name = 'dynamic_sea';
  return { mesh, uniforms };
}

function makeSky() {
  const uniforms = {
    uTop: { value: new THREE.Color(MODES.blue.top) },
    uHorizon: { value: new THREE.Color(MODES.blue.horizon) },
    uSun: { value: new THREE.Color(MODES.blue.sun) },
  };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSun; varying vec3 vDir;
      void main(){
        float h = smoothstep(-.08, .62, vDir.y);
        vec3 color = mix(uHorizon, uTop, h);
        float glow = pow(max(dot(normalize(vDir), normalize(vec3(-.45,.10,-.7))), 0.0), 22.0);
        color += uSun * glow * .28;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(190, 32, 18), material);
}

function makeRain() {
  const count = 3600;
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - .5) * 90;
    positions[i * 3 + 1] = Math.random() * 28;
    positions[i * 3 + 2] = (Math.random() - .5) * 90;
    speeds[i] = 13 + Math.random() * 10;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: Math.min(devicePixelRatio, 2) } },
    vertexShader: `
      uniform float uTime; uniform float uPixelRatio;
      attribute float aSpeed; varying float vFade;
      void main(){
        vec3 p = position;
        p.y = mod(position.y - uTime * aSpeed, 28.0);
        p.x += p.y * .13;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(85.0 / -mv.z, 1.0, 3.2) * uPixelRatio;
        vFade = smoothstep(0.0, 3.0, p.y) * (1.0 - smoothstep(22.0, 28.0, p.y));
      }
    `,
    fragmentShader: `
      varying float vFade;
      void main(){
        vec2 p = gl_PointCoord - .5;
        float alpha = smoothstep(.5, .05, abs(p.x)) * smoothstep(.5, .12, abs(p.y)) * vFade * .42;
        gl_FragColor = vec4(.68, .80, .88, alpha);
      }
    `,
  });
  const rain = new THREE.Points(geometry, material);
  rain.name = 'slant_rain';
  rain.frustumCulled = false;
  return rain;
}

function setupTrainMaterials(train) {
  const materials = [];
  train.traverse((object) => {
    if (!object.isMesh) return;
    const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of meshMaterials) {
      if (!materials.includes(material)) materials.push(material);
    }
  });
  const windowMaterial = materials.find((material) => material.name === 'window_glass');
  if (windowMaterial) {
    windowMaterial.emissive = new THREE.Color('#ffc46b');
    windowMaterial.emissiveIntensity = 0.05;
  }
  const creamMaterial = materials.find((material) => material.name === 'cream_trim');
  if (creamMaterial) {
    creamMaterial.emissive = new THREE.Color('#d97e32');
    creamMaterial.emissiveIntensity = 0.0;
  }
  return { windowMaterial, creamMaterial };
}

function createTrainMotion(train, manifest, clock) {
  const axis = new THREE.Vector3(...manifest.track.direction_axis).normalize();
  const stationX = (manifest.track.start[0] + manifest.track.end[0]) / 2;
  const min = manifest.track.start[0] - 4;
  const max = manifest.track.end[0] + 4;
  const legs = [
    { status: 'approach', from: min, to: stationX, duration: 11, ease: (t) => 1 - Math.pow(1 - t, 3) },
    { status: 'dwell', from: stationX, to: stationX, duration: 3, ease: (t) => 0 },
    { status: 'depart', from: stationX, to: max, duration: 10, ease: (t) => t * t * t },
    { status: 'approach', from: max, to: stationX, duration: 11, ease: (t) => 1 - Math.pow(1 - t, 3) },
    { status: 'dwell', from: stationX, to: stationX, duration: 3, ease: (t) => 0 },
    { status: 'depart', from: stationX, to: min, duration: 10, ease: (t) => t * t * t },
  ];
  const total = legs.reduce((sum, leg) => sum + leg.duration, 0);
  const labels = { approach: '进站', dwell: '停靠', depart: '离站' };
  let phaseIndex = 0;
  let phaseTime = 0;

  function update(dt) {
    phaseTime += dt;
    while (phaseTime >= legs[phaseIndex].duration) {
      phaseTime -= legs[phaseIndex].duration;
      phaseIndex = (phaseIndex + 1) % legs.length;
    }
    const leg = legs[phaseIndex];
    const t = THREE.MathUtils.clamp(phaseTime / leg.duration, 0, 1);
    const x = THREE.MathUtils.lerp(leg.from, leg.to, leg.ease(t));
    train.position.copy(axis).multiplyScalar(x);
    train.position.y = manifest.track.start[1];
    const direction = Math.sign(leg.to - leg.from) || 1;
    const proximity = THREE.MathUtils.clamp(1 - Math.abs(x - stationX) / 15, 0, 1);
    let timeToArrival;
    if (leg.status === 'approach') {
      timeToArrival = leg.duration - phaseTime;
    } else if (leg.status === 'dwell') {
      timeToArrival = 0;
    } else {
      let remaining = leg.duration - phaseTime;
      for (let step = 1; step < legs.length; step++) {
        const next = legs[(phaseIndex + step) % legs.length];
        if (next.status === 'approach') {
          remaining += next.duration;
          break;
        }
        remaining += next.duration;
      }
      timeToArrival = remaining;
    }
    return {
      status: leg.status,
      statusLabel: labels[leg.status],
      positionX: x,
      direction,
      proximity,
      timeToArrival,
      dwellRemaining: leg.status === 'dwell' ? leg.duration - phaseTime : 0,
      travelMin: min,
      travelMax: max,
      cycleDuration: total,
    };
  }
  return { update };
}

async function init() {
  const [manifest, gltf] = await Promise.all([
    fetch('./assets/manifest.json').then((response) => {
      if (!response.ok) throw new Error(`manifest.json HTTP ${response.status}`);
      return response.json();
    }),
    new GLTFLoader().loadAsync('./assets/sea_station.glb'),
  ]);

  const canvas = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = MODES.blue.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(MODES.blue.fog, MODES.blue.fogDensity);
  const camera = new THREE.PerspectiveCamera(43, innerWidth / innerHeight, .1, 260);
  camera.position.set(18, 7.8, 19);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(1, 1.8, -.4);
  controls.enableDamping = true;
  controls.dampingFactor = .055;
  controls.minDistance = 12;
  controls.maxDistance = 68;
  controls.minPolarAngle = .22;
  controls.maxPolarAngle = Math.PI / 2 - .05;
  controls.enablePan = false;
  controls.update();

  scene.add(makeSky());
  const ocean = makeOcean();
  scene.add(ocean.mesh);
  const rain = makeRain();
  scene.add(rain);
  scene.add(gltf.scene);

  const train = gltf.scene.getObjectByName('train_car');
  if (!train) throw new Error('GLB node train_car not found');
  // Static architecture owns the cached shadow map; the moving car stays cheap.
  train.traverse((object) => { if (object.isMesh) object.castShadow = false; });
  const trainMaterials = setupTrainMaterials(train);
  const trainLight = new THREE.PointLight('#ffc47a', 0, 10, 2);
  trainLight.position.set(0, 2.2, 0);
  train.add(trainLight);

  const lampLights = [];
  for (const anchor of Object.values(manifest.lamp_head_anchors)) {
    const light = new THREE.PointLight('#ffbd68', MODES.blue.lamp, 16, 2);
    light.position.set(...anchor);
    // Directional moonlight carries the shadow pass; two point lights stay cheap.
    light.castShadow = false;
    scene.add(light);
    lampLights.push(light);
    ocean.uniforms[light === lampLights[0] ? 'uLampA' : 'uLampB'].value.copy(light.position);
  }

  const hemi = new THREE.HemisphereLight(MODES.blue.hemiSky, MODES.blue.hemiGround, MODES.blue.hemi);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(MODES.blue.sun, MODES.blue.sunIntensity);
  moon.position.set(-18, 28, -22);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.left = -24;
  moon.shadow.camera.right = 24;
  moon.shadow.camera.top = 18;
  moon.shadow.camera.bottom = -18;
  moon.shadow.camera.far = 75;
  moon.shadow.bias = -.0005;
  scene.add(moon);

  const sign = createStationSign(scene, manifest);
  const dashboard = createDashboard(document.getElementById('dashboard'), manifest);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), MODES.blue.bloom, .65, .82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const sky = scene.children.find((object) => object.geometry?.type === 'SphereGeometry');
  let modeName = 'blue';
  let current = structuredClone(MODES.blue);
  const targetColor = new THREE.Color();
  function setMode(name) {
    if (!MODES[name]) throw new Error(`Unknown lighting mode: ${name}`);
    modeName = name;
    for (const button of document.querySelectorAll('.mode')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === name));
    }
    document.getElementById('announcer').textContent = `已切换到${MODES[name].label}`;
  }
  document.querySelectorAll('.mode').forEach((button) => {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  });
  addEventListener('keydown', (event) => {
    if (event.key === '1') setMode('dusk');
    if (event.key === '2') setMode('blue');
    if (event.key === '3') setMode('dawn');
  });

  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
    rain.material.uniforms.uPixelRatio.value = Math.min(devicePixelRatio, 2);
  }
  addEventListener('resize', resize, { passive: true });

  const clock = new THREE.Clock();
  const motion = createTrainMotion(train, manifest, clock);
  const fpsNode = document.getElementById('fps');
  const stateNode = document.getElementById('train-state');
  const errorNode = document.getElementById('error-state');
  let frames = 0;
  let fpsTime = 0;
  let lastState = {};
  let elapsed = 0;

  function animate() {
    const rawDt = clock.getDelta();
    const dt = Math.min(rawDt, .5);
    elapsed += dt;
    const target = MODES[modeName];
    const blend = 1 - Math.exp(-dt * 2.5);
    const blendColor = (key, destination) => {
      targetColor.set(target[key]);
      destination.lerp(targetColor, blend);
    };
    blendColor('top', sky.material.uniforms.uTop.value);
    blendColor('horizon', sky.material.uniforms.uHorizon.value);
    blendColor('sun', sky.material.uniforms.uSun.value);
    blendColor('seaDeep', ocean.uniforms.uDeep.value);
    blendColor('seaLight', ocean.uniforms.uLight.value);
    blendColor('highlight', ocean.uniforms.uHighlight.value);
    blendColor('fog', scene.fog.color);
    blendColor('hemiSky', hemi.color);
    blendColor('hemiGround', hemi.groundColor);
    blendColor('sun', moon.color);
    current.fogDensity = THREE.MathUtils.lerp(current.fogDensity, target.fogDensity, blend);
    current.hemi = THREE.MathUtils.lerp(current.hemi, target.hemi, blend);
    current.sunIntensity = THREE.MathUtils.lerp(current.sunIntensity, target.sunIntensity, blend);
    current.exposure = THREE.MathUtils.lerp(current.exposure, target.exposure, blend);
    current.lamp = THREE.MathUtils.lerp(current.lamp, target.lamp, blend);
    current.bloom = THREE.MathUtils.lerp(current.bloom, target.bloom, blend);
    scene.fog.density = current.fogDensity;
    ocean.uniforms.uFogColor.value.copy(scene.fog.color);
    ocean.uniforms.uFogDensity.value = scene.fog.density;
    hemi.intensity = current.hemi;
    moon.intensity = current.sunIntensity;
    renderer.toneMappingExposure = current.exposure;
    bloom.strength = current.bloom;
    lampLights.forEach((light) => { light.intensity = current.lamp; });

    ocean.uniforms.uTime.value = elapsed;
    rain.material.uniforms.uTime.value = elapsed;
    lastState = motion.update(dt);
    const cabinGlow = lastState.status === 'dwell'
      ? THREE.MathUtils.smoothstep(lastState.dwellRemaining, 0, .45)
      : 0;
    trainLight.intensity = cabinGlow * 18;
    if (trainMaterials.windowMaterial) trainMaterials.windowMaterial.emissiveIntensity = .05 + cabinGlow * 2.8;
    if (trainMaterials.creamMaterial) trainMaterials.creamMaterial.emissiveIntensity = cabinGlow * .22;

    sign.update(elapsed, lastState);
    dashboard.update(elapsed, dt, lastState);
    controls.update();
    composer.render();

    frames++;
    fpsTime += rawDt;
    const statusText = lastState.statusLabel;
    if (stateNode.textContent !== statusText) stateNode.textContent = statusText;
    if (fpsTime >= .5) {
      fpsNode.textContent = String(Math.round(frames / fpsTime));
      frames = 0;
      fpsTime = 0;
    }
  }

  // A small, read-only-friendly test surface for browser verification.
  window.__SEA_STATION__ = {
    manifest,
    getState: () => ({ ...lastState, mode: modeName, trainY: train.position.y, errors: [...window.__stationErrors] }),
    setMode,
    getObjectNames: () => {
      const names = [];
      scene.traverse((object) => names.push(object.name));
      return names;
    },
    getDiagnostics: () => ({
      signPosition: sign.mesh.position.toArray(),
      signNormal: sign.mesh.getWorldDirection(new THREE.Vector3()).toArray(),
      signTextureUUID: sign.texture.uuid,
      signCanvas: [sign.texture.image.width, sign.texture.image.height],
      lampIntensities: lampLights.map((light) => light.intensity),
      cachedShadows: !renderer.shadowMap.autoUpdate,
      maxPolarAngle: controls.maxPolarAngle,
      cameraPolarAngle: controls.getPolarAngle(),
    }),
  };

  document.getElementById('loading').classList.add('done');
  errorNode.textContent = window.__stationErrors.length ? '异常' : '正常';
  errorNode.classList.toggle('bad', window.__stationErrors.length > 0);
  renderer.setAnimationLoop(animate);
}

// Deliberately no catch: failures reach window.onerror / unhandledrejection and the HUD.
init();
