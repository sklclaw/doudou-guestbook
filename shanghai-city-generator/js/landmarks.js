// Shanghai identity: Oriental Pearl, Shanghai Tower, SWFC, Jin Mao, IFC,
// the Bund heritage row, Waibaidu Bridge, cable-stayed river bridge,
// river tunnel portals, boats, promenades, street lamps and park trees.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, hash2, clamp } from './rng.js';
import { LM, riverSamples, creekSamples, westBankAtZ, isLand, riverDist } from './layout.js';
import { FACADE_TILE } from './textures.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function std(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color, roughness: opts.rough ?? 0.75, metalness: opts.metal ?? 0.1,
    emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 0,
    side: opts.side ?? THREE.FrontSide, transparent: opts.transparent ?? false, opacity: opts.opacity ?? 1
  });
}

function scaleUV(geo, ru, rv, ou = 0, ov = 0) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ru + ou, uv.getY(i) * rv + ov);
  uv.needsUpdate = true;
}

function strut(a, b, r, mat, seg = 6) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.clone().normalize());
  mesh.castShadow = true;
  return mesh;
}

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ribbon geometry following a curve's bank offset
function nearCreekMouth(x, z) { return Math.hypot(x + 100, z + 690) < 135; }

function bankRibbon(samples, offsetFn, width, y, mat, side = 1) {
  const pts = [];
  for (const s of samples) {
    if (nearCreekMouth(s.x, s.z)) { pts.push(null); continue; }
    const nx = -s.tz, nz = s.tx; // left normal (rotate tangent 90°)
    const off = s.half * side + (typeof offsetFn === 'function' ? offsetFn(s) : offsetFn);
    pts.push({ x: s.x + nx * off, z: s.z + nz * off, nx, nz });
  }
  const pos = [], uv = [], idx = [];
  let run = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (!p) { run = 0; continue; }
    const a = { x: p.x - p.nx * width * 0.5, z: p.z - p.nz * width * 0.5 };
    const b = { x: p.x + p.nx * width * 0.5, z: p.z + p.nz * width * 0.5 };
    pos.push(a.x, y, a.z, b.x, y, b.z);
    uv.push(0, i / 8, 1, i / 8);
    if (run > 0 && pts[i - 1]) {
      const k = pos.length / 3 - 4;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    run++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// sloped embankment wall along a bank
function bankWall(samples, side, y0, y1, mat) {
  const pos = [], idx = [];
  let prevValid = false;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (nearCreekMouth(s.x, s.z)) { prevValid = false; continue; }
    const nx = -s.tz, nz = s.tx;
    const off = s.half * side;
    const x = s.x + nx * off, z = s.z + nz * off;
    pos.push(x, y0, z, x, y1, z);
    if (prevValid) {
      const k = pos.length / 3 - 4;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
    prevValid = true;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.material.side = THREE.DoubleSide;
  return m;
}

export function buildLandmarks({ facadeSets, glowTex, clockTex, blocks }) {
  const group = new THREE.Group();
  group.name = 'landmarks';
  const emissive = []; // { mat, day, night }
  const labels = [];
  const glowSprites = []; // { sprite, base }
  const lamps = [];

  const reg = (mat, day, night) => { emissive.push({ mat, day, night }); return mat; };

  const stoneTex = facadeSets.stone;
  const glassTex = facadeSets.glass;
  const concreteTex = facadeSets.concrete;

  const stoneMat = reg(new THREE.MeshStandardMaterial({
    map: stoneTex.map, emissiveMap: stoneTex.emissive, emissive: 0xffffff, emissiveIntensity: 0,
    roughness: 0.88, metalness: 0.03, color: 0xfff2dc
  }), 0, 1.1);
  const stoneMat2 = reg(new THREE.MeshStandardMaterial({
    map: stoneTex.map, emissiveMap: stoneTex.emissive, emissive: 0xffffff, emissiveIntensity: 0,
    roughness: 0.85, metalness: 0.05, color: 0xe8d7bd
  }), 0, 1.0);
  const glassMat = reg(new THREE.MeshStandardMaterial({
    map: glassTex.map, emissiveMap: glassTex.emissive, emissive: 0xffffff, emissiveIntensity: 0,
    roughness: 0.26, metalness: 0.42, color: 0xdfeefb, envMapIntensity: 1.35
  }), 0, 1.05);
  const glassMat2 = reg(new THREE.MeshStandardMaterial({
    map: glassTex.map, emissiveMap: glassTex.emissive, emissive: 0xffffff, emissiveIntensity: 0,
    roughness: 0.32, metalness: 0.38, color: 0xc6d8e8, envMapIntensity: 1.25
  }), 0, 0.95);
  const concreteMat = reg(new THREE.MeshStandardMaterial({
    map: concreteTex.map, emissiveMap: concreteTex.emissive, emissive: 0xffffff, emissiveIntensity: 0,
    roughness: 0.9, metalness: 0.04, color: 0xf0f0f0
  }), 0, 1.0);

  const stoneGrey = reg(new THREE.MeshStandardMaterial({
    map: stoneTex.map, emissiveMap: stoneTex.emissive, emissive: 0xffffff, emissiveIntensity: 0,
    roughness: 0.86, metalness: 0.04, color: 0xc4c6c2
  }), 0, 1.0);
  const brickMat = reg(new THREE.MeshStandardMaterial({
    map: stoneTex.map, emissiveMap: stoneTex.emissive, emissive: 0xffffff, emissiveIntensity: 0,
    roughness: 0.9, metalness: 0.02, color: 0xb4765c
  }), 0, 0.9);

  const roofCopper = std(0x336b5a, { rough: 0.55, metal: 0.4 });
  const roofDark = std(0x3a3f45, { rough: 0.8 });
  const roofGold = reg(std(0xb89a55, { rough: 0.35, metal: 0.8, emissive: 0xffc46b, ei: 0 }), 0, 0.55);
  const roofSilver = std(0x9aa4ae, { rough: 0.35, metal: 0.75 });
  const steelMat = std(0x6d7a76, { rough: 0.5, metal: 0.5 });
  const whiteMat = std(0xd9d4d0, { rough: 0.5, metal: 0.25 });
  const pinkMat = reg(std(0xd06a9a, { rough: 0.42, metal: 0.3, emissive: 0xff5fa0, ei: 0 }), 0.04, 0.7);
  const mastMat = std(0xb8bcc2, { rough: 0.45, metal: 0.6 });
  const roadMat = std(0x4a4e55, { rough: 0.95 });
  const deckMat = std(0x6a7078, { rough: 0.85 });
  const cableMat = std(0xdfe3e8, { rough: 0.4, metal: 0.5 });
  const promMat = std(0x7a8086, { rough: 0.92, side: THREE.DoubleSide });

  // ============================================================
  // 1. 东方明珠 Oriental Pearl Tower
  // ============================================================
  {
    const [px, pz] = LM.pearl;
    const g = new THREE.Group();
    g.position.set(px, 0, pz);
    // plinth + base ring
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(34, 38, 7, 32), concreteMat);
    plinth.position.y = 3.5; plinth.castShadow = true; plinth.receiveShadow = true; g.add(plinth);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(24, 27, 10, 32), pinkMat);
    ring.position.y = 12; ring.castShadow = true; g.add(ring);
    // three columns
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const cx = Math.cos(a) * 10.5, cz = Math.sin(a) * 10.5;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.4, 286, 14), whiteMat);
      col.position.set(cx, 7 + 143, cz); col.castShadow = true; g.add(col);
      // diagonal support to lower sphere
      g.add(strut(V3(Math.cos(a) * 30, 6, Math.sin(a) * 30), V3(cx * 0.55, 72, cz * 0.55), 2.6, whiteMat, 8));
      // small leg to ring
      g.add(strut(V3(Math.cos(a) * 22, 6, Math.sin(a) * 22), V3(cx, 42, cz), 2.2, whiteMat, 8));
    }
    // spheres
    const s1 = new THREE.Mesh(new THREE.SphereGeometry(27, 32, 24), pinkMat);
    s1.position.y = 96; s1.castShadow = true; g.add(s1);
    const s2 = new THREE.Mesh(new THREE.SphereGeometry(22.5, 32, 24), pinkMat);
    s2.position.y = 272; s2.castShadow = true; g.add(s2);
    const s3 = new THREE.Mesh(new THREE.SphereGeometry(9.5, 24, 18), pinkMat);
    s3.position.y = 352; s3.castShadow = true; g.add(s3);
    // rings around spheres
    for (const [r, y] of [[27.6, 96], [23.1, 272], [10, 352]]) {
      const tor = new THREE.Mesh(new THREE.TorusGeometry(r, 0.9, 8, 40), whiteMat);
      tor.rotation.x = Math.PI / 2; tor.position.y = y; g.add(tor);
    }
    // central shaft between upper sphere and space module
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 7.5, 62, 12), whiteMat);
    shaft.position.y = 292 + 31; shaft.castShadow = true; g.add(shaft);
    // antenna mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 3.4, 112, 8), mastMat);
    mast.position.y = 360 + 56; mast.castShadow = true; g.add(mast);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 1.1, 22, 6), mastMat);
    tip.position.y = 472 + 11; g.add(tip);

    // glow sprites (night)
    for (const [y, s] of [[96, 110], [272, 95], [352, 45], [486, 26]]) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: y === 486 ? 0xff6b5a : 0xff5fa2, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      sp.scale.set(s, s, 1); sp.position.set(px, y, pz);
      group.add(sp); glowSprites.push({ sprite: sp, base: y === 486 ? 0.3 : 0.26 });
    }
    group.add(g);
    labels.push({ name: '东方明珠', en: 'ORIENTAL PEARL', pos: V3(px, 505, pz), cls: '', prio: 10 });
  }

  // ============================================================
  // 2. 上海中心 Shanghai Tower (twisting tapered rounded triangle)
  // ============================================================
  {
    const [tx, tz] = LM.shanghai;
    const H = 632, SEGY = 90, SEGR = 40, TWIST = Math.PI * 1.0;
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= SEGY; j++) {
      const t = j / SEGY;
      const R = 46 - 16 * t;
      for (let i = 0; i <= SEGR; i++) {
        const a = (i / SEGR) * Math.PI * 2;
        // rounded triangle cross-section
        const rr = R * (0.72 + 0.28 * Math.cos(3 * a));
        const rot = a + TWIST * t;
        const topY = H - 34 * (0.5 + 0.5 * Math.cos(a - 1.2));
        const y = t * topY;
        pos.push(Math.cos(rot) * rr, y, Math.sin(rot) * rr);
        uv.push((i / SEGR) * 6 + t * 1.2, y / (3.8 * FACADE_TILE));
      }
    }
    for (let j = 0; j < SEGY; j++) {
      for (let i = 0; i < SEGR; i++) {
        const a = j * (SEGR + 1) + i, b = a + 1, c = a + SEGR + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const tower = new THREE.Mesh(geo, glassMat);
    tower.position.set(tx, 0, tz);
    tower.castShadow = true; tower.receiveShadow = true;
    group.add(tower);

    // podium / base
    const base = new THREE.Mesh(new THREE.CylinderGeometry(52, 58, 16, 24), glassMat2);
    base.position.set(tx, 8, tz); base.castShadow = true; base.receiveShadow = true; group.add(base);

    // crown ring + light band (night)
    const crownMat = reg(std(0x9fd6ff, { rough: 0.4, metal: 0.2, emissive: 0x8fd0ff, ei: 0 }), 0.05, 0.85);
    const crown = new THREE.Mesh(new THREE.TorusGeometry(31, 1.4, 8, 48), crownMat);
    crown.rotation.x = Math.PI / 2; crown.position.set(tx, H - 24, tz); group.add(crown);
    const crown2 = new THREE.Mesh(new THREE.TorusGeometry(32, 1.2, 8, 48), crownMat);
    crown2.rotation.x = Math.PI / 2; crown2.position.set(tx, H - 60, tz); group.add(crown2);

    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0x9fd0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    sp.scale.set(150, 150, 1); sp.position.set(tx, H - 10, tz); group.add(sp);
    glowSprites.push({ sprite: sp, base: 0.24 });
    labels.push({ name: '上海中心', en: 'SHANGHAI TOWER · 632m', pos: V3(tx, H + 26, tz), cls: '', prio: 10 });
  }

  // ============================================================
  // 3. 环球金融中心 SWFC (bottle opener)
  // ============================================================
  {
    const [sx, sz] = LM.swfc;
    const g = new THREE.Group(); g.position.set(sx, 0, sz);
    // tapered body via scaled stacked boxes
    const bodyH = 400;
    const bodyGeo = new THREE.BoxGeometry(52, bodyH, 52);
    // taper top vertices inward
    {
      const p = bodyGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > 0) {
          p.setX(i, p.getX(i) * 0.88);
          p.setZ(i, p.getZ(i) * 0.88);
        }
      }
      p.needsUpdate = true;
      bodyGeo.computeVertexNormals();
      scaleUV(bodyGeo, 52 / (6.4 * FACADE_TILE), bodyH / (3.8 * FACADE_TILE));
    }
    const body = new THREE.Mesh(bodyGeo, glassMat2);
    body.position.y = bodyH / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
    // bottle opener: two prongs + top bar, leaving a tall trapezoid aperture
    const prongH = 80, prongW = 12, prongD = 42;
    for (const sgn of [-1, 1]) {
      const pr = box(prongW, prongH, prongD, glassMat, sgn * 20, bodyH, 0);
      g.add(pr);
    }
    const topBar = box(54, 16, prongD, glassMat, 0, bodyH + prongH, 0);
    g.add(topBar);
    // crown light
    const lineMat = reg(std(0xbfe6ff, { rough: 0.4, metal: 0.2, emissive: 0x9ad8ff, ei: 0 }), 0.05, 0.9);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(54.6, 1.6, 1), lineMat);
    strip.position.set(0, bodyH + prongH + 16, prongD / 2 + 0.5); g.add(strip);
    const strip2 = strip.clone(); strip2.position.z = -prongD / 2 - 0.5; g.add(strip2);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xa8dcff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    sp.scale.set(120, 120, 1); sp.position.set(sx, 492, sz); group.add(sp);
    glowSprites.push({ sprite: sp, base: 0.22 });
    group.add(g);
    labels.push({ name: '环球金融中心', en: 'SWFC · 492m', pos: V3(sx + 50, 540, sz - 40), cls: '', prio: 9 });
  }

  // ============================================================
  // 4. 金茂大厦 Jin Mao (octagonal pagoda tiers)
  // ============================================================
  {
    const [jx, jz] = LM.jinmao;
    const g = new THREE.Group(); g.position.set(jx, 0, jz);
    const tiers = [
      [38, 32, 150], [32, 26, 95], [26, 19, 70], [19, 12, 45], [12, 6, 25]
    ];
    let y = 0;
    for (const [rb, rt, h] of tiers) {
      const geo = new THREE.CylinderGeometry(rt, rb, h, 8, 1);
      scaleUV(geo, 4, h / (4.2 * FACADE_TILE));
      const m = new THREE.Mesh(geo, glassMat2);
      m.position.y = y + h / 2; m.rotation.y = Math.PI / 8;
      m.castShadow = true; m.receiveShadow = true; g.add(m);
      // tier cornice ring
      const cor = new THREE.Mesh(new THREE.CylinderGeometry(rt + 1.6, rt + 1.6, 2.4, 8), roofSilver);
      cor.position.y = y + h; cor.rotation.y = Math.PI / 8; g.add(cor);
      y += h;
    }
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 4.2, 36, 8), roofSilver);
    spire.position.y = y + 18; g.add(spire);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffe0a8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    sp.scale.set(80, 80, 1); sp.position.set(jx, 420, jz); group.add(sp);
    glowSprites.push({ sprite: sp, base: 0.3 });
    group.add(g);
    labels.push({ name: '金茂大厦', en: 'JIN MAO · 421m', pos: V3(jx - 60, 440, jz + 40), cls: '', prio: 9 });
  }

  // ============================================================
  // 5. 国金中心 IFC twin towers
  // ============================================================
  {
    const specs = [
      { x: LM.ifcA[0], z: LM.ifcA[1], h: 250, w: 42 },
      { x: LM.ifcB[0], z: LM.ifcB[1], h: 262, w: 44 }
    ];
    for (const s of specs) {
      const geo = new THREE.BoxGeometry(s.w, s.h, s.w);
      scaleUV(geo, s.w / (6.4 * FACADE_TILE), s.h / (3.8 * FACADE_TILE));
      const m = new THREE.Mesh(geo, glassMat);
      m.position.set(s.x, s.h / 2, s.z); m.castShadow = true; m.receiveShadow = true; group.add(m);
      const cap = box(s.w * 0.8, 6, s.w * 0.8, roofSilver, s.x, s.h, s.z); group.add(cap);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0x9fd6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      sp.scale.set(70, 70, 1); sp.position.set(s.x, s.h + 4, s.z); group.add(sp);
      glowSprites.push({ sprite: sp, base: 0.25 });
    }
    labels.push({ name: '陆家嘴金融区', en: 'LUJIAZUI', pos: V3(LM.ifcA[0], 285, LM.ifcA[1]), cls: '', prio: 4 });
  }

  // ============================================================
  // 6. 外滩万国建筑群 The Bund heritage row
  // ============================================================
  {
    const specs = [
      { z: -545, h: 50, roof: 'pyramid', color: roofCopper, name: '和平饭店', en: 'PEACE HOTEL' },
      { z: -480, h: 68, roof: 'chinese', color: std(0x2e5f5a, { rough: 0.6, metal: 0.3 }), name: '中国银行', en: 'BANK OF CHINA' },
      { z: -415, h: 44, roof: 'dome', color: roofGold, name: '汇丰银行', en: 'HSBC BUILDING' },
      { z: -350, h: 44, roof: 'clock', color: roofDark, name: '海关大楼', en: 'CUSTOMS HOUSE' },
      { z: -285, h: 38, roof: 'pediment', color: roofDark, name: '交通银行', en: 'BANK OF COMM.' },
      { z: -220, h: 34, roof: 'dome', color: roofCopper, name: '台湾银行', en: 'BANK OF TAIWAN' },
      { z: -155, h: 42, roof: 'pyramid', color: roofDark, name: '麦加利银行', en: 'CHARTERED BANK' },
      { z: -90, h: 36, roof: 'pediment', color: roofDark, name: '亚细亚大楼', en: 'ASIA BUILDING' },
      { z: -25, h: 40, roof: 'pyramid', color: roofCopper, name: '怡和洋行', en: 'JARDINE MATHESON' },
      { z: 40, h: 34, roof: 'pediment', color: roofDark, name: '中国通商银行', en: 'IMPERIAL BANK' },
      { z: 105, h: 44, roof: 'dome', color: roofDark, name: '大北电报', en: 'GREAT NORTHERN' },
      { z: 170, h: 36, roof: 'pediment', color: roofCopper, name: '外滩历史建筑', en: 'BUND HERITAGE' },
      { z: 235, h: 42, roof: 'pyramid', color: roofDark, name: '外滩历史建筑', en: 'BUND HERITAGE' }
    ];
    const bundMats = [stoneMat, stoneMat2, stoneGrey, brickMat];
    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const bank = westBankAtZ(sp.z);
      const frontX = bank.x - 46;
      const depth = 56 + (i % 3) * 8;
      const cx = frontX - depth / 2;
      const w = 54 + (i % 2) * 6;
      const mat = bundMats[i % 4];

      // podium + main shaft
      const pod = box(w + 5, 8, depth + 4, mat, cx, 0, sp.z); group.add(pod);
      const shaftGeo = new THREE.BoxGeometry(depth, sp.h - 8, w);
      scaleUV(shaftGeo, depth / (4.6 * FACADE_TILE), (sp.h - 8) / (4.2 * FACADE_TILE));
      const shaft = new THREE.Mesh(shaftGeo, mat);
      shaft.position.set(cx, 8 + (sp.h - 8) / 2, sp.z); shaft.castShadow = true; shaft.receiveShadow = true; group.add(shaft);

      // string courses + cornice + parapet
      group.add(box(depth + 1.6, 1.6, w + 1.6, mat, cx, 8 + (sp.h - 8) * 0.42, sp.z));
      group.add(box(depth + 2.4, 1.8, w + 2.4, mat, cx, 8 + (sp.h - 8) * 0.72, sp.z));
      group.add(box(depth + 5, 3.2, w + 5, mat, cx, sp.h, sp.z));
      group.add(box(depth + 2, 2.2, w + 2, mat, cx, sp.h + 3.2, sp.z));
      // pilaster strips on the river-facing facade
      for (let k = -2; k <= 2; k++) {
        const pil = box(2.2, sp.h - 12, 2.4, mat, frontX + 1, 8, sp.z + k * 10.5);
        group.add(pil);
      }

      // roof features
      const topY = sp.h + 5.4;
      if (sp.roof === 'pyramid') {
        const ph = sp.name === '和平饭店' ? 30 : 20;
        const p = new THREE.Mesh(new THREE.ConeGeometry(w * 0.44, ph, 4), sp.color);
        p.rotation.y = Math.PI / 4; p.position.set(cx, topY + ph / 2, sp.z); p.castShadow = true; group.add(p);
        group.add(box(5, 5, 5, roofDark, cx, topY + ph, sp.z));
      } else if (sp.roof === 'chinese') {
        group.add(box(depth * 0.7, 8, w * 0.78, mat, cx, topY, sp.z));
        const p = new THREE.Mesh(new THREE.ConeGeometry(w * 0.46, 14, 4), sp.color);
        p.rotation.y = Math.PI / 4; p.position.set(cx, topY + 8 + 7, sp.z); p.castShadow = true; group.add(p);
      } else if (sp.roof === 'dome') {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(Math.min(w, depth) * 0.26, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), sp.color);
        dome.position.set(cx, topY, sp.z); dome.castShadow = true; group.add(dome);
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(w, depth) * 0.27, Math.min(w, depth) * 0.27, 6, 24), mat);
        drum.position.set(cx, topY + 1, sp.z); group.add(drum);
        const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.2, 6, 8), roofGold);
        finial.position.set(cx, topY + Math.min(w, depth) * 0.26 + 3, sp.z); group.add(finial);
      } else if (sp.roof === 'pediment') {
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(0, w * 0.5, 9, 4), sp.color);
        ped.rotation.y = Math.PI / 4; ped.scale.z = depth / w * 1.05;
        ped.position.set(cx, topY + 4.5, sp.z); group.add(ped);
      } else if (sp.roof === 'clock') {
        // clock tower
        const tw = 17;
        const th = 42;
        const tower = new THREE.Mesh(new THREE.BoxGeometry(tw, th, tw), mat);
        scaleUV(tower.geometry, tw / (4.6 * FACADE_TILE), th / (4.2 * FACADE_TILE));
        tower.position.set(cx + 4, topY + th / 2, sp.z); tower.castShadow = true; group.add(tower);
        group.add(box(tw + 3, 2.4, tw + 3, mat, cx + 4, topY + th, sp.z));
        // clock faces on 4 sides
        const cm = new THREE.MeshStandardMaterial({ map: clockTex, emissiveMap: clockTex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.7 });
        reg(cm, 0.05, 1.1);
        for (const [dx, dz, ry] of [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]]) {
          const face = new THREE.Mesh(new THREE.CircleGeometry(5.2, 24), cm);
          face.position.set(cx + 4 + dx * (tw / 2 + 0.15), topY + 32, sp.z + dz * (tw / 2 + 0.15));
          face.rotation.y = ry; group.add(face);
        }
        const cap = new THREE.Mesh(new THREE.ConeGeometry(tw * 0.8, 18, 4), sp.color);
        cap.rotation.y = Math.PI / 4; cap.position.set(cx + 4, topY + th + 2.4 + 9, sp.z); group.add(cap);
        labels.push({ name: '外滩 · 海关大楼', en: 'CUSTOMS HOUSE', pos: V3(cx + 4, topY + th + 28, sp.z), cls: '', prio: 7 });
      }
      if (sp.name === '和平饭店') {
        labels.push({ name: '和平饭店 · 绿顶', en: 'PEACE HOTEL', pos: V3(cx, topY + 46, sp.z), cls: '', prio: 7 });
      }

      // floodlight wash (night): warm emissive strip at podium
      const wash = new THREE.Mesh(new THREE.BoxGeometry(1.2, 4, w + 2), reg(std(0xffd9a0, { emissive: 0xffc87a, ei: 0, rough: 0.6 }), 0, 1.6));
      wash.position.set(frontX + 1.4, 4, sp.z); group.add(wash);
    }
    // 上海大厦 Broadway Mansions (north of Suzhou Creek)
    {
      const [bx, bz] = LM.broadway;
      const m = brickMat;
      const g1 = new THREE.Mesh(new THREE.BoxGeometry(46, 52, 34), m); g1.position.set(bx, 26, bz); g1.castShadow = true; group.add(g1);
      const g2 = new THREE.Mesh(new THREE.BoxGeometry(34, 14, 26), m); g2.position.set(bx, 59, bz); g2.castShadow = true; group.add(g2);
      const g3 = new THREE.Mesh(new THREE.BoxGeometry(22, 10, 18), m); g3.position.set(bx, 71, bz); g3.castShadow = true; group.add(g3);
      const sp = box(6, 8, 6, roofDark, bx, 76, bz); group.add(sp);
      // art-deco vertical piers
      for (let k = -3; k <= 3; k++) {
        group.add(box(2.4, 50, 2.4, stoneMat, bx - 22, 0, bz + k * 5));
        group.add(box(2.4, 50, 2.4, stoneMat, bx + 22, 0, bz + k * 5));
      }
      labels.push({ name: '上海大厦', en: 'BROADWAY MANSIONS', pos: V3(bx, 96, bz), cls: '', prio: 6 });
    }
    labels.push({ name: '外滩万国建筑群', en: 'THE BUND', pos: V3(-360, 80, -100), cls: '', prio: 8 });
  }

  // ============================================================
  // 7. 外白渡桥 Waibaidu Bridge (steel truss over Suzhou Creek)
  // ============================================================
  {
    const [bx, bz] = LM.waibaidu;
    const g = new THREE.Group();
    const len = 96, wid = 18, deckY = 5;
    // deck
    const deck = box(wid, 1.4, len, deckMat, bx, deckY, bz); group.add(deck);
    // two truss spans (north / south of centre pier)
    for (const half of [-1, 1]) {
      const zc = bz + half * len * 0.25;
      const span = len * 0.48;
      for (const side of [-1, 1]) {
        const x = bx + side * (wid / 2 - 0.8);
        // chords
        group.add(box(1.1, 1.1, span, steelMat, x, deckY + 10, zc));
        group.add(box(1.1, 1.1, span, steelMat, x, deckY + 1.4, zc));
        // verticals + diagonals
        const n = 6;
        for (let k = 0; k <= n; k++) {
          const z = zc - span / 2 + (span * k) / n;
          group.add(box(0.7, 10, 0.7, steelMat, x, deckY + 1.4, z));
          if (k < n) {
            const z2 = z + span / n;
            const diag = (k % 2 === 0);
            const a = V3(x, deckY + (diag ? 1.4 : 11.4), z);
            const b = V3(x, deckY + (diag ? 11.4 : 1.4), z2);
            group.add(strut(a, b, 0.42, steelMat, 5));
          }
        }
      }
      // top lateral bracing
      group.add(box(wid, 0.6, 0.6, steelMat, bx, deckY + 10.8, zc - span * 0.25));
      group.add(box(wid, 0.6, 0.6, steelMat, bx, deckY + 10.8, zc + span * 0.25));
    }
    // centre pier
    group.add(box(wid + 8, 3, 10, concreteMat, bx, 0, bz));
    // approach ramps
    group.add(box(wid + 4, 3, 34, deckMat, bx, 2, bz - len / 2 - 14));
    group.add(box(wid + 4, 3, 34, deckMat, bx, 2, bz + len / 2 + 14));
    labels.push({ name: '外白渡桥', en: 'WAIBADU BRIDGE', pos: V3(bx, 26, bz), cls: '', prio: 7 });
  }

  // ============================================================
  // 8. 南浦大桥式斜拉桥 cable-stayed bridge over the Huangpu
  // ============================================================
  {
    const bz = 980;
    // river centre at z=980
    let cx = 0, hw = 200;
    for (const s of riverSamples) {
      if (Math.abs(s.z - bz) < 25) { cx = s.x; hw = s.half; break; }
    }
    const span = hw * 2 + 340;
    const deckY = 44, deckW = 28;
    const g = new THREE.Group();
    // deck
    const deck = box(span, 3, deckW, deckMat, cx, deckY, bz); group.add(deck);
    // guard rails
    group.add(box(span, 1.2, 1, steelMat, cx, deckY + 3, bz - deckW / 2 + 1));
    group.add(box(span, 1.2, 1, steelMat, cx, deckY + 3, bz + deckW / 2 - 1));
    // approach viaducts
    group.add(box(180, 3, deckW, deckMat, cx - span / 2 - 90, deckY - 8, bz));
    group.add(box(180, 3, deckW, deckMat, cx + span / 2 + 90, deckY - 8, bz));
    // pylons (H shape)
    const pylonXs = [cx - hw * 0.62, cx + hw * 0.62];
    const topY = 150;
    for (const px of pylonXs) {
      for (const dz of [-deckW / 2 - 4, deckW / 2 + 4]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(7, topY, 7), concreteMat);
        leg.position.set(px, topY / 2, bz + dz); leg.castShadow = true; group.add(leg);
      }
      group.add(box(7, 5, deckW + 15, concreteMat, px, deckY + 16, bz));
      group.add(box(7, 5, deckW + 15, concreteMat, px, topY - 22, bz));
      // stay cables fanning to deck
      for (const dir of [-1, 1]) {
        for (let k = 1; k <= 9; k++) {
          const dx = dir * k * 17;
          for (const dz of [-deckW / 2 + 2, deckW / 2 - 2]) {
            const a = V3(px, topY - 4 - k * 1.6, bz + dz * 0.35);
            const b = V3(px + dx, deckY + 3, bz + dz);
            if (Math.abs(dx) > span / 2 - 20) continue;
            group.add(strut(a, b, 0.35, cableMat, 4));
          }
        }
      }
      // pylon beacon (night)
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 10), reg(std(0xff5a4a, { emissive: 0xff3b2a, ei: 0 }), 0.1, 1.8));
      beacon.position.set(px, topY + 2, bz); group.add(beacon);
    }
    // deck lamp points (emissive boxes, night only via material)
    const lampMat = reg(std(0xfff0c8, { emissive: 0xffd890, ei: 0, rough: 0.5 }), 0, 1.8);
    for (let x = -span / 2 + 40; x < span / 2 - 20; x += 70) {
      group.add(box(2, 1.4, 2, lampMat, cx + x, deckY + 4.5, bz - deckW / 2 + 1));
      group.add(box(2, 1.4, 2, lampMat, cx + x, deckY + 4.5, bz + deckW / 2 - 1));
    }
    // piers in water
    for (const px of [cx - hw * 0.9, cx + hw * 0.9]) {
      group.add(box(18, deckY - 3, 14, concreteMat, px, 0, bz));
    }
    group.add(g);
    labels.push({ name: '南浦大桥', en: 'NANPU BRIDGE', pos: V3(cx, topY + 18, bz), cls: '', prio: 6 });
  }

  // ============================================================
  // 9. 延安东路隧道 portals
  // ============================================================
  {
    const tz = 310;
    const portalMat = concreteMat;
    for (const [px, dir] of [[-300, 1], [250, -1]]) {
      const g = new THREE.Group();
      g.position.set(px, 0, tz);
      g.add(box(34, 14, 30, portalMat, 0, 0, 0));
      const mouth = new THREE.Mesh(new THREE.PlaneGeometry(26, 8.5), std(0x05070c, { rough: 1 }));
      mouth.position.set(dir * 17.2, 4.6, 0);
      mouth.rotation.y = dir * Math.PI / 2;
      g.add(mouth);
      // roof sign
      const signMat = reg(std(0x2a6fd6, { emissive: 0x2a6fd6, ei: 0 }), 0.2, 0.9);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.6, 16), signMat);
      sign.position.set(dir * 17.6, 12.4, 0); g.add(sign);
      group.add(g);
    }
    labels.push({ name: '延安东路隧道', en: 'YANAN EAST TUNNEL', pos: V3(-300, 34, tz), cls: '', prio: 5 });
  }

  // ============================================================
  // 10. Promenades + embankments + river/creek labels
  // ============================================================
  {
    // Bund promenade (west bank) along the north-south reach
    const bundSamples = riverSamples.filter(s => s.z > -585 && s.z < 420);
    const prom = bankRibbon(bundSamples, 20, 26, 2.2, promMat, -1);
    group.add(prom);
    // east bank riverside promenade near Lujiazui
    const eastSamples = riverSamples.filter(s => s.z > -1080 && s.z < -180);
    group.add(bankRibbon(eastSamples, 20, 26, 2.0, promMat, 1));
    // embankment walls
    group.add(bankWall(riverSamples, 1, 0, 2.2, promMat));
    group.add(bankWall(riverSamples, -1, 0, 2.0, promMat));
    // creek walls + promenade
    group.add(bankWall(creekSamples, 1, 0, 1.8, promMat));
    group.add(bankWall(creekSamples, -1, 0, 1.8, promMat));

    labels.push({ name: '黄浦江', en: 'HUANGPU RIVER', pos: V3(-60, 14, 150), cls: 'water', prio: 3 });
    labels.push({ name: '黄浦江弯道', en: 'THE BEND', pos: V3(60, 14, -1060), cls: 'water', prio: 3 });
    labels.push({ name: '苏州河', en: 'SUZHOU CREEK', pos: V3(-300, 10, -652), cls: 'water', prio: 4 });
    labels.push({ name: '陆家嘴中心绿地', en: 'CENTRAL GREEN', pos: V3(LM.park[0], 20, LM.park[1]), cls: '', prio: 2 });
  }

  // ============================================================
  // 11. Boats on the river
  
// 把静态地标网格按「材质 + 属性签名 + 阴影设置」合并成单个 mesh：
// 上海地标有 460+ 个独立 mesh、54 个材质，合并后 draw call 从 481 降到 ~70。
function mergeStaticMeshes(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  root.traverse(o => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    for (let p = o; p; p = p.parent) if (p.userData && p.userData.dynamic) return;
    const attrs = Object.keys(o.geometry.attributes).sort().join(',');
    const sig = `${o.material.uuid}|${attrs}|${o.geometry.index ? 'i' : 'n'}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
    if (!buckets.has(sig)) buckets.set(sig, { mat: o.material, cast: o.castShadow, recv: o.receiveShadow, list: [] });
    buckets.get(sig).list.push(o);
  });
  let mergedCount = 0, before = 0;
  for (const b of buckets.values()) {
    if (b.list.length < 2) continue;
    before += b.list.length;
    const geos = [];
    for (const o of b.list) {
      const g = o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    geos.forEach(g => g.dispose());
    if (!merged) continue;
    for (const o of b.list) { o.parent.remove(o); o.geometry.dispose(); }
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.recv;
    mesh.name = 'merged-landmark';
    root.add(mesh);
    mergedCount++;
  }
  return { buckets: mergedCount, collapsed: before };
}

// ============================================================
  const boats = [];
  {
    const hullMat = std(0x2b3038, { rough: 0.7, metal: 0.2 });
    const cabinMat = reg(std(0xf2f0ea, { rough: 0.6, emissive: 0xfff0c0, ei: 0 }), 0.05, 0.7);
    const lightMat = reg(std(0xfff2cc, { emissive: 0xffd98a, ei: 0 }), 0, 2.0);
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      g.userData.dynamic = true;          // 船是逐帧移动的，不能进静态合并
      const hull = box(9, 3.2, 30, hullMat, 0, 0, 0); g.add(hull);
      g.add(box(7.5, 3.4, 18, cabinMat, 0, 3.2, -1));
      g.add(box(5.5, 2.2, 8, cabinMat, 0, 6.6, 1));
      g.add(box(1.6, 1.6, 1.6, lightMat, 0, 8.8, 2));
      g.add(box(0.8, 0.8, 0.8, lightMat, 0, 3.4, -14));
      group.add(g);
      boats.push({ group: g, t: (i / 5) * 0.8 + 0.05, speed: 0.006 + i * 0.0016, dir: i % 2 ? 1 : -1, lane: (i % 2 ? 1 : -1) * (0.18 + (i % 3) * 0.1) });
    }
  }

  // ============================================================
  // 12. Street lamps along the grid (additive points)
  // ============================================================
  {
    const pos = [], col = [];
    for (let gx = -1440; gx <= 1440; gx += 160) {
      for (let gz = -1440; gz <= 1440; gz += 160) {
        for (let k = -80; k <= 80; k += 80) {
          for (const [x, z] of [[gx + k, gz + 80], [gx + 80, gz + k]]) {
            if (!isLand(x, z, 5)) continue;
            pos.push(x, 7, z);
            col.push(1.0, 0.82, 0.55);
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 5.5, map: glowTex, vertexColors: true, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const pts = new THREE.Points(geo, mat);
    pts.name = 'street-lamps';
    group.add(pts);
    lamps.push({ mat, day: 0, night: 0.95 });

    // lamp posts along the Bund promenade
    const bpos = [], bcol = [];
    for (let i = 2; i < riverSamples.length; i += 2) {
      const s = riverSamples[i];
      if (s.z < -620 || s.z > 420) continue;
      const nx = -s.tz, nz = s.tx;
      const off = -(s.half + 30);
      bpos.push(s.x + nx * off, 8, s.z + nz * off);
      bcol.push(1.0, 0.84, 0.58);
    }
    const bgeo = new THREE.BufferGeometry();
    bgeo.setAttribute('position', new THREE.Float32BufferAttribute(bpos, 3));
    bgeo.setAttribute('color', new THREE.Float32BufferAttribute(bcol, 3));
    const bmat = new THREE.PointsMaterial({
      size: 7, map: glowTex, vertexColors: true, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const bpts = new THREE.Points(bgeo, bmat);
    group.add(bpts);
    lamps.push({ mat: bmat, day: 0, night: 1.0 });
  }

  // ============================================================
  // 13. Park trees (merged low-poly canopies)
  // ============================================================
  {
    const canopies = [], trunks = [];
    const rand = mulberry32(4242);
    for (const b of blocks) {
      if (b.kind !== 'park') continue;
      const n = b.hero ? 26 : 9;
      for (let i = 0; i < n; i++) {
        const x = b.x + (rand() - 0.5) * b.w * 0.86;
        const z = b.z + (rand() - 0.5) * b.d * 0.86;
        // keep the hero park's pond clear
        if (b.hero && Math.hypot(x - (b.x + b.w * 0.02), z - (b.z + b.d * 0.08)) < 42) continue;
        const s = 4 + rand() * 4.5;
        const canopy = new THREE.IcosahedronGeometry(s, 0);
        canopy.translate(x, 5 + s * 1.1, z);
        canopies.push(canopy);
        const trunk = new THREE.CylinderGeometry(0.5, 0.7, 4.5, 5);
        trunk.translate(x, 2.2, z);
        trunks.push(trunk);
      }
    }
    // trees along the Bund promenade
    for (let i = 4; i < riverSamples.length; i += 3) {
      const s = riverSamples[i];
      if (s.z < -600 || s.z > 420) continue;
      const nx = -s.tz, nz = s.tx;
      const off = -(s.half + 36);
      const x = s.x + nx * off, z = s.z + nz * off;
      const s2 = 4 + rand() * 2.5;
      const canopy = new THREE.IcosahedronGeometry(s2, 0);
      canopy.translate(x, 5 + s2, z);
      canopies.push(canopy);
      const trunk = new THREE.CylinderGeometry(0.4, 0.6, 4.5, 5);
      trunk.translate(x, 2.2, z);
      trunks.push(trunk);
    }
    if (canopies.length) {
      const canopyGeo = mergeGeometries(canopies, false);
      canopies.forEach(g => g.dispose());
      const canopyMat = std(0x2f6b45, { rough: 0.95 });
      const mesh = new THREE.Mesh(canopyGeo, canopyMat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
      const trunkGeo = mergeGeometries(trunks, false);
      trunks.forEach(g => g.dispose());
      const trunkMesh = new THREE.Mesh(trunkGeo, std(0x4a3b2c, { rough: 0.95 }));
      group.add(trunkMesh);
    }
  }

  // ---------- animation ----------
  const tmpV = new THREE.Vector3();
  function update(dt, elapsed, night) {
    for (const e of emissive) {
      e.mat.emissiveIntensity = e.day + (e.night - e.day) * night;
    }
    for (const gs of glowSprites) {
      gs.sprite.material.opacity = night * gs.base;
    }
    for (const l of lamps) l.mat.opacity = l.day + (l.night - l.day) * night;

    // boats glide along the river centreline
    for (const b of boats) {
      b.t += b.speed * dt * b.dir;
      if (b.t > 0.97) { b.t = 0.97; b.dir = -1; }
      if (b.t < 0.03) { b.t = 0.03; b.dir = 1; }
      const i = Math.min(riverSamples.length - 2, Math.floor(b.t * (riverSamples.length - 1)));
      const a = riverSamples[i], c = riverSamples[i + 1];
      const f = b.t * (riverSamples.length - 1) - i;
      const x = a.x + (c.x - a.x) * f, z = a.z + (c.z - a.z) * f;
      const tx = c.x - a.x, tz = c.z - a.z;
      const tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl, nz = tx / tl;
      const lane = b.lane * (a.half + (c.half - a.half) * f);
      b.group.position.set(x + nx * lane, 0.8, z + nz * lane);
      b.group.rotation.y = Math.atan2(tx * b.dir, tz * b.dir);
    }
  }

  // 静态网格合并（boats 已标 dynamic，不会被合并）
  mergeStaticMeshes(group);

  return { group, emissive, labels, glowSprites, lamps, update, boats };
}
