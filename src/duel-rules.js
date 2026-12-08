export const roundMs=180_000;
export const duelVersion=3;
export const modes={normal:{label:'Duel normal',captures:3},sudden:{label:'Mort subite',captures:1}};
export const respawnProtectionMs=12_000;
export const defaultMode='normal';
export const poseIntervalMs=50;
export const worldLimit=820;
export const duelSpawns=[
  {x:16.8,z:46,yaw:.52-Math.PI,pitch:-.105},
  {x:106,z:276,yaw:2.20-Math.PI,pitch:-.105},
];

export function respawnPoint(slot,total){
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

export function captureCheck(attacker,target,groundHeight){
  if(!attacker||!target||target.hidden) return false;
  const dx=target.x-attacker.x,dz=target.z-attacker.z;
  const d=Math.hypot(dx,dz);
  if(d>2.7||Math.abs(attacker.y-target.y)>1.65) return false;
  if(d>.15&&(-Math.sin(attacker.yaw)*dx-Math.cos(attacker.yaw)*dz)/d<.29) return false;
  const a=attacker.y+(attacker.crawling?.56:1.55),b=target.y+(target.crawling?.44:1.16);
  for(let t=.12;t<.97;t+=.10){
    if(groundHeight(attacker.x+dx*t,attacker.z+dz*t)>a+(b-a)*t-.08) return false;
  }
  return true;
}

