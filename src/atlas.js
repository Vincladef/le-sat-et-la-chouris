import { clamp, noise } from './geometry.js';
import { biomeAt, regionalHeight, roads, sites, wetAt, worldEdge } from './regions.js';
import { trails } from './land.js';
import { fakeNoises } from './catalog.js';
import { drawSignals } from './map-signals.js';
import { relayAnchor, sitesById, territoryRegions } from './territory-rules.js';

const range=worldEdge*2;
const mapColors={
  forest:[121,148,103],ridge:[167,151,129],meadow:[177,172,111],
  ochre:[170,139,92],swamp:[111,142,107],lake:[130,152,113],
};

function drawAtlas(canvas) {
  const size=352;
  const pixels=document.createElement('canvas');
  pixels.width=pixels.height=size;
  const paint=pixels.getContext('2d');
  const heights=new Float32Array(size*size);
  const meters=range/size;
  for(let j=0;j<size;j++) for(let i=0;i<size;i++){
    const x=(i+.5)*meters-worldEdge,z=(j+.5)*meters-worldEdge;
    heights[j*size+i]=regionalHeight(x,z);
  }
  const image=paint.createImageData(size,size);
  for(let j=0;j<size;j++) for(let i=0;i<size;i++){
    const x=(i+.5)*meters-worldEdge,z=(j+.5)*meters-worldEdge;
    const index=j*size+i, h=heights[index];
    const water=wetAt(x,z);
    const around=heights[Math.max(0,j-1)*size+Math.max(0,i-1)];
    const slope=clamp((h-around)*1.58,-24,24);
    const level=((h%24)+24)%24;
    const contour=level<2.8?6:0;
    const pigment=water>h?[82,131,139]:mapColors[biomeAt(x,z,h)];
    const grain=noise(x*.81,z*.83)*4.8 + (slope< -6?(i+j*2)%7===0?-8:0:0);
    const relief=(water>h?noise(x*.16,z*.93)*9:slope-contour)+grain;
    for(let channel=0;channel<3;channel++) image.data[index*4+channel]=pigment[channel]+relief;
    image.data[index*4+3]=255;
  }
  paint.putImageData(image,0,0);
  const w=canvas.width=canvas.height=840;
  const context=canvas.getContext('2d');
  context.imageSmoothingEnabled=true;
  context.imageSmoothingQuality='high';
  context.drawImage(pixels,0,0,w,w);
  const coord=n=>(n+worldEdge)/range*w;
  context.lineJoin='round';
  context.lineCap='round';
  for(const line of [...roads,...trails.map(trail=>trail.points)]){
    context.beginPath();
    line.forEach(([x,z],i)=>{if(i===0)context.moveTo(coord(x),coord(z));else context.lineTo(coord(x),coord(z));});
    context.strokeStyle='rgba(65,61,44,.53)';
    context.lineWidth=2.8;
    context.stroke();
    context.strokeStyle='#e3c89a';
    context.lineWidth=1.33;
    context.stroke();
  }
  context.strokeStyle='rgba(250,229,182,.24)';
  context.lineWidth=1;
  for(let m=-1000;m<=1000;m+=500){
    context.beginPath();
    context.moveTo(coord(m),0); context.lineTo(coord(m),w);
    context.moveTo(0,coord(m)); context.lineTo(w,coord(m));
    context.stroke();
  }
}

export function atlas(movement,prepare,actions) {
  const toggle=document.querySelector('#atlas-toggle');
  const stage=document.querySelector('#atlas-stage');
  const canvas=document.querySelector('#atlas-canvas');
  const marks=document.querySelector('#atlas-markers');
  const signals=document.querySelector('#atlas-signals');
  const overlay=document.querySelector('#atlas-overlay'), ink=overlay.getContext('2d');
  const soundPanel=document.querySelector('#map-sound'), soundKind=document.querySelector('#sound-kind');
  const soundDelay=document.querySelector('#sound-delay'), soundTarget=document.querySelector('#sound-target');
  const soundConfirm=document.querySelector('#sound-confirm');
  const targetPanel=document.querySelector('#map-target'), targetNote=document.querySelector('#map-target-note');
  const targetConfirm=document.querySelector('#map-target-confirm');
  let targetAction=null, relay=null;
  const relayPanel=document.querySelector('#map-relay'), relayNote=document.querySelector('#map-relay-note');
  const relayConfirm=document.querySelector('#map-relay-confirm');
  const devices=document.querySelector('#map-networks'), networkSelect=document.querySelector('#network-select');
  const networkState=document.querySelector('#network-state'), commands=document.querySelector('#network-commands');
  const networkDelay=document.querySelector('#network-delay'), delayLabel=document.querySelector('#network-delay-label');
  const arrow=document.querySelector('#atlas-position');
  const select=document.querySelector('#atlas-places');
  const label=document.querySelector('#atlas-place-name');
  const description=document.querySelector('#atlas-place-note');
  const visit=document.querySelector('#atlas-visit');
  const route=document.querySelector('#atlas-route');
  route.addEventListener('click',()=>{actions.destination(actions.selected()===chosen.id?null:chosen.id);updateRoute();});
  const plus=document.querySelector('#atlas-zoom-in');
  const minus=document.querySelector('#atlas-zoom-out');
  const scale=document.querySelector('#atlas-scale');
  document.querySelector('#atlas-extent').textContent=(range/1000).toLocaleString('fr-FR')+' × '+(range/1000).toLocaleString('fr-FR')+' km';
  let chosen=sites[0], zoom=1, centerX=.5, centerZ=.5, built=false, drag=null;
  let detected=[], sessionTime=0, soundPoint=null, networkId='', networkKey='';
  const pins=[];
  const normalized=value=>(value+worldEdge)/range;
  for(const [id,spec] of Object.entries(fakeNoises)) soundKind.add(new Option(spec.label,id));

  for(const site of sites) {
    const button=document.createElement('button');
    button.type='button';
    button.className='atlas-pin';
    button.setAttribute('aria-label',site.name);
    button.title=site.name;
    button.addEventListener('click',()=>choose(site));
    marks.append(button);
    pins.push(button);
    const item=document.createElement('option');
    item.value=site.id;
    item.textContent=site.name;
    select.append(item);
  }

  function bounds(){
    const n=.5/zoom;
    centerX=clamp(centerX,n,1-n);
    centerZ=clamp(centerZ,n,1-n);
  }

  function position(elem,x,z){
    const u=(normalized(x)-centerX)*zoom+.5;
    const w=(normalized(z)-centerZ)*zoom+.5;
    elem.style.left=u*100+'%';
    elem.style.top=w*100+'%';
    elem.hidden=u<.015||u>.985||w<.015||w>.985;
  }

  function paint() {
    bounds();
    canvas.style.width=zoom*100+'%';
    canvas.style.height=zoom*100+'%';
    canvas.style.left=(.5-centerX*zoom)*100+'%';
    canvas.style.top=(.5-centerZ*zoom)*100+'%';
    const reachable=relay?.reachable();
    const territories=new Map(detected.filter(mark=>mark.kind==='territory-flag').map(mark=>[mark.id,mark]));
    for(let i=0;i<sites.length;i++){
      const site=sites[i], flag=territories.get(site.id);
      position(pins[i],site.x,site.z);
      pins[i].dataset.owner=flag?.owner??'neutral';
      if(flag&&flag.owner!=='neutral') pins[i].style.setProperty('--flag-ink',flag.color);
      else pins[i].style.removeProperty('--flag-ink');
      pins[i].toggleAttribute('data-relay-origin',relay?.origin===site.id);
      pins[i].toggleAttribute('data-relay-locked',!!relay&&relay.origin!==site.id&&!reachable.has(site.id));
      pins[i].toggleAttribute('data-relay-open',!!relay&&relay.origin!==site.id&&reachable.has(site.id));
      pins[i].toggleAttribute('data-strategic',!!flag?.strategic);
      pins[i].title=site.name+(flag?.strategic?' · Objectif stratégique':'')+
        (flag?.ownerName?' · '+flag.ownerName:flag?.owner==='player'?' · Allié':flag?.owner==='rival'?' · Adverse':' · Neutre');
    }
    for(const entry of signals.children) position(entry,Number(entry.dataset.x),Number(entry.dataset.z));
    const size=overlay.width;
    const project=(x,z)=>[size*(.5+(normalized(x)-centerX)*zoom),size*(.5+(normalized(z)-centerZ)*zoom)];
    ink.clearRect(0,0,size,size);
    drawSignals(ink,detected,project,zoom*size/range,sessionTime,size,{labels:true});
    if(relay){
      ink.save();
      ink.fillStyle='#28372b48';
      for(const {id,shape} of territoryRegions){
        if(!shape.length||id===relay.origin||reachable.has(id)) continue;
        ink.beginPath();
        shape.forEach(([x,z],i)=>{
          const [a,b]=project(x,z);
          if(i) ink.lineTo(a,b); else ink.moveTo(a,b);
        });
        ink.closePath();ink.fill();
      }
      ink.restore();
      const from=relayAnchor(sitesById[relay.origin]), onRoute=chosen.id!==relay.origin&&reachable.has(chosen.id);
      relayConfirm.disabled=!onRoute;
      if(onRoute){
        const to=relayAnchor(chosen);
        const metres=Math.round(Math.hypot(to.x-from.x,to.z-from.z));
        const [x,z]=project(from.x,from.z),[dx,dz]=project(to.x,to.z);
        relayNote.textContent=chosen.name+' · '+metres.toLocaleString('fr-FR')+' m';
        ink.save();ink.setLineDash([9,6]);ink.lineCap='round';
        ink.beginPath();ink.moveTo(x,z);ink.lineTo(dx,dz);
        ink.strokeStyle='#26352d';ink.lineWidth=7;ink.stroke();
        ink.strokeStyle='#ffe0a2';ink.lineWidth=3.4;ink.stroke();ink.restore();
      }else relayNote.textContent=chosen.id===relay.origin?
        reachable.size>1?'Sélectionne un relais bleu sur la carte.':
          reachable.size?'Conquiers un autre territoire pour voyager.':'Conquiers le territoire du relais de départ.':
        'Tu dois contrôler les drapeaux de départ et d’arrivée.';
    }
    if(soundPoint){
      const [x,z]=project(soundPoint.x,soundPoint.z);
      ink.strokeStyle='#c69ae2';ink.lineWidth=4;
      ink.beginPath();ink.arc(x,z,11,0,Math.PI*2);ink.stroke();
    }
    const current=movement.location();
    position(arrow,current.x,current.z);
    arrow.style.setProperty('--bearing',-current.yaw+'rad');
    plus.disabled=zoom>=4;
    minus.disabled=zoom<=1;
    scale.style.setProperty('--bar-width',zoom*100/range*100+'%');
  }

  function choose(site) {
    chosen=site;
    select.value=site.id;
    label.textContent=site.name;
    description.textContent=site.description;
    updateRoute();
    for(let i=0;i<sites.length;i++) pins[i].setAttribute('aria-pressed',String(sites[i]===site));
    const dx=Math.abs(normalized(site.x)-centerX), dz=Math.abs(normalized(site.z)-centerZ);
    if(Math.max(dx,dz)*zoom>.44){
      centerX=normalized(site.x);
      centerZ=normalized(site.z);
    }
    paint();
  }

  function updateRoute(){
    const active=actions.selected()===chosen.id;
    route.textContent=active?'Retirer la destination':'Suivre ce lieu à la boussole';
    route.setAttribute('aria-pressed',String(active));
  }

  function scaleTo(value){
    const old=zoom;
    zoom=clamp(value,1,4);
    if(zoom>old){
      centerX=normalized(chosen.x);
      centerZ=normalized(chosen.z);
    }
    paint();
  }

  function texture(){
    if(!built){
      drawAtlas(canvas);
      built=true;
    }
    return canvas;
  }

  function open(){
    cancelRelay();
    texture();
    const here=movement.location();
    const nearest=sites.reduce((best,site)=>Math.hypot(site.x-here.x,site.z-here.z)
      <Math.hypot(best.x-here.x,best.z-here.z)?site:best);
    zoom=1;
    centerX=centerZ=.5;
    clearTarget();
    networkId='';networkKey='';
    choose(sites.find(site=>site.id===actions.selected())??nearest);
  }

  function clearTarget(){
    soundPoint=null;soundPanel.hidden=targetPanel.hidden=true;targetAction=null;
    stage.classList.remove('select-noise');
  }

  function cancelRelay(){
    const active=!!relay;
    relay=null;relayPanel.hidden=true;
    route.hidden=false;visit.hidden=actions.canTravel?.()===false;
    stage.removeAttribute('data-relay-mode');
    if(active) paint();
  }

  function planRelay(origin,reachable,confirm){
    clearTarget();
    relay={origin,reachable,confirm};
    relayPanel.hidden=false;route.hidden=visit.hidden=true;
    stage.setAttribute('data-relay-mode','');
    choose(sitesById[origin]);
  }

  relayConfirm.addEventListener('click',()=>{
    if(!relay||chosen.id===relay.origin||!relay.reachable().has(chosen.id)) return;
    if(!relay.confirm(chosen.id)) relayNote.textContent='Trajet indisponible. Vérifie le relais de départ et ta connexion.';
  });
  document.querySelector('#map-relay-cancel').addEventListener('click',cancelRelay);

  function planTarget(text,action){
    cancelRelay();clearTarget();targetAction=action;targetNote.textContent=text;
    targetPanel.hidden=false;targetConfirm.disabled=true;
    stage.classList.add('select-noise');paint();
  }

  function planSound(){
    cancelRelay();soundPoint=null;
    soundPanel.hidden=false;
    stage.classList.add('select-noise');
    soundTarget.textContent='Choisis un point sur la carte.';
    soundConfirm.disabled=true;
    paint();
  }

  function updateNetworks(){
    const current=detected.filter(mark=>mark.kind==='network-zone'||mark.kind==='enemy-network'||mark.kind==='portal-node');
    devices.hidden=!current.length;
    if(!current.length){networkKey='';signals.replaceChildren();return;}
    if(!current.some(mark=>mark.id===networkId)) networkId=current[0].id;
    const key=JSON.stringify(current.map(mark=>[mark.id,mark.label,mark.disabled,mark.kind,mark.schedule?.mode,mark.manageable]));
    if(key!==networkKey){
      networkKey=key;
      networkSelect.replaceChildren(...current.map(mark=>new Option(mark.label+(mark.disabled?' · en attente':''),mark.id)));
      const options=current.map(mark=>{
        const button=document.createElement('button');
        button.className='map-device-pin';
        button.type='button';
        button.dataset.network=mark.id;
        button.dataset.x=mark.x;button.dataset.z=mark.z;
        button.style.setProperty('--pin',mark.color);
        button.setAttribute('aria-label',mark.label);
        button.textContent=mark.kind==='enemy-network'?'×':'·';
        button.addEventListener('click',()=>selectNetwork(mark.id));
        return button;
      });
      signals.replaceChildren(...options);
      selectNetwork(networkId);
    }else{
      const selected=current.find(mark=>mark.id===networkId);
      if(selected) statusNetwork(selected);
    }
  }

  function statusNetwork(mark){
    const duration=Math.max(0,Math.ceil(mark.end-sessionTime));
    const state=mark.schedule?.mode==='cycle'?'À l’inversion':mark.schedule?.mode==='time'?
      'Armement dans '+Math.max(0,Math.ceil(mark.schedule.at-sessionTime))+' s':mark.disabled?'En pause':'Actif';
    networkState.textContent=(mark.kind==='enemy-network'&&!mark.manageable?'Rapproche-toi à 50 m · ':state+' · ')+Math.floor(duration/60)+' min '+duration%60+' s';
  }

  function selectNetwork(id){
    const mark=detected.find(entry=>entry.id===id);
    if(!mark) return;
    networkId=id;networkSelect.value=id;
    for(const pin of signals.children) pin.classList.toggle('selected',pin.dataset.network===id);
    statusNetwork(mark);
    const hostile=mark.kind==='enemy-network';
    networkDelay.hidden=delayLabel.hidden=hostile||mark.kind==='portal-node';
    const items=hostile?[['neutralize','Neutraliser'],['divert','Détourner']]:mark.kind==='portal'?[['remove','Retirer la paire']]:
      [...(mark.type==='tower'?[['observe','Observer']]:[]),['active','Armer'],['pause','Désactiver'],['time','Programmer'],['cycle','À l’inversion'],['remove','Retirer']];
    commands.replaceChildren(...items.map(([mode,label])=>{
      const button=document.createElement('button');
      button.type='button';button.textContent=label;
      button.disabled=hostile&&!mark.manageable;
      button.addEventListener('click',()=>{
        if(!actions.manage(id,mode,hostile,Number(networkDelay.value))) networkState.textContent='Action indisponible pour ce dispositif.';
      });
      return button;
    }));
  }

  targetConfirm.addEventListener('click',()=>{
    if(soundPoint&&targetAction?.(soundPoint)){clearTarget();paint();}
    else targetNote.textContent='Point hors de portée ou obstrué. Choisis une autre destination.';
  });
  document.querySelector('#map-target-cancel').addEventListener('click',()=>{clearTarget();paint();});
  networkSelect.addEventListener('change',()=>selectNetwork(networkSelect.value));
  soundConfirm.addEventListener('click',()=>{
    if(!soundPoint) return;
    if(actions.sound(soundPoint,soundKind.value,Number(soundDelay.value))){
      soundPanel.hidden=true;stage.classList.remove('select-noise');soundPoint=null;paint();
    }else soundTarget.textContent='Le manipulateur est en recharge.';
  });
  toggle.addEventListener('click',actions.open);
  toggle.disabled=false;
  select.addEventListener('change',()=>choose(sites.find(site=>site.id===select.value)));
  visit.addEventListener('click',()=>{
    if(relay||actions.canTravel?.()===false) return;
    const [x,z,yaw,pitch]=chosen.view;
    prepare(x,z,yaw);
    movement.visit(x,z,yaw,pitch);
    actions.travel();
  });
  plus.addEventListener('click',()=>scaleTo(zoom*1.52));
  minus.addEventListener('click',()=>scaleTo(zoom/1.52));
  stage.addEventListener('wheel',event=>{
    event.preventDefault();
    scaleTo(zoom*(event.deltaY<0?1.27:.785));
  },{passive:false});
  stage.addEventListener('pointerdown',event=>{
    if(event.target instanceof HTMLButtonElement||zoom<=1) return;
    drag={id:event.pointerId,x:event.clientX,z:event.clientY,distance:0};
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove',event=>{
    if(drag?.id!==event.pointerId) return;
    const size=stage.clientWidth;
    drag.distance+=Math.hypot(event.clientX-drag.x,event.clientY-drag.z);
    centerX-=(event.clientX-drag.x)/(size*zoom);
    centerZ-=(event.clientY-drag.z)/(size*zoom);
    drag.x=event.clientX;drag.z=event.clientY;
    paint();
  });
  let lastPan=-Infinity;
  stage.addEventListener('lostpointercapture',()=>{if(drag?.distance>6) lastPan=performance.now();drag=null;});
  stage.addEventListener('click',event=>{
    if(soundPanel.hidden&&targetPanel.hidden||performance.now()-lastPan<100) return;
    event.stopPropagation();
    const rect=stage.getBoundingClientRect();
    const x=((event.clientX-rect.left)/rect.width-.5)/zoom+centerX;
    const z=((event.clientY-rect.top)/rect.height-.5)/zoom+centerZ;
    soundPoint={x:clamp(x*range-worldEdge,-worldEdge,worldEdge),z:clamp(z*range-worldEdge,-worldEdge,worldEdge)};
    if(targetAction){targetNote.textContent='Point choisi.';targetConfirm.disabled=false;}
    else {soundTarget.textContent='Point choisi. Sélectionne le bruit et le délai.';soundConfirm.disabled=false;}
    paint();
  },true);
  return {open,texture,planSound,planTarget,planRelay,cancelRelay,signals(next,time){
    detected=next;sessionTime=time;
    updateNetworks();
    paint();
  }};
}
