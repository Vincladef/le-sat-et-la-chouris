import { worldEdge } from './regions.js';

export const roundMs=180_000;
export const duelVersion=11;
export const modes={normal:{label:'Duel normal',captures:3},sudden:{label:'Mort subite',captures:1},group:{label:'Chasse en groupe',captures:3}};
export const respawnProtectionMs=12_000;
export const groupProtectionMs=5_000;
export const minGroupSize=3;
export const maxGroupSize=8;
export const playerPalette=[
  ['Azur','#76c9f1'],['Corail','#f47870'],['Menthe','#68d49b'],['Violet','#c69feb'],
  ['Ocre','#ffd167'],['Rose','#fa94c7'],['Ivoire','#f2e7cb'],['Orange','#f39a49'],
];
export function lobbySize(mode,count){
  return mode==='group'?Math.max(minGroupSize,Math.min(maxGroupSize,Number.isInteger(count)?count:4)):2;
}

export const huntRole=(slot,hunter)=>slot===hunter?'sat':'chouris';
export const huntOpponents=(slot,other,hunter)=>slot!==other&&(slot===hunter||other===hunter);
export const defaultMode='normal';
export const poseIntervalMs=50;
export const worldLimit=worldEdge;
export const duelSpawns=[
  {x:16.8,z:46,yaw:.52-Math.PI,pitch:-.105},
  {x:94,z:181,yaw:2.20-Math.PI,pitch:-.105},
];

export function respawnPoint(slot,total,count=2){
  if(count>2){
    const angle=Math.PI*2*slot/count;
    return {x:24+173*Math.sin(angle),z:31+173*Math.cos(angle),yaw:angle,pitch:-.105};
  }
  if(!total) return duelSpawns[slot];
  const seat=(slot+(total%2))%2;
  const spawn=duelSpawns[seat];
  return {x:spawn.x+(seat===0?28:36),z:spawn.z+(seat===0?45:-27),yaw:seat===0?-.3:2.7,pitch:-.05};
}

export const initialHunter=seed=>Number(seed)&1;

export function duelRole(slot,time,start,hunter=1){
  return (slot+Math.floor(Math.max(0,time-start)/roundMs))%2===hunter?'sat':'chouris';
}

export function interpolatePose(a,b,time){
  if(!a||!b) return a??b??null;
  if(a.warp!==b.warp) return time>=b.at?b:a;
  const t=Math.max(0,Math.min(1,(time-a.at)/Math.max(1,b.at-a.at)));
  const lerp=(x,y)=>x+(y-x)*t;
  const angle=Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw));
  return {...(t<.5?a:b),at:time,x:lerp(a.x,b.x),y:lerp(a.y,b.y),z:lerp(a.z,b.z),yaw:a.yaw+angle*t,speed:lerp(a.speed,b.speed)};
}

export function poseAt(history,time){
  if(!history.length) return null;
  const next=history.findIndex(pose=>pose.at>=time);
  if(next<0) return history.at(-1);
  if(next===0) return history[0];
  return interpolatePose(history[next-1],history[next],time);
}

export const captureTuning={reach:4,vertical:1.75,forward:.17,latencyMargin:2.4};

export function captureCheck(attacker,target,groundHeight,clear){
  if(!attacker||!target||target.hidden||target.disguised) return false;
  const dx=target.x-attacker.x,dz=target.z-attacker.z;
  const d=Math.hypot(dx,dz);
  if(Math.hypot(d,attacker.y-target.y)>captureTuning.reach||Math.abs(attacker.y-target.y)>captureTuning.vertical) return false;
  const a=attacker.y+(attacker.crawling?.56:attacker.crouching?.96:1.55),b=target.y+(target.crawling?.44:target.crouching?.76:1.16);
  const pitch=attacker.pitch??0, separation=Math.hypot(d,b-a);
  const forward=(Math.cos(pitch)*(-Math.sin(attacker.yaw)*dx-Math.cos(attacker.yaw)*dz)+Math.sin(pitch)*(b-a))/Math.max(.15,separation);
  if(d>.15&&forward<captureTuning.forward) return false;
  if(clear&&!clear({x:attacker.x,y:a,z:attacker.z},{x:target.x,y:b,z:target.z})) return false;
  for(let t=.12;t<.97;t+=.10){
    if(groundHeight(attacker.x+dx*t,attacker.z+dz*t)>a+(b-a)*t-.08) return false;
  }
  return true;
}
