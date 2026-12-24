// 程序化建筑体量（贴合山地：底面埋入坡里，不悬空）。
// 墙面按立面风格合并为单材质网格，屋顶/设备另合并。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, clamp } from './rng.js';
import { splitBlock, heightFactor, inLandmarkZone, corridorFactor, isLand, LM } from './layout.js';
import { terrainHeightMesh as terrainHeight } from './terrain.js';
import { FACADE_TILE } from './textures.js';

const STYLES = {
  glass:    { cellW: 6.2, cellH: 3.8, roof: [0.26, 0.30, 0.36], rough: 0.32, metal: 0.42 },
  concrete: { cellW: 5.0, cellH: 3.1, roof: [0.34, 0.33, 0.31], rough: 0.9,  metal: 0.04 },
  wood:     { cellW: 4.4, cellH: 3.4, roof: [0.20, 0.19, 0.18], rough: 0.86, metal: 0.02 }
};

function wallBox(w, h, d, x, y, z, style, rnd, tint) {
  const { cellW, cellH } = STYLES[style];
  const su = 1 / (cellW * FACADE_TILE), sv = 1 / (cellH * FACADE_TILE);
  const ox = Math.floor(rnd() * FACADE_TILE) / FACADE_TILE, oy = Math.floor(rnd() * FACADE_TILE) / FACADE_TILE;
  const hw = w / 2, hd = d / 2;
  const faces = [
    { u: [0, 0, -1], n: [1, 0, 0],  o: [hw, 0, hd],   len: d },
    { u: [0, 0, 1],  n: [-1, 0, 0], o: [-hw, 0, -hd], len: d },
    { u: [1, 0, 0],  n: [0, 0, 1],  o: [-hw, 0, hd],  len: w },
    { u: [-1, 0, 0], n: [0, 0, -1], o: [hw, 0, -hd],  len: w }
  ];
  const pos = [], nor = [], uv = [], col = [], idx = [];
  for (const f of faces) {
    const base = pos.length / 3;
    const p = [
      [f.o[0], f.o[1], f.o[2]],
      [f.o[0] + f.u[0] * f.len, f.o[1], f.o[2] + f.u[2] * f.len],
      [f.o[0] + f.u[0] * f.len, f.o[1] + h, f.o[2] + f.u[2] * f.len],
      [f.o[0], f.o[1] + h, f.o[2]]
    ];
    const uLen = f.len * su, vLen = h * sv;
    const uvs = [[0, 0], [uLen, 0], [uLen, vLen], [0, vLen]];
    for (let i = 0; i < 4; i++) {
      pos.push(p[i][0] + x, p[i][1] + y, p[i][2] + z);
      nor.push(f.n[0], f.n[1], f.n[2]);
      uv.push(uvs[i][0] + ox, uvs[i][1] + oy);
      col.push(tint[0], tint[1], tint[2]);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

function roofQuad(w, d, x, y, z, tint) {
  const hw = w / 2, hd = d / 2;
  const pos = [x - hw, y, z + hd, x + hw, y, z + hd, x + hw, y, z - hd, x - hw, y, z - hd];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute([
    tint[0], tint[1], tint[2], tint[0], tint[1], tint[2],
    tint[0], tint[1], tint[2], tint[0], tint[1], tint[2]], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

function detailBox(w, h, d, x, y, z, tint) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = tint[0]; arr[i * 3 + 1] = tint[1]; arr[i * 3 + 2] = tint[2]; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  geo.translate(x, y + h / 2, z);
  return geo;
}

function detailCyl(r, h, x, y, z, tint, seg = 6) {
  const geo = new THREE.CylinderGeometry(r * 0.6, r, h, seg);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = tint[0]; arr[i * 3 + 1] = tint[1]; arr[i * 3 + 2] = tint[2]; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  geo.translate(x, y + h / 2, z);
  return geo;
}

export function buildCity(blocks, params, facadeSets) {
  const { seed, density, skyline } = params;
  const groups = {
    glass: { walls: [], details: [] },
    concrete: { walls: [], details: [] },
    wood: { walls: [], details: [] }
  };
  let count = 0, maxH = 0, floating = 0, minBase = Infinity;

  for (const block of blocks) {
    if (block.kind !== 'build') continue;
    const rand = mulberry32((seed * 13 + block.ix * 7919 + block.iz * 104729) >>> 0);
    const lots = splitBlock(block, density, rand);

    for (const lot of lots) {
      const margin = 7;
      let w = lot.w - margin * 2, d = lot.d - margin * 2;
      if (w < 14 || d < 14) continue;
      if (!isLand(lot.x, lot.z, 22)) continue;
      if (inLandmarkZone(lot.x, lot.z, 10)) continue;

      // 地形取样：四角 + 中心
      const hC = terrainHeight(lot.x, lot.z);
      const hs = [hC];
      for (const [ox, oz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) hs.push(terrainHeight(lot.x + ox, lot.z + oz));
      const hMin = Math.min(...hs), hMax = Math.max(...hs);
      // 陡坡地块：缩小体量或跳过
      if (hMax - hMin > Math.min(w, d) * 0.9) continue;
      if (hMin < 4) continue;                  // 贴水太近，留给滨江路/岸壁
      const baseY = hMin - 2.0;                // 埋进坡里 2m，绝不悬空

      const hf = heightFactor(lot.x, lot.z);
      const corr = corridorFactor(lot.x, lot.z);
      const dJfb = Math.hypot(lot.x - LM.jiefangbei[0], lot.z - LM.jiefangbei[1]);
      const dJbz = Math.hypot(lot.x - 450, lot.z + 300);

      // 风格：核心玻璃，渝中老城砖木/混凝土，山地低层混凝土
      let style;
      if (dJfb < 420 || dJbz < 430) style = rand() < 0.72 ? 'glass' : 'concrete';
      else if (hMax > 95) style = rand() < 0.35 ? 'concrete' : 'wood';
      else if (hf > 0.22) style = rand() < 0.4 ? 'glass' : 'concrete';
      else style = rand() < 0.2 ? 'wood' : 'concrete';

      let h;
      const towerChance = style === 'glass' ? 0.22 : 0.05;
      let mult = 0.5 + rand() * 0.85;
      if (rand() < towerChance) mult *= 1.45;
      h = 13 + 240 * hf * skyline * mult;
      if (hf < 0.12) h = 9 + rand() * 18;
      if (hMax > 120) h *= 0.6;
      // 地标降高缓冲
      const dLm = Math.min(
        Math.hypot(lot.x - LM.raffles[0], lot.z - LM.raffles[1]),
        Math.hypot(lot.x - LM.jiefangbei[0], lot.z - LM.jiefangbei[1]),
        Math.hypot(lot.x - LM.grandTheatre[0], lot.z - LM.grandTheatre[1])
      );
      if (dLm < 260) h *= 0.55;
      h *= corr;
      h = clamp(h, 9, 250 * skyline);
      // 含埋深的总高度（顶面 = baseY + totalH）
      const totalH = h + (hC - baseY);

      let tiers = 1;
      if (h > 115) {
        const cap = 40 + rand() * 12;
        if (w > cap) w = cap + rand() * 6;
        if (d > cap) d = cap + rand() * 6;
        tiers = 2;
      } else if (h > 62) {
        if (w > 54) w = 54 + rand() * 10;
        if (d > 54) d = 54 + rand() * 10;
      }

      const st = STYLES[style];
      const tint = style === 'glass'
        ? [0.84 + rand() * 0.2, 0.92 + rand() * 0.18, 1.0 + rand() * 0.22]
        : style === 'wood'
          ? [0.92 + rand() * 0.16, 0.86 + rand() * 0.14, 0.78 + rand() * 0.14]
          : [0.88 + rand() * 0.2, 0.86 + rand() * 0.2, 0.84 + rand() * 0.2];
      const roofTint = [st.roof[0] * tint[0], st.roof[1] * tint[1], st.roof[2] * tint[2]];

      const G = groups[style];
      if (tiers === 2) {
        const h1 = totalH * 0.76, h2 = totalH * 0.24;
        G.walls.push(wallBox(w, h1, d, lot.x, baseY, lot.z, style, rand, tint));
        G.walls.push(wallBox(w * 0.72, h2, d * 0.72, lot.x, baseY + h1, lot.z, style, rand, tint));
        G.details.push(roofQuad(w * 0.72, d * 0.72, lot.x, baseY + h1 + h2, lot.z, roofTint));
        G.details.push(detailBox(w * 0.76, 2.4, d * 0.76, lot.x, baseY + h1 + h2, lot.z, roofTint));
        if (rand() < 0.55) G.details.push(detailBox(w * 0.46, 4 + rand() * 8, d * 0.46, lot.x, baseY + h1 + h2 + 2.4, lot.z, roofTint));
        if (rand() < 0.55) {
          const sh = 14 + rand() * 24;
          G.details.push(detailCyl(1.5, sh, lot.x, baseY + h1 + h2 + 2.4, lot.z, roofTint, 6));
        }
      } else {
        G.walls.push(wallBox(w, totalH, d, lot.x, baseY, lot.z, style, rand, tint));
        G.details.push(roofQuad(w, d, lot.x, baseY + totalH, lot.z, roofTint));
        G.details.push(detailBox(w + 1.2, 1.5, d + 1.2, lot.x, baseY + totalH, lot.z, roofTint));
        if (rand() < 0.6) {
          const mw = w * (0.24 + rand() * 0.24), md = d * (0.24 + rand() * 0.24);
          G.details.push(detailBox(mw, 2.4 + rand() * 3.4, md, lot.x + (rand() - 0.5) * w * 0.22, baseY + totalH + 1.5, lot.z + (rand() - 0.5) * d * 0.22, roofTint));
        }
      }
      // 悬空自检：底面必须低于地面
      if (baseY > hMin + 0.5) floating++;
      minBase = Math.min(minBase, baseY);
      count++;
      if (h > maxH) maxH = h;
    }
  }

  const root = new THREE.Group();
  root.name = 'city';
  const materials = {};

  for (const style of Object.keys(groups)) {
    const G = groups[style];
    const st = STYLES[style];
    const tex = facadeSets[style];
    const facadeMat = new THREE.MeshStandardMaterial({
      map: tex.map,
      emissiveMap: tex.emissive,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.0,
      roughness: st.rough,
      metalness: st.metal,
      vertexColors: true,
      envMapIntensity: style === 'glass' ? 1.15 : 0.45
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.92, metalness: 0.05, vertexColors: true, envMapIntensity: 0.4
    });
    materials[style] = { facade: facadeMat, roof: roofMat };

    if (G.walls.length) {
      const merged = mergeGeometries(G.walls, false);
      G.walls.forEach(g => g.dispose());
      const mesh = new THREE.Mesh(merged, facadeMat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.name = 'city-' + style;
      root.add(mesh);
    }
    if (G.details.length) {
      const mergedD = mergeGeometries(G.details, false);
      G.details.forEach(g => g.dispose());
      const meshD = new THREE.Mesh(mergedD, roofMat);
      meshD.castShadow = true; meshD.receiveShadow = true;
      root.add(meshD);
    }
  }

  return { root, count, maxH, materials, floating, minBase: isFinite(minBase) ? minBase : 0 };
}
