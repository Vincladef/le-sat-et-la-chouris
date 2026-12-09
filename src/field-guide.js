import { icon } from './game-art.js';

const commands=[
  ['Bouger','jump',[
    [['Z','Q','S','D'],['W','A','S','D'],'Se déplacer · flèches aussi'],
    [['Espace'],'Sauter'],
    [['Maj'],'Activer ou couper le sprint'],
    [['C'],'Maintenir pour s’accroupir au sol, glisser en courant ou plonger dans l’eau'],
    [['X'],'Ramper ou se relever · bascule'],
  ]],
  ['Viser et agir','radar',[
    [['Souris'],'Tourner la caméra'],
    [['Clic gauche'],'Capturer, interagir ou utiliser l’équipement'],
    [['Molette'],'Parcourir la barre · zoom avec les jumelles sorties'],
    [['1–9'],'Sélectionner un emplacement numéroté'],
    [['B'],'Sortir ou ranger les jumelles après achat'],
  ]],
  ['Lire le terrain','watch',[
    [['E'],['M'],'Ouvrir l’inventaire ou la carte'],
    [['V'],['+','−'],'Parcourir ou régler le zoom de la mini-carte'],
    [['Tab'],'Afficher ou masquer le classement en groupe'],
    [['H'],['Échap'],'Ouvrir l’aide ou ouvrir / refermer le carnet'],
    [['R'],'Revenir au belvédère en solo'],
  ]],
];

export function renderControls(host){
  for(const [title,art,rows] of commands){
    const column=document.createElement('section');
    column.innerHTML='<h3>'+icon(art,40)+title+'</h3><dl>'+rows.map(row=>{
      const text=row.at(-1), keys=row.slice(0,-1).map(group=>'<span class="key-group'+(group.length===4?' directional-keys':'')+'">'+group.map(key=>'<kbd>'+key+'</kbd>').join('')+'</span>').join('<span class="key-or">/</span>');
      return '<div><dt>'+keys+'</dt><dd>'+text+'</dd></div>';
    }).join('')+'</dl>';
    host.append(column);
  }
  const pointer=document.createElement('p');
  pointer.className='pointer-diagram';
  pointer.innerHTML='<svg viewBox="0 0 42 48" width="32" height="38" aria-hidden="true"><rect x="7" y="3" width="28" height="42" rx="13" fill="#efe0b8" stroke="#394a37" stroke-width="2"/><path d="M8 21V15Q9 4 21 4v17z" fill="#d79c67" stroke="#394a37"/><path d="M21 5v15M8 22h26" stroke="#394a37"/><rect x="19" y="8" width="4" height="8" rx="2" fill="#394a37"/></svg><span><b>Clic gauche</b> pour agir · <b>Molette</b> pour défiler ou zoomer</span>';
  host.append(pointer);
}

const guidance={
  start:['radar','Ta première piste','Le Sat traque, les Chouris se cachent. H affiche les commandes.'],
  sector:['radar','Secteur de recherche','Le Sat voit un cap et une distance approximative. La mini-carte reçoit un relevé toutes les 10 s.'],
  near:['sat','Quelqu’un est tout près','Une bande pleine indique la proximité. Inspecte les cachettes autour de toi.'],
  pulse:['echo','Un bruit récent','La pulsation pointe vers un bruit passé. En forêt, les traits encrés en indiquent la provenance estimée.'],
  fix:['radarExact','Renseignement précis','Ce repère vient d’une compétence. Il s’estompe quand le renseignement vieillit.'],
  villages:['watch','Drapeaux sur la boussole','Chaque drapeau porte la couleur de son propriétaire. Suis un lieu depuis la carte M.'],
  chest:['chest','Un coffre, un choix','Clique pour ouvrir. Choisis l’or ou un bon réservé à l’équipement illustré.'],
  flag:['watch','Conquérir un territoire','Clique puis reste près du drapeau. Il rapporte de l’or tant que tu le contrôles.'],
  relay:['wing','Voyager en origami','Clique sur le relais. Tu peux voler vers n’importe quel autre village que tu contrôles.'],
  purchase:['voucher','Un premier achat possible','Ouvre Compétences dans le carnet avec Échap. Les bons ciblés s’appliquent à leur équipement.'],
  turn:['cycle','Les rôles tournent','Le chrono repart à 3:00. Tu gardes tes achats, ton or et tes territoires.'],
};

export function fieldGuide(host){
  const key='sat-field-guide-2';
  let seen=new Set();
  try{seen=new Set(JSON.parse(localStorage.getItem(key)??'[]'));}catch{}
  const pending=new Set();
  let until=0;
  return {
    add(name){if(!seen.has(name)) pending.add(name);},
    update(now,active,busy){
      host.hidden=!active||busy||now>=until;
      if(!active||busy||now<until||!pending.size) return;
      const name=pending.values().next().value;
      const [art,title,body]=guidance[name];
      pending.delete(name);seen.add(name);
      try{localStorage.setItem(key,JSON.stringify([...seen]));}catch{}
      host.firstElementChild.innerHTML=icon(art,32);
      host.querySelector('strong').textContent=title;
      host.querySelector('p').textContent=body;
      host.hidden=false;until=now+6200;
    },
    reset(){pending.clear();host.hidden=true;until=0;},
  };
}

export function gearHint(item,wait,flight,preview,deployment,zoom){
  if(!item) return 'Achète un équipement dans le carnet · Échap';
  if(wait>0) return 'Recharge · '+Math.ceil(wait)+' s';
  if(zoom) return 'Molette pour zoomer · B pour ranger';
  if(item.id==='jetpack') return flight.fuel<=0?'Énergie épuisée · recharge au sol':'Maintiens le clic pour voler';
  if(item.throwable) return 'Maintiens le clic, puis relâche pour lancer';
  if(item.id==='glider') return flight.grounded?'Décolle d’abord':'Clique en l’air pour déployer la voile';
  if(['binoculars','thermal'].includes(item.id)) return 'Clique ou appuie sur B pour observer';
  if(item.id==='sound') return 'Clique pour programmer un bruit sur la carte';
  if(item.id==='radar'||item.id==='radarExact') return 'Clique pour localiser';
  if(preview?.item.id===item.id) return preview.at.valid?'Clique pour confirmer':'Vise un emplacement dégagé';
  if(item.placement){
    if(!deployment.room) return 'Limite de dispositifs atteinte';
    if(deployment.delay) return 'Prochaine installation dans '+Math.ceil(deployment.delay)+' s';
    return 'Clique pour viser, puis clique pour installer';
  }
  if(['blink','falseChest'].includes(item.id)) return 'Clique pour viser, puis clique pour confirmer';
  return 'Clique pour activer';
}
