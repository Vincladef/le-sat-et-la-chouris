import { coinValues, territorialIncome, testGoldAmount } from './economy.js';
import { connectionCount, flightPoint, relayDestinations, relayAnchor, relayFlight, sitesById, strategicFlag, strategicReward, territoryTuning } from './territory-rules.js';
import { atlas } from './atlas.js';
import { byId } from './catalog.js';
import { newExpedition } from './expedition.js';
import { expeditionMenu } from './expedition-menu.js';
import { fieldHud } from './field-hud.js';
import { fieldSkills } from './field-skills.js';
import { fieldAudio, icon } from './game-art.js';
import { lootWorld } from './loot-world.js';
import { territoryFlags } from './territory-flags.js';
import { soloRival } from './rival.js';
import { blocksGameShortcut } from './game-input.js';
import { captureCheck, modes, respawnPoint, respawnProtectionMs, roundMs } from './duel-rules.js';
import { mapIntel, soundBearing, tracking } from './tracking.js';
import { regionalHeight } from './regions.js';
import { relayWorld } from './relay-world.js';
import { clamp } from './geometry.js';
import { soundInk } from './sound-ink.js';

const fullChargeMs=1400;
const spotlightTuning={distance:115,minSpeed:1.35,checkEvery:75};

export function playableExpedition(scene,movement,prepare,canvas,connectedOpponent=null) {
  const randomSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
  let session=newExpedition(randomSeed()), onlineRound=false, practicePausedAt=null;
  let startTime=null, receiptTime=0, lastSound=-1, zoom=0, opticsId=null, atlasTime=0, artworkReady=false;
  let protectionUntil=0;
  const search=tracking();
  const visibilityChecks=new WeakMap();
  const soundStamps=soundInk(scene,regionalHeight);
  const relays=relayWorld(scene), flights=new Map();
  const disputed=new Map();
  let seat=0, wasNear=false;
  let destination=null;
  let charge=null, jetInput=null, motorAt=-Infinity;
  const loud=document.querySelector('#sound-toggle');
  const sensitivity=document.querySelector('#look-speed');
  const trainingToggle=document.querySelector('#training-toggle');
  document.querySelector('#low-light-effects').addEventListener('change',event=>document.body.toggleAttribute('data-low-light',event.target.checked));
  const audio=fieldAudio(()=>loud.checked);
  const end=document.querySelector('#expedition-end');
  const context=document.querySelector('#power-choice'), contextOptions=document.querySelector('#power-options');
  document.querySelector('#expedition-restart').addEventListener('click',backToLobby);
  document.querySelector('#duel-export').addEventListener('click',()=>connectedOpponent.reportDuel());
  document.querySelector('#duel-export-live').addEventListener('click',()=>connectedOpponent.reportDuel());
  end.addEventListener('cancel',event=>event.preventDefault());
  const state=()=>session;
  let training=null;
  const opponent=()=>onlineRound?connectedOpponent:(trainingToggle.checked?training:null);
  const rival={
    isOnline:()=>onlineRound,
    capture:target=>connectedOpponent?.capture(target),
    warp:reason=>{if(onlineRound) connectedOpponent.warp(reason);},
    positions(){
      if(!onlineRound) return [opponent()?.position()].filter(Boolean);
      const here=movement.location();
      return connectedOpponent.positions().filter(at=>flights.get(at.slot)?.status!=='flying')
        .sort((a,b)=>Math.hypot(a.x-here.x,a.z-here.z)-Math.hypot(b.x-here.x,b.z-here.z));
    },
    position(){return this.positions()[0]??null;},
    snares:()=>opponent()?.snares?.()??[],
    illusions:()=>opponent()?.illusions?.()??[],
    jammerUntil:()=>opponent()?.jammerUntil?.()??0,
    incomingJam:time=>opponent()?.incomingJam?.(time)??false,
    disableNetwork:(...args)=>opponent()?.disableNetwork?.(...args)??false,
    hit:(...args)=>opponent()?.hit?.(...args),
    jam:(...args)=>opponent()?.jam?.(...args),
    reportDoubles(doubles){if(onlineRound) connectedOpponent.reportDoubles(doubles,session.state.seconds);},
    considers:(...args)=>opponent()?.considers?.(...args),
    portalGoal:time=>opponent()?.portalGoal?.(time)??false,
    step:(time,dt,player,current,world,options)=>opponent()?.step?.(time,dt,player,current,world,{...options,spotlight}),
    reset:()=>training?.reset(),
  };
  trainingToggle.addEventListener('change',()=>{
    if(trainingToggle.checked) training??=soloRival(scene,movement);
    else training?.reset();
  });
  const feedback=(message,id)=>{hud.note(message,id);audio.play('alert',.56);};
  const world=lootWorld(scene,movement,state,feedback,{
    online:()=>onlineRound,
    claimLoot(id,finish){if(onlineRound) connectedOpponent.claim(id,finish);else finish(true);},
    smoke(at){if(onlineRound) connectedOpponent.smoke(at);},
    install(prop){if(onlineRound) connectedOpponent.install(prop);},
    manage(id,mode,delay){if(onlineRound) connectedOpponent.manageNetwork(id,mode,delay);},
    illusions(kind,props){if(onlineRound) connectedOpponent.illusion(kind,props);},
    inspectIllusion(prop){if(onlineRound&&prop.remote) connectedOpponent.inspectIllusion(prop);},
    positions:()=>rival.positions(),hostile:other=>!onlineRound||connectedOpponent.hostile(other),hit:rival.hit,jammed:()=>skills.jammed(),decoys:()=>rival.illusions(),
    signal(signal){
      if(onlineRound) connectedOpponent.report(signal);
      else rival.considers(signal,session.state.seconds);
    },
    heard(signal){
      const listener=movement.location(), {yaw}=listener;
      if(session.state.started&&!session.state.result&&movement.isActive()) soundStamps.show(signal,listener,session.state.role,performance.now(),search.nearby(session.state.seconds));
      const pan=Math.sin(soundBearing(signal.bearing)+yaw);
      const cue=({chest:'chest',explosion:'alert',collect:'coin',radarExact:'alert',net:'take',jetpack:'jet'})[signal.family]??'step';
      audio.play(cue,signal.volume,pan,signal.clarity);
    },
  });
  const flags=territoryFlags(scene,movement,(flag,owner,revision)=>{
    const count=flags.ownedCount(), links=flags.links();
    const rise=owner==='player'?territorialIncome(count,links)-territorialIncome(count-1,connectionCount(id=>id!==flag.id&&flags.controls(id))):0;
    hud.territoryNotice(flag.name,owner,count,links,rise);
    audio.play('inversion',.62);
  },{online:()=>onlineRound,cancelOnline:()=>connectedOpponent.stopFlag()});
  const skills=fieldSkills(scene,canvas,movement,world,rival,state,feedback);
  const map=atlas(movement,prepare,{
    canTravel:()=>!onlineRound,
    destination:id=>{destination=id;hud.note(id?'Destination suivie':'Destination retirée','cycle');},
    selected:()=>destination,
    open:()=>openMenu('map'),travel:()=>{skills.stopView();closeMenu(true);},
    sound(at,kind,delay){const done=skills.scheduleNoise(at,kind,delay);drain();return done;},
    manage(id,mode,hostile,delay){
      if(id.startsWith('portal-')) return mode==='remove'&&skills.expansion.removePortal();
      if(mode==='observe'){
        const device=world.deviceList().find(record=>record.id===id);
        if(!skills.viewTower(device)) return false;
        closeMenu();return true;
      }
      const done=hostile?skills.sabotage(id,mode):world.manage(id,mode,delay);
      if(done) audio.play('use',.35);
      return done;
    },
  });
  const hud=fieldHud(movement,state,{menu:openMenu,interact,beginUse:primary,releaseUse,cancelUse,select,capture,
    alert:id=>{destination=id;openMenu('map');}});
  const menu=expeditionMenu(map,state,{
    closeMenu,closeChest,claim,buy,reset,backToLobby,
    allowPractice:()=>!onlineRound,
    testGold:()=>{
      if(onlineRound||session.state.result) return undefined;
      session.credit(testGoldAmount);
      drain();
      return session.state.gold;
    },
    equipped(index){world.clearPreview();audio.play('use',.31);hud.slotFlash(index);},
  });

  function unzoom(){
    zoom=0;opticsId=null;
    movement.zoom(1);
  }

  function optics(id=session.owned('thermal')?'thermal':'binoculars'){
    if(skills.opticsBlocked()){feedback('Optiques perturbées','flash');return;}
    if(!session.owned(id)){
      hud.note('Achète les jumelles dans la branche Traque.','binoculars');
      return;
    }
    cancelUse();
    skills.stopView();
    world.clearPreview();
    const enabled=opticsId!==id;
    opticsId=enabled?id:null;
    zoom=enabled?2:0;
    movement.zoom(zoom||1);
    if(zoom){session.use(id);drain();}
    else audio.play('use',.31);
  }

  function openMenu(tab){
    if(document.body.classList.contains('lobby-open')||menu.chest.open||session.state.result) return;
    cancelUse();
    if(menu.panel.open){
      if(menu.tab()===tab) closeMenu(); else menu.go(tab);
      return;
    }
    world.clearPreview();
    world.clearOpening();
    skills.stopView();
    unzoom();
    movement.pause(false);
    menu.open(tab);
  }

  function backToLobby(){
    cancelUse();
    world.clearPreview();
    world.clearOpening();
    world.closeChest();
    skills.stopView();
    unzoom();
    movement.pause(false);
    if(!onlineRound&&startTime!==null) practicePausedAt??=performance.now();
    for(const dialog of [menu.panel,menu.chest,context,end]) if(dialog.open) dialog.close();
    map.cancelRelay();connectedOpponent.open();
    if(!onlineRound&&session.state.result) document.querySelector('#enter-label').textContent='Nouvel essai solo';
  }

  function enterPractice(){
    document.body.classList.remove('lobby-open');
    if(practicePausedAt!==null&&startTime!==null) startTime+=performance.now()-practicePausedAt;
    practicePausedAt=null;
    if(session.state.result) reset();
    else movement.resume();
  }

  function closeMenu(travel=false) {
    map.cancelRelay();
    if(menu.panel.open) menu.panel.close();
    if(!session.state.result&&(travel||movement.hasStarted())) movement.resume();
    else document.querySelector('#enter').focus({preventScroll:true});
  }

  function presentChest(entity) {
    if(!entity||menu.panel.open||menu.chest.open) return;
    cancelUse();
    world.clearPreview();
    unzoom();
    audio.play('chest');
    movement.pause(false);
    menu.showChest(entity);
  }

  function closeChest() {
    if(!menu.chest.open||world.engaging()?.claiming) return;
    world.closeChest();
    menu.chest.close();
    movement.resume();
  }

  function claim(index){
    if(!menu.chest.open) return;
    const chest=world.engaging();
    if(!chest||chest.claiming||!chest.rewards[index]) return;
    if(!onlineRound){if(world.claim(index)){closeChest();drain();}return;}
    chest.claiming=true;
    connectedOpponent.claim(chest.id,(accepted,reason)=>{
      chest.claiming=false;
      if(!menu.chest.open||world.engaging()!==chest) return;
      if(accepted) world.claim(index);
      closeChest();drain();
      if(!accepted) hud.note(reason==='taken'?'Coffre déjà pris':'Coffre indisponible pour le moment','chest');
    },index);
  }

  function buy(id) {
    if(onlineRound){
      if(session.availability(id)!=='available'||connectedOpponent.walletBusy()) return false;
      if(!connectedOpponent.buy(id)){
        menu.purchaseNotice('La boutique attend la connexion au duel.');
        return false;
      }
      menu.purchaseNotice('Achat en cours…');
      return 'pending';
    }
    if(!session.purchase(id)) return false;
    drain();
    return true;
  }

  function canUse(){
    return movement.isActive()&&(!onlineRound||session.state.started)&&!menu.panel.open&&!menu.chest.open&&!context.open&&
      flights.get(seat)?.status!=='flying'&&!session.state.result;
  }

  function readyItem(id){
    if(zoom) return;
    const status=session.status(id);
    if(status==='empty'){
      hud.note('Équipe un pouvoir depuis le carnet avec E.','chest');
      return;
    }
    if(status==='cooling'){
      hud.note('Recharge · '+Math.ceil(session.cooling(id))+' s','cycle');
      return;
    }
    return byId[id];
  }

  function beginUse(source){
    if(!canUse()||charge||jetInput!==null) return;
    const id=session.state.bar[session.state.slot];
    if(id==='jetpack'&&!movement.observer()){
      use();
      if(movement.location().thrusting) jetInput=source;
      return;
    }
    if(movement.observer()||!byId[id]?.throwable){use();return;}
    if(readyItem(id)) charge={source,id,started:performance.now()};
  }

  function chargePower(now){
    return clamp((now-charge.started)/fullChargeMs,0,1);
  }

  function releaseUse(source){
    if(jetInput===source){jetInput=null;movement.jet(false);}
    if(charge?.source!==source) return;
    const power=chargePower(performance.now());
    const id=charge.id;
    charge=null;
    if(session.state.bar[session.state.slot]===id) use(power);
  }

  function cancelUse(source){
    if(source===undefined||charge?.source===source) charge=null;
    if(source===undefined||jetInput===source){jetInput=null;movement.jet(false);}
  }

  function closeChoice(){
    if(!context.open) return;
    context.close();
    if(!session.state.result) movement.resume();
  }
  context.addEventListener('cancel',event=>{event.preventDefault();closeChoice();});
  document.querySelector('#power-choice-close').addEventListener('click',closeChoice);

  function choosePower(id){
    const choices=skills.expansion.choices(id);
    if(!choices.length){feedback('Aucun double actif et accessible',id);return;}
    movement.pause(false);
    document.querySelector('#power-choice-title').textContent=byId[id].name;
    contextOptions.replaceChildren(...choices.map(([value,label])=>{
      const button=document.createElement('button');
      button.type='button';button.textContent=label;
      button.addEventListener('click',()=>{
        if(skills.expansion.choose(id,value)){closeChoice();drain();}
        else {closeChoice();feedback('La cible n’est plus disponible',id);}
      });
      return button;
    }));
    context.showModal();
  }

  function use(power){
    if(!canUse()) return;
    const id=session.state.bar[session.state.slot];
    if(skills.returnOrSwitch(byId[id])) return;
    skills.expansion.stopMorph();
    if(id==='binoculars'||id==='thermal'){optics();return;}
    const item=readyItem(id);
    if(!item||item.throwable&&power===undefined) return;
    if(['morph','substitution','ghost'].includes(id)){choosePower(id);return;}
    if(id==='flare'){
      openMenu('map');
      map.planTarget('Choisis la zone à reconnaître à moins de 1 000 m.',at=>{
        if(!skills.expansion.flare(at)) return false;
        closeMenu();drain();return true;
      });
      return;
    }
    if(id==='sound'){
      openMenu('map');
      map.planSound();
      return;
    }
    if(item.placement||id==='blink'||id==='falseChest'){
      const current=world.preview();
      if(!current||current.item.id!==item.id){
        if(!world.placePreview(item)){
          const {room,delay}=world.deployReady();
          hud.note(room?'Prochain réseau dans '+Math.ceil(delay)+' s':'Cinq réseaux déjà installés',id);
        }
        return;
      }
      if(!current.at.valid){
        const reason=current.at.blockedFlag?'Ce dispositif bloquerait l’accès au drapeau. Décale-le.':
          id==='blink'?'Vise une destination libre à moins de 200 m':'Vise un sol libre à proximité';
        hud.note(reason,id);
        return;
      }
      if(id==='banish'){
        const at={...current.at};
        openMenu('map');
        map.planTarget('Choisis une destination dégagée à moins de 300 m du piège.',point=>{
          const to=movement.destination(point);
          if(!to||!world.deployBanish(at,to)) return false;
          closeMenu();drain();return true;
        });
        return;
      }
    }
    const action=skills.prepare(item);
    if(action===false||!session.use(id)) return;
    drain();
    if(action){world.clearPreview();action();}else world.launch(item,power);
    if(item.noise&&!item.placement&&!['blink','jetpack','portal','substitution'].includes(id)){
      const at=movement.location();
      world.emit(at.x,at.y,at.z,{range:item.noise,kind:id,duration:id==='jetpack'?1.1:5,self:true,continuous:id==='jetpack'});
    }
  }

  function capture(){
    const target=captureTarget();
    if(!target) return false;
    cancelUse();
    if(onlineRound) connectedOpponent.capture(target.slot);
    else session.soloPoint(true);
    return true;
  }

  function spotlight(figure,target,now){
    if(!session.state.started||session.state.result||!movement.isActive()||target.hidden||target.disguised||
      target.crawling||target.crouching||target.speed<spotlightTuning.minSpeed) return 0;
    const eye=movement.view();
    const chest={x:target.x,y:target.y+1.18,z:target.z};
    const distance=Math.hypot(chest.x-eye.x,chest.y-eye.y,chest.z-eye.z);
    const range=spotlightTuning.distance;
    if(distance>=range||!movement.project(chest)||world.smokeBetween(eye,chest)){
      visibilityChecks.delete(figure);
      return 0;
    }
    let check=visibilityChecks.get(figure);
    if(!check||now-check.at>=spotlightTuning.checkEvery){
      check={at:now,visible:movement.sight(chest,false,true)};
      visibilityChecks.set(figure,check);
    }
    return check.visible?clamp((range-distance)/40,0,1)*clamp(.65+target.speed/20,0,1):0;
  }

  function captureTarget(){
    if(!canUse()||movement.observer()||session.state.role!=='sat'||session.state.seconds<protectionUntil) return null;
    const fromPlayer=movement.location();
    for(const enemy of rival.positions()){
      if(onlineRound&&!connectedOpponent.canCapture(enemy.slot)) continue;
      const target={...enemy,y:enemy.y+(enemy.air??0)};
      if(!captureCheck(fromPlayer,target,regionalHeight,(from,to)=>
        movement.clearTo(to.x,to.y,to.z,from)&&!world.smokeBetween(from,to))) continue;
      const chest={...target,y:target.y+(target.crawling?.43:target.crouching?.76:1.13)};
      if(movement.project(chest)&&movement.sight(chest,false,target.crawling||target.crouching)) return enemy;
    }
    return null;
  }

  function primary(source){
    if(!canUse()||capture()) return;
    if(!movement.observer()&&(world.pending()||world.near()||skills.expansion.portalHere()||flags.near(movement.location())||nearRelay())){
      cancelUse();interact();return;
    }
    if(movement.observer()||world.preview()) use();
    else beginUse(source);
  }

  function interact() {
    if(!movement.isActive()||menu.panel.open||menu.chest.open) return;
    if(skills.expansion.usePortal()) return;
    const flag=flags.near(movement.location());
    if(!movement.observer()&&flags.start(flag,session.state.seconds)){
      if(onlineRound) connectedOpponent.beginFlag(flag.id);
      audio.play('take',.38);
      return;
    }
    const entity=world.interact();
    if(entity) presentChest(entity);
    else if(!world.pending()){
      const relay=nearRelay();
      if(relay) chooseRelay(relay);
    }
  }

  function nearRelay(){
    return !movement.observer()&&relays.near(movement.location(),movement.clearTo);
  }

  function chooseRelay(relay){
    if(flights.has(seat)) return;
    openMenu('map');
    map.planRelay(relay.id,()=>relayDestinations(relay.id,flags.controls),id=>{
      const current=movement.location();
      if(flights.has(seat)||!relayDestinations(relay.id,flags.controls).has(id)||
        Math.hypot(current.x-relay.x,current.z-relay.z)>territoryTuning.relayReach+1) return false;
      if(onlineRound){
        if(!connectedOpponent.travel(relay.id,id)) return false;
      }else{
        const to=relayAnchor(sitesById[id]);
        flights.set(seat,{...relayFlight(relay,to,Date.now()),slot:seat,status:'preparing',origin:relay.id,destination:id});
        hud.note('Préparation du décollage','cycle');
      }
      closeMenu();
      return true;
    });
  }

  function landRelay(at){
    if(!at) return;
    movement.observe(null);
    prepare(at.x,at.z,at.yaw);
    movement.blink({...at,...movement.destination(at),pitch:0});
    audio.play('take',.38);
  }

  function select(index){
    if(!movement.isActive()||!session.state.bar[index]||index===session.state.slot) return;
    cancelUse();
    session.select(index);
    skills.stopView();
    unzoom();
    world.clearPreview();
  }

  function reset(){
    if(onlineRound){backToLobby();return;}
    cancelUse();
    world.clearPreview();
    const seed=randomSeed();
    session=newExpedition(seed);
    startTime=null;
    practicePausedAt=null;
    lastSound=-1;
    protectionUntil=0;
    search.reset();wasNear=false;soundStamps.clear();destination=null;flights.clear();disputed.clear();seat=0;
    atlasTime=0;
    unzoom();
    menu.reset();
    hud.reset();
    skills.reset();flags.reset();
    movement.reset();
    movement.tune({capacity:100,recovery:1,jump:1,speed:1,noReset:false,sensitivity:Number(sensitivity.value)});
    movement.recover(100);
    world.reset(seed);
    if(end.open) end.close();
    closeMenu(true);
    hud.note('Nouvelle expédition','cycle');
  }

  function moveAfterCapture(slot,total,winner){
    soundStamps.clear();
    const wasPlaying=movement.isActive()||menu.panel.open||menu.chest.open||context.open;
    cancelUse();skills.stopView();skills.afterCapture();unzoom();
    world.clearPreview();world.clearOpening();world.closeChest();flags.cancel();
    for(const dialog of [menu.panel,menu.chest,context]) if(dialog.open) dialog.close();
    const point=respawnPoint(slot,total);
    prepare(point.x,point.z,point.yaw);
    movement.visit(point.x,point.z,point.yaw,point.pitch);
    movement.recover(100);
    if(wasPlaying&&!document.body.classList.contains('lobby-open')) movement.resume(false);
    if(!onlineRound) rival.reset();
    if(onlineRound) session.event('point',{won:winner===slot});
  }

  function drain() {
    for(const entry of session.drain()){
      switch(entry.type) {
        case 'coin':
          hud.award(entry.value);
          if(performance.now()-receiptTime>83){
            receiptTime=performance.now();
            audio.play(entry.value>=coinValues.pouch?'bag':'coin',entry.value>=coinValues.large?.87:.60);
          }
          break;
        case 'reward':
          hud.note(entry.spec.added?'Bon '+byId[entry.spec.target].name+' · −'+entry.spec.added+' or':'+ '+(entry.spec.cash??entry.spec.value)+' or',entry.spec.added?'voucher':'coin');
          audio.play('take');
          break;
        case 'purchase':
          hud.note(byId[entry.id].name+' · achat confirmé',entry.id);
          hud.spent();
          if(session.state.bar.includes(entry.id)) hud.slotFlash(session.state.bar.indexOf(entry.id));
          audio.play('purchase');
          if(menu.panel.open) menu.purchaseReceipt(entry.id);
          break;
        case 'use':
          if(onlineRound) connectedOpponent.used(entry.id);
          hud.note(byId[entry.id].name,entry.id);
          audio.play(({turbo:'turbo',blast:'turbo',portal:'portal',blink:'portal',flare:'flare',flash:'flare',jetpack:'jet',spectre:'spectral',ghost:'spectral',morph:'spectral'})[entry.id]??'use',byId[entry.id].throwable?.31:.85);
          break;
        case 'territory':
          if(entry.value){if(entry.kind==='dividend') hud.territoryIncome(entry.value,entry.count,entry.bonus);hud.award(entry.value);audio.play('bag',entry.kind==='tick'?.25:.68);}
          break;
        case 'point':
          hud.note(entry.won?'Capture marquée · reprise protégée':session.state.group?'Tu deviens le Sat · reprise protégée':'Point adverse · reprise protégée','net');
          hud.captureFeedback(entry.won);
          audio.play(entry.won?'tag':'hunted',.65);
          if(!onlineRound){protectionUntil=session.state.seconds+respawnProtectionMs/1000;moveAfterCapture(0,session.state.score[0]+session.state.score[1],entry.won?0:1);}
          break;
        case 'inversion': {
          if(!onlineRound) search.reset();
          skills.inversion();
          const group=session.state.group;
          hud.flip(group&&entry.role!=='sat'?group.names[group.hunter]+' devient le Sat':entry.role==='sat'?'Tu deviens le Sat':'Tu deviens une Chouris',entry.role);
          audio.play(entry.role==='sat'?'hunt':'hunted');
          break;
        }
        case 'finish': {
          cancelUse();skills.stopView();unzoom();movement.pause(false);
          if(menu.panel.open) menu.panel.close();
          if(context.open) context.close();
          if(menu.chest.open){world.closeChest();menu.chest.close();}
          const group=session.state.group;
          end.dataset.outcome=entry.won?'won':'lost';
          document.querySelector('#end-illustration').innerHTML=icon(entry.won?'sat':'chouris',92);
          audio.play(entry.won?'victory':'defeat');
          document.querySelector('#expedition-end-title').textContent=group?
            (entry.won?'Tu remportes la chasse':group.names[group.winner]+' remporte la chasse'):
            (entry.won?'Capture réussie':'Le sat t’a attrapé');
          document.querySelector('#expedition-restart').textContent='Retour au lobby';
          const scores=group?group.names.map((name,index)=>name+' '+group.scores[index]).join(' · '):session.state.score.join(' — ');
          document.querySelector('#expedition-end-note').textContent='Score final · '+scores+' · '+modes[session.state.mode].label;
          document.querySelector('#duel-export').hidden=!onlineRound;
          if(!end.open) end.showModal();
          break;
        }
      }
    }
    menu.refreshEconomy();
  }

  movement.setMenuHandler(()=>openMenu('skills'));
  document.addEventListener('pointerdown',audio.wake,{capture:true});
  document.addEventListener('keydown',event=>{
    if(blocksGameShortcut(event)||event.repeat||event.ctrlKey||event.metaKey||event.altKey) return;
    const key=event.key.toLowerCase();
    if(menu.chest.open||end.open||context.open) return;
    if(key==='m'||key==='e'||key==='h'){
      event.preventDefault();
      audio.wake();
      openMenu(key==='m'?'map':key==='h'?'controls':'inventory');
      return;
    }
    if(!movement.isActive()||menu.panel.open) return;
    if(event.code==='Tab'&&session.state.group){
      event.preventDefault();hud.toggleScores();
      return;
    }
    if(/^(Digit|Numpad)[1-9]$/.test(event.code)){
      event.preventDefault();
      select(Number(event.code.slice(-1))-1);
    }
    if(key==='b'){
      event.preventDefault();
      optics();
    }
    if(key==='v'){event.preventDefault();hud.cycleMiniZoom();}
    if(key==='+'||key==='='||key==='-'||event.code==='NumpadAdd'||event.code==='NumpadSubtract'){
      event.preventDefault();
      hud.adjustMiniZoom(key==='-'||event.code==='NumpadSubtract'?-1:1);
    }
  },{capture:true});
  canvas.addEventListener('wheel',event=>{
    if(!movement.isActive()) return;
    event.preventDefault();
    const direction=Math.sign(event.deltaY);
    if(zoom){
      zoom=clamp(zoom*(direction<0?1.22:.82),1.35,byId[opticsId].zoom);
      movement.zoom(zoom);
    }else if(direction) select(session.state.slot+direction);
  },{passive:false});
  document.addEventListener('mousedown',event=>{
    if(event.button!==0||(document.pointerLockElement!==canvas&&event.target!==canvas)) return;
    primary('mouse');
  });
  document.addEventListener('contextmenu',event=>{
    if(event.target!==canvas&&document.pointerLockElement!==canvas) return;
    event.preventDefault();
  });
  document.addEventListener('mouseup',event=>{if(event.button===0) releaseUse('mouse');});
  document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement!==canvas) cancelUse('mouse');});
  window.addEventListener('blur',()=>cancelUse());
  loud.addEventListener('change',()=>{if(loud.checked)audio.wake();});

  return {
    startDuel(room,slot,own){
      seat=slot;flights.clear();disputed.clear();
      onlineRound=true;
      cancelUse();movement.pause(false);training?.reset();trainingToggle.checked=false;
      if(menu.panel.open) menu.panel.close();
      if(menu.chest.open) menu.chest.close();
      session=newExpedition(room.seed,slot===(room.turn?.hunter??room.initialHunter)?'sat':'chouris',room.mode);
      session.state.cycle=room.turn?.cycle??0;
      session.state.color=room.colors[slot];
      flags.setPlayerColor(session.state.color);
      document.body.style.setProperty('--player-ink',session.state.color);
      session.state.group=room.mode==='group'?{names:room.names,scores:room.scores,hunter:room.turn?.hunter??room.initialHunter,winner:room.winner,seat:slot}:null;
      session.score([room.scores[slot],...room.scores.filter((_,index)=>index!==slot)],null);
      protectionUntil=Math.max(0,connectedOpponent.secondsAt(room.turn?.protectedUntil??0));
      startTime=null;practicePausedAt=null;lastSound=-1;atlasTime=0;
      unzoom();menu.reset();hud.reset();skills.reset();flags.reset();search.reset();wasNear=false;soundStamps.clear();destination=null;world.reset(room.seed);
      const spawn=respawnPoint(slot,room.mode==='group'?0:room.scores.reduce((a,b)=>a+b,0),room.size);
      const point=own??spawn;
      prepare(point.x,point.z,point.yaw);
      movement.tune({noReset:true});
      movement.visit(point.x,point.z,point.yaw,spawn.pitch);
      movement.recover(100);
    },
    enterPractice,
    enterDuel(lock=true){
      if(!onlineRound||session.state.result) return;
      document.body.classList.remove('lobby-open');
      movement.resume(lock);
    },
    duelPose(){
      const state=session.state;
      return {...movement.location(),started:onlineRound&&state.started,hidden:session.activeEffect('spectre'),disguised:skills.expansion.disguised()};
    },
    duelMessage(message){hud.note(message,'cycle');},
    economyDuel(wallet,receipt){
      if(!onlineRound) return;
      session.syncEconomy(wallet);
      if(receipt){
        if(receipt.type==='purchase') menu.purchaseNotice('');
        session.event(receipt.type,receipt);
      }
      drain();
    },
    walletDenied(reason){
      const message=({funds:'Or insuffisant.',locked:'Acquiers d’abord le prérequis.',owned:'Équipement déjà acquis.',
        waiting:'La boutique ouvre au début du duel.',busy:'Patiente un instant puis réessaie.',
        offline:'Connexion interrompue. Ton solde sera resynchronisé.',timeout:'La boutique attendait le serveur. Tu peux réessayer.',
        service:'La boutique est temporairement indisponible. Réessaie dans un instant.'})[reason]??'Achat indisponible.';
      menu.purchaseNotice(message);
      if(!menu.panel.open||menu.tab()!=='skills') hud.note(message,'coin');
    },
    downloadReport(report){
      const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
      const link=document.createElement('a');
      link.href=url;link.download='bilan-duel.json';link.click();
      setTimeout(()=>URL.revokeObjectURL(url),4000);
    },
    rosterDuel(names,colors){
      if(session.state.group) session.state.group.names=names;
      session.state.color=colors[seat];
      flags.setPlayerColor(session.state.color);
      document.body.style.setProperty('--player-ink',session.state.color);
    },
    turnDuel(turn){
      if(!onlineRound) return;
      protectionUntil=Math.max(0,connectedOpponent.secondsAt(turn.protectedUntil??0));
      search.reset();wasNear=false;
      skills.clearRoleIntel();world.clearContactIntel();soundStamps.clear();
      if(session.state.group) session.state.group.hunter=turn.hunter;
    },
    scoreDuel(message,slot){
      if(!onlineRound) return;
      const group=session.state.group;
      if(!group) flights.clear();
      search.reset();wasNear=false;
      const {scores,winner}=message;
      if(group){group.scores=scores;group.winner=winner;}
      session.score([scores[slot],...scores.filter((_,index)=>index!==slot)],null);
      if(winner!==null){
        hud.captureFeedback(winner===slot);audio.play(winner===slot?'tag':'hunted',.65);
        session.finish(winner===slot);drain();return;
      }
      protectionUntil=Math.max(0,connectedOpponent.secondsAt(message.turn?.protectedUntil??0));
      if(group){
        if(message.slot===slot||message.target===slot) session.event('point',{won:message.slot===slot});
        else if(message.target!==undefined) hud.note(group.names[message.target]+' devient le Sat','cycle');
      }else moveAfterCapture(slot,message.total??scores[0]+scores[1],message.slot);
      drain();
    },
    finishDuel(won){if(onlineRound){session.finish(won);drain();}},
    receiveDuelFlag(id,own,revision,ownerName,ownerSeat,ink){flags.sync(id,own?'player':'rival',session.state.seconds,revision,ownerName,ownerSeat,ink);},
    receiveTracking(contacts){search.sync(contacts,session.state.seconds);},
    receiveHuntSweep(marks){search.sweep(marks,session.state.seconds);},
    receiveTrackingIntel(kind,marks){skills.receiveIntel(kind,marks);},
    receiveFlagProgress(id,value,contested){flags.onlineProgress(id,value,contested);},
    receiveFlagStop(id){flags.onlineStop(id);},
    receiveFlagAlert(alert){
      hud.flagAlert(alert);
      if(alert.status==='active'){
        const site=sitesById[alert.id];
        if(site) disputed.set(site.id,{kind:'flag-attack',x:site.x,z:site.z,radius:36,start:session.state.seconds,
          end:session.state.seconds+1.4,color:'#ff8d79',label:site.name+' · '+Math.round(alert.progress*100)+' %'});
      }else disputed.delete(alert.id);
    },
    restoreTravels(list,slot){
      seat=slot;
      if(flights.get(seat)?.status==='flying'&&!list.some(flight=>flight.slot===seat)) movement.observe(null);
      flights.clear();
      for(const flight of list) flights.set(flight.slot,flight);
    },
    spotlight,
    isOpponentFlying:slot=>flights.get(slot)?.status==='flying',
    denyTravel(){feedback('Relais indisponible · vérifie les deux drapeaux et les environs','cycle');},
    receiveTravel(flight,slot){
      const own=flight.slot===slot;
      if(flight.status==='preparing'||flight.status==='flying'){
        flights.set(flight.slot,flight);
        if(own&&flight.status==='preparing') hud.note('Préparation du décollage','cycle');
        if(own&&flight.status==='flying'){cancelUse();skills.stopView();unzoom();audio.play('wind',.64);}
      }else{
        flights.delete(flight.slot);
        if(own&&flight.at){landRelay(flight.at);hud.note(flight.status==='returned'?'Drapeau perdu · retour au relais':'Arrivée au relais','cycle');}
        else if(own){movement.observe(null);hud.note('Décollage interrompu','cycle');}
      }
    },
    removeDuelLoot(id){world.removeLoot(id);},
    receiveDuelSmoke(at){world.receiveSmoke(at);},
    remoteTrace(at,fake){world.addMark(at,fake?'rival-illusion':'rival',session.state.seconds,byId.tracks.memory);},
    remoteNetwork(at){world.remoteInstall(at);},
    restoreCooldowns(uses){
      const times=session.state.cooldowns;
      for(const [id,at] of Object.entries(uses??{})){
        times.set(id,Math.max(times.get(id)??0,at+byId[id].cooldown));
      }
    },
    restoreDuelWorld(networks,illusions,slot){world.restoreOnline(networks,illusions,slot);},
    repositionOnReconnect(point,force=false){
      const current=movement.location();
      if(!force&&Math.hypot(current.x-point.x,current.z-point.z)<=40) return;
      cancelUse();skills.stopView();world.clearPreview();world.clearOpening();
      prepare(point.x,point.z,current.yaw);
      movement.visit(point.x,point.z,current.yaw,current.pitch);
    },
    remoteManagement(id,mode,own,ready){world.remoteManage(own?id.slice(2):id,mode,ready);},
    remoteIllusions(list){world.remoteIllusions(list);},
    illusionInspected(...args){world.illusionInspected(...args);},
    receiveFlagCapture(data={}){return flags.receive(data,session.state.seconds);},
    receiveOpponentEffect(id,data={}){return skills.receiveEffect(id,data);},
    receiveOpponentNoise(perception){world.heard(perception);},
    animate(now,time){
      if(movement.isActive()&&!session.state.started) {
        if(!onlineRound||connectedOpponent.launchReady()){
          session.state.started=true;
          startTime=now;
        }
        if(!artworkReady){
          artworkReady=true;
          setTimeout(()=>hud.setMap(map.texture()),140);
        }
      }
      const turn=onlineRound?connectedOpponent.turn():null;
      if(startTime!==null) session.tick(onlineRound?Math.max(0,connectedOpponent.seconds()):((practicePausedAt??now)-startTime)/1000,
        turn?{cycle:turn.cycle,remaining:(turn.deadline-connectedOpponent.serverTime())/1000,role:connectedOpponent.role()}:null);
      if(zoom&&skills.opticsBlocked()) unzoom();
      const turbo=session.activeEffect('turbo');
      movement.tune({capacity:100,recovery:1,jump:1,turbo,speed:Math.min(skills.speed(),world.hostileSmoke(movement.location())?byId.smoke.slow:1),sprintBlocked:skills.sprintBlocked(),airBlocked:skills.airBlocked(),steady:opticsId==='thermal',
        sensitivity:Number(sensitivity.value)});
      const opened=world.update(time,movement.isActive()&&(!onlineRound||session.state.started));
      audio.muffle(Math.max(world.smokeCover(),skills.smokeExposure()));
      const flying=movement.location();
      if(movement.isActive()&&(flying.thrusting||flying.gliding)&&now-motorAt>425){
        audio.play(flying.thrusting?'jet':'wind',flying.thrusting?.24:.12+Math.min(flying.speed/115,.24));
        motorAt=now;
      }
      if(opened) presentChest(opened);
      if(!session.state.result) skills.step({optics:opticsId,protected:session.state.seconds<protectionUntil});
      const n=Math.ceil(session.state.remaining);
      const beat=session.state.cycle*(roundMs/1000)+n;
      if(session.state.started&&n<=3&&beat!==lastSound){
        lastSound=beat;
        audio.play('count',.82);
      }
      if(!onlineRound&&session.state.started) session.holdings(flags.ownedCount(),flags.links(),flags.controls);
      drain();
      const {seconds,seed,cycle}=session.state;
      const objective=strategicFlag(seed,cycle);
      if(flags.strategic()?.id!==objective.id){
        flags.updateObjective(session.state.seed,session.state.cycle);
        const next=strategicFlag(session.state.seed,session.state.cycle+1);
        document.querySelector('#strategic-atlas').textContent=objective.name+' · jusqu’à +'+strategicReward+' or à l’inversion. Prochain objectif '+next.name+'.';
      }
      flags.step(session.state.seconds,movement.location(),canUse()&&!movement.observer(),rival.position());
      const view=movement.view();
      soundStamps.step(now,view,session.state.started&&movement.isActive()&&!session.state.result);
      const transportTime=onlineRound?connectedOpponent.serverTime():Date.now();
      const flight=flights.get(seat);
      if(flight&&!onlineRound){
        const owned=flags.controls(flight.origin)&&flags.controls(flight.destination);
        if(flight.status==='preparing'&&(!owned||Math.hypot(flying.x-flight.from.x,flying.z-flight.from.z)>territoryTuning.relayReach+1)){
          flights.delete(seat);hud.note('Décollage interrompu','cycle');
        }else if(transportTime>=flight.arrive){flights.delete(seat);landRelay(owned?flight.to:flight.from);}
        else if(transportTime>=flight.depart) flight.status='flying';
      }
      if(flights.get(seat)?.status==='flying'){
        const at=flightPoint(flight,transportTime);
        movement.followFlight({...at,y:at.y+3.1});
      }
      relays.animate(view,flights,transportTime);
      const enemy=rival.position(), candidates=[enemy,...rival.illusions()].filter(Boolean);
      if(!onlineRound) search.sample(flying,candidates,seconds,skills.jammed(),session.state.role);
      const nearby=search.nearby(seconds);
      if(nearby&&!wasNear&&session.state.started) audio.play(session.state.role==='sat'?'hunt':'hunted',.65);
      wasNear=nearby;
      const marks=skills.signals(), territories=flags.signals();
      for(const [id,mark] of disputed) if(mark.end<seconds) disputed.delete(id);
      const mapMarks=[...mapIntel(marks,nearby),...territories,...disputed.values()];
      hud.update(world,zoom,charge?chargePower(now):null,skills,flags,{capture:!!captureTarget(),view,territories,destination,relay:nearRelay(),
        protection:protectionUntil-seconds,
        sound:marks.some(mark=>mark.sound&&mark.source==='rival'&&mark.end>seconds),
        clues:search.clues(view,marks,seconds,skills.jammed()||skills.opticsBlocked(),session.state.role),mapMarks:session.state.role==='sat'?[...mapMarks,...search.pings(seconds)]:mapMarks});
      if(menu.panel.open&&menu.tab()==='map'&&now-atlasTime>110){
        map.signals(mapMarks,seconds);
        atlasTime=now;
      }
    },
  };
}
