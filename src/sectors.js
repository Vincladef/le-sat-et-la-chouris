import * as T from 'three';
import { Geometry, addMesh, clamp, color, mix, noise, random, smooth, tau, v } from './geometry.js';
import { inkMaterial, waterMaterial } from './materials.js';
import { biomeAt, canopyShade, coreEdge, lakes, regionalHeight, regionalRiver, roadNear, sectorSize, wetAt, worldEdge } from './regions.js';
import { regionalFlora } from './regional-flora.js';

const fineStep=4;
const gridCount=sectorSize/fineStep;
const tones={
  forest:['#43664c','#7e9958','#b0aa66'],
  ridge:['#69675c','#878774','#b6a48a'],
  meadow:['#708446','#a3ac5d','#ccb774'],
  ochre:['#596d48','#9c9454','#bd8754'],
  swamp:['#425e46','#64794d','#aba464'],
  lake:['#52735a','#829560','#ac9b68'],
};
const palette=Object.fromEntries(Object.entries(tones).map(([k,arr])=>[k,arr.map(color)]));
const loam=color('#cba276'), deepSoil=color('#99654a'), rockGray=color('#817567'), wetSand=color('#8f8061');
const caveFloor=color('#544d45');

function earthColor(x,z,y,step) {
  const biome=biomeAt(x,z,y);
  const [base,mid,high]=palette[biome];
  const waves=noise(x*.41,z*.39)*.48+.51;
  const patches=noise(x*.116+9,z*.123+21)*.50+.49;
  const shade=base.clone().lerp(mid,waves).lerp(high,smooth(.45,.94,patches)*.54);
  const altitude=regionalHeight(x+step,z+step*.52);
  const slope=Math.abs(y-altitude)/step;
  const route=roadNear(x,z);
  const wet=wetAt(x,z);
  const shoreline=Number.isFinite(wet);
  const path=(1-smooth(2.4,6.6,route.distance+noise(x*1.1,z)*.72))*(shoreline?smooth(wet-.2,wet+2.7,y):1);
  return shade.lerp(rockGray,smooth(.46,1.58,slope)*.92)
    .lerp(wetSand,shoreline?(1-smooth(wet-.9,wet+3.1,y))*.79:0)
    .lerp(deepSoil.clone().lerp(loam,.56+.42*waves),path*.96)
    .lerp(caveFloor,canopyShade(x,z)*(.84+.15*waves));
}

function terrainTile(gx,gz,lod) {
  const step=[fineStep,8,15,15][lod];
  const n=sectorSize/step, stride=n+1;
  const ox=gx*sectorSize, oz=gz*sectorSize;
  const vertices=[], colors=[];
  const samples=new Float32Array(stride*stride);
  const rand=random((gx+339)*44903+(gz+187)*8407);
  for(let j=0;j<=n;j++) for(let i=0;i<=n;i++){
    const x=ox+i*step,z=oz+j*step;
    const y=regionalHeight(x,z);
    samples[j*stride+i]=y;
    vertices.push(v(x,y,z));
    colors.push(earthColor(x,z,y,step));
  }
  const geo=new Geometry();
  function face(a,b,c){
    const shift=.948+rand()*.12;
    geo.tri(vertices[a],vertices[b],vertices[c],[a,b,c].map(k=>colors[k].clone().multiplyScalar(shift)));
  }
  for(let j=0;j<n;j++) for(let i=0;i<n;i++){
    const a=j*stride+i, b=a+1,c=a+stride,d=c+1;
    if((i+j)%2){face(a,c,d);face(a,d,b);}
    else {face(a,c,b);face(b,c,d);}
  }
  function skirt(a,b) {
    const p=vertices[a], q=vertices[b];
    const down=v(0,-(lod===0?10:21),0);
    const shade=colors[a].clone().lerp(colors[b],.5).multiplyScalar(.82);
    geo.quad(q,p,p.clone().add(down),q.clone().add(down),shade);
  }
  for(let i=0;i<n;i++){
    skirt(i+1,i);
    skirt(n*stride+i,n*stride+i+1);
    skirt(i*stride,(i+1)*stride);
    skirt((i+1)*stride+n,i*stride+n);
  }
  return { geometry:geo.make(), samples:lod===0?samples:null };
}

export function largeWorld(scene,localTerrain,obstacles) {
  const tiles=new Map();
  const terrain=inkMaterial();
  const distantTerrain=inkMaterial({kind:4});
  const flora=regionalFlora();
  let requests=[], lastX=Infinity,lastZ=Infinity;

  function height(x,z) {
    if(Math.max(Math.abs(x),Math.abs(z))<=coreEdge) return localTerrain.height(x,z);
    const gx=Math.floor(x/sectorSize), gz=Math.floor(z/sectorSize);
    const samples=tiles.get(gx+','+gz)?.samples;
    const ix=(x-gx*sectorSize)/fineStep, iz=(z-gz*sectorSize)/fineStep;
    const i=clamp(Math.floor(ix),0,gridCount-1), j=clamp(Math.floor(iz),0,gridCount-1);
    const t=ix-i, s=iz-j, stride=gridCount+1;
    const a=j*stride+i;
    let h,b,c,d;
    if(samples) {
      h=samples[a];b=samples[a+1];c=samples[a+stride];d=samples[a+stride+1];
    } else {
      const px=gx*sectorSize+i*fineStep,pz=gz*sectorSize+j*fineStep;
      h=regionalHeight(px,pz);
      b=regionalHeight(px+fineStep,pz);
      c=regionalHeight(px,pz+fineStep);
      d=regionalHeight(px+fineStep,pz+fineStep);
    }
    if((i+j)%2) return t>s?h+(b-h)*t+(d-b)*s:h+(d-c)*t+(c-h)*s;
    return t+s<1?h+(b-h)*t+(c-h)*s:d+(c-d)*(1-t)+(b-d)*(1-s);
  }

  function retire(tile) {
    scene.remove(tile.group);
    tile.geometry.dispose();
    for(const instanced of tile.instances) instanced.dispose();
    for(const collision of tile.solids) obstacles.remove(collision);
  }

  function install({x,z,lod}) {
    const key=x+','+z;
    const old=tiles.get(key);
    if(old?.lod===lod) return;
    if(old) retire(old);
    const group=new T.Group();
    group.name='Secteur '+key;
    const tile=terrainTile(x,z,lod);
    const entry={...tile,group,lod,instances:[],solids:[]};
    tiles.set(key,entry);
    addMesh(group,tile.geometry,lod>=2?distantTerrain:terrain);
    if(lod<3) entry.solids=flora.generate(group,x,z,lod,height,entry.instances);
    for(const collision of entry.solids) obstacles.push(collision);
    scene.add(group);
  }

  function schedule(x,z,yaw,force=false) {
    if(!force && Math.hypot(lastX-x,lastZ-z)<29) return;
    lastX=x;lastZ=z;
    const active=new Set(), wanted=[];
    const fx=-Math.sin(yaw),fz=-Math.cos(yaw);
    for(let gx=-13;gx<13;gx++) for(let gz=-13;gz<13;gz++){
      if(gx>=-1&&gx<1&&gz>=-1&&gz<1) continue;
      const dx=(gx+.5)*sectorSize-x,dz=(gz+.5)*sectorSize-z;
      const distance=Math.hypot(dx,dz);
      if(distance>850) continue;
      const key=gx+','+gz;
      const existing=tiles.get(key);
      const walkingHere=Math.floor(x/sectorSize)===gx&&Math.floor(z/sectorSize)===gz;
      const lod=walkingHere||distance<(existing?.lod===0?132:115)?0:
        distance<(existing?.lod===1?260:241)?1:distance<640?2:3;
      if(distance>783&&!existing) continue;
      active.add(key);
      if(existing?.lod===lod) continue;
      const front=(fx*dx+fz*dz)/Math.max(distance,1);
      const priority=lod===0?distance-260:distance+(front<.24?138:0);
      wanted.push({x:gx,z:gz,lod,priority});
    }
    for(const [key,tile] of tiles) if(!active.has(key)) {
      retire(tile);
      tiles.delete(key);
    }
    wanted.sort((a,b)=>a.priority-b.priority);
    requests=wanted;
  }

  function arrive(x,z,yaw) {
    schedule(x,z,yaw,true);
    const wanted=requests.splice(0,7);
    for(const request of wanted) install(request);
  }

  return { height, arrive, animate(time,camera,yaw) {
    schedule(camera.x,camera.z,yaw);
    const begin=performance.now();
    for(let i=0;i<3 && requests.length && (i===0||performance.now()-begin<2.8);i++) install(requests.shift());
    terrain.uniforms.uTime.value=time;
    flora.animate(time);
  }};
}

export function regionalWater(scene) {
  const lakeMaterial=waterMaterial();
  const marshWater=waterMaterial(false,.82);
  lakeMaterial.uniforms.uSource.value=-4000;
  marshWater.uniforms.uSource.value=-4000;
  const tint={
    lake:color('#457c85'),
    swamp:color('#52736a'),
    sand:color('#778f74'),
    foam:color('#90bdad'),
  };
  for(let z=120;z<worldEdge+32;z+=60){
    const batch=new Geometry();
    for(let p=z;p<z+60;p+=3){
      const a=regionalRiver(p), b=regionalRiver(p+3);
      if(!a||!b) continue;
      for(let j=0;j<5;j++){
        const side=j/5*2-1, next=(j+1)/5*2-1;
        const edge=x=>Math.abs(x)*.29;
        const shade=[side,side,next,next].map(x=>tint.lake.clone().lerp(tint.sand,edge(x))
          .lerp(tint.swamp,smooth(424,760,p)*.55));
        batch.quad(v(a.x+side*(a.width+16),a.y,p),v(b.x+side*(b.width+16),b.y,p+3),
          v(b.x+next*(b.width+16),b.y,p+3),v(a.x+next*(a.width+16),a.y,p),shade);
      }
    }
    addMesh(scene,batch.make(),lakeMaterial);
  }
  for(const lake of lakes){
    const water=new Geometry(), seed=random(Math.abs(lake.x*27));
    for(let j=0;j<48;j++){
      const a=j*tau/48,b=(j+1)*tau/48;
      const p=(angle,r)=>v(lake.x+Math.cos(angle)*r*lake.rx,lake.y,lake.z+Math.sin(angle)*r*lake.rz);
      const center=tint[lake.style].clone().multiplyScalar(.94+seed()*.11);
      const bank=center.clone().lerp(tint.sand,.34);
      water.tri(p(0,0),p(b,.63),p(a,.63),center);
      water.quad(p(a,.63),p(b,.63),p(b,1.22),p(a,1.22),[center,center,bank,bank]);
    }
    addMesh(scene,water.make(),lake.style==='swamp'?marshWater:lakeMaterial);
  }
  return time=>{
    lakeMaterial.uniforms.uTime.value=time;
    marshWater.uniforms.uTime.value=time;
  };
}

