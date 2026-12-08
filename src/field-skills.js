import { soundRange } from './sound-rules.js';
import { byId, fakeNoises } from './catalog.js';
import { expansionSkills } from './expansion-skills.js';
import { clamp } from './geometry.js';
import { gap, scoutFigure } from './rival.js';
import { wetAt, worldEdge } from './regions.js';

const sectors=['nord','nord-est','est','sud-est','sud','sud-ouest','ouest','nord-ouest'];
const detectable=actor=>actor&&!actor.hidden&&!actor.crawling;
const roleColor=role=>role==='sat'?'#ff525b':'#60c7ff';

export function fieldSkills(scene,canvas,movement,world,rival,getSession,feedback){
  const intelligence=[], doubles=[], scheduled=[];
  const target=document.querySelector('#optics-target'), veil=document.querySelector('#power-veil');
  let droneUntil=0, last=0, lastSense=-1, hint='', slowedUntil=0, rootedUntil=0;
  let focusActor=null, focusAt=0, markedUntil=0, exactUntil=0, droneThermal=false, fixedDevice=null;
  let forcedJamUntil=0, focusKey=null;
  let dazedUntil=0, opticsUntil=0, noFlightUntil=0, forcedUntil=0, dome=null, smokeUntil=0, sprintUntil=0;
  const session=getSession;
  const now=()=>session().state.seconds;
  const expansion=expansionSkills(scene,movement,world,rival,session,feedback,{doubles,spawnGhost:()=>showDoubles(byId.ghost,movement.location(),[0]),stopView,viewFrom,report:ping,jammed});

  function ping(place,kind,duration,extra={}){
    const time=now();
    const mark={kind,x:place.x,z:place.z,start:time,end:time+duration,
      color:roleColor(session().state.role==='sat'?'chouris':'sat'),...extra};
    intelligence.push(mark);
    return mark;
  }

  function locate(player,item){
    const enemy=rival.position();
    const contacts=[enemy,...rival.illusions()].filter(at=>detectable(at)&&gap(player,at)<=item.range);
    contacts.sort((a,b)=>gap(player,a)-gap(player,b));
    const contact=contacts[0];
    if(!contact){feedback('Aucune présence détectée','radar');return;}
    const actual=Math.atan2(contact.x-player.x,player.z-contact.z);
    const sector=(Math.round(actual/(Math.PI/4))+8)%8;
    ping(player,'radar-sector',item.duration,{radius:item.range,bearing:sector*Math.PI/4,width:Math.PI/4,
      label:'Secteur '+sectors[sector]});
    feedback('Secteur '+sectors[sector]+' sur les cartes','radar');
  }

  function outpost(at,item){
    viewFrom({...at,y:at.y+35,pitch:-.57},item.duration,item.range,true);
  }

  function viewFrom(at,duration,range,thermal,controlled){
    droneUntil=now()+duration;droneThermal=thermal;
    movement.observe({...at,y:at.y+(controlled?1.6:0),yaw:at.angle??at.yaw??0,pitch:at.pitch??0,controlled},range);
  }

  function stopView(){
    droneUntil=0;droneThermal=false;fixedDevice=null;
    if(movement.observer()) movement.observe(null);
  }

  let doubleIndex=0, lastDoubleReport=0;
  function showDoubles(item,player,turns=[-.80,0,.80]){
    let lastDouble;
    for(const turn of turns){
      const angle=player.yaw+turn, figure=scoutFigure();
      const x=player.x-Math.sin(angle)*2,z=player.z-Math.cos(angle)*2;
      const y=movement.surface(x,z,player.y+1);
      figure.root.position.set(x,y,z);
      scene.add(figure.root);
      lastDouble={figure,id:++doubleIndex,x,y,z,angle,end:now()+item.duration,last:now()-.8};
      doubles.push(lastDouble);
    }
    return lastDouble;
  }

  function fail(text,item){
    feedback(text,item.id);
    return false;
  }

  function jammed(){
    return (rival.jammerUntil()>now()&&rival.position()&&gap(movement.location(),rival.position())<byId.jam.radius)||forcedJamUntil>now()||rival.incomingJam(now());
  }

  function prepare(item){
    const player=movement.location();
    const additional=expansion.prepare(item,player);
    if(additional!==null) return additional||fail('Activation impossible ici ou cible indisponible',item);
    switch(item.id){
      case 'jetpack':
        if(noFlightUntil>now()) return fail('Équipement aérien neutralisé',item);
        if(player.fuel<item.minimumFuel||player.underwater) return fail(player.underwater?'Sors de l’eau pour décoller':'Réserve vide · recharge au sol',item);
        return ()=>{session().cancelEffect('glider');movement.jet(true);};
      case 'glider':
        if(noFlightUntil>now()) return fail('Équipement aérien neutralisé',item);
        if(player.grounded||player.underwater) return fail('Déploie la voile depuis une hauteur',item);
        return ()=>movement.glide(item.duration);
      case 'drone':
        if(jammed()) return fail('Drone indisponible dans le brouillage',item);
        return ()=>outpost(player,item);
      case 'radar':
      case 'radarExact':
        if(jammed()) return fail('Radar brouillé',item);
        return ()=>{
          if(item.id==='radar') return locate(player,item);
          exactUntil=now()+item.duration;
          world.emit(player.x,player.y,player.z,{range:item.range,kind:'radarExact',duration:8,error:76,self:true});
        };
      case 'double':
        return ()=>showDoubles(item,player);
      default:
        return null;
    }
  }

  function returnOrSwitch(item){
    if(droneUntil){stopView();return true;}
    if(item?.id==='glider'&&movement.location().gliding){
      session().cancelEffect('glider');movement.glide(0);return true;
    }
    return false;
  }

  function scheduleNoise(at,kind,delay){
    const current=session(), config=fakeNoises[kind];
    if(!config||!at||![at.x,at.z].every(Number.isFinite)||Math.max(Math.abs(at.x),Math.abs(at.z))>worldEdge||!current.use('sound')) return false;
    const when=now()+clamp(delay,0,180);
    const event={x:at.x,z:at.z,y:movement.surface(at.x,at.z),when,kind,range:soundRange(kind,config.range),role:current.state.role};
    if(delay>0) scheduled.push(event);else playFake(event);
    return true;
  }

  function playFake(event){
    world.emit(event.x,event.y,event.z,{range:event.range,kind:event.kind,role:event.role,duration:2.1,self:true,fake:true,scripted:true,continuous:['walk','sprint'].includes(event.kind)});
  }

  function inversion(){
    world.inversion();
    const enemy=rival.position();
    if(detectable(enemy)){
      const radius=95;
      ping({x:Math.round(enemy.x/radius)*radius,z:Math.round(enemy.z/radius)*radius},'inversion-fix',4,{radius,color:'#d8667c'});
    }
  }

  function capture(){
    const current=session(), player=movement.location(), enemy=rival.position();
    current.cancelEffect('spectre');
    if(!enemy){feedback('Aucun adversaire dans cette expédition','net');return;}
    if(current.state.role!=='sat'){feedback('Seul le sat peut capturer le rival','net');return;}
    const feet=enemy.y+(enemy.air??0);
    if(enemy.hidden||gap(player,enemy)>2.7||Math.abs(player.y-feet)>1.8||!movement.clearTo(enemy.x,feet+1.12,enemy.z)){
      feedback('Le rival est hors de portée','net');return;
    }
    const forward=(-Math.sin(player.yaw)*(enemy.x-player.x)-Math.cos(player.yaw)*(enemy.z-player.z))/Math.max(.1,gap(player,enemy));
    if(forward<.29){feedback('Vise le rival avant de capturer','net');return;}
    if(rival.isOnline()) rival.capture();
    else current.soloPoint(true);
  }

  function receiveEffect(id,data){
    const player=movement.location(), time=now();
    switch(id){
      case 'shock': {
        if(!Number.isFinite(data.x+data.z)) return false;
        movement.propulse(byId.shock.range,1,Math.atan2(data.x-player.x,data.z-player.z));
        sprintUntil=time+byId.shock.duration;break;
      }
      case 'flash':
        dazedUntil=time+3*clamp(Number(data.strength)||0,0,1);opticsUntil=time+byId.flash.duration;
        stopView();break;
      case 'smoke':smokeUntil=time+Math.max(0,Math.min(byId.smoke.duration,Number(data.duration)||0));break;
      case 'net':rootedUntil=time+byId.net.root;slowedUntil=rootedUntil+byId.net.slow;break;
      case 'jam':forcedJamUntil=time+.85;return true;
      case 'reciprocal':
        if(Number.isFinite(data.x+data.z)){
          const radius=byId.reciprocal.radius;
          const zone={x:Math.round(data.x/radius)*radius,z:Math.round(data.z/radius)*radius};
          let active=intelligence.find(entry=>entry.label==='Révélation réciproque');
          if(!active) active=ping(zone,'reciprocal-zone',.8,{radius,label:'Révélation réciproque'});
          Object.assign(active,{...zone,end:time+.8});
        }
        return true;
      case 'slow':slowedUntil=time+.7;break;
      case 'antiAir':noFlightUntil=time+.45;break;
      case 'dome':
        if(!Number.isFinite(data.x+data.y+data.z)) return false;
        dome={...data,radius:byId.dome.radius,height:byId.dome.height,until:time+.45};break;
      case 'banish': {
        if(time<forcedUntil||!movement.destination(data)) return false;
        if(!expansion.beginTravel(data,byId.banish.delay,byId.banish.triggerNoise,'banish')) return false;
        forcedUntil=time+byId.banish.delay+2;break;
      }
      default:return false;
    }
    if(id==='slow'||id==='dome'||id==='antiAir') return true;
    feedback(byId[id]?.name??'Piège déclenché',id);
    return true;
  }

  function visibility(player){
    return session().activeEffect('spectre')?0:expansion.disguised()?.08:world.smokeAt(player)>.55?.17:player.crawling?.34:1;
  }

  function sabotage(id,mode){
    const current=session();
    if(!current.activeEffect('saboteur')||jammed()) return false;
    const device=rival.snares().find(record=>record.id===id&&record.expire>now());
    if(!device||gap(movement.location(),device)>byId.saboteur.range) return false;
    const replacement=mode==='divert'?world.adopt(device):null;
    if(mode==='divert'&&!replacement) return false;
    return !!rival.disableNetwork(id,mode,replacement);
  }

  function readOptics(itemId,seconds){
    const thermal=itemId==='thermal'||droneThermal;
    const item=byId[itemId];
    const from=movement.view();
    const limits=fixedDevice?byId.tower.radius:droneThermal?byId.thermal.range:item?.range??0;
    const enemy=rival.position();
    const candidates=[enemy,...(!thermal?rival.illusions():[])].filter(Boolean);
    let subject=null, screen=null;
    if(limits&&!jammed()){
      for(const actor of candidates){
        const at={x:actor.x,y:actor.y+(actor.air??0)+1.08,z:actor.z};
        if(!detectable(actor)||Math.hypot(at.x-from.x,at.y-from.y,at.z-from.z)>limits) continue;
        const projected=movement.project(at);
        const nearSmoke=world.smokeBetween(from,at);
        if(!projected||(nearSmoke&&(!thermal||gap(from,at)>80))||!movement.sight(at,thermal)) continue;
        subject=actor;screen=projected;break;
      }
    }
    target.hidden=!screen||!movement.isActive();
    if(screen){
      target.style.left=screen.x+'%';target.style.top=screen.y+'%';
      target.style.setProperty('--opponent-ink',roleColor(session().state.role==='sat'?'chouris':'sat'));
    }
    if(itemId!=='thermal'||subject!==enemy||!screen||Math.hypot(screen.x-50,screen.y-50)>5.5){
      focusActor=null;return;
    }
    const key=subject===enemy?'enemy':subject;
    if(focusKey!==key||!focusActor){focusActor=subject;focusKey=key;focusAt=seconds;}
    if(seconds-focusAt>=byId.thermal.focusTime&&seconds>=markedUntil){
      markedUntil=seconds+byId.thermal.duration;
      ping(subject,'thermal-fix',15,{label:'Marquage thermique'});
    }
  }

  function step(options){
    const current=session(), time=now(), player=movement.location(), active=movement.isActive();
    const dt=clamp(time-last,0,.052);
    last=time;
    if(droneUntil&&(droneUntil<=time||!movement.observer()||fixedDevice&&(fixedDevice.disabled||fixedDevice.expire<=time||jammed()))) stopView();
    expansion.step(player,time);
    movement.barrier(dome?.until>time?dome:null);
    if(player.gliding&&!current.activeEffect('glider')) movement.glide(0);
    if(player.grounded&&current.activeEffect('glider')) current.cancelEffect('glider');
    const enemy=rival.position();
    if(enemy&&current.activeEffect('jam')&&gap(player,enemy)<=byId.jam.radius) rival.jam(time,.45);
    for(let i=scheduled.length-1;i>=0;i--){
      if(scheduled[i].when>time) continue;
      playFake(scheduled[i]);scheduled.splice(i,1);
    }
    for(let i=doubles.length-1;i>=0;i--){
      const double=doubles[i],{figure}=double;
      if(time>=double.end){scene.remove(figure.root);doubles.splice(i,1);continue;}
      const controlled=expansion.controlling(double);
      let moved=controlled&&double.moving;
      if(!controlled) for(const offset of [0,.62,-.62,1.18,-1.18,2.4]){
        const angle=double.angle+offset,x=double.x-Math.sin(angle)*dt*8,z=double.z-Math.cos(angle)*dt*8;
        const y=movement.surface(x,z,double.y+.5);
        if(Math.max(Math.abs(x),Math.abs(z))>=worldEdge||y<=wetAt(x,z)||Math.abs(y-double.y)>1||movement.obstructed(x,z,y)) continue;
        Object.assign(double,{x,y,z,angle});moved=true;break;
      }
      figure.root.visible=!controlled||!movement.observer();
      figure.root.position.set(double.x,double.y,double.z);
      figure.pose(double.angle+Math.PI,moved?.65:0,time,false);
      if(moved&&time-double.last>.95){
        double.last=time;
        world.emit(double.x,double.y,double.z,{range:200,kind:'sprint',duration:3.2,self:true,fake:true});
        world.addMark(double,'player-illusion',time,60);
      }
    }
    if(time-lastDoubleReport>=.20){lastDoubleReport=time;rival.reportDoubles(doubles);}
    for(let i=intelligence.length-1;i>=0;i--) if(intelligence[i].end<=time) intelligence.splice(i,1);
    rival.step(time,dt,player,current,world,{active:current.state.started&&!current.state.result,visibility:visibility(player),thermal:false,
      snare(type){if(type==='net') receiveEffect('net',{});else slowedUntil=time+.7;},
      caught(){if(!options.protected){stopView();current.soloPoint(false);}}});
    if(time>lastSense+.085){
      veil.style.setProperty('--flash-intensity',String(clamp((dazedUntil-time)/3,0,.76)));
      const mode=dazedUntil>time?'flash':expansion.inTransit()?'transport':player.propelled?'propulsion':current.activeEffect('spectre')?'spectre':current.activeEffect('turbo')?'turbo':'';
      if(veil.dataset.mode!==mode) veil.dataset.mode=mode;
      lastSense=time;
      readOptics(options.optics,time);
      const life=[[droneUntil,'Drone'],[current.state.effects.get('glider'),'Planeur'],
        [current.state.effects.get('spectre'),'Spectre'],[current.state.effects.get('hearing'),'Super-ouïe'],[current.state.effects.get('jam'),'Brouilleur']];
      const running=life.find(([end])=>end>time);
      hint=expansion.hint(time)||(player.crawling?'Rampe · silencieux':player.underwater?'Souffle · '+Math.max(0,Math.ceil(10-player.breath))+' s':
        running?(droneUntil&&movement.observer()?.controlled?'Double · ':fixedDevice?'Tour · ':running[1]+' · ')+Math.ceil(running[0]-time)+' s':'');
      const light=Math.max(0,1-current.state.remaining/47);
      const filter=player.underwater?'brightness(.72) contrast(1.13) saturate(.72) hue-rotate(15deg)':
        options.optics==='thermal'||droneThermal?'brightness(1.14) contrast(1.08) saturate(.62)':
        current.activeEffect('tracks')?'saturate(.58) contrast(1.12)':
        current.activeEffect('spectre')?'saturate(.68) hue-rotate(15deg) contrast(1.13)':
        expansion.disguised()?'saturate(.65) sepia(.18)':
        smokeUntil>time?'saturate(.58) contrast(.77) blur(1.3px)':light>.02?'brightness('+(1-light*.33).toFixed(3)+') saturate(.88)':'';
      if(canvas.style.filter!==filter) canvas.style.filter=filter;
    }
    if(exactUntil>time&&detectable(enemy)&&!jammed()){
      let mark=intelligence.find(entry=>entry.kind==='radar-exact');
      if(!mark) mark=ping(enemy,'radar-exact',exactUntil-time,{label:'Radar omniscient'});
      mark.x=enemy.x;mark.z=enemy.z;
    }
  }

  function hostileNetworks(){
    if(!session().activeEffect('saboteur')||jammed()) return [];
    const player=movement.location(), time=now();
    return rival.snares().filter(device=>device.expire>time&&gap(device,player)<=byId.saboteur.radius);
  }

  return {
    receiveEffect,smokeExposure:()=>smokeUntil>now()?.45:0,opticsBlocked:()=>opticsUntil>now(),sprintBlocked:()=>sprintUntil>now(),airBlocked:()=>noFlightUntil>now(),
    prepare,returnOrSwitch,stopView,step,inversion,capture,scheduleNoise,sabotage,jammed,expansion,
    viewTower(device){
      if(!device||device.disabled||jammed()) return false;
      viewFrom({...device,y:device.y+byId.tower.height,pitch:-.49},device.expire-now(),0,true);
      fixedDevice=device;return true;
    },
    decoys:()=>doubles,
    signals(){
      const time=now();
      const contacts=hostileNetworks().map(device=>({id:device.id,kind:'enemy-network',x:device.x,z:device.z,
        radius:device.radius,end:device.expire,color:'#e49b78',label:'Réseau adverse',manageable:gap(device,movement.location())<=byId.saboteur.range}));
      const queued=scheduled.map(event=>({...event,kind:'scheduled',start:time,end:event.when,color:'#bb91ce',label:fakeNoises[event.kind].label+' programmé'}));
      const jam=session().activeEffect('jam')?[{...movement.location(),kind:'jam-zone',radius:byId.jam.radius,color:'#ae83ca',label:'Brouillage'}]:[];
      return [...world.signals(),...intelligence,...queued,...contacts,...jam,...expansion.signals(movement.location(),time)];
    },
    hostileNetworks,
    hint:()=>hint,
    afterCapture(){
      stopView();expansion.interrupt();rootedUntil=slowedUntil=noFlightUntil=sprintUntil=smokeUntil=dazedUntil=opticsUntil=forcedJamUntil=0;
      dome=null;movement.barrier(null);movement.jet(false);movement.glide(0);
      session().cancelEffect('glider');session().cancelEffect('turbo');session().cancelEffect('spectre');
    },
    speed:()=>now()<rootedUntil?0:now()<slowedUntil?byId.slow.slow:now()<smokeUntil?byId.smoke.slow:1,
    reset(){
      stopView();expansion.reset();
      for(const double of doubles) scene.remove(double.figure.root);
      intelligence.length=scheduled.length=doubles.length=0;
      last=focusAt=markedUntil=exactUntil=slowedUntil=rootedUntil=dazedUntil=opticsUntil=noFlightUntil=forcedUntil=smokeUntil=sprintUntil=0;dome=null;
      lastSense=-1;hint='';focusActor=null;target.hidden=true;
      canvas.style.filter='';veil.dataset.mode='';rival.reset();
    },
  };
}
