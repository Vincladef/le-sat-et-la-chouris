import * as T from 'three';
import { inkMaterial } from './materials.js';
import { stone, tuft } from './nature.js';
import { lootModels } from './loot-models.js';
import { clamp } from './geometry.js';

const materials=inkMaterial({kind:1});
let scenery;
function disguiseAssets(){
  return scenery??={stone:stone(73,1),tuft:tuft(85,1),loot:lootModels()};
}

export function camouflage(form){
  const assets=disguiseAssets();
  if(form==='chest') return assets.loot.chest().root;
  const mesh=new T.Mesh(form==='stone'?assets.stone:assets.tuft,materials);
  mesh.scale.setScalar(form==='stone'?1.6:2);
  if(form==='stone') mesh.position.y=.49;
  const node=new T.Group();
  node.add(mesh);
  return node;
}

export function powerEffects(scene){
  const ripples=[], circle=new T.RingGeometry(.87,1,48), sparks=new T.BufferGeometry();
  sparks.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:72},(_,i)=>{
    const a=Math.floor(i/3)*2.399963;
    return i%3===0?Math.cos(a):i%3===1?.06+(Math.floor(i/3)%7)*.12:Math.sin(a);
  }),3));
  function ring(at,tint,{upright=false,persistent=false}={}){
    const material=new T.MeshBasicMaterial({color:tint,transparent:true,opacity:.8,side:T.DoubleSide,depthWrite:false});
    const halo=new T.Mesh(circle,material);
    const particles=new T.Points(sparks,new T.PointsMaterial({color:tint,size:.18,transparent:true,depthWrite:false}));
    halo.rotation.x=upright?0:-Math.PI/2;
    const node=new T.Group();
    node.position.set(at.x,at.y+(upright?1.38:.18),at.z);
    node.add(halo,particles);scene.add(node);
    return {
      node,
      paint(scale,opacity,now){
        halo.scale.setScalar(scale);
        particles.scale.setScalar(scale);
        particles.rotation.y=now*.8;
        particles.material.opacity=material.opacity=opacity;
        if(persistent) halo.rotation.z=now*.3;
      },
      remove(){scene.remove(node);material.dispose();particles.material.dispose();},
    };
  }
  return {
    ring,
    pulse(at,tint,now,radius=5,duration=.72){
      const art=ring(at,tint);
      art.paint(.4,.8,now);
      ripples.push({art,now,radius,duration});
    },
    step(now){
      for(let i=ripples.length-1;i>=0;i--){
        const {art,now:start,radius,duration}=ripples[i],t=clamp((now-start)/duration,0,1);
        art.paint(.4+radius*(1-(1-t)**2),.8*(1-t),now);
        if(t===1){art.remove();ripples.splice(i,1);}
      }
    },
    reset(){for(const {art} of ripples) art.remove();ripples.length=0;},
  };
}

