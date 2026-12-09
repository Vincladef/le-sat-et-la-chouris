import { readFile } from 'node:fs/promises';

const paths=process.argv.slice(2);
if(!paths.length){
  console.error('Usage: npm run analyze:duels -- bilan-duel.json autre-bilan.json');
  process.exitCode=1;
}else{
  const reports=await Promise.all(paths.map(async path=>JSON.parse(await readFile(path,'utf8'))));
  const distinct=new Map(), seats=new Map();
  for(const entry of reports){
    if(!entry.matchId||!Number.isInteger(entry.playerSeat)||!Number.isFinite(entry.seconds)||!entry.income){
      throw Error('Bilan invalide.');
    }
    const key=entry.matchId+'-'+entry.playerSeat;
    if((distinct.get(entry.matchId)?.seconds??-1)<=entry.seconds) distinct.set(entry.matchId,entry);
    if((seats.get(key)?.seconds??-1)<=entry.seconds) seats.set(key,entry);
  }
  const tally=(total,key,value=1)=>{total[key]=(total[key]??0)+value;};
  const modes={};
  for(const mode of ['normal','sudden']){
    const games=[...distinct.values()].filter(entry=>entry.mode===mode);
    const finished=games.filter(game=>game.winner!==null), times=finished.map(game=>game.seconds).sort((a,b)=>a-b);
    modes[mode]={games:games.length,finished:finished.length,medianSeconds:times.length?times[Math.floor(times.length/2)]:null,
      initialHunterWins:finished.filter(game=>game.winner===game.initialHunterSeat).length,
      initialPreyWins:finished.filter(game=>game.winner!==game.initialHunterSeat).length,
      encounters:games.reduce((sum,game)=>sum+game.encounters,0),
      objectiveEncounters:games.reduce((sum,game)=>sum+(game.objectiveEncounters??0),0)};
  }
  const income={}, choices={}, uses={}, purchases={}, captureCombinations={}, decisions={};
  const firstPurchases=[], idle=[];
  let trackedMinutes=0, earned=0, spent=0, exchanged=0, pickups=0, quietSeconds=0;
  for(const entry of seats.values()){
    trackedMinutes+=entry.seconds/60;
    if(entry.firstPurchaseSeconds!==null) firstPurchases.push(entry.firstPurchaseSeconds);
    idle.push(entry.idleSeconds);
    pickups+=entry.pickups??0;
    quietSeconds+=entry.quietSeconds??0;
    for(const [key,value] of Object.entries(entry.decisions??{})) tally(decisions,key,value);
    earned+=entry.coupons?.earned??0;spent+=entry.coupons?.spent??0;exchanged+=entry.coupons?.exchanged??0;
    // Strategic reports published before the unit change valued a small coin at a quarter of a gold.
    const smallCoinGold=entry.smallCoinGold??(Object.hasOwn(entry.income,'strategic')?.25:1);
    for(const [key,value] of Object.entries(entry.income)) tally(income,key,value/smallCoinGold);
    for(const [key,value] of Object.entries(entry.choices)) tally(choices,key,value);
    for(const [key,value] of Object.entries(entry.uses)) tally(uses,key,value);
    for(const key of Object.keys(entry.purchases)) tally(purchases,key);
    for(const capture of entry.captures){
      if(capture.slot!==entry.playerSeat) continue;
      const key=[...capture.recent].sort().join(' + ')||'Aucune activation récente';
      tally(captureCombinations,key);
    }
  }
  const median=values=>values.length?[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]:null;
  console.log(JSON.stringify({modes,players:seats.size,firstPurchaseSecondsMedian:median(firstPurchases),
    idleSecondsMedian:median(idle),
    goldPerMinuteBySource:Object.fromEntries(Object.entries(income).map(([source,gold])=>[source,trackedMinutes?+(gold/trackedMinutes).toFixed(2):0])),
    totalGoldPerMinute:trackedMinutes?+(Object.values(income).reduce((sum,gold)=>sum+gold,0)/trackedMinutes).toFixed(2):0,
    pickups,quietSeconds,decisions,purchases,uses,choices,coupons:{earned,spent,exchanged},captureCombinations},null,2));
}
