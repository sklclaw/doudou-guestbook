// Geographic layout of the stylised Shanghai: Huangpu bend, Suzhou Creek,
// the Bund bank line, Lujiazui landmarks, bridges and tunnels.
// Coordinates: x = east (metres), z = south (metres), y = up.
import * as THREE from 'three';
import { hash2, fbm2, clamp } from './rng.js';

export const RIVER_PTS = [
  [420, 3400], [300, 2500], [190, 1750], [95, 1100], [15, 560],
  [-70, 180], [-125, -200], [-135, -520], [-85, -760], [60, -950],
  [300, -1105], [640, -1190], [1080, -1235], [1700, -1255], [2900, -1260]
];

export const CREEK_PTS = [
  [-3200, -420], [-2300, -470], [-1600, -520], [-1000, -575],
  [-600, -620], [-380, -650], [-220, -672], [-95, -700]
];

// Landmark anchors (x, z)
export const LM = {
  pearl: [175, -655],
  jinmao: [430, -770],
  swfc: [700, -860],
  shanghai: [740, -700],
  ifcA: [360, -500],
  ifcB: [460, -465],
  park: [330, -650],
  broadway: [-450, -790],
  waibaidu: [-345, -640],
  bundSouth: 280,
  bundNorth: -580
};

const curveMain = new THREE.CatmullRomCurve3(
  RIVER_PTS.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.5
);
const curveCreek = new THREE.CatmullRomCurve3(
  CREEK_PTS.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.5
);

export function riverHalfWidth(t) {
  // 180m at the ends, widening to ~235m around the Bund / bend
  return 178 + 58 * Math.sin(clamp(t, 0, 1) * Math.PI);
}

function sampleCurve(curve, n, halfFn) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    out.push({ x: p.x, z: p.z, tx: tan.x, tz: tan.z, t, half: halfFn ? halfFn(t) : 0 });
  }
  return out;
}

export const CREEK_HALF = 38;
export const riverSamples = sampleCurve(curveMain, 260, riverHalfWidth);
export const creekSamples = sampleCurve(curveCreek, 90, () => CREEK_HALF);

export const riverCurve = curveMain;
export const creekCurve = curveCreek;

function distToSamples(x, z, samples) {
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

export function riverDist(x, z) {
  const r = distToSamples(x, z, riverSamples);
  const i = Math.min(riverSamples.length - 1, Math.round(r.idx));
  const hw = riverSamples[i].half;
  return r.d - hw; // negative = inside water
}

export function creekDist(x, z) {
  const r = distToSamples(x, z, creekSamples);
  return r.d - CREEK_HALF;
}

export function isLand(x, z, margin = 12) {
  return riverDist(x, z) > margin && creekDist(x, z) > margin;
}

// Bank x at a given z along the north-south (Bund) reach of the river
export function westBankAtZ(z) {
  let best = null, bd = Infinity;
  for (let i = 0; i < riverSamples.length - 1; i++) {
    const a = riverSamples[i], b = riverSamples[i + 1];
    if ((z <= a.z && z >= b.z) || (z >= a.z && z <= b.z)) {
      const t = (z - a.z) / (b.z - a.z || 1);
      const cx = a.x + (b.x - a.x) * t;
      const hw = a.half + (b.half - a.half) * t;
      const d = Math.abs(t - 0.5);
      if (d < bd) { bd = d; best = { cx, hw, tx: a.tx, tz: a.tz, t: a.t + (b.t - a.t) * t }; }
    }
  }
  return best ? { x: best.cx - best.hw, cx: best.cx, hw: best.hw } : { x: -320, cx: -130, hw: 200 };
}

// Landmark exclusion zones (procedural buildings must stay out)
export const LANDMARK_ZONES = [
  { x: LM.pearl[0], z: LM.pearl[1], r: 95 },
  { x: LM.jinmao[0], z: LM.jinmao[1], r: 78 },
  { x: LM.swfc[0], z: LM.swfc[1], r: 82 },
  { x: LM.shanghai[0], z: LM.shanghai[1], r: 95 },
  { x: LM.ifcA[0], z: LM.ifcA[1], r: 70 },
  { x: LM.ifcB[0], z: LM.ifcB[1], r: 70 },
  { x: LM.park[0], z: LM.park[1], r: 150 },
  { x: LM.broadway[0], z: LM.broadway[1], r: 90 },
  { x: LM.waibaidu[0], z: LM.waibaidu[1], r: 120 },
  { x: -200, z: -670, r: 95 }
];

export function inLandmarkZone(x, z, pad = 0) {
  for (const zn of LANDMARK_ZONES) {
    if (Math.hypot(x - zn.x, z - zn.z) < zn.r + pad) return true;
  }
  return false;
}

// Height multiplier field: Lujiazui core is the tallest, the Bund/People's
// Square second, then decay towards the outskirts.
const CORES = [
  { x: 520, z: -760, s: 1.0, f: 520 },   // Lujiazui
  { x: -760, z: 60, s: 0.42, f: 430 },   // Bund / People's Square
  { x: -250, z: -1180, s: 0.3, f: 320 }, // North Bund
  { x: 1100, z: -150, s: 0.3, f: 420 }   // Century Avenue / Pudong
];

export function heightFactor(x, z) {
  let h = 0.1;
  for (const c of CORES) {
    const d = Math.hypot(x - c.x, z - c.z);
    h = Math.max(h, c.s * Math.exp(-d / c.f));
  }
  return h;
}

export const CITY_HALF = 1560;
export const PITCH = 160;

// Build the city plan for a given seed + params.
// Returns blocks (build / park) that drive both the ground texture and meshes.
export function planCity({ seed, density, green }) {
  const blocks = [];
  const n = Math.round((CITY_HALF * 2) / PITCH);
  for (let ix = 0; ix < n; ix++) {
    for (let iz = 0; iz < n; iz++) {
      const cx = -CITY_HALF + PITCH * (ix + 0.5);
      const cz = -CITY_HALF + PITCH * (iz + 0.5);
      const half = PITCH * 0.5 - 13; // road corridor 26m
      // corners + centre must be on land
      let land = isLand(cx, cz, 18);
      if (land) {
        for (const [ox, oz] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
          if (!isLand(cx + ox, cz + oz, 8)) { land = false; break; }
        }
      }
      if (!land) continue;

      // Bund heritage strip is handled by dedicated landmark code
      if (cx > -560 && cx < -300 && cz > LM.bundNorth - 40 && cz < LM.bundSouth + 40) continue;

      // Lujiazui central green + landmark plazas
      const dPark = Math.hypot(cx - LM.park[0], cz - LM.park[1]);
      if (dPark < 185) { blocks.push({ x: cx, z: cz, w: half * 2, d: half * 2, kind: 'park', hero: true }); continue; }
      if (inLandmarkZone(cx, cz, 18)) {
        blocks.push({ x: cx, z: cz, w: half * 2, d: half * 2, kind: 'plaza' });
        continue;
      }

      const r = hash2(ix, iz, seed);
      const noise = fbm2(ix * 0.19 + 3.1, iz * 0.19 + 7.7, seed);
      const parkChance = green * 0.85 * (0.35 + noise);
      if (r < parkChance) {
        blocks.push({ x: cx, z: cz, w: half * 2, d: half * 2, kind: 'park', noise });
        continue;
      }
      const built = r < parkChance + clamp(0.42 + density * 0.62, 0, 1);
      if (!built) { blocks.push({ x: cx, z: cz, w: half * 2, d: half * 2, kind: 'empty' }); continue; }

      blocks.push({ x: cx, z: cz, w: half * 2, d: half * 2, kind: 'build', ix, iz });
    }
  }
  return blocks;
}

// Recursively split a block into building lots.
export function splitBlock(block, density, rand) {
  const lots = [];
  const target = 1 + Math.floor(density * 2.4 + rand() * 1.4); // 1..4
  const rec = (x, z, w, d, depth) => {
    if (depth >= 2 || lots.length >= target - 1 && depth > 0) { lots.push({ x, z, w, d }); return; }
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
