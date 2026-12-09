import { clamp, mix, v } from './geometry.js';
import { blocksGameShortcut } from './game-input.js';
import { byId } from './catalog.js';
import { start, viewPlaces } from './land.js';
import { placeNear, wetAt, worldEdge } from './regions.js';

const keyMap = {
  KeyW:'forward',KeyZ:'forward',ArrowUp:'forward',
  KeyS:'back',ArrowDown:'back',
  KeyA:'left',KeyQ:'left',ArrowLeft:'left',
  KeyD:'right',ArrowRight:'right',
  Space:'jump',KeyC:'low',
};
const rockFoot=[[.22,0],[-.22,0],[0,.22],[0,-.22]];

export function explorer(camera,canvas,height,obstacles,surfaces) {
  const keys=new Set();
  const touch=new Map();
  const intro=document.querySelector('#intro');
  const enter=document.querySelector('#enter');
  const label=document.querySelector('#enter-label');
  const status=document.querySelector('#status');
  const recenter=document.querySelector('#recenter');
  const touchBar=document.querySelector('#touch');
  const crawlTouch=document.querySelector('#crawl-touch');
  const pauseButton=document.querySelector('#pause');
  const place=document.querySelector('#place p');
  const heading=document.querySelector('#heading');
  const coarse=matchMedia('(pointer:coarse)').matches;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const player={...start,y:height(start.x,start.z),vertical:0,vx:0,vz:0,walk:0,feet:true};
  let active=false, started=false, drag=null, hasLock=false, lastPlace=null, wantsJump=false;
  let cameraY=player.y+1.68;
  let menuHandler=null, recoveryDelay=0, exhausted=false;
  let stamina=100, sprintEnabled=false, running=false, crawling=false, crouching=false;
  let slideTime=0, slideLock=false, breath=0, landing=0, glide=0, jetpack=false, pull=null, observer=null;
  let fuel=byId.jetpack.fuel, fuelDelay=0, impulse=null, barrier=null, viewBlend=false;
  const projection=v();
  const viewPoint=v();
  let attributes={capacity:100,recovery:1,jump:1,speed:1,sensitivity:1};

  function activeState(value) {
    active=value;
    started ||= value;
    if(!value) {
      keys.clear();
      touch.clear();
      wantsJump=false;
      drag=null;
      player.vx=player.vz=0;
    }
    document.body.classList.toggle('exploring',value);
    intro.inert=value;
    touchBar.hidden=!(coarse&&value);
    pauseButton.hidden=!value;
    recenter.hidden=!started||value;
    status.hidden=true;
    label.textContent=value||started?'Reprendre l’essai solo':'Essai solo dans la forêt';
  }

  function allowDrag() {
    if(!active || coarse || status.textContent==='WebGL indisponible.') return;
    status.textContent='Glisse avec la souris pour regarder autour de toi.';
    status.hidden=false;
  }

  function tryLock(){
    if(coarse) return;
    if(typeof canvas.requestPointerLock!=='function') {
      allowDrag();
      return;
    }
    try {
      const result=canvas.requestPointerLock();
      if(result?.catch) result.catch(allowDrag);
    } catch { allowDrag(); }
  }

  function pause(focus = true) {
    activeState(false);
    if(document.pointerLockElement===canvas) document.exitPointerLock();
    if(focus) enter.focus({preventScroll:true});
  }

  function resume(lock=true) {
    activeState(true);
    canvas.focus({preventScroll:true});
    if(lock) tryLock();
    else if(!coarse){status.textContent='Clique dans la vue pour contrôler la caméra.';status.hidden=false;}
  }

  function reset(){
    Object.assign(player,start,{y:height(start.x,start.z),vertical:0,vx:0,vz:0,walk:0,feet:true});
    cameraY=player.y+1.68;
    crouching=false;
    wantsJump=false;
    slideTime=breath=landing=glide=0;jetpack=false;
    pull=observer=impulse=null;
    fuel=byId.jetpack.fuel;fuelDelay=0;barrier=null;viewBlend=false;
    sprintEnabled=running=false;
    setCrawl(false);
    aim(0);
  }

  recenter.addEventListener('click',reset);
  pauseButton.addEventListener('click',()=> (menuHandler??pause)());
  document.addEventListener('pointerlockerror',allowDrag);
  document.addEventListener('pointerlockchange',()=>{
    const locked=document.pointerLockElement===canvas;
    if(locked) status.hidden=true;
    if(hasLock&&!locked&&active) (menuHandler??pause)();
    hasLock=locked;
  });
  window.addEventListener('blur',()=>{
    keys.clear();
    touch.clear();
    wantsJump=false;
    drag=null;
  });
  window.addEventListener('keydown',e=>{
    if(blocksGameShortcut(e)) return;
    if(e.code==='Escape'&&active){e.preventDefault();(menuHandler??pause)();return;}
    if(e.code==='KeyR'&&!attributes.noReset&&started&&!e.repeat&&!document.querySelector('dialog[open]')) {reset();return;}
    if(active&&e.code==='KeyX'){
      e.preventDefault();
      if(!e.repeat) setCrawl(!crawling);
      return;
    }
    if(active&&(e.code==='ShiftLeft'||e.code==='ShiftRight')){
      e.preventDefault();
      if(!e.repeat) toggleSprint();
      return;
    }
    if(!active||!keyMap[e.code]) return;
    if(e.target instanceof HTMLButtonElement && (e.code==='Space'||e.code==='Enter')) return;
    e.preventDefault();
    keys.add(e.code);
    if(e.code==='Space'&&!e.repeat) wantsJump=true;
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  canvas.addEventListener('pointerdown',e=>{
    if(!active||document.pointerLockElement===canvas) return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    try {canvas.setPointerCapture(e.pointerId);}
    catch(error){if(error.name!=='InvalidStateError') throw error;}
    if(!coarse && e.button===0) tryLock();
  });
  canvas.addEventListener('pointerup',()=>{drag=null;});
  canvas.addEventListener('pointercancel',()=>{drag=null;});
  canvas.addEventListener('pointermove',e=>{
    if(!active||!drag||e.pointerId!==drag.id) return;
    turn(e.clientX-drag.x,e.clientY-drag.y,.0034);
    drag.x=e.clientX;
    drag.y=e.clientY;
  });
  document.addEventListener('mousemove',e=>{
    if(active&&document.pointerLockElement===canvas) turn(e.movementX,e.movementY,.00225);
  });
  for(const button of touchBar.querySelectorAll('button')){
    button.addEventListener('pointerdown',e=>{
      e.preventDefault();
      if(button.dataset.move==='sprint'){toggleSprint();return;}
      if(button===crawlTouch){setCrawl(!crawling);return;}
      touch.set(e.pointerId,button.dataset.move);
      button.setPointerCapture(e.pointerId);
      if(button.dataset.move==='jump') wantsJump=true;
    });
    for(const name of ['pointerup','pointercancel','lostpointercapture']){
      button.addEventListener(name,e=>touch.delete(e.pointerId));
    }
  }

  function turn(dx,dy,scale){
    const adjusted=scale*attributes.sensitivity/Math.sqrt(camera.zoom)*(attributes.steady&&camera.zoom>1?.62:1);
    const view=observer??player;
    view.yaw-=dx*adjusted;
    view.pitch=clamp(view.pitch-dy*adjusted,-1.34,1.39);
  }

  function toggleSprint(){
    sprintEnabled=!sprintEnabled&&(!exhausted||attributes.turbo);
  }

  function setCrawl(value){
    if(value&&(!player.feet||jetpack||glide||player.y<wetAt(player.x,player.z)+.02)) return;
    crawling=value;
    crawlTouch.setAttribute('aria-pressed',String(value));
    if(value){sprintEnabled=running=false;slideTime=0;}
  }

  function floor(x,z,foot) {
    let y=Math.max(height(x,z),wetAt(x,z)-.66);
    for(const {left,right,front,back,getHeight,contains} of surfaces){
      if(x<left||x>right||z<front||z>back) continue;
      if(contains&&!contains(x,z)) continue;
      const top=getHeight(x,z);
      if(top>=y&&top<=foot+.48) y=top;
    }
    for(const obj of obstacles.nearby(x,z)){
      if(!obj.rockHeight||obj.top<y) continue;
      const top=obj.rockHeight(x,z);
      if(top>=y&&top<=foot+.48) y=top;
    }
    return y;
  }

  function blocked(x,z,y) {
    const radius=.27;
    for(const obj of obstacles.nearby(x,z)){
      if(y>=obj.top-.105||y+1.55<=obj.bottom) continue;
      if(obj.rockHeight){
        if(obj.rockHeight(x,z)>y+.39) return true;
        for(const [a,b] of rockFoot){
          if(obj.rockHeight(x+a,z+b)>y+.54) return true;
        }
      }else if(obj.contains){
        if(obj.contains(x,z,y,radius)) return true;
      } else if(obj.r!==undefined){
        if((x-obj.x)**2+(z-obj.z)**2<(radius+obj.r)**2) return true;
      } else if(x>obj.left-radius&&x<obj.right+radius&&z>obj.front-radius&&z<obj.back+radius) {
        return true;
      }
    }
    return false;
  }

  function rayClear(x,y,z,origin=camera.position) {
    const dx=x-origin.x,dy=y-origin.y,dz=z-origin.z;
    const count=Math.ceil(Math.hypot(dx,dy,dz)/.35);
    for(let i=1;i<count;i++){
      const progress=i/count;
      const a=origin.x+dx*progress,b=origin.y+dy*progress,c=origin.z+dz*progress;
      if(height(a,c)>b+.11||solidAt(a,b,c)) return false;
    }
    return true;
  }

  function solidAt(x,y,z,ignoreTrees=false){
    for(const obj of obstacles.nearby(x,z)){
      if(ignoreTrees&&obj.tree) continue;
      if(y<obj.bottom||y>obj.top) continue;
      if(obj.rockHeight ? y<obj.rockHeight(x,z) : obj.contains ? obj.contains(x,z,y-.48,.02) :
        obj.r!==undefined?(x-obj.x)**2+(z-obj.z)**2<obj.r**2 : x>obj.left&&x<obj.right&&z>obj.front&&z<obj.back)
        return true;
    }
    return false;
  }

  function bodyClear(from,to){
    const length=Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z);
    const count=Math.ceil(length/.24);
    for(let i=1;i<=count;i++){
      const t=i/count, x=mix(from.x,to.x,t), y=mix(from.y,to.y,t), z=mix(from.z,to.z,t);
      if(Math.max(Math.abs(x),Math.abs(z))>worldEdge||height(x,z)>y+.16||blocked(x,z,y)||
        solidAt(x,y+1.52,z)) return false;
    }
    return true;
  }

  function destination(at){
    if(!at||!Number.isFinite(at.x+at.z)||Math.max(Math.abs(at.x),Math.abs(at.z))>=worldEdge-.4) return null;
    const y=floor(at.x,at.z,Number.isFinite(at.y)?at.y+.1:Infinity);
    if(y<=wetAt(at.x,at.z)+.03||Number.isFinite(at.y)&&Math.abs(y-at.y)>1.3||
      blocked(at.x,at.z,y)||solidAt(at.x,y+1.55,at.z)) return null;
    return {x:at.x,y,z:at.z};
  }

  function blinkTarget(range){
    const horizontal=Math.cos(player.pitch);
    const dx=-Math.sin(player.yaw)*horizontal,dz=-Math.cos(player.yaw)*horizontal;
    const vertical=Math.sin(player.pitch);
    const eye=player.y+1.68;
    let best=null, candidates=[];
    for(let d=.65;d<=range+.01;d=Math.min(range+.02,d+.65)){
      const x=player.x+dx*d,z=player.z+dz*d, atY=eye+vertical*d;
      if(Math.max(Math.abs(x),Math.abs(z))>worldEdge-1) break;
      const ground=floor(x,z,atY+.17);
      if(d>2.8&&ground>wetAt(x,z)-.1&&ground<atY+.20&&!blocked(x,z,ground)){
        if(candidates.length===0||d-candidates[candidates.length-1].distance>3||atY-ground<1.6){
          candidates.push({x,y:ground,z,distance:d});
        }
      }
      if(solidAt(x,atY,z)||ground>atY+.15) break;
    }
    while(!best&&candidates.length){
      const at=candidates.pop();
      if(rayClear(at.x,at.y+.95,at.z,{x:player.x,y:eye,z:player.z})) best=at;
    }
    return best;
  }

  function sight(at,thermal,low=false){
    const eye=camera.position, dx=at.x-eye.x,dy=at.y-eye.y,dz=at.z-eye.z;
    const count=Math.ceil(Math.hypot(dx,dy,dz)/.75);
    const trees=new Set();
    for(let i=1;i<count;i++){
      const t=i/count,x=eye.x+dx*t,y=eye.y+dy*t,z=eye.z+dz*t;
      if(height(x,z)>y+.06||solidAt(x,y,z,thermal)) return false;
      if(thermal) continue;
      for(const tree of obstacles.nearby(x,z)){
        if(tree.tree&&y>tree.bottom+1.5&&y<tree.top&&Math.hypot(x-tree.x,z-tree.z)<tree.r*2.7) trees.add(tree);
      }
      if(trees.size>(low?1:3)) return false;
    }
    return true;
  }

  function stepPull(dt){
    const {points,speed}=pull, to=points[0];
    const d=Math.hypot(to.x-player.x,to.y-player.y,to.z-player.z);
    const t=d>0?Math.min(1,dt*speed/d):1;
    const next={x:mix(player.x,to.x,t),y:mix(player.y,to.y,t),z:mix(player.z,to.z,t)};
    if(!bodyClear(player,next)){pull=null;return;}
    Object.assign(player,next,{feet:false,vertical:0,vx:0,vz:0});
    if(t===1){points.shift();if(!points.length) pull=null;}
  }

  function move(dx,dz) {
    const x=clamp(player.x+dx,-worldEdge,worldEdge), z=clamp(player.z+dz,-worldEdge,worldEdge);
    const next=breath>0?height(x,z):floor(x,z,player.y);
    if(next>player.y+.42||blocked(x,z,Math.max(player.y,next))||barrier&&player.y<barrier.y+barrier.height&&
      (Math.hypot(barrier.x-player.x,barrier.z-player.z)<barrier.radius)!==(Math.hypot(barrier.x-x,barrier.z-z)<barrier.radius)) return;
    player.x=x;
    player.z=z;
  }

  function aim(dt) {
    const speed=Math.hypot(player.vx,player.vz);
    player.walk+=dt*speed*1.59;
    const bob=!reduced&&player.feet ? Math.sin(player.walk*2)*.028*Math.min(speed/3.6,1.5)*(attributes.steady&&camera.zoom>1?.13:1) : 0;
    cameraY=mix(cameraY,player.y+(crawling?.53:crouching?.99:1.68),dt?1-Math.exp(-dt*17):1);
    viewPoint.set(observer?.x??player.x,observer?.y??cameraY+bob,observer?.z??player.z);
    if(viewBlend&&!reduced){
      if(dt) camera.position.lerp(viewPoint,1-Math.exp(-dt*8));
      if(camera.position.distanceTo(viewPoint)<.5) viewBlend=false;
    }else camera.position.copy(viewPoint);
    camera.rotation.set(observer?.pitch??player.pitch,observer?.yaw??player.yaw,
      reduced?0:observer?.roll??(glide?clamp((player.vx*Math.cos(player.yaw)-player.vz*Math.sin(player.yaw))*.012,-.2,.2):0),'YXZ');
    const fov=(camera.aspect<.86?66:54)+(reduced?0:observer?.flight?8:impulse?10:attributes.turbo?6:glide?clamp(speed-13,0,9):0);
    if(dt&&Math.abs(camera.fov-fov)>.02){camera.fov=mix(camera.fov,fov,1-Math.exp(-dt*5));camera.updateProjectionMatrix();}
    const cardinals=['N','NE','E','SE','S','SO','O','NO'];
    const direction=(Math.round(-player.yaw/(Math.PI*.25))%8+8)%8;
    if(heading.textContent!==cardinals[direction]) heading.textContent=cardinals[direction];
    let placeName=placeNear(player.x,player.z)?.name ?? 'Les Grands Pins';
    let closest=Infinity;
    for(const point of viewPlaces){
      const distance=Math.hypot(player.x-point.x,player.z-point.z);
      if(distance<point.radius&&distance<closest){placeName=point.title;closest=distance;}
    }
    if(placeName!==lastPlace){
      place.textContent=placeName;
      lastPlace=placeName;
    }
  }

  function step(dt,staminaDelta=dt) {
    if(active&&dt>0){
      const down=new Set([...keys].map(key=>keyMap[key]));
      for(const action of touch.values()) down.add(action);
      if(observer){
        if(observer.mobile){
          const f=Number(down.has('forward'))-Number(down.has('back')), s=Number(down.has('right'))-Number(down.has('left'));
          const factor=1-Math.exp(-dt*4), speed=observer.controlled?(down.has('low')?8:6):32;
          observer.vx=mix(observer.vx,(-Math.sin(observer.yaw)*f+Math.cos(observer.yaw)*s)*speed,factor);
          observer.vz=mix(observer.vz,(-Math.cos(observer.yaw)*f-Math.sin(observer.yaw)*s)*speed,factor);
          observer.roll=mix(observer.roll,observer.controlled?0:-s*.12,factor);
          const x=observer.x+observer.vx*dt, z=observer.z+observer.vz*dt;
          if(Math.max(Math.abs(x),Math.abs(z))<worldEdge&&Math.hypot(x-observer.origin.x,z-observer.origin.z)<observer.range){
            const foot=floor(x,z,observer.controlled?observer.y:Infinity);
            if(!observer.controlled||Math.abs(foot-(observer.y-1.6))<.8&&!blocked(x,z,foot)){
              Object.assign(observer,{x,z,y:mix(observer.y,foot+(observer.controlled?1.6:61),Math.min(1,dt*4))});
              observer.controlled?.({x,y:foot,z,yaw:observer.yaw,moving:Math.hypot(observer.vx,observer.vz)>1});
            }
          }
        }
        aim(dt);return;
      }
      if(pull){stepPull(dt);aim(dt);return;}
      glide=Math.max(0,glide-dt);
      if(attributes.airBlocked) jetpack=false;
      slideTime=Math.max(0,slideTime-dt);
      const forward=Number(down.has('forward'))-Number(down.has('back'));
      const right=Number(down.has('right'))-Number(down.has('left'));
      const grounded=floor(player.x,player.z,player.y);
      const water=wetAt(player.x,player.z), wading=grounded<water+.02;
      const low=down.has('low'), deep=wading&&height(player.x,player.z)<water-2;
      const flying=jetpack;
      if(crawling&&(!player.feet||wading||flying||glide)) setCrawl(false);
      const immersed=deep&&low&&breath<10;
      breath=immersed?breath+dt:deep&&low?breath:0;
      if(!low) slideLock=false;
      if(low&&!slideLock&&running&&player.feet&&!wading){
        slideLock=true;slideTime=.63;
      }
      if(!crawling&&forward>0&&down.has('jump')&&!wading&&!glide&&!flying){
        const x=player.x-Math.sin(player.yaw)*1.12,z=player.z-Math.cos(player.yaw)*1.12;
        const y=floor(x,z,player.y+3.1), rise={x:player.x,y:y+.15,z:player.z}, at={x,y:y+.15,z};
        if(y-player.y>.5&&y-player.y<3.1&&bodyClear(player,rise)&&bodyClear(rise,at)){
          pull={points:[rise,at],speed:4};
          wantsJump=false;aim(dt);return;
        }
      }
      let sprint=!attributes.sprintBlocked&&!crawling&&!wading&&!flying&&!glide&&sprintEnabled&&(forward!==0||right!==0)&&(!exhausted||attributes.turbo);
      if(sprint&&!attributes.turbo){
        stamina=Math.max(0,stamina-staminaDelta*5);
        recoveryDelay=1.1;
        if(stamina===0){
          exhausted=true;
          sprintEnabled=sprint=false;
        }
      }else if(recoveryDelay>0) recoveryDelay-=staminaDelta;
      else {
        stamina=Math.min(attributes.capacity,stamina+staminaDelta*3.1*attributes.recovery);
        if(stamina>=attributes.capacity*.18) exhausted=false;
      }
      running=sprint;
      crouching=low&&player.feet&&!sprint&&!crawling&&!flying&&!wading&&!glide;
      const diveAngle=clamp(-player.pitch/.99,0,1);
      const speed=(crawling?1.7:flying?byId.jetpack.airSpeed:glide?13+diveAngle*12:wading?2.85:sprint?12.4:low?3.05:6.25)*
        (attributes.turbo&&!crawling&&!flying&&!glide?2:1)*attributes.speed/Math.max(1,Math.hypot(forward,right));
      const response=1-Math.exp(-dt*(slideTime?.62:flying?4:player.feet?14:glide?9:7));
      const c=Math.cos(player.yaw),s=Math.sin(player.yaw);
      const stride=glide?Math.max(.6,forward):forward;
      player.vx=mix(player.vx,(c*right-s*stride)*speed,response);
      player.vz=mix(player.vz,(-s*right-c*stride)*speed,response);
      if(impulse){
        impulse.time-=dt;
        const pace=impulse.speed*Math.max(.2,impulse.time/impulse.duration);
        player.vx=impulse.x*pace+player.vx*.12;
        player.vz=impulse.z*pace+player.vz*.12;
        if(impulse.time<=0) impulse=null;
      }
      const initialX=player.x, initialZ=player.z;
      const slices=Math.max(1,Math.ceil(dt*80));
      for(let i=0;i<slices;i++){
        move(player.vx*dt/slices,0);
        move(0,player.vz*dt/slices);
      }
      if(impulse&&Math.hypot(player.x-initialX,player.z-initialZ)<Math.hypot(player.vx,player.vz)*dt*.42) impulse.time*=.7;
      if(!flying&&!crawling&&wantsJump&&player.feet){
        player.vertical=(wading?3.7:5.7)*attributes.jump;
        player.feet=false;
      }
      wantsJump=false;
      player.vertical-=17.5*dt;
      if(glide&&!attributes.airBlocked) player.vertical=Math.max(-1.65-diveAngle*6.2,player.vertical);
      if(flying){
        const burn=Math.min(dt,fuel);
        fuel-=burn;fuelDelay=byId.jetpack.chargeDelay;
        player.vertical=Math.min(byId.jetpack.climbSpeed,player.vertical+byId.jetpack.acceleration*burn);
        if(fuel===0) jetpack=false;
      }else if(player.feet&&fuel<byId.jetpack.fuel){
        fuelDelay=Math.max(0,fuelDelay-dt);
        if(fuelDelay===0) fuel=Math.min(byId.jetpack.fuel,fuel+dt*byId.jetpack.chargeRate);
      }else if(!player.feet) fuelDelay=byId.jetpack.chargeDelay;
      if(immersed) player.vertical=Math.max(-2.5,player.vertical);
      if(!immersed&&player.y<water-.75&&wading) player.vertical=2.8;
      const y=immersed?Math.max(height(player.x,player.z),water-5.3):floor(player.x,player.z,player.y);
      let next=player.y+player.vertical*dt;
      if(next>player.y&&solidAt(player.x,next+1.6,player.z)){
        next=player.y;player.vertical=0;
      }
      const canSnap=player.feet&&player.vertical<=0&&player.y-y<.30;
      if(next<=y&&player.vertical<=0 || canSnap){
        if(!player.feet&&player.vertical<-4.4) landing=Math.min(32,Math.abs(player.vertical)*2.5);
        player.y=y;player.vertical=0;player.feet=true;glide=0;
      }
      else {player.y=next;player.feet=false;}
    }
    aim(dt);
  }
  aim(0);
  label.textContent='Essai solo dans la forêt';
  enter.disabled=false;
  return {
    step,pause,resume,reset,
    isActive:()=>active, hasStarted:()=>started,
    location:()=>({ x:player.x, y:player.y, z:player.z, yaw:player.yaw, pitch:player.pitch, grounded:player.feet,
      speed:Math.hypot(player.vx,player.vz),underwater:cameraY<wetAt(player.x,player.z),breath,crawling,crouching,gliding:glide>0,flying:jetpack,thrusting:jetpack,fuel,propelled:!!impulse }),
    view:()=>observer??{x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw:player.yaw,pitch:player.pitch},
    observer:()=>observer,
    project(at){
      camera.updateMatrixWorld();
      if(viewPoint.set(at.x,at.y,at.z).applyMatrix4(camera.matrixWorldInverse).z>=-camera.near) return null;
      projection.set(at.x,at.y,at.z).project(camera);
      if(Math.abs(projection.x)>1||Math.abs(projection.y)>1) return null;
      return {x:(projection.x+1)*50,y:(1-projection.y)*50};
    },
    sight,
    observe(at,range=0){observer=at?{vx:0,vz:0,roll:0,...at,origin:at,mobile:range>0,range}:null;viewBlend=true;aim(0);},
    followFlight(at){
      if(!observer?.flight){observer={flight:true};viewBlend=true;}
      Object.assign(observer,at);
      aim(0);
    },
    barrier(zone){barrier=zone;},
    landing(){const value=landing;landing=0;return value;},
    blinkTarget,destination,
    blink(at){Object.assign(player,at,{vertical:0,vx:0,vz:0,feet:true});cameraY=player.y+1.68;aim(0);},
    glide(duration){glide=duration;if(duration)jetpack=false;},
    jet(held){
      jetpack=held;
      if(!held) return;
      setCrawl(false);
      if(player.feet) player.vertical=2.2;
      fuelDelay=byId.jetpack.chargeDelay;
      glide=0;
      player.feet=false;
    },
    propulse(range,duration,yaw=player.yaw){
      setCrawl(false);
      impulse={x:-Math.sin(yaw),z:-Math.cos(yaw),duration,time:duration,speed:range*1.9/duration};
      player.vertical=Math.max(player.vertical,6.6);player.feet=false;
    },
    stamina:()=>({current:stamina,max:attributes.capacity,sprint:sprintEnabled,running:active&&running}),
    tune(next) {
      const capacity=Number.isFinite(next.capacity)&&next.capacity>0?next.capacity:attributes.capacity;
      stamina=Number.isFinite(stamina)?clamp(stamina+Math.max(0,capacity-attributes.capacity),0,capacity):capacity;
      attributes={...attributes,...next,capacity};
    },
    recover(value){
      stamina=Math.min(attributes.capacity,stamina+value);
      if(stamina>=attributes.capacity*.18) exhausted=false;
    },
    setMenuHandler(handler){menuHandler=handler;},
    zoom(value){
      if(camera.zoom===value) return;
      camera.zoom=value;
      camera.updateProjectionMatrix();
    },
    surface:(x,z,ceiling=Infinity)=>floor(x,z,ceiling),
    obstructed:blocked,
    clearTo:rayClear,
    projectileSurface:(x,z,ceiling)=>floor(x,z,ceiling-.48),
    solidAt,
    clearDistance(range){
      const dx=-Math.sin(player.yaw),dz=-Math.cos(player.yaw);
      for(let d=1.2;d<range;d+=.75){
        if(!rayClear(player.x+dx*d,camera.position.y,player.z+dz*d)) return Math.max(.45,d-1);
      }
      return range;
    },
    visit(x,z,yaw,pitch) {
      pull=observer=null;glide=breath=slideTime=0;jetpack=false;
      const y=floor(x,z,Infinity);
      Object.assign(player,{x,z,y,yaw,pitch,vertical:0,vx:0,vz:0,walk:0,feet:true});
      cameraY=y+1.68;
      crouching=false;
      aim(0);
    },
  };
}

