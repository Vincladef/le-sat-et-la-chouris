import { coinTier } from './economy.js';
import { allowsFlagDefense } from './territory-rules.js';
import { soundTuning, chestNoiseKind, soundFamily, soundPerception, soundRange } from './sound-rules.js';
import * as T from 'three';
import { byId, chestTypes } from './catalog.js';
import { coinReach } from './economy.js';
import { clamp, v } from './geometry.js';
import { lootModels, smokeCloud } from './loot-models.js';
import { networkArt } from './network-art.js';
import { camouflage } from './power-effects.js';
import { regionalHeight, wetAt, worldEdge } from './regions.js';
import { eligibleGround, fixedLoot, wildCell, wildLoot } from './loot-layout.js';

const key=(x,z)=>Math.floor(x/48)+','+Math.floor(z/48);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const throwGravity=17.5;
export const networkColors={watch:'#70d7cf',slow:'#9cb45f',net:'#dfaf6c',banish:'#ac87dc',antiAir:'#b1c5df',dome:'#eeb681',tower:'#81d5c6'};
const noiseNames={walk:'Marche',sprint:'Sprint',turbo:'Turbo',collect:'Collecte',chest:'Coffre',jetpack:'Jetpack',
  glider:'Planeur',blink:'Téléportation',explosion:'Explosion',network:'Installation',net:'Filet',radarExact:'Radar omniscient',landing:'Réception'};
export const noiseLabel=kind=>noiseNames[kind]??noiseNames[soundFamily(kind)]??(soundFamily(kind)==='step'?'Pas':'Bruit');
const enabled=(prop,now)=>prop.item&&!prop.spent&&!prop.disabled&&!prop.schedule&&prop.expire>now&&prop.ready<=now;

export function lootWorld(scene,movement,getSession,feedback,actors) {
  const group=new T.Group();
  scene.add(group);
  const models=lootModels();
  const cellMap=new Map(), taken=new Set();
  const drawn=new Set(), surveyed=new Set(), marks=[], pulses=[], tricks=[], props=[], throws=[];
  const point=new T.Vector3();
  const ghost=models.ghost(), chestGhost=models.chest().root;
  chestGhost.traverse(node=>{if(node.isMesh) node.material=models.ghostMaterial;});
  const destinationRing=new T.Mesh(new T.RingGeometry(.8,1,32),models.ghostMaterial);
  destinationRing.rotation.x=-Math.PI/2;
  const previewModels={device:ghost,falseChest:chestGhost,blink:destinationRing};
  group.add(ghost,chestGhost,destinationRing);
  for(const node of Object.values(previewModels)) node.visible=false;
  const illusions=[];
  let illusionIndex=0;
  let illusionNear=null, live=[], near=null, opening=null, engaging=null, preview=null;
  let previous={x:Infinity,z:Infinity}, first=false;
  let populate, footPosition=null, footTravel=0,lastInstallation=-Infinity,networkIndex=0,jetNoiseAt=-Infinity;

  function resource(spec){
    const {id,x,z,authored}=spec;
    if(!authored&&actors.online?.()&&!eligibleGround(x,z)) return;
    const y=movement.surface(x,z);
    if(!Number.isFinite(y)) return;
    if(!authored&&(y<wetAt(x,z)+.30||Math.abs(movement.surface(x+.68,z)-y)>1.16||
       Math.abs(movement.surface(x,z+.68)-y)>1.16||movement.obstructed(x,z,y))) return;
    const entity={...spec,y,object:null,stage:taken.has(id)?2:0,readyAt:taken.has(id)?Infinity:0};
    const sector=key(x,z);
    if(!cellMap.has(sector)) cellMap.set(sector,[]);
    cellMap.get(sector).push(entity);
  }

  function build(seed){
    first=true;
    fixedLoot(seed).forEach(resource);
    populate=player=>{
      for(let gx=Math.floor((player.x-148)/wildCell);gx<=Math.floor((player.x+148)/wildCell);gx++){
        for(let gz=Math.floor((player.z-148)/wildCell);gz<=Math.floor((player.z+148)/wildCell);gz++){
          const cell=gx+','+gz;
          if(surveyed.has(cell)) continue;
          surveyed.add(cell);
          wildLoot(seed,gx,gz).forEach(resource);
        }
      }
    };
  }

  function mesh(entity) {
    const visual=entity.kind==='coin'?{root:models.coin(entity.value)}:models.chest();
    const {root}=visual;
    root.position.set(entity.x,entity.y,entity.z);
    root.rotation.y=entity.spin;
    if(entity.kind==='chest') root.scale.setScalar(entity.chestType==='perched'?.97:1.04);
    group.add(root);
    entity.object=visual;
    drawn.add(entity);
  }

  function refresh(player) {
    if(distance(player,previous)<23) return;
    previous=player;
    populate(player);
    live=[];
    const sx=Math.floor(player.x/48),sz=Math.floor(player.z/48);
    for(let gx=sx-3;gx<=sx+3;gx++) for(let gz=sz-3;gz<=sz+3;gz++){
      const entities=cellMap.get(gx+','+gz);
      if(entities) for(const entity of entities) if(distance(player,entity)<126) live.push(entity);
    }
    const visible=new Set(live);
    for(const entity of drawn){
      if(visible.has(entity)) continue;
      group.remove(entity.object.root);
      entity.object=null;
      drawn.delete(entity);
    }
    for(const entity of live){
      if(!entity.object) mesh(entity);
    }
  }

  function heard(perception){
    if(!perception) return;
    const now=getSession().state.seconds;
    const {precision,uncertainty,kind,continuous,highlight}=perception;
    const label=highlight?noiseLabel(kind):precision==='bearing'?'Bruit lointain':'Bruit adverse';
    const signal={...perception,start:now,end:now+(perception.duration??2.3),label,
      color:'#ff666b',remote:true,source:'rival',sound:true};
    if(highlight&&(!continuous||!pulses.some(mark=>mark.memory&&mark.kind===kind&&now-mark.start<4))){
      pulses.push({...signal,continuous:false,memory:true,end:now+byId.hearing.memory});
    }
    const previous=continuous&&pulses.find(mark=>mark.continuous&&mark.source==='rival'&&mark.kind===kind&&
      (precision==='bearing'&&mark.precision==='bearing'?Math.abs(Math.atan2(Math.sin(signal.bearing-mark.bearing),Math.cos(signal.bearing-mark.bearing)))<.34:
        Number.isFinite(mark.x)&&Number.isFinite(signal.x)&&distance(mark,signal)<20));
    if(previous) Object.assign(previous,signal,{uncertainty});
    else pulses.push(signal);
    actors.heard?.(perception);
  }

  function emit(x,y,z,{range=15,duration=4,kind='sound',remote=false,self=false,source='player',fake=false,
    scripted=false,role,continuous=false,error=0}={}) {
    range=soundRange(kind,range);
    if(!Number.isFinite(range)||range<=0||![x,y,z].every(Number.isFinite)) return;
    const session=getSession(), now=session.state.seconds;
    if(self&&!fake&&session.activeEffect('spectre')) return;
    const signal={x,y,z,start:now,end:now+duration,duration,range,kind,color:'#60c7ff',remote,self,source,fake,scripted,
      role:role??session.state.role,continuous,sound:true};
    if(source==='rival'){
      const multiplier=session.activeEffect('hearing')?byId.hearing.hearingMultiplier:1;
      heard(soundPerception(movement.location(),signal,multiplier,regionalHeight,session.state.role));
      return;
    }
    if(error){
      signal.mapX=x+Math.sin(now*6.37)*error;
      signal.mapZ=z+Math.cos(now*3.93)*error;
    }
    const previous=continuous&&pulses.find(mark=>mark.continuous&&mark.source===source&&mark.kind===kind&&mark.fake===fake);
    if(previous) Object.assign(previous,signal);
    else pulses.push(signal);
    actors.signal(signal.mapX===undefined?signal:{...signal,x:signal.mapX,z:signal.mapZ});
  }

  function addMark(at,source,now,lifetime=120,kind='tracks'){
    if(source==='player'&&getSession().activeEffect('spectre')) return;
    const trace=models.trace();
    trace.position.set(at.x,at.y+.050,at.z);
    if(kind==='tracks'){
      trace.material.color.set((source==='rival'||source==='rival-illusion')?'#dca56d':'#bbab79');
      trace.rotation.z=-(at.yaw??at.angle??0);
    }
    group.add(trace);
    marks.push({trace,x:at.x,y:at.y,z:at.z,start:now,lifetime,source,kind,slot:at.slot,yaw:at.yaw??at.angle??null});
  }

  function collect(entity,time) {
    if(entity.pending||time<(entity.retryAt??0)) return;
    if(actors.claimLoot){
      entity.pending=true;
      const current=getSession();
      actors.claimLoot(entity.id,(accepted,reason)=>{
        entity.pending=false;
        if(current!==getSession()) return;
        if(accepted) awardCoin(entity,getSession().state.seconds);
        else entity.retryAt=getSession().state.seconds+(reason==='sync'?.45:2);
      });
    }else awardCoin(entity,time);
  }

  function awardCoin(entity,time){
    const session=getSession();
    entity.stage=2;
    entity.readyAt=entity.renew&&!actors.online?.()?time+74:Infinity;
    if(!actors.online?.()) session.collect(entity.value);
    addMark(entity,'player',time,120,'collect');
    const fly=models.coin(entity.value);
    if(entity.object){fly.position.copy(entity.object.root.position);fly.rotation.copy(entity.object.root.rotation);}
    else fly.position.set(entity.x,entity.y+.58,entity.z);
    group.add(fly);
    tricks.push({fly,start:time,origin:fly.position.clone()});
    emit(entity.x,entity.y,entity.z,{kind:'collect-'+coinTier(entity.value),duration:2.6,self:true});
    if(entity.object) entity.object.root.visible=false;
  }

  function openChest(entity,time) {
    if(entity.stage===0){
      entity.stage=1;
      entity.openedAt=time;
      emit(entity.x,entity.y,entity.z,{kind:chestNoiseKind(entity.chestType),duration:7,self:true});
    }
    engaging=entity;
    return entity;
  }

  function clearOpening(){
    opening=null;
  }

  function interact() {
    if(illusionNear){
      const illusion=illusionNear, now=getSession().state.seconds;
      illusion.end=now;illusionNear=null;
      actors.inspectIllusion?.(illusion);
      emit(illusion.x,illusion.y,illusion.z,{kind:'chest',duration:7,self:true});
      feedback(illusion.kind==='device-copy'?'Dispositif factice':'Coffre factice','falseChest');
      return null;
    }
    if(!near||opening||engaging) return null;
    const time=getSession().state.seconds;
    const wait=chestTypes[near.chestType].openTime;
    if(wait&&near.stage===0) {
      opening={entity:near,end:time+wait,begin:time};
      return null;
    }
    return openChest(near,time);
  }

  function claim(index){
    const spec=engaging?.rewards[index];
    if(!spec||engaging.stage!==1) return false;
    engaging.stage=2;
    if(!actors.online?.()) getSession().reward(spec);
    engaging=null;
    return true;
  }

  function target(range,placement=false) {
    const p=movement.location();
    const cx=-Math.sin(p.yaw),cz=-Math.cos(p.yaw);
    const effective=placement?clamp((1.65/Math.max(.008,-Math.tan(p.pitch)))*.89,1.28,range):range;
    if(!placement) {
      const along=movement.clearDistance(effective);
      const x=p.x+cx*along,z=p.z+cz*along,y=movement.surface(x,z,p.y+5);
      return {x,y,z};
    }
    const x=p.x+cx*effective,z=p.z+cz*effective;
    const y=movement.surface(x,z,range>40?Infinity:p.y+1.35);
    const other=props.some(prop=>prop.item&&Math.hypot(x-prop.x,z-prop.z)<1.9);
    const valid=Number.isFinite(y)&&y>wetAt(x,z)+.03&&!other&&(range>40||Math.abs(y-p.y)<2.9)&&
      movement.clearTo(x,y+.38,z)&&!movement.obstructed(x,z,y);
    return {x,y,z,valid};
  }

  function launch(item,power=0){
    const now=getSession().state.seconds;
    if(item.throwable){
      const player=movement.location();
      const pitch=clamp(player.pitch+.53,-.42,1.08);
      const speed=16+(Math.sqrt(item.range*throwGravity)-16)*power;
      const planar=speed*Math.cos(pitch);
      const vx=-Math.sin(player.yaw)*planar,vz=-Math.cos(player.yaw)*planar;
      const node=models.canister();
      node.position.set(player.x,player.y+1.48,player.z);
      group.add(node);
      throws.push({node,item,vx,vz,vy:speed*Math.sin(pitch),progress:0,last:now});
    }else if(item.placement&&preview?.at.valid){
      install(preview.at,item,now);
      lastInstallation=now;
      clearPreview();
    }
  }

  function install(at,item,now,expire=now+item.duration,remote=false,transferred=false){
    const node=models.device();
    node.scale.setScalar(1.40);node.position.set(at.x,at.y,at.z);
    const art=networkArt(at,item,networkColors[item.effect],movement);
    art.node.add(node);
    group.add(art.node);
    const prop={...at,item:item.id,id:at.id??'network-'+(++networkIndex),type:item.effect,remote,radius:item.radius,expire,node:art.node,
      dispose:art.dispose,ready:now+(item.effect==='dome'?item.delay:.45),last:-Infinity,name:item.name};
    if(item.effect==='tower'){
      const beacon=models.device();
      beacon.position.set(at.x,at.y+item.height,at.z);
      beacon.scale.setScalar(3.2);
      art.node.add(beacon);
      prop.beacon=beacon;
    }
    if(item.effect==='dome'){
      const geometry=new T.CylinderGeometry(item.radius,item.radius,item.height,64,1,true);
      const material=new T.MeshBasicMaterial({color:networkColors.dome,transparent:true,opacity:.08,side:T.DoubleSide,depthWrite:false,wireframe:false});
      const curtain=new T.Mesh(geometry,material);
      curtain.position.set(at.x,at.y+item.height/2,at.z);
      art.node.add(curtain);
      prop.curtain=curtain;
      prop.dispose=()=>{art.dispose();geometry.dispose();material.dispose();};
    }
    props.push(prop);
    if(!remote&&!transferred){
      emit(at.x,at.y,at.z,{range:item.noise??400,kind:'network',duration:6,self:true});
      if(item.id!=='banish') actors.install?.(prop);
    }
    return prop;
  }

  function impact(shot,ground,clock){
    const {item,node}=shot;
    const {x,z}=node.position;
    node.rotation.set(0,.35,0);
    const prop={type:'smoke',x,y:ground,z,start:clock,radius:item.radius,expire:clock+item.duration};
    cloud(prop,node);
    actors.smoke?.(prop);
  }

  function cloud(prop,node){
    const {x,y,z,radius,start,expire}=prop;
    const vapor=smokeCloud(x,y,z,radius,expire-start,start,(px,pz)=>movement.surface(px,pz,y+18));
    const holder=new T.Group();
    holder.add(node,vapor.point);
    group.add(holder);
    props.push({...prop,node:holder,vapor});
    if(!prop.remote) emit(x,y,z,{range:600,kind:'explosion',duration:7,self:true});
  }

  function deployReady(){
    const now=getSession().state.seconds;
    const delay=Math.max(0,lastInstallation+30-now);
    return {room:deviceList().length<5,delay};
  }

  function smokeDepth(at,cloud){
    if(!cloud.vapor||getSession().state.seconds>=cloud.expire) return 0;
    const depth=cloud.radius-distance(at,cloud);
    if(depth<=0) return 0;
    const floor=movement.surface(at.x,at.z,Math.min(at.y,cloud.y+18));
    return at.y>floor+17||at.y<floor-5?0:depth;
  }

  function deviceList(){
    const now=getSession().state.seconds;
    return props.filter(prop=>prop.item&&!prop.remote&&!prop.spent&&prop.expire>now);
  }

  function manage(id,mode,seconds=0){
    const session=getSession(), prop=deviceList().find(record=>record.id===id);
    if(!prop) return false;
    prop.schedule=null;
    if(mode==='remove'){prop.expire=session.state.seconds;actors.manage?.(id,mode,seconds);return true;}
    prop.disabled=mode==='pause';
    if(mode==='time') prop.schedule={mode,at:session.state.seconds+clamp(seconds,1,180)};
    if(mode==='cycle') prop.schedule={mode,at:session.state.cycle+1};
    actors.manage?.(id,mode,seconds);
    return true;
  }

  function inversion(){
    const cycle=getSession().state.cycle;
    for(const prop of deviceList()){
      if(prop.schedule?.mode==='cycle'&&prop.schedule.at<=cycle) prop.schedule=null;
    }
  }

  function placeIllusion(at,kind,now,duration,model){
    const node=model??(kind==='falseChest'?models.chest().root:camouflage(kind));
    node.position.set(at.x,at.y,at.z);
    group.add(node);
    const illusion={...at,node,id:at.id??'illusion-'+(++illusionIndex),kind,end:now+duration};
    illusions.push(illusion);
    return illusion;
  }

  function falseChest(at,item,now){
    const existing=illusions.filter(entry=>entry.kind==='falseChest'&&entry.end>now);
    if(existing.length>=item.limit) return false;
    const illusion=placeIllusion(at,'falseChest',now,item.duration);
    actors.illusions?.(item.id,[illusion]);
    return true;
  }

  function mimicTarget(item){
    const player=movement.location();
    const entity=[...live.filter(entity=>entity.kind==='chest'&&entity.stage===0),...deviceList()]
      .map(entry=>({entry,d:distance(entry,player)}))
      .filter(({entry,d})=>d<item.range&&((-Math.sin(player.yaw)*(entry.x-player.x)-Math.cos(player.yaw)*(entry.z-player.z))/Math.max(.1,d))>.79
        &&movement.clearTo(entry.x,entry.y+.5,entry.z))
      .sort((a,b)=>a.d-b.d)[0];
    const view=movement.view(), candidates=[];
    scene.traverseVisible(node=>{if(node.userData.mimic) candidates.push(node);});
    const origin=new T.Vector3(view.x,view.y,view.z);
    const dir=new T.Vector3(-Math.sin(view.yaw)*Math.cos(view.pitch),Math.sin(view.pitch),-Math.cos(view.yaw)*Math.cos(view.pitch));
    const ray=new T.Raycaster(origin,dir,0,Math.min(item.range,entity?.d??Infinity));
    const hit=ray.intersectObjects(candidates,false).find(result=>movement.clearTo(result.point.x,result.point.y,result.point.z,origin));
    if(!hit) return entity?.entry;
    const matrix=new T.Matrix4();
    hit.object.getMatrixAt(hit.instanceId,matrix);
    matrix.premultiply(hit.object.matrixWorld);
    const position=new T.Vector3().setFromMatrixPosition(matrix), color=new T.Color();
    hit.object.getColorAt(hit.instanceId,color);
    const lift=position.y-movement.surface(position.x,position.z,position.y+.5);
    matrix.setPosition(0,lift,0);
    return {x:position.x,y:position.y,z:position.z,copy:{matrix,color,geometry:hit.object.geometry,material:hit.object.material}};
  }

  function mimic(original,item,now){
    const copies=[];
    for(let i=0,placed=0;i<30&&placed<item.count;i++){
      const radius=item.radius*(.18+(i%7)*.11),angle=i*2.399963;
      const at=movement.destination({x:original.x+Math.cos(angle)*radius,z:original.z+Math.sin(angle)*radius});
      if(!at) continue;
      let node;
      if(original.copy){
        const {matrix,color,geometry,material}=original.copy;
        node=new T.InstancedMesh(geometry,material,1);
        node.setMatrixAt(0,matrix);node.setColorAt(0,color);
      }else node=original.item?models.device():models.chest().root;
      copies.push(placeIllusion(at,original.copy?'scenery-copy':original.item?'device-copy':'chest-copy',now,item.duration,node));
      placed++;
    }
    if(copies.length) actors.illusions?.(item.id,copies);
  }

  function serviceNetwork(prop,now){
    if(prop.schedule?.mode==='time'&&now>=prop.schedule.at) prop.schedule=null;
    if(prop.curtain) prop.curtain.visible=enabled(prop,now);
    if(prop.beacon) prop.beacon.position.y=prop.y+byId.tower.height+Math.sin(now*1.9)*.8;
    if(prop.remote||!enabled(prop,now)) return;
    if(actors.jammed()&&prop.type==='watch') return;
    const real=actors.positions().filter(enemy=>!enemy.hidden&&(prop.type!=='watch'||!enemy.crawling)&&
      distance(prop,enemy)<=prop.radius&&enemy.y-prop.y<=(byId[prop.item].height??(prop.type==='watch'?Infinity:9))&&enemy.y>=prop.y-12);
    const contacts=[...real,...actors.decoys().filter(at=>distance(prop,at)<=prop.radius)];
    const target=contacts.sort((a,b)=>distance(prop,a)-distance(prop,b))[0];
    const within=real.length>0;
    if(prop.type==='tower') return;
    if(prop.type==='antiAir'||prop.type==='dome'){
      if(within&&now-prop.last>.26){prop.last=now;actors.hit(prop.type,prop,now);}
      return;
    }
    if(prop.type==='banish'){
      if(!within||!prop.destination){prop.entered=null;return;}
      prop.entered??=now;
      if(now-prop.entered<byId.banish.delay) return;
      const safe=movement.destination(prop.destination);
      if(!safe||!actors.hit('banish',{...safe,id:prop.id},now)) return;
      prop.spent=true;prop.expire=now+.10;
      for(const at of [prop,safe]) emit(at.x,at.y,at.z,{range:byId.banish.triggerNoise,kind:'banish',duration:6,self:true});
      feedback('Piège de déportation déclenché',prop.item);
      return;
    }
    if(prop.type==='watch'){
      const watch=byId.watch;
      if(target&&now-prop.last>=watch.sweep){
        prop.last=now;
        const radius=watch.contactRadius;
        const cells=new Set();
        for(const actor of contacts){
          const x=Math.round(actor.x/radius)*radius,z=Math.round(actor.z/radius)*radius,key=x+','+z;
          if(cells.has(key)) continue;
          cells.add(key);
          pulses.push({kind:'network-fix',x,z,radius,start:now,end:now+watch.sweep+.2,color:'#87e0cb',remote:true});
        }
      }
    }else if(prop.type==='slow'){
      if(within&&now-prop.last>.26){
        prop.last=now;actors.hit('slow',prop,now);
      }
    }else if(prop.type==='net'&&target){
      prop.spent=true;prop.expire=now+.10;
      if(real.includes(target)) actors.hit('net',prop,now);
      else actors.manage?.(prop.id,'remove',0);
      emit(target.x,target.y,target.z,{range:500,kind:'net',duration:6,self:true});
      pulses.push({kind:'net-trip',x:prop.x,z:prop.z,radius:14,start:now,end:now+8,label:'Filet déclenché',color:'#f9ba82'});
      feedback('Filet déclenché',prop.item);
    }
  }

  function advanceThrows(clock){
    for(let i=throws.length-1;i>=0;i--){
      const shot=throws[i], p=shot.node.position;
      const elapsed=Math.min(3,clock-shot.last);
      shot.last=clock;
      const slices=Math.max(1,Math.ceil(elapsed*120));
      const dt=elapsed/slices;
      for(let n=0;n<slices;n++){
        const distance=Math.hypot(shot.vx,shot.vz)*dt;
        const fraction=distance>0?Math.min(1,(shot.item.range-shot.progress)/distance):0;
        const x=p.x+shot.vx*dt*fraction,z=p.z+shot.vz*dt*fraction;
        const y=p.y+(shot.vy-throwGravity*dt*.5)*dt;
        shot.vy-=throwGravity*dt;
        const end=movement.projectileSurface(x,z,Math.max(p.y,y)+.12);
        const landed=y<=end+.12;
        if(landed||Math.max(Math.abs(x),Math.abs(z))>=worldEdge){
          const ground=landed?end:movement.surface(p.x,p.z,p.y);
          if(landed) p.set(x,ground+.12,z);
          else p.y=ground+.12;
          impact(shot,ground,clock);
          throws.splice(i,1);
          break;
        }
        if(distance>0&&movement.solidAt(x,y,z)){
          shot.vx=shot.vz=0;
          shot.vy=Math.min(-.3,shot.vy*.35);
        }else{
          p.set(x,y,z);
          shot.progress=Math.min(shot.item.range,shot.progress+distance*fraction);
        }
        shot.node.rotation.x+=dt*8;
        shot.node.rotation.z+=dt*4.6;
      }
    }
  }

  function footsteps(player,active){
    const walked=footPosition?distance(footPosition,player):0;
    footPosition=player;
    const session=getSession(), landing=movement.landing();
    if(!active||player.crawling||walked>2){footTravel=0;return;}
    if(landing) emit(player.x,player.y,player.z,{range:Math.min(190,landing*5),kind:'landing',duration:4,self:true});
    if(player.thrusting){
      if(session.state.seconds-jetNoiseAt>.22){
        jetNoiseAt=session.state.seconds;
        emit(player.x,player.y,player.z,{kind:'jetpack',duration:.9,self:true,continuous:true});
      }
      return;
    }
    if(!player.grounded||player.speed<soundTuning.quietSpeed) return;
    const running=movement.stamina().running;
    const turbo=session.activeEffect('turbo');
    footTravel+=walked;
    if(footTravel<(running||turbo?soundTuning.runningStep:soundTuning.walkingStep)) return;
    footTravel=0;
    addMark(player,'player',session.state.seconds,62);
    emit(player.x,player.y,player.z,{duration:1.8,
      kind:turbo?'turbo':running?'sprint':'walk',self:true,continuous:true});
  }

  function placePreview(item){
    if(item.placement){
      const {room,delay}=deployReady();
      if(!room||delay) return false;
    }
    preview={item,at:previewTarget(item)};
    return true;
  }

  function previewTarget(item){
    if(item.id==='blink'){
      const at=movement.destination(movement.blinkTarget(item.range));
      return at?{...at,valid:true}:{valid:false};
    }
    const at=target(item.range,true);
    const blockedFlag=at.valid&&!allowsFlagDefense(item,at,deviceList());
    return {...at,blockedFlag,valid:at.valid&&!blockedFlag};
  }

  function clearPreview(){
    preview=null;
    for(const node of Object.values(previewModels)) node.visible=false;
  }

  function reset(seed){
    for(const entity of drawn) group.remove(entity.object.root);
    for(const {trace} of marks){group.remove(trace);trace.material.dispose();}
    for(const {fly} of tricks) group.remove(fly);
    for(const prop of props){group.remove(prop.node);prop.vapor?.dispose();prop.dispose?.();}
    for(const shot of throws) group.remove(shot.node);
    for(const illusion of illusions) group.remove(illusion.node);
    illusions.length=0;illusionNear=null;
    cellMap.clear();
    drawn.clear();
    surveyed.clear();
    marks.length=pulses.length=props.length=tricks.length=throws.length=0;
    footPosition=null;
    footTravel=0;
    previous={x:Infinity,z:Infinity};
    live=[];
    lastInstallation=jetNoiseAt=-Infinity;networkIndex=0;
    opening=engaging=near=null;
    clearPreview();taken.clear();
    build(seed);
  }

  function update(time,active) {
    const session=getSession();
    if(!first) build(session.state.seed);
    const clock=session.state.seconds;
    const player=movement.location();
    refresh(player);
    footsteps(player,active);
    advanceThrows(clock);
    let next=null,best=Infinity;
    for(const entity of live){
      const {object,kind}=entity;
      const d=distance(entity,player);
      const dy=Math.abs(player.y-entity.y);
      if(kind==='coin'){
        if(entity.stage===2&&clock>=entity.readyAt) entity.stage=0;
        object.root.visible=entity.stage===0&&d<93;
        if(!object.root.visible) continue;
        object.root.position.y=entity.y+(coinTier(entity.value)==='pouch'?.32:.58)+Math.sin(time*3.1+entity.spin)*.103;
        object.root.rotation.y=entity.spin+time*(coinTier(entity.value)==='pouch'?1.13:2.45);
        if(active&&d<coinReach&&dy<1.38&&
          movement.clearTo(entity.x,object.root.position.y,entity.z)) collect(entity,clock);
      }else{
        object.root.visible=d<122&&!(actors.online?.()&&entity.stage===2);
        const t=entity.stage===0?0:clamp((clock-entity.openedAt)*3.95,0,1);
        object.hinge.rotation.x=-1.24*(1-(1-t)**3);
        object.shine.visible=entity.stage===1;
        if(!active||entity.stage===2||dy>1.55||d>2.65||d>best) continue;
        const front=((entity.x-player.x)*-Math.sin(player.yaw)+(entity.z-player.z)*-Math.cos(player.yaw))/Math.max(.1,d);
        const angle=Math.atan2(entity.y+.52-player.y-1.68,Math.max(d,.2));
        if(d>1.25&&(front<.58||Math.abs(angle-player.pitch)>.75)) continue;
        if(!movement.clearTo(entity.x,entity.y+.54,entity.z)) continue;
        best=d;next=entity;
      }
    }
    illusionNear=null;
    for(let i=illusions.length-1;i>=0;i--){
      const illusion=illusions[i],d=distance(illusion,player);
      if(clock>=illusion.end){group.remove(illusion.node);illusions.splice(i,1);continue;}
      illusion.node.visible=d<135;
      if((illusion.remote||!actors.online?.()&&illusion.kind!=='falseChest')&&illusion.kind!=='scenery-copy'&&d<2.2&&movement.clearTo(illusion.x,illusion.y+.45,illusion.z)) illusionNear=illusion;
    }
    near=next;
    let opened=null;
    if(opening){
      if(!active||distance(opening.entity,player)>3.2) clearOpening();
      else if(clock>=opening.end){
        opened=openChest(opening.entity,clock);
        clearOpening();
      }
    }
    for(const node of Object.values(previewModels)) node.visible=false;
    if(preview&&active) {
      const at=previewTarget(preview.item);
      preview.at=at;
      const model=previewModels[preview.item.id]??ghost;
      model.visible=Number.isFinite(at.x);
      if(model.visible){
        model.position.set(at.x,at.y+.07,at.z);
        if(model!==destinationRing) model.rotation.y=player.yaw;
        models.ghostMaterial.color.set(at.valid?'#dce7a8':'#d7836b');
      }
    }

    for(let i=marks.length-1;i>=0;i--){
      const mark=marks[i],age=clock-mark.start;
      if(age>=mark.lifetime){
        group.remove(mark.trace);mark.trace.material.dispose();marks.splice(i,1);
        continue;
      }
      const highlighting=session.activeEffect('tracks')&&mark.source!=='player'&&mark.source!=='player-illusion';
      const reach=highlighting?byId.tracks.radius:mark.kind==='tracks'?26:31;
      mark.trace.visible=distance(mark,movement.view())<reach;
      mark.trace.material.opacity=(highlighting?.90:.67)*(1-age/mark.lifetime)+.08;
      mark.trace.material.color.set(highlighting?(mark.source==='rival-illusion'&&distance(mark,player)<=byId.tracks.identifyRange?
        '#ca94df':age<12?'#fff1a7':age<38?'#ffc57d':'#b99b83'):(mark.source==='rival'||mark.source==='rival-illusion')?'#dca56d':'#bbab79');
      mark.trace.scale.setScalar((highlighting?1.65:1)+Math.max(0,1-age*2.8)*.70);
    }
    for(let i=pulses.length-1;i>=0;i--){
      if(clock>=pulses[i].end) pulses.splice(i,1);
    }
    for(let i=tricks.length-1;i>=0;i--){
      const trick=tricks[i],t=clamp((clock-trick.start)/.26,0,1);
      if(t>=1){
        group.remove(trick.fly);tricks.splice(i,1);
        continue;
      }
      point.set(player.x,player.y+1.34,player.z);
      trick.fly.position.copy(trick.origin).lerp(point,t*t);
      trick.fly.position.y+=Math.sin(t*Math.PI)*.61;
      trick.fly.scale.setScalar(1-t*.54);
      trick.fly.rotation.y+=.13;
    }
    for(let i=props.length-1;i>=0;i--){
      const prop=props[i];
      if(clock>=prop.expire){
        group.remove(prop.node);prop.vapor?.dispose();prop.dispose?.();props.splice(i,1);
        continue;
      }
      if(prop.vapor){
        prop.vapor.animate(clock);
        continue;
      }
      serviceNetwork(prop,clock);
    }
    return opened;
  }

  return {update,reset,interact,claim,engaging:()=>engaging,pending:()=>opening,near:()=>illusionNear?{illusion:true,chestLike:illusionNear.kind!=='device-copy'}:near,preview:()=>preview,placePreview,
    removeLoot(id){
      taken.add(id);
      for(const bucket of cellMap.values()){
        const entity=bucket.find(value=>value.id===id);
        if(entity){entity.stage=2;entity.readyAt=Infinity;break;}
      }
    },
    receiveSmoke(at){
      const y=movement.surface(at.x,at.z,at.y+3),time=getSession().state.seconds;
      if(!Number.isFinite(y)) return;
      const node=models.canister();node.position.set(at.x,y,at.z);
      cloud({...at,y,start:time,expire:time+byId.smoke.duration,radius:byId.smoke.radius,type:'smoke',remote:true},node);
    },
    hostileSmoke(at){return props.some(prop=>prop.remote&&actors.hostile(prop.slot)&&smokeDepth(at,prop)>0);},
    clearContactIntel(){
      for(let index=pulses.length-1;index>=0;index--){
        if(pulses[index].source==='rival'||['network-fix','opponent-reveal','reciprocal-fix'].includes(pulses[index].kind)) pulses.splice(index,1);
      }
    },
    clearPreview,clearOpening,deployReady,launch,emit,target,addMark,deviceList,manage,inversion,falseChest,mimicTarget,mimic,
    illusionCount:kind=>illusions.filter(entry=>!entry.remote&&entry.kind===kind&&entry.end>getSession().state.seconds).length,
    heard,
    traceSignals(player,range,now,memory){
      return marks.filter(mark=>['rival','rival-illusion'].includes(mark.source)&&(mark.slot===undefined||actors.hostile(mark.slot))&&distance(mark,player)<=range&&now-mark.start<=memory)
        .slice(-28).map(mark=>{
          const identified=distance(mark,player)<=byId.tracks.identifyRange;
          const illusory=identified&&mark.source==='rival-illusion';
          return {kind:'trace',x:mark.x,z:mark.z,yaw:mark.yaw,illusory,identified,
            color:illusory?'#ca94df':now-mark.start<15?'#ffcf76':'#b89f81',
            start:mark.start,end:Math.min(mark.start+mark.lifetime,mark.start+memory)};
        });
    },
    restoreOnline(networks,decoys,slot){
      const now=getSession().state.seconds;
      const owned=new Set(), other=new Set();
      for(const entry of networks){
        if(!byId[entry.type]?.placement) continue;
        const remote=entry.owner!==slot, id=remote?entry.id:entry.id.slice(2);
        (remote?other:owned).add(id);
        const existing=props.find(prop=>prop.id===id&&prop.remote===remote);
        const prop=existing??install({...entry,id},byId[entry.type],now,entry.expire,remote,true);
        Object.assign(prop,{expire:entry.expire,disabled:!!entry.disabled,ready:entry.ready,schedule:entry.nextTurn?{mode:'cycle',at:getSession().state.cycle+1}:null});
        if(!remote) networkIndex=Math.max(networkIndex,Number(id.split('-').at(-1)));
      }
      for(const prop of props){
        if(prop.item&&!(prop.remote?other:owned).has(prop.id)) prop.expire=now;
      }
      const restored=new Set();
      for(const entry of decoys){
        const remote=entry.owner!==slot, id=remote?entry.id:entry.id.slice(2);
        restored.add(id);
        if(illusions.some(illusion=>illusion.id===id&&!!illusion.remote===remote)) continue;
        const node=entry.kind==='device-copy'?models.device():entry.kind==='scenery-copy'?camouflage('stone'):models.chest().root;
        placeIllusion({...entry,id,remote},entry.kind,now,entry.expire-now,node);
        if(!remote) illusionIndex=Math.max(illusionIndex,Number(id.split('-').at(-1)));
      }
      for(const illusion of illusions) if(!restored.has(illusion.id)) illusion.end=now;
    },
    remoteInstall(at){
      const now=getSession().state.seconds;
      install(at,byId[at.type],now,at.expire,true);
    },
    markSpent(id){const prop=deviceList().find(record=>record.id===id);if(prop) prop.expire=getSession().state.seconds;},
    remoteManage(id,mode,ready){
      const prop=props.find(entry=>entry.item&&entry.id===id);
      if(!prop) return;
      if(mode==='remove') prop.expire=getSession().state.seconds;
      prop.disabled=mode==='pause';
      if(Number.isFinite(ready)) prop.ready=ready;
      if(mode==='activate') prop.schedule=null;
    },
    remoteIllusions(list){
      const now=getSession().state.seconds;
      for(const at of list){
        if(at.expire<=now||illusions.some(illusion=>illusion.id===at.id&&illusion.remote)) continue;
        const model=at.kind==='device-copy'?models.device():at.kind==='scenery-copy'?camouflage('stone'):models.chest().root;
        placeIllusion({...at,remote:true},at.kind,now,at.expire-now,model);
      }
    },
    illusionInspected(id,at,kind,own){
      const now=getSession().state.seconds;
      const illusion=illusions.find(entry=>entry.id===id&&!!entry.remote!==own);
      if(illusion) illusion.end=now;
      if(!own) return;
      const duration=kind==='falseChest'?byId.falseChest.reveal:byId.mimic.reveal;
      pulses.push({kind:'opponent-reveal',x:at.x,z:at.z,start:now,end:now+duration,color:'#f69390',remote:true});
      feedback(kind==='falseChest'?'Le rival a ouvert ton faux coffre':'Le rival a examiné un leurre','falseChest');
    },
    deployBanish(at,to){
      const {room,delay}=deployReady();
      if(!room||delay||!allowsFlagDefense(byId.banish,at,deviceList())||!movement.destination(at)||distance(at,to)>byId.banish.destinationRange||!movement.destination(to)||!getSession().use('banish')) return false;
      const now=getSession().state.seconds;
      const prop=install(at,byId.banish,now);
      prop.destination=to;actors.install?.(prop);lastInstallation=now;clearPreview();return true;
    },
    adopt(device){
      if(deviceList().length>=5||!byId[device.type]?.placement||!allowsFlagDefense(byId[device.type],device,deviceList())) return false;
      const now=getSession().state.seconds;
      return install({...device,id:undefined},byId[device.type],now,Math.min(device.expire,now+byId[device.type].duration),false,actors.online?.()).id;
    },
    rivalInteraction(at,now){
      const illusion=illusions.find(entry=>entry.end>now&&distance(entry,at)<2.2&&Math.abs(at.y-entry.y)<1.9);
      if(illusion){
        illusion.end=now;
        if(illusion.kind!=='scenery-copy'){
          pulses.push({kind:'opponent-reveal',x:at.x,z:at.z,start:now,end:now+(illusion.kind==='falseChest'?byId.falseChest.reveal:byId.mimic.reveal),color:'#f69390',remote:true});
          emit(at.x,at.y,at.z,{kind:'chest',source:'rival',duration:6});
          feedback('Le rival a ouvert ton faux coffre','falseChest');
        }
        return true;
      }
      const chest=live.find(entity=>entity.kind==='chest'&&entity.stage===0&&distance(entity,at)<2.2&&
        Math.abs(at.y-entity.y)<1.9&&(entity.rivalAt??-Infinity)<now-70);
      if(!chest) return false;
      chest.rivalAt=now;
      emit(chest.x,chest.y,chest.z,{kind:chestNoiseKind(chest.chestType),source:'rival',duration:6});
      return true;
    },
    closeChest(){engaging=null;},
    inSmoke(at){return props.some(cloud=>smokeDepth(at,cloud)>0);},
    smokeBetween(from,to){
      const dx=to.x-from.x,dz=to.z-from.z,span=dx*dx+dz*dz;
      return props.some(cloud=>{
        if(!cloud.vapor) return false;
        const t=span?clamp(((cloud.x-from.x)*dx+(cloud.z-from.z)*dz)/span,0,1):0;
        return smokeDepth({x:from.x+dx*t,y:from.y+(to.y-from.y)*t,z:from.z+dz*t},cloud)>0;
      });
    },
    smokeCover(){return this.smokeAt(movement.location())*.52;},
    smokeAt(player){
      const now=getSession().state.seconds;
      let cover=0;
      for(const cloud of props){
        const depth=smokeDepth(player,cloud);
        if(!depth) continue;
        const density=clamp(depth/(cloud.radius*.44),0,1);
        cover=Math.max(cover,density*clamp((now-cloud.start)*2.1,0,1)*clamp((cloud.expire-now)/3.3,0,1)*.91);
      }
      return cover;
    },
    signals(){
      const player=movement.location();
      const now=getSession().state.seconds;
      const current=live.filter(entity=>entity.kind==='chest'&&entity.stage!==2&&distance(player,entity)<13)
        .map(entity=>({kind:'chest',x:entity.x,z:entity.z,color:'#eed093'}));
      const areas=deviceList().map(prop=>({kind:'network-zone',id:prop.id,x:prop.x,z:prop.z,radius:prop.radius,
        color:networkColors[prop.type],type:prop.type,destination:prop.destination,label:prop.name,disabled:!!prop.disabled||!!prop.schedule,schedule:prop.schedule,start:now,end:prop.expire}));
      if(preview?.item.id==='blink') current.push({kind:'aim-zone',x:player.x,z:player.z,radius:byId.blink.range,color:'#afe4df'});
      if(preview?.item.id==='blink'&&preview.at.valid) current.push({kind:'aim-point',x:preview.at.x,z:preview.at.z,color:'#b3f0e2'});
      return current.concat(pulses.filter(signal=>signal.remote||signal.self||signal.source==='player').map(signal=>
        signal.mapX===undefined?signal:{...signal,x:signal.mapX,z:signal.mapZ}),areas);
    },
  };
}
