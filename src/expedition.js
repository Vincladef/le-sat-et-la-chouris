import { byId } from './catalog.js';

import { acquire, chooseReward, exchangeFragments, gather, newWallet, quote, settleHoldings } from './economy.js';
import { defaultMode, modes, roundMs } from './duel-rules.js';

const period=roundMs/1000;
const timedEffects=new Set(['turbo','hearing','spectre','jam','saboteur','glider','tracks']);

export const visibleGearSlots=5;
export const wrapSlot=(index,length)=>length?(index%length+length)%length:0;

export function newExpedition(seed,openingRole='chouris',mode=defaultMode){
  const events=[], wallet=newWallet();
  const state={
    seed,mode,score:[0,0],gold:0,fragments:0,spendFragments:true,owned:new Set(),cooldowns:new Map(),effects:new Map(),bar:[],slot:0,
    seconds:0,cycle:0,role:openingRole,remaining:period,voucher:0,started:false,result:null,
  };
  const owned=id=>state.owned.has(id);
  const cooling=id=>Math.max(0,(state.cooldowns.get(id)??0)-state.seconds);
  const activeEffect=id=>(state.effects.get(id)??0)>state.seconds;
  const offer=id=>quote(state,id,state.spendFragments);
  const price=id=>offer(id).cost;
  const event=(type,detail={})=>events.push({type,...detail});

  function availability(id){
    const item=Object.hasOwn(byId,id)?byId[id]:null;
    if(!item) return 'locked';
    if(owned(id)) return 'owned';
    if(item.requires&&!owned(item.requires)) return 'locked';
    return state.gold<price(id)?'poor':'available';
  }

  let revision=-1;

  function syncEconomy(next){
    if(!next||next.revision<revision) return false;
    revision=next.revision;
    Object.assign(state,{gold:next.gold,voucher:next.voucher,fragments:next.fragments});
    for(const id of next.owned){
      if(state.owned.has(id)) continue;
      state.owned.add(id);
      if(id!=='thermal') equipFirst(id);
    }
    return true;
  }

  function purchase(id){
    if(availability(id)!=='available') return false;
    const receipt=acquire(wallet,id,state.seconds,state.spendFragments);
    syncEconomy(wallet);
    event('purchase',{id,...receipt});
    return true;
  }

  function credit(value){
    gather(wallet,value);
    syncEconomy(wallet);
    event('coin',{value});
  }

  function reward(spec){
    chooseReward(wallet,spec);
    syncEconomy(wallet);
    event('reward',{spec});
  }

  function exchange(){
    const value=exchangeFragments(wallet);
    syncEconomy(wallet);
    if(value) event('coin',{value});
    return value;
  }

  function holdings(count,links,owns){
    const receipts=settleHoldings(wallet,state.seconds*1000,count,links,owns,seed);
    if(receipts.length) syncEconomy(wallet);
    for(const receipt of receipts) event('territory',receipt);
  }

  function score(at,wonLast=false){
    state.score=at;
    if(wonLast!==null) event('point',{won:wonLast});
  }

  function equipFirst(id){
    if(id==='thermal') id='binoculars';
    if(!owned(id)) return -1;
    const index=state.bar.indexOf(id);
    return index>=0?index:state.bar.push(id)-1;
  }

  function equip(index,id){
    if(id==='thermal') id='binoculars';
    const old=state.bar.indexOf(id);
    if(old<0||!Number.isInteger(index)||index<0||index>=state.bar.length) return false;
    const selected=state.bar[state.slot];
    state.bar.splice(old,1);
    state.bar.splice(index,0,id);
    state.slot=Math.max(0,state.bar.indexOf(selected));
    return true;
  }

  function nearbySlots(){
    const start=Math.max(0,Math.min(state.slot-2,state.bar.length-visibleGearSlots));
    return Array.from({length:visibleGearSlots},(_,i)=>start+i);
  }

  function status(id){
    return !owned(id)?'empty':cooling(id)>0?'cooling':'ready';
  }

  function use(id){
    if(state.result||status(id)!=='ready') return false;
    const item=byId[id];
    if(!['portal','morph'].includes(id)) recharge(id);
    if(timedEffects.has(id)) state.effects.set(id,state.seconds+item.duration);
    event('use',{id});
    return true;
  }

  function recharge(id){state.cooldowns.set(id,state.seconds+byId[id].cooldown);}

  function tick(seconds,turn){
    if(!state.started||state.result) return;
    state.seconds=seconds;
    const cycle=turn?.cycle??Math.floor(seconds/period);
    state.remaining=turn?Math.max(0,turn.remaining):period-seconds%period;
    if(turn?.role) state.role=turn.role;
    if(cycle===state.cycle) return;
    state.cycle=cycle;
    if(!turn) state.role=cycle%2?(openingRole==='sat'?'chouris':'sat'):openingRole;
    event('inversion',{role:state.role});
  }

  return {state,owned,has:owned,price,offer,availability,purchase,syncEconomy,event,holdings,exchange,score,recharge,collect:credit,credit,reward,equip,equipFirst,status,use,tick,cooling,activeEffect,
    resolve:id=>byId[id],nearbySlots,
    cancelEffect(id){state.effects.delete(id);},
    soloPoint(won){
      const at=[...state.score];at[won?0:1]++;
      if(at[won?0:1]>=modes[state.mode].captures){state.score=at;this.finish(won);}else score(at,won);
    },
    finish(won){if(!state.result){state.result=won?'win':'loss';event('finish',{won});}},
    select(index){state.slot=wrapSlot(index,state.bar.length);},
    drain(){return events.splice(0);},
  };
}
