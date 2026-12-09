import { byId, catalog } from './catalog.js';
import { connectionIncome, strategicFlag, strategicReward, territoryTuning } from './territory-rules.js';
import { roundMs } from './duel-rules.js';

export const coinValues={small:1,large:6,pouch:40};
export const coinTier=value=>value===coinValues.pouch?'pouch':value===coinValues.large?'large':'small';
const goldNumber=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0});
export const formatGold=value=>goldNumber.format(value);
export const coinReach=1.6;
 export const goldOfferStep=4;
export const testGoldAmount=2000;
const couponCap=.7;
const couponTargets=catalog.map(item=>item.id);
const stepDown=value=>Math.floor(value/goldOfferStep)*goldOfferStep;
export const territoryYield=[80,60,40,20,12,8,8,4];
export const regularGold=[72,100], rareGold=[120,180];

export function newWallet(){
  return {gold:0,coupons:{},owned:[],revision:0,cycle:0,
    stats:{income:{small:0,large:0,pouch:0,chest:0,territory:0,strategic:0,exchange:0},purchases:{},choices:{},coupons:{earned:0,spent:0,exchanged:0}}};
}

export function rewardsFor(seed,rare,opening=false){
  const [min,max]=rare?rareGold:regularGold;
  const gold=min+goldOfferStep*Math.floor(seed*((max-min)/goldOfferStep+1));
  const first=Math.floor(seed*couponTargets.length);
  const target=opening?'sound':couponTargets[first];
  const second=opening?'binoculars':couponTargets[(first+1+Math.floor(seed*(couponTargets.length-1)))%couponTargets.length];
  const cap=byId[target].cost*(rare?.6:.5);
  return [{kind:'gold',value:gold},{kind:'coupon',target,value:stepDown(Math.min(gold*1.35,cap))},
    {kind:'coupon',target:second,value:stepDown(byId[second].cost*(rare?.35:.25))}];
}

export function quote(wallet,id){
  const base=byId[id].cost, discount=wallet.coupons?.[id]??0;
  return {base,discount,cost:base-discount};
}

export function couponTerms(wallet,reward){
  const target=reward.target, saved=wallet.coupons?.[target]??0;
  const max=stepDown(byId[target].cost*couponCap), room=(wallet.owned.has?.(target)??wallet.owned.includes?.(target))?0:max-saved;
  const added=Math.max(0,Math.min(room,reward.value));
  return {added,total:saved+added,cash:stepDown((reward.value-added)*.4)};
}

export function gather(wallet,value){
  wallet.gold+=value;
  wallet.stats.income[coinTier(value)]+=value;
  wallet.revision++;
}

export function chooseReward(wallet,reward){
  wallet.stats.choices[reward.kind]=(wallet.stats.choices[reward.kind]??0)+1;
  let spec=reward;
  if(reward.kind==='gold'){
    wallet.gold+=reward.value;
    wallet.stats.income.chest+=reward.value;
  }else{
    const terms=couponTerms(wallet,reward);
    if(terms.added) wallet.coupons[reward.target]=terms.total;
    wallet.stats.coupons.earned+=terms.added;
    wallet.gold+=terms.cash;
    wallet.stats.income.exchange+=terms.cash;
    wallet.stats.coupons.exchanged+=terms.cash;
    spec={...reward,...terms};
  }
  wallet.revision++;
  return spec;
}

export function acquire(wallet,id,seconds){
  const item=Object.hasOwn(byId,id)?byId[id]:null;
  if(!item||wallet.owned.includes(id)||item.requires&&!wallet.owned.includes(item.requires)) return null;
  const offer=quote(wallet,id);
  if(wallet.gold<offer.cost) return null;
  wallet.gold-=offer.cost;
  delete wallet.coupons[id];
  wallet.owned.push(id);
  wallet.stats.purchases[id]={seconds,...offer};
  wallet.stats.coupons.spent+=offer.discount;
  wallet.revision++;
  return offer;
}

export function flagIncome(count){
  return territoryYield.slice(0,Math.max(0,count)).reduce((sum,value)=>sum+value,0);
}

export const territorialIncome=(count,links)=>flagIncome(count)+connectionIncome(links);
export const territorialDividend=(count,links,strategic)=>Math.ceil(territorialIncome(count,links)/2)+(strategic?strategicReward:0);

export function settleHoldings(wallet,elapsedMs,count,links,owns,seed,turn=null){
  const now=Math.max(0,Math.floor(elapsedMs)), interval=territoryTuning.tickMs;
  const state=wallet.holdings??={last:wallet.cycle*roundMs,tick:wallet.cycle*roundMs+interval,units:0};
  if(now<state.last||now===state.last&&!turn?.closing) return [];
  const revenue=territorialIncome(count,links), divisor=roundMs*2;
  const receipts=[];
  const pay=(value,bonus,kind)=>{
    if(!value&&!bonus) return;
    wallet.gold+=value+bonus;
    wallet.stats.income.territory+=value;
    wallet.stats.income.strategic=(wallet.stats.income.strategic??0)+bonus;
    wallet.revision++;
    receipts.push({kind,value:value+bonus,bonus,count,links});
  };
  let deadline=turn?(turn.closing?now:Infinity):(wallet.cycle+1)*roundMs;
  for(let boundary=Math.min(state.tick,deadline);boundary<=now;
    boundary=Math.min(state.tick,turn?deadline:(wallet.cycle+1)*roundMs)){
    state.units+=revenue*(boundary-state.last);
    state.last=boundary;
    if(boundary===state.tick) state.tick+=interval;
    const gold=Math.floor(state.units/divisor);
    state.units-=gold*divisor;
    pay(gold,0,'tick');
    if(turn) {
      if(boundary!==deadline) continue;
      deadline=Infinity;
      if(wallet.cycle>turn.cycle) continue;
      const duration=Math.max(0,Math.min(roundMs,now-turn.started));
      const strategic=owns(strategicFlag(seed,turn.cycle).id);
      state.dividend=(state.dividend??0)+revenue*duration;
      state.strategic=(state.strategic??0)+(strategic?strategicReward*duration:0);
      const half=Math.floor(state.dividend/divisor), bonus=Math.floor(state.strategic/roundMs);
      state.dividend-=half*divisor;
      state.strategic-=bonus*roundMs;
      wallet.cycle=turn.cycle+1;
      pay(half,bonus,'dividend');
      continue;
    }
    const cycle=Math.floor(state.last/roundMs);
    if(cycle<=wallet.cycle) continue;
    const bonus=owns(strategicFlag(seed,cycle-1).id)?strategicReward:0;
    wallet.cycle=cycle;
    // Alternate rounding for odd base values so a constant holding keeps its old yield.
    const half=Math.floor(revenue/2)+(revenue%2&&cycle%2?1:0);
    pay(half,bonus,'dividend');
  }
  state.units+=revenue*(now-state.last);
  state.last=now;
  return receipts;
}

export function walletView({gold,coupons,owned,revision,cycle}){
  return {gold,coupons,owned,revision,cycle};
}
