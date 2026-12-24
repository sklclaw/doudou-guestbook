// 重庆地标与交通：来福士、洪崖洞吊脚楼、三座跨江大桥、层叠高架、解放碑、大剧院、索道、游船。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, clamp, lerp } from './rng.js';
import {
  LM, isLand, jialingSamples, yangtzeSamples, sampleNearX, riverDistJ, riverDistY, shoreDist
} from './layout.js';
import { terrainHeightMesh as terrainHeight } from './terrain.js';
import { FACADE_TILE } from './textures.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function std(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color, roughness: opts.rough ?? 0.78, metalness: opts.metal ?? 0.08,
    emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 0,
    side: opts.side ?? THREE.FrontSide, transparent: opts.transparent ?? false, opacity: opts.opacity ?? 1,
    envMapIntensity: opts.env ?? 0.6
  });
}

function scaleUV(geo, ru, rv, ou = 0, ov = 0) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ru + ou, uv.getY(i) * rv + ov);
  uv.needsUpdate = true;
  return geo;
}

// 带顶点色 / 纯位置法线 uv 的几何合并助手
function addColored(geo, tint) {
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = tint[0]; arr[i * 3 + 1] = tint[1]; arr[i * 3 + 2] = tint[2]; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function mergeInto(list, mat, opts = {}) {
  if (!list.length) return null;
  const merged = mergeGeometries(list, false);
  list.forEach(g => g.dispose());
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = opts.receive ?? true;
  if (opts.name) mesh.name = opts.name;
  return mesh;
}

function strutGeo(a, b, r, seg = 6) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dir.clone().normalize());
  m.compose(a.clone().addScaledVector(dir, 0.5), q, V3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

// 悬山顶（屋脊沿 z）
function gableRoof(w, d, h) {
  const hw = w / 2, hd = d / 2;
  const p = [
    // 左坡
    [-hw, 0, -hd], [0, h, -hd], [0, h, hd], [-hw, 0, hd],
    // 右坡
    [hw, 0, -hd], [hw, 0, hd], [0, h, hd], [0, h, -hd],
    // 前后山墙
    [-hw, 0, -hd], [hw, 0, -hd], [0, h, -hd],
    [-hw, 0, hd], [0, h, hd], [hw, 0, hd]
  ];
  const uv = [];
  for (let i = 0; i < 11; i++) uv.push(0, 0);
  const idx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 11, 12, 13];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 沿 2D 折线的道路 ribbon + 桥墩（高架）
function buildRoad(pts2D, { width = 15, lift = 8, pillarEvery = 46, mat, pillarMat, minY = 6, smooth = 3 }) {
  const curve = new THREE.CatmullRomCurve3(pts2D.map(p => V3(p[0], 0, p[1])), false, 'catmullrom', 0.5);
  const N = 72;
  const S = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    S.push({ x: p.x, z: p.z, tx: tan.x, tz: tan.z });
  }
  // 路面标高：地形 + lift，再平滑
  let ys = S.map(s => Math.max(minY, terrainHeight(s.x, s.z) + lift));
  for (let k = 0; k < smooth; k++) {
    ys = ys.map((y, i) => (ys[Math.max(0, i - 1)] + y * 2 + ys[Math.min(N, i + 1)]) / 4);
  }
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const s = S[i], nx = -s.tz, nz = s.tx, y = ys[i];
    pos.push(s.x + nx * width / 2, y, s.z + nz * width / 2, s.x - nx * width / 2, y, s.z - nz * width / 2);
    uv.push(0, i / 4, 1, i / 4);
    if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const deck = new THREE.Mesh(g, mat);
  deck.receiveShadow = true;
  deck.castShadow = true;

  // 路缘灯带（夜）
  const stripPos = [], stripIdx = [];
  for (let i = 0; i <= N; i++) {
    const s = S[i], nx = -s.tz, nz = s.tx, y = ys[i] + 0.3;
    for (const sg of [1, -1]) {
      const bx = s.x + nx * (width / 2 - 0.6) * sg, bz = s.z + nz * (width / 2 - 0.6) * sg;
      stripPos.push(bx, y, bz, bx + nx * 0.9 * sg, y, bz + nz * 0.9 * sg);
    }
    if (i < N) {
      const k = i * 4;
      stripIdx.push(k, k + 1, k + 4, k + 1, k + 5, k + 4);
      stripIdx.push(k + 2, k + 6, k + 3, k + 3, k + 6, k + 7);
    }
  }
  const sg2 = new THREE.BufferGeometry();
  sg2.setAttribute('position', new THREE.Float32BufferAttribute(stripPos, 3));
  sg2.setIndex(stripIdx);
  sg2.computeVertexNormals();
  const stripMat = std(0x000000, { emissive: 0xffb45c, ei: 0, side: THREE.DoubleSide });
  const strip = new THREE.Mesh(sg2, stripMat);

  // 路缘侧壁（加厚度感）
  const sidePos = [], sideIdx = [];
  for (let i = 0; i <= N; i++) {
    const s = S[i], nx = -s.tz, nz = s.tx, y = ys[i];
    for (const sg of [1, -1]) {
      const bx = s.x + nx * width / 2 * sg, bz = s.z + nz * width / 2 * sg;
      sidePos.push(bx, y + 0.05, bz, bx, y - 1.3, bz);
    }
    if (i < N) {
      const k = i * 4;
      sideIdx.push(k, k + 1, k + 4, k + 1, k + 5, k + 4);
      sideIdx.push(k + 2, k + 6, k + 3, k + 3, k + 6, k + 7);
    }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
  sg.setIndex(sideIdx);
  sg.computeVertexNormals();
  const side = new THREE.Mesh(sg, pillarMat);
  side.material.side = THREE.DoubleSide;

  // 桥墩：每 pillarEvery 米一根，从地形下 4m 到路面
  const pillars = [];
  const lampPts = [];
  let acc = 0;
  for (let i = 1; i < N; i++) {
    acc += Math.hypot(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z);
    if (acc < pillarEvery) continue;
    acc = 0;
    const s = S[i];
    const gy = terrainHeight(s.x, s.z);
    const top = ys[i] - 0.6;
    if (top - gy < 1.5) continue;
    const h = top - (gy - 4);
    const pg = new THREE.BoxGeometry(3.4, h, 3.4);
    pg.translate(s.x, (top + gy - 4) / 2, s.z);
    pillars.push(pg);
  }
  for (let i = 2; i < N; i += 3) {
    const s = S[i], nx = -s.tz, nz = s.tx;
    for (const sg of [-1, 1]) lampPts.push(s.x + nx * (width / 2 - 1) * sg, ys[i] + 4.5, s.z + nz * (width / 2 - 1) * sg);
  }
  return { deck, side, pillars, lampPts, strip, stripMat };
}

// 斜拉桥：桥面两端自动落到岸坡上，拉索只走同一索面、不跨塔。
function buildCableBridge({ sample, half, deckY, towerH = 58, towers = 2, width = 26, name, mat, cableMat, towerMat, capMat }) {
  const group = new THREE.Group();
  group.name = name;
  const nx = -sample.tz, nz = sample.tx;         // 河道法线 = 桥轴
  const cx = sample.x, cz = sample.z;
  const dir = V3(nx, 0, nz);
  const perp = V3(-nz, 0, nx);

  // 沿桥轴找两岸落点：从水边向外走到地面高度接近桥面
  const findEnd = (sign) => {
    let last = half + 40;
    for (let d = half + 20; d <= half + 320; d += 6) {
      const x = cx + dir.x * d * sign, z = cz + dir.z * d * sign;
      const h = terrainHeight(x, z);
      last = d;
      if (h >= deckY - 5) break;
    }
    return last + 10;
  };
  const endA = findEnd(-1), endB = findEnd(1);
  const A = V3(cx - dir.x * endA, deckY, cz - dir.z * endA);
  const B = V3(cx + dir.x * endB, deckY, cz + dir.z * endB);
  const len = A.distanceTo(B);
  const ang = Math.atan2(dir.z, dir.x);

  // 桥面
  const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 3.0, width), mat);
  deck.position.set((A.x + B.x) / 2, deckY - 1.5, (A.z + B.z) / 2);
  deck.rotation.y = -ang;
  deck.castShadow = true; deck.receiveShadow = true;
  group.add(deck);

  // 灯带（夜）
  const stripMat = std(0x000000, { emissive: 0xffc27a, ei: 0 });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.5, 1.2), stripMat);
  strip.position.set((A.x + B.x) / 2, deckY + 0.4, (A.z + B.z) / 2);
  strip.rotation.y = -ang;
  group.add(strip);

  // 桥塔 + 拉索（每个塔只向两侧各自的索面拉索，长度不越过跨中/对岸）
  const towerGeos = [], cableGeos = [], capGeos = [];
  const towerOffs = towers === 1 ? [0] : [-half * 0.55, half * 0.55];
  const topY = deckY + towerH;
  for (const off of towerOffs) {
    const px = cx + dir.x * off, pz = cz + dir.z * off;
    const legGap = width * 0.42;
    for (const sg of [-1, 1]) {
      const lx = px + perp.x * legGap * sg, lz = pz + perp.z * legGap * sg;
      const leg = new THREE.CylinderGeometry(2.2, 3.0, topY + 12, 8);
      leg.translate(lx, (topY + 12) / 2 - 12, lz);
      towerGeos.push(leg);
    }
    for (const yy of [deckY + 6, topY - 5]) {
      const beam = new THREE.BoxGeometry(legGap * 2 + 4, 3.0, 4.2);
      beam.rotateY(-ang);
      beam.translate(px, yy, pz);
      towerGeos.push(beam);
    }
    // 承台（水上）
    const cap = new THREE.BoxGeometry(legGap * 2 + 12, 4, 16);
    cap.rotateY(-ang);
    cap.translate(px, 0.5, pz);
    capGeos.push(cap);

    // 拉索：向两个方向，最远到 1/2 跨或桥端
    const reachNeg = Math.min(Math.abs(off) * 0.92, off + endA - 12);
    const reachPos = Math.min(Math.abs(off) * 0.92, endB - off - 12);
    for (const [reach, sign] of [[reachNeg, -1], [reachPos, 1]]) {
      const n = 6;
      for (let k = 1; k <= n; k++) {
        const d = (k / n) * reach * 0.92 + 8;
        const px2 = px + dir.x * d * sign, pz2 = pz + dir.z * d * sign;
        for (const sg of [-1, 1]) {
          const ax = px + perp.x * legGap * sg * 0.9, az = pz + perp.z * legGap * sg * 0.9;
          const bx = px2 + perp.x * (width / 2 - 1.2) * sg, bz = pz2 + perp.z * (width / 2 - 1.2) * sg;
          cableGeos.push(strutGeo(V3(ax, topY - 1, az), V3(bx, deckY + 1.6, bz), 0.24, 4));
        }
      }
    }
  }
  const towerMesh = mergeInto(towerGeos, towerMat, { name: name + '-towers' });
  group.add(towerMesh);
  const capMesh = mergeInto(capGeos, capMat || towerMat, { name: name + '-caps' });
  group.add(capMesh);
  const cableMesh = mergeInto(cableGeos, cableMat, { name: name + '-cables', cast: false });
  if (cableMesh) group.add(cableMesh);

  // 桥台：两端嵌入岸坡
  const piers = [];
  for (const end of [A, B]) {
    const gy = terrainHeight(end.x, end.z);
    const h = Math.max(6, deckY - gy + 8);
    const pg = new THREE.BoxGeometry(14, h, width + 8);
    pg.rotateY(-ang);
    pg.translate(end.x, deckY - h / 2, end.z);
    piers.push(pg);
  }
  const pierMesh = mergeInto(piers, towerMat, { name: name + '-abutments' });
  group.add(pierMesh);

  return { group, stripMat };
}

function buildArchBridge({ sample, half, deckY, rise = 68, width = 24, name, mat, archMat }) {
  const group = new THREE.Group();
  group.name = name;
  const nx = -sample.tz, nz = sample.tx;
  const cx = sample.x, cz = sample.z;
  const dir = V3(nx, 0, nz);
  const perp = V3(-nz, 0, nx);
  const findEnd = (sign) => {
    let last = half + 40;
    for (let d = half + 20; d <= half + 320; d += 6) {
      const h = terrainHeight(cx + dir.x * d * sign, cz + dir.z * d * sign);
      last = d;
      if (h >= deckY - 5) break;
    }
    return last + 10;
  };
  const endA = findEnd(-1), endB = findEnd(1);
  const span = (endA + endB) / 2;
  const midOff = (endB - endA) / 2;
  const mx = cx + dir.x * midOff, mz = cz + dir.z * midOff;
  const ang = Math.atan2(dir.z, dir.x);

  // 桥面
  const len = span * 2;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 2.8, width), mat);
  deck.position.set(mx, deckY - 1.4, mz);
  deck.rotation.y = -ang;
  deck.castShadow = true; deck.receiveShadow = true;
  group.add(deck);

  // 拱肋（抛物线，拱在桥面上方：两端落在桥面端部，跨中抬高 rise）
  const archY = (s) => deckY + rise * (1 - s * s) - 1.5;
  for (const sg of [-1, 1]) {
    const pts = [];
    const n = 24;
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * 2 - 1;
      const px = mx + dir.x * s * span + perp.x * (width * 0.42) * sg;
      const pz = mz + dir.z * s * span + perp.z * (width * 0.42) * sg;
      pts.push(V3(px, archY(s), pz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 40, 2.4, 6, false);
    const m = new THREE.Mesh(tube, archMat);
    m.castShadow = true;
    group.add(m);
  }
  // 横撑（拱肋之间）
  const braces = [];
  for (let i = -3; i <= 3; i++) {
    const s = i / 4;
    const px = mx + dir.x * s * span, pz = mz + dir.z * s * span;
    const ox = perp.x * width * 0.42, oz = perp.z * width * 0.42;
    braces.push(strutGeo(V3(px - ox, archY(s), pz - oz), V3(px + ox, archY(s), pz + oz), 0.7, 4));
  }
  const bm = mergeInto(braces, archMat, { cast: false });
  if (bm) group.add(bm);

  // 吊杆：拱 → 桥面
  const hangers = [];
  for (let i = -7; i <= 7; i++) {
    if (i === 0) continue;
    const s = i / 8;
    const yArch = archY(s);
    const px = mx + dir.x * s * span, pz = mz + dir.z * s * span;
    for (const sg of [-1, 1]) {
      const ox = perp.x * width * 0.42 * sg, oz = perp.z * width * 0.42 * sg;
      hangers.push(strutGeo(V3(px + ox, yArch, pz + oz), V3(px + ox, deckY, pz + oz), 0.26, 4));
    }
  }
  const hm = mergeInto(hangers, archMat, { cast: false });
  if (hm) group.add(hm);

  // 桥墩：水中/岸坡，从地形下 5m 到桥面
  const piers = [];
  for (const sg of [-1, 1]) {
    for (const k of [0.45, 0.75, 0.98]) {
      const px = mx + dir.x * span * k * sg, pz = mz + dir.z * span * k * sg;
      const gy = terrainHeight(px, pz);
      const h = Math.max(4, deckY - gy + 6);
      const pg = new THREE.BoxGeometry(7, h, width - 8);
      pg.rotateY(-ang);
      pg.translate(px, deckY - h / 2, pz);
      piers.push(pg);
    }
  }
  const pm = mergeInto(piers, mat, {});
  if (pm) group.add(pm);
  return { group };
}

// ---------------------------------------------------------------- 来福士
function buildRaffles(glassMat, facadeSets, glowTex) {
  const group = new THREE.Group();
  group.name = 'raffles';
  const [ax, az] = LM.raffles;
  const baseY = terrainHeight(ax, az);
  const towerMat = facadeSets.glass;

  // 4 栋主塔（连廊架在其顶部）+ 2 栋矮塔（公寓），沿 z 排开，微弧
  const towers = [
    { z: -168, h: 204, rx: 24, rz: 20, x: ax + 16 },
    { z: -94,  h: 204, rx: 25, rz: 21, x: ax + 16 },
    { z: -18,  h: 204, rx: 25, rz: 21, x: ax + 16 },
    { z: 56,   h: 204, rx: 24, rz: 20, x: ax + 16 }
  ];
  const shortTowers = [
    { z: -152, h: 128, rx: 18, rz: 14, x: ax - 56 },
    { z: -48,  h: 104, rx: 18, rz: 14, x: ax - 54 }
  ];
  const wallGeos = [];
  const roofGeos = [];
  const tint = [0.86, 0.94, 1.05];
  const buildTower = (t, segs) => {
    const gy = terrainHeight(t.x, t.z);
    const y0 = Math.min(gy, baseY) - 3;
    const totalH = t.h + (gy - y0);
    let yy = y0;
    for (const sg of segs) {
      const h = totalH * sg.f;
      const geo = new THREE.CylinderGeometry(1, 1, h, 22, 1, false);
      scaleUV(geo, (Math.PI * (t.rx + t.rz)) / (6.2 * FACADE_TILE), h / (3.8 * FACADE_TILE));
      geo.scale(t.rx * sg.s, 1, t.rz * sg.s);
      geo.translate(t.x + (sg.dx || 0), yy + h / 2, t.z);
      addColored(geo, tint);
      wallGeos.push(geo);
      yy += h;
    }
    const cap = new THREE.CylinderGeometry(0, 1, 1, 22, 1, false);
    cap.scale(t.rx * 0.78, 5, t.rz * 0.78);
    cap.translate(t.x + (segs[segs.length - 1].dx || 0), yy + 2.5, t.z);
    addColored(cap, [0.72, 0.78, 0.86]);
    roofGeos.push(cap);
  };
  // 主塔四段收分 + 轻微弧线（帆形）；矮塔两段
  const mainSegs = [
    { f: 0.55, s: 1.0, dx: 0 },
    { f: 0.27, s: 0.96, dx: 1.2 },
    { f: 0.13, s: 0.88, dx: 3.0 },
    { f: 0.05, s: 0.74, dx: 5.4 }
  ];
  const shortSegs = [
    { f: 0.72, s: 1.0, dx: 0 },
    { f: 0.28, s: 0.86, dx: 1.5 }
  ];
  for (const t of towers) buildTower(t, mainSegs);
  for (const t of shortTowers) buildTower(t, shortSegs);

  const wallMat = new THREE.MeshStandardMaterial({
    map: towerMat.map, emissiveMap: towerMat.emissive, emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0, roughness: 0.3, metalness: 0.45, vertexColors: true, envMapIntensity: 1.2
  });
  const roofMat = std(0x8d99a8, { rough: 0.5, metal: 0.3 });
  const walls = mergeInto(wallGeos, wallMat, { name: 'raffles-walls' });
  group.add(walls);
  const roofs = mergeInto(roofGeos, roofMat, { name: 'raffles-roofs' });
  group.add(roofs);

  // 水晶连廊：架在 4 栋主塔顶部（按各塔真实顶标高），弧线微拱
  const towerTops = towers.map(t => terrainHeight(t.x, t.z) + t.h);
  const skyY = Math.max(...towerTops) - 4;
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const z = lerp(-196, 84, t);
    const x = ax + 16 + 3.5 * Math.sin(t * Math.PI);
    pts.push(V3(x, skyY + 6 * Math.sin(t * Math.PI), z));
  }
  const tubeCurve = new THREE.CatmullRomCurve3(pts);
  const tubeGeo = new THREE.TubeGeometry(tubeCurve, 48, 10, 12, false);
  const tubeMat = new THREE.MeshStandardMaterial({
    color: 0x7fb6cc, roughness: 0.12, metalness: 0.6, emissive: 0xffc98a, emissiveIntensity: 0, transparent: true, opacity: 0.92
  });
  const tube = new THREE.Mesh(tubeGeo, tubeMat);
  tube.name = 'raffles-crystal-bridge';
  tube.castShadow = true;
  group.add(tube);

  // 裙楼（底座，退到塔群内侧，不压岸线）
  const podGeos = [];
  const pg = new THREE.BoxGeometry(72, 24, 200);
  const pgy = Math.min(baseY, terrainHeight(ax, az)) - 3;
  pg.translate(ax + 2, pgy + 12, az - 70);
  addColored(pg, [0.8, 0.84, 0.9]);
  podGeos.push(pg);
  const podMat = new THREE.MeshStandardMaterial({
    map: facadeSets.glass.map, emissiveMap: facadeSets.glass.emissive, emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0, roughness: 0.6, metalness: 0.2, vertexColors: true, envMapIntensity: 0.7
  });
  const pod = mergeInto(podGeos, podMat, { name: 'raffles-podium' });
  group.add(pod);

  // 塔顶航空灯
  const lightPts = [];
  for (const t of towers) lightPts.push(t.x, terrainHeight(t.x, t.z) + t.h + 6, t.z);
  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute('position', new THREE.Float32BufferAttribute(lightPts, 3));
  const lmat = new THREE.PointsMaterial({ map: glowTex, size: 16, transparent: true, opacity: 0.9, depthWrite: false, color: 0xff5a3c, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const lights = new THREE.Points(lgeo, lmat);
  group.add(lights);

  return { group, mats: { wallMat, tubeMat, podMat, roofMat }, lights: lmat };
}

// ---------------------------------------------------------------- 洪崖洞
// 吊脚楼群：楼层标高逐层跟随崖坡（yFloor = 崖面高度），保证不悬空、不埋进山体；
// 层间留 7.5m 进深让出檐屋顶露出来。
function buildHongyadong(facadeSets, glowTex) {
  const group = new THREE.Group();
  group.name = 'hongyadong';
  const rand = mulberry32(20261224);
  const [ax] = LM.hongyadong;
  const TIERS = 11;
  const X0 = ax - 155, X1 = ax + 150;
  // 岸线按实际河道求：沿 z 找第一处离水 >2m 的陆地
  let Z_EDGE = -314;
  for (let z = -420; z <= -240; z += 1.5) { if (riverDistJ(ax, z) > 2) { Z_EDGE = z; break; } }
  const STEP_Z = 7.5;

  const wallGeos = [], roofGeos = [], postGeos = [], railGeos = [], baseGeos = [];
  const lanternPts = [];
  const woodTex = facadeSets.wood;
  let prevFloor = 0;

  for (let ti = 0; ti < TIERS; ti++) {
    const zRow = Z_EDGE + ti * STEP_Z;
    let yFloor = terrainHeight(ax, zRow) + 1.6;
    if (yFloor < prevFloor + 4.4) yFloor = prevFloor + 4.4;
    prevFloor = yFloor;
    const houses = 8;
    for (let k = 0; k < houses; k++) {
      if (rand() < 0.08 && ti > 1) continue;
      const pavilion = (ti === 3 || ti === 7) && k === 3;
      const hw = 26 + rand() * 10;
      const hd = 6.4 + rand() * 1.2;
      const hh = pavilion ? 11.0 : 6.0 + rand() * 1.0;
      const hx = X0 + (k + 0.5) * ((X1 - X0) / houses) + (rand() - 0.5) * 4;
      const hz = zRow + (rand() - 0.5) * 1.2;
      // 每间按自身位置抬到地面之上（防止东段山坡更高时被埋）
      const yF = Math.max(yFloor, terrainHeight(hx, hz) + 1.2);
      // 木构墙（暖窗）
      const wg = new THREE.BoxGeometry(hw, hh, hd);
      scaleUV(wg, hw / (4.4 * FACADE_TILE), hh / (3.4 * FACADE_TILE), rand(), rand());
      wg.translate(hx, yF + hh / 2, hz);
      addColored(wg, [1.0, 0.92, 0.82]);
      wallGeos.push(wg);
      // 屋顶：悬山出檐（楼阁加腰檐）
      const rg = gableRoof(hw + 6, hd + 4.2, 3.4);
      rg.translate(hx, yF + hh, hz);
      roofGeos.push(rg);
      if (pavilion) {
        const rg2 = gableRoof(hw + 4, hd + 2.8, 2.8);
        rg2.translate(hx, yF + hh - 3.2, hz);
        roofGeos.push(rg2);
      }
      // 挑廊（临江阳台板）+ 临江吊脚柱：吊脚楼标志
      const bz = hz - hd / 2 - 1.1;
      const balc = new THREE.BoxGeometry(hw + 1.5, 0.45, 2.4);
      balc.translate(hx, yF - 0.1, bz);
      railGeos.push(balc);
      for (const ox of [-hw / 2 + 1.2, -hw / 6, hw / 6, hw / 2 - 1.2]) {
        for (const oz of [bz - 0.6, hz + hd / 2 - 0.6]) {
          const gx = hx + ox, gz = oz;
          const gy = terrainHeight(gx, gz);
          const top = yF;
          const bot = Math.min(gy, top) - 2.2;
          const h = top - bot;
          if (h < 0.8) continue;
          const pg = new THREE.CylinderGeometry(0.55, 0.7, h, 5);
          pg.translate(gx, bot + h / 2, gz);
          postGeos.push(pg);
        }
      }
      // 背面崖壁挡墙：填实屋后与山体之间的空隙
      const gzBack = hz + hd / 2 + 1.0;
      const gyBack = terrainHeight(hx, gzBack);
      const wallH = Math.max(1.2, (yF - 0.4) - gyBack + 2.5);
      const bg = new THREE.BoxGeometry(hw + 2, wallH, 2.6);
      bg.translate(hx, yF - 0.4 - wallH / 2, gzBack);
      baseGeos.push(bg);
      // 临江栏杆
      const rgd = new THREE.BoxGeometry(hw + 1.5, 1.0, 0.45);
      rgd.translate(hx, yF + 0.6, bz - 1.0);
      railGeos.push(rgd);
      // 灯笼光点
      lanternPts.push(hx - hw * 0.28, yF + hh * 0.6, bz - 1.4);
      lanternPts.push(hx + hw * 0.28, yF + hh * 0.6, bz - 1.4);
    }
  }

  const wallMat = new THREE.MeshStandardMaterial({
    map: woodTex.map, emissiveMap: woodTex.emissive, emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0, roughness: 0.86, metalness: 0.02, vertexColors: true, envMapIntensity: 0.35
  });
  const roofMat = std(0x33383f, { rough: 0.9, metal: 0.05 });
  const postMat = std(0x3a2a1e, { rough: 0.92, metal: 0.02 });
  const railMat = std(0x4a3524, { rough: 0.9, metal: 0.02 });
  const baseMat = std(0x4b453c, { rough: 0.95, metal: 0.02 });

  const walls = mergeInto(wallGeos, wallMat, { name: 'hyd-walls' });
  const roofs = mergeInto(roofGeos, roofMat, { name: 'hyd-roofs' });
  const posts = mergeInto(postGeos, postMat, { name: 'hyd-posts' });
  const rails = mergeInto(railGeos, railMat, { name: 'hyd-rails' });
  const bases = mergeInto(baseGeos, baseMat, { name: 'hyd-base' });
  group.add(walls, roofs, posts, rails, bases);

  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute('position', new THREE.Float32BufferAttribute(lanternPts, 3));
  const lmat = new THREE.PointsMaterial({ map: glowTex, size: 12, transparent: true, opacity: 0.9, depthWrite: false, color: 0xffb45a, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const lanterns = new THREE.Points(lgeo, lmat);
  lanterns.name = 'hyd-lanterns';
  group.add(lanterns);

  // 崖下暖光晕（夜里让洪崖洞成团发光）
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    ax - 90, 30, Z_EDGE - 16, ax + 60, 36, Z_EDGE - 18, ax - 10, 52, Z_EDGE - 14,
    ax + 120, 26, Z_EDGE - 16, ax - 140, 26, Z_EDGE - 16
  ], 3));
  const haloMat = new THREE.PointsMaterial({ map: glowTex, size: 110, transparent: true, opacity: 0.0, depthWrite: false, color: 0xff9a4a, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const halo = new THREE.Points(haloGeo, haloMat);
  halo.name = 'hyd-halo';
  group.add(halo);

  // 底部码头平台（贴水）
  const deckGeos = [];
  for (let k = 0; k < 5; k++) {
    const dg = new THREE.BoxGeometry(52, 2.2, 10);
    const dx = X0 + 30 + k * 64, dz = Z_EDGE - 6;
    dg.translate(dx, 0.2, dz);
    deckGeos.push(dg);
  }
  const dock = mergeInto(deckGeos, std(0x5b544b, { rough: 0.9 }), { name: 'hyd-dock' });
  group.add(dock);

  return { group, mats: { wallMat, roofMat, postMat }, lights: lmat, halo: haloMat };
}

// ---------------------------------------------------------------- 解放碑
function buildJiefangbei(glowTex) {
  const group = new THREE.Group();
  group.name = 'jiefangbei';
  const [ax, az] = LM.jiefangbei;
  const gy = terrainHeight(ax, az);
  const stone = std(0xb9b2a4, { rough: 0.82, metal: 0.05 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(15, 17, 4, 8), stone);
  base.position.set(ax, gy + 2, az); base.receiveShadow = true;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.4, 30, 8), stone);
  shaft.position.set(ax, gy + 4 + 15, az); shaft.castShadow = true;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 5.5, 5, 8), stone);
  crown.position.set(ax, gy + 36.5, az);
  const capMat = std(0x000000, { emissive: 0xffd08a, ei: 0.6 });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 1.6, 8), capMat);
  cap.position.set(ax, gy + 34.5, az);
  group.add(base, shaft, crown, cap);
  return { group, mats: { capMat } };
}

// ---------------------------------------------------------------- 重庆大剧院
function buildGrandTheatre(facadeSets) {
  const group = new THREE.Group();
  group.name = 'grand-theatre';
  const [ax, az] = LM.grandTheatre;
  const gy = terrainHeight(ax, az);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x6fa9a0, roughness: 0.22, metalness: 0.5, emissive: 0x2b6a62, emissiveIntensity: 0.1, envMapIntensity: 1.1
  });
  const a = new THREE.Mesh(new THREE.BoxGeometry(64, 34, 46), mat);
  a.position.set(ax - 26, gy + 15, az); a.rotation.y = 0.18; a.castShadow = true;
  const b = new THREE.Mesh(new THREE.BoxGeometry(50, 26, 40), mat);
  b.position.set(ax + 38, gy + 11, az + 10); b.rotation.y = -0.3; b.castShadow = true;
  const pod = new THREE.Mesh(new THREE.BoxGeometry(150, 8, 90), std(0x8f8c84, { rough: 0.9 }));
  pod.position.set(ax + 5, gy + 2, az + 2);
  group.add(a, b, pod);
  return { group, mats: { mat } };
}

// ---------------------------------------------------------------- 长江索道
function buildCableCar(glowTex) {
  const group = new THREE.Group();
  group.name = 'cable-car';
  const A = V3(-40, 0, 150), B = V3(120, 0, 560);
  const yA = terrainHeight(A.x, A.z) + 26, yB = terrainHeight(B.x, B.z) + 26;
  A.y = yA; B.y = yB;
  const towerMat = std(0x9a9a9a, { rough: 0.7, metal: 0.2 });
  const towers = [];
  for (const P of [A, B]) {
    const pg = new THREE.BoxGeometry(4, P.y - terrainHeight(P.x, P.z) + 8, 4);
    pg.translate(P.x, (P.y + terrainHeight(P.x, P.z) - 8) / 2, P.z);
    towers.push(pg);
  }
  const tm = mergeInto(towers, towerMat, {});
  group.add(tm);
  const cableMat = std(0x333333, { rough: 0.6, metal: 0.4 });
  const cables = [];
  for (const sg of [-3, 3]) {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = lerp(A.x, B.x, t) + sg;
      const z = lerp(A.z, B.z, t);
      const sag = Math.sin(t * Math.PI) * 14;
      pts.push(V3(x, lerp(A.y, B.y, t) - sag, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    cables.push(new THREE.TubeGeometry(curve, 24, 0.22, 4, false));
  }
  const cm = mergeInto(cables, cableMat, { cast: false });
  group.add(cm);

  // 缆车（沿索道滑动）
  const cabin = new THREE.Group();
  const bodyMat = std(0xc9483a, { rough: 0.5, metal: 0.25 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 5.4), bodyMat);
  body.position.y = -4;
  const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4, 0.5), cableMat);
  hanger.position.y = -1;
  const winMat = std(0x000000, { emissive: 0xffd48a, ei: 0.8 });
  const win = new THREE.Mesh(new THREE.BoxGeometry(7.4, 2.0, 5.6), winMat);
  win.position.y = -3.4;
  cabin.add(body, hanger, win);
  group.add(cabin);

  return { group, cabin, A, B, mats: { bodyMat, winMat }, cableMat };
}

// ---------------------------------------------------------------- 游船
function buildBoats(glowTex) {
  const group = new THREE.Group();
  group.name = 'boats';
  const boats = [];
  const hullMat = std(0x2b3440, { rough: 0.6, metal: 0.3 });
  const cabMat = std(0xe6e2d8, { rough: 0.55, metal: 0.1 });
  const winMat = std(0x000000, { emissive: 0xffc878, ei: 0.9 });
  const defs = [
    { curve: yangtzeSamples, t: 0.58, dir: 1, speed: 0.011 },
    { curve: yangtzeSamples, t: 0.72, dir: -1, speed: 0.008 },
    { curve: jialingSamples, t: 0.62, dir: 1, speed: 0.009 }
  ];
  for (const d of defs) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(30, 3.4, 8.4), hullMat);
    hull.position.y = 1.4; hull.castShadow = true;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(22, 4.6, 7.0), cabMat);
    cab.position.set(-2, 4.4, 0);
    const win = new THREE.Mesh(new THREE.BoxGeometry(20, 1.6, 7.2), winMat);
    win.position.set(-2, 4.6, 0);
    g.add(hull, cab, win);
    group.add(g);
    boats.push({ mesh: g, ...d });
  }
  return { group, boats, mats: { winMat } };
}

// ---------------------------------------------------------------- 滨江灯火（万家灯火光点）
function buildShoreLights(glowTex) {
  const pts = [];
  const add = (samples, step) => {
    for (let i = 0; i < samples.length; i += step) {
      const s = samples[i];
      const nx = -s.tz, nz = s.tx;
      for (const sg of [1, -1]) {
        const off = s.half + 22;
        const x = s.x + nx * off * sg, z = s.z + nz * off * sg;
        if (shoreDist(x, z) < 8) continue;
        const y = terrainHeight(x, z) + 5;
        pts.push(x, y, z);
        if (pts.length > 900) return;
      }
    }
  };
  add(jialingSamples, 4);
  add(yangtzeSamples, 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const mat = new THREE.PointsMaterial({
    map: glowTex, size: 11, transparent: true, opacity: 0.2, depthWrite: false,
    color: 0xffb060, blending: THREE.AdditiveBlending, sizeAttenuation: true
  });
  const points = new THREE.Points(geo, mat);
  points.name = 'shore-lights';
  return { points, mat };
}

// ---------------------------------------------------------------- 总装
export function buildLandmarks({ facadeSets, glowTex }) {
  const group = new THREE.Group();
  group.name = 'landmarks';
  const updaters = [];
  const nightMats = [];   // { mat, night: 强度, base: 基础 }

  // ---- 来福士
  const raffles = buildRaffles(null, facadeSets, glowTex);
  group.add(raffles.group);
  nightMats.push({ mat: raffles.mats.wallMat, night: 1.05 }, { mat: raffles.mats.podMat, night: 0.8 });
  const tubeMat = raffles.mats.tubeMat;
  const tubeBase = { ei: 0 };
  updaters.push((dt, el, night) => { tubeMat.emissiveIntensity = night * 0.55; });

  // ---- 洪崖洞
  const hyd = buildHongyadong(facadeSets, glowTex);
  group.add(hyd.group);
  nightMats.push({ mat: hyd.mats.wallMat, night: 1.05 });
  updaters.push((dt, el, night) => { hyd.lights.opacity = 0.25 + 0.75 * night; hyd.lights.size = 12; hyd.halo.opacity = night * 0.42; });

  // ---- 解放碑
  const jfb = buildJiefangbei(glowTex);
  group.add(jfb.group);
  updaters.push((dt, el, night) => { jfb.mats.capMat.emissiveIntensity = 0.25 + 0.9 * night; });

  // ---- 大剧院
  const gt = buildGrandTheatre(facadeSets);
  group.add(gt.group);
  updaters.push((dt, el, night) => { gt.mats.mat.emissiveIntensity = 0.06 + 0.7 * night; });

  // ---- 桥
  const deckMat = std(0x4a4f56, { rough: 0.85, metal: 0.1 });
  const towerMat = std(0xb9b6ae, { rough: 0.8, metal: 0.05 });
  const cableMat = std(0xdfe4ea, { rough: 0.4, metal: 0.5 });
  const bridges = [];
  const capMat = std(0x8f8b82, { rough: 0.9, metal: 0.04 });
  const qsSample = sampleNearX(jialingSamples, LM.qiansimen[0]);
  const dsSample = sampleNearX(yangtzeSamples, LM.dongshuimen[0]);
  const sbSample = sampleNearX(yangtzeSamples, LM.shibanpo[0]);
  const b1 = buildCableBridge({ sample: qsSample, half: qsSample.half, deckY: 46, towerH: 58, towers: 1, width: 24, name: 'qiansimen-bridge', mat: deckMat, cableMat, towerMat, capMat });
  const b2 = buildCableBridge({ sample: dsSample, half: dsSample.half, deckY: 42, towerH: 54, towers: 2, width: 26, name: 'dongshuimen-bridge', mat: deckMat, cableMat, towerMat, capMat });
  const b3 = buildArchBridge({ sample: sbSample, half: sbSample.half, deckY: 38, rise: 72, width: 22, name: 'shibanpo-bridge', mat: deckMat, archMat: std(0x8d99a6, { rough: 0.7, metal: 0.15 }) });
  for (const b of [b1, b2, b3]) { group.add(b.group); bridges.push(b); if (b.stripMat) updaters.push((dt, el, night) => { b.stripMat.emissiveIntensity = night * 1.4; }); }

  // ---- 高架道路（嘉滨路 / 长滨路 / 南北高架）
  const roadMat = std(0x3d4148, { rough: 0.92, metal: 0.04, side: THREE.DoubleSide });
  const pillarMat = std(0x9c988f, { rough: 0.9, metal: 0.03 });
  const roads = [];
  const jbPts = [];
  for (const s of jialingSamples) {
    if (s.x < -980 || s.x > 100) continue;
    // 法线两个方向：取离渝中半岛中心 (-200,-100) 更近的那侧；向内 120m（绕过洪崖洞崖壁）
    const nx = -s.tz, nz = s.tx;
    const off = s.half + 122;
    const candA = [s.x + nx * off, s.z + nz * off];
    const candB = [s.x - nx * off, s.z - nz * off];
    const dA = Math.hypot(candA[0] + 200, candA[1] + 100);
    const dB = Math.hypot(candB[0] + 200, candB[1] + 100);
    jbPts.push(dA < dB ? candA : candB);
  }
  const cyPts = [];
  for (const s of yangtzeSamples) {
    if (s.x < -980 || s.x > 180) continue;
    const nx = -s.tz, nz = s.tx;
    const off = s.half + 118;
    const candA = [s.x + nx * off, s.z + nz * off];
    const candB = [s.x - nx * off, s.z - nz * off];
    const dA = Math.hypot(candA[0] + 200, candA[1] + 100);
    const dB = Math.hypot(candB[0] + 200, candB[1] + 100);
    cyPts.push(dA < dB ? candA : candB);
  }
  const r1 = buildRoad(jbPts, { width: 15, lift: 9, pillarEvery: 48, mat: roadMat, pillarMat, minY: 10 });
  const r2 = buildRoad(cyPts, { width: 15, lift: 9, pillarEvery: 48, mat: roadMat, pillarMat, minY: 10 });
  const r3 = buildRoad([[-160, -215], [-165, -110], [-185, -20], [-205, 90], [-215, 210], [-205, 330]], { width: 13, lift: 13, pillarEvery: 40, mat: roadMat, pillarMat, minY: 14 });
  const roadLampPts = [];
  for (const r of [r1, r2, r3]) {
    const rg = new THREE.Group();
    rg.add(r.deck, r.side, r.strip);
    const pm = mergeInto(r.pillars, pillarMat, { name: 'viaduct-piers' });
    if (pm) rg.add(pm);
    group.add(rg);
    roads.push(rg);
    roadLampPts.push(...r.lampPts);
    updaters.push((dt, el, night) => { r.stripMat.emissiveIntensity = night * 1.5; });
  }
  // 高架路灯（夜）
  {
    const lgeo = new THREE.BufferGeometry();
    lgeo.setAttribute('position', new THREE.Float32BufferAttribute(roadLampPts, 3));
    const lmat = new THREE.PointsMaterial({ map: glowTex, size: 10, transparent: true, opacity: 0.1, depthWrite: false, color: 0xffc070, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    const pts = new THREE.Points(lgeo, lmat);
    pts.name = 'road-lamps';
    group.add(pts);
    updaters.push((dt, el, night) => { lmat.opacity = 0.05 + 0.85 * night; });
  }

  // ---- 长江索道
  const cc = buildCableCar(glowTex);
  group.add(cc.group);
  updaters.push((dt, el) => {
    const t = 0.5 + 0.5 * Math.sin(el * 0.16);
    const x = lerp(cc.A.x, cc.B.x, t), z = lerp(cc.A.z, cc.B.z, t);
    const sag = Math.sin(t * Math.PI) * 14;
    cc.cabin.position.set(x, lerp(cc.A.y, cc.B.y, t) - sag, z);
    cc.cabin.rotation.y = Math.atan2(cc.B.x - cc.A.x, cc.B.z - cc.A.z) + Math.PI / 2;
  });

  // ---- 游船
  const boats = buildBoats(glowTex);
  group.add(boats.group);
  updaters.push((dt, el, night) => {
    for (const b of boats.boats) {
      b.t += b.dir * b.speed * dt;
      if (b.t > 0.95) b.t = 0.95, b.dir = -1;
      if (b.t < 0.15) b.t = 0.15, b.dir = 1;
      const n = b.curve.length - 1;
      const i = Math.min(n - 1, Math.floor(b.t * n));
      const a = b.curve[i], c = b.curve[i + 1];
      b.mesh.position.set(lerp(a.x, c.x, b.t * n - i), 0.2, lerp(a.z, c.z, b.t * n - i));
      b.mesh.rotation.y = Math.atan2(c.x - a.x, c.z - a.z) + Math.PI / 2;
    }
    boats.mats.winMat.emissiveIntensity = 0.2 + 1.3 * night;
  });

  // ---- 滨江灯火
  const shore = buildShoreLights(glowTex);
  group.add(shore.points);
  updaters.push((dt, el, night) => { shore.mat.opacity = 0.06 + 0.72 * night; });

  // ---- 统一夜间自发光
  for (const nm of nightMats) nm.mat.emissiveIntensity = 0;

  const labels = [
    { name: '来福士', en: 'RAFFLES CITY', pos: V3(LM.raffles[0] + 16, terrainHeight(LM.raffles[0] + 16, LM.raffles[1]) + 238, LM.raffles[1] - 50), prio: 5 },
    { name: '朝天门', en: 'CHAOTIANMEN', pos: V3(LM.chaotianmen[0], terrainHeight(LM.chaotianmen[0], LM.chaotianmen[1]) + 12, LM.chaotianmen[1]), prio: 4 },
    { name: '洪崖洞', en: 'HONGYADONG', pos: V3(LM.hongyadong[0], 80, LM.hongyadong[1]), prio: 5 },
    { name: '解放碑', en: 'JIEFANGBEI', pos: V3(LM.jiefangbei[0], terrainHeight(LM.jiefangbei[0], LM.jiefangbei[1]) + 44, LM.jiefangbei[1]), prio: 3 },
    { name: '千厮门大桥', en: 'QIANSImen BRIDGE', pos: V3(LM.qiansimen[0], 112, LM.qiansimen[1]), prio: 2 },
    { name: '东水门大桥', en: 'DONGSHUIMEN BRIDGE', pos: V3(LM.dongshuimen[0], 100, LM.dongshuimen[1]), prio: 2 },
    { name: '江北嘴', en: 'JIANGBEIZUI', pos: V3(470, terrainHeight(470, -300) + 50, -330), prio: 3 },
    { name: '嘉陵江', en: 'JIALING RIVER', pos: V3(-620, 6, -560), prio: 1, cls: 'water' },
    { name: '长江', en: 'YANGTZE RIVER', pos: V3(-260, 6, 520), prio: 1, cls: 'water' },
    { name: '两江交汇', en: 'CONFLUENCE', pos: V3(360, 8, -60), prio: 2, cls: 'water' }
  ];

  function update(dt, elapsed, night) {
    for (const u of updaters) u(dt, elapsed, night);
    for (const nm of nightMats) nm.mat.emissiveIntensity = night * nm.night;
  }

  return { group, update, labels, bridges };
}
