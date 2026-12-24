// Chongqing — 山城地理骨架（示意，非测绘）
// 坐标：x=东，z=南，y=上；单位米；长江/嘉陵江水面 y=0。
// 真相源：两江中心线 + 半宽 → riverDist / terrainHeight / 地块 / 桥位 / 地标 全部共用。
import * as THREE from 'three';
import { hash2, fbm2, clamp, smoothstep, lerp } from './rng.js';

export const CITY_HALF = 1650;
export const PITCH = 150;

// 嘉陵江：西北 → 东，在朝天门汇入长江
export const JIALING_PTS = [
  [-2000, -1650], [-1620, -1320], [-1270, -1060], [-960, -850], [-700, -650],
  [-520, -520], [-380, -450], [-240, -380], [-90, -340], [60, -310], [190, -245], [310, -155]
];
// 长江：西南 → 东北 → 东，过朝天门后继续东流
export const YANGTZE_PTS = [
  [-2000, 1500], [-1600, 1180], [-1250, 930], [-950, 760], [-680, 620],
  [-430, 500], [-200, 400], [40, 300], [200, 200], [320, 90], [390, -15],
  [520, -80], [800, -120], [1200, -150], [1700, -170], [2400, -180]
];

export const jialingHalf = (t) => 86 + 18 * Math.sin(clamp(t, 0, 1) * Math.PI);
export const yangtzeHalf = (t) => 98 + 24 * Math.sin(clamp(t, 0, 1) * Math.PI);

function sampleCurve(pts, n, halfFn) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.5);
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    out.push({ x: p.x, z: p.z, tx: tan.x, tz: tan.z, t, half: halfFn(t) });
  }
  return { curve, samples: out };
}

const J = sampleCurve(JIALING_PTS, 200, jialingHalf);
const Y = sampleCurve(YANGTZE_PTS, 240, yangtzeHalf);
export const jialingSamples = J.samples;
export const yangtzeSamples = Y.samples;
export const jialingCurve = J.curve;
export const yangtzeCurve = Y.curve;

// 到折线最近距离 − 半宽（负值 = 在水里）
export function distToSamples(x, z, samples) {
  let best = Infinity, bi = 0;
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i], b = samples[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const len2 = dx * dx + dz * dz || 1;
    let t = ((x - a.x) * dx + (z - a.z) * dz) / len2;
    t = clamp(t, 0, 1);
    const px = a.x + dx * t, pz = a.z + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bi = i + t; }
  }
  return { d: best, idx: bi };
}
export function riverDistJ(x, z) {
  const r = distToSamples(x, z, jialingSamples);
  const i = Math.min(jialingSamples.length - 1, Math.round(r.idx));
  return r.d - jialingSamples[i].half;
}
export function riverDistY(x, z) {
  const r = distToSamples(x, z, yangtzeSamples);
  const i = Math.min(yangtzeSamples.length - 1, Math.round(r.idx));
  return r.d - yangtzeSamples[i].half;
}
// 到最近水边的距离（正=陆上离水边多远）
export function shoreDist(x, z) {
  return Math.min(riverDistJ(x, z), riverDistY(x, z));
}
export function isLand(x, z, margin = 14) {
  return riverDistJ(x, z) > margin && riverDistY(x, z) > margin;
}

// 河道某 t 处的采样（桥位用）
export function sampleAt(samples, t) {
  const i = clamp(Math.floor(t * (samples.length - 1)), 0, samples.length - 1);
  return samples[i];
}
// 在 x 坐标附近找河道采样点（按 x 最近）
export function sampleNearX(samples, x) {
  let best = samples[0], bd = Infinity;
  for (const s of samples) {
    const d = Math.abs(s.x - x);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}

// ---------------------------------------------------------------- 地标锚点
export const LM = {
  chaotianmen: [205, -70],
  raffles: [150, -45],
  hongyadong: [-335, -300],
  jiefangbei: [-255, -60],
  grandTheatre: [470, -330],
  qiansimen: [-110, -335],
  dongshuimen: [-20, 330],
  shibanpo: [-860, 700],
  southBank: [180, 640]
};

// 随机楼不进的地标区（x,z,r）
export const LANDMARK_ZONES = [
  { x: LM.raffles[0], z: LM.raffles[1], r: 175 },
  { x: LM.chaotianmen[0], z: LM.chaotianmen[1], r: 70 },
  { x: LM.hongyadong[0], z: LM.hongyadong[1], r: 115 },
  { x: LM.jiefangbei[0], z: LM.jiefangbei[1], r: 62 },
  { x: LM.grandTheatre[0], z: LM.grandTheatre[1], r: 95 },
  { x: LM.shibanpo[0], z: LM.shibanpo[1], r: 90 }
];
export function inLandmarkZone(x, z, pad = 0) {
  for (const zn of LANDMARK_ZONES) {
    if (Math.hypot(x - zn.x, z - zn.z) < zn.r + pad) return true;
  }
  return false;
}

// ---------------------------------------------------------------- 高度场
// 岸坡：离水边 40m 抬到 22m，200m 抬到 40m（重庆式陡坎）
export function bankRise(d) {
  return smoothstep(0, 40, d) * 22 + smoothstep(40, 200, d) * 18;
}

const HILLS = [
  { x: -520, z: 40, s: 84, r: 260 },    // 鹅岭
  { x: -230, z: 110, s: 52, r: 150 },   // 枇杷山
  { x: -420, z: -930, s: 112, r: 420 }, // 江北 观音桥
  { x: -1000, z: -1150, s: 132, r: 400 },// 鸿恩寺
  { x: -1250, z: 250, s: 92, r: 360 },  // 歌乐山余脉
  { x: 650, z: 760, s: 72, r: 300 }     // 南岸 涂山
];

export function terrainHeight(x, z) {
  const d = shoreDist(x, z);
  if (d <= 0) return -1.2;                       // 水下
  const rise = bankRise(d);
  // 内陆丘陵噪声（低频大起伏 + 中频山脊）
  const inland = smoothstep(30, 220, d);
  let h = rise + inland * (fbm2(x * 0.00115 + 4.7, z * 0.00115 + 8.3, 19) - 0.32) * 86
    + inland * (fbm2(x * 0.0032 + 2.1, z * 0.0032 + 7.4, 31) - 0.35) * 34;
  for (const hl of HILLS) {
    const dd = Math.hypot(x - hl.x, z - hl.z);
    h += hl.s * Math.exp(-(dd * dd) / (2 * hl.r * hl.r)) * inland;
  }
  // 南山（长江南岸山脉）
  const nanan = smoothstep(540, 1350, z) * smoothstep(-200, 400, x + 300);
  h += nanan * (250 + 140 * fbm2(x * 0.0009 + 11, z * 0.0009 + 3, 29));
  // 西侧中梁山余脉
  h += smoothstep(-1100, -1750, x) * 190;
  // 东侧铜锣山（远景天际线）
  h += smoothstep(1300, 1900, x) * (300 + 160 * fbm2(x * 0.0008 + 5, z * 0.0008 + 2, 37));
  // 朝天门半岛尖端压低
  const tipD = Math.hypot(x - LM.chaotianmen[0], z - LM.chaotianmen[1]);
  h *= 0.55 + 0.45 * smoothstep(60, 340, tipD);
  // 洪崖洞陡崖：嘉陵江南岸局部抬升（岸线在 z≈-314，向内 88m 抬 40m，形成 60m+ 崖坡）
  const cliffZ = smoothstep(-318, -232, z);
  const cliffX = smoothstep(-540, -500, x) * (1 - smoothstep(-150, -110, x));
  h += 40 * cliffZ * cliffX;
  // 城市区台地化（堡坎/梯坎）：把高度轻微吸附到 10m 台阶
  if (h < 130) h = lerp(h, Math.round(h / 10) * 10, 0.16);
  return Math.max(0.8, h);
}

// ---------------------------------------------------------------- 建筑高度场
const CORES = [
  { x: -250, z: -60, s: 0.85, f: 250 },   // 解放碑
  { x: 450, z: -300, s: 1.0, f: 290 },    // 江北嘴
  { x: 200, z: 640, s: 0.55, f: 260 },    // 南滨路
  { x: -1150, z: 120, s: 0.4, f: 300 }    // 杨家坪
];
export function heightFactor(x, z) {
  let h = 0.07;
  for (const c of CORES) {
    const d = Math.hypot(x - c.x, z - c.z);
    h = Math.max(h, c.s * Math.exp(-d / c.f));
  }
  return h;
}

// ---------------------------------------------------------------- 地块规划
export function planCity({ seed, density, green = 0.14 }) {
  const blocks = [];
  const n = Math.round((CITY_HALF * 2) / PITCH);
  for (let ix = 0; ix < n; ix++) {
    for (let iz = 0; iz < n; iz++) {
      const cx = -CITY_HALF + PITCH * (ix + 0.5);
      const cz = -CITY_HALF + PITCH * (iz + 0.5);
      const half = PITCH * 0.5 - 13;
      const dC = shoreDist(cx, cz);
      if (dC < 26) continue;
      let land = true;
      for (const [ox, oz] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
        if (!isLand(cx + ox, cz + oz, 10)) { land = false; break; }
      }
      if (!land) continue;

      // 地形起伏：中心 + 四角
      const hs = [terrainHeight(cx, cz)];
      for (const [ox, oz] of [[-half, -half], [half, -half], [-half, half], [half, half]]) hs.push(terrainHeight(cx + ox, cz + oz));
      const relief = Math.max(...hs) - Math.min(...hs);

      if (inLandmarkZone(cx, cz, 20)) { blocks.push({ x: cx, z: cz, w: half * 2, d: half * 2, kind: 'plaza', y: terrainHeight(cx, cz) }); continue; }
      if (relief > half * 0.95) { blocks.push({ x: cx, z: cz, w: half * 2, d: half * 2, kind: 'slope', y: terrainHeight(cx, cz), relief }); continue; }

      const r = hash2(ix, iz, seed);
      const noise = fbm2(ix * 0.21 + 3.3, iz * 0.21 + 9.1, seed);
      const parkChance = green * (0.4 + noise * 1.2) + (relief > half * 0.55 ? 0.35 : 0);
      if (r < parkChance) { blocks.push({ x: cx, z: cz, w: half * 2, d: half * 2, kind: 'park', y: terrainHeight(cx, cz), relief }); continue; }
      const built = r < parkChance + clamp(0.45 + density * 0.6, 0, 1);
      if (!built) { blocks.push({ x: cx, z: cz, w: half * 2, d: half * 2, kind: 'empty', y: terrainHeight(cx, cz) }); continue; }
      blocks.push({ x: cx, z: cz, w: half * 2, d: half * 2, kind: 'build', ix, iz, y: terrainHeight(cx, cz), relief });
    }
  }
  return blocks;
}

export function splitBlock(block, density, rand) {
  const lots = [];
  const target = 1 + Math.floor(density * 2.2 + rand() * 1.3);
  const rec = (x, z, w, d, depth) => {
    if (depth >= 2 || (lots.length >= target - 1 && depth > 0)) { lots.push({ x, z, w, d }); return; }
    const vertical = w >= d;
    const gap = 6;
    const t = 0.38 + rand() * 0.24;
    if (vertical) {
      const w1 = (w - gap) * t, w2 = w - gap - w1;
      rec(x - w / 2 + w1 / 2, z, w1, d, depth + 1);
      rec(x + w / 2 - w2 / 2, z, w2, d, depth + 1);
    } else {
      const d1 = (d - gap) * t, d2 = d - gap - d1;
      rec(x, z - d / 2 + d1 / 2, w, d1, depth + 1);
      rec(x, z + d / 2 - d2 / 2, w, d2, depth + 1);
    }
  };
  if (target <= 1) return [{ x: block.x, z: block.z, w: block.w, d: block.d }];
  rec(block.x, block.z, block.w, block.d, 0);
  return lots.slice(0, target);
}

// 视线走廊：点 (x,z) 到线段 cam→lm 的平面距离
export function distToSegment2D(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  let t = ((x - ax) * dx + (z - az) * dz) / len2;
  t = clamp(t, 0, 1);
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

// 核心机位（默认=朝天门俯瞰）→ 地标 的视线走廊，走廊内随机楼降高
export const CORRIDORS = [
  { from: [620, -300], to: [LM.raffles[0], LM.raffles[1]], half: 110 },
  { from: [620, -300], to: [LM.hongyadong[0], LM.hongyadong[1]], half: 90 },
  { from: [620, -300], to: [LM.grandTheatre[0], LM.grandTheatre[1]], half: 90 }
];
export function corridorFactor(x, z) {
  let f = 1;
  for (const c of CORRIDORS) {
    const d = distToSegment2D(x, z, c.from[0], c.from[1], c.to[0], c.to[1]);
    if (d < c.half) f = Math.min(f, 0.4 + 0.6 * (d / c.half));
  }
  return f;
}
