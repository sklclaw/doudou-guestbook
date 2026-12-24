// All textures are drawn at runtime on <canvas> — zero external images.
import * as THREE from 'three';
import { mulberry32, hash2, fbm2 } from './rng.js';
import { CITY_HALF, riverSamples, creekSamples, CREEK_HALF } from './layout.js';

function mkCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function toTex(canvas, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// ---------- facade textures ----------
// One tile = 4 window columns x 4 floors. UVs are scaled per building so
// window cells keep a constant real-world size; random UV offsets vary lit windows.

function facadeGlass(seed) {
  const S = 512, C = 64, N = 8;
  const map = mkCanvas(S), em = mkCanvas(S);
  const g = map.getContext('2d'), ge = em.getContext('2d');
  const rand = mulberry32(seed * 977 + 11);
  g.fillStyle = '#1c3e5c'; g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
  for (let r = 0; r < N; r++) {
    const floorRatio = rand() < 0.45 ? 0.5 + rand() * 0.4 : rand() * 0.16;
    for (let c = 0; c < N; c++) {
      const x = c * C, y = r * C;
      const grd = g.createLinearGradient(x, y, x, y + C);
      const v = 0.78 + rand() * 0.42;
      grd.addColorStop(0, `rgb(${Math.round(132 * v)},${Math.round(188 * v)},${Math.round(224 * v)})`);
      grd.addColorStop(0.55, `rgb(${Math.round(70 * v)},${Math.round(124 * v)},${Math.round(164 * v)})`);
      grd.addColorStop(1, `rgb(${Math.round(42 * v)},${Math.round(80 * v)},${Math.round(112 * v)})`);
      g.fillStyle = grd;
      g.fillRect(x + 4, y + 5, C - 8, C - 12);
      g.fillStyle = 'rgba(200,232,250,0.22)';
      g.fillRect(x + 4, y + 5, 2, C - 12);
      g.fillStyle = '#14324c';
      g.fillRect(x, y + C - 7, C, 7);
      if (rand() < floorRatio) {
        const warm = rand() < 0.4;
        const b = 0.5 + rand() * 0.4;
        ge.fillStyle = warm
          ? `rgba(255,${Math.round(198 + rand() * 28)},${Math.round(130 + rand() * 36)},${b})`
          : `rgba(${Math.round(178 + rand() * 26)},${Math.round(218 + rand() * 18)},255,${b})`;
        ge.fillRect(x + 5, y + 6, C - 10, C - 14);
        if (rand() < 0.25) {
          ge.fillStyle = 'rgba(0,0,0,0.5)';
          ge.fillRect(x + 5, y + 6, C - 10, (C - 14) * 0.45);
        }
      }
    }
  }
  return { map: toTex(map), emissive: toTex(em) };
}

function facadeStone(seed) {
  const S = 512, C = 64, N = 8;
  const map = mkCanvas(S), em = mkCanvas(S);
  const g = map.getContext('2d'), ge = em.getContext('2d');
  const rand = mulberry32(seed * 733 + 5);
  g.fillStyle = '#b6a68d'; g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 16) {
    g.fillStyle = 'rgba(80,66,48,0.13)';
    g.fillRect(0, y, S, 1.5);
    for (let x = (y / 16 % 2) * 20; x < S; x += 42) {
      g.fillStyle = 'rgba(70,58,42,0.09)';
      g.fillRect(x, y, 1.5, 16);
    }
  }
  for (let r = 0; r < N; r++) {
    const floorRatio = rand() < 0.3 ? 0.4 + rand() * 0.3 : rand() * 0.12;
    for (let c = 0; c < N; c++) {
      const x = c * C, y = r * C;
      g.fillStyle = '#6f6250';
      g.fillRect(x + 12, y + 10, C - 24, C - 24);
      const grd = g.createLinearGradient(x, y + 14, x, y + C - 16);
      grd.addColorStop(0, '#2c3a48');
      grd.addColorStop(1, '#141c26');
      g.fillStyle = grd;
      g.fillRect(x + 15, y + 13, C - 30, C - 30);
      g.fillStyle = 'rgba(220,205,180,0.35)';
      g.fillRect(x + C / 2 - 1, y + 13, 2, C - 30);
      g.fillStyle = 'rgba(90,78,60,0.55)';
      g.fillRect(x + 10, y + C - 14, C - 20, 3);
      if (rand() < floorRatio) {
        ge.fillStyle = `rgba(255,${Math.round(190 + rand() * 30)},${Math.round(120 + rand() * 30)},${0.5 + rand() * 0.35})`;
        ge.fillRect(x + 15, y + 13, C - 30, C - 30);
        ge.fillStyle = 'rgba(0,0,0,0.5)';
        ge.fillRect(x + C / 2 - 1, y + 13, 2, C - 30);
      }
    }
  }
  return { map: toTex(map), emissive: toTex(em) };
}

function facadeConcrete(seed) {
  const S = 512, C = 64, N = 8;
  const map = mkCanvas(S), em = mkCanvas(S);
  const g = map.getContext('2d'), ge = em.getContext('2d');
  const rand = mulberry32(seed * 311 + 29);
  g.fillStyle = '#9a9da2'; g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
  for (let r = 0; r < N; r++) {
    const y = r * C;
    g.fillStyle = '#7f838a'; g.fillRect(0, y + C - 16, S, 8);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, y + C - 16, S, 2);
    const floorRatio = rand() < 0.35 ? 0.4 + rand() * 0.3 : rand() * 0.14;
    for (let c = 0; c < N; c++) {
      const x = c * C;
      const v = 0.82 + rand() * 0.36;
      const grd = g.createLinearGradient(x, y + 8, x, y + C - 16);
      grd.addColorStop(0, `rgb(${Math.round(64 * v)},${Math.round(78 * v)},${Math.round(94 * v)})`);
      grd.addColorStop(1, `rgb(${Math.round(34 * v)},${Math.round(44 * v)},${Math.round(56 * v)})`);
      g.fillStyle = grd;
      g.fillRect(x + 10, y + 10, C - 20, C - 26);
      g.fillStyle = 'rgba(235,235,235,0.35)';
      g.fillRect(x + C / 2 - 1, y + 10, 2, C - 26);
      if (rand() < floorRatio) {
        ge.fillStyle = `rgba(255,${Math.round(185 + rand() * 40)},${Math.round(120 + rand() * 40)},${0.45 + rand() * 0.35})`;
        ge.fillRect(x + 10, y + 10, C - 20, C - 26);
      }
    }
  }
  return { map: toTex(map), emissive: toTex(em) };
}

export const FACADE_TILE = 8;

export function makeFacadeSets(seed) {
  return {
    glass: facadeGlass(seed),
    stone: facadeStone(seed),
    concrete: facadeConcrete(seed)
  };
}

// ---------- ground map ----------
export function makeGroundTexture(blocks, seed) {
  const S = 2048;
  const W = CITY_HALF * 2;
  const k = S / W;
  const c = mkCanvas(S);
  const g = c.getContext('2d');
  g.fillStyle = '#2b2f36';
  g.fillRect(0, 0, S, S);

  // subtle asphalt grain
  const rnd = mulberry32(seed + 99);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.015 + rnd() * 0.025})`;
    g.fillRect(rnd() * S, rnd() * S, 2, 2);
  }

  // lane markings along the grid
  g.strokeStyle = 'rgba(226,214,170,0.30)';
  g.lineWidth = Math.max(1, 1.6 * k * 2);
  g.setLineDash([10 * k, 12 * k]);
  const n = Math.round(W / 160);
  for (let i = 0; i <= n; i++) {
    const p = (-CITY_HALF + 160 * i + 80 - CITY_HALF) * k;
    g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke();
  }
  g.setLineDash([]);

  // paint over road markings where the river / creek run (water mesh sits on top)
  const strokeWater = (samples, extra, halfFn) => {
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i], b = samples[i + 1];
      g.strokeStyle = '#2f343c';
      g.lineWidth = ((halfFn ? halfFn(a) : a.half) * 2 + extra) * k;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo((a.x + CITY_HALF) * k, (a.z + CITY_HALF) * k);
      g.lineTo((b.x + CITY_HALF) * k, (b.z + CITY_HALF) * k);
      g.stroke();
    }
  };
  strokeWater(riverSamples, 46);
  strokeWater(creekSamples, 24, () => CREEK_HALF);

  // blocks
  for (const b of blocks) {
    const x = (b.x - b.w / 2 + CITY_HALF) * k;
    const y = (b.z - b.d / 2 + CITY_HALF) * k;
    const w = b.w * k, d = b.d * k;
    const r = 10 * k;
    g.beginPath();
    g.roundRect(x, y, w, d, r);
    if (b.kind === 'park') {
      g.fillStyle = b.hero ? '#2c6a44' : '#2f6440';
      g.fill();
      // lawn patches + paths
      const rr = mulberry32(Math.floor(b.x * 7 + b.z * 13) + seed);
      for (let i = 0; i < 14; i++) {
        g.fillStyle = `rgba(${60 + rr() * 30},${120 + rr() * 45},${70 + rr() * 25},0.5)`;
        g.beginPath();
        g.ellipse(x + rr() * w, y + rr() * d, (8 + rr() * 22) * k, (6 + rr() * 16) * k, rr() * 3, 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = 'rgba(214,200,168,0.55)';
      g.lineWidth = Math.max(2, 5 * k);
      g.beginPath();
      g.moveTo(x, y + d / 2); g.quadraticCurveTo(x + w / 2, y + d * 0.35, x + w, y + d / 2);
      g.stroke();
      if (b.hero) {
        g.fillStyle = '#3f7d9c';
        g.beginPath();
        g.ellipse(x + w * 0.52, y + d * 0.58, w * 0.2, d * 0.14, 0, 0, Math.PI * 2);
        g.fill();
      }
    } else if (b.kind === 'plaza') {
      g.fillStyle = '#57544f';
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.08)';
      g.lineWidth = 1.5;
      for (let i = 1; i < 4; i++) {
        g.beginPath(); g.moveTo(x, y + d * i / 4); g.lineTo(x + w, y + d * i / 4); g.stroke();
      }
    } else if (b.kind === 'empty') {
      g.fillStyle = '#383c43';
      g.fill();
    } else {
      g.fillStyle = '#565b64';
      g.fill();
      g.fillStyle = '#484d55';
      g.beginPath();
      g.roundRect(x + 8 * k, y + 8 * k, w - 16 * k, d - 16 * k, 4 * k);
      g.fill();
    }
  }
  const tex = toTex(c);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// ---------- glow sprite ----------
export function makeGlowTexture() {
  const S = 128;
  const c = mkCanvas(S);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// clock face for the Customs House
export function makeClockTexture() {
  const S = 128;
  const c = mkCanvas(S);
  const g = c.getContext('2d');
  g.fillStyle = '#f4ecd8';
  g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 4, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#2a2a2a'; g.lineWidth = 4;
  g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 6, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.strokeStyle = '#222'; g.lineWidth = i % 3 === 0 ? 4 : 2;
    g.beginPath();
    g.moveTo(S / 2 + Math.cos(a) * (S / 2 - 14), S / 2 + Math.sin(a) * (S / 2 - 14));
    g.lineTo(S / 2 + Math.cos(a) * (S / 2 - 24), S / 2 + Math.sin(a) * (S / 2 - 24));
    g.stroke();
  }
  g.strokeStyle = '#111'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(S / 2, S / 2); g.lineTo(S / 2 + 18, S / 2 - 22); g.stroke();
  g.lineWidth = 4;
  g.beginPath(); g.moveTo(S / 2, S / 2); g.lineTo(S / 2 - 8, S / 2 - 34); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
