// Procedural building massing: merged box geometry per facade style.
// Walls (4 side quads, facade texture) and roofs/details are merged separately
// so each style renders with just two single-material meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, clamp } from './rng.js';
import { splitBlock, heightFactor, LM, westBankAtZ } from './layout.js';
import { FACADE_TILE } from './textures.js';

const STYLES = {
  glass:    { cellW: 6.4, cellH: 3.8, roof: [0.30, 0.34, 0.39], rough: 0.34, metal: 0.45 },
  stone:    { cellW: 4.6, cellH: 4.2, roof: [0.40, 0.36, 0.30], rough: 0.86, metal: 0.04 },
  concrete: { cellW: 5.2, cellH: 3.2, roof: [0.38, 0.39, 0.42], rough: 0.9,  metal: 0.05 }
};

// 4 side quads, correct outward winding, UVs scaled to real-world window cells
function wallBox(w, h, d, x, y, z, style, rnd, tint) {
  const { cellW, cellH } = STYLES[style];
  const su = 1 / (cellW * FACADE_TILE), sv = 1 / (cellH * FACADE_TILE);
  const ox = Math.floor(rnd() * FACADE_TILE) / FACADE_TILE, oy = Math.floor(rnd() * FACADE_TILE) / FACADE_TILE;
  const hw = w / 2, hd = d / 2;
  const faces = [
    { u: [0, 0, -1], n: [1, 0, 0],  o: [hw, 0, hd],   len: d },  // +x
    { u: [0, 0, 1],  n: [-1, 0, 0], o: [-hw, 0, -hd], len: d },  // -x
    { u: [1, 0, 0],  n: [0, 0, 1],  o: [-hw, 0, hd],  len: w },  // +z
    { u: [-1, 0, 0], n: [0, 0, -1], o: [hw, 0, -hd],  len: w }   // -z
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
  const geo = new THREE.CylinderGeometry(r * 0.7, r, h, seg);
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
    stone: { walls: [], details: [] },
    concrete: { walls: [], details: [] }
  };
  let count = 0;
  let maxH = 0;

  for (const block of blocks) {
    if (block.kind !== 'build') continue;
    const rand = mulberry32((seed * 13 + block.ix * 7919 + block.iz * 104729) >>> 0);
    const lots = splitBlock(block, density, rand);
    const nearBund = block.x > -640 && block.x < -270 && block.z > LM.bundNorth - 40 && block.z < LM.bundSouth + 90;

    for (const lot of lots) {
      const margin = 7;
      let w = lot.w - margin * 2, d = lot.d - margin * 2;
      if (w < 14 || d < 14) continue;

      const hf = heightFactor(lot.x, lot.z);
      const dLuj = Math.hypot(lot.x - 520, lot.z + 760);

      let style;
      if (nearBund) style = rand() < 0.62 ? 'stone' : 'concrete';
      else if (dLuj < 820) style = rand() < 0.76 ? 'glass' : 'concrete';
      else if (hf > 0.28) style = rand() < 0.45 ? 'glass' : 'concrete';
      else style = rand() < 0.16 ? 'glass' : 'concrete';

      let h;
      if (nearBund) {
        h = 22 + rand() * 26;
      } else {
        const towerChance = style === 'glass' ? 0.16 : 0.04;
        let mult = 0.55 + rand() * 0.8;
        if (rand() < towerChance) mult *= 1.45;
        h = 14 + 300 * hf * skyline * mult;
        if (hf < 0.13) h = 10 + rand() * 22;
        // keep the landmark silhouettes readable: lower neighbours in the core
        const dLm = Math.min(
          Math.hypot(lot.x - LM.jinmao[0], lot.z - LM.jinmao[1]),
          Math.hypot(lot.x - LM.swfc[0], lot.z - LM.swfc[1]),
          Math.hypot(lot.x - LM.shanghai[0], lot.z - LM.shanghai[1]),
          Math.hypot(lot.x - LM.pearl[0], lot.z - LM.pearl[1])
        );
        if (dLm < 240) h *= 0.5;
        // keep a view corridor along the east bank opposite the Bund
        if (lot.z > -760 && lot.z < 140) {
          const b = westBankAtZ(lot.z);
          const eastBank = b.cx + b.hw;
          if (lot.x > eastBank && lot.x < eastBank + 230) h *= 0.42;
        }
        h = clamp(h, 10, 360 * skyline);
      }

      let tiers = 1;
      if (h > 130) {
        const cap = 44 + rand() * 14;
        if (w > cap) w = cap + rand() * 6;
        if (d > cap) d = cap + rand() * 6;
        tiers = 2;
      } else if (h > 70) {
        if (w > 58) w = 58 + rand() * 10;
        if (d > 58) d = 58 + rand() * 10;
      }

      const st = STYLES[style];
      const tint = style === 'glass'
        ? [0.86 + rand() * 0.2, 0.93 + rand() * 0.18, 1.0 + rand() * 0.22]
        : style === 'stone'
          ? [0.95 + rand() * 0.12, 0.93 + rand() * 0.1, 0.88 + rand() * 0.1]
          : [0.86 + rand() * 0.2, 0.88 + rand() * 0.2, 0.9 + rand() * 0.2];
      const roofTint = [st.roof[0] * tint[0], st.roof[1] * tint[1], st.roof[2] * tint[2]];

      const G = groups[style];
      if (tiers === 2) {
        const h1 = h * 0.78, h2 = h * 0.22;
        G.walls.push(wallBox(w, h1, d, lot.x, 0, lot.z, style, rand, tint));
        G.walls.push(wallBox(w * 0.74, h2, d * 0.74, lot.x, h1, lot.z, style, rand, tint));
        G.details.push(roofQuad(w * 0.74, d * 0.74, lot.x, h1 + h2, lot.z, roofTint));
        G.details.push(detailBox(w * 0.78, 2.4, d * 0.78, lot.x, h1 + h2, lot.z, roofTint));
        if (rand() < 0.55) {
          G.details.push(detailBox(w * 0.5, 4 + rand() * 8, d * 0.5, lot.x, h1 + h2 + 2.4, lot.z, roofTint));
        }
        if (rand() < 0.5) {
          const sh = 14 + rand() * 26;
          G.details.push(detailCyl(1.5, sh, lot.x, h1 + h2 + 2.4, lot.z, roofTint, 6));
        }
      } else {
        G.walls.push(wallBox(w, h, d, lot.x, 0, lot.z, style, rand, tint));
        G.details.push(roofQuad(w, d, lot.x, h, lot.z, roofTint));
        G.details.push(detailBox(w + 1.2, 1.6, d + 1.2, lot.x, h, lot.z, roofTint));
        if (rand() < 0.6) {
          const mw = w * (0.25 + rand() * 0.25), md = d * (0.25 + rand() * 0.25);
          G.details.push(detailBox(mw, 2.5 + rand() * 3.5, md, lot.x + (rand() - 0.5) * w * 0.25, h + 1.6, lot.z + (rand() - 0.5) * d * 0.25, roofTint));
        }
      }
      count++;
      if (h > maxH) maxH = h;
    }
  }

  // ---- merge + materials ----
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
      envMapIntensity: style === 'glass' ? 1.15 : 0.5
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.05,
      vertexColors: true,
      envMapIntensity: 0.4
    });
    materials[style] = { facade: facadeMat, roof: roofMat };

    if (G.walls.length) {
      const merged = mergeGeometries(G.walls, false);
      G.walls.forEach(g => g.dispose());
      const mesh = new THREE.Mesh(merged, facadeMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = 'city-' + style;
      root.add(mesh);
    }
    if (G.details.length) {
      const mergedD = mergeGeometries(G.details, false);
      G.details.forEach(g => g.dispose());
      const meshD = new THREE.Mesh(mergedD, roofMat);
      meshD.castShadow = true;
      meshD.receiveShadow = true;
      root.add(meshD);
    }
  }

  return { root, count, maxH, materials };
}
