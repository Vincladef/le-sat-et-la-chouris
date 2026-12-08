import { random } from './geometry.js';
import { sites } from './regions.js';

export const flagCaptureTime=6;
export const flagReach=4.2;
export const strategicReward=60;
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
