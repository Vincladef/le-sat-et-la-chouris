import * as T from 'three';
import { sites } from './regions.js';
import { flightPoint, relayAnchor, territoryTuning } from './territory-rules.js';

const ink=new T.LineBasicMaterial({color:'#292720'});
const brown=new T.MeshBasicMaterial({color:'#947252'});
const rail=new T.MeshBasicMaterial({color:'#3e342a'});
const paper=[ '#fff0c2','#c9ad70','#e9d59b','#9e8054'].map(color=>new T.MeshBasicMaterial({color,side:T.DoubleSide}));

function plane(){
  const root=new T.Group();
  const vertices=[[0,.22,-3.3],[-3.6,.02,2.1],[-.22,.13,1.19],[0,-.8,1.8],[.22,.13,1.19],[3.6,.02,2.1],[0,.43,1.9]];
  const panels=[[0,1,2],[0,2,3],[0,4,5],[0,3,4],[0,2,6],[0,6,4]];
  panels.forEach((face,i)=>{
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(face.flatMap(index=>vertices[index]),3));
    root.add(new T.Mesh(geometry,paper[i%paper.length]));
  });
  const edges=[[0,1],[1,2],[2,6],[6,4],[4,5],[5,0],[0,3],[3,4],[2,3]];
  const outlines=new T.BufferGeometry();
  outlines.setAttribute('position',new T.Float32BufferAttribute(edges.flatMap(ab=>ab.flatMap(i=>vertices[i])),3));
  root.add(new T.LineSegments(outlines,ink));
  const hatches=[];
  for(let i=0;i<8;i++){
    const x=-1.85+i*.16,z=1.69-i*.19;
    hatches.push(x,.14,z,x+.45,.15,z+.14);
  }
  const folds=new T.BufferGeometry();
  folds.setAttribute('position',new T.Float32BufferAttribute(hatches,3));
  root.add(new T.LineSegments(folds,new T.LineBasicMaterial({color:'#9c7749'})));
  return root;
}

export function relayWorld(scene){
  const platform=new T.BoxGeometry(7,.5,5), beam=new T.BoxGeometry(.21,1.2,5.15);
  const boards=new T.EdgesGeometry(platform);
  const relays=sites.map(site=>{
    const at=relayAnchor(site), root=new T.Group();
    root.position.set(at.x,at.y+.38,at.z);
    root.rotation.y=at.yaw;
    root.add(new T.Mesh(platform,brown),new T.LineSegments(boards,ink));
    for(const x of [-3.35,3.35]){const edge=new T.Mesh(beam,rail);edge.position.set(x,.51,0);root.add(edge);}
    const model=plane();model.scale.setScalar(.66);model.position.set(0,.92,0);root.add(model);
    scene.add(root);
    return {id:site.id,...at,root,model};
  });
  const flightMeshes=[plane(),plane()];
  for(const mesh of flightMeshes){mesh.visible=false;scene.add(mesh);}
  return {
    near(player,clear){
      return relays.find(relay=>Math.hypot(relay.x-player.x,relay.z-player.z)<=territoryTuning.relayReach&&
        Math.abs(relay.y-player.y)<3&&clear(relay.x,relay.y+1,relay.z))??null;
    },
    animate(view,flights,now){
      for(const relay of relays) relay.root.visible=Math.hypot(view.x-relay.x,view.z-relay.z)<470;
      for(let slot=0;slot<2;slot++){
        const mesh=flightMeshes[slot],flight=flights.get(slot);
        mesh.visible=flight?.status==='flying'&&flight.arrive+1000>now;
        if(!mesh.visible) continue;
        const at=flightPoint(flight,now);
        mesh.position.set(at.x,at.y+.65,at.z);
        mesh.rotation.set(at.pitch,at.yaw,at.roll,'YXZ');
      }
    },
  };
}
