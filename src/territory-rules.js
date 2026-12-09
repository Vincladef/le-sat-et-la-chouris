import { random } from './geometry.js';
import { regionalHeight, sites, worldEdge } from './regions.js';

export const flagCaptureTime=6;
export const flagReach=4.2;
export const strategicReward=60;
export const territoryTuning={neutralSeconds:flagCaptureTime,enemySeconds:12,alertSeconds:2,
  tickMs:10_000,connectionValue:10,connectionCap:6,travelPrepareMs:2300,travelMinMs:2700,travelMaxMs:5600,
  relayReach:5,transportDanger:8};
export const flagDuration=neutral=>neutral?territoryTuning.neutralSeconds:territoryTuning.enemySeconds;
export const connections=[
  ['veilleurs','bergerie'],['bergerie','cimes'],['cimes','chutes'],['cimes','fougeres'],
  ['chutes','hautesHerbes'],['hautesHerbes','moulin'],['vallon','fougeres'],['vallon','charbonniers'],
  ['vallon','lisiere'],['fougeres','lisiere'],['charbonniers','tunnel'],['tunnel','lac'],
  ['tunnel','carrieres'],['lac','combe'],['carrieres','hameau'],['carrieres','lisiere'],
  ['lisiere','moulin'],['lisiere','saules'],['moulin','saules'],['moulin','marais'],['saules','marais'],
];
export const sitesById=Object.fromEntries(sites.map(site=>[site.id,site]));
export const connectionCount=owns=>connections.filter(([a,b])=>owns(a)&&owns(b)).length;
export const connectionIncome=count=>Math.min(count,territoryTuning.connectionCap)*territoryTuning.connectionValue;

export function relayDestinations(from,owns){
  return new Set(owns(from)?Object.keys(sitesById).filter(owns):[]);
}

// Footings are shared by the rendered flag and the authoritative reach check.
const footings={
  vallon:[18.678,39.415],tunnel:[29,8],cimes:[-17,47],lisiere:[15,7],moulin:[12,10],
  lac:[61,8],hameau:[15,34],chutes:[32,37],marais:[56,-28],veilleurs:[17,17],
  charbonniers:[9,9],fougeres:[-12,6],bergerie:[4,9],carrieres:[11,10],
  saules:[-7,12],combe:[9,9],hautesHerbes:[-13,6],
};
export function flagAnchor(site){
  const [dx,dz]=footings[site.id];
  const x=site.id==='vallon'?dx:site.x+dx,z=site.id==='vallon'?dz:site.z+dz;
  return {x,y:regionalHeight(x,z),z,yaw:site.view[2]+.28};
}

export function relayAnchor(site){
  const [x,z,yaw]=site.view;
  const [offset,side]=relayOffsets[site.id]??[8,4];
  const local=relayPads[site.id];
  const point=local?{x:site.x+local[0],z:site.z+local[1],yaw}:
    {x:x+Math.sin(yaw)*offset+Math.cos(yaw)*side,z:z+Math.cos(yaw)*offset-Math.sin(yaw)*side,yaw};
  return {...point,y:regionalHeight(point.x,point.z)};
}
const relayPads={lac:[63,-1],marais:[-23,-31],cimes:[-14,55],chutes:[44,39],bergerie:[4,23],saules:[-16,21],hautesHerbes:[-17,22],combe:[22,19]};
const relayOffsets={vallon:[8,8],moulin:[7,8],lac:[4,5],chutes:[7,5],marais:[4,9],fougeres:[8,-4]};

export function relayFlight(from,to,now){
  const duration=Math.min(territoryTuning.travelMaxMs,Math.max(territoryTuning.travelMinMs,Math.hypot(to.x-from.x,to.z-from.z)*12));
  const depart=now+territoryTuning.travelPrepareMs;
  return {from,to,depart,arrive:depart+duration};
}

export function flightPoint(flight,now){
  const {from,to,depart,arrive}=flight;
  const t=Math.max(0,Math.min(1,(now-depart)/(arrive-depart)));
  const line=t*t*(3-2*t);
  const dx=to.x-from.x,dz=to.z-from.z;
  const lift=Math.sin(t*Math.PI)**.62*(85+Math.min(90,Math.hypot(dx,dz)*.12));
  return {x:from.x+dx*line,z:from.z+dz*line,y:from.y+(to.y-from.y)*line+lift,
    yaw:Math.atan2(-dx,-dz),pitch:.13*Math.cos(t*Math.PI),roll:.08*Math.sin(t*Math.PI*2)};
}

export const territoryRegions=sites.map(site=>{
  let shape=[[-worldEdge,-worldEdge],[worldEdge,-worldEdge],[worldEdge,worldEdge],[-worldEdge,worldEdge]];
  for(const other of sites){
    if(other===site) continue;
    const power=(x,z)=>((x-other.x)**2+(z-other.z)**2-other.radius**2*.18)-((x-site.x)**2+(z-site.z)**2-site.radius**2*.18);
    shape=shape.flatMap((p,i)=>{
      const q=shape[(i+1)%shape.length], a=power(...p), b=power(...q);
      const points=a>=0?[p]:[];
      if((a>=0)!==(b>=0)) points.push([p[0]+(q[0]-p[0])*a/(a-b),p[1]+(q[1]-p[1])*a/(a-b)]);
      return points;
    });
  }
  return {id:site.id,shape};
});
const firstStrategic='fougeres';
const tacticalIds=['charbonniers','tunnel','cimes','bergerie','carrieres','moulin','saules','combe','hautesHerbes'];

export function strategicFlag(seed,cycle){
  if(!cycle) return sites.find(site=>site.id===firstStrategic);
  const index=cycle-1;
  // Rotate a fixed ring each match. Each full tour still visits every tactical site.
  const shift=Math.floor(random(seed^0x985e6d91)()*tacticalIds.length);
  const id=tacticalIds[(shift+index)%tacticalIds.length];
  return sites.find(site=>site.id===id);
}

export function strategicBonuses(seed,fromCycle,toCycle,owns){
  let bonus=0;
  for(let cycle=fromCycle;cycle<toCycle;cycle++){
    if(owns(strategicFlag(seed,cycle).id)) bonus+=strategicReward;
  }
  return bonus;
}

const flagPlacementMargin=17;
const blockers=new Set(['slow','net','banish','dome']);
export function allowsFlagDefense(item,at,active){
  if(!blockers.has(item.id)) return true;
  return sites.every(site=>{
    const [x,z]=site.view;
    if(Math.hypot(at.x-x,at.z-z)>item.radius+flagReach+flagPlacementMargin) return true;
    if(item.id==='dome') return false;
    return !active.some(device=>blockers.has(device.type)&&Math.hypot(device.x-x,device.z-z)<=device.radius+flagReach+flagPlacementMargin);
  });
}
