import { acquire, chooseReward, fragmentCap, fragmentValue, gather, goldOfferStep, newWallet, quote, settleHoldings } from '../src/economy.js';
import { branches, byId, catalog } from '../src/catalog.js';
import { duelRole, duelSpawns, roundMs, worldLimit } from '../src/duel-rules.js';
import { eligibleGround, fixedLoot, wildCell, wildLoot } from '../src/loot-layout.js';
import { regionalHeight, sites } from '../src/regions.js';
import { random } from '../src/geometry.js';
import { connectionCount, flagDuration, strategicFlag } from '../src/territory-rules.js';

const seeds=Number(process.argv[2]??64);
const horizon=900, period=roundMs/1000;
const plans=[
  ['turbo','blast','glider','jetpack'],
  ['binoculars','radar','tracks','hearing','thermal'],
  ['smoke','morph','spectre','jam','flash'],
  ['sound','falseChest','ghost','double','substitution'],
  ['saboteur','watch','slow','net','dome'],
];
const strategies={
  collecte:{flag:.12,hunt:.06,coins:.94,chest:.36},
  territoire:{flag:.65,hunt:.14,coins:.30,chest:.50},
  traque:{flag:.31,hunt:.48,coins:.30,chest:.53},
  mixte:{flag:.45,hunt:.24,coins:.52,chest:.66},
};
const names=Object.keys(strategies);
const routes=Object.fromEntries(names.map(name=>[name,[]]));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const point=site=>({id:site.id,x:site.view[0],z:site.view[1]});
const sitesOnMap=sites.map(point);
const gross=wallet=>Object.values(wallet.stats.income).reduce((a,b)=>a+b,0);
const round=value=>Math.round(value*10)/10;
const part=(entries,percent)=>entries.length?[...entries].sort((a,b)=>a-b)[Math.floor((entries.length-1)*percent)]:null;
const median=entries=>part(entries,.5);

function layout(seed){
  const all=fixedLoot(seed), radius=Math.ceil(worldLimit/wildCell);
  for(let x=-radius;x<radius;x++) for(let z=-radius;z<radius;z++) all.push(...wildLoot(seed,x,z));
  const pockets=new Map(), starts=[[],[]];
  for(const item of all){
    if(item.opening){starts[distance(item,duelSpawns[0])<65?0:1].push(item);continue;}
    if(!item.authored&&!eligibleGround(item.x,item.z)) continue;
    const k=Math.floor(item.x/27)+','+Math.floor(item.z/27);
    if(!pockets.has(k)) pockets.set(k,{x:item.x,z:item.z,coins:[],chests:[]});
    pockets.get(k)[item.kind==='coin'?'coins':'chests'].push(item);
  }
  for(const [slot,items] of starts.entries()) items.sort((a,b)=>distance(a,duelSpawns[slot])-distance(b,duelSpawns[slot]));
  return {pockets:[...pockets.values()],starts};
}

function buy(player,time){
  while(player.plan.length&&acquire(player.wallet,player.plan[0],Math.round(time))) player.plan.shift();
}

function chestChoice(player,rewards){
  const {wallet,plan}=player;
  if(!plan.length||wallet.gold<quote(wallet,plan[0]).cost*.55) return rewards[0];
  const budget=plan.reduce((sum,id)=>sum+Math.floor(byId[id].cost*fragmentCap/fragmentValue),0);
  const fragments=Math.min(rewards[1].value,Math.max(0,budget-wallet.fragments))*fragmentValue;
  const voucher=Math.max(...plan.map(id=>goldOfferStep*Math.round(byId[id].cost*(rewards[2].value-wallet.voucher)/goldOfferStep)));
  if(fragments>rewards[0].value&&fragments>=voucher) return rewards[1];
  if(voucher>rewards[0].value&&!wallet.voucher) return rewards[2];
  return rewards[0];
}

function run(seed,map,styles,planIds){
  const rng=random(seed^0x973b5169);
  const players=styles.map((style,seat)=>({style,seat,plan:[...plans[planIds[seat]]],planId:planIds[seat],wallet:newWallet(),
    pos:duelSpawns[seat],opening:[...map.starts[seat]],time:9+rng()*11,get routine(){return strategies[this.style];}}));
  const owners=new Map(), lootTaken=new Set(), sampled=[];
  let cycle=0, nearAt=-Infinity, encounters=0, flagEncounters=0, transfers=0, strategicCycles=0;
  let maxIncomeGap=0, earlyLeader=null, lateLeader=null;

  function move(player,to){
    const from=player.pos;
    const climb=Math.max(0,regionalHeight(to.x,to.z)-regionalHeight(from.x,from.z));
    return distance(from,to)/7.6*1.52+climb*.40;
  }
  function queue(player,enemy){
    const {routine,time,pos,opening}=player;
    if(opening.length){
      const item=opening.shift();
      if(item.kind==='chest'||rng()<Math.max(.5,routine.coins)){
        player.action={to:item,coins:item.kind==='coin'?[item]:[],chest:item.kind==='chest'?item:null};
        player.time+=move(player,item)+(item.kind==='chest'?10:1.6);
        return;
      }
    }
    const strategic=strategicFlag(seed,Math.floor(time/period)).id;
    const available=sitesOnMap.filter(site=>owners.get(site.id)!==player.seat);
    const flag=available.reduce((best,site)=>{
      const score=move(player,site)+(owners.has(site.id)?14:0)-(site.id===strategic?38:0);
      return !best||score<best.score?{site,score}:best;
    },null);
    const intent=rng();
    if(flag&&intent<routine.flag&&(styles[player.seat]!=='collecte'||flag.score<34)){
      player.action={to:flag.site,flag:true};
      player.time+=move(player,flag.site)+flagDuration(!owners.has(flag.site.id))+12+rng()*9;
      return;
    }
    if(intent<routine.flag+routine.hunt){
      let interest=sitesOnMap.filter(site=>owners.has(site.id)||site.id===strategic);
      if(!interest.length) interest=[...sitesOnMap];
      const weight=site=>distance(pos,site)-(site.id===strategic?130:0)+(owners.get(site.id)===enemy.seat?0:80);
      interest.sort((a,b)=>weight(a)-weight(b));
      const site=interest[rng()<.72?0:Math.min(1,interest.length-1)];
      player.action={to:site,hunt:true};
      player.time+=move(player,site)+16+rng()*19;
      return;
    }
    const seekChest=rng()<routine.chest;
    let candidate, lowest=Infinity;
    for(const entry of map.pockets){
      const gap=distance(pos,entry);
      if(gap>320) continue;
      const chest=entry.chests.find(item=>!lootTaken.has(item.id));
      const coins=entry.coins.filter(item=>!lootTaken.has(item.id));
      if(!coins.length&&(!chest||!seekChest)) continue;
      const amount=coins.reduce((sum,item)=>sum+item.value,0);
      const score=gap*(1+rng()*.16)-(seekChest&&chest?145:0)-amount*1.5;
      if(score>=lowest) continue;
      candidate={to:seekChest&&chest?chest:entry,coins,chest:seekChest?chest:null};
      lowest=score;
    }
    if(candidate){
      player.action=candidate;
      player.time+=move(player,candidate.to)+(candidate.chest?13:0)+candidate.coins.length*1.3+11+rng()*16;
    }else{
      const site=sitesOnMap[Math.floor(rng()*sitesOnMap.length)];
      player.time+=move(player,site)+13;
      player.action={to:site};
    }
  }

  function creditHoldings(time){
    for(const player of players){
      const owns=id=>owners.get(id)===player.seat;
      const count=[...owners.keys()].filter(owns).length;
      settleHoldings(player.wallet,time*1000,count,connectionCount(owns),owns,seed);
    }
  }

  function pay(){
    const bonusSite=strategicFlag(seed,cycle).id;
    if(owners.has(bonusSite)) strategicCycles++;
    cycle++;
    creditHoldings(cycle*period);
    for(const player of players) buy(player,cycle*period);
    const gap=gross(players[0].wallet)-gross(players[1].wallet);
    maxIncomeGap=Math.max(Math.abs(gap),maxIncomeGap);
    if(cycle===2&&Math.abs(gap)>=60) earlyLeader=gap>0?0:1;
    sampled.push(gap);
  }

  for(const [seat,player] of players.entries()) queue(player,players[1-seat]);
  while(cycle*period<horizon){
    const player=players[0].time<=players[1].time?players[0]:players[1], enemy=players[1-player.seat];
    if((cycle+1)*period<=Math.min(horizon,player.time)){pay();continue;}
    const {time,action}=player;
    if(time>=horizon) break;
    creditHoldings(time);
    player.pos=action.to;
    const nearby=distance(player.pos,enemy.pos)<50;
    if(nearby&&time-nearAt>27){
      encounters++;nearAt=time;
      if(action.flag||action.hunt||enemy.action?.flag||enemy.action?.hunt) flagEncounters++;
    }
    const openingToContest=action.hunt&&!nearby&&owners.get(action.to.id)===enemy.seat&&rng()<.28;
    if((action.flag||openingToContest)&&owners.get(action.to.id)!==player.seat){
      const isHunter=duelRole(player.seat,time*1000,0,(seed>>>0)&1)==='sat';
      const chance=nearby?(isHunter?.55:.39):.94;
      if(rng()<chance){
        if(owners.has(action.to.id)) transfers++;
        owners.set(action.to.id,player.seat);
      }
    }
    for(const item of action.coins??[]){
      if(lootTaken.has(item.id)||!item.opening&&rng()>player.routine.coins) continue;
      lootTaken.add(item.id);gather(player.wallet,item.value);
    }
    if(action.chest&&!lootTaken.has(action.chest.id)){
      lootTaken.add(action.chest.id);chooseReward(player.wallet,chestChoice(player,action.chest.rewards));
    }
    buy(player,time);
    queue(player,enemy);
  }
  const edge=gross(players[0].wallet)-gross(players[1].wallet);
  lateLeader=edge===0?null:edge>0?0:1;
  for(const player of players){
    const {income,purchases,choices,fragments}=player.wallet.stats;
    routes[player.style].push({income,purchases,choices,fragments,planId:player.planId,
      total:gross(player.wallet),higherIncome:player.seat===lateLeader,encounters});
  }
  return {encounters,flagEncounters,transfers,strategicCycles,maxIncomeGap,earlyLeader,lateLeader,sampled};
}

const duels=[], spawnDeltas=[];
for(let n=0;n<seeds;n++){
  const seed=Math.imul(n+1,0x9e3779b1);
  const map=layout(seed);
  const openValue=items=>items.reduce((sum,item)=>sum+(item.value??item.rewards[0].value),0);
  spawnDeltas.push(openValue(map.starts[0])-openValue(map.starts[1]));
  for(let left=0;left<names.length;left++) for(let right=left;right<names.length;right++){
    const plansForDuel=[(n+left+right)%plans.length,(n+left+right+2)%plans.length];
    const pair=n%2?[names[right],names[left]]:[names[left],names[right]];
    duels.push(run(seed,map,pair,plansForDuel));
  }
}

function sum(entries,key){return entries.reduce((acc,entry)=>acc+(entry[key]??0),0);}
function cohort(entries){
  const totals=Object.fromEntries(Object.keys(newWallet().stats.income).map(key=>[key,sum(entries.map(entry=>entry.income),key)]));
  const total=sum(entries,'total');
  const times=entries.map(entry=>Object.values(entry.purchases).map(purchase=>purchase.seconds));
  return {players:entries.length,goldPerMinute:round(total/(15*entries.length)),
    incomeShares:Object.fromEntries(Object.entries(totals).map(([key,value])=>[key,round(100*value/(total||1))])),
    coinsShare:round(100*(totals.small+totals.large+totals.pouch)/(total||1)),
    medianPurchaseSeconds:[0,1,2].map(i=>median(times.map(list=>list[i]).filter(Number.isFinite))),
    reachedThreePurchases:round(100*times.filter(list=>list.length>=3).length/entries.length),
    higherIncomeShare:round(100*entries.filter(entry=>entry.higherIncome).length/entries.length)};
}
const entries=Object.values(routes).flat();
const early=duels.filter(duel=>duel.earlyLeader!==null);
const cumulative=id=>byId[id].cost+(byId[id].requires?cumulative(byId[id].requires):0);
console.log(JSON.stringify({seeds,duels:duels.length,windowMinutes:horizon/60,openingGoldDifference:[Math.min(...spawnDeltas),Math.max(...spawnDeltas)],
  total:cohort(entries),strategies:Object.fromEntries(names.map(name=>[name,cohort(routes[name])])),
  specialties:Object.fromEntries(branches.map((branch,id)=>[branch.name,cohort(entries.filter(entry=>entry.planId===id))])),
  confrontation:{median:median(duels.map(d=>d.encounters)),objectiveShare:round(100*sum(duels,'flagEncounters')/Math.max(1,sum(duels,'encounters'))),
    averageOwnershipTransfers:round(sum(duels,'transfers')/duels.length)},
  snowball:{earlyLeadSample:early.length,leadReversed:round(100*early.filter(d=>d.lateLeader!==null&&d.lateLeader!==d.earlyLeader).length/Math.max(1,early.length)),
    medianMaxIncomeGap:median(duels.map(d=>d.maxIncomeGap)),strategicFlagHeldShare:round(100*sum(duels,'strategicCycles')/(duels.length*horizon/period))},
  catalogAudit:catalog.map(item=>({id:item.id,cost:item.cost,cumulative:cumulative(item.id)}))},null,2));
