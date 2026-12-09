import { soundPerception } from './sound-rules.js';
import { byId } from './catalog.js';
import * as T from 'three';
import { clamp } from './geometry.js';
import { placeNear, wetAt, worldEdge } from './regions.js';

export const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const ink=new T.MeshBasicMaterial({color:'#222720',side:T.BackSide});
const coat=new T.MeshBasicMaterial({color:'#a47d55',vertexColors:true});
const coats=new Map();
const wool=new T.MeshBasicMaterial({color:'#626344',vertexColors:true});
const face=new T.MeshBasicMaterial({color:'#dbad79',vertexColors:true});
const amber=new T.MeshBasicMaterial({color:'#ed9255',vertexColors:true});
const highlightMaterials=Array.from({length:10},(_,i)=>new T.MeshBasicMaterial({
  color:'#ffedaf',side:T.BackSide,transparent:true,opacity:(i+1)/10,depthWrite:false,
}));
const friendlyHighlights=highlightMaterials.map(material=>{
  const friendly=material.clone();friendly.color.set('#9adae9');return friendly;
});
const pebble=new T.IcosahedronGeometry(1,0);
const coatGeo=new T.CylinderGeometry(.31,.22,.59,6).toNonIndexed();
for(const geometry of [pebble,coatGeo]){
  const normal=geometry.attributes.normal;
  const colors=[];
  for(let i=0;i<normal.count;i++){
    const light=clamp(.65+.4*(normal.getY(i)*.65-normal.getZ(i)*.38-normal.getX(i)*.34),.41,1);
    colors.push(light,light,light);
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
}

function part(geometry,material,x,y,z,sx,sy,sz){
  const mesh=new T.Mesh(geometry,material);
  mesh.position.set(x,y,z);
  mesh.scale.set(sx,sy,sz);
  const edge=new T.Mesh(geometry,ink);
  edge.scale.setScalar(1.075);
  mesh.add(edge);
  return mesh;
}

export function scoutFigure(tint){
  if(tint&&!coats.has(tint)){
    const material=coat.clone();material.color.set(tint);coats.set(tint,material);
  }
  const jacketInk=coats.get(tint)??coat;
  const root=new T.Group();
  const jacket=part(coatGeo,jacketInk,0,1.08,0,1,1,.69);
  const hood=part(pebble,wool,0,1.61,.01,.255,.28,.24);
  const muzzle=part(pebble,face,0,1.53,.20,.14,.12,.10);
  const pack=part(pebble,wool,0,1.13,-.19,.25,.31,.16);
  const boots=[-.14,.14].map(x=>part(pebble,wool,x,.35,.01,.114,.34,.14));
  const arms=[-.28,.28].map(x=>part(pebble,jacketInk,x,.98,.01,.10,.29,.12));
  const parts=[jacket,hood,muzzle,pack,...boots,...arms];
  root.add(...parts);
  let contours, inkLevel=0, friendlyInk=false;
  function highlight(amount,friendly=false){
    const level=Math.round(clamp(amount,0,1)*highlightMaterials.length);
    if(level===inkLevel&&(!level||friendly===friendlyInk)) return;
    const palette=friendly?friendlyHighlights:highlightMaterials;
    if(level&&!contours){
      contours=parts.map(part=>{
        const outline=new T.Mesh(part.geometry,palette[level-1]);
        outline.scale.setScalar(1.23);
        part.add(outline);
        return outline;
      });
    }
    for(const outline of contours){
      outline.visible=level>0;
      if(level) outline.material=palette[level-1];
    }
    inkLevel=level;friendlyInk=friendly;
  }
  return {root,highlight,pose(yaw,pace,time,thermal){
    root.rotation.y=yaw;
    for(let i=0;i<2;i++){
      const swing=Math.sin(time*8+i*Math.PI)*pace;
      boots[i].rotation.x=swing;
      arms[i].rotation.x=-swing*.72;
    }
    for(const [mesh,material] of [[jacket,jacketInk],[hood,wool],[muzzle,face],[pack,wool]]) mesh.material=thermal?amber:material;
  }};
}

export function soloRival(scene,movement){
  const figure=scoutFigure();
  const netGeometry=new T.BufferGeometry();
  const cord=[];
  for(let i=0;i<9;i++){
    const a=i*Math.PI*2/9,b=(i+1)*Math.PI*2/9;
    for(let j=0;j<4;j++){
      const y=.32+j*.44,r=.55+Math.sin(j*.72)*.18;
      cord.push(Math.cos(a)*r,y,Math.sin(a)*r,Math.cos(b)*r,y,Math.sin(b)*r);
      if(j<3) cord.push(Math.cos(a)*r,y,Math.sin(a)*r,Math.cos(b)*r,y+.44,Math.sin(b)*r);
    }
  }
  netGeometry.setAttribute('position',new T.Float32BufferAttribute(cord,3));
  const net=new T.LineSegments(netGeometry,new T.LineBasicMaterial({color:'#e4bd7d'}));
  net.visible=false;figure.root.add(net);
  scene.add(figure.root);
  figure.root.visible=false;
  const state={x:0,y:0,z:0,yaw:0,v:0,jammed:0,rooted:0,slowed:0,air:0,airV:0,conceal:0};
  const history=[], snares=[];
  let pushed=null, blindedUntil=0, exposedUntil=0, sprintUntil=0, banishUntil=0, dome=null, antiAirUntil=0;
  let live=false, thought=null, deny=null, lastStep=0, lastMark=0, lastTrap=0, holdUntil=0, lastUtterance=0,lastInteract=0;
  let interest=0, patrol=0, trapIndex=0;
  const goodGround=(x,z)=>Math.max(Math.abs(x),Math.abs(z))<worldEdge-1;

  function spot(x,z,ceiling=Infinity){
    if(!goodGround(x,z)) return null;
    const y=movement.surface(x,z,ceiling);
    if(y<wetAt(x,z)+.02||movement.obstructed(x,z,y)) return null;
    return {x,y,z};
  }

  function deployAround(player,now){
    for(let i=0;i<18;i++){
      const a=i*2.399963;
      const r=31+4*(i%4);
      const at=spot(player.x+Math.cos(a)*r,player.z+Math.sin(a)*r,player.y+10);
      if(!at||Math.abs(at.y-player.y)>14) continue;
      Object.assign(state,at,{air:0,airV:0,v:0,rooted:0,slowed:0,jammed:0,conceal:0});
      history.length=0;thought=deny=null;holdUntil=now+3;lastTrap=now;lastStep=now;
      live=true;
      return true;
    }
    live=false;
    return false;
  }

  function lookAt(target){
    return Math.atan2(target.x-state.x,target.z-state.z);
  }

  function considers(signal,now){
    if(!live||signal.source==='rival'||state.conceal>.7&&signal.kind==='sound') return;
    if(deny&&gap(signal,deny)<8&&now<deny.until) return;
    const heard=soundPerception(state,signal);
    if(!heard) return;
    const x=heard.precision==='bearing'?state.x+55*Math.cos(heard.bearing):heard.x;
    const z=heard.precision==='bearing'?state.z+55*Math.sin(heard.bearing):heard.z;
    thought={x,z,fake:!!signal.fake,kind:signal.kind};
    interest=now+5;
  }

  function sees(player,visibility,now){
    if(visibility<=0||now<blindedUntil) return false;
    const range=38*visibility;
    if(gap(player,state)>range||Math.abs(player.y-state.y)>9) return false;
    return movement.clearTo(player.x,player.y+1.25,player.z,{x:state.x,y:state.y+1.61,z:state.z});
  }

  function step(now,dt,player,session,world,options){
    if(!session.state.started||session.state.result) return;
    if(!live||gap(state,player)>680){if(!deployAround(player,now)) return;}
    const chasing=session.state.role==='chouris', ownCloak=options.visibility;
    state.conceal=1-ownCloak;
    const visible=options.active&&sees(player,ownCloak,now);
    if(visible||now<exposedUntil){thought={x:player.x,z:player.z};interest=now+4;}
    if(!thought||interest<=now){
      patrol+=1.02;
      const at={x:player.x+Math.cos(patrol)*37,z:player.z+Math.sin(patrol)*37};
      thought=at;interest=now+9;
    }
    if(thought.fake&&gap(state,thought)<3){
      deny={...thought,until:now+13};thought=null;holdUntil=now+1.4;
    }
    let theta=thought?lookAt(thought):state.yaw;
    if(!chasing&&visible) theta+=Math.PI;
    const alerted=!!thought&&!thought.fake&&visible&&now>=sprintUntil;
    const speed=(alerted?(chasing?7.25:7.8):4.5)*Math.min(now<state.slowed?byId.slow.slow:1,world.inSmoke(state)?byId.smoke.slow:1);
    state.v=0;
    if(pushed&&pushed.end>now){
      const at=spot(state.x+pushed.x*dt,state.z+pushed.z*dt,state.y+.5);
      if(at&&!confined(at,now)) Object.assign(state,at); else pushed=null;
    }else if(now>holdUntil&&now>=state.rooted&&thought&&gap(state,thought)>2.1){
      for(const offset of [0,.49,-.49,1.04,-1.04,1.7,-1.7,2.52,-2.52]){
        const yaw=theta+offset, d=speed*dt;
        const at=spot(state.x+Math.sin(yaw)*d,state.z+Math.cos(yaw)*d,state.y+.4);
        const probe=spot(state.x+Math.sin(yaw)*(d+.5),state.z+Math.cos(yaw)*(d+.5),state.y+.4);
        if(!at||!probe||Math.abs(at.y-state.y)>.65||confined(at,now)) continue;
        Object.assign(state,at,{v:speed,yaw});
        break;
      }
    }
    if(state.air>0||state.airV>0){state.airV-=(now<antiAirUntil?9:17.5)*dt;state.air=Math.max(0,state.air+state.airV*dt);}
    if(state.v&&now-lastStep>(alerted?.44:.64)){
      lastStep=now;
      world.emit(state.x,state.y,state.z,{kind:alerted?'sprint':'walk',source:'rival',range:alerted?200:65,duration:2.1,continuous:true});
    }
    if(state.v&&now-lastMark>1.5){
      lastMark=now;
      const site=placeNear(state.x,state.z);
      const point={x:state.x,y:state.y,z:state.z,time:now,site};
      history.push(point);
      world.addMark(point,'rival',now,67);
      while(history.length>125||history[0]?.time<now-145) history.shift();
    }
    if(state.v&&now>lastInteract+1.5){
      lastInteract=now;
      if(world.rivalInteraction(state,now)) holdUntil=now+1;
    }
    if(now-lastTrap>32&&state.v&&snares.length<3&&gap(state,player)>21&&gap(state,player)<130){
      lastTrap=now;
      const type=['watch','slow','net'][trapIndex%3];
      const snare={id:'training-network-'+(++trapIndex),type,radius:byId[type].radius,x:state.x,y:state.y,z:state.z,
        expire:now+130,node:part(pebble,coat,state.x,state.y+.17,state.z,.56,.27,.54)};
      scene.add(snare.node);snares.push(snare);
    }
    for(let i=snares.length-1;i>=0;i--){
      const trap=snares[i], d=gap(trap,player);
      if(d<trap.radius&&options.active){
        if(trap.type==='watch'&&now>=state.jammed&&options.visibility>0&&!player.crawling){thought={x:player.x,z:player.z};interest=now+5;}
        if(trap.type==='slow') options.snare('slow');
        if(trap.type==='net'){options.snare('net');trap.expire=now;}
      }
      if(trap.expire<=now){scene.remove(trap.node);snares.splice(i,1);}
    }
    if(options.active&&visible&&chasing&&gap(player,state)<1.9&&now>lastUtterance+8&&now>=state.rooted){
      lastUtterance=now;holdUntil=now+6;options.caught();
    }
    const view=movement.view();
    const d=gap(state,view);
    figure.root.visible=d<270&&live;
    net.visible=now<state.rooted;
    figure.root.position.set(state.x,state.y+state.air,state.z);
    figure.pose(state.yaw,clamp(state.v*.1,0,.8),now,options.thermal&&d<95&&world.smokeAt(state)<.30);
    figure.highlight(figure.root.visible?(options.spotlight?.(figure,{...state,y:state.y+state.air,speed:state.v},now*1000)??0):0);
  }

  function confined(at,now){
    return dome&&dome.expire>now&&state.y+state.air<dome.y+25&&
      (gap(dome,state)<dome.radius)!==(gap(dome,at)<dome.radius);
  }

  function hit(effect,at,now){
    if(effect==='net'){state.rooted=now+byId.net.root;state.slowed=state.rooted+byId.net.slow;}
    if(effect==='slow') state.slowed=now+.36;
    if(effect==='reciprocal') exposedUntil=now+at.duration;
    if(effect==='flash'){
      const d=gap(state,at), facing=(Math.sin(state.yaw)*(at.x-state.x)+Math.cos(state.yaw)*(at.z-state.z))/Math.max(.1,d);
      blindedUntil=now+Math.min(3,3*at.strength*(.25+.75*Math.max(0,facing)));
    }
    if(effect==='shock'){
      const d=Math.max(.1,gap(state,at));
      pushed={x:(state.x-at.x)/d*at.range,z:(state.z-at.z)/d*at.range,end:now+1};
      state.airV=3.6;sprintUntil=now+at.duration;
    }
    if(effect==='banish'){
      if(now<banishUntil) return false;
      Object.assign(state,at,{air:0,airV:0});
      banishUntil=now+2;pushed=null;
    }
    if(effect==='dome') dome=at;
    if(effect==='antiAir'&&gap(at,state)<at.radius&&state.air<250) antiAirUntil=now+.25;
    return true;
  }

  return {
    step,considers,hit,portalGoal:time=>time<interest&&!!thought&&!thought.fake,position:()=>live?state:null,
    history:()=>history,snares:()=>snares,
    disableNetwork(id){
      const index=snares.findIndex(trap=>trap.id===id);
      if(index<0) return false;
      scene.remove(snares[index].node);snares.splice(index,1);
      return true;
    },
    relocate(player,now){deployAround(player,now);},
    jam(now,duration){state.jammed=now+duration;},
    reset(){live=false;figure.root.visible=false;for(const trap of snares) scene.remove(trap.node);snares.length=history.length=0;trapIndex=0;lastUtterance=lastMark=lastInteract=0;pushed=dome=null;blindedUntil=exposedUntil=sprintUntil=banishUntil=antiAirUntil=0;},
  };
}
