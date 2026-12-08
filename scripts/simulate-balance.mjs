import { acquire, chooseReward, coinReach, flagIncome, gather, newWallet, quote, settleTerritory } from '../src/economy.js';
import { branches, byId, catalog } from '../src/catalog.js';
import { duelRole, duelSpawns, modes, roundMs, worldLimit } from '../src/duel-rules.js';
import { eligibleGround, fixedLoot, wildCell, wildLoot } from '../src/loot-layout.js';
import { regionalHeight, sites } from '../src/regions.js';
import { random } from '../src/geometry.js';

const samples=Number(process.argv[2]??64);
const seconds=900, period=roundMs/1000;
const plans=[
  ['turbo','glider','jetpack','blast'],
  ['binoculars','radar','tracks','hearing','drone'],
  ['smoke','morph','jam','spectre'],
  ['sound','ghost','double','substitution'],
  ['antiAir','slow','net','watch','dome'],
];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const value=resource=>resource.value??resource.rewards[0].value;
const quantile=(values,p)=>values.length?[...values].sort((a,b)=>a-b)[Math.floor((values.length-1)*p)]:null;
const range=values=>[.25,.5,.75].map(p=>quantile(values,p));
const round=value=>Math.round(value*10)/10;
const opening=(items,slot)=>items.filter(resource=>resource.opening&&distance(resource,duelSpawns[slot])<65);
const layout=seed=>{
  const items=fixedLoot(seed), radius=Math.ceil(worldLimit/wildCell);
  for(let x=-radius;x<radius;x++) for(let z=-radius;z<radius;z++) items.push(...wildLoot(seed,x,z));
  return items.filter(item=>item.authored||eligibleGround(item.x,item.z));
};
function pockets(resources){
  const grid=new Map();
  for(const item of resources.filter(item=>!item.opening)){
    const k=Math.floor(item.x/27)+','+Math.floor(item.z/27);
    if(!grid.has(k)) grid.set(k,[]);
    grid.get(k).push(item);
  }
  return [...grid.values()].map(items=>({items,x:items[0].x,z:items[0].z}));
}

function run(seed,items,slot,plan,style){
  const rng=random(seed+slot*7129+plan.length), wallet=newWallet(), route=opening(items,slot);
  const taken=new Set(), candidates=pockets(items), orders=[...plan];
  let at=duelSpawns[slot], time=7+rng()*12, nextRound=period, cycle=0, flags=0;
  let chestCount=0, collected=0, distanceWalked=0;
  const buy=()=>{
    while(orders.length){
      if(!acquire(wallet,orders[0],Math.round(time))) break;
      orders.shift();
    }
  };
  const walk=(to,openingTrail)=>{
    const segment=distance(at,to);
    const climb=Math.max(0,regionalHeight(to.x,to.z)-regionalHeight(at.x,at.z));
    const movingSpeed=openingTrail?6.25:7.6;
    time+=segment/movingSpeed*(openingTrail?1.12:1.55)+climb*.40;
    distanceWalked+=segment;
    at=to;
  };
  const collect=(item,openingTrail)=>{
    walk(item,openingTrail);
    time+=(item.kind==='chest'?6+6*rng():.45+rng()*.75);
    if(time>seconds) return;
    if(item.kind==='coin') gather(wallet,item.value);
    else{
      const preferred=orders[0], offers=item.rewards;
      let choice=0;
      if(preferred&&wallet.gold>=quote(wallet,preferred).cost*.6&&chestCount>0){
        const unspent=plans.find(plan=>plan.includes(preferred))?.filter(id=>!wallet.owned.includes(id))??[];
        const plannedUse=unspent.reduce((n,id)=>n+Math.floor(byId[id].cost*.45/5),0);
        const fragmentGain=Math.min(offers[1].value,Math.max(0,plannedUse-wallet.fragments))*5;
        const voucherGain=Math.max(0,...unspent.map(id=>Math.round(byId[id].cost*(offers[2].value-wallet.voucher))));
        if(fragmentGain>offers[0].value&&fragmentGain>=voucherGain) choice=1;
        else if(voucherGain>offers[0].value&&!wallet.voucher) choice=2;
      }
      chooseReward(wallet,offers[choice]);
      chestCount++;
    }
    collected++;
    taken.add(item.id);
    buy();
  };

  route.sort((a,b)=>distance(a,at)-distance(b,at));
  for(const item of route) collect(item,true);
  while(time<seconds){
    if(time>=nextRound){
      cycle++;
      if(rng()<.34) flags=Math.min(3,flags+1);
      else if(flags&&rng()<.34) flags--;
      settleTerritory(wallet,cycle,flags);buy();nextRound+=period;
    }
    const step=candidates.filter(group=>!group.used&&distance(at,group)<(style==='prospecteur'?220:180))
      .map(group=>({group,score:distance(at,group)*(1+rng()*.32)-group.items.reduce((sum,item)=>sum+Math.min(value(item),23),0)*1.15}))
      .sort((a,b)=>a.score-b.score)[0]?.group;
    if(!step){
      const site=sites[Math.floor(rng()*sites.length)];
      walk({x:site.view[0],z:site.view[1]},false);time+=13;continue;
    }
    step.used=true;
    const available=step.items.filter(item=>!taken.has(item.id)&&rng()<(style==='prospecteur'?.88:style==='prudent'?.67:.68+(coinReach-1.18)*.16));
    available.sort((a,b)=>distance(a,at)-distance(b,at));
    for(const item of available) collect(item,false);
    // Reconnaissance, a detour, an opponent encounter or a flag capture between pockets.
    time+=(style==='prospecteur'?24:style==='prudent'?62:41)*(0.65+rng()*.7);
  }
  const total=Object.values(wallet.stats.income).reduce((a,b)=>a+b,0);
  return {rate:total/15,used:wallet.stats.fragments.spent,choices:wallet.stats.choices,income:wallet.stats.income,
    collected,distanceWalked,times:Object.values(wallet.stats.purchases).map(purchase=>purchase.seconds)};
}

function duelModel(probability,mode){
  const rng=random(0xd0e1);
  let censored=0, initialSatWins=0, encounters=0;
  const results=[];
  for(let n=0;n<8000;n++){
    const score=[0,0];
    let lastCapture=-Infinity;
    for(let time=45;time<=1800;time+=45){
      if(time-lastCapture<65||rng()>.52) continue;
      encounters++;
      const hunter=duelRole(0,time*1000,0)==='sat'?0:1;
      if(rng()>probability) continue;
      lastCapture=time;
      if(++score[hunter]<modes[mode].captures) continue;
      results.push(time/60);
      if(hunter===1) initialSatWins++;
      break;
    }
    if(!score.some(points=>points>=modes[mode].captures)) censored++;
  }
  return {minutesQuartiles:range(results),unfinishedAfter30min:censored/8000,initialHunterWinShare:round(100*initialSatWins/results.length),
    encountersPerSim:round(encounters/8000)};
}
const runs=[], totals=[], floorDiff=[];
for(let n=0;n<samples;n++){
  const seed=Math.imul(n+1,0x9e3779b1);
  const resources=layout(seed);
  totals.push([resources.filter(item=>item.kind==='coin').length,resources.filter(item=>item.kind==='chest').length]);
  const openValue=slot=>opening(resources,slot).reduce((sum,item)=>sum+value(item),0);
  floorDiff.push(openValue(0)-openValue(1));
  for(let i=0;i<plans.length;i++){
    for(let slot=0;slot<2;slot++){
      const style=['ordinaire','prudent','prospecteur'][n%3];
      runs.push({...run(seed,resources,slot,plans[i],style),seat:slot,branch:branches[i].name,style});
    }
  }
}
const sumBy=(runs,key)=>Object.fromEntries([...new Set(runs.flatMap(run=>Object.keys(run[key])))].map(source=>
  [source,round(runs.reduce((sum,run)=>sum+(run[key][source]??0),0)/runs.length)]));
const average=values=>round(values.reduce((a,b)=>a+b,0)/values.length);
const cohort=list=>({
  tours:list.length,
  goldPerMinute:range(list.map(run=>run.rate)).map(round),
  firstPurchaseSeconds:range(list.flatMap(run=>run.times.slice(0,1))),
  specializationSeconds:range(list.flatMap(run=>run.times.slice(1,2))),
  advancedSeconds:range(list.flatMap(run=>run.times.slice(2,3))),
  advancedBefore15Min:round(100*list.filter(run=>run.times.length>=3).length/list.length),
});
const pathCost=id=>byId[id].cost+(byId[id].requires?pathCost(byId[id].requires):0);
console.log(JSON.stringify({
  seeds:samples,routeRuns:runs.length,
  openingGoldDifferenceMinMax:[Math.min(...floorDiff),Math.max(...floorDiff)],
  typicalMap:{coins:quantile(totals.map(a=>a[0]),.5),chests:quantile(totals.map(a=>a[1]),.5)},
  byStyle:Object.fromEntries(['ordinaire','prudent','prospecteur'].map(style=>[style,cohort(runs.filter(run=>run.style===style))])),
  typicalBySpawn:[0,1].map(seat=>cohort(runs.filter(run=>run.seat===seat&&run.style==='ordinaire'))),
  typicalByBranch:Object.fromEntries(branches.map(branch=>[branch.name,cohort(runs.filter(run=>run.branch===branch.name&&run.style==='ordinaire'))])),
  typicalGoldBySourceOver15Min:sumBy(runs.filter(run=>run.style==='ordinaire'),'income'),
  chestChoicesPerPlayer:sumBy(runs,'choices'),meanFragmentsSpent:average(runs.map(run=>run.used)),
  territoryPayments:[0,1,2,3,4,5,6,7,8].map(flagIncome),
  catalogAudit:catalog.map(item=>({id:item.id,cost:item.cost,pathCost:pathCost(item.id)})),
  duelAssumptions:{attemptEverySeconds:45,encounterProbability:.52,lowConversion:duelModel(.25,'normal'),
    mediumConversion:duelModel(.38,'normal'),highConversion:duelModel(.50,'normal'),sudden:duelModel(.38,'sudden')},
},null,2));
