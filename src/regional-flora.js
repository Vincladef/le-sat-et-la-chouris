import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Geometry, color, noise, random, smooth, tau, v } from './geometry.js';
import { inkMaterial } from './materials.js';
import { branch, instances, makeBirch, makeFir, stone, tuft } from './nature.js';
import { biomeAt, canopyShade, coreEdge, regionalHeight, roadNear, sectorSize, sites, wetAt } from './regions.js';
import { rockCollider } from './rock-collision.js';

const pigments={
  forest: ['#edf7e2','#d9efda','#f5e7bb'],
  ridge: ['#dae4dc','#e5e3d4','#ffebbd'],
  meadow: ['#fcdfac','#f9e3bc','#e7e7bf'],
  ochre: ['#ffbd87','#fbd894','#efa979'],
  swamp: ['#cedcaa','#d6daad','#eddead'],
  lake: ['#caf1e8','#d9ebcb','#f4e3ba'],
};
const tintSets=Object.fromEntries(Object.entries(pigments).map(([k,arr])=>[k,arr.map(color)]));
const scatterSeed=(x,z)=>Math.imul(x+711,982451653)^Math.imul(z+821,15485863);

export function regionalFlora(collisionOnly=false) {
  const materials=collisionOnly?{}:{
    bark:inkMaterial({kind:1,wind:.017}),
    leaf:inkMaterial({kind:2,wind:.034}),
    distant:inkMaterial({kind:4,wind:.024}),
    silhouette:inkMaterial({kind:4,twoSided:true}),
    brush:inkMaterial({kind:4,wind:.16,twoSided:true}),
    rock:inkMaterial({kind:3}),
    treeLine:inkMaterial({outline:.042,wind:.034}),
    rockLine:inkMaterial({outline:.054}),
  };
  const full=collisionOnly?[]:[...Array.from({length:4},(_,i)=>makeFir(51+i*39,i)),makeBirch(61,0),makeBirch(99,1)];
  const moderate=collisionOnly?[]:[0,1,2,3].map(i=>mergeGeometries(makeFir(51+i*39,i,false)));
  const far=collisionOnly?[]:[forestSilhouette(false),forestSilhouette(true)];
  if(!collisionOnly){const aspen=aspenSketch();moderate.push(aspen,aspen);}
  const rocks=[stone(217,0),stone(415,1),stone(57,0),stone(78,1)];
  const plants=collisionOnly?[]:[tuft(12,0),tuft(56,1),tuft(59,2),reeds(),tuft(442,1)];

  function generate(group, gx,gz,lod,height,dispose) {
    const rand=random(scatterSeed(gx,gz));
    const treeSets=new Map(), rockSets=new Map(), leafSets=new Map();
    const solids=[];
    const ox=gx*sectorSize, oz=gz*sectorSize;
    const queue=(set,index,p)=>{
      if(collisionOnly) return;
      if(!set.has(index)) set.set(index,[]);
      set.get(index).push(p);
    };
    const nearbySites=sites.filter(site=>Math.abs(site.x-ox-sectorSize/2)<sectorSize/2+125
      && Math.abs(site.z-oz-sectorSize/2)<sectorSize/2+125);
    const nearbyViews=sites.filter(({view:[x,z]})=>Math.abs(x-ox-sectorSize/2)<sectorSize/2+26
      && Math.abs(z-oz-sectorSize/2)<sectorSize/2+26);
    const protectedSite=(x,z)=>nearbySites.some(site=>{
      if(site.id==='cimes') return x>site.x-37&&x<site.x+64&&z>site.z-17&&z<site.z+52;
      if(site.id==='veilleurs') return Math.hypot(site.x-x,site.z-z)<35||Math.abs(x-site.x)<9&&z>=site.z&&z<site.z+78;
      if(site.id==='lisiere') return Math.hypot(site.x-x,site.z-z)<34||Math.abs(x-(site.x-6))<9&&z>site.z-8&&z<site.z+54;
      const radius={tunnel:45,marais:30,hameau:62,abbaye:53,moulin:35,
        cercle:50,clairiere:45,col:27,craie:26,roux:24,frontiere:34,aulnes:32,lac:23}[site.id] ?? 18;
      return Math.hypot(site.x-x,site.z-z)<radius;
    });
    const vista=(x,z)=>nearbyViews.some(({view:[a,b,yaw]})=>{
      const dx=x-a,dz=z-b;
      if(Math.abs(dx)>25||Math.abs(dz)>25) return false;
      const front=dx*(-Math.sin(yaw))+dz*(-Math.cos(yaw));
      const offset=dx*Math.cos(yaw)-dz*Math.sin(yaw);
      return front>-4&&front<24&&Math.abs(offset)<5.4+Math.max(0,front)*.17;
    });

    for(let i=0;i<144;i++){
      const x=ox+(i%12+.12+rand()*.77)*10;
      const z=oz+(Math.floor(i/12)+.12+rand()*.77)*10;
      const roll=rand(), diversity=rand(), variation=rand(), spin=rand()*tau;
      const belt=Math.max(Math.abs(x),Math.abs(z));
      if(belt<coreEdge+6) continue;
      const y=regionalHeight(x,z);
      const biome=biomeAt(x,z,y);
      const crowd=.70+.21*noise(x*.33,z*.31)+.16*noise(x*.085,z*.095);
      const thinning={forest:0,ochre:-.025,ridge:.25,meadow:.47,swamp:.27,lake:.22}[biome];
      if(roll>crowd-thinning||y<wetAt(x,z)+1.62||roadNear(x,z).distance<5.7||protectedSite(x,z)||vista(x,z)) continue;
      const deciduous=biome==='ochre'?diversity<.71:biome==='swamp'||biome==='meadow'?diversity<.42:diversity<.125;
      const model=deciduous?4+(roll>.33?1:0):Math.floor(variation*4);
      const scale=(.65+variation**1.5*1.52)*(deciduous?1.13:1)*
        (biome==='swamp'?.79:biome==='ridge'?.85:1);
      const size=scale*(.86+diversity*.27);
      const tint=tintSets[biome][i%3].clone().multiplyScalar(.82+roll*.37);
      const drawY=lod===0?height(x,z):y;
      const drawnModel=lod===0 && (i%4!==0 && variation<.83)?model+6:model;
      queue(treeSets,lod>1?Number(deciduous):drawnModel,{x,y:drawY-.17,z,sx:size,sy:scale,sz:size,tint,angle:spin});
      if(lod===0) solids.push({x,z,r:size*(deciduous?.47:.36),bottom:drawY-.32,top:drawY+scale*12.7,tree:true});
    }

    if(lod<2) for(let i=0;i<(lod===0?142:58);i++){
      const x=ox+rand()*sectorSize,z=oz+rand()*sectorSize;
      const amount=rand(), shape=rand(), angle=rand()*tau, choice=rand();
      const raw=regionalHeight(x,z), wet=wetAt(x,z), route=roadNear(x,z);
      if(Math.max(Math.abs(x),Math.abs(z))<coreEdge+3 || route.distance<4.2 || protectedSite(x,z)) continue;
      const biome=biomeAt(x,z,raw);
      if(raw<wet-.42) continue;
      if(amount>(biome==='ridge'?.26:biome==='meadow'?.67:.56)) continue;
      const y=lod===0?height(x,z):raw;
      const rocky=biome==='ridge'?choice<.76:choice<.16;
      if(rocky) {
        const size=.61+shape**2*(biome==='ridge'?6.4:3.85);
        const rise=size*(.81+amount*.85), drawY=y-rise*.26, form=i%rocks.length;
        const tint=tintSets[biome][i%3];
        const point={x,y:drawY,z,sx:size,sy:rise,sz:size*(.71+amount),tint,angle};
        queue(rockSets,form,point);
        if(lod===0&&size>1.45) solids.push(rockCollider(rocks[form],point));
      } else {
        const form=biome==='swamp'||raw<wet+3.1?3:(choice<.48?1:choice<.57?4:choice<.70?0:2);
        const s=.68+shape*(biome==='meadow'?1.9:1.55);
        queue(leafSets,form,{x,y:y-.035,z,sx:s,sy:s,sz:s,tint:tintSets[biome][i%3],angle});
      }
    }

    if(collisionOnly) return solids;
    if(lod===0) for(let i=0;i<670;i++){
      const x=ox+rand()*sectorSize,z=oz+rand()*sectorSize;
      const pick=rand(), amount=rand(), angle=rand()*tau;
      const roadDistance=roadNear(x,z).distance;
      if(Math.max(Math.abs(x),Math.abs(z))<coreEdge+4 || roadDistance<3.6) continue;
      const y=height(x,z), wet=wetAt(x,z);
      if(y<wet-.42 || canopyShade(x,z)>.29 || protectedSite(x,z) && pick<.43) continue;
      const biome=biomeAt(x,z,y);
      if(pick>.61+.22*noise(x*.38,z*.39) || (biome==='ridge'&&pick>.29)) continue;
      const form=(biome==='swamp'||y<wet+2.7)&&pick>.16?3:(i%7===0?2:i%3===0?1:0);
      const thicket=noise(x*.068,z*.068)>.23 && roadDistance>6.2;
      const size=.56+amount*(form===3?1.86:thicket?2.10:1.14);
      queue(leafSets,form,{x,y:y-.055,z,sx:size,sy:size,sz:size,tint:tintSets[biome][i%3],angle});
    }

    const place=(geometry,material,points)=>dispose.push(instances(group,geometry,material,points));
    for(const [index,points] of treeSets){
      if(lod===0&&index<6){
        place(full[index][0],materials.bark,points);
        place(full[index][1],materials.leaf,points);
        place(full[index][1],materials.treeLine,points);
      } else if(lod===0){
        const model=moderate[index-6];
        place(model,materials.leaf,points);
      } else place((lod===1?moderate:far)[index],lod===1?materials.distant:materials.silhouette,points);
    }
    for(const [index,points] of rockSets){
      place(rocks[index],materials.rock,points);
      if(lod===0) place(rocks[index],materials.rockLine,points);
    }
    for(const [index,points] of leafSets) place(plants[index],materials.brush,points);
    return solids;
  }

  return {generate, animate(time){
    for(const material of Object.values(materials)) material.uniforms.uTime.value=time;
  }};
}

function forestSilhouette(deciduous) {
  const model=new Geometry();
  const pigments=(deciduous?['#aa774e','#b68e59','#c4a265']:['#52765b','#647f57','#729163']).map(color);
  const wood=color('#765c49');
  for(let j=0;j<3;j++){
    const angle=j*Math.PI/3+.39;
    const p=(u,y)=>v(u*Math.cos(angle),y,u*Math.sin(angle));
    model.quad(p(-.27,-.32),p(.27,-.32),p(.13,7),p(-.11,7),wood);
    if(deciduous){
      for(let i=0;i<3;i++){
        const x=i===0?-1.42:i===1?0:1.55, y=i===1?8.23:6.62;
        const a=p(x-1.6,y-.87), b=p(x-.81,y+1.11), c=p(x+.94,y+1.34), d=p(x+1.48,y-.53);
        model.quad(a,b,c,d,pigments[(i+j)%3]);
      }
    } else for(let i=0;i<4;i++){
      const y=3.20+i*1.86, width=2.64-i*.49;
      const peak=p(.23+i*.02,y+3.32),crest=p(-.35,y+.13);
      model.tri(p(-width,y-.23),peak,crest,pigments[(i+j)%3]);
      model.tri(crest,peak,p(width*.93,y-.48),pigments[(i+j+1)%3]);
    }
  }
  return model.make();
}

function aspenSketch(){
  const model=new Geometry(), rand=random(131);
  const wood=color('#866142');
  branch(model,[v(0,-.23,0),v(.19,3.8,.04),v(.31,8.4,.15)],[.30,.19,.04],rand,wood,5);
  for(let j=0;j<5;j++){
    const a=rand()*tau, spread=.6+rand()*2.13;
    const crown=v(Math.cos(a)*spread,5.6+rand()*3.05,Math.sin(a)*spread);
    const tone=color('#c48955').lerp(color('#a3753e'),rand()*.88);
    branch(model,[v(.17,4.2,0),crown],[.108,.02],rand,wood,4);
    const rings=[[-1.28,.39],[-.3,1.9],[.51,1.44],[1.3,.22]].map(([dy,r])=>
      Array.from({length:6},(_,i)=>{
        const a=i*tau/6+j;
        return crown.clone().add(v(Math.cos(a)*r*(.7+rand()*.68),dy+(rand()-.5)*.44,Math.sin(a)*r));
      }));
    model.profile(rings,(i,k)=>tone.clone().multiplyScalar(.71+i*.19+(k%3)*.07));
  }
  return model.make();
}

export function reeds() {
  const model=new Geometry(), rand=random(114);
  const bases=['#495d38','#5f7640','#7e8847','#a1a45a'].map(color);
  const seeds=['#7b5836','#a2824b','#c4a471'].map(color);
  for(let i=0;i<14;i++){
    const x=(rand()-.5)*.61,z=(rand()-.5)*.53;
    const h=.55+rand()*.77;
    const lean=rand()*.36-.18;
    const foot=v(x,-.06,z), shoulder=v(x+lean*.53,h*.53,z+.04), tip=v(x+lean,h,z+.13);
    const a=v(.024,0,0), b=v(.014,0,0);
    model.quad(foot.clone().sub(a),foot.clone().add(a),shoulder.clone().add(b),shoulder.clone().sub(b),bases[i%4]);
    model.tri(shoulder.clone().sub(b),shoulder.clone().add(b),tip,bases[(i+2)%4]);
    if(i%3===0) model.beam(tip.clone().add(v(0,-.05,0)),tip.clone().add(v(lean*.22,.19,.04)),.052,.049,seeds[i%3],.65);
    const fork=shoulder.clone().add(v(.23+.16*rand(),.21,.16));
    model.tri(shoulder,shoulder.clone().add(v(0,.085,0)),fork,bases[(i+1)%4]);
  }
  return model.make();
}

