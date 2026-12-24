// 山地地形：一张高度场网格 + 顶点色（不用外部贴图），水位 y=0。
// 网格在中心区加密（非线性映射），让两江岸线/崖壁更细。
// 同时导出 terrainHeightMesh()：与渲染网格逐点一致的地面高度（建筑/桥墩贴地用它，避免与网格插值不一致导致悬空/埋地）。
import * as THREE from 'three';
import { terrainHeight, shoreDist, CITY_HALF } from './layout.js';
import { fbm2, clamp, smoothstep } from './rng.js';

let GRID = null;

export function buildTerrain() {
  const SIZE = CITY_HALF * 2 + 2400;   // 外圈延伸出远景山体，避免看到地形边缘
  const N = 220;
  const half = SIZE / 2;
  // 非线性映射：u∈[-1,1] → 中心密、边缘疏
  const mapAxis = (i) => {
    const u = (i / N) * 2 - 1;
    const s = Math.sign(u) * Math.pow(Math.abs(u), 1.5);
    return s * half;
  };
  const X = new Float32Array(N + 1), Z = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) { X[i] = mapAxis(i); Z[i] = mapAxis(i); }

  const pos = new Float32Array((N + 1) * (N + 1) * 3);
  const col = new Float32Array((N + 1) * (N + 1) * 3);
  const idx = new Uint32Array(N * N * 6);
  const H = new Float32Array((N + 1) * (N + 1));

  let p = 0;
  for (let iz = 0; iz <= N; iz++) {
    for (let ix = 0; ix <= N; ix++) {
      const x = X[ix], z = Z[iz];
      const h = terrainHeight(x, z);
      H[iz * (N + 1) + ix] = h;
      pos[p * 3] = x; pos[p * 3 + 1] = h; pos[p * 3 + 2] = z;
      p++;
    }
  }
  GRID = { H, X, Z, N };

  // 顶点色（按 sRGB 写入，自动转线性）：水下淤泥 / 岸滩 / 陡坡岩石 / 城市暗灰 / 山林深绿
  const c = new THREE.Color();
  p = 0;
  for (let iz = 0; iz <= N; iz++) {
    for (let ix = 0; ix <= N; ix++) {
      const x = X[ix], z = Z[iz];
      const h = H[iz * (N + 1) + ix];
      const ixm = Math.max(0, ix - 1), ixp = Math.min(N, ix + 1);
      const izm = Math.max(0, iz - 1), izp = Math.min(N, iz + 1);
      const dx = Math.max(1, X[ixp] - X[ixm]), dz = Math.max(1, Z[izp] - Z[izm]);
      const slope = Math.hypot((H[iz * (N + 1) + ixp] - H[iz * (N + 1) + ixm]) / dx,
        (H[izp * (N + 1) + ix] - H[izm * (N + 1) + ix]) / dz);
      const d = shoreDist(x, z);
      const n = fbm2(x * 0.004 + 1.3, z * 0.004 + 5.1, 7);
      let r, g, b;
      if (h <= 0) { r = 0.14; g = 0.13; b = 0.11; }
      else if (d < 12) { r = 0.30; g = 0.26; b = 0.20; }            // 湿岸泥滩
      else {
        // 城市暗褐灰 ↔ 山林深绿（越高越绿）
        const veg = clamp(smoothstep(40, 150, h) * 0.95 + (n - 0.5) * 0.8, 0, 1);
        r = 0.34 + (0.10 - 0.34) * veg;
        g = 0.31 + (0.26 - 0.31) * veg;
        b = 0.27 + (0.12 - 0.27) * veg;
        // 陡坡露岩
        const rockK = clamp((slope - 0.55) / 0.7, 0, 0.9);
        r = r + (0.42 - r) * rockK;
        g = g + (0.36 - g) * rockK;
        b = b + (0.29 - b) * rockK;
      }
      const shade = 0.86 + (n - 0.5) * 0.28;
      c.setRGB(clamp(r * shade, 0, 1), clamp(g * shade, 0, 1), clamp(b * shade, 0, 1), THREE.SRGBColorSpace);
      col[p * 3] = c.r; col[p * 3 + 1] = c.g; col[p * 3 + 2] = c.b;
      p++;
    }
  }

  let k = 0;
  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const a = iz * (N + 1) + ix, b = a + 1, c2 = a + (N + 1), d = c2 + 1;
      idx[k++] = a; idx[k++] = c2; idx[k++] = b;
      idx[k++] = b; idx[k++] = c2; idx[k++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.15 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrain';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return { mesh, mat, size: SIZE };
}

// 与渲染网格一致的地面高度（双线性插值 + 同一套非线性轴映射）
export function terrainHeightMesh(x, z) {
  if (!GRID) return terrainHeight(x, z);
  const { H, X, Z, N } = GRID;
  const half = X[N];
  const toIndex = (v) => {
    const u = Math.sign(v) * Math.pow(Math.min(1, Math.abs(v) / half), 1 / 1.5);
    return clamp((u + 1) / 2 * N, 0, N);
  };
  const fx = toIndex(x), fz = toIndex(z);
  const ix = Math.min(N - 1, Math.floor(fx)), iz = Math.min(N - 1, Math.floor(fz));
  const tx = fx - ix, tz = fz - iz;
  const h00 = H[iz * (N + 1) + ix], h10 = H[iz * (N + 1) + ix + 1];
  const h01 = H[(iz + 1) * (N + 1) + ix], h11 = H[(iz + 1) * (N + 1) + ix + 1];
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}
