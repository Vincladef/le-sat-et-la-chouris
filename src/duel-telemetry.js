import { initialHunter, roundMs } from './duel-rules.js';

const playerStats=()=>({uses:{},lastUses:{},idleSeconds:0,lastDecision:0,lastObservation:0,position:null});
export const newTelemetry=()=>({players:[playerStats(),playerStats()],captures:[],encounters:0,near:false,endedAt:null});

export function recordUse(telemetry,slot,item,seconds){
  const stats=telemetry.players[slot];
  const last=stats.lastUses[item.id]??-Infinity;
  if(seconds-last<Math.max(1,item.cooldown*.89)) return false;
  stats.uses[item.id]=(stats.uses[item.id]??0)+1;
  stats.lastUses[item.id]=seconds;
  stats.lastDecision=seconds;
  return true;
}

export function observeDuel(telemetry,slot,poses,seconds){
  const stats=telemetry.players[slot], pose=poses[slot];
  const elapsed=Math.max(0,Math.min(5,seconds-stats.lastObservation));
  if(!pose||elapsed<1) return;
  if(seconds-stats.lastDecision>18) stats.idleSeconds+=elapsed;
  stats.lastObservation=seconds;
  stats.position=[pose.x,pose.z,pose.yaw];
  if(!poses.every(Boolean)) return;
  const distance=Math.hypot(poses[0].x-poses[1].x,poses[0].z-poses[1].z);
  if(!telemetry.near&&distance<32){
    telemetry.encounters++;telemetry.near=true;
    for(const player of telemetry.players) player.lastDecision=seconds;
  }
  else if(distance>55) telemetry.near=false;
}

export function recordCapture(telemetry,slot,wallet,seconds){
  const recent=stats=>Object.entries(stats.lastUses).filter(([,at])=>seconds-at<=30).map(([id])=>id);
  telemetry.captures.push({slot,seconds,owned:[...wallet.owned],recent:recent(telemetry.players[slot]),
    opposedBy:recent(telemetry.players[1-slot])});
}

export function reportDuel(row,slot,now){
  const match=row.match, telemetry=match.telemetry;
  const seconds=Math.max(0,Math.round(((telemetry.endedAt??now)-row.starts)/1000));
  const {income,purchases,choices,fragments}=match.wallets[slot].stats;
  const stats=telemetry.players[slot];
  return {matchId:row.code,mode:row.mode,seconds,scores:match.scores,initialHunterSeat:initialHunter(row.seed),winner:row.winner,
    playerSeat:slot,encounters:telemetry.encounters,cycles:Math.floor(seconds*1000/roundMs),
    income,perMinute:Object.fromEntries(Object.entries(income).map(([source,gold])=>[source,seconds?Math.round(gold*6000/seconds)/100:0])),
    firstPurchaseSeconds:Object.values(purchases)[0]?.seconds??null,
    purchases,choices,fragments,uses:stats.uses,idleSeconds:Math.round(stats.idleSeconds),
    captures:telemetry.captures.map(({owned,recent,opposedBy,...capture})=>capture.slot===slot?
      {...capture,owned,recent}:{...capture,opposedBy})};
}
