import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import {
  WATER_VERTEX_SHADER,
  WATER_FRAGMENT_SHADER,
  ATMOSPHERE_VERTEX_SHADER,
  ATMOSPHERE_FRAGMENT_SHADER,
  PARTICLE_VERTEX_SHADER,
  PARTICLE_FRAGMENT_SHADER,
  GLASS_RIM_VERTEX_SHADER,
  GLASS_RIM_FRAGMENT_SHADER,
} from "./shaders.js";
import { createPlaqueTexture, createSkyTexture, createCloudTexture, createHUD } from "./canvas-ui.js";
import { adaptPixelRatio } from "./adaptive-dpr.js";

const CONFIG = Object.freeze({
  glass: Object.freeze({ transmission: 0.96, ior: 1.52, thickness: 1.8, roughness: 0.05, clearcoat: 1.0 }),
  bloom: Object.freeze({ strength: 0.75, radius: 0.55, threshold: 1.15 }),
  maxPixelRatio: 1.75,
  mobilePixelRatio: 1.25,
  shadowSize: 2048,
  particleCount: 720,
  fireflyCount: 132,
});

const MODE_PRESETS = {
  day: {
    label: "白昼晴空", weather: "Clear", wind: "1.4 m/s", light: "High",
    ambient: 0x9fb8c4, ambientIntensity: 0.90,
    hemiSky: 0xb9d9e8, hemiGround: 0x5b4632, hemiIntensity: 2.0,
    sun: 0xffe0a3, sunIntensity: 3.8,
    fog: 0x69808a, fogDensity: 0.012,
    tint: 0xb8d8df, aurora: 0, day: 1, storm: 0,
    waterDeep: 0x1f6574, waterShallow: 0x77c5c4, foam: 0xd8f5ed,
    window: 0.25, firefly: 0.03, dust: 0.08, exposure: 1.15,
  },
  aurora: {
    label: "极光之夜", weather: "Aurora", wind: "0.8 m/s", light: "Low",
    ambient: 0x35576b, ambientIntensity: 0.42,
    hemiSky: 0x3d6f86, hemiGround: 0x1d241f, hemiIntensity: 0.92,
    sun: 0xa9c9e8, sunIntensity: 1.15,
    fog: 0x0a1b25, fogDensity: 0.026,
    tint: 0x4e8f92, aurora: 1, day: 0, storm: 0,
    waterDeep: 0x0b3f4d, waterShallow: 0x3da6a1, foam: 0xb6eee1,
    window: 3.0, firefly: 0.95, dust: 0.58, exposure: 1.08,
  },
  storm: {
    label: "暴风雪", weather: "Snow", wind: "6.2 m/s", light: "Very low",
    ambient: 0x586874, ambientIntensity: 0.58,
    hemiSky: 0x718491, hemiGround: 0x2b302e, hemiIntensity: 1.05,
    sun: 0xc4d4de, sunIntensity: 0.62,
    fog: 0x36454f, fogDensity: 0.060,
    tint: 0x9aabb2, aurora: 0.05, day: 0.08, storm: 1,
    waterDeep: 0x244b59, waterShallow: 0x6d939d, foam: 0xe2edf0,
    window: 4.8, firefly: 0.08, dust: 0.92, exposure: 0.92,
  },
};

const VIEW_PRESETS = {
  overview: { position: new THREE.Vector3(7.2, 5.6, 11.6), target: new THREE.Vector3(0, 2.35, 0) },
  lighthouse: { position: new THREE.Vector3(2.65, 3.75, 4.25), target: new THREE.Vector3(-0.45, 2.62, -0.35) },
  waterfall: { position: new THREE.Vector3(3.15, 2.72, 4.55), target: new THREE.Vector3(0.82, 1.55, 0.92) },
};

const ui = {
  loading: document.getElementById("loading"),
  loadingCopy: document.getElementById("loading-copy"),
  progress: document.getElementById("progress-bar"),
  error: document.getElementById("error"),
  errorCopy: document.getElementById("error-copy"),
  modeLabel: document.getElementById("mode-label"),
  clock: document.getElementById("clock"),
  weather: document.getElementById("weather"),
  wind: document.getElementById("wind"),
  light: document.getElementById("light"),
  renderState: document.getElementById("render-state"),
};

let renderer;
let dracoLoader;
let scene;
let camera;
let controls;
let composer;
let bloomPass;
let outputPass;
let pmrem;
let environmentTarget;
let hud;
let plaque;
let sky;
let clouds;
let baseRoot;
let manifest;
let glass;
let atmosphere;
let terrainMaterial;
let waterMaterials = [];
let windowMaterial;
let lighthouseLight;
let fireflyMaterial;
let dustMaterial;
let dustPoints;
let fireflyPoints;
let fireflyCurves = [];
let windUniform = { value: 0 };
let cloudShadowUniforms = {};
let mode = "aurora";
let view = "overview";
let ready = false;
let baseLoaded = false;
let lastImpulse = 0;
let impulseEnergy = 0;
let cameraTween = null;
let elapsed = 0;
let lastPlaqueSecond = -1;
let pixelRatio = 1;
let frameAverage = 16.7;
let frameSamples = 0;
let dragState = null;
let lastDragImpulseAt = 0;
let disposed = false;

const cameraGoal = VIEW_PRESETS.overview.position.clone();
const targetGoal = VIEW_PRESETS.overview.target.clone();
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const pickTargets = [];
const tempObject = new THREE.Object3D();
const tempColor = new THREE.Color();
const ballCenter = new THREE.Vector3(0, 3.15, 0);
const ballRadius = 2.35;

const current = {
  ambient: new THREE.Color(MODE_PRESETS.aurora.ambient),
  ambientIntensity: MODE_PRESETS.aurora.ambientIntensity,
  hemiSky: new THREE.Color(MODE_PRESETS.aurora.hemiSky),
  hemiGround: new THREE.Color(MODE_PRESETS.aurora.hemiGround),
  hemiIntensity: MODE_PRESETS.aurora.hemiIntensity,
  sun: new THREE.Color(MODE_PRESETS.aurora.sun),
  sunIntensity: MODE_PRESETS.aurora.sunIntensity,
  fog: new THREE.Color(MODE_PRESETS.aurora.fog),
  fogDensity: MODE_PRESETS.aurora.fogDensity,
  tint: new THREE.Color(MODE_PRESETS.aurora.tint),
  aurora: MODE_PRESETS.aurora.aurora,
  day: MODE_PRESETS.aurora.day,
  storm: MODE_PRESETS.aurora.storm,
  waterDeep: new THREE.Color(MODE_PRESETS.aurora.waterDeep),
  waterShallow: new THREE.Color(MODE_PRESETS.aurora.waterShallow),
  foam: new THREE.Color(MODE_PRESETS.aurora.foam),
  window: MODE_PRESETS.aurora.window,
  firefly: MODE_PRESETS.aurora.firefly,
  dust: MODE_PRESETS.aurora.dust,
  exposure: MODE_PRESETS.aurora.exposure,
};

function setProgress(value, message) {
  ui.progress.style.width = `${value}%`;
  if (message) ui.loadingCopy.textContent = message;
}

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function smoothstep(min, max, value) {
  const t = THREE.MathUtils.clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

function terrainHeight(x, z) {
  const radius = Math.sqrt(x * x + z * z);
  const hill = 0.42 * Math.exp(-((x + 0.42) ** 2 + (z + 0.30) ** 2) / 0.34);
  const ledge = 0.28 * Math.exp(-((x - 0.76) ** 2 + (z - 0.92) ** 2) / 0.13);
  const ridge = 0.13 * Math.sin(x * 3.4 + z * 1.7) + 0.08 * Math.cos(z * 4.1 - x * 1.2);
  return 1.53 + hill + ledge + ridge - radius * 0.055;
}

function createTerrainTop() {
  const segments = 96;
  const rings = 30;
  const radius = 1.64;
  const positions = [0, terrainHeight(0, 0), 0];
  const uvs = [0.5, 0.5];
  const colors = [];
  const grass = new THREE.Color(0x506f3f);
  const moss = new THREE.Color(0x6f874f);
  const rock = new THREE.Color(0x777064);
  const snow = new THREE.Color(0xd9e6e1);
  const centerColor = grass.clone().lerp(moss, 0.35);
  colors.push(centerColor.r, centerColor.g, centerColor.b);

  for (let ring = 1; ring <= rings; ring += 1) {
    const r = radius * ring / rings;
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = segment / segments * Math.PI * 2;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const y = terrainHeight(x, z);
      positions.push(x, y, z);
      uvs.push(x / (radius * 2) + 0.5, z / (radius * 2) + 0.5);
      const variation = 0.5 + 0.5 * Math.sin(x * 8.3 + z * 5.7);
      tempColor.copy(grass).lerp(moss, variation * 0.55);
      const rocky = smoothstep(1.45, 1.64, r) * 0.65;
      tempColor.lerp(rock, rocky);
      tempColor.lerp(snow, smoothstep(1.86, 2.06, y) * 0.85);
      colors.push(tempColor.r, tempColor.g, tempColor.b);
    }
  }

  const indices = [];
  for (let segment = 0; segment < segments; segment += 1) {
    indices.push(0, 1 + (segment + 1) % segments, 1 + segment);
  }
  for (let ring = 1; ring < rings; ring += 1) {
    const innerStart = 1 + (ring - 1) * segments;
    const outerStart = 1 + ring * segments;
    for (let segment = 0; segment < segments; segment += 1) {
      const next = (segment + 1) % segments;
      indices.push(innerStart + segment, innerStart + next, outerStart + next);
      indices.push(innerStart + segment, outerStart + next, outerStart + segment);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createTerrainSide() {
  const segments = 96;
  const profile = [
    { radius: 1.64, drop: 0.0 },
    { radius: 1.52, drop: 0.16 },
    { radius: 1.34, drop: 0.35 },
    { radius: 1.10, drop: 0.53 },
    { radius: 0.78, drop: 0.66 },
    { radius: 0.42, drop: 0.74 },
    { radius: 0.12, drop: 0.79 },
  ];
  const positions = [];
  const colors = [];
  const indices = [];
  const palette = [0x665f52, 0x756a57, 0x514d45, 0x85755c, 0x474945, 0x615646, 0x3b3d38];

  profile.forEach((ring, ringIndex) => {
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = segment / segments * Math.PI * 2;
      const irregular = 1 + Math.sin(angle * 7 + ringIndex * 1.8) * 0.025;
      const x = Math.cos(angle) * ring.radius * irregular;
      const z = Math.sin(angle) * ring.radius * irregular;
      const top = terrainHeight(Math.cos(angle) * 1.64, Math.sin(angle) * 1.64);
      let y = top - ring.drop + Math.sin(angle * 11 + ringIndex) * 0.018;
      const waterfallAngle = Math.atan2(1.0, 0.8);
      const angularDistance = Math.abs(Math.atan2(Math.sin(angle - waterfallAngle), Math.cos(angle - waterfallAngle)));
      if (ringIndex > 0 && angularDistance < 0.30) {
        y -= (1.0 - angularDistance / 0.30) * 0.24 * (1.0 - ringIndex / (profile.length - 1) * 0.45);
      }
      positions.push(x, y, z);
      tempColor.setHex(palette[ringIndex]);
      tempColor.multiplyScalar(0.88 + 0.18 * (0.5 + 0.5 * Math.sin(angle * 13 + ringIndex)));
      colors.push(tempColor.r, tempColor.g, tempColor.b);
    }
  });

  for (let ring = 0; ring < profile.length - 1; ring += 1) {
    for (let segment = 0; segment < segments; segment += 1) {
      const next = (segment + 1) % segments;
      const a = ring * segments + segment;
      const b = ring * segments + next;
      const c = (ring + 1) * segments + next;
      const d = (ring + 1) * segments + segment;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addCloudShadows(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCloudMap = { value: clouds.texture };
    shader.uniforms.uCloudOffset = cloudShadowUniforms.offset;
    shader.uniforms.uCloudStrength = cloudShadowUniforms.strength;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTerrainWorld;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvTerrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uCloudMap;\nuniform vec2 uCloudOffset;\nuniform float uCloudStrength;\nvarying vec3 vTerrainWorld;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 cloudUv = vTerrainWorld.xz * 0.24 + uCloudOffset;
        float cloudShadow = texture2D(uCloudMap, fract(cloudUv)).r;
        diffuseColor.rgb *= 1.0 - cloudShadow * uCloudStrength;
      `);
  };
  material.customProgramCacheKey = () => "terrain-cloud-shadow-v1";
}

function createTerrain() {
  const root = new THREE.Group();
  root.name = "FloatingIsland";

  terrainMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0 });
  addCloudShadows(terrainMaterial);
  const top = new THREE.Mesh(createTerrainTop(), terrainMaterial);
  top.name = "MossAndStoneTerrain";
  top.castShadow = true;
  top.receiveShadow = true;
  root.add(top);

  const sideMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, metalness: 0.0, flatShading: true });
  const side = new THREE.Mesh(createTerrainSide(), sideMaterial);
  side.name = "StrataCliff";
  side.castShadow = true;
  side.receiveShadow = true;
  root.add(side);

  const rootMaterial = new THREE.MeshStandardMaterial({ color: 0x4b3928, roughness: 1.0 });
  const random = seededRandom(91);
  for (let i = 0; i < 9; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 0.55 + random() * 0.75;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = terrainHeight(x, z) - 0.56 - random() * 0.12;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, y, z),
      new THREE.Vector3(x * 1.08 + 0.05, y - 0.16, z * 1.06),
      new THREE.Vector3(x * 1.02 - 0.04, y - 0.34, z * 0.98),
      new THREE.Vector3(x * 0.92, y - 0.46, z * 0.90),
    ]);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.018 + random() * 0.012, 5, false), rootMaterial);
    mesh.castShadow = true;
    root.add(mesh);
  }

  const floatingRockGeometry = new THREE.DodecahedronGeometry(1, 0);
  const floatingRockMaterial = new THREE.MeshStandardMaterial({ color: 0x5d5b52, roughness: 0.96, flatShading: true });
  const floatingRocks = new THREE.InstancedMesh(floatingRockGeometry, floatingRockMaterial, 14);
  for (let i = 0; i < 14; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 1.75 + random() * 0.32;
    tempObject.position.set(Math.cos(angle) * radius, 1.12 + random() * 0.55, Math.sin(angle) * radius);
    tempObject.rotation.set(random() * 3, random() * 3, random() * 3);
    const scale = 0.035 + random() * 0.075;
    tempObject.scale.set(scale, scale * (0.7 + random() * 0.6), scale);
    tempObject.updateMatrix();
    floatingRocks.setMatrixAt(i, tempObject.matrix);
  }
  floatingRocks.castShadow = true;
  root.add(floatingRocks);
  return root;
}

function createPineTrees() {
  const root = new THREE.Group();
  root.name = "InstancedPineForest";
  const random = seededRandom(2077);
  const count = 74;
  const trunkGeometry = new THREE.CylinderGeometry(0.026, 0.042, 0.34, 6);
  const foliageGeometry = new THREE.ConeGeometry(0.23, 0.62, 7);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x5a402b, roughness: 0.95 });
  const foliageMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
  const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, count);
  const layers = [0, 1, 2].map(() => new THREE.InstancedMesh(foliageGeometry, foliageMaterial, count));
  let placed = 0;
  let attempts = 0;
  while (placed < count && attempts < 2000) {
    attempts += 1;
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * 1.47;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (Math.hypot(x + 0.45, z + 0.35) < 0.43) continue;
    if (Math.hypot(x - 0.78, z - 0.62) < 0.34) continue;
    if (x > 0.55 && z > 0.70) continue;
    const y = terrainHeight(x, z);
    const scale = 0.62 + random() * 0.72;
    tempObject.position.set(x, y + 0.17 * scale, z);
    tempObject.rotation.set(0, random() * Math.PI * 2, 0);
    tempObject.scale.setScalar(scale);
    tempObject.updateMatrix();
    trunks.setMatrixAt(placed, tempObject.matrix);
    layers.forEach((layer, layerIndex) => {
      const layerScale = scale * (1 - layerIndex * 0.20);
      tempObject.position.set(x, y + scale * (0.42 + layerIndex * 0.20), z);
      tempObject.scale.set(layerScale, layerScale * (1 - layerIndex * 0.08), layerScale);
      tempObject.updateMatrix();
      layer.setMatrixAt(placed, tempObject.matrix);
      tempColor.setHex(0x3d663f).lerp(new THREE.Color(0x719059), random() * 0.45);
      layer.setColorAt(placed, tempColor);
    });
    placed += 1;
  }
  trunks.count = placed;
  layers.forEach((layer) => {
    layer.count = placed;
    layer.castShadow = true;
    layer.receiveShadow = true;
    if (layer.instanceColor) layer.instanceColor.needsUpdate = true;
  });
  trunks.castShadow = true;
  root.add(trunks, ...layers);
  return root;
}

function createGrass() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -0.025, 0, 0, 0.025, 0, 0, 0.012, 0.20, 0, 0, 0.28, 0,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uWindTime;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float phase = instanceMatrix[3].x * 4.7 + instanceMatrix[3].z * 3.9;
          transformed.x += sin(uWindTime * 1.9 + phase) * position.y * position.y * 0.34;
          transformed.z += cos(uWindTime * 1.4 + phase) * position.y * position.y * 0.18;
        #endif
      `);
  };
  material.customProgramCacheKey = () => "grass-wind-v1";
  const count = 860;
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const random = seededRandom(808);
  for (let i = 0; i < count; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * 1.5;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    tempObject.position.set(x, terrainHeight(x, z) + 0.005, z);
    tempObject.rotation.set(0, random() * Math.PI * 2, 0);
    tempObject.scale.setScalar(0.55 + random() * 0.85);
    tempObject.updateMatrix();
    mesh.setMatrixAt(i, tempObject.matrix);
    tempColor.setHex(0x6f8d49).lerp(new THREE.Color(0xa0ad68), random() * 0.5);
    mesh.setColorAt(i, tempColor);
  }
  mesh.receiveShadow = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function createMushrooms() {
  const root = new THREE.Group();
  root.name = "GlowingMushroomClusters";
  const count = 42;
  const stemGeometry = new THREE.CylinderGeometry(0.014, 0.021, 0.11, 6);
  const capGeometry = new THREE.SphereGeometry(0.075, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const stemMaterial = new THREE.MeshStandardMaterial({ color: 0xc7c0a1, roughness: 0.8 });
  const capMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0x36d6b1, emissiveIntensity: 3.2, roughness: 0.35,
  });
  const stems = new THREE.InstancedMesh(stemGeometry, stemMaterial, count);
  const caps = new THREE.InstancedMesh(capGeometry, capMaterial, count);
  const random = seededRandom(5150);
  for (let i = 0; i < count; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 0.45 + Math.sqrt(random()) * 0.95;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = terrainHeight(x, z);
    const scale = 0.65 + random() * 0.85;
    tempObject.position.set(x, y + 0.055 * scale, z);
    tempObject.rotation.set(0, random() * Math.PI * 2, 0);
    tempObject.scale.setScalar(scale);
    tempObject.updateMatrix();
    stems.setMatrixAt(i, tempObject.matrix);
    tempObject.position.y = y + 0.115 * scale;
    tempObject.scale.set(scale, scale * 0.55, scale);
    tempObject.updateMatrix();
    caps.setMatrixAt(i, tempObject.matrix);
    tempColor.setHex(0x8fffe1).lerp(new THREE.Color(0xd7fff1), random() * 0.5);
    caps.setColorAt(i, tempColor);
  }
  caps.castShadow = false;
  if (caps.instanceColor) caps.instanceColor.needsUpdate = true;
  root.add(stems, caps);
  return root;
}

function createWaterMaterial({ wave = 0.035, flow = 1.0, opacity = 0.78, depthWrite = false, depthTest = true } = {}) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWaveStrength: { value: wave },
      uFlow: { value: flow },
      uDeepColor: { value: current.waterDeep.clone() },
      uShallowColor: { value: current.waterShallow.clone() },
      uFoamColor: { value: current.foam.clone() },
      uOpacity: { value: opacity },
      uStorm: { value: 0 },
    },
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite,
    depthTest,
    side: THREE.DoubleSide,
  });
  waterMaterials.push(material);
  return material;
}

function createWaterfallCurve() {
  const topX = 0.84;
  const topZ = 1.07;
  const topY = terrainHeight(topX, topZ) + 0.035;
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.70, terrainHeight(0.70, 0.08) + 0.035, 0.08),
    new THREE.Vector3(0.75, terrainHeight(0.75, 0.42) + 0.035, 0.42),
    new THREE.Vector3(0.81, terrainHeight(0.81, 0.78) + 0.035, 0.78),
    new THREE.Vector3(topX, topY, topZ),
    new THREE.Vector3(0.78, 1.50, 1.04),
    new THREE.Vector3(0.60, 1.25, 0.88),
    new THREE.Vector3(0.48, 1.08, 0.66),
  ]);
}

function createWaterfall() {
  const root = new THREE.Group();
  root.name = "Waterfall";
  const curve = createWaterfallCurve();
  const waterColumn = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 64, 0.115, 12, false),
    createWaterMaterial({ wave: 0.030, flow: 2.0, opacity: 0.92, depthWrite: false, depthTest: false }),
  );
  waterColumn.name = "ContinuousWaterColumn";
  waterColumn.renderOrder = 4;
  root.add(waterColumn);

  const foamCore = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 64, 0.026, 6, false),
    new THREE.MeshBasicMaterial({
      color: 0xcffef5,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  foamCore.name = "ContinuousFoamCore";
  foamCore.renderOrder = 5;
  root.add(foamCore);

  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(0.31, 32),
    createWaterMaterial({ wave: 0.012, flow: 0.4, opacity: 0.72 }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0.78, terrainHeight(0.78, 0.48) + 0.032, 0.48);
  pool.renderOrder = 3;
  root.add(pool);

  const mistGeometry = new THREE.BufferGeometry();
  const mistPositions = [];
  const random = seededRandom(313);
  for (let i = 0; i < 54; i += 1) {
    mistPositions.push(0.50 + (random() - 0.5) * 0.38, 1.00 + random() * 0.20, 0.70 + (random() - 0.5) * 0.24);
  }
  mistGeometry.setAttribute("position", new THREE.Float32BufferAttribute(mistPositions, 3));
  const mist = new THREE.Points(mistGeometry, new THREE.PointsMaterial({
    color: 0xc9eee8, size: 0.035, transparent: true, opacity: 0.24, depthWrite: false,
  }));
  root.add(mist);

  const pick = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 1.18, 0.62),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
  );
  pick.position.set(0.68, 1.42, 0.90);
  pick.userData.view = "waterfall";
  pick.name = "WaterfallPick";
  root.add(pick);
  pickTargets.push(pick);
  return root;
}

function createLighthouse() {
  const root = new THREE.Group();
  root.name = "Lighthouse";
  root.position.set(-0.45, terrainHeight(-0.45, -0.35), -0.35);
  const stone = new THREE.MeshStandardMaterial({ color: 0x8c8878, roughness: 0.9 });
  const plaster = new THREE.MeshStandardMaterial({ color: 0xd8d0b8, roughness: 0.78 });
  const brass = new THREE.MeshStandardMaterial({ color: 0x8f6834, metalness: 0.82, roughness: 0.3 });
  const roofMaterial = new THREE.MeshStandardMaterial({ color: 0x283b3d, metalness: 0.55, roughness: 0.38 });
  windowMaterial = new THREE.MeshStandardMaterial({
    color: 0xffd58a, emissive: 0xffa63d, emissiveIntensity: current.window, roughness: 0.25,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.34, 0.16, 12), stone);
  base.position.y = 0.08;
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.235, 0.88, 14), plaster);
  tower.position.y = 0.57;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.026, 8, 28), brass);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.73;
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.055, 16), brass);
  gallery.position.y = 1.02;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.23, 12), windowMaterial);
  lantern.position.y = 1.16;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.255, 0.22, 14), roofMaterial);
  roof.position.y = 1.385;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), brass);
  finial.position.y = 1.52;

  [base, tower, band, gallery, lantern, roof, finial].forEach((mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  });

  for (let i = 0; i < 4; i += 1) {
    const angle = i * Math.PI / 2;
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.25, 0.018), brass);
    mullion.position.set(Math.cos(angle) * 0.172, 1.16, Math.sin(angle) * 0.172);
    root.add(mullion);
  }

  lighthouseLight = new THREE.PointLight(0xffb35c, current.window * 1.25, 4.8, 2);
  lighthouseLight.position.y = 1.18;
  lighthouseLight.castShadow = false;
  root.add(lighthouseLight);

  const pick = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 1.65, 0.72),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
  );
  pick.position.y = 0.78;
  pick.userData.view = "lighthouse";
  pick.name = "LighthousePick";
  root.add(pick);
  pickTargets.push(pick);
  return root;
}

function createFireflies() {
  fireflyCurves = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.2, 2.15, 0.2), new THREE.Vector3(-0.7, 2.75, 0.9),
      new THREE.Vector3(0.3, 2.55, 1.15), new THREE.Vector3(1.15, 2.05, 0.45),
      new THREE.Vector3(0.65, 1.85, -0.8), new THREE.Vector3(-0.55, 2.05, -1.0),
    ], true, "catmullrom", 0.5),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.35, 2.6, -0.3), new THREE.Vector3(-0.4, 3.35, 0.1),
      new THREE.Vector3(0.65, 3.15, -0.55), new THREE.Vector3(1.25, 2.45, 0.25),
      new THREE.Vector3(0.15, 2.0, 1.1), new THREE.Vector3(-1.0, 2.2, 0.8),
    ], true, "catmullrom", 0.5),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.9, 1.95, 1.0), new THREE.Vector3(0.1, 2.35, 1.3),
      new THREE.Vector3(1.15, 2.8, 0.55), new THREE.Vector3(0.85, 3.45, -0.45),
      new THREE.Vector3(-0.35, 3.2, -1.05), new THREE.Vector3(-1.25, 2.5, -0.45),
    ], true, "catmullrom", 0.5),
  ];
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(CONFIG.fireflyCount * 3);
  const seeds = new Float32Array(CONFIG.fireflyCount);
  const sizes = new Float32Array(CONFIG.fireflyCount);
  const random = seededRandom(777);
  for (let i = 0; i < CONFIG.fireflyCount; i += 1) {
    seeds[i] = random();
    sizes[i] = 0.16 + random() * 0.22;
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  fireflyMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uImpulse: { value: 0 },
      uStorm: { value: 0 },
      uColor: { value: new THREE.Color(0xdfff9a) },
      uOpacity: { value: current.firefly },
    },
    vertexShader: PARTICLE_VERTEX_SHADER,
    fragmentShader: PARTICLE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  fireflyPoints = new THREE.Points(geometry, fireflyMaterial);
  fireflyPoints.frustumCulled = false;
  fireflyPoints.renderOrder = 6;
  return fireflyPoints;
}

function createDust() {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(CONFIG.particleCount * 3);
  const velocities = new Float32Array(CONFIG.particleCount * 3);
  const seeds = new Float32Array(CONFIG.particleCount);
  const sizes = new Float32Array(CONFIG.particleCount);
  const random = seededRandom(1201);
  for (let i = 0; i < CONFIG.particleCount; i += 1) {
    const offset = i * 3;
    let x, y, z;
    do {
      x = (random() - 0.5) * 4.2;
      y = (random() - 0.5) * 4.2;
      z = (random() - 0.5) * 4.2;
    } while (x * x + y * y + z * z > 4.15 * 4.15);
    positions[offset] = x;
    positions[offset + 1] = y + ballCenter.y;
    positions[offset + 2] = z;
    seeds[i] = random();
    sizes[i] = 0.08 + random() * 0.14;
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.userData.velocities = velocities;
  dustMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uImpulse: { value: 0 },
      uStorm: { value: 0 },
      uColor: { value: new THREE.Color(0xcfe8ef) },
      uOpacity: { value: current.dust },
    },
    vertexShader: PARTICLE_VERTEX_SHADER,
    fragmentShader: PARTICLE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  dustPoints = new THREE.Points(geometry, dustMaterial);
  dustPoints.frustumCulled = false;
  dustPoints.renderOrder = 5;
  return dustPoints;
}

function createGlassAndAtmosphere() {
  const glassGeometry = new THREE.SphereGeometry(ballRadius, 96, 64);
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xe8f7fb,
    metalness: 0.0,
    roughness: CONFIG.glass.roughness,
    transmission: CONFIG.glass.transmission,
    thickness: CONFIG.glass.thickness,
    ior: CONFIG.glass.ior,
    clearcoat: CONFIG.glass.clearcoat,
    clearcoatRoughness: 0.035,
    envMapIntensity: 1.05,
    attenuationColor: new THREE.Color(0xb7e3e8),
    attenuationDistance: 5.5,
    transparent: true,
    opacity: 1.0,
    side: THREE.FrontSide,
    depthWrite: false,
  });
  glass = new THREE.Mesh(glassGeometry, glassMaterial);
  glass.name = "CrystalShell";
  glass.position.copy(ballCenter);
  glass.renderOrder = 10;
  glass.castShadow = false;
  glass.receiveShadow = false;

  const rim = new THREE.Mesh(
    new THREE.SphereGeometry(ballRadius + 0.008, 72, 48),
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x9fdfe8) },
        uIntensity: { value: 0.38 },
      },
      vertexShader: GLASS_RIM_VERTEX_SHADER,
      fragmentShader: GLASS_RIM_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    }),
  );
  rim.name = "CrystalFresnelRim";
  rim.position.copy(ballCenter);
  rim.renderOrder = 11;

  const atmosphereMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uSkyTexture: { value: sky.texture },
      uCloudTexture: { value: clouds.texture },
      uTime: { value: 0 },
      uAurora: { value: current.aurora },
      uDay: { value: current.day },
      uStorm: { value: current.storm },
      uTint: { value: current.tint.clone() },
    },
    vertexShader: ATMOSPHERE_VERTEX_SHADER,
    fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
    side: THREE.BackSide,
    transparent: false,
    depthWrite: true,
  });
  atmosphere = new THREE.Mesh(new THREE.SphereGeometry(ballRadius - 0.055, 64, 40), atmosphereMaterial);
  atmosphere.name = "InnerSkyDome";
  atmosphere.position.copy(ballCenter);
  atmosphere.renderOrder = 1;
  return { glass, atmosphere, rim };
}

function updateModeUI() {
  const preset = MODE_PRESETS[mode];
  document.querySelectorAll("[data-mode]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  });
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  });
  ui.modeLabel.textContent = preset.label;
  ui.weather.textContent = preset.weather;
  ui.wind.textContent = preset.wind;
  ui.light.textContent = preset.light;
}

function setMode(nextMode) {
  if (!MODE_PRESETS[nextMode]) return;
  mode = nextMode;
  sky.update(mode);
  if (pmrem && environmentTarget) {
    const nextEnvironment = pmrem.fromEquirectangular(sky.texture);
    scene.environment = nextEnvironment.texture;
    environmentTarget.dispose();
    environmentTarget = nextEnvironment;
  }
  updateModeUI();
  updatePlaque(true);
}

function setView(nextView, immediate = false) {
  const preset = VIEW_PRESETS[nextView];
  if (!preset) return;
  view = nextView;
  cameraGoal.copy(preset.position);
  targetGoal.copy(preset.target);
  if (nextView === "overview" && window.innerWidth < 720) targetGoal.y = 1.9;
  hud.setFocus(nextView === "overview" ? 0.55 : 1, nextView === "overview" ? "" : nextView);
  updateModeUI();
  if (immediate) {
    cameraTween = null;
    camera.position.copy(cameraGoal);
    controls.target.copy(targetGoal);
    controls.update();
  } else {
    cameraTween = {
      startedAt: performance.now(),
      duration: 1300,
      fromPosition: camera.position.clone(),
      fromTarget: controls.target.clone(),
    };
  }
}

function applyImpulse(strength = 1) {
  lastImpulse = strength;
  impulseEnergy = Math.max(impulseEnergy, strength);
  const positions = dustPoints.geometry.attributes.position.array;
  const velocities = dustPoints.geometry.userData.velocities;
  for (let i = 0; i < CONFIG.particleCount; i += 1) {
    const offset = i * 3;
    const angle = Math.random() * Math.PI * 2;
    const force = strength * (0.45 + Math.random() * 1.25);
    velocities[offset] += Math.cos(angle) * force;
    velocities[offset + 1] += (0.35 + Math.random()) * force;
    velocities[offset + 2] += Math.sin(angle) * force;
    positions[offset + 1] += Math.random() * 0.025 * strength;
  }
  dustPoints.geometry.attributes.position.needsUpdate = true;
  hud.pulse(strength);
}

function updatePlaque(force = false) {
  const now = new Date();
  const second = now.getSeconds();
  if (!force && second === lastPlaqueSecond) return;
  lastPlaqueSecond = second;
  plaque.update({ time: now, mode, worldName: "Aetherwild" });
  ui.clock.textContent = now.toLocaleTimeString("zh-CN", { hour12: false });
}

function updateEnvironment(dt) {
  const target = MODE_PRESETS[mode];
  const alpha = 1 - Math.exp(-dt * 2.25);
  current.ambient.lerp(tempColor.setHex(target.ambient), alpha);
  current.hemiSky.lerp(tempColor.setHex(target.hemiSky), alpha);
  current.hemiGround.lerp(tempColor.setHex(target.hemiGround), alpha);
  current.sun.lerp(tempColor.setHex(target.sun), alpha);
  current.fog.lerp(tempColor.setHex(target.fog), alpha);
  current.tint.lerp(tempColor.setHex(target.tint), alpha);
  current.waterDeep.lerp(tempColor.setHex(target.waterDeep), alpha);
  current.waterShallow.lerp(tempColor.setHex(target.waterShallow), alpha);
  current.foam.lerp(tempColor.setHex(target.foam), alpha);
  for (const key of ["ambientIntensity", "hemiIntensity", "sunIntensity", "fogDensity", "aurora", "day", "storm", "window", "firefly", "dust", "exposure"]) {
    current[key] = THREE.MathUtils.lerp(current[key], target[key], alpha);
  }

  const ambient = scene.getObjectByName("AmbientLight");
  const hemi = scene.getObjectByName("HemisphereLight");
  const sun = scene.getObjectByName("KeyLight");
  const dayFill = scene.getObjectByName("DayInteriorFill");
  if (ambient) {
    ambient.color.copy(current.ambient);
    ambient.intensity = current.ambientIntensity;
  }
  if (hemi) {
    hemi.color.copy(current.hemiSky);
    hemi.groundColor.copy(current.hemiGround);
    hemi.intensity = current.hemiIntensity;
  }
  if (sun) {
    sun.color.copy(current.sun);
    sun.intensity = current.sunIntensity;
  }
  if (dayFill) dayFill.intensity = current.day * 1.15;
  scene.fog.color.copy(current.fog);
  scene.fog.density = current.fogDensity;
  renderer.toneMappingExposure = current.exposure;

  atmosphere.material.uniforms.uAurora.value = current.aurora;
  atmosphere.material.uniforms.uDay.value = current.day;
  atmosphere.material.uniforms.uStorm.value = current.storm;
  atmosphere.material.uniforms.uTint.value.copy(current.tint);
  atmosphere.material.uniforms.uTime.value = elapsed;
  cloudShadowUniforms.offset.value.set(elapsed * 0.004, elapsed * 0.0012);
  cloudShadowUniforms.strength.value = 0.18 + current.day * 0.20 + current.storm * 0.08;

  waterMaterials.forEach((material) => {
    material.uniforms.uTime.value = elapsed;
    material.uniforms.uDeepColor.value.copy(current.waterDeep);
    material.uniforms.uShallowColor.value.copy(current.waterShallow);
    material.uniforms.uFoamColor.value.copy(current.foam);
    material.uniforms.uStorm.value = current.storm;
  });
  if (windowMaterial) windowMaterial.emissiveIntensity = current.window;
  if (lighthouseLight) lighthouseLight.intensity = current.window * 1.25;
  if (fireflyMaterial) {
    fireflyMaterial.uniforms.uOpacity.value = current.firefly;
    fireflyMaterial.uniforms.uStorm.value = current.storm;
  }
  if (dustMaterial) {
    dustMaterial.uniforms.uOpacity.value = current.dust;
    dustMaterial.uniforms.uStorm.value = current.storm;
    dustMaterial.uniforms.uColor.value.setHex(mode === "storm" ? 0xe7f1f4 : 0xcfe8ef);
  }
  windUniform.value = 0.45 + current.storm * 2.8 + current.day * 0.35;
}

function updateFireflies() {
  const positions = fireflyPoints.geometry.attributes.position.array;
  for (let i = 0; i < CONFIG.fireflyCount; i += 1) {
    const seed = fireflyPoints.geometry.attributes.aSeed.getX(i);
    const curve = fireflyCurves[i % fireflyCurves.length];
    const t = (seed + elapsed * (0.025 + seed * 0.018) * (1 + current.storm * 1.8)) % 1;
    curve.getPointAt(t, tempObject.position);
    tempObject.position.x += Math.sin(elapsed * 1.3 + seed * 30) * 0.055;
    tempObject.position.y += Math.cos(elapsed * 1.1 + seed * 22) * 0.045;
    tempObject.position.z += Math.sin(elapsed * 0.9 + seed * 18) * 0.055;
    positions[i * 3] = tempObject.position.x;
    positions[i * 3 + 1] = tempObject.position.y;
    positions[i * 3 + 2] = tempObject.position.z;
  }
  fireflyPoints.geometry.attributes.position.needsUpdate = true;
  fireflyMaterial.uniforms.uTime.value = elapsed;
  fireflyMaterial.uniforms.uPixelRatio.value = pixelRatio;
  fireflyMaterial.uniforms.uImpulse.value = impulseEnergy * 0.35;
}

function updateDust(dt) {
  const positions = dustPoints.geometry.attributes.position.array;
  const velocities = dustPoints.geometry.userData.velocities;
  const gravity = 0.06 + current.storm * 0.42;
  for (let i = 0; i < CONFIG.particleCount; i += 1) {
    const offset = i * 3;
    const seed = dustPoints.geometry.attributes.aSeed.getX(i);
    velocities[offset] += Math.sin(elapsed * 0.8 + seed * 40 + positions[offset + 1] * 2.0) * dt * (0.035 + current.storm * 0.22);
    velocities[offset] += current.storm * dt * 0.65;
    velocities[offset + 1] -= gravity * dt;
    velocities[offset + 2] += Math.cos(elapsed * 0.7 + seed * 33 + positions[offset] * 2.0) * dt * (0.035 + current.storm * 0.22);
    velocities[offset + 2] += current.storm * dt * 0.22;
    const damping = Math.pow(0.985 - current.storm * 0.006, dt * 60);
    velocities[offset] *= damping;
    velocities[offset + 1] *= damping;
    velocities[offset + 2] *= damping;
    positions[offset] += velocities[offset] * dt;
    positions[offset + 1] += velocities[offset + 1] * dt;
    positions[offset + 2] += velocities[offset + 2] * dt;

    const dx = positions[offset] - ballCenter.x;
    const dy = positions[offset + 1] - ballCenter.y;
    const dz = positions[offset + 2] - ballCenter.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const limit = ballRadius - 0.14;
    if (distance > limit) {
      const nx = dx / distance;
      const ny = dy / distance;
      const nz = dz / distance;
      positions[offset] = ballCenter.x + nx * limit;
      positions[offset + 1] = ballCenter.y + ny * limit;
      positions[offset + 2] = ballCenter.z + nz * limit;
      const dot = velocities[offset] * nx + velocities[offset + 1] * ny + velocities[offset + 2] * nz;
      velocities[offset] -= 1.65 * dot * nx;
      velocities[offset + 1] -= 1.65 * dot * ny;
      velocities[offset + 2] -= 1.65 * dot * nz;
    }
  }
  dustPoints.geometry.attributes.position.needsUpdate = true;
  dustMaterial.uniforms.uTime.value = elapsed;
  dustMaterial.uniforms.uPixelRatio.value = pixelRatio;
  dustMaterial.uniforms.uImpulse.value = impulseEnergy;
  impulseEnergy = Math.max(0, impulseEnergy - dt * 0.42);
}

function updateCamera() {
  if (cameraTween) {
    const t = THREE.MathUtils.clamp((performance.now() - cameraTween.startedAt) / cameraTween.duration, 0, 1);
    const eased = t * t * (3 - 2 * t);
    camera.position.lerpVectors(cameraTween.fromPosition, cameraGoal, eased);
    controls.target.lerpVectors(cameraTween.fromTarget, targetGoal, eased);
    if (t >= 1) cameraTween = null;
  }
  controls.update();
  hud.render(elapsed, { mode, view });
}

function resize(preservePixelRatio = false) {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const mobile = width < 720;
  if (!preservePixelRatio) {
    pixelRatio = Math.min(window.devicePixelRatio || 1, mobile ? CONFIG.mobilePixelRatio : CONFIG.maxPixelRatio);
  }
  if (camera) {
    camera.aspect = width / height;
    camera.fov = mobile ? 50 : 38;
    camera.updateProjectionMatrix();
  }
  if (controls && view === "overview") {
    targetGoal.y = mobile ? 1.9 : 2.35;
    if (!cameraTween) controls.target.y = targetGoal.y;
  }
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
  if (composer) {
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
  }
  hud?.resize();
  if (fireflyMaterial) fireflyMaterial.uniforms.uPixelRatio.value = pixelRatio;
  if (dustMaterial) dustMaterial.uniforms.uPixelRatio.value = pixelRatio;
}

function maybeAdaptPixelRatio(dt) {
  frameAverage = frameAverage * 0.97 + dt * 1000 * 0.03;
  frameSamples += 1;
  if (frameSamples < 240) return;
  frameSamples = 0;
  const currentRatio = renderer.getPixelRatio();
  const maxRatio = Math.min(window.devicePixelRatio || 1, window.innerWidth < 720 ? CONFIG.mobilePixelRatio : CONFIG.maxPixelRatio);
  const nextRatio = adaptPixelRatio(currentRatio, maxRatio, frameAverage);
  if (nextRatio !== currentRatio) {
    pixelRatio = nextRatio;
    resize(true);
  }
}

function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  if (document.hidden) return;
  elapsed += Math.min(rawDt, 0.1);
  updateEnvironment(Math.min(rawDt, 0.2));
  updateFireflies();
  updateDust(dt);
  updateCamera();
  updatePlaque();
  renderer.info.reset();
  composer.render();
  maybeAdaptPixelRatio(dt);

  if (!ready) {
    ready = true;
    window.__TERRARIUM_READY__ = true;
    ui.renderState.textContent = "Live";
    setProgress(100, "微缩世界已就绪");
    setTimeout(() => ui.loading.classList.add("is-hidden"), 250);
  }
}

function onPointerDown(event) {
  dragState = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, time: performance.now(), moved: 0 };
}

function onPointerMove(event) {
  if (dragState) {
    const dx = event.clientX - dragState.lastX;
    const dy = event.clientY - dragState.lastY;
    const distance = Math.hypot(dx, dy);
    dragState.moved += distance;
    const speed = distance / Math.max(1, performance.now() - dragState.time);
    if (speed > 0.75 && performance.now() - lastDragImpulseAt > 280) {
      const strength = THREE.MathUtils.clamp(speed * 0.55, 0.35, 1.25);
      applyImpulse(strength);
      lastDragImpulseAt = performance.now();
    }
    dragState.lastX = event.clientX;
    dragState.lastY = event.clientY;
    dragState.time = performance.now();
    hud.addTrail(event.clientX, event.clientY, 0.3 + Math.min(0.7, speed));
  } else {
    hud.addTrail(event.clientX, event.clientY, 0.18);
  }
}

function onPointerUp(event) {
  if (!dragState) return;
  const totalTime = performance.now() - dragState.time;
  if (dragState.moved < 7 && totalTime < 450) {
    pointer.x = event.clientX / window.innerWidth * 2 - 1;
    pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickTargets, true);
    if (hits.length) {
      let object = hits[0].object;
      while (object && !object.userData.view) object = object.parent;
      if (object?.userData.view) setView(object.userData.view);
    }
  }
  dragState = null;
}

function bindEvents() {
  document.querySelectorAll("[data-mode]").forEach((button) => {
    button.addEventListener("click", () => setMode(button.dataset.mode));
  });
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.view));
  });
  document.getElementById("shake").addEventListener("click", () => applyImpulse(1.0));
  const dock = document.getElementById("control-dock");
  const dockToggle = document.getElementById("dock-toggle");
  dockToggle.addEventListener("click", () => {
    const collapsed = dock.classList.toggle("is-collapsed");
    dockToggle.setAttribute("aria-expanded", String(!collapsed));
    dockToggle.textContent = collapsed ? "展开面板" : "收起面板";
  });
  window.addEventListener("resize", () => resize(false));
  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  controls.addEventListener("start", () => {
    cameraTween = null;
    if (view !== "free") {
      view = "free";
      updateModeUI();
    }
  });
  window.addEventListener("beforeunload", dispose);
}

function disposeObject(root) {
  if (!root) return;
  root.traverse((object) => {
    if (object.geometry) object.geometry.dispose();
    if (object.material) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        for (const value of Object.values(material)) {
          if (value?.isTexture) value.dispose();
        }
        material.dispose();
      });
    }
  });
}

function dispose() {
  if (disposed) return;
  disposed = true;
  controls?.dispose();
  hud?.dispose();
  plaque?.dispose();
  sky?.dispose();
  clouds?.dispose();
  disposeObject(scene);
  dracoLoader?.dispose();
  environmentTarget?.dispose();
  pmrem?.dispose();
  bloomPass?.dispose();
  outputPass?.dispose();
  composer?.dispose();
  renderer?.dispose();
}

async function init() {
  setProgress(10, "正在初始化 WebGL 渲染器…");
  renderer = new THREE.WebGLRenderer({
    canvas: document.getElementById("webgl"),
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = current.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;
  resize();

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b0e);
  scene.fog = new THREE.FogExp2(current.fog, current.fogDensity);
  camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 80);
  camera.position.copy(VIEW_PRESETS.overview.position);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(VIEW_PRESETS.overview.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.enablePan = false;
  controls.minDistance = 4.2;
  controls.maxDistance = 18;
  controls.minPolarAngle = 0.38;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.72;
  controls.update();

  hud = createHUD(document.getElementById("hud"));
  plaque = createPlaqueTexture();
  sky = createSkyTexture();
  clouds = createCloudTexture();
  cloudShadowUniforms.offset = { value: new THREE.Vector2() };
  cloudShadowUniforms.strength = { value: 0.25 };

  setProgress(24, "正在烘制程序化 HDRI 环境…");
  sky.texture.mapping = THREE.EquirectangularReflectionMapping;
  pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  environmentTarget = pmrem.fromEquirectangular(sky.texture);
  scene.environment = environmentTarget.texture;

  const ambient = new THREE.AmbientLight(current.ambient, current.ambientIntensity);
  ambient.name = "AmbientLight";
  const hemi = new THREE.HemisphereLight(current.hemiSky, current.hemiGround, current.hemiIntensity);
  hemi.name = "HemisphereLight";
  const sun = new THREE.DirectionalLight(current.sun, current.sunIntensity);
  sun.name = "KeyLight";
  sun.position.set(-4.5, 8.5, 5.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(CONFIG.shadowSize, CONFIG.shadowSize);
  sun.shadow.camera.left = -4.6;
  sun.shadow.camera.right = 4.6;
  sun.shadow.camera.top = 6.2;
  sun.shadow.camera.bottom = -2.2;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 20;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.028;
  const fill = new THREE.DirectionalLight(0x5d8fa8, 0.45);
  fill.position.set(4, 3, -5);
  scene.add(ambient, hemi, sun, fill);
  const baseFill = new THREE.DirectionalLight(0x7da6b5, 0.45);
  baseFill.name = "BaseFillLight";
  baseFill.position.set(2, 1.8, 6);
  scene.add(baseFill);
  const dayFill = new THREE.DirectionalLight(0xfff1cf, 0);
  dayFill.name = "DayInteriorFill";
  dayFill.position.set(2, 4, 3);
  scene.add(dayFill);

  setProgress(40, "正在加载 Blender 黄铜底座…");
  dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/libs/draco/gltf/");
  const loader = new GLTFLoader();
  loader.setDRACOLoader(dracoLoader);
  const [loadedManifest, gltf] = await Promise.all([
    fetch("assets/manifest.json").then((response) => {
      if (!response.ok) throw new Error(`manifest.json 加载失败（HTTP ${response.status}）`);
      return response.json();
    }),
    loader.loadAsync("assets/base.glb").catch((error) => {
      throw new Error(`assets/base.glb 加载失败：${error.message}\n请在工程目录运行：blender --background --factory-startup --python build_base.py`);
    }),
  ]);
  manifest = loadedManifest;
  baseRoot = gltf.scene;
  baseRoot.name = "BlenderBase";
  baseRoot.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => {
      if ("envMapIntensity" in material) material.envMapIntensity = 0.85;
    });
  });
  scene.add(baseRoot);
  baseLoaded = true;

  const anchor = baseRoot.getObjectByName(manifest.plaque_anchor.node);
  if (!anchor) throw new Error(`底座缺少命名锚点 ${manifest.plaque_anchor.node}`);
  const anchorPosition = new THREE.Vector3();
  anchor.getWorldPosition(anchorPosition);
  const expected = new THREE.Vector3(...manifest.plaque_anchor.position);
  if (anchorPosition.distanceTo(expected) > 0.002) {
    throw new Error(`铭牌锚点校验失败：实际 ${anchorPosition.toArray()}，manifest ${expected.toArray()}`);
  }
  const plaqueMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.20, 0.30),
    new THREE.MeshBasicMaterial({ map: plaque.texture, toneMapped: false, side: THREE.DoubleSide }),
  );
  plaqueMesh.name = "DynamicPlaque";
  plaqueMesh.position.z = 0.008;
  plaqueMesh.renderOrder = 4;
  anchor.add(plaqueMesh);

  setProgress(62, "正在生长浮空岛与岩层剖面…");
  const { glass: crystal, atmosphere: dome, rim } = createGlassAndAtmosphere();
  scene.add(dome, crystal, rim);
  scene.add(createTerrain());
  scene.add(createWaterfall());

  setProgress(78, "正在播撒松林、草丛与萤火虫…");
  scene.add(createPineTrees());
  scene.add(createGrass());
  scene.add(createMushrooms());
  scene.add(createLighthouse());
  scene.add(createFireflies());
  scene.add(createDust());

  setProgress(90, "正在装配 Bloom 与交互状态机…");
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    CONFIG.bloom.strength,
    CONFIG.bloom.radius,
    CONFIG.bloom.threshold,
  );
  outputPass = new OutputPass();
  composer.addPass(bloomPass);
  composer.addPass(outputPass);
  resize();

  bindEvents();
  updateModeUI();
  updatePlaque(true);
  setProgress(96, "正在点亮第一帧…");
  animate();

  window.__TERRARIUM__ = Object.freeze({
    diagnostics: () => ({
      ready,
      mode,
      view,
      baseLoaded,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      lastImpulse,
      impulseEnergy: Number(impulseEnergy.toFixed(3)),
      pixelRatio: renderer.getPixelRatio(),
      width: window.innerWidth,
      height: window.innerHeight,
      glass: CONFIG.glass,
      plaqueAnchor: manifest.plaque_anchor.position,
      camera: camera.position.toArray().map((value) => Number(value.toFixed(3))),
      target: controls.target.toArray().map((value) => Number(value.toFixed(3))),
    }),
  });
}

init().catch((error) => {
  console.error(error);
  dispose();
  window.__terrariumFatal?.(`${error.message}\n请确认 CDN 可访问、assets/base.glb 存在且浏览器支持 WebGL 2。`);
});
