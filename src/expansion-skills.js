import { byId } from './catalog.js';
import { clamp } from './geometry.js';
import { gap } from './rival.js';
import { camouflage, powerEffects } from './power-effects.js';

const violet='#c6a9f6', amber='#ffd77d', azure='#91e4f0';
const isDetectable=actor=>actor&&!actor.hidden&&!actor.crawling;

export function expansionSkills(scene,movement,world,rival,session,feedback,{doubles,spawnGhost,stopView,viewFrom,report,jammed}){
  const effects=powerEffects(scene), flares=[];
  let passage=null, crossing=null, nextCross=0, nextRivalCross=0, rivalEntry=null, morph=null, reciprocalUntil=0, ghost=null;
  let lastTrail=-1;
  const now=()=>session().state.seconds;
  function noise(at,range,kind){
    world.emit(at.x,at.y,at.z,{range,kind,duration:6,self:true});
  }
  function beginTravel(to,delay,range,kind,ready=()=>true){
    if(crossing||!movement.destination(to)) return false;
    const player=movement.location();
    effects.pulse(player,violet,now(),3,delay+.32);
    effects.pulse(to,azure,now(),3,delay+.32);
    crossing={to,end:now()+delay,range,kind,ready};
    return true;
  }
  function removePortal(){
    if(!passage) return false;
    for(const entry of passage.ends){effects.pulse(entry,violet,now());entry.art.remove();}
    passage=null;
    return true;
  }
  function placePortal(at,item){
    if(!passage||passage.ends.length===2){
      removePortal();
      passage={ends:[],end:now()+item.setupTime};
    }
    const art=effects.ring(at,violet,{upright:true,persistent:true});
    art.node.rotation.y=movement.location().yaw;
    art.paint(.4,.55,now());
    passage.ends.push({...at,art,start:now()});
    noise(at,item.noise,item.id);
    if(passage.ends.length===2){
      passage.end=now()+item.duration;
      session().recharge(item.id);
      for(const entry of passage.ends) noise(entry,item.linkNoise,item.id);
      feedback('Deux portails reliés','portal');
    }else feedback('Premier portail posé. Pose l’autre où tu veux.','portal');
  }
  function portalHere(player=movement.location()){
    if(!passage||passage.ends.length!==2||now()<nextCross) return null;
    return passage.ends.find(entry=>gap(entry,player)<2.8&&Math.abs(entry.y-player.y)<2.1);
  }
  function usePortal(){
    const entry=portalHere(), active=passage;
    if(!entry) return false;
    const item=byId.portal;
    const to=active.ends.find(end=>end!==entry);
    return beginTravel(to,item.delay,item.crossNoise,item.id,()=>passage===active);
  }
  function crossRival(enemy,time){
    if(!enemy||time<nextRivalCross||passage?.ends.length!==2) return;
    const entry=passage.ends.find(end=>gap(end,enemy)<2.8&&Math.abs(end.y-enemy.y)<2.1);
    if(!entry||!rival.portalGoal(time)){rivalEntry=null;return;}
    if(rivalEntry?.entry!==entry) rivalEntry={entry,ready:time+byId.portal.delay};
    if(time<rivalEntry.ready) return;
    const to=movement.destination(passage.ends.find(end=>end!==entry));
    if(to&&rival.hit('banish',to,time)){
      nextRivalCross=time+2;rivalEntry=null;
      for(const at of [entry,to]) world.emit(at.x,at.y,at.z,{range:byId.portal.crossNoise,kind:'portal',source:'rival',duration:6});
    }
  }
  function stopMorph(){
    if(!morph) return;
    effects.pulse(morph,azure,now());
    scene.remove(morph.node);
    session().recharge('morph');
    morph=null;
  }
  function choices(id){
    if(id==='morph') return [['stone','Rocher'],['tuft','Buisson'],['chest','Coffre']];
    const player=movement.location();
    const targets=doubles.filter(double=>double.end>now()&&gap(double,player)<=byId[id].range&&(id==='ghost'||movement.destination(double)))
      .map((double,i)=>[double,'Double '+(i+1)+' · '+Math.round(gap(double,player))+' m']);
    return id==='ghost'?[[null,'Envoyer un nouvel éclaireur'],...targets]:targets;
  }
  function choose(id,value){
    const player=movement.location(), item=byId[id];
    if(id==='morph'&&choices(id).some(([form])=>form===value)&&session().use(id)){
      const node=camouflage(value);
      node.position.set(player.x,player.y,player.z);
      scene.add(node);
      morph={...player,end:now()+item.duration,node};
      effects.pulse(player,violet,now(),3);
      return true;
    }
    if(!(id==='ghost'&&value===null)&&(!doubles.includes(value)||value.end<=now()||gap(value,player)>item.range)) return false;
    if(id==='substitution'){
      const to=movement.destination(value), from=movement.destination(player);
      if(!to||!from||!session().use(id)) return false;
      for(const at of [from,to]){effects.pulse(at,violet,now(),3);noise(at,item.noise,id);}
      Object.assign(value,from);rival.warp('substitution');movement.blink(to);
      return true;
    }
    if(id==='ghost'&&session().use(id)){
      ghost=value??spawnGhost();
      const piloted=ghost;
      viewFrom(piloted,Math.min(item.duration,piloted.end-now()),item.range,false,position=>{
        Object.assign(piloted,position,{angle:position.yaw});
      });
      return true;
    }
    return false;
  }
  function flare(at){
    const item=byId.flare, player=movement.location();
    if(!Number.isFinite(at.x+at.z)||gap(at,player)>item.range) return false;
    const ground=movement.surface(at.x,at.z,Infinity), time=now();
    if(!Number.isFinite(ground)||!session().use(item.id)) return false;
    const art=effects.ring({...player,y:player.y+1},amber,{upright:true,persistent:true});
    flares.push({x:at.x,y:ground,z:at.z,end:time+item.duration,start:time,last:-Infinity,player,art});
    noise(player,item.noise,item.id);
    return true;
  }
  function prepare(item,player){
    const enemy=rival.position();
    switch(item.id){
      case 'blink': {
        const aim=world.preview()?.at;
        const to=aim?.valid?movement.destination(aim):null;
        if(crossing||!movement.destination(to)) return false;
        return ()=>beginTravel(to,item.delay,item.noise,item.id);
      }
      case 'portal': {
        const to=world.target(item.range,true);
        return to.valid&&movement.destination(to)?()=>placePortal(to,item):false;
      }
      case 'blast':
        return ()=>{movement.propulse(item.range,item.duration);effects.pulse(player,amber,now(),14);};
      case 'reciprocal':
        if(!enemy||reciprocalUntil>now()) return false;
        return ()=>{
          reciprocalUntil=now()+item.duration;
          rival.hit('reciprocal',{...player,duration:item.duration},now());
          effects.pulse(player,azure,now(),22,1.1);
          feedback('Vos deux secteurs sont révélés','reciprocal');
        };
      case 'tracks': return ()=>effects.pulse(player,amber,now(),14);
      case 'shock':
        return ()=>{
          effects.pulse(player,amber,now(),item.radius);
          if(rival.isOnline()||enemy&&gap(player,enemy)<=item.radius) rival.hit('shock',{...player,range:item.range,duration:item.duration},now());
        };
      case 'flash':
        return ()=>{
          const d=enemy?gap(player,enemy):Infinity;
          const projection=enemy?(-Math.sin(player.yaw)*(enemy.x-player.x)-Math.cos(player.yaw)*(enemy.z-player.z))/Math.max(.1,d):0;
          effects.pulse({x:player.x-Math.sin(player.yaw)*4,y:player.y+1,z:player.z-Math.cos(player.yaw)*4},amber,now(),9,.35);
          if(rival.isOnline()||d<=item.range&&projection>=Math.cos(item.angle/2)&&movement.clearTo(enemy.x,enemy.y+1.25,enemy.z))
            rival.hit('flash',{...player,strength:1-d/item.range,duration:item.duration},now());
        };
      case 'falseChest': {
        const at=world.preview()?.at;
        return at?.valid&&world.illusionCount(item.id)<item.limit?()=>{world.falseChest(at,item,now());effects.pulse(at,violet,now(),2);}:false;
      }
      case 'mimic': {
        const original=world.mimicTarget(item);
        return original?()=>{world.mimic(original,item,now());effects.pulse(original,violet,now(),4);}:false;
      }
      default:return null;
    }
  }
  function step(player,time){
    effects.step(time);
    if((player.thrusting||player.propelled)&&time-lastTrail>.12){
      lastTrail=time;
      effects.pulse({...player,y:player.y-.42},amber,time,player.thrusting?1.1:1.75,.28);
    }
    if(crossing&&time>=crossing.end){
      const travel=crossing;
      const to=travel.ready()&&movement.destination(travel.to);
      crossing=null;
      if(to){
        noise(player,travel.range,travel.kind);rival.warp(travel.kind);movement.blink(to);noise(to,travel.range,travel.kind);
        effects.pulse(to,azure,time,4);if(travel.kind==='portal') nextCross=time+2;
      }else feedback('Destination obstruée',travel.kind);
    }
    if(passage){
      if(time>=passage.end) removePortal();
      else for(const entry of passage.ends) entry.art.paint(1.33*clamp((time-entry.start)*3,.1,1),passage.ends.length===2?.76:.36,time);
    }
    if(morph&&(time>=morph.end||player.speed>.22||gap(player,morph)>.28||!player.grounded)) stopMorph();
    const enemy=rival.position();
    crossRival(enemy,time);
    if(reciprocalUntil>time&&enemy) rival.hit('reciprocal',{...player,duration:reciprocalUntil-time},time);
    for(let i=flares.length-1;i>=0;i--){
      const flare=flares[i],item=byId.flare;
      if(time>=flare.end){flare.art.remove();flares.splice(i,1);continue;}
      const t=clamp((time-flare.start)/1.8,0,1);
      const position=flare.art.node.position;
      position.set(flare.player.x+(flare.x-flare.player.x)*t,flare.player.y+(flare.y-flare.player.y)*t+85*t,flare.player.z+(flare.z-flare.player.z)*t);
      flare.art.paint(1.5+4*t,.85,time);
      if(t<1||time-flare.last<item.sweep) continue;
      if(flare.last===-Infinity) noise(flare,item.burstNoise,item.id);
      flare.last=time;
      effects.pulse(flare,amber,time,17,1.1);
      if(jammed()) continue;
      for(const actor of [...rival.positions(),...rival.illusions()]) if(isDetectable(actor)&&gap(flare,actor)<=item.radius)
        report(actor,'flare-fix',3.2,{label:'Balayage de reconnaissance',color:amber});
      for(const device of rival.snares()) if(device.expire>time&&gap(flare,device)<=item.radius)
        report(device,'flare-device',Math.max(3,flare.end-time+25),{label:'Dernière position du dispositif',color:amber});
    }
    if(ghost&&(!movement.observer()||ghost.end<=time||!doubles.includes(ghost))){
      ghost=null;stopView();
    }
  }
  function signals(player,time){
    const enemy=rival.position();
    const marks=[];
    if(!rival.isOnline()&&reciprocalUntil>time&&enemy){
      const radius=byId.reciprocal.radius;
      for(const [actor,color] of [[enemy,'#ff525b'],[player,'#60c7ff']]){
        marks.push({x:Math.round(actor.x/radius)*radius,z:Math.round(actor.z/radius)*radius,radius,
          kind:'reciprocal-zone',start:time,end:reciprocalUntil,color});
      }
    }
    if(passage){
      passage.ends.forEach((entry,index)=>marks.push({...entry,kind:'portal-node',id:'portal-'+index,label:'Portail '+(index+1),
        destination:passage.ends[1-index],start:entry.start,end:passage.end,color:violet}));
    }
    for(const {x,z,start,end} of flares) marks.push({x,z,start,end,kind:'flare-zone',radius:byId.flare.radius,color:amber});
    if(session().activeEffect('tracks')) marks.push(...world.traceSignals(player,byId.tracks.radius,time,byId.tracks.memory));
    return marks;
  }
  return {interrupt(){crossing=rivalEntry=ghost=null;if(morph) stopMorph();},prepare,beginTravel,usePortal,portalHere,removePortal,stopMorph,choices,choose,flare,step,signals,
    disguised:()=>!!morph,inTransit:()=>!!crossing,controlling:double=>ghost===double&&!!movement.observer(),
    hint:time=>crossing?'Traversée…':morph?'Métamorphose · '+Math.ceil(morph.end-time)+' s':portalHere()?'Clic · traverser le portail':'',
    reset(){
      crossing=rivalEntry=null;reciprocalUntil=nextCross=nextRivalCross=0;ghost=null;lastTrail=-1;
      if(morph){scene.remove(morph.node);morph=null;}
      removePortal();
      for(const flare of flares) flare.art.remove();
      flares.length=0;effects.reset();
    },
  };
}
