import { clamp, mix, noise, smooth } from './geometry.js';
import { coreEdge, riverRadius, riverX, seamHeight, start, terrainHeight, waterLine } from './land.js';

export const worldEdge = 820;
export { coreEdge };
export const sectorSize = 120;

const originalSites = [
  { id:'vallon', name:'Le vallon des Grands Pins', x:17,z:46, radius:122, view:[start.x,start.z,start.yaw,start.pitch],
    description:'Le belvédère d’origine domine la cascade et le pont des Aulnes.' },
  { id:'tunnel', name:'La Gueule de Schiste', x:-274,z:154, radius:107, view:[-235,158,1.58,-.045],
    description:'Deux entrées sous une barre de schiste. Le chemin en corniche contourne la grotte.' },
  { id:'cimes', name:'Les Passerelles des Cimes', x:291,z:-152, radius:130, view:[271.4,-104,-.24,.33],
    description:'Une rampe monte vers trois terrasses, puis un poste couvert domine la canopée à 35 m au-dessus du terrain central.' },
  { id:'lisiere', name:'Le Poste de la Lisière', x:89,z:259, radius:120, view:[106,276,.60,-.03],
    description:'Un poste de guet et un camp forestier au carrefour des sentiers du sud.' },
  { id:'moulin', name:'Le Moulin des Rives', x:405,z:433, radius:118, view:[427,464,.66,-.05],
    description:'Le vieux moulin se tient entre une passerelle basse et le chemin de halage.' },
  { id:'lac', name:'Le Lac des Miroirs', x:-594,z:-295, radius:233, view:[-408,-269,1.44,-.095],
    description:'Derrière les roseaux, les passerelles rejoignent le sanctuaire de l’île.' },
  { id:'hameau', name:'Le Hameau des Ardoises', x:-562,z:555, radius:150, view:[-549,596,.26,-.063],
    description:'Des maisons d’ardoise et d’ocre autour d’un puits, entre les haies et la forêt.' },
  { id:'chutes', name:'Les Hautes Chutes', x:628,z:-410, radius:142, view:[664,-337,.41,.035],
    description:'Une cascade turquoise sépare la rive boisée des aiguilles de pierre.' },
  { id:'marais', name:'Le Marais des Lanternes', x:628,z:755, radius:182, view:[603,698,-2.61,-.085],
    description:'Des passerelles de bois serpentent au-dessus des eaux sombres et des roselières.' },
  { id:'roux', name:'Le Bois Roux', x:-814,z:-848, radius:186, view:[-795,-821,.56,-.07],
    description:'Une combe aux feuillages cuivrés abrite un campement de bûcherons.' },
  { id:'veilleurs', name:'La Crête des Veilleurs', x:120,z:-785, radius:157, view:[139,-774,-2.79,-.08],
    description:'Une tour de veille couronne la crête. Deux lacets débouchent sur un panorama à longue distance.' },
  { id:'abbaye', name:'L’Abbaye de la Combe', x:1052,z:-672, radius:161, view:[1068,-636,.48,-.04],
    description:'Des arches brisées et des cours envahies par la mousse dominent les Hautes Chutes.' },
  { id:'clairiere', name:'Les Hautes Herbes', x:986,z:114, radius:160, view:[969,136,-.49,-.06],
    description:'Une clairière aux graminées blondes, bordée de bouleaux et de murets.' },
  { id:'craie', name:'Les Dents de Craie', x:-1190,z:-1130, radius:173, view:[-1154,-1096,.59,.22],
    description:'Des aiguilles de pierre claire émergent des pins dans la lumière froide du nord.' },
  { id:'col', name:'Le Col des Brumes', x:556,z:-1210, radius:160, view:[556,-1183,.02,.15],
    description:'Un col rocheux relie les crêtes septentrionales par des chemins en lacets.' },
  { id:'cercle', name:'Le Cercle du Vent', x:129,z:1130, radius:163, view:[131,1162,.06,-.075],
    description:'Des pierres dressées sur une colline ouverte surveillent les vallées du sud.' },
  { id:'frontiere', name:'Le Refuge du Couchant', x:-1090,z:1000, radius:170, view:[-1067,1026,.42,-.07],
    description:'Un refuge de bois au bord des éboulis, sur la route haute qui contourne le hameau.' },
  { id:'aulnes', name:'Les Bois des Aulnes', x:1068,z:1132, radius:171, view:[1051,1157,-.65,-.08],
    description:'Des bosquets humides et des ruines basses marquent la lisière sud-est.' },
];

export const hideouts=[
  {id:'charbonniers',name:'L’Abri des charbonniers',x:-123,z:103,radius:36,view:[-124,119,-.07,-.04],description:'Un abri en bois et des stères masquent la traversée du bois.'},
  {id:'fougeres',name:'Le Creux des fougères',x:170,z:115,radius:38,view:[157,121,-1.12,-.05],description:'Des fougères hautes et des éboulis coupent les lignes de vue.'},
  {id:'bergerie',name:'La Bergerie de la crête',x:255,z:-325,radius:45,view:[256,-310,.05,-.055],description:'Une bergerie ouverte et deux murs bas bordent la montée.'},
  {id:'carrieres',name:'Les Carrières basses',x:-375,z:330,radius:42,view:[-363,346,.56,-.05],description:'Des blocs de schiste et d’anciens murets dessinent plusieurs passages.'},
  {id:'saules',name:'La Saulaie',x:280,z:584,radius:45,view:[267,596,-.78,-.04],description:'Des roseaux épais entourent un abri de pêche et de vieux claies.'},
  {id:'combe',name:'La Combe des souches',x:-480,z:-555,radius:44,view:[-467,-540,.72,-.06],description:'Des troncs couchés, des rocs et une avancée de toile abritent le fond du vallon.'},
  {id:'hautesHerbes',name:'Le Replat des hautes herbes',x:652,z:100,radius:52,view:[637,113,-.68,-.06],description:'Des herbes couleur de miel séparent deux murs de pierres sèches.'},
];
export const sites=[...originalSites.filter(site=>Math.max(Math.abs(site.x),Math.abs(site.z),Math.abs(site.view[0]),Math.abs(site.view[1]))<worldEdge-20),...hideouts];
const [V,T,C,L,M,K,H,F,S,R,G,A,P,D,B,W,Q,U] = originalSites;
const point = site => [site.x,site.z];
export const roads = [
  [[88,62],[109,38],[153,-22],[202,-49],[241,-94],point(C)],
  [[-49,65],[-89,83],[-147,104],[-204,108],[-237,144],point(T),[-304,153],[-365,134],[-413,61],[-456,-43],[-493,-149],[-437,-273]],
  [[34,85],[61,117],[46,158],[63,205],point(L),[137,270],[212,306],[296,348],[357,395],point(M)],
  [[40,-84],[74,-119],[92,-178],[135,-263],[102,-339],[54,-441],[43,-548],[93,-651],point(G)],
  [[-104,-72],[-161,-129],[-223,-141],[-295,-193],[-366,-224],[-437,-273],[-499,-370],[-618,-467],[-699,-620],point(R)],
  [[-306,153],[-383,208],[-450,259],[-477,395],point(H),[-607,656],[-716,701],[-815,804],[-946,852],point(Q),[-1254,1135],[-1440,1260]],
  [[-241,145],[-254,188],[-296,199],[-335,180],[-365,134]],
  [[-437,-273],[-457,-295],[-506,-307],[-548,-295],point(K)],
  [[-493,-149],[-599,-109],[-726,-104],[-841,-143],[-935,-232],[-996,-380],[-926,-588],point(R)],
  [point(R),[-941,-919],[-1033,-1023],point(D),[-1346,-1235],[-1429,-1390]],
  [point(R),[-689,-881],[-583,-898],[-495,-942],[-292,-947],[-121,-886],[7,-841],point(G)],
  [point(G),[172,-887],[229,-933],[293,-944],[359,-1080],[472,-1145],point(B),[675,-1289],[961,-1297],[1243,-1395]],
  [point(B),[658,-1094],[766,-1071],[897,-932],[1026,-814],point(A),[1170,-755],[1326,-862],[1457,-942]],
  [point(C),[331,-221],[383,-271],[436,-279],[498,-307],[564,-335],[611,-355],[648,-355],point(F)],
  [[383,-271],[463,-417],[441,-555],[410,-650],[319,-732],[224,-747],point(G)],
  [point(F),[711,-441],[791,-468],[870,-529],[951,-571],point(A)],
  [point(A),[1127,-555],[1181,-406],[1173,-318],[1098,-207],[1081,-43],point(P),[1124,258],[1189,455],[1167,637],[1130,873],point(U),[1249,1390]],
  [point(P),[824,70],[712,26],[614,-21],[497,-61],[401,-92],[332,-108],point(C)],
  [point(M),[489,405],[556,349],[661,351],[754,332],[815,230],[882,163],point(P)],
  [point(M),[460,510],[504,581],[549,650],[603,698],point(S),[671,820],[749,879],[881,899],point(U)],
  [point(L),[84,376],[66,475],[106,556],[80,647],[75,827],[87,979],point(W),[241,1269],[337,1443]],
  [point(H),[-421,590],[-324,562],[-239,529],[-144,544],[-44,568],[106,556]],
  [[-431,590],[-375,748],[-271,850],[-170,967],[-45,1047],point(W),[316,1081],[477,1054],[598,985],[749,879]],
  [point(Q),[-1165,803],[-1124,610],[-1050,429],[-982,292],[-1081,120],[-1049,-91],[-935,-232]],
  [point(U),[961,1260],[841,1346],[686,1398],[543,1438]],
  [[-569,614],[-554,594],[-549,575],[-552,559],[-565,546],[-578,534]],
  [[-594,566],[-579,564],[-566,567],[-549,575],[-535,568],[-517,561]],
  [[-238,154],[-254,159],[-280,158],[-309,156]],
  [[-123,103],[-135,106],[-147,104]],
  [[170,115],[156,126],[111,159],[66,176]],
  [[255,-325],[220,-344],[168,-316],[125,-290]],
  [[-375,330],[-394,319],[-426,277],[-450,259]],
  [[280,584],[235,586],[172,564],[106,556]],
  [[-480,-555],[-493,-516],[-539,-483],[-618,-467]],
  [[652,100],[673,75],[699,39],[712,26]],
];

const roadGrid = new Map();
const roadCell=96;
for(const way of roads){
  for(let i=1;i<way.length;i++){
    const [x,z]=way[i-1], [xx,zz]=way[i];
    const dx=xx-x, dz=zz-z;
    const segment={x,z,dx,dz,span:dx*dx+dz*dz};
    for(let gx=Math.floor((Math.min(x,xx)-15)/roadCell);gx<=Math.floor((Math.max(x,xx)+15)/roadCell);gx++){
      for(let gz=Math.floor((Math.min(z,zz)-15)/roadCell);gz<=Math.floor((Math.max(z,zz)+15)/roadCell);gz++){
        const key=gx+','+gz;
        if(!roadGrid.has(key)) roadGrid.set(key,[]);
        roadGrid.get(key).push(segment);
      }
    }
  }
}

export function roadNear(x,z) {
  const segments=roadGrid.get(Math.floor(x/roadCell)+','+Math.floor(z/roadCell));
  let best=Infinity, px=x, pz=z;
  if(segments) for(const {x:a,z:b,dx,dz,span} of segments){
    const t=clamp(((x-a)*dx+(z-b)*dz)/span,0,1);
    const u=a+dx*t, v=b+dz*t;
    const d=(x-u)**2+(z-v)**2;
    if(d<best){best=d;px=u;pz=v;}
  }
  return { distance:Math.sqrt(best), x:px, z:pz };
}

const hills = [
  [-1400,-1230,172,270,240],[-1140,-690,94,320,228],[-705,-1320,191,280,198],
  [-275,-1240,148,280,248],[145,-785,128,245,219],[465,-1205,231,283,235],
  [915,-1310,258,283,198],[1300,-1002,175,300,235],[1074,-688,82,215,196],
  [553,-579,125,194,163],[340,-349,56,180,118],[-299,-532,73,170,235],
  [-1000,-220,89,199,390],[-1310,297,144,230,301],[-1047,922,109,245,277],
  [-472,1028,92,265,215],[-330,410,43,199,175],[147,1140,100,191,203],
  [443,1465,137,231,178],[1120,1192,89,234,244],[1330,647,112,250,265],
  [1281,99,75,232,284],[923,24,42,224,210],[-84,-302,46,124,165],
];

function wave(x,z) {
  return 9.5 * noise(x*.112,z*.11)
    + 3.45 * noise(x*.393+14,z*.41-16)
    + 1.34 * noise(x*1.08-10,z*1.15);
}

export const lakes = [
  {x:-598,z:-297,rx:184,rz:104,y:16, style:'lake'},
  {x:644,z:757,rx:151,rz:110,y:-6.9,style:'swamp'},
  {x:785,z:839,rx:65,rz:50,y:-6.91,style:'swamp'},
  {x:605,z:857,rx:86,rz:56,y:-6.92,style:'swamp'},
  {x:638,z:-392,rx:48,rz:53,y:47,style:'lake'},
  {x:-1043,z:740,rx:60,rz:42,y:40,style:'lake'},
];
const islets=[[618,739,16,10],[656,685,22,17],[690,765,19,12],[625,800,23,13],[699,818,18,14]];

export const riverKnots = [
  [120,riverX(120),riverRadius(120),waterLine],
  [160,-7,11,-4.58],[210,7,10,-4.86],[259,37,11,-5.04],[315,109,12,-5.27],
  [359,192,15,-5.55],[413,291,16,-5.77],[448,390,13,-5.96],[504,435,15,-6.14],
  [562,486,12,-6.34],[619,561,15,-6.58],[693,633,19,-6.83],[763,647,26,-6.9],
  [848,712,24,-6.95],[960,786,17,-7.12],[1040,825,15,-7.29],[1200,836,16,-7.55],
  [1381,961,18,-7.68],[1560,940,23,-7.9],
];

export function regionalRiver(z) {
  if(z<120||z>1560) return null;
  let i=1;
  while(i<riverKnots.length-1 && z>riverKnots[i][0]) i++;
  const [a,x,w,y]=riverKnots[i-1], [b,xx,ww,yy]=riverKnots[i];
  const t=(z-a)/(b-a);
  const tSmooth=t*t*(3-2*t);
  return { x:mix(x,xx,mix(t,tSmooth,.57)), width:mix(w,ww,t)+Math.sin(z*.29)*smooth(120,165,z)*.66, y:mix(y,yy,t) };
}

function lakeDistance(lake,x,z) {
  const dx=(x-lake.x)/lake.rx, dz=(z-lake.z)/lake.rz;
  return Math.hypot(dx,dz)+.065*noise(x*.36,z*.34)+.046*noise(x*.12,z*.13);
}

function island(x,z) {
  return (1-smooth(20,46,Math.hypot((x+593)*.81,z+296)))*15.8;
}

export function canopyShade(x,z) {
  if(x<=-311||x>=-245||z<147||z>168) return 0;
  const across=Math.abs(z-157.9-Math.sin((-248-x)/59*5.2)*2.1);
  return (1-smooth(2.4,6.2,across))*smooth(-311,-298,x)*(1-smooth(-267,-245,x));
}

export function wetAt(x,z) {
  let level=-Infinity;
  if(z>=-49&&z<120&&Math.abs(x-riverX(z))<riverRadius(z)+9) level=waterLine;
  const river=regionalRiver(z);
  if(river && Math.abs(x-river.x)<river.width+14) level=river.y;
  for(const lake of lakes) if(Math.abs(x-lake.x)<lake.rx*1.22 && Math.abs(z-lake.z)<lake.rz*1.22
    && lakeDistance(lake,x,z)<1.17) level=Math.max(level,lake.y);
  return level;
}

function baseHeight(x,z) {
  let y=27+wave(x,z);
  for(const [a,b,h,sx,sz] of hills){
    const d=((x-a)/sx)**2+((z-b)/sz)**2;
    if(d<8.5) y+=h*Math.exp(-d);
  }
  const ridge=Math.max(0,noise(x*.066+9,z*.072))*Math.max(0,noise(x*.031-18,z*.032)+.32);
  y+=ridge*24*smooth(38,135,y);
  const marsh=1-smooth(.56,2,Math.hypot((x-650)/189,(z-768)/157));
  y=mix(y,-1.7+wave(x,z)*.21,marsh*.985);
  const edge=Math.max(Math.abs(x),Math.abs(z));
  if(edge<213) y=mix(y,terrainHeight(x,z),1-smooth(coreEdge,213,edge));
  return y;
}

export const sitePads=[
  [V,0,0],[T,30,51],[L,27,64],[C,30,68],[M,22,47],[H,57,108],
  [R,35,78],[A,52,96],[P,56,130],[G,26,58],[W,36,82],[Q,29,60],[U,37,74],
];
const padElevations = sitePads.map(([site,flat])=>flat && (site.id==='moulin'?9.4:baseHeight(site.x,site.z)));

export function rawHeight(x,z) {
  const edge=Math.max(Math.abs(x),Math.abs(z));
  if(edge<=coreEdge) return terrainHeight(x,z);
  let y=baseHeight(x,z);
  const river=regionalRiver(z);
  if(river){
    const shore=(Math.abs(x-river.x)-river.width);
    const lower=mix(river.y-4.9,river.y-.72,smooth(-river.width,0,shore));
    y=mix(lower,y,smooth(-2.2,36+14*smooth(50,150,y),shore));
  }
  for(const lake of lakes){
    if(Math.abs(x-lake.x)>lake.rx*1.75||Math.abs(z-lake.z)>lake.rz*1.75) continue;
    const d=lakeDistance(lake,x,z);
    const bowl=lake.y-6.4+d*d*7.0;
    const rim=mix(bowl,Math.max(bowl,y),smooth(1.02,1.16,d));
    y=mix(rim,y,smooth(1.16,1.55,d));
  }
  y+=island(x,z);
  if(x>574&&x<739&&z>653&&z<847){
    for(const [a,b,rx,rz] of islets){
      const bank=1-smooth(.34,1.38,Math.hypot((x-a)/rx,(z-b)/rz));
      y+=bank*(4.4+wave(x,z)*.14);
    }
  }
  for(let i=0;i<sitePads.length;i++){
    const [site,flat,outer]=sitePads[i];
    if(!flat) continue;
    const offset=Math.hypot(x-site.x,z-site.z);
    if(offset>=outer) continue;
    y=mix(y,padElevations[i]+wave(x,z)*.15,1-smooth(flat,outer,offset));
  }
  const startView=Math.max(Math.abs(x),Math.abs(z));
  if(startView<139) y=mix(terrainHeight(x,z),y,smooth(120,139,startView));
  return y;
}

export function regionalHeight(x,z) {
  const edge=Math.max(Math.abs(x),Math.abs(z));
  if(edge===coreEdge) return seamHeight(x,z);
  let y=rawHeight(x,z);
  if(edge<coreEdge) return edge>104?mix(y,seamHeight(x,z),smooth(104,coreEdge,edge)):y;
  const road=roadNear(x,z);
  if(road.distance<12.5){
    const wet=wetAt(x,z);
    if(y>wet+.55){
      const along=rawHeight(road.x,road.z);
      const grade=mix(y,along,1-smooth(3,12.5,road.distance));
      y=Math.max(wet+.2,mix(y,grade,.78));
    }
  }
  return edge<140?mix(seamHeight(x,z),y,smooth(coreEdge,140,edge)):y;
}

export function biomeAt(x,z,y) {
  for(const lake of lakes){
    if(Math.abs(x-lake.x)<lake.rx*1.38 && Math.abs(z-lake.z)<lake.rz*1.5
      && lakeDistance(lake,x,z)<1.29) return lake.style;
  }
  const autumn=Math.hypot((x+784)*.75,z+847);
  if(autumn<370+noise(x*.13,z*.14)*58) return 'ochre';
  if(y>145+noise(x*.14,z*.11)*28 || Math.hypot((x+1215)*.81,z+1115)<145+31*noise(x*.065,z*.068)) return 'ridge';
  if(Math.hypot((x-652)*.83,z-100)<66 || Math.hypot((x-977)*.74,z-105)<181 || Math.hypot(x+556,z-557)<99 ||
    Math.hypot(x-130,z-1140)<85 || Math.hypot(x-89,z-259)<63) return 'meadow';
  return 'forest';
}

export function placeNear(x,z) {
  let best=null, smallest=Infinity;
  for(const site of sites) {
    const distance=Math.hypot(site.x-x,site.z-z);
    if(distance<site.radius && distance<smallest){best=site;smallest=distance;}
  }
  return best;
}

