import * as THREE from 'three';
import { footprint, extrude } from './geometry.js';
import { mats, tones } from './architecture.js';

export function buildLandmark(building, style = 'tower') {
  const g = new THREE.Group();
  const h = building.height || 12, cx = building.center[0], cz = building.center[1];
  const add = (geometry, material, x=0, y=0, z=0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(cx+x,y,cz+z); mesh.castShadow=true; mesh.receiveShadow=true; g.add(mesh); return mesh;
  };
  const box = (w,hh,d,mat,x=0,y=0,z=0) => add(new THREE.BoxGeometry(w,hh,d),mat,x,y,z);
  const cyl = (rt,rb,hh,mat,x=0,y=0,z=0,n=16) => add(new THREE.CylinderGeometry(rt,rb,hh,n),mat,x,y,z);
  const cone = (r,hh,mat,x=0,y=0,z=0,n=8) => add(new THREE.ConeGeometry(r,hh,n),mat,x,y,z);
  const sphere = (r,mat,x=0,y=0,z=0) => add(new THREE.SphereGeometry(r,20,14),mat,x,y,z);
  const between = (a,b,r,mat) => {
    const va=new THREE.Vector3(...a),vb=new THREE.Vector3(...b),dir=vb.clone().sub(va);
    const mesh=add(new THREE.CylinderGeometry(r,r,dir.length(),10),mat,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize()); return mesh;
  };
  const base = (mat, scale=.92) => g.add(extrude(footprint(building.polygon,[],scale,building.center),Math.min(h*.55,12),mat));

  if (style === 'castle') {
    const gold = new THREE.MeshStandardMaterial({color:'#d8ad4f',metalness:.55,roughness:.32});
    base(mats.stone,.94); box(46,h*.46,36,mats.stone,0,h*.23,0);
    const towers=[[-19,-13,.58,4.8],[19,-13,.58,4.8],[-19,13,.58,4.8],[19,13,.58,4.8],[-9,-5,.76,5.6],[9,-5,.76,5.6],[-9,6,.76,5.6],[9,6,.76,5.6],[0,0,1,7.2]];
    towers.forEach(([x,z,scale,r],i)=>{const hh=h*scale,tw=r*.9;cyl(tw,r,hh,mats.stone,x,hh/2,z,12);cone(r*1.35,hh*.3,i===8?mats.blue:(i%2?mats.pink:mats.blue),x,hh+hh*.15,z,12);if(i===8){cyl(.5,.8,5,gold,0,hh+hh*.3+2,0,8);sphere(2.2,gold,0,hh+hh*.3+5,0);}});
    box(10,8,2,mats.wood,0,4,18.2); return g;
  }
  if (style === 'pearl') {
    cyl(6,9,18,mats.white,0,9,0,18);
    for(let i=0;i<3;i++){const a=i*Math.PI*2/3;between([Math.cos(a)*13,0,Math.sin(a)*13],[0,25,0],1.35,mats.white);}
    const lower=h*.2, upper=h*.56, capsule=h*.75;
    sphere(h*.053,mats.pink,0,lower,0);
    for(const [yy,rr] of [[.28,.018],[.36,.022],[.43,.016],[.64,.019],[.69,.014],[.82,.012]])sphere(h*rr,mats.pink,0,h*yy,0);
    sphere(h*.048,mats.pink,0,upper,0);sphere(h*.015,mats.pink,0,capsule,0);
    cyl(1.1,2,h-capsule,mats.white,0,(h+capsule)/2,0,10);cone(2.2,h*.035,mats.white,0,h*1.017,0,10); return g;
  }
  if (style === 'twist') {
    for(let i=0;i<15;i++){const r=16*(1-i*.027),section=add(new THREE.CylinderGeometry(r*.93,r,h/15+1,9),mats.glassLight,0,h/15*(i+.5),0);section.rotation.y=i*(Math.PI*2/3/14);}
    cyl(1,3,h*.07,mats.white,0,h*1.035,0,10); return g;
  }
  if (style === 'opener') {
    for(let i=0;i<18;i++){const t=i/17,w=30-t*10,d=26-t*8;box(w,h*.82/18+.4,d,mats.gray,0,h*.82/18*(i+.5),0);}
    box(6.5,h*.15,18,mats.gray,-6.2,h*.895,0);box(6.5,h*.15,18,mats.gray,6.2,h*.895,0);box(6,h*.055,18,mats.gray,0,h*.975,0);
    for(let y=6;y<h*.8;y+=7)box(25-y*.02,.45,22-y*.015,mats.white,0,y,0); return g;
  }
  if (style === 'jinmao') {
    for(let i=0;i<12;i++){const w=31-i*1.9,hh=h*.075;box(w,hh,w,i%2?mats.gray:mats.white,0,hh*(i+.5),0);box(w+1,.55,w+1,mats.white,0,hh*(i+1),0);}
    cyl(.8,2.4,h*.12,mats.white,0,h*1.06,0,8); return g;
  }
  if (style === 'maritime') {
    base(mats.white,.96);box(66,10,38,mats.white,0,5,0);
    const sail1=new THREE.Shape();sail1.moveTo(-24,0);sail1.lineTo(-5,0);sail1.lineTo(-18,30);sail1.closePath();
    const sail2=new THREE.Shape();sail2.moveTo(2,0);sail2.lineTo(25,0);sail2.lineTo(14,24);sail2.closePath();
    [sail1,sail2].forEach((shape,i)=>{const geo=new THREE.ExtrudeGeometry(shape,{depth:2,bevelEnabled:false});const mesh=add(geo,i?mats.gray:mats.white,0,10,-1);});
    box(70,1.2,40,mats.gray,0,10.5,0); return g;
  }
  if (style === 'astronomy') {
    cyl(28,31,9,mats.white,0,4.5,0,32);cyl(23,25,7,mats.glass,0,12.5,0,32);
    add(new THREE.SphereGeometry(23,32,16,0,Math.PI*2,0,Math.PI/2),mats.white,0,16,0);
    add(new THREE.SphereGeometry(20,28,14,0,Math.PI*2,Math.PI/2,Math.PI/2),mats.glassLight,0,16,0);
    const ring=add(new THREE.TorusGeometry(29,1.5,8,48),mats.wood,0,13,0);ring.rotation.x=Math.PI/2.6;ring.rotation.y=.25;
    const oculus=add(new THREE.TorusGeometry(7,1.2,8,32),mats.white,-19,14,17);oculus.rotation.y=.5;
    sphere(h*.075,mats.glassLight,12,h*.5,4); return g;
  }
  if (style === 'museum') {
    base(mats.white,.95);box(38,8,24,mats.white,0,4,0);const roof=cone(27,6,mats.tile,0,11,0,4);roof.rotation.y=Math.PI/4;roof.scale.z=.68;return g;
  }
  if (style === 'bridge') {
    const r=11;box(34,3,10,mats.stone,0,r+1,0);box(5,r,9,mats.stone,-14.5,r/2,0);box(5,r,9,mats.stone,14.5,r/2,0);
    const arch=add(new THREE.TorusGeometry(r,2.2,8,28,Math.PI),mats.stone,0,0,0);arch.rotation.y=Math.PI/2;
    box(36,.8,.7,mats.stone,0,r+4,4.6);box(36,.8,.7,mats.stone,0,r+4,-4.6); return g;
  }
  if (style === 'temple') {
    const red = new THREE.MeshStandardMaterial({color:'#a85b46',roughness:.9});
    box(42,7,28,red,0,3.5,0);box(30,10,20,mats.wood,0,5,0);
    const roof=cone(28,8,mats.tile,0,14,0,4);roof.rotation.y=Math.PI/4;roof.scale.z=.72;
    box(14,13,8,red,0,6.5,18);const gate=cone(13,5,mats.tile,0,15.5,18,4);gate.rotation.y=Math.PI/4;gate.scale.z=.55;
    box(8,5,20,red,-23,2.5,0);box(8,5,20,red,23,2.5,0);return g;
  }
  if (style === 'mansion') {
    const length=54,width=20;
    for(let i=0;i<4;i++){const z=-length/2+length*(i+.5)/4;box(width,7,length/4-2,mats.wood,0,3.5,z);const roof=cone(18,4,mats.tile,0,9,z,4);roof.rotation.y=Math.PI/4;roof.scale.z=.38;}
    box(2,11,length,mats.grayBrick,-width/2,5.5,0);box(2,11,length,mats.grayBrick,width/2,5.5,0);box(7,9,1.2,mats.stone,0,4.5,length/2);return g;
  }
  if (style === 'pawnshop') {
    const length=46,width=22;
    for(let i=0;i<3;i++){const z=-length/2+length*(i+.5)/3,hh=i===0?7:10;box(width,hh,length/3-2,i===0?mats.grayBrick:mats.wood,0,hh/2,z);const roof=cone(19,4,mats.tile,0,hh+2,z,4);roof.rotation.y=Math.PI/4;roof.scale.z=.36;}
    box(7,9,.5,mats.shadow,0,4.5,length/2);const arch=add(new THREE.TorusGeometry(3.5,.7,8,20,Math.PI),mats.stone,0,8.5,length/2+.3);return g;
  }
  if (style === 'tower') {
    base(mats.wood,.92);
    for(let i=0;i<3;i++){const w=28-i*3,d=20-i*2;box(w,5.5,d,mats.wood,0,2.75+i*5.5,0);for(const x of [-w*.32,0,w*.32])box(3.2,3,.3,mats.glass,x,3+i*5.5,d/2+.2);box(w+2,.45,d+3,mats.wood,0,5.5+i*5.5,1);}
    const roof=cone(22,6,mats.tile,0,19.5,0,4);roof.rotation.y=Math.PI/4;roof.scale.z=.7;return g;
  }
  if (style === 'teahouse') {
    base(mats.wood,.9);box(26,6,18,mats.wood,0,3,0);box(26,5,15,mats.wood,0,8.5,-1.5);
    const roof=cone(21,5,mats.tile,0,13,0,4);roof.rotation.y=Math.PI/4;roof.scale.z=.7;box(8,2,.4,mats.chalk,0,8,8);return g;
  }

  if (style === 'spaceship') {
    base(mats.gray,.97);cyl(47,53,6,mats.gray,0,8,0,48).scale.z=.7;cyl(39,43,4,mats.glass,0,12,0,48).scale.z=.7;
    for(let i=0;i<16;i++){const a=i*Math.PI/8,rib=box(34,.6,.7,mats.white,Math.cos(a)*25,15.2,Math.sin(a)*17);rib.rotation.y=-a;}
    for(const x of [-26,0,26])box(3.2,10,3.2,mats.stone,x,3,0);return g;
  }
  if (style === 'crown') {
    base(mats.tile,.98);for(let i=0;i<4;i++){const rt=20+i*9,rb=rt-7;const tier=cyl(rt,rb,8,mats.tile,0,5+i*8,0,4);tier.rotation.y=Math.PI/4;tier.scale.z=.82;}
    for(let i=0;i<8;i++){const a=i*Math.PI/4;box(1.2,26,1.2,mats.stone,Math.cos(a)*31,17,Math.sin(a)*25);}return g;
  }
  if (style === 'park') {
    base(mats.leaf,.98);const a=sphere(43,mats.leaf,-25,1,-8);a.scale.set(1,.34,.72);const b=sphere(38,mats.green,27,1,12);b.scale.set(1,.28,.68);
    for(let i=0;i<12;i++){const x=-55+(i%4)*34,z=-32+Math.floor(i/4)*30;cyl(.7,.9,5,mats.wood,x,2.5,z,6);sphere(3.8,mats.leaf,x,6,z);}box(12,5,10,mats.stone,0,2.5,0);return g;
  }
  if (style === 'greenhouse') {
    base(mats.stone,.97);for(const x of [-28,0,28]){const dome=add(new THREE.SphereGeometry(24,28,14,0,Math.PI*2,0,Math.PI/2),mats.glassLight,x,5,0);dome.scale.set(.78,.62,1);
      for(let i=0;i<6;i++){const ring=add(new THREE.TorusGeometry(23-i*2.4,.22,4,36),mats.white,x,5,0);ring.rotation.x=Math.PI/2;ring.scale.z=1;}
      for(let i=0;i<5;i++){const rib=add(new THREE.TorusGeometry(23,.22,4,36,Math.PI),mats.white,x,5,0);rib.rotation.y=i*Math.PI/5;}}
    return g;
  }
  if (style === 'opera') {
    base(mats.white,.97);for(let i=0;i<11;i++){const w=box(8,17,62-i*1.2,mats.white,-40+i*8,8.5,0);w.rotation.y=i*.038;}
    box(58,9,3,mats.glass,0,4.5,31);cyl(17,20,10,mats.glass,0,5,0,28);box(70,1.2,8,mats.stone,0,18,25);return g;
  }
  if (style === 'sports') {
    base(mats.white,.97);const dome=add(new THREE.SphereGeometry(33,36,16,0,Math.PI*2,0,Math.PI/2),mats.white,-24,5,0);dome.scale.y=.48;
    const ring=add(new THREE.TorusGeometry(31,.8,8,40),mats.stone,-24,5,0);ring.rotation.x=Math.PI/2;
    const d2=add(new THREE.SphereGeometry(25,30,14,0,Math.PI*2,0,Math.PI/2),mats.glassLight,29,4,7);d2.scale.y=.52;box(31,2,19,mats.blue,5,1.5,-26);
    for(const x of [-12,12])box(2,8,2,mats.stone,x,4,-26);return g;
  }
  if (style === 'taikoo') {
    base(mats.stone,.97);for(const [x,z,w,d,h] of [[-32,-22,28,30,11],[0,-22,28,30,14],[32,-22,28,30,11],[-27,20,34,26,13],[27,20,34,26,16]]){box(w,h,d,mats.wood,x,h/2,z);box(w+2,.8,d+2,mats.stone,x,h+.4,z);}
    box(86,2.2,5,mats.glassLight,0,18,0);for(const x of [-32,0,32])box(2,6,2,mats.stone,x,15,0);return g;
  }
  if (style === 'blackstone') {
    base(mats.grayBrick,.97);box(58,31,26,mats.grayBrick,0,15.5,0);
    for(let y=4;y<31;y+=4.5){box(60,.7,28,mats.stone,0,y,0);for(const x of [-22,-14,-6,6,14,22]){box(3.1,2.7,.4,mats.glass,x,y+2,13.2);box(4,.35,1.2,mats.stone,x,y+.8,13.7);}}
    for(const x of [-26,-20,20,26])cyl(1.1,1.1,19,mats.stone,x,9.5,15,8);const arch=add(new THREE.TorusGeometry(4,.8,8,24,Math.PI),mats.stone,0,8,15.2);return g;
  }
  if (style === 'musiccastle') {
    base(mats.brick,.97);box(48,18,30,mats.brick,0,9,0);const roof=cone(31,10,mats.tile,0,23,0,4);roof.rotation.y=Math.PI/4;roof.scale.z=.68;
    box(16,26,16,mats.brick,-23,13,0);cone(14,9,mats.tile,-23,30.5,0,4);for(const x of [-14,-5,5,14])box(3,5,.4,mats.glass,x,10,15.2);box(7,8,.4,mats.wood,0,4,15.2);return g;
  }
  if (style === 'wukang') {
    base(mats.stone,.97);const shape=new THREE.Shape();shape.moveTo(-28,-20);shape.lineTo(28,-20);shape.quadraticCurveTo(38,0,28,20);shape.lineTo(-28,20);shape.lineTo(-35,0);shape.closePath();
    add(new THREE.ExtrudeGeometry(shape,{depth:32,bevelEnabled:false}),mats.grayBrick,0,0,-16);
    for(let y=4;y<32;y+=4.5){box(59,.55,27,mats.stone,0,y,0);for(const x of [-22,-14,-6,2,10,18])box(2.6,2.5,.35,mats.glass,x,y+2,13.6);}
    const prow=box(5,30,20,mats.stone,-31,15,0);prow.rotation.y=.25;return g;
  }
  if (style === 'villa') {
    base(mats.leaf,.98);box(34,12,23,mats.brick,0,6,0);const roof=cone(25,8,mats.tile,0,16,0,4);roof.rotation.y=Math.PI/4;roof.scale.z=.72;
    for(const x of [-10,0,10])box(3.5,4,.4,mats.glass,x,7,11.7);box(5,8,.4,mats.wood,0,4,11.8);box(2,10,24,mats.leaf,-22,5,0);box(2,10,24,mats.leaf,22,5,0);return g;
  }
  if (style === 'shikumen' || style === 'site') {
    const brick=style==='site'?mats.brick:mats.grayBrick;base(brick,.97);
    for(const [x,z] of [[-22,-18],[22,-18],[-22,18],[22,18]]){box(28,14,20,brick,x,7,z);const r=cone(20,5,mats.tile,x,16.5,z,4);r.rotation.y=Math.PI/4;r.scale.z=.7;}
    box(18,13,3,mats.stone,0,6.5,0);const gate=add(new THREE.TorusGeometry(5,.9,8,24,Math.PI),mats.stone,0,10,1.6);box(12,2,.5,mats.wood,0,14,1.8);return g;
  }
  if (style === 'pagoda') {
    base(mats.stone,.96);for(let i=0;i<7;i++){const r=12-i*1.1;cyl(r,r*.92,5.2,i%2?mats.wood:mats.stone,0,3+i*5.4,0,8);
      cyl(r+3.2,r+2.4,.8,mats.tile,0,5.9+i*5.4,0,8);for(let j=0;j<8;j++){const a=j*Math.PI/4;box(.35,2,.35,mats.wood,Math.cos(a)*(r+1),6.6+i*5.4,Math.sin(a)*(r+1));}}
    cyl(.5,1.4,8,mats.yellow,0,42,0,8);sphere(1.2,mats.yellow,0,46,0);return g;
  }
  if (style === 'dome') {
    base(mats.gray,.98);add(new THREE.SphereGeometry(30,36,18,0,Math.PI*2,0,Math.PI/2),mats.gray,0,0,0);
    for(let i=0;i<10;i++){const a=i*Math.PI/10,pts=[];for(let j=0;j<=12;j++){const t=j/12*Math.PI/2;pts.push([Math.cos(a)*Math.cos(t)*30,Math.sin(t)*30,Math.sin(a)*Math.cos(t)*30]);}for(let j=0;j<pts.length-1;j++)between(pts[j],pts[j+1],.22,mats.white);}
    cyl(31,31,2,mats.stone,0,1,0,36);return g;
  }
  if (style === 'tanks') {
    base(mats.leaf,.98);for(const [x,z,r] of [[-30,-9,11],[-12,8,14],[10,-8,13],[30,9,10]]){cyl(r,r,15,mats.gray,x,7.5,z,32);const ring=add(new THREE.TorusGeometry(r,.45,6,36),mats.white,x,14.8,z);ring.rotation.x=Math.PI/2;}
    box(78,2.4,5,mats.glassLight,0,12,0);for(const x of [-20,0,20])box(1.5,5,1.5,mats.stone,x,9.5,0);return g;
  }
  if (style === 'artcenter') {
    base(mats.grayBrick,.97);box(66,15,36,mats.grayBrick,0,7.5,0);for(let i=0;i<3;i++){const roof=cone(22,6,mats.gray,-22+i*22,18,0,4);roof.rotation.y=Math.PI/4;roof.scale.z=.82;}
    box(50,8,.4,mats.glass,0,4,18.2);for(const x of [-24,-12,0,12,24])box(1.2,15,1.2,mats.white,x,7.5,18.5);return g;
  }
  if (style === 'windmill') {
    base(mats.white,.97);for(let i=0;i<3;i++){const a=i*Math.PI*2/3,m=box(35,18,29,mats.glassLight,Math.cos(a)*20,9,Math.sin(a)*20);m.rotation.y=-a;
      const cap=box(26,2,21,mats.white,Math.cos(a)*20,19,Math.sin(a)*20);cap.rotation.y=-a;for(const x of [-12,12]){const fr=box(1,18,1,mats.white,Math.cos(a)*20+x*Math.cos(a),9,Math.sin(a)*20-x*Math.sin(a));fr.rotation.y=-a;}}
    return g;
  }
  if (style === 'longmuseum') {
    base(mats.gray,.98);box(74,15,42,mats.gray,0,7.5,0);for(let i=0;i<8;i++){const x=-30+i*8.6;for(const z of [-21.3,21.3]){const arch=add(new THREE.TorusGeometry(7.2,1,8,28,Math.PI),mats.white,x,4,z);if(z<0)arch.rotation.y=Math.PI;}}
    box(76,1.2,44,mats.white,0,15.5,0);return g;
  }
  if (style === 'star') {
    base(mats.grayBrick,.97);const m=box(58,18,36,mats.grayBrick,0,9,0);m.rotation.y=.12;const roof=cone(38,9,mats.gray,0,22.5,0,5);roof.rotation.y=.3;roof.scale.z=.72;
    box(38,7,.4,mats.glass,0,5,18.2);for(const x of [-20,-10,0,10,20])box(1,18,.6,mats.white,x,9,18.5);return g;
  }
  if (style === 'pavilion') {
    base(mats.stone,.96);box(30,1.2,24,mats.wood,0,1,0);
    for(const x of [-12,0,12])for(const z of [-8,8])cyl(.65,.8,10,mats.wood,x,6,z,10);
    const roof=cone(23,7,mats.tile,0,14,0,4);roof.rotation.y=Math.PI/4;roof.scale.z=.72;
    box(34,1,2,mats.tile,0,10.5,9);return g;
  }
  if (style === 'glass') {
    base(mats.glass,.94);box(28,h*.82,24,mats.glass,0,h*.41,0);
    for(let y=4;y<h*.82;y+=5)box(29,.55,25,mats.white,0,y,0);
    for(const x of [-10,0,10])box(.55,h*.82,.55,mats.white,x,h*.41,12.3);
    box(32,1.2,28,mats.white,0,h*.82+.6,0);return g;
  }
  const genericMat=style==='glass'?mats.glass:style==='brick'?mats.brick:style==='wood'?mats.wood:style==='grayBrick'?mats.grayBrick:mats.gray;
  base(genericMat,.9);
  box(24,h,22,genericMat,0,h/2,0);
  if(style==='glass'){for(let y=5;y<h;y+=6)box(25,.6,23,mats.white,0,y,0);}else cone(17,6,mats.tile,0,h+3,0,4);
  return g;
}
