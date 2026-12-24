// 全部纹理由 Canvas 运行时绘制 —— 零外部图片。
import * as THREE from 'three';
import { mulberry32 } from './rng.js';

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

export const FACADE_TILE = 8;

// ---------- 玻璃幕墙（江北嘴 / 解放碑写字楼） ----------
function facadeGlass(seed) {
  const S = 512, C = 64, N = 8;
  const map = mkCanvas(S), em = mkCanvas(S);
  const g = map.getContext('2d'), ge = em.getContext('2d');
  const rand = mulberry32(seed * 977 + 11);
  g.fillStyle = '#18324a'; g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
  for (let r = 0; r < N; r++) {
    const floorRatio = rand() < 0.55 ? 0.55 + rand() * 0.35 : rand() * 0.2;
    for (let c = 0; c < N; c++) {
      const x = c * C, y = r * C;
      const grd = g.createLinearGradient(x, y, x, y + C);
      const v = 0.74 + rand() * 0.44;
      grd.addColorStop(0, `rgb(${Math.round(118 * v)},${Math.round(168 * v)},${Math.round(206 * v)})`);
      grd.addColorStop(0.55, `rgb(${Math.round(58 * v)},${Math.round(104 * v)},${Math.round(146 * v)})`);
      grd.addColorStop(1, `rgb(${Math.round(34 * v)},${Math.round(68 * v)},${Math.round(98 * v)})`);
      g.fillStyle = grd;
      g.fillRect(x + 4, y + 5, C - 8, C - 12);
      g.fillStyle = 'rgba(196,228,250,0.22)';
      g.fillRect(x + 4, y + 5, 2, C - 12);
      g.fillStyle = '#10283c';
      g.fillRect(x, y + C - 7, C, 7);
      if (rand() < floorRatio) {
        const warm = rand() < 0.45;
        const b = 0.5 + rand() * 0.4;
        ge.fillStyle = warm
          ? `rgba(255,${Math.round(198 + rand() * 28)},${Math.round(132 + rand() * 36)},${b})`
          : `rgba(${Math.round(176 + rand() * 26)},${Math.round(214 + rand() * 18)},255,${b})`;
        ge.fillRect(x + 5, y + 6, C - 10, C - 14);
      }
    }
  }
  return { map: toTex(map), emissive: toTex(em) };
}

// ---------- 住宅混凝土（渝中老城 / 南岸） ----------
function facadeConcrete(seed) {
  const S = 512, C = 64, N = 8;
  const map = mkCanvas(S), em = mkCanvas(S);
  const g = map.getContext('2d'), ge = em.getContext('2d');
  const rand = mulberry32(seed * 311 + 29);
  g.fillStyle = '#9a9388'; g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
  for (let r = 0; r < N; r++) {
    const y = r * C;
    g.fillStyle = '#7d766b'; g.fillRect(0, y + C - 16, S, 8);
    g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(0, y + C - 16, S, 2);
    const floorRatio = rand() < 0.5 ? 0.48 + rand() * 0.32 : rand() * 0.18;
    for (let c = 0; c < N; c++) {
      const x = c * C;
      const v = 0.82 + rand() * 0.36;
      const grd = g.createLinearGradient(x, y + 8, x, y + C - 16);
      grd.addColorStop(0, `rgb(${Math.round(66 * v)},${Math.round(74 * v)},${Math.round(86 * v)})`);
      grd.addColorStop(1, `rgb(${Math.round(30 * v)},${Math.round(38 * v)},${Math.round(48 * v)})`);
      g.fillStyle = grd;
      g.fillRect(x + 10, y + 10, C - 20, C - 26);
      g.fillStyle = 'rgba(232,226,210,0.32)';
      g.fillRect(x + C / 2 - 1, y + 10, 2, C - 26);
      // 阳台栏杆
      g.fillStyle = 'rgba(120,112,100,0.55)';
      g.fillRect(x + 6, y + C - 22, C - 12, 4);
      if (rand() < floorRatio) {
        ge.fillStyle = `rgba(255,${Math.round(186 + rand() * 40)},${Math.round(122 + rand() * 40)},${0.45 + rand() * 0.35})`;
        ge.fillRect(x + 10, y + 10, C - 20, C - 26);
      }
    }
  }
  return { map: toTex(map), emissive: toTex(em) };
}

// ---------- 老城砖楼 / 吊脚楼木构 ----------
function facadeWood(seed) {
  const S = 512, C = 64, N = 8;
  const map = mkCanvas(S), em = mkCanvas(S);
  const g = map.getContext('2d'), ge = em.getContext('2d');
  const rand = mulberry32(seed * 613 + 7);
  g.fillStyle = '#4a3527'; g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
  // 竖向木板纹
  for (let x = 0; x < S; x += 8) {
    g.fillStyle = `rgba(${60 + rand() * 30},${42 + rand() * 22},${28 + rand() * 16},0.6)`;
    g.fillRect(x, 0, 3, S);
  }
  for (let r = 0; r < N; r++) {
    const y = r * C;
    // 层间木梁
    g.fillStyle = '#2e2018'; g.fillRect(0, y + C - 10, S, 10);
    g.fillStyle = 'rgba(210,170,110,0.25)'; g.fillRect(0, y + C - 10, S, 2);
    const floorRatio = 0.55 + rand() * 0.3;
    for (let c = 0; c < N; c++) {
      const x = c * C;
      // 木格窗（暖光）
      const lit = rand() < floorRatio;
      g.fillStyle = lit ? '#4e3d2a' : '#241c14';
      g.fillRect(x + 10, y + 12, C - 20, C - 26);
      g.strokeStyle = '#2e2018'; g.lineWidth = 3;
      g.strokeRect(x + 10, y + 12, C - 20, C - 26);
      g.beginPath(); g.moveTo(x + C / 2, y + 12); g.lineTo(x + C / 2, y + C - 14); g.stroke();
      if (lit) {
        ge.fillStyle = `rgba(255,${Math.round(176 + rand() * 34)},${Math.round(96 + rand() * 34)},${0.72 + rand() * 0.24})`;
        ge.fillRect(x + 12, y + 14, C - 24, C - 30);
        ge.fillStyle = 'rgba(40,20,8,0.55)';
        ge.fillRect(x + C / 2 - 2, y + 14, 4, C - 30);
      }
    }
  }
  return { map: toTex(map), emissive: toTex(em) };
}

export function makeFacadeSets(seed) {
  return {
    glass: facadeGlass(seed),
    concrete: facadeConcrete(seed),
    wood: facadeWood(seed)
  };
}

// ---------- 光晕 sprite ----------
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

// ---------- 瓦面 / 岩石细节（可选） ----------
export function makeRoofTexture() {
  const S = 128;
  const c = mkCanvas(S);
  const g = c.getContext('2d');
  g.fillStyle = '#2b2f33'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 12) {
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y, S, 3);
    for (let x = (y / 12 % 2) * 10; x < S; x += 20) {
      g.fillStyle = 'rgba(120,130,140,0.18)'; g.fillRect(x, y + 3, 8, 9);
    }
  }
  return toTex(c);
}
