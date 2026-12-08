import { branches, byId, catalog, chestTypes, typeNames } from './catalog.js';
import { formatGold, fragmentCashValue, fragmentValue, testGoldAmount, voucherExchange } from './economy.js';
import { renderBar } from './field-hud.js';
import { icon } from './game-art.js';
import { powerCatalog } from './power-catalog.js';

const $=selector=>document.querySelector(selector);
const statusNames={available:'Disponible',owned:'Acquis',poor:'Or insuffisant',locked:'Prérequis'};

export function expeditionMenu(map,getSession,actions) {
  const panel=$('#atlas'), chest=$('#chest-dialog');
  const nav=$('#menu-tabs'), shopFeedback=$('#shop-feedback');
  const skillList=$('#skill-nodes'), detail=$('#skill-detail'), powers=$('#powers-view');
  const mobileCatalogue=matchMedia('(max-width:760px)');
  const items=$('#inventory-items'), slots=$('#inventory-slots'), equipHelp=$('#equip-help');
  const choices=$('#chest-choices'), confirm=$('#confirm-expedition');
  const fragmentStock=$('#fragment-stock'), fragmentLedger=$('#menu-fragments');
  const packInfo=$('#inventory-detail');
  const testResult=$('#test-gold-result');
  let economyKey='';
  let tab='skills', chosen='turbo', held=null, inspected=null, dragSource=null;
  const paths=powerCatalog($('#skill-branches'),skillList,(id,reveal)=>{
    if(chosen!==id) shopFeedback.textContent='';
    chosen=id;
    const show=reveal&&mobileCatalogue.matches;
    powers.toggleAttribute('data-detail',show);
    renderSkills(!reveal);
    if(show) detail.querySelector('.catalog-back').focus();
    return show;
  },purchaseSkill);
  if(actions.testGold){
    $('#testing-gold').hidden=false;
    $('#test-gold').textContent='+'+formatGold(testGoldAmount)+' or';
  }

  function showDetails(id=null) {
    inspected=id;
    if(held&&held!==id){
      held=null;
      renderInventory();
    }
    if(id) inspectItem(id);
    else packInfo.innerHTML='<p class="empty-sac">Sélectionne un objet pour lire sa fiche.</p>';
  }

  function stateText(item,session){
    const status=session.availability(item.id);
    if(status==='locked') return byId[item.requires].name+' requis';
    if(status==='poor') return formatGold(session.price(item.id)-session.state.gold)+' or manquant';
    return statusNames[status];
  }

  function renderSkills(refresh=true) {
    const session=getSession();
    if(refresh) paths.render(session,chosen);
    else paths.select(chosen);
    const item=byId[chosen];
    const availability=session.availability(item.id);
    const discount=session.offer(item.id);
    const assigned=session.state.bar.indexOf(item.id==='thermal'?'binoculars':item.id);
    const stats=[
      item.duration?['Durée',item.duration.toLocaleString('fr-FR')+' s']:null,
      item.range?[item.throwable?'Portée max.':'Portée',item.range.toLocaleString('fr-FR')+' m']:null,
      item.radius?['Rayon',item.radius.toLocaleString('fr-FR')+' m']:null,
      item.cooldown?['Recharge',item.cooldown.toLocaleString('fr-FR')+' s']:null,
    ].filter(Boolean);
    detail.innerHTML='<button class="catalog-back" type="button">← Toutes les cartes</button><div class="detail-title">'+icon(item.id,58)+'<div><span>'+typeNames[item.type]+'</span><h3>'+item.name+'</h3></div></div>'+
      '<p>'+item.description+'</p>'+
      (stats.length?'<dl>'+stats.map(([a,b])=>'<div><dt>'+a+'</dt><dd>'+b+'</dd></div>').join('')+'</dl>':'')+
      (session.state.voucher?'<p class="discount-note">Bon actif · −'+Math.round(session.state.voucher*100)+' % sur le prochain achat.</p>':'')+
      (availability!=='owned'&&session.state.fragments?'<label class="fragment-option"><input id="spend-fragments" type="checkbox" '+(session.state.spendFragments?'checked':'')+
        '> Utiliser les fragments'+(discount.fragments?' · '+discount.fragments+' pour −'+discount.fragments*fragmentValue+' or':'')+'</label>':'')+
      '<div class="detail-actions"><span class="state-label" data-state="'+availability+'">'+stateText(item,session)+'</span>'+
      (availability==='owned'?'<button class="primary-action" type="button" data-pack="'+item.id+'">'+
        (assigned<0?'Équiper':'Équipé · '+(assigned+1))+'</button>':
        '<button class="primary-action" type="button" data-buy="'+item.id+'" '+(availability!=='available'?'disabled':'')+
        '>Acheter pour '+session.price(item.id)+' or</button>')+'</div>';
  }

  function inspectItem(id) {
    const session=getSession(), item=session.resolve(id==='binoculars'&&session.owned('thermal')?'thermal':id);
    const slot=session.state.bar.indexOf(id);
    const facts=[
      slot>=0?'Emplacement '+(slot+1):null,
      item.duration?'Durée '+item.duration.toLocaleString('fr-FR')+' s':null,
      item.cooldown?'Recharge '+item.cooldown.toLocaleString('fr-FR')+' s':null,
      item.range?(item.throwable?'Portée max. ':'Portée ')+item.range.toLocaleString('fr-FR')+' m':null,
      item.effect==='smoke'?'Diamètre '+item.radius*2+' m':null,
    ].filter(Boolean);
    packInfo.innerHTML='<div class="detail-art">'+icon(item.id,99)+'</div><small>'+typeNames[item.type]+'</small><h3>'+item.name+
      '</h3><p>'+item.description+'</p>'+(facts.length?'<div class="item-facts">'+facts.map(fact=>'<span>'+fact+'</span>').join('')+'</div>':'');
  }

  function renderInventory(){
    const session=getSession();
    const active=catalog.filter(item=>item.id!=='thermal'&&session.has(item.id));
    if(held&&!session.has(held)) held=null;
    const tile=item=>{
      const assigned=session.state.bar.indexOf(item.id);
      const appearance=item.id==='binoculars'&&session.owned('thermal')?byId.thermal:item;
      return '<button class="inventory-item" type="button" draggable="true" data-item="'+item.id+'" aria-pressed="'+(held===item.id)+
        '" title="'+item.name+' · '+item.description+'"'+(assigned>=0?' data-assigned="'+(assigned+1)+'"':'')+'>'+
        '<span class="tile-art">'+icon(appearance.id,61)+'</span><strong>'+appearance.name+'</strong>'+
        (assigned<0?'':'<kbd class="tile-slot">'+(assigned+1)+'</kbd>')+
        '</button>';
    };
    items.innerHTML=active.length?branches.map(branch=>{
      const entries=active.filter(item=>item.branch===branch.id);
      if(!entries.length) return '';
      return '<section class="inventory-group"><h3>'+icon(branch.icon,19)+branch.name+'</h3><div class="inventory-tiles">'+entries.map(tile).join('')+'</div></section>';
    }).join(''):'<p class="empty-sac">Ton sac est vide. Ouvre un coffre ou achète un équipement.</p>';
    renderBar(slots,session,{interactive:true});
    selection();
    if(inspected) inspectItem(inspected);
  }

  function selection(){
    for(const button of items.querySelectorAll('[data-item]')){
      button.setAttribute('aria-pressed',String(button.dataset.item===held));
    }
    equipHelp.textContent=held?'Choisis un emplacement pour '+byId[held].name+'.':
      'Double-clic pour équiper. Glisse un objet pour choisir sa case.';
  }

  function render(){
    if(tab==='skills') renderSkills();
    if(tab==='inventory') renderInventory();
  }

  function go(next) {
    if(actions.allowPractice){
      const practice=actions.allowPractice();
      $('#testing-gold').hidden=!practice;
      $('#training-toggle').closest('label').hidden=!practice;
      $('#new-expedition').hidden=!practice;
      $('#duel-export-live').hidden=practice;
    }
    tab=next;
    powers.removeAttribute('data-detail');
    panel.dataset.section=next;
    $('#atlas-title').textContent=({map:'Les Grands Pins',skills:'Compétences',inventory:'Inventaire',settings:'Paramètres',controls:'Commandes'})[next];
    for(const node of panel.querySelectorAll('[data-panel]')) node.hidden=node.dataset.panel!==next;
    for(const button of nav.querySelectorAll('[data-tab]')) button.setAttribute('aria-current',button.dataset.tab===next?'page':'false');
    confirm.hidden=true;
    if(next==='map') map.open();
    refreshEconomy(true);
    render();
  }

  function open(next) {
    const wasOpen=panel.open;
    if(!wasOpen) panel.showModal();
    if(!wasOpen){
      held=null;
      showDetails();
    }
    go(next);
    if(!wasOpen) $('#atlas-close').focus({preventScroll:true});
  }

  function confirmReward(spec){
    const session=getSession();
    if(spec.kind==='gold') return {title:spec.value+' or',icon:'coin',note:'Ajoutés immédiatement à ton solde.',kind:'Or'};
    if(spec.kind==='fragments') return {title:spec.value+' fragments',icon:'fragments',kind:'Investissement',
      note:'Jusqu’à '+spec.value*fragmentValue+' or de remise, répartis sur tes futurs achats.'};
    const percent=Math.round(spec.value*100);
    return session.state.voucher>=spec.value?
      {title:voucherExchange(spec.value)+' or',icon:'coin',note:'Ton bon actuel est au moins aussi avantageux.',kind:'Compensation'}:
      {title:'Bon de −'+percent+' %',icon:'voucher',note:'Appliqué à ton prochain achat, en plus des fragments.',kind:'Prochain achat'};
  }

  function refreshEconomy(force=false){
    if(!panel.open&&!force) return;
    const session=getSession(), {fragments,gold,voucher}=session.state;
    const key=[fragments,gold,voucher,session.state.owned.size,session.state.spendFragments].join('/');
    if(!force&&key===economyKey) return;
    economyKey=key;
    fragmentLedger.hidden=!fragments;
    fragmentLedger.querySelector('strong').textContent=fragments;
    fragmentStock.hidden=!fragments;
    fragmentStock.firstElementChild.textContent=fragments+' fragments · '+fragments*fragmentValue+' or de remise';
    fragmentStock.lastElementChild.textContent='Convertir en '+fragments*fragmentCashValue+' or';
    if(tab==='skills'&&!force) renderSkills();
  }

  function showChest(entity) {
    const type=chestTypes[entity.chestType];
    $('#chest-drawing').innerHTML=icon('chest',51);
    $('#chest-title').textContent=type.name;
    chest.style.setProperty('--loot-accent',type.color);
    choices.innerHTML=entity.rewards.map((spec,i)=>{
      const offer=confirmReward(spec);
      return '<button type="button" class="reward-choice" data-reward="'+i+'" style="--order:'+i+'">'+
        '<span class="reward-illustration">'+icon(offer.icon,53)+'</span><small>'+offer.kind+'</small>'+
        '<strong>'+offer.title+'</strong><span class="reward-description">'+offer.note+'</span><span class="take-reward">Prendre <span>↗</span></span></button>';
    }).join('');
    if(!chest.open) chest.showModal();
    $('#chest-close').focus({preventScroll:true});
  }

  nav.addEventListener('click',event=>{
    const button=event.target.closest('[data-tab]');
    if(button) go(button.dataset.tab);
  });
  $('#test-gold').addEventListener('click',()=>{
    const balance=actions.testGold?.();
    if(balance!==undefined) testResult.textContent='Solde d’essai · '+formatGold(balance)+' or';
  });
  detail.addEventListener('click',event=>{
    if(event.target.closest('.catalog-back')){
      powers.removeAttribute('data-detail');
      skillList.querySelector('[aria-pressed=true]')?.focus();
      return;
    }
    const item=event.target.closest('[data-pack]');
    if(item){
      held=item.dataset.pack==='thermal'?'binoculars':item.dataset.pack;
      showDetails(held);
      go('inventory');
      slots.querySelector('button').focus({preventScroll:true});
      return;
    }
    const purchase=event.target.closest('[data-buy]');
    if(purchase) purchaseSkill(purchase.dataset.buy);
  });
  detail.addEventListener('change',event=>{
    if(event.target.id!=='spend-fragments') return;
    getSession().state.spendFragments=event.target.checked;
    refreshEconomy();
    detail.querySelector('#spend-fragments')?.focus({preventScroll:true});
  });
  $('#fragment-exchange').addEventListener('click',()=>actions.exchange());

  function purchaseSkill(id){
    if(!actions.buy(id)) return false;
    return true;
  }

  function purchaseReceipt(id){
    if(tab!=='skills'){render();return;}

    chosen=id;
    if(mobileCatalogue.matches) powers.setAttribute('data-detail','');
    renderSkills();
    const selected=skillList.querySelector('[aria-pressed=true]');
    paths.animate(id);
    (mobileCatalogue.matches?detail.querySelector('.catalog-back'):selected)?.focus({preventScroll:true});
    return true;
  }
  mobileCatalogue.addEventListener('change',()=>{if(tab==='inventory') renderInventory();});
  items.addEventListener('click',event=>{
    const option=event.target.closest('[data-item]');
    if(!option) return;
    held=option.dataset.item;
    showDetails(held);
    selection();
  });
  items.addEventListener('dblclick',event=>{
    const option=event.target.closest('[data-item]');
    if(!option) return;
    const session=getSession(), id=option.dataset.item, index=session.equipFirst(id);
    if(index<0){
      equipHelp.textContent='Barre pleine. Clique sur la case à remplacer.';
      return;
    }
    held=null;
    session.select(index);
    actions.equipped(index);
    renderInventory();
    showDetails(id);
    animateSlot(index);
    items.querySelector('[data-item="'+id+'"]')?.focus({preventScroll:true});
  });
  slots.addEventListener('click',event=>{
    const option=event.target.closest('[data-slot]');
    if(!option) return;
    const index=Number(option.dataset.slot), session=getSession();
    session.select(index);
    if(held&&session.equip(index,held)){
      held=null;
      actions.equipped(index);
    }
    const id=session.state.bar[index];
    if(id) showDetails(id);
    renderInventory();
    if(session.state.bar[index]) animateSlot(index);
    slots.children[index]?.focus({preventScroll:true});
  });
  function animateSlot(index){
    slots.children[index]?.classList.add('slot-flash');
  }
  function drag(event) {
    const row=event.target.closest('[data-item],[data-slot]');
    if(!row||!event.dataTransfer) return;
    const item=row.dataset.item??getSession().state.bar[Number(row.dataset.slot)];
    if(!item){
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData('text/plain',item);
    event.dataTransfer.effectAllowed='move';
    dragSource=row.dataset.slot===undefined?null:Number(row.dataset.slot);
  }
  items.addEventListener('dragstart',drag);
  slots.addEventListener('dragstart',drag);
  slots.addEventListener('dragover',event=>{
    if(event.target.closest('[data-slot]')) event.preventDefault();
  });
  slots.addEventListener('drop',event=>{
    const node=event.target.closest('[data-slot]');
    if(!node||!event.dataTransfer) return;
    event.preventDefault();
    const index=Number(node.dataset.slot), item=event.dataTransfer.getData('text/plain'), session=getSession();
    dragSource=null;
    if(session.equip(index,item)){
      session.select(index);
      held=null;
      actions.equipped(index);
      showDetails(item);
      renderInventory();
      animateSlot(index);
    }
  });
  function removeSlot(index){
    const session=getSession();
    session.equip(index,null);
    held=null;
    actions.equipped(index);
    renderInventory();
    animateSlot(index);
  }
  panel.addEventListener('dragover',event=>{
    if(tab==='inventory'&&dragSource!==null&&!event.target.closest('[data-slot]')) event.preventDefault();
  });
  panel.addEventListener('drop',event=>{
    if(tab!=='inventory'||dragSource===null||event.target.closest('[data-slot]')) return;
    event.preventDefault();
    const index=dragSource;
    dragSource=null;
    removeSlot(index);
  });
  slots.addEventListener('dragend',()=>{dragSource=null;});
  slots.addEventListener('keydown',event=>{
    if(event.key!=='Delete') return;
    const slot=event.target.closest('[data-slot]');
    if(!slot) return;
    event.preventDefault();
    const index=Number(slot.dataset.slot);
    removeSlot(index);
    slots.children[index]?.focus({preventScroll:true});
  });
  slots.addEventListener('contextmenu',event=>{
    const slot=event.target.closest('[data-slot]');
    if(slot){
      event.preventDefault();
      removeSlot(Number(slot.dataset.slot));
    }
  });
  $('#back-to-lobby').addEventListener('click',()=>actions.backToLobby());
  $('#atlas-close').addEventListener('click',()=>actions.closeMenu());
  panel.addEventListener('cancel',event=>{event.preventDefault();actions.closeMenu();});
  $('#chest-close').addEventListener('click',()=>actions.closeChest());
  chest.addEventListener('cancel',event=>{event.preventDefault();actions.closeChest();});
  choices.addEventListener('click',event=>{
    const choice=event.target.closest('[data-reward]');
    if(choice) actions.claim(Number(choice.dataset.reward));
  });
  $('#new-expedition').addEventListener('click',()=>{confirm.hidden=false;$('#keep-expedition').focus();});
  $('#keep-expedition').addEventListener('click',()=>{confirm.hidden=true;$('#new-expedition').focus();});
  $('#reset-expedition').addEventListener('click',actions.reset);

  return {open,go,render,showChest,panel,chest,refreshEconomy,purchaseReceipt,
    purchaseNotice(message){shopFeedback.textContent=message;},
    tab:()=>tab,
    reset(){shopFeedback.textContent='';held=dragSource=null;showDetails();chosen='turbo';paths.reset();testResult.textContent='';render();},
  };
}

