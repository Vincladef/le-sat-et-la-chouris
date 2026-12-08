import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Geometry, addMesh, color, mix, noise, random, smooth, tau, v } from './geometry.js';
import { inkMaterial } from './materials.js';
import { rockCollider } from './rock-collision.js';
import { bridge, cabin, pathAt, riverRadius, riverX, start, tower, waterLine } from './land.js';

const barkBrown = ['#553527','#704935','#846044','#674233'];
const green = [
  ['#254941','#3f6450','#6c8553','#93a265'],
  ['#29463f','#3b6a58','#587c63','#7b9971'],
  ['#354e3a','#53744a','#809353','#a6ad63'],
  ['#30483d','#426359','#5f7c67','#93a789'],
];
const warm = [
  ['#764731','#a4613e','#cb8246','#e4b46a'],
  ['#665239','#8c7841','#bca054','#ddbe6f'],
];

export function branch(model, points, radii, rand, tint, sides=6) {
  const offset = rand()*tau;
  const rings = points.map((p,i) => {
    const axis = points[Math.min(i+1,points.length-1)].clone().sub(points[Math.max(i-1,0)]).normalize();
    const right = v(0,0,1).cross(axis).normalize();
    const across = right.clone().cross(axis);
    return Array.from({length:sides},(_,j) => {
      const t = offset+j*tau/sides;
      return p.clone().addScaledVector(right,Math.cos(t)*radii[i])
        .addScaledVector(across,Math.sin(t)*radii[i]);
    });
  });
  const facets = rings[0].map(() => tint.clone().multiplyScalar(.79+.49*rand()));
  model.profile(rings,(_,i)=>facets[i]);
}

export function makeFir(seed, variant, detail=true) {
  const wood = new Geometry();
  const leaves = new Geometry();
  const rand = random(seed);
  const height = 11 + rand()*3;
  const sweep = rand()-.5;
  const spine = t => v(sweep*t*t*1.95 + Math.sin(t*7.)*.14,t*height, Math.sin(t*4.6)*.32);
  const palette = green[variant].map(color);
  const bark = color(barkBrown[variant]);
  const radius = .32 + rand()*.135;
  branch(wood, [-.04,.045,.24,.50,.72,1.01].map(spine),
    [radius*1.39,radius,radius*.79,radius*.55,radius*.34,.02],rand,bark,8);
  for(let i=0;i<(detail?5:0);i++){
    const angle = i*tau/5 + rand()*.61;
    const reach=radius*(2.+rand()*3);
    const x=Math.cos(angle)*reach, z=Math.sin(angle)*reach;
    branch(wood,[v(0,.52,0),v(x*.41,.16,z*.41),v(x,-.075,z)],
      [radius*.46,radius*.34,.018],rand,bark,5);
  }
  const layers=detail?5+variant%2:3+variant%2;
  for(let layer=0;layer<layers;layer++){
    const t=.36+layer*.58/layers;
    const origin=spine(t);
    const count=detail?(layer<3?7:5):4;
    const spread=(3.1+variant*.26)*(1.-(layer/layers)*.81);
    const rotation=rand()*tau;
    for(let i=0;i<count;i++){
      const angle=rotation+i*tau/count+(rand()-.5)*.51;
      const length=spread*(.64+rand()*.45);
      const direction=v(Math.cos(angle),0,Math.sin(angle));
      const cross=v(-direction.z,0,direction.x);
      const root=origin.clone().add(v(0,(rand()-.5)*.7,0));
      const middle=root.clone().addScaledVector(direction,length*.54).add(v(0,-length*.105,0));
      const tip=root.clone().addScaledVector(direction,length).add(v(0,-length*(.19+rand()*.16),0));
      if(detail&&layer<3) branch(wood,[root,middle,tip],[.107,.046,.009],rand,bark,4);
      const lower=palette[0].clone().lerp(palette[1],rand()*.7);
      const face=palette[1].clone().lerp(palette[2],.13+rand()*.55);
      const lit=palette[2].clone().lerp(palette[3],rand()*.58);
      const width=length*(.26+rand()*.15);
      const shoulderA=middle.clone().addScaledVector(cross,width).add(v(0,-.17-rand()*.19,0));
      const shoulderB=middle.clone().addScaledVector(cross,-width*.88).add(v(0,-.22-rand()*.19,0));
      const notchA=tip.clone().lerp(shoulderA,.36).addScaledVector(cross,-width*.27);
      const notchB=tip.clone().lerp(shoulderB,.36).addScaledVector(cross,width*.25);
      const spurA=tip.clone().lerp(shoulderA,.28).addScaledVector(cross,width*.25).add(v(0,-length*.088,0));
      const spurB=tip.clone().lerp(shoulderB,.28).addScaledVector(cross,-width*.32).add(v(0,-length*.075,0));
      const crown=middle.clone().add(v(0,length*(.26+rand()*.13),0)).addScaledVector(direction,-length*.11);
      const floor=middle.clone().add(v(0,-length*.20,0));
      const skirt=detail?[root,shoulderA,notchA,spurA,tip,spurB,notchB,shoulderB]:[root,shoulderA,tip,shoulderB];
      for(let j=0;j<skirt.length;j++){
        const a=skirt[j], b=skirt[(j+1)%skirt.length];
        leaves.tri(crown,a,b,j<skirt.length/2?lit:face,
          [v(0,1,0),a.clone().sub(floor).normalize(),b.clone().sub(floor).normalize()]);
        leaves.tri(floor,b,a,lower);
      }
    }
  }
  const tip = spine(1.09);
  const rings = [0,.48,1].map((t,i) => {
    const center=spine(.88).lerp(tip,t);
    return Array.from({length:7},(_,j)=>{
      const a=j*tau/7+.36;
      const spread=[.68,.37,.017][i]*(.74+rand()*.59);
      return center.clone().add(v(Math.cos(a)*spread, (rand()-.5)*.24*(1-t),Math.sin(a)*spread));
    });
  });
  leaves.profile(rings,(i,j)=>palette[(i+j)%3+1]);
  return [wood.make(),leaves.make()];
}

export function makeBirch(seed, variant) {
  const wood=new Geometry(), leaves=new Geometry();
  const rand=random(seed);
  const bark=color(variant ? '#6d563f' : '#8c6b4a');
  const palette=warm[variant].map(color);
  const h=7.6+rand()*2.2;
  const top=v(.45,h,-.5);
  branch(wood,[v(0,-.43,0),v(-.22,2,.19),v(.19,h*.61,-.15),top],
    [.62,.34,.23,.042],rand,bark,8);
  for(let i=0;i<10;i++){
    const a=rand()*tau;
    const rh=2.1+rand()*2.2;
    const center=v(Math.cos(a)*rh,h*(.58+rand()*.43),Math.sin(a)*rh);
    const base=top.clone().multiplyScalar(.39+rand()*.29);
    const elbow=base.clone().lerp(center,.54).add(v(0,.11,0));
    branch(wood,[base,elbow,center],[.15,.095,.025],rand,bark);
    const w=1.2+rand()*1.14;
    const rings=[[-.95,.36],[-.35,1],[.5,.84],[1.14,.095]].map(([dy,r],j) =>
      Array.from({length:8},(_,k)=>{
        const angle=k*tau/8+a+j*.16;
        const radius=w*r*(.61+rand()*.63);
        return center.clone().add(v(Math.cos(angle)*radius,dy+(rand()-.5)*.45,Math.sin(angle)*radius*.84));
      }));
    leaves.profile(rings,(j,k)=>palette[Math.min(3,Math.max(0,j+(rand()>.42?1:0)))].clone()
      .multiplyScalar(.86+.20*rand()+k*.013));
  }
  return [wood.make(),leaves.make()];
}

export function stone(seed, kind) {
  const rand=random(seed);
  const model=new Geometry();
  const grays = (kind===0 ? ['#514b4c','#716457','#927c63','#b29a79','#69716b']
    : ['#454a47','#626459','#827867','#a18e73','#85865b']).map(color);
  const sides=8;
  const profile=[[-.51,.79],[-.40,1.0],[.04,1.06],[.30,.9],[.53,.59]];
  const angles=Array.from({length:sides},(_,i)=>(i+(rand()-.5)*.6)*tau/sides);
  const scatter=angles.map(()=>.78+rand()*.39);
  const rings=profile.map(([y,r],i)=>angles.map((a,j)=>
    v(Math.cos(a)*r*scatter[j]*.56+(i*.02-.04),
      y+(rand()-.5)*(.08+i*.018)+Math.sin(a)*.075,
      Math.sin(a)*r*scatter[j]*.55 + Math.cos(i*.72)*.04)));
  const panels=angles.map(()=>grays[1+Math.floor(rand()*3)]);
  model.profile(rings,(i,j)=>panels[j].clone().lerp(grays[i],.35+rand()*.20).multiplyScalar(.88+rand()*.23));
  return model.make();
}

const instanceObject = new T.Object3D();
const white = color('#ffffff');

export function instances(scene, geo, material, points) {
  const mesh = new T.InstancedMesh(geo,material,points.length);
  for(let i=0;i<points.length;i++){
    const p=points[i];
    instanceObject.position.set(p.x,p.y,p.z);
    instanceObject.rotation.set(0,p.angle,0);
    instanceObject.scale.set(p.sx,p.sy,p.sz);
    instanceObject.updateMatrix();
    mesh.setMatrixAt(i,instanceObject.matrix);
    mesh.setColorAt(i, p.tint ?? white);
  }
  mesh.computeBoundingSphere();
  scene.add(mesh);
  return mesh;
}

export function woodland(scene, height, obstacles, clearings=[]) {
  const wood=inkMaterial({kind:1,wind:.017});
  const needles=inkMaterial({kind:2,wind:.035});
  const forestDistance=inkMaterial({kind:4,wind:.024});
  const woodInk=inkMaterial({wind:.017,outline:.044});
  const needleInk=inkMaterial({wind:.035,outline:.055});
  const rock=inkMaterial({kind:3});
  const rockInk=inkMaterial({outline:.057});
  const grasses=inkMaterial({kind:4,wind:.20,twoSided:true});
  const rand=random(719541);
  const models=[0,1,2,3].map(i=>makeFir(51+i*39,i));
  models.push(makeBirch(61,0),makeBirch(99,1));
  const farModels=[0,1,2,3].map(i=>mergeGeometries(makeFir(51+i*39,i,false)));
  farModels.push(mergeGeometries(models[4]),mergeGeometries(models[5]));
  const stoneModels=[0,1,2,3].map(i=>stone(413+i*23,i%2));
  const trees=new Map();
  const stones=new Map();

  function place(groups,index,x,y,z,sx,sy,sz,tint,angle=0) {
    const key=[index,Math.floor(x/43),Math.floor(z/43)].join('/');
    if(!groups.has(key)) groups.set(key,{index,points:[]});
    groups.get(key).points.push({x,y,z,sx,sy,sz,tint,angle});
  }

  function tree(index,x,z,scale,angle,hero=false) {
    const y=height(x,z);
    const value=.78+rand()*.42;
    const tint=white.clone().multiplyScalar(value);
    const width=scale*(hero?1.19:.76+rand()*.44);
    if(clearings.some(site=>Math.hypot(site.x-x,site.z-z)<20)) return;
    place(trees,index,x,y-.12,z,width,scale,width,tint,angle);
    if(Math.abs(x)<103&&Math.abs(z)<106) obstacles.push({x,z,r:(index>=4?.54:.38)*width,bottom:y-.25,top:y+12*scale,tree:true});
  }

  const heroes=[
    [0,8.2,38.2,1.71,1.2],[1,24.5,35,1.94,.5],[3,29.3,18.3,1.26,1.2],
    [2,22,44.1,1.29,.49],[0,26,51,1.43,.37],[1,8.7,49,1.40,2.4],
    [4,-31,30,1.28,1.37],[5,-45,10,1.31,1.8],[5,26,26.8,.82,1.8],
    [4,23.5,4.2,1.12,-.5],[1,15.2,-14.5,1.6,.89],[4,7.9,-41,.83,1.64],
    [0,-29,-17,1.65,1.3],[2,-43,-32,1.4,.4],[1,29,53,1.4,-1.3],
    [1,37,-31,1.56,1.4],[2,13,-8,1.07,-.4],[5,33,-11,.80,1],
  ];
  heroes.forEach(([i,x,z,s,a])=>tree(i,x,z,s,a,true));
  for(let gz=-136;gz<137;gz+=5.8){
    for(let gx=-136;gx<137;gx+=5.8){
      if(rand()<.21) continue;
      const x=gx+(rand()-.5)*5.8;
      const z=gz+(rand()-.5)*5.8;
      const y=height(x,z);
      const region=noise(x*.45,z*.45);
      if(y<waterLine+1.55 || pathAt(x,z).d<2.8 || Math.hypot(x-start.x,z-start.z)<10.3) continue;
      if(Math.hypot(x-cabin.x,z-cabin.z)<8.6 || Math.hypot(x-tower.x,z-tower.z)<7.8) continue;
      if(x>7.5&&x<27&&z>-41&&z<-19) continue;
      if(heroes.some(([,a,b])=>Math.hypot(x-a,z-b)<3.05)) continue;
      if(Math.abs(z-bridge.z)<3.2 && x>bridge.west-2 && x<bridge.east+2) continue;
      if(x>-24 && x<6.4 && z>-56 && z<19) continue;
      if(z>8&&z<36&&Math.abs(x-(z*.343+1.23))<4.2) continue;
      if(x>47 && x<61 && z>-23 && z<-10) continue;
      if(Math.abs(z+48)<7.8 && Math.abs(x-riverX(z))<17) continue;
      if(height(x+1.5,z)>y+1.8 || height(x,z+1.5)>y+1.8) continue;
      const variant = rand() < .087 ? 4+(region>0?1:0) : Math.floor(rand()*4);
      const scale = (.50 + rand()**1.45*.85) * (.93 + smooth(-.3,.55,region)*.26);
      tree(variant,x,z,scale,rand()*tau);
    }
  }

  function boulder(i,x,z,sx,sy,sz,angle,lift=0,solid=true) {
    const y=height(x,z)-sy*.28+lift;
    const tint=white.clone().multiplyScalar(.82+rand()*.36);
    if(clearings.some(site=>Math.hypot(site.x-x,site.z-z)<15)) return;
    place(stones,i,x,y,z,sx,sy,sz,tint,angle);
    if(solid && Math.min(sx,sz)>1.3) obstacles.push(rockCollider(stoneModels[i],{x,y,z,sx,sy,sz,angle}));
  }

  const walls=[
    [-29,-49,12,24,16,.21,1],[-32,-47,11,19,10,.26,2],[-38,-51,14,26,14,.12,3],
    [-44,-50,13,28,15,-.43,4],[-28,-54,8,19,14,.43,2],
    [-23,-50,7,23,9,-.08,1.2],[-41,-45,9,13,10,.23,5],[-42,-37,9,12,13,.44,2],
    [-2,-50,9,23,10,-.27,2],[4,-52,10,29,14,-.38,4],[9,-49,14,19,15,.41,2],
    [2,-45,8,13,10,.07,0],[-1,-48,5,21,7,.2,2],[13,-51,9,12,17,-.27,3],
    [-33,-28,8,13,17,.15,3],[-32,-18,8,12,10,.25,2.5],[-28,-31,5,9,11,-.04,.2],
    [-34,-7,7,12,10,-.45,3.8],[-29,-4,7,8,11,-.39,1.25],
    [29,32,8,12,9,-.18,.05],[32,33,8,9,7,.35,1.3],[27,29,4,5,5,.3,.2],
    [6,33,4,4,5,.41,.8],[5,22,5,7,4,.63,1.6],[6,2,4,6,6,.22,1.1],
    [13,-20,7,8,6,.58,2],[34.3,-29.3,5,5,8,.35,1.6],
    [-21,44,4,3.1,4,1.05,1],[-27,37,5,5,5,.41,1.25],[-25,27,6,5,4,.3,1],
    [-22,-39,5,5,6,.22,1.6],[-12,-57.5,9,17,5,.35,1],
  ];
  walls.forEach(([x,z,a,b,c,r,l],i)=>boulder(i%4,x,z,a,b,c,r,l,!(z< -37 && x<8)));
  for(let i=0;i<335;i++){
    const x=(rand()-.5)*179, z=(rand()-.5)*199;
    const y=height(x,z);
    if(pathAt(x,z).d<1.6 || y<waterLine-.8 || Math.hypot(x-cabin.x,z-cabin.z)<6.5 ||
      Math.hypot(x-tower.x,z-tower.z)<7 || Math.hypot(x-54,z+17)<10) continue;
    const size=.47+rand()**3*3.1;
    boulder(i%4,x,z,size,size*(.47+rand()*.63),size*(.83+rand()*.4),rand()*tau,.08);
  }
  const forestTiles=[];
  for(const {index,points} of trees.values()){
    const [trunk,leaf]=models[index];
    const detailed=[
      instances(scene,trunk,wood,points),
      instances(scene,leaf,needles,points),
    ];
    const outlines=[
      instances(scene,trunk,woodInk,points),
      instances(scene,leaf,needleInk,points),
    ];
    const far=instances(scene,farModels[index],forestDistance,points);
    forestTiles.push({detailed,outlines,far,center:far.boundingSphere.center,radius:far.boundingSphere.radius});
  }
  for(const {index,points} of stones.values()){
    instances(scene,stoneModels[index],rock,points).userData.mimic=true;
    if(points.some(p=>Math.abs(p.x)<75 && p.z>-80 && p.z<82)){
      instances(scene,stoneModels[index],rockInk,points);
    }
  }

  const forestFloor=new T.Group();
  scene.add(forestFloor);
  plantFloor(forestFloor,height,grasses);
  return (t,camera) => {
    for(const material of [wood,needles,woodInk,needleInk,grasses,forestDistance]) material.uniforms.uTime.value=t;
    for(const {detailed,outlines,far,center,radius} of forestTiles){
      const distance=center.distanceTo(camera)-radius*.64;
      const away=Math.max(Math.abs(camera.x),Math.abs(camera.z))>147;
      const near=distance < (away?35:far.visible?57:62);
      far.visible=!near;
      for(const mesh of detailed) mesh.visible=near;
      for(const mesh of outlines) mesh.visible=near && distance<42;
    }
    forestFloor.visible=Math.max(Math.abs(camera.x),Math.abs(camera.z))<170;
  };
}

export function tuft(seed, type) {
  const rand=random(seed);
  const mod=new Geometry();
  const colors=(type===2?['#394d33','#6b7b40','#a8a15b','#bb9b54']:
    ['#38563a','#587341','#8f9b52','#b3ac64']).map(color);
  const fern=type===1;
  for(let i=0;i<(fern?8:9);i++){
    const a=i*tau/(fern?8:9)+(rand()-.5)*.52;
    const dir=v(Math.cos(a),0,Math.sin(a));
    const transverse=v(-dir.z,0,dir.x);
    const wide=(.025+rand()*.045)*(fern?1.4:1);
    const len=.27+rand()*(fern?.82:.62);
    const away=(fern?.84:.40)*len;
    const p0=v(0,-.095,0).addScaledVector(dir,rand()*.18);
    const p1=v(0,len*.63,0).addScaledVector(dir,away*.42);
    const p2=v(0,len*(fern?.51:.99),0).addScaledVector(dir,away);
    const base=colors[0].clone().lerp(colors[1],rand()*.7);
    const light=colors[1].clone().lerp(colors[3],rand()*.64);
    mod.quad(p0.clone().addScaledVector(transverse,-wide*.52),p1.clone().addScaledVector(transverse,-wide*.24),
      p1.clone().addScaledVector(transverse,wide*.24),p0.clone().addScaledVector(transverse,wide*.52),[base,light,base,base]);
    mod.tri(p1.clone().addScaledVector(transverse,-wide*.24),p2,p1.clone().addScaledVector(transverse,wide*.24),light);
    if(fern) for(let j=1;j<=6;j++){
      const t=.10+j*.115;
      const center=t<.51?p0.clone().lerp(p1,t/.51):p1.clone().lerp(p2,(t-.51)/.49);
      for(const side of [-1,1]){
        const end=center.clone().addScaledVector(transverse,side*len*.26*Math.sin(t*Math.PI)).addScaledVector(dir,len*.12);
        const mid=center.clone().lerp(end,.58).add(v(0,.037,0));
        const peg=center.clone().addScaledVector(dir,.068).add(v(0,.045,0));
        mod.tri(center,mid,end,base);
        mod.tri(center,end,peg,light);
      }
    }
    if(type===2 && i%3===0){
      const petal=color(i===0?'#dca44d':'#d19759');
      for(let j=0;j<4;j++){
        const a=j*tau/4+.34;
        const ray=v(Math.cos(a),.2,Math.sin(a));
        const l=p2.clone().addScaledVector(ray,wide*1.85);
        const w=v(-ray.z,0,ray.x).multiplyScalar(.035);
        mod.quad(p2.clone().sub(w),l.clone().sub(w),l.clone().add(w),p2.clone().add(w),petal);
      }
    }
  }
  return mod.make();
}

function plantFloor(scene,height,material) {
  const rand=random(984);
  const models=[tuft(12,0),tuft(56,1),tuft(59,2)];
  const cells=new Map();
  const put=(x,z,index,scale)=>{
    const y=height(x,z);
    if(y<waterLine-.1) return;
    if(Math.hypot(x-cabin.x,z-cabin.z)<4.4 || Math.hypot(x-tower.x,z-tower.z)<2.7) return;
    const key=[index,Math.floor(x/21),Math.floor(z/21)].join('/');
    if(!cells.has(key)) cells.set(key,{index,points:[]});
    const tint=white.clone().multiplyScalar(.69+rand()*.6);
    cells.get(key).points.push({x,y:y-.035,z,sx:scale,sy:scale,sz:scale,tint,angle:rand()*tau});
  };
  for(let z=-67;z<85;z+=1.38){
    for(let x=-70;x<82;x+=1.38){
      if(rand()>.42+.18*noise(x,z)) continue;
      const px=x+(rand()-.5)*1.5, pz=z+(rand()-.5)*1.5;
      const path=pathAt(px,pz);
      if(path.d<path.width*.89 || (px>bridge.west && px<bridge.east && Math.abs(pz-bridge.z)<1.9)) continue;
      const choice=rand();
      const near=Math.hypot(px-start.x,pz-start.z)<18;
      put(px,pz,choice<.11?2:choice<.36?1:0,.38+rand()**1.7*(near?1.27:.95));
    }
  }
  for(let i=0;i<113;i++){
    const z=24+rand()*29, x=12+rand()*13;
    if(pathAt(x,z).d<1.52) continue;
    put(x,z,i%5===0?2:i%3===0?0:1,.49+rand()*.96);
  }
  for(const {index,points} of cells.values()) instances(scene,models[index],material,points).userData.mimic=true;
}

