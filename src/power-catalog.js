import { branches, byId, catalog } from './catalog.js';
import { icon } from './game-art.js';

const cardsByBranch=Object.fromEntries(branches.map(branch=>[branch.id,catalog.filter(item=>item.branch===branch.id)]));

function pathShape(path){
  if(!path.children.length) return {rows:1,columns:1};
  const children=path.children.map(pathShape);
  return {
    rows:children.reduce((total,child)=>total+child.rows,0),
    columns:1+Math.max(...children.map(child=>child.columns)),
  };
}

export function powerCatalog(navigation,host,choose,buy){
  let branch=branches[0].id, clickTimer;

  function render(session,selected){
    const category=branches.find(entry=>entry.id===branch);
    const items=cardsByBranch[branch];
    const makePath=item=>({item,children:items.filter(entry=>entry.requires===item.id).map(makePath)});
    const roots=items.filter(item=>!items.some(entry=>entry.id===item.requires)).map(makePath);
    const shape=pathShape({children:roots});
    const groups=roots.map(pathShape);
    host.toggleAttribute('data-split',groups.length>1&&shape.rows>=5);
    host.style.setProperty('--split-rows',Math.max(...groups.map(group=>group.rows)));
    host.style.setProperty('--split-columns',groups.reduce((total,group)=>total+group.columns,0));
    host.style.setProperty('--split-joins',groups.reduce((total,group)=>total+group.columns-1,0));
    host.style.setProperty('--split-gaps',groups.length-1);
    host.style.setProperty('--rows',shape.rows);
    host.style.setProperty('--columns',shape.columns-1);
    navigation.innerHTML=branches.map(entry=>'<button type="button" class="catalog-category" data-branch="'+entry.id+
      '" style="--category-ink:'+entry.color+'" aria-pressed="'+(entry.id===branch)+'">'+icon(entry.icon,24)+
      '<span>'+entry.name+'</span></button>').join('');

    function path({item,children}){
      const state=session.availability(item.id);
      const label=state==='owned'?'Acquis':state==='locked'?'Verrouillé':state==='available'?'Achetable':'Or insuffisant';
      const offer=session.offer(item.id);
      const price=state==='owned'?'✓ Acquis':offer.cost+' or';
      const coupon=state!=='owned'&&offer.discount?'<del>'+offer.base+'</del> ':'';

      const prerequisite=state==='locked'?' · '+byId[item.requires].name+' requis':'';
      return '<div class="catalog-path"><button type="button" class="power-card" data-skill="'+item.id+'" data-state="'+state+
        '" aria-pressed="'+(item.id===selected)+'" aria-label="'+item.name+' · '+label+prerequisite+
        (state==='owned'?'':' · '+price)+'">'+
        '<span class="power-art">'+icon(item.id,78)+'</span><strong>'+item.name+'</strong>'+
        '<span class="power-card-meta">'+coupon+price+'</span></button>'+
        (children.length?'<div class="catalog-followups'+(children.length>1?' fork':'')+'" style="--first-rows:'+
          pathShape(children[0]).rows+';--last-rows:'+pathShape(children.at(-1)).rows+'">'+
          children.map(child=>'<div class="catalog-successor" data-from="'+item.id+'" data-link="'+
            (session.owned(child.item.id)?'owned':session.owned(item.id)?'open':'locked')+'">'+path(child)+'</div>').join('')+'</div>':'')+
        '</div>';
    }

    host.style.setProperty('--category-ink',category.color);
    host.innerHTML='<div class="catalog-paths">'+roots.map(path).join('')+'</div>';
  }

  navigation.addEventListener('click',event=>{
    const button=event.target.closest('[data-branch]');
    if(!button||branch===button.dataset.branch) return;
    clearTimeout(clickTimer);
    branch=button.dataset.branch;
    choose(cardsByBranch[branch][0].id,false);
    navigation.querySelector('[aria-pressed=true]').focus({preventScroll:true});
  });
  host.addEventListener('click',event=>{
    const card=event.target.closest('[data-skill]');
    if(!card) return;
    const reveal=()=>{if(!choose(card.dataset.skill,true)) card.focus({preventScroll:true});};
    if(event.pointerType==='mouse'&&matchMedia('(max-width:760px)').matches){
      clearTimeout(clickTimer);
      if(event.detail===1) clickTimer=setTimeout(()=>{if(card.isConnected) reveal();},250);
    }else reveal();
  });

  host.addEventListener('dblclick',event=>{
    const card=event.target.closest('[data-skill]');
    clearTimeout(clickTimer);
    if(card&&!buy(card.dataset.skill)) choose(card.dataset.skill,true);
  });

  return {
    render,
    select(id){for(const card of host.querySelectorAll('[data-skill]')) card.setAttribute('aria-pressed',String(card.dataset.skill===id));},
    animate(id){
      host.querySelector('[data-skill="'+id+'"]')?.classList.add('power-purchased');
      for(const path of host.querySelectorAll('[data-from="'+id+'"]')) path.classList.add('path-unlocked');
    },
    reset(){branch=branches[0].id;},
  };
}
