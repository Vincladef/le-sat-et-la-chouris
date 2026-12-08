import { coinValues } from './economy.js';
import { sites } from './regions.js';
import { initialHunter, roundMs } from './duel-rules.js';

const playerStats=()=>({uses:{},lastUses:{},decisions:{},pickups:0,quietSeconds:0,idleSeconds:0,lastDecision:0,lastObservation:0,position:null});
export const newTelemetry=()=>({players:[playerStats(),playerStats()],captures:[],encounters:0,objectiveEncounters:0,near:false,endedAt:null});

export function recordDecision(telemetry,slot,kind,seconds){
  const stats=telemetry.players[slot];
  stats.decisions??={};
  if(kind==='pickup'){stats.pickups=(stats.pickups??0)+1;return;}
  stats.decisions[kind]=(stats.decisions[kind]??0)+1;
  stats.lastDecision=seconds;
}

export function recordUse(telemetry,slot,item,seconds){
  const stats=telemetry.players[slot];
  const last=stats.lastUses[item.id]??-Infinity;
  if(seconds-last<Math.max(1,item.cooldown*.89)) return false;
  stats.uses[item.id]=(stats.uses[item.id]??0)+1;
  stats.lastUses[item.id]=seconds;
  recordDecision(telemetry,slot,'pouvoir · '+item.branch,seconds);
  return true;
}

export function observeDuel(telemetry,slot,poses,seconds){
  const stats=telemetry.players[slot], pose=poses[slot];
  const elapsed=Math.max(0,Math.min(5,seconds-stats.lastObservation));
  if(!pose||elapsed<1) return;
  if(pose.crawling) stats.quietSeconds=(stats.quietSeconds??0)+elapsed;
  if(seconds-stats.lastDecision>18) stats.idleSeconds+=elapsed;
  stats.lastObservation=seconds;
  stats.position=[pose.x,pose.z,pose.yaw];
  if(!poses.every(Boolean)) return;
  const distance=Math.hypot(poses[0].x-poses[1].x,poses[0].z-poses[1].z);
  if(!telemetry.near&&distance<32){
    telemetry.encounters++;telemetry.near=true;
    if(sites.some(site=>poses.some(at=>Math.hypot(site.view[0]-at.x,site.view[1]-at.z)<50))) telemetry.objectiveEncounters=(telemetry.objectiveEncounters??0)+1;
    for(let i=0;i<telemetry.players.length;i++) recordDecision(telemetry,i,'rencontre',seconds);
  }
  else if(distance>55) telemetry.near=false;
}

export function recordCapture(telemetry,slot,wallet,seconds){
  recordDecision(telemetry,slot,'capture',seconds);
  const recent=stats=>Object.entries(stats.lastUses).filter(([,at])=>seconds-at<=30).map(([id])=>id);
  telemetry.captures.push({slot,seconds,owned:[...wallet.owned],recent:recent(telemetry.players[slot]),
    opposedBy:recent(telemetry.players[1-slot])});
}

export function reportDuel(row,slot,now){
  const match=row.match, telemetry=match.telemetry;
  const seconds=Math.max(0,Math.round(((telemetry.endedAt??now)-row.starts)/1000));
  const {income,purchases,choices,fragments}=match.wallets[slot].stats;
  const stats=telemetry.players[slot];
  return {matchId:row.code,mode:row.mode,smallCoinGold:coinValues.small,seconds,scores:match.scores,initialHunterSeat:initialHunter(row.seed),winner:row.winner,
    playerSeat:slot,encounters:telemetry.encounters,objectiveEncounters:telemetry.objectiveEncounters??0,cycles:Math.floor(seconds*1000/roundMs),
    income,perMinute:Object.fromEntries(Object.entries(income).map(([source,gold])=>[source,seconds?Math.round(gold*6000/seconds)/100:0])),
    firstPurchaseSeconds:Object.values(purchases)[0]?.seconds??null,
    purchases,choices,fragments,uses:stats.uses,decisions:stats.decisions??{},pickups:stats.pickups??0,
    quietSeconds:Math.round(stats.quietSeconds??0),idleSeconds:Math.round(stats.idleSeconds),
    captures:telemetry.captures.map(({owned,recent,opposedBy,...capture})=>capture.slot===slot?
      {...capture,owned,recent}:{...capture,opposedBy})};
}
