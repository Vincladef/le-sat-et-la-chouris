import { clamp, mix, noise, smooth } from './geometry.js';
import { coreEdge, riverRadius, riverX, seamHeight, start, terrainHeight, waterLine } from './land.js';

export const worldEdge = 325;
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

const originalHideouts=[
  {id:'charbonniers',name:'L’Abri des charbonniers',x:-123,z:103,radius:36,view:[-124,119,-.07,-.04],description:'Un abri en bois et des stères masquent la traversée du bois.'},
  {id:'fougeres',name:'Le Creux des fougères',x:170,z:115,radius:38,view:[157,121,-1.12,-.05],description:'Des fougères hautes et des éboulis coupent les lignes de vue.'},
  {id:'bergerie',name:'La Bergerie de la crête',x:255,z:-325,radius:45,view:[256,-310,.05,-.055],description:'Une bergerie ouverte et deux murs bas bordent la montée.'},
  {id:'carrieres',name:'Les Carrières basses',x:-375,z:330,radius:42,view:[-363,346,.56,-.05],description:'Des blocs de schiste et d’anciens murets dessinent plusieurs passages.'},
  {id:'saules',name:'La Saulaie',x:280,z:584,radius:45,view:[267,596,-.78,-.04],description:'Des roseaux épais entourent un abri de pêche et de vieux claies.'},
  {id:'combe',name:'La Combe des souches',x:-480,z:-555,radius:44,view:[-467,-540,.72,-.06],description:'Des troncs couchés, des rocs et une avancée de toile abritent le fond du vallon.'},
  {id:'hautesHerbes',name:'Le Replat des hautes herbes',x:652,z:100,radius:52,view:[637,113,-.68,-.06],description:'Des herbes couleur de miel séparent deux murs de pierres sèches.'},
];
const positions={
  vallon:[17,46],tunnel:[-182,106],cimes:[175,-111],lisiere:[78,164],moulin:[172,200],
  lac:[-233,-81],hameau:[-208,237],chutes:[244,-225],marais:[240,268],veilleurs:[21,-247],
  charbonniers:[-112,145],fougeres:[129,107],bergerie:[113,-185],carrieres:[-263,153],
  saules:[151,284],combe:[-242,-205],hautesHerbes:[255,15],
};
const views={lac:[61,8],chutes:[48,57,.63,.1],marais:[-44,38,-.86,-.18],cimes:[-19,40],lisiere:[16,16],moulin:[22,19],
  bergerie:[1,17],saules:[-12,12],hautesHerbes:[-15,15]};
function place(site){
  const [x,z]=positions[site.id], [a,c,yaw,pitch]=site.view;
  const [dx,dz,look=yaw,tilt=pitch]=views[site.id]??[a-site.x,c-site.z];
  return {...site,x,z,view:[x+dx,z+dz,look,tilt],radius:Math.min(72,site.radius)};
}
export const hideouts=originalHideouts.map(place);
export const sites=[...originalSites.filter(site=>Object.hasOwn(positions,site.id)).map(place),...hideouts];
const siteById=Object.fromEntries(sites.map(site=>[site.id,site]));
const point=id=>positions[id];
export const roads=[
  [[88,62],[109,38],[134,-20],[150,-65],point('cimes'),[170,-140],point('bergerie'),[75,-210],point('veilleurs')],
  [[40,-84],[62,-117],[74,-152],[61,-181],point('bergerie')],
  [[-49,65],[-89,83],[-124,105],[-156,110],point('tunnel'),[-215,111],point('carrieres'),[-246,196],point('hameau')],
  [[-89,83],point('charbonniers'),[-136,171],[-168,196],point('hameau'),[-160,267],[-103,267],[-52,246],[55,220],point('lisiere')],
  [[-104,-72],[-137,-61],[-167,-70],[-179,-80]],
  [[-142,-66],[-149,-108],[-171,-146],[-194,-174],point('combe'),[-274,-186],[-297,-144],[-301,-94]],
  [point('combe'),[-199,-224],[-146,-248],[-87,-258],[-34,-240],point('veilleurs')],
  [[34,85],[61,117],[58,140],point('lisiere'),[113,170],[142,187],point('moulin'),[188,223],point('saules')],
  [point('lisiere'),[91,129],point('fougeres'),[181,101],[203,65],point('hautesHerbes'),[274,-26],[273,-79],[286,-132],[281,-190]],
  [point('cimes'),[206,-115],[234,-137],[260,-158],[281,-190],[266,-207]],
  [point('moulin'),[211,175],[252,183],[281,215],[285,246]],
  [point('saules'),[171,284],[190,291],[205,300],[227,308],[263,308],[285,276]],
  [[-167,43],[-180,9],[-187,-30],[-179,-80]],
  [[-238,108],[-218,157],[-189,176],[-139,178],[-97,168],[-48,164],[9,159],[58,140]],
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

const hills=[
  [17,-258,98,93,76],[115,-189,35,62,54],[239,-260,92,60,54],[-255,-208,40,58,66],
  [-310,-114,42,45,57],[-200,182,17,75,63],[-273,216,31,50,59],[159,-102,12,56,48],
  [299,30,25,53,60],[-230,14,24,51,48],[60,246,16,92,51],
];

function wave(x,z) {
  return 9.5 * noise(x*.112,z*.11)
    + 3.45 * noise(x*.393+14,z*.41-16)
    + 1.34 * noise(x*1.08-10,z*1.15);
}

export const lakes=[
  {x:-233,z:-81,rx:62,rz:43,y:16,style:'lake'},
  {x:244,z:273,rx:54,rz:42,y:-6.9,style:'swamp'},
  {x:248,z:-218,rx:32,rz:23,y:47,style:'lake'},
];
const islets=[[230,260,8,6],[246,282,10,7],[263,282,9,7],[274,265,8,6]];

export const riverKnots=[
  [120,riverX(120),riverRadius(120),waterLine],[153,-14,8,-4.58],[189,5,8,-4.95],
  [214,64,9,-5.27],[232,133,9,-5.82],[257,180,9,-6.32],[278,227,10,-6.9],
  [318,264,9,-7.2],[385,305,11,-7.6],
];

export function regionalRiver(z) {
  if(z<120||z>385) return null;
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
  return (1-smooth(9,24,Math.hypot((x+233)*.94,z+81)))*15.8;
}

export function canopyShade(x,z){
  const {x:a,z:b}=siteById.tunnel;
  if(x<=a-37||x>=a+27||Math.abs(z-b)>12) return 0;
  const across=Math.abs(z-b-3.9-Math.sin((a+26-x)/59*5.2)*2.1);
  return (1-smooth(2.4,6.2,across))*smooth(a-37,a-24,x)*(1-smooth(a+17,a+27,x));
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
  const marsh=1-smooth(.56,2,Math.hypot((x-244)/65,(z-273)/53));
  y=mix(y,-1.7+wave(x,z)*.21,marsh*.985);
  const edge=Math.max(Math.abs(x),Math.abs(z));
  if(edge<213) y=mix(y,terrainHeight(x,z),1-smooth(coreEdge,213,edge));
  return y;
}

const sitePads=[
  ['tunnel',29,50],['lisiere',24,52],['cimes',28,58],['moulin',18,35],
  ['hameau',42,68],['veilleurs',20,39],['hautesHerbes',18,34],
].map(([id,...sizes])=>[siteById[id],...sizes]);
const padElevations=sitePads.map(([site])=>site.id==='moulin'?9.4:baseHeight(site.x,site.z));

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
  if(x>194&&x<303&&z>227&&z<318){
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
  const autumn=Math.hypot(x+245,z+207);
  if(autumn<56+noise(x*.13,z*.14)*12) return 'ochre';
  if(y>99+noise(x*.14,z*.11)*15) return 'ridge';
  if(Math.hypot(x-255,z-15)<48||Math.hypot(x+208,z-237)<52||Math.hypot(x-78,z-164)<34) return 'meadow';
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
