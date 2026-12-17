// Xinchang Ancient Town — city enhancement: context buildings, trees, streets
import * as THREE from 'three';
import { PALETTE as C, footprint, extrude, ribbon, nearestOnRoute } from './geometry.js';
import { landmarks } from './landmarks.js';
import { buildExtraLandmarks } from './extra-landmarks.js';
import { masonry } from './architecture.js';

const mat = color => new THREE.MeshStandardMaterial({color, roughness: 0.86});
const dummy = new THREE.Object3D();
const boxes = new THREE.BoxGeometry(1, 1, 1);
function batch(group, records, geometry, material, shadow = true) {
  const mesh = new THREE.InstancedMesh(geometry, material, records.length);
  records.forEach((r, i) => {
    dummy.position.set(...r.position); dummy.rotation.set(0, r.angle || 0, 0); dummy.scale.set(...r.scale); dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (r.color) mesh.setColorAt(i, new THREE.Color(r.color));
  });
  mesh.castShadow = shadow; mesh.receiveShadow = true; group.add(mesh);
  return mesh;
}
function inside(p, ring) {
  let result = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (((a[1] > p[1]) !== (b[1] > p[1])) && (p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0])) result = !result;
  }
  return result;
}
function edges(polygon, callback) {
  polygon.slice(1).forEach((b, i) => {
    const a = polygon[i], dx = b[0] - a[0], dz = b[1] - a[1];
    callback(a, b, Math.hypot(dx, dz), -Math.atan2(dz, dx));
  });
}

export function enhanceCity(walk) {
  const {city, data, buildingMeshes} = walk;
  walk.contextMeshes=[];
  city.remove(walk.scaleReference);
  const wallMats = C.contextWalls.map(mat);
  const variantMats = Object.fromEntries(Object.entries({rowhouse:'#c9a17f',terrace:'#d2bb98',tower:'#a4b9b4',industrial:'#aab0a7',warehouse:'#b8ad99',shop:'#ca9581',courtyard:'#d9c5a4'}).map(([k,v])=>[k,mat(v)]));
  const roofMats = C.contextRoofs.map(mat);
  const stone = mat(C.stone), glass = mat(C.window), frame = mat('#f0e7ce');
  const panes = [], frames = [];
  data.buildings.forEach((b, i) => {
    const old = buildingMeshes.get(b.id);
    if (Object.values(landmarks).some(l=>l.buildingId===b.id)) {city.remove(old); old.geometry.dispose(); return;}
    const h = b.height === 5 ? 8.4 + (i % 4) * 2.5 : b.height;
    old.scale.y = h / b.height;
    old.material = variantMats[b.variant] || wallMats[i % wallMats.length];
    const roof = extrude(footprint(b.polygon, b.holes, 1.018, b.center), 0.65, roofMats[i % 4], h, 0.04);
    city.add(roof); walk.contextMeshes.push(roof);
    const variant=b.variant|| (b.style==='glass'?'tower':b.style==='grayBrick'?'industrial':b.style==='brick'||b.style==='wood'?'rowhouse':'terrace');
    const xs=b.polygon.map(p=>p[0]),zs=b.polygon.map(p=>p[1]),bw=Math.max(...xs)-Math.min(...xs),bd=Math.max(...zs)-Math.min(...zs);
    if(variant==='rowhouse'){
      const cap=new THREE.Mesh(new THREE.ConeGeometry(1,1,4),roofMats[(i+1)%4]);cap.scale.set(bw*.62,Math.min(5,bw*.16),bd*.62);cap.position.set(b.center[0],h+Math.min(2.5,bw*.08),b.center[1]);cap.rotation.y=Math.PI/4;cap.castShadow=true;city.add(cap);walk.contextMeshes.push(cap);
    }else if(variant==='terrace'){
      const upper=extrude(footprint(b.polygon,b.holes,.68,b.center),h*.28,wallMats[(i+1)%wallMats.length],h*.72);city.add(upper);walk.contextMeshes.push(upper);
    }else if(variant==='tower'){
      const crown=extrude(footprint(b.polygon,b.holes,.86,b.center),1.4,roofMats[(i+1)%4],h+.65);city.add(crown);walk.contextMeshes.push(crown);
      for(let k=0;k<5;k++){const fin=new THREE.Mesh(new THREE.BoxGeometry(.35,h*.8,.35),frame);fin.position.set(b.center[0]-bw*.35+k*bw*.175,h*.55,b.center[1]+bd*.51);city.add(fin);walk.contextMeshes.push(fin);}
    }else if(variant==='industrial'||variant==='warehouse'){
      for(let k=0;k<3;k++){const tooth=new THREE.Mesh(new THREE.BoxGeometry(bw*.24,1.8,bd*.82),roofMats[(i+k)%4]);tooth.position.set(b.center[0]-bw*.3+k*bw*.3,h+1.2,b.center[1]);tooth.rotation.z=.18;tooth.castShadow=true;city.add(tooth);walk.contextMeshes.push(tooth);}
    }else if(variant==='shop'){
      const awning=new THREE.Mesh(new THREE.BoxGeometry(bw*.8,.35,2.4),masonry('brick'));awning.position.set(b.center[0],h*.42,b.center[1]+bd*.55);awning.castShadow=true;city.add(awning);walk.contextMeshes.push(awning);
    }else if(variant==='courtyard'){
      const garden=new THREE.Mesh(new THREE.BoxGeometry(bw*.42,.25,bd*.42),mat('#8fa77a'));garden.position.set(b.center[0],h+.9,b.center[1]);city.add(garden);walk.contextMeshes.push(garden);
    }
    walk.contextMeshes.push(old);
    if (nearestOnRoute(b.center, data.route).distance > 220) return;
    edges(b.polygon, (a, b, length, angle) => {
      if (length < 4 || length > 100) return;
      const count = Math.floor(length / 3.8);
      for (let j = 0; j < count; j++) for (let floor = 0; floor < Math.min(7, Math.floor(h / 3.2)); floor++) {
        const t = (j + 0.5) / count;
        const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        frames.push({position: [x, 2.1 + floor * 3.2, z], angle, scale: [1.35, 1.8, 0.28]});
        panes.push({position: [x, 2.1 + floor * 3.2, z], angle, scale: [1, 1.5, 0.3]});
      }
    });
  });
  walk.contextMeshes.push(batch(city, frames, boxes, frame.clone(), false),batch(city, panes, boxes, glass.clone(), false));
  buildGreen(walk);
  buildExtraLandmarks(walk);
  buildTrees(walk);
  buildStreetDetails(walk);
}

function buildGreen(walk) {
  const material=mat('#9caf85');
  for(const poly of walk.data.green||[]){
    const geo=new THREE.ShapeGeometry(footprint(poly));geo.rotateX(-Math.PI/2);
    const mesh=new THREE.Mesh(geo,material);mesh.position.y=.12;mesh.receiveShadow=true;walk.city.add(mesh);
  }
}

function buildTrees(walk) {
  const trunks = [], crowns = [];
  let seed = 621;
  const random = () => {seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646;};
  const trees = (walk.data.trees||[]).map(t=>[t[0],t[1]]);
  const route = walk.data.route;
  if(!walk.data.trees) route.slice(2).forEach((b, i) => {
    const a = route[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    for (let d = 8; d < length; d += 16 + random() * 5) for (const side of [-1, 1]) {
      const p = [a[0] + dx * d / length - dz / length * 8.5 * side, a[1] + dz * d / length + dx / length * 8.5 * side];
      if (!walk.data.buildings.some(b => inside(p, b.polygon))) trees.push(p);
    }
  });
  if(!walk.data.trees) walk.data.buildings.forEach((b, i) => {
    if (i % 2) return;
    const p = [b.center[0] + 16 + random() * 9, b.center[1] + 11];
    if (walk.data.roads.some(r => nearestOnRoute(p, r.points).distance < 7)) return;
    if (!walk.data.buildings.some(b => inside(p, b.polygon))) trees.push(p);
  });
  trees.forEach(([x, z]) => {
    if (Object.values(landmarks).some(l=>{const b=walk.data.buildings.find(b=>b.id===l.buildingId);return b&&Math.hypot(x-b.center[0],z-b.center[1])<22;})) return;
    const source=(walk.data.trees||[]).find(t=>Math.hypot(t[0]-x,t[1]-z)<1);
    const size = source?.[2] || 1;
    const h = (10.5 + random() * 4.5) * size;
    trunks.push({position: [x, h * 0.35, z], scale: [0.52, h * 0.7, 0.52]});
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI * 2 / 3;
      crowns.push({position: [x + Math.cos(angle) * 1.8, h - 1 + (i === 3 ? 2.4 : 0), z + Math.sin(angle) * 1.8], scale: [(3.6 + random()) * size, (3.8 + random()) * size, (3.6 + random()) * size], color: C.foliage[Math.floor(random() * C.foliage.length)]});
    }
  });
  walk.contextMeshes.push(batch(walk.city, trunks, new THREE.CylinderGeometry(0.7, 1, 1, 5), mat(C.trunk)));
  walk.contextMeshes.push(batch(walk.city, crowns, new THREE.IcosahedronGeometry(1, 1), mat('#ffffff')));
}

function buildStreetDetails(walk) {
  const markings = [];
  const roadmat = new THREE.MeshStandardMaterial({color: C.sidewalk, side: THREE.DoubleSide, roughness: 1});
  const roadinner = new THREE.MeshStandardMaterial({color: C.road, side: THREE.DoubleSide, roughness: 1});
  walk.data.roads.forEach(r => {
    const width = r.class === 'primary' ? 18 : r.class === 'secondary' ? 13 : 8;
    walk.city.add(ribbon(r.points, width + 3, roadmat, 0.15));
    walk.city.add(ribbon(r.points, width, roadinner, 0.19));
  });
}
