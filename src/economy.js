import { byId } from './catalog.js';

export const coinValues={small:1,large:6,pouch:40};
export const coinTier=value=>value===coinValues.pouch?'pouch':value===coinValues.large?'large':'small';
const goldNumber=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0});
export const formatGold=value=>goldNumber.format(value);
export const coinReach=1.6;
export const fragmentValue=20;
export const fragmentCashValue=8;
export const goldOfferStep=4;
export const testGoldAmount=2000;
export const fragmentCap=.45;
export const territoryYield=[80,60,40,20,12,8,8,4];
export const regularGold=[72,100], rareGold=[120,180];

export function newWallet(){
  return {gold:0,fragments:0,voucher:0,owned:[],revision:0,cycle:0,
    stats:{income:{small:0,large:0,pouch:0,chest:0,territory:0,strategic:0,exchange:0},purchases:{},choices:{},fragments:{earned:0,spent:0,exchanged:0}}};
}

export function rewardsFor(seed,rare){
  const [min,max]=rare?rareGold:regularGold;
  const gold=min+goldOfferStep*Math.floor(seed*((max-min)/goldOfferStep+1));
  return [{kind:'gold',value:gold},{kind:'fragments',value:Math.ceil(gold*1.35/fragmentValue)},
    {kind:'voucher',value:rare?.35:.25}];
}

export function quote(wallet,id,useFragments=true){
  const base=byId[id].cost;
  const fragments=useFragments?Math.min(wallet.fragments,Math.floor(base*fragmentCap/fragmentValue)):0;
  const voucher=wallet.voucher||0;
  return {cost:Math.max(goldOfferStep,goldOfferStep*Math.ceil(base*(1-voucher)/goldOfferStep)-fragments*fragmentValue),fragments,voucher};
}

export function gather(wallet,value){
  wallet.gold+=value;
  wallet.stats.income[coinTier(value)]+=value;
  wallet.revision++;
}

export function chooseReward(wallet,reward){
  wallet.stats.choices[reward.kind]=(wallet.stats.choices[reward.kind]??0)+1;
  if(reward.kind==='gold'){
    wallet.gold+=reward.value;
    wallet.stats.income.chest+=reward.value;
  }
  if(reward.kind==='fragments'){
    wallet.fragments+=reward.value;
    wallet.stats.fragments.earned+=reward.value;
  }
  if(reward.kind==='voucher'){
    if(reward.value>wallet.voucher) wallet.voucher=reward.value;
    else {
      const value=voucherExchange(reward.value);
      wallet.gold+=value;
      wallet.stats.income.exchange+=value;
    }
  }
  wallet.revision++;
}

export const voucherExchange=rate=>goldOfferStep*Math.round(rate*60);

export function acquire(wallet,id,seconds,useFragments=true){
  const item=Object.hasOwn(byId,id)?byId[id]:null;
  if(!item||wallet.owned.includes(id)||item.requires&&!wallet.owned.includes(item.requires)) return null;
  const offer=quote(wallet,id,useFragments);
  if(wallet.gold<offer.cost) return null;
  wallet.gold-=offer.cost;
  wallet.fragments-=offer.fragments;
  wallet.voucher=0;
  wallet.owned.push(id);
  wallet.stats.purchases[id]={seconds,...offer};
  wallet.stats.fragments.spent+=offer.fragments;
  wallet.revision++;
  return offer;
}

export function exchangeFragments(wallet){
  const count=wallet.fragments;
  if(!count) return 0;
  const gold=count*fragmentCashValue;
  wallet.fragments=0;
  wallet.gold+=gold;
  wallet.stats.fragments.exchanged+=count;
  wallet.stats.income.exchange+=gold;
  wallet.revision++;
  return gold;
}

export function flagIncome(count){
  return territoryYield.slice(0,Math.max(0,count)).reduce((sum,value)=>sum+value,0);
}

export function settleTerritory(wallet,cycle,count,bonus=0){
  if(cycle<=wallet.cycle) return 0;
  const gold=flagIncome(count)*(cycle-wallet.cycle);
  wallet.cycle=cycle;
  wallet.gold+=gold+bonus;
  wallet.stats.income.territory+=gold;
  wallet.stats.income.strategic=(wallet.stats.income.strategic??0)+bonus;
  wallet.revision++;
  return gold+bonus;
}

export function walletView({gold,fragments,voucher,owned,revision,cycle}){
  return {gold,fragments,voucher,owned,revision,cycle};
}
