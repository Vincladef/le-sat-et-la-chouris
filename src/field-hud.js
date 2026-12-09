import { formatGold, territorialDividend, territorialIncome } from './economy.js';
import { sitesById, strategicFlag, strategicReward } from './territory-rules.js';
import { fieldCompass } from './compass.js';
import { byId } from './catalog.js';
import { icon } from './game-art.js';
import { sites, worldEdge } from './regions.js';
import { fieldGuide, gearHint } from './field-guide.js';
import { drawSignals } from './map-signals.js';

export function renderBar(host,session,{interactive=false}={}) {
  const {state}=session;
  const cells=[];
  const slots=interactive?state.bar.map((_,i)=>i):session.nearbySlots();
  for(const i of slots){
    const id=state.bar[i], item=byId[id==='binoculars'&&session.owned('thermal')?'thermal':id];
    const label='Emplacement '+(i+1)+(item?' · '+item.name:' · vide');
    const tag=interactive?'button':'div';
    cells.push('<'+tag+(interactive?' type="button"':'')+' class="gear-slot'+(item?(state.slot===i?' selected':''):' empty')+
      '" data-slot="'+i+'" aria-label="'+label+'" title="'+label+'"'+
      (interactive&&item?' draggable="true"':'')+'>'+
      (i<9?'<kbd>'+(i+1)+'</kbd>':'<span class="slot-index">'+(i+1)+'</span>')+
      '<span class="slot-symbol">'+(item?icon(item.id,42):'')+'</span>'+
      (!interactive&&id==='jetpack'?'<span class="slot-fuel" role="meter" aria-label="Énergie du jetpack" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><i></i></span>':'')+
      '<span class="slot-cooldown" hidden></span></'+tag+'>');
  }
  host.innerHTML=cells.join('');
}

export function fieldHud(movement,getSession,actions) {
  const node=document.querySelector('#game-hud');
  const role=document.querySelector('#cycle-role'), score=document.querySelector('#capture-score');
  const clock=document.querySelector('#cycle-clock');
  const groupToggle=document.querySelector('#group-score-toggle'), groupList=document.querySelector('#group-scores');
  let groupCache='';
  function toggleScores(open=groupList.hidden){
    groupList.hidden=!open;
    groupToggle.setAttribute('aria-expanded',String(open));
  }
  groupToggle.addEventListener('click',()=>toggleScores());
  const time=document.querySelector('#cycle-time');
  const strategic=document.querySelector('#strategic-flag');
  const ledger=document.querySelector('#gold-value');
  const menuGold=document.querySelector('#menu-gold');
  const menuClock=document.querySelector('#menu-clock');
  const chestClock=document.querySelector('#chest-clock');
  const sprintFlag=document.querySelector('#sprint-mode');
  const sprintTouch=document.querySelector('#sprint-touch');
  const smokeView=document.querySelector('#smoke-view');
  const gain=document.querySelector('#gold-gain');
  const stamina=document.querySelector('#stamina-meter');
  const bar=document.querySelector('#quickbar');
  const name=document.querySelector('#equipped-name');
  const prompt=document.querySelector('#world-interaction');
  const guide=fieldGuide(document.querySelector('#field-note'));
  const roleArt=document.querySelector('#role-art'), shield=document.querySelector('#capture-shield');
  const captureEvent=document.querySelector('#capture-event'), payout=document.querySelector('#territory-payout');
  const estate=document.querySelector('#estate-value'), estateLinks=document.querySelector('#links-value'), income=document.querySelector('#income-value'), dividendNode=document.querySelector('#dividend-value');
  const write=(node,text)=>{if(node.textContent!==text) node.textContent=text;};
  let captureEnd=0,payoutEnd=0,nextAdvice=0;
  let majorFlip=null;
  const toast=document.querySelector('#game-toast');
  const flash=document.querySelector('#inversion-flash');
  const scope=document.querySelector('#binocular-view');
  const use=document.querySelector('#touch-use');
  const power=document.querySelector('#throw-power');
  const powerFill=power.querySelector('i'), powerLabel=power.querySelector('strong');
  const skillHint=document.querySelector('#skill-hint');
  const flagProgress=document.querySelector('#flag-progress'), flagNotice=document.querySelector('#flag-notice');
  const compass=fieldCompass(), capturePrompt=document.querySelector('#capture-prompt');
  const alert=document.querySelector('#territory-alert');
  let attack=null, attackUntil=0;
  let scoredUntil=0;
  let flagNoticeUntil=0;
  const capture=document.querySelector('#touch-capture');
  const map=document.querySelector('#mini-map');
  const context=map.getContext('2d');
  const size=map.width, center=size/2;
  const miniScale=document.querySelector('#mini-map-panel small');
  const miniIn=document.querySelector('#mini-in'), miniOut=document.querySelector('#mini-out');
  const levels=[1,1.5,2.25,3];
  let overview=0;
  context.imageSmoothingQuality='high';
  const coarse=matchMedia('(pointer:coarse)').matches;
  let picture=null, cache='', oldTime='', recent=0, flashEnd=0, gainEnd=0, miniTime=-1, goldGain=0;
  let goldFrom=0,goldTo=0,goldAt=0,shownGold=0,spentUntil=0,flashing=-1,flashUntil=0;
  document.querySelector('#gold-icon').innerHTML=icon('coin',23);
  for(const [id,picture] of [['estate-flag','flag'],['estate-link','link'],['estate-cycle','cycle']]){
    document.getElementById(id).insertAdjacentHTML('beforeend',icon(picture,15));
  }
  menuGold.firstElementChild.innerHTML=icon('coin',25);
  document.querySelector('#open-controls').addEventListener('click',()=>actions.menu('controls'));
  document.querySelector('#mini-map-panel').addEventListener('click',()=>actions.menu('map'));
  miniIn.addEventListener('click',()=>setOverview(overview+1));
  miniOut.addEventListener('click',()=>setOverview(overview-1));
  setOverview(0);
  document.querySelector('#open-inventory').addEventListener('click',()=>actions.menu('inventory'));
  prompt.addEventListener('click',()=>actions.beginUse('prompt'));
  capture.addEventListener('click',actions.capture);
  capturePrompt.addEventListener('click',actions.capture);
  alert.addEventListener('click',()=>{if(attack) actions.alert(attack.id);});
  use.addEventListener('pointerdown',event=>{
    if(event.button!==0) return;
    use.setPointerCapture(event.pointerId);
    actions.beginUse(event.pointerId);
  });
  use.addEventListener('pointerup',event=>actions.releaseUse(event.pointerId));
  for(const name of ['pointercancel','lostpointercapture']){
    use.addEventListener(name,event=>actions.cancelUse(event.pointerId));
  }
  use.addEventListener('click',event=>{
    if(event.detail!==0) return;
    actions.beginUse('keyboard');
    actions.releaseUse('keyboard');
  });
  const browse=[
    {button:document.querySelector('#quickbar-back'),side:'à gauche',step:-1},
    {button:document.querySelector('#quickbar-next'),side:'à droite',step:1},
  ];
  for(const {button,step} of browse){
    button.addEventListener('click',()=>{
      const slots=getSession().nearbySlots();
      actions.select((step<0?slots[0]:slots.at(-1))+step);
    });
  }
  bar.addEventListener('click',e=>{
    const slot=e.target.closest('[data-slot]');
    if(slot&&getSession().state.bar[Number(slot.dataset.slot)]) actions.select(Number(slot.dataset.slot));
  });

  function setOverview(index){
    overview=Math.max(0,Math.min(levels.length-1,index));
    miniOut.disabled=overview===0;
    miniIn.disabled=overview===levels.length-1;
    miniScale.style.setProperty('--mini-scale',100*levels[overview]/(worldEdge*2)*100+'%');
    miniTime=-Infinity;
  }

  function drawMap(foreground,signals,seconds) {
    const {x,z,yaw}=movement.location();
    const range=worldEdge*2/levels[overview], step=size/range;
    const bound=worldEdge-range/2;
    const mapX=Math.min(bound,Math.max(-bound,x));
    const mapZ=Math.min(bound,Math.max(-bound,z));
    const project=(a,b)=>[center+(a-mapX)*step,center+(b-mapZ)*step];
    const [playerX,playerZ]=project(x,z);
    context.fillStyle='#49604d';
    context.fillRect(0,0,size,size);
    if(picture){
      const meters=worldEdge*2/picture.width, sx=(mapX+worldEdge-range/2)/meters, sz=(mapZ+worldEdge-range/2)/meters;
      context.drawImage(picture,sx,sz,range/meters,range/meters,0,0,size,size);
    }
    context.fillStyle='#10392f30';
    context.fillRect(0,0,size,size);
    context.strokeStyle='#f9e4ac35';
    context.lineWidth=1;
    context.fillStyle='#efe4b6';
    context.strokeStyle='#344a36';
    context.lineWidth=1.6;
    for(const site of sites){
      const [a,b]=project(site.x,site.z);
      if(a<3||a>size-3||b<3||b>size-3) continue;
      context.beginPath();
      context.arc(a,b,3.8,0,Math.PI*2);
      context.fill();
      context.stroke();
    }
    drawSignals(context,signals,project,step,seconds,size);
    context.save();
    // Keep the player arrow visible on the rim while preserving the overview at map boundaries.
    context.translate(Math.min(size-14,Math.max(14,playerX)),Math.min(size-14,Math.max(14,playerZ)));
    context.rotate(-yaw);
    context.fillStyle=foreground;
    context.strokeStyle='#23352e';
    context.lineWidth=2.1;
    context.beginPath();context.moveTo(0,-12);context.lineTo(7,8);context.lineTo(0,4);context.lineTo(-7,8);context.closePath();
    context.fill();context.stroke();
    context.restore();
  }

  return {
    toggleScores,
    cycleMiniZoom(){setOverview((overview+1)%levels.length);},
    adjustMiniZoom(delta){setOverview(overview+delta);},
    setMap(value){picture=value;},
    note(message,symbol='coin'){
      recent=performance.now()+2350;
      toast.hidden=false;
      toast.innerHTML=icon(symbol,20)+'<span></span>';
      toast.lastElementChild.textContent=message;
    },
    award(value){
      if(performance.now()>gainEnd) goldGain=0;
      goldGain+=value;
      gainEnd=performance.now()+1300;
      gain.textContent='+'+formatGold(goldGain);
      gain.hidden=false;
    },
    spent(){spentUntil=performance.now()+460;},
    territoryIncome(value,count,bonus){
      payoutEnd=performance.now()+5200;
      payout.innerHTML=icon('coin',26)+'<strong>+'+formatGold(value)+' or</strong> <span>Dividende'+(bonus?' · prime +'+bonus:'')+'</span>';
      payout.hidden=false;
    },
    territoryNotice(name,owner,count,links,rise){
      flagNoticeUntil=performance.now()+5200;
      flagNotice.lastElementChild.textContent=name+(owner==='player'?' · '+count+' terr. · '+links+' liaisons':'')+(rise?' · +'+rise+' or par cycle':'');
      flagNotice.firstElementChild.textContent=owner==='player'?'Drapeau capturé · toi':'Drapeau capturé · adversaire';
      flagNotice.dataset.owner=owner;
    },
    flagAlert(next){
      attack=next;attackUntil=performance.now()+(next.status==='active'?1350:4800);
      alert.firstElementChild.textContent=next.status==='active'?'Ton territoire est attaqué':
        next.status==='captured'?'Territoire perdu':'Conquête interrompue';
      alert.querySelector('span').textContent=sitesById[next.id]?.name??'';
      alert.querySelector('progress').value=next.progress;
    },
    captureFeedback(won){
      scoredUntil=performance.now()+800;
      score.dataset.point=won?'won':'lost';
      captureEnd=performance.now()+1650;
      captureEvent.dataset.outcome=won?'won':'lost';
      captureEvent.firstElementChild.innerHTML=icon(won?'sat':'chouris',58);
      captureEvent.lastElementChild.textContent=won?'Capture réussie':'Tu as été attrapé';
      captureEvent.hidden=false;
    },
    slotFlash(index){flashing=index;flashUntil=performance.now()+560;},
    flip(value,side){
      majorFlip={value,side};
      guide.add('turn');
    },
    reset(){
      toggleScores(false);groupCache='';groupToggle.hidden=true;
      guide.reset();cache='';captureEnd=payoutEnd=nextAdvice=0;majorFlip=null;
      recent=flashEnd=gainEnd=0;
      spentUntil=flashUntil=flagNoticeUntil=0;
      attack=null;attackUntil=0;
      scoredUntil=0;delete score.dataset.point;
      document.body.classList.remove('capture-ready');
    },
    update(world,zoom,throwCharge,skills,flags,hunt){
      const session=getSession(), {state}=session, now=performance.now(), active=movement.isActive();
      node.hidden=!state.started;
      document.body.classList.toggle('game-started',state.started);
      if(goldTo!==state.gold){
        goldFrom=shownGold;goldTo=state.gold;goldAt=now;
      }
      const progress=Math.min(1,(now-goldAt)/350);
      shownGold=Math.round(goldTo+(goldFrom-goldTo)*(1-progress)**3);
      const balance=formatGold(shownGold);
      if(ledger.textContent!==balance) ledger.textContent=balance;
      if(menuGold.querySelector('strong').textContent!==balance) menuGold.querySelector('strong').textContent=balance;
      menuGold.classList.toggle('spending',now<spentUntil);
      if(!state.started) return;
      const objective=flags.strategic();
      const next=strategicFlag(state.seed,state.cycle+1), soon=state.remaining<=18;
      const objectiveText=objective?objective.name+' · jusqu’à +'+strategicReward+' or'+(soon?' · Puis '+next.name:''):'';
      if(strategic.textContent!==objectiveText) strategic.textContent=objectiveText;
      strategic.classList.toggle('imminent',soon);
      compass(hunt.view,hunt.clues,hunt.territories,hunt.destination,state.role,state.seconds);
      capturePrompt.hidden=!hunt.capture||coarse;
      document.body.classList.toggle('capture-ready',hunt.capture);
      alert.hidden=!attack||now>=attackUntil;
      const count=flags.ownedCount(), links=flags.links();
      const dividend=territorialDividend(count,links,flags.controls(objective?.id));
      write(estate,String(count));
      write(estateLinks,String(links));
      const passive=territorialIncome(count,links)/36;
      write(income,'≈ '+passive.toLocaleString('fr-FR',{maximumFractionDigits:1})+' or');
      write(dividendNode,'≤ '+formatGold(dividend)+' or');
      const group=state.group, scoreText=group?group.scores[group.seat]+' / 3':state.score.join(' – ');
      if(score.textContent!==scoreText) score.textContent=scoreText;
      groupToggle.hidden=!group;
      if(group&&!groupList.hidden){
        const signature=JSON.stringify(group);
        if(signature!==groupCache){
          groupCache=signature;
          groupList.replaceChildren(...group.scores.map((value,index)=>({value,index})).sort((a,b)=>b.value-a.value)
            .map(({value,index})=>{
              const row=document.createElement('li'), points=document.createElement('b');
              row.textContent=group.names[index]+(index===group.seat?' · toi':'')+(index===group.hunter?' · Sat':'');
              points.textContent=value;row.append(points);
              return row;
            }));
        }
      }
      if(score.dataset.point&&now>=scoredUntil) delete score.dataset.point;
      const flag=flags.progress();
      flagProgress.hidden=!flag||!active;
      if(flag){
        const label=flag.contested?'Capture contestée':flag.name;
        if(flagProgress.firstElementChild.textContent!==label) flagProgress.firstElementChild.textContent=label;
        flagProgress.lastElementChild.value=flag.value;
      }
      flagNotice.hidden=now>=flagNoticeUntil;
      gain.hidden=now>=gainEnd;
      toast.hidden=now>=recent;
      captureEvent.hidden=now>=captureEnd;
      payout.hidden=now>=payoutEnd;
      if(majorFlip&&captureEvent.hidden){
        flashEnd=now+2050;
        flash.dataset.role=majorFlip.side;
        flash.firstElementChild.innerHTML=icon(majorFlip.side,54);
        flash.lastElementChild.textContent=majorFlip.value;
        flash.hidden=false;majorFlip=null;
      }
      flash.hidden=now>=flashEnd;
      const protectedFor=Math.ceil(hunt.protection);
      shield.hidden=!active||protectedFor<=0;
      if(!shield.hidden) write(shield,'Capture protégée · '+protectedFor+' s');
      scope.hidden=!zoom||!active;
      power.hidden=throwCharge===null||!active;
      if(!power.hidden){
        const percent=Math.round(throwCharge*100);
        powerFill.style.transform='scaleX('+throwCharge+')';
        powerLabel.textContent=percent+' %';
        power.setAttribute('aria-valuenow',String(percent));
      }
      const flight=movement.location();
      const tip=skills.hint();
      skillHint.hidden=!tip||!active;
      if(skillHint.textContent!==tip) skillHint.textContent=tip;
      capture.hidden=!coarse||!hunt.capture;
      const n=Math.ceil(state.remaining);
      const formatted=String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
      if(formatted!==oldTime){time.textContent=formatted;oldTime=formatted;}
      write(role,state.role==='sat'?'Sat':'Chouris');
      const roleLabel=group&&group.hunter!==group.seat?'Sat · '+group.names[group.hunter]:role.textContent;
      if(clock.title!==roleLabel) clock.title=roleLabel;
      if(roleArt.dataset.role!==state.role){
        roleArt.dataset.role=state.role;
        roleArt.innerHTML=icon(state.role,25);
      }
      for(const clock of [menuClock,chestClock]){
        clock.lastElementChild.textContent=formatted;
        clock.firstElementChild.textContent=role.textContent;
        clock.classList.toggle('imminent',state.remaining<4.2);
      }
      clock.dataset.role=state.role;
      clock.classList.toggle('imminent',state.remaining<4.2);

      const main=movement.stamina();
      stamina.firstElementChild.style.transform='scaleX('+main.current/main.max+')';
      stamina.setAttribute('aria-valuenow',String(Math.round(main.current)));
      stamina.setAttribute('aria-valuemax',String(main.max));
      stamina.classList.toggle('tired',main.current/main.max<.22);
      sprintFlag.hidden=!main.sprint;
      sprintFlag.classList.toggle('running',main.running);
      sprintTouch.setAttribute('aria-pressed',String(main.sprint));
      const cover=world.smokeCover();
      smokeView.hidden=cover<=0;
      smokeView.style.opacity=cover.toFixed(3);

      const slots=session.nearbySlots();
      const signature=JSON.stringify([state.bar,slots[0],session.owned('thermal')]);
      if(signature!==cache) {
        cache=signature;
        const oldPositions=new Map([...bar.children].map(node=>[node.dataset.slot,node.offsetLeft]));
        renderBar(bar,session);
        for(const [index,{button,side}] of browse.entries()){
          const count=index===0?slots[0]:Math.max(0,state.bar.length-1-slots.at(-1));
          const label=count+' équipement'+(count===1?'':'s')+' '+side;
          button.disabled=count===0;
          button.title=label;
          button.setAttribute('aria-label',label);
          button.querySelector('b').textContent=count;
        }
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&state.bar.length>5){
          for(const node of bar.children){
            const delta=(oldPositions.get(node.dataset.slot)??node.offsetLeft)-node.offsetLeft;
            if(delta) node.animate([{transform:'translateX('+delta+'px)'},{transform:'translateX(0)'}],{duration:145,easing:'ease-out'});
            else if(!oldPositions.has(node.dataset.slot)) node.animate([{opacity:.3},{opacity:1}],{duration:145});
          }
        }
      }
      for(const gear of bar.children){
        const i=Number(gear.dataset.slot), id=state.bar[i], item=byId[id], cell=gear.lastElementChild;
        if(id==='jetpack'){
          const gauge=gear.querySelector('.slot-fuel'), ratio=flight.fuel/byId.jetpack.fuel;
          gauge.style.setProperty('--fuel',String(ratio));
          gauge.toggleAttribute('data-low',ratio<.25);
          const percent=String(Math.round(ratio*100));
          if(gauge.getAttribute('aria-valuenow')!==percent) gauge.setAttribute('aria-valuenow',percent);
        }
        gear.classList.toggle('selected',!!item&&i===state.slot);
        gear.classList.toggle('slot-flash',now<flashUntil&&i===flashing);
        const wait=item?session.cooling(id):0;
        cell.hidden=wait<=0;
        if(wait>0){
          write(cell,Math.ceil(wait)+' s');
        cell.style.setProperty('--ready',Math.min(1,wait/session.resolve(id).cooldown));
        }
      }
      const id=state.bar[state.slot], equipped=byId[id==='binoculars'&&session.owned('thermal')?'thermal':id];
      const wait=equipped?session.cooling(equipped.id):0;
      const instructions=gearHint(equipped,wait,flight,world.preview(),equipped?.placement?world.deployReady():null,zoom);
      name.hidden=!equipped;
      if(equipped) write(name,equipped.name+' · '+instructions);
      use.hidden=(!coarse&&!!document.pointerLockElement)||!equipped||!active;
      const useLabel=equipped?.throwable?'Lancer':equipped?.id==='sound'?'Programmer':equipped?.id==='jetpack'?'Propulser':'Utiliser';
      if(use.textContent!==useLabel){
        use.textContent=useLabel;
        use.setAttribute('aria-label',equipped?.throwable?'Maintenir pour charger le lancer':equipped?.id==='sound'?'Programmer un faux bruit':equipped?.id==='jetpack'?'Maintenir pour voler au jetpack':'Utiliser l’objet sélectionné');
      }
      const nearby=world.near(), pending=world.pending(), preview=world.preview();
      const onFoot=!movement.observer();
      const flagAt=onFoot&&flags.near(flight), portal=onFoot&&skills.expansion.portalHere();
      const info=portal?'Traverser le portail':flagAt?'Capturer le drapeau':
        pending?'Ouverture… '+Math.max(.1,pending.end-state.seconds).toFixed(1)+' s':
        nearby?(nearby.illusion&&!nearby.chestLike?'Examiner':nearby.stage===1?'Reprendre le choix':'Ouvrir le coffre'):
        hunt.relay?'Choisir une destination':
        preview?(preview.at.valid?'Confirmer · '+preview.item.name:'Vise un emplacement dégagé'):'';
      prompt.hidden=!(info&&active)||hunt.capture;
      prompt.disabled=(!portal&&!flagAt&&!!pending)||info.startsWith('Vise un emplacement');
      write(prompt.firstElementChild,coarse?'Toucher':'Clic gauche');
      write(prompt.lastElementChild,info);
      if(active){
        guide.add('start');
        if(nearby&&!nearby.illusion) guide.add('chest');
        if(flagAt) guide.add('flag');
        if(hunt.relay) guide.add('relay');
        if(hunt.territories.length) guide.add('villages');
        for(const clue of hunt.clues) if(['sector','near','pulse','fix'].includes(clue.className)) guide.add(clue.className);
        if(hunt.sound) guide.add('pulse');
        if(now>=nextAdvice){
          nextAdvice=now+1000;
          if(Object.values(byId).some(item=>session.availability(item.id)==='available')) guide.add('purchase');
        }
      }
      guide.update(now,active,now<flashEnd||now<captureEnd||!alert.hidden);
      if(now-miniTime>125){
        miniTime=now;
        drawMap(state.color??(state.role==='sat'?'#f0aa72':'#f3d9a1'),hunt.mapMarks,state.seconds);
      }
    },
  };
}
