import { worldEdge } from './regions.js';

export const branches=[
  {id:'mobility',name:'Mobilité',icon:'glider',color:'#b1613b'},
  {id:'tracking',name:'Traque',icon:'radar',color:'#3f7580'},
  {id:'stealth',name:'Furtivité et défense',icon:'smoke',color:'#526f49'},
  {id:'illusion',name:'Illusion',icon:'decoy',color:'#785c88'},
  {id:'territory',name:'Territoire',icon:'net',color:'#91683a'},
];

export const mapDiagonal=Math.hypot(worldEdge*2,worldEdge*2);
export const typeNames={active:'Pouvoir',tool:'Équipement'};
const power=(id,branch,name,icon,cost,description,parameters)=>({
  id,branch,name,icon,cost,description,type:'tool',effect:id,...parameters,
});

export const catalog=[
  power('turbo','mobility','Turbo','boost',180,"Double ta vitesse de déplacement pendant 15 s et préserve toute ton endurance.",{type:'active',duration:15,cooldown:75}),
  power('jetpack','mobility','Jetpack','jetpack',420,'Maintiens le clic pour monter et dirige-toi avec les touches de déplacement. Tu disposes de 8 s de poussée, rechargeables au sol.',{requires:'glider',cooldown:0,fuel:8,chargeRate:.58,chargeDelay:2,minimumFuel:.45,climbSpeed:10.4,airSpeed:14,acceleration:33,noise:800}),
  power('glider','mobility','Planeur','glider',380,'Plane jusqu’à une minute. Pique du nez pour atteindre 25 m/s. Clique pour replier la voile.',{duration:60,cooldown:60,requires:'turbo',noise:250}),
  power('blink','mobility','Téléportation','blink',420,'Premier clic pour viser une destination libre à moins de 200 m. Second clic pour confirmer.',{type:'active',range:200,cooldown:90,requires:'turbo',delay:.5,noise:600}),
  power('portal','mobility','Portail','portal',420,"Pose deux passages reliés. Chaque extrémité est accessible au clic pendant huit minutes.",{requires:'blink',range:10,duration:480,delay:.5,noise:500,linkNoise:800,crossNoise:600,setupTime:300,cooldown:150}),
  power('blast','mobility','Bombe propulsive','blast',220,"Bondis d’environ 88 m. Tu peux reprendre le vol ou ouvrir le planeur au sommet du bond.",{requires:'turbo',duration:3,noise:700,type:'active',range:88,cooldown:50}),
  power('binoculars','tracking','Jumelles','binoculars',112,'Zoom ×5. Fait ressortir les silhouettes jusqu’à 500 m, même derrière un feuillage léger.',{range:500,zoom:5,cooldown:0}),
  power('thermal','tracking','Jumelles thermiques','thermal',360,"Zoom ×10. Repère les silhouettes sous un couvert à moins de 620 m. Maintiens la visée 2,4 s pour noter la dernière position observée.",{zoom:10,duration:15,cooldown:0,requires:'binoculars',range:620,focusTime:2.4}),
  power('drone','tracking','Drone','drone',380,"Pilote pendant 60 s un drone thermique mobile autour de ton départ. Ton personnage reste sur place.",{duration:60,cooldown:120,requires:'thermal',range:440}),
  power('radar','tracking','Radar','radar',180,'Révèle une ou plusieurs zones de 75 m pendant 15 s. La boussole indique leur direction et une distance estimée.',{range:Math.ceil(mapDiagonal*.65),duration:15,cooldown:60}),
  power('radarExact','tracking','Radar omniscient','radarExact',580,"Suit l’adversaire et indique sa distance pendant 7 s. L’impulsion peut trahir ta propre position.",{range:Math.ceil(mapDiagonal),requires:'radar',duration:7,cooldown:210}),
  power('hearing','tracking','Super-ouïe','hearing',260,"Entends 2,5 fois plus loin pendant 45 s. Les bruits sont mieux identifiés et localisés. Les indices persistent jusqu’à 90 s.",{type:'active',duration:45,cooldown:90,requires:'radar',hearingMultiplier:2.5,memory:90}),
  power('reciprocal','tracking','Révélation réciproque','reciprocal',220,"Chaque joueur reçoit une zone approximative de présence sur sa carte et sa boussole, par relevés pendant 15 s.",{requires:'radar',range:Math.ceil(mapDiagonal),duration:15,cooldown:90,type:'active',radius:100}),
  power('flare','tracking','Fusée de reconnaissance','flare',240,"Choisis une zone à explorer depuis la carte. La fusée balaie la zone toutes les cinq secondes et révèle son lancement.",{requires:'binoculars',range:1000,duration:30,cooldown:90,noise:300,burstNoise:Math.ceil(mapDiagonal),radius:325,sweep:5}),
  power('tracks','tracking','Vision des traces','traceVision',200,"Lis le sens et l’âge des pistes récentes. Approche à 24 m pour distinguer une piste réelle d’un leurre.",{cooldown:60,type:'active',requires:"radar",radius:240,duration:40,memory:65,identifyRange:24}),
  power('smoke','stealth','Fumigène','smoke',200,"Lance un nuage de 135 m de rayon pendant 35 s. Tu y vois mieux que l’adversaire, dont la vitesse baisse de 28 %.",{throwable:true,range:300,radius:135,cooldown:90,duration:35,slow:0.72}),
  power('spectre','stealth','Spectre','spectre',340,'Pendant 25 s, deviens invisible, silencieux et sans traces. Le guidage adverse se fige puis s’estompe.',{type:'active',duration:25,cooldown:120,requires:'smoke'}),
  power('jam','stealth','Brouilleur','jam',280,"Brouille les renseignements électroniques à 320 m et élargit le guidage adverse.",{type:'active',duration:40,cooldown:120,requires:'smoke',radius:320}),
  power('shock','stealth','Onde de choc','shock',200,'Repousse le rival à proximité et coupe son sprint cinq secondes.',{radius:40,range:32,duration:5,cooldown:60,noise:600,type:'active'}),
  power('flash','stealth','Flash','flash',200,'Désoriente les cibles visibles dans un cône de 90°. Perturbe leurs optiques pendant huit secondes.',{requires:'smoke',range:80,angle:Math.PI/2,duration:8,cooldown:60,noise:250,type:'active'}),
  power('morph','stealth','Métamorphose','morph',220,"Prends l’apparence d’un rocher, d’un buisson ou d’un coffre. Bouger ou utiliser un pouvoir interrompt le camouflage.",{duration:120,cooldown:90,type:'active',requires:"smoke"}),
  power('sound','illusion','Manipulateur sonore','decoy',120,"Imite des pas, un sprint, le ramassage d’une pièce, l’ouverture d’un coffre ou une explosion. Déclenche le bruit maintenant ou programme-le sur la carte.",{cooldown:48}),
  power('double','illusion','Double illusoire','double',300,'Trois doubles partent dans des directions différentes pendant 60 s. Ils laissent des traces, font du bruit et trompent les détecteurs ordinaires.',{duration:60,cooldown:150,requires:'sound'}),
  power('falseChest','illusion','Faux coffre','falseChest',160,"Pose un faux coffre. Son ouverture révèle le rival pendant 14 s et simule le bruit d’un coffre ouvert.",{range:15,cooldown:120,limit:2,reveal:14,duration:540}),
  power('substitution','illusion','Substitution','substitution',460,"Échange ta position avec un double actif à moins de 390 m.",{requires:'double',noise:120,type:'active',range:390,cooldown:165}),
  power('ghost','illusion','Fantôme télécommandé','ghost',200,"Pilote un double pendant 45 s. Si tu n’en as aucun, crée ton propre éclaireur. Ton personnage reste sur place.",{range:500,requires:"sound",duration:45,cooldown:100}),
  power('mimic','illusion','Mimétisme','mimic',200,"Dissémine quatre copies. Les faux coffres et dispositifs signalent un adversaire qui vient les examiner.",{requires:'falseChest',radius:100,cooldown:90,range:38,count:4,duration:240,reveal:8}),
  power('watch','territory','Réseau de surveillance','watch',240,"Signale une zone de passage toutes les 8 s. Ramper ou se brouiller permet de lui échapper.",{placement:true,range:9,duration:480,cooldown:180,radius:300,sweep:8,contactRadius:46}),
  power('slow','territory','Champ ralentisseur','slow',220,"Des ronces couvrent 92 m de rayon et réduisent la vitesse adverse de 34 %.",{placement:true,range:9,duration:300,cooldown:150,slow:0.66,radius:92}),
  power('net','territory','Réseau de filets','net',300,"Immobilise la première cible pendant 3,4 s, puis la ralentit 3 s. Un double peut consommer le piège.",{placement:true,range:9,duration:360,cooldown:120,requires:'slow',radius:88,root:3.4,slow:3}),
  power('saboteur','territory','Saboteur','saboteur',180,"Repère les réseaux proches. Neutralise ou retourne un dispositif à moins de 62 m.",{type:'active',radius:300,range:62,duration:30,cooldown:100}),
  power('banish','territory','Piège de déportation','banish',360,"Installe un piège qui déporte un rival resté 1,75 s dans la zone. Il est consommé après le transport.",{placement:true,range:9,destinationRange:300,radius:80,duration:360,cooldown:180,noise:500,triggerNoise:800,delay:1.75,requires:"slow"}),
  power('antiAir','territory','Champ antiaérien','antiAir',180,'Neutralise jetpack et planeur adverses jusqu’à 250 m au-dessus du terrain.',{placement:true,range:9,radius:200,height:250,duration:300,cooldown:150,noise:450}),
  power('dome','territory','Dôme de confinement','dome',440,"Érige 22 s une enceinte ouverte en haut et traversable par son propriétaire. Les mâts des drapeaux restent en dehors.",{requires:'net',placement:true,range:200,radius:100,height:25,duration:22,cooldown:120,delay:1.5,noise:1000}),
  power('tower','territory','Tour de reconnaissance','tower',340,"Installe une vigie thermique fixe à 100 m d’altitude. Consulte sa caméra depuis la carte.",{requires:'watch',placement:true,range:9,height:100,duration:480,cooldown:180,noise:600,radius:620}),
];

export const byId=Object.fromEntries(catalog.map(item=>[item.id,item]));
export const chestTypes={
  ordinary:{name:'Coffre forestier',icon:'chest',openTime:0,color:'#bf9356'},
  hidden:{name:'Coffre dissimulé',icon:'chest',openTime:0,color:'#a3ab73'},
  perched:{name:'Coffre perché',icon:'chest',openTime:0,color:'#8eabb0'},
  sealed:{name:'Coffre cerclé',icon:'chest',openTime:1.15,color:'#c78d74'},
};

export const fakeNoises={
  walk:{label:'Marche'},sprint:{label:'Sprint'},'collect-small':{label:'Petite pièce'},'collect-large':{label:'Grosse pièce'},
  'collect-pouch':{label:'Bourse'},chest:{label:'Coffre'},explosion:{label:'Explosion',range:600},
};
