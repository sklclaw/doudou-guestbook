import * as THREE from 'three';
import { landmarks, finishPoint } from './landmarks.js';
import { buildLandmark } from './refined-landmarks.js';
import { block, label, compact, mats, tones } from './architecture.js';

export function buildExtraLandmarks(walk) {
  for (const [id, anchor] of Object.entries(landmarks)) {
    const b = walk.data.buildings.find(item => item.id === anchor.buildingId);
    if (!b) continue;
    const model = buildLandmark({...b, height: anchor.height || b.height}, anchor.style || 'tower');
    model.traverse(o => { o.userData.stop = id; });
    walk.city.add(model); walk.landmarks.push(model);
  }
  const end = new THREE.Group();
  end.position.set(finishPoint[0], 0, finishPoint[1]);
  block(end,[.18,4,.18],[0,2,0],mats.green);
  block(end,[5,.8,.15],[0,3.4,0],mats.green);
  label(end,'行程收尾',{w:4.6,h:.6,y:3.4,z:.09,background:tones.green});
  compact(end,'finish'); walk.city.add(end); walk.landmarks.push(end);
}
