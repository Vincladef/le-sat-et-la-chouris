import * as T from 'three';
import { Geometry, color, random, tau, v } from './geometry.js';
import { inkMaterial } from './materials.js';
import { wetAt, worldEdge } from './regions.js';

const timber=inkMaterial({kind:1});
const outline=inkMaterial({outline:.035});

export function networkArt(at,item,tint,movement){
  const node=new T.Group();
  const rand=random((at.x*71+at.z*149)>>>0), model=new Geometry();
  const wood=color('#74604a'), dyed=color(tint), wires=[];
  const point=(angle,d)=>{
    const x=at.x+Math.cos(angle)*d,z=at.z+Math.sin(angle)*d;
    if(Math.max(Math.abs(x),Math.abs(z))>worldEdge||wetAt(x,z)>movement.surface(x,z,at.y+5)) return null;
    return v(x,movement.surface(x,z,at.y+5),z);
  };
  if(item.effect==='watch'){
    const bottom=v(at.x,at.y-.18,at.z);
    model.beam(bottom,bottom.clone().add(v(0,3.8,0)),.19,.18,wood);
    model.beam(bottom.clone().add(v(-.76,3.15,0)),bottom.clone().add(v(.76,3.15,0)),.08,.09,dyed);
    model.beam(bottom.clone().add(v(0,3.5,-.60)),bottom.clone().add(v(0,3.5,.60)),.06,.08,dyed);
  }
  const arms=item.effect==='net'?7:9;
  for(let i=0;i<arms;i++){
    const angle=(i+.18*rand())*tau/arms;
    let tail=null;
    for(let j=0;j<5;j++){
      const d=j===0?2.3:j===1?10:17+(j-2.0)*item.radius*.21;
      const base=point(angle,d);
      if(!base){tail=null;continue;}
      const tip=base.clone().add(v(.14,item.effect==='watch'?.91:item.effect==='net'?.73:.35,-.10));
      model.beam(base.clone().add(v(0,-.18,0)),tip,.11,.13,wood,.64);
      model.beam(tip.clone().add(v(-.14,-.12,0)),tip.clone().add(v(.14,.02,0)),.027,.049,dyed);
      if(item.effect==='slow'){
        for(const sign of [-1,1]) model.beam(base,base.clone().add(v(Math.cos(angle)*1.12*sign,.20,Math.sin(angle)*1.12*sign)),.085,.095,wood,.12);
      }
      if(tail&&base.distanceTo(tail)<35){
        const mid=tail.clone().lerp(tip,.5).add(v(0,-.21,0));
        wires.push(tail.x,tail.y,tail.z,mid.x,mid.y,mid.z,mid.x,mid.y,mid.z,tip.x,tip.y,tip.z);
      }
      tail=tip;
    }
  }
  const geometry=model.make(), strands=new T.BufferGeometry();
  strands.setAttribute('position',new T.Float32BufferAttribute(wires,3));
  const line=new T.LineBasicMaterial({color:item.effect==='net'?'#9d8760':'#485e46'});
  node.add(new T.Mesh(geometry,timber),new T.Mesh(geometry,outline),new T.LineSegments(strands,line));
  return {node,dispose(){geometry.dispose();strands.dispose();line.dispose();}};
}
