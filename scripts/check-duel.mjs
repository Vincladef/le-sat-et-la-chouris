import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import server from '../server/duel.js';
import { byId } from '../src/catalog.js';
import { duelSpawns, duelVersion, groupProtectionMs, respawnPoint, roundMs } from '../src/duel-rules.js';
import { allowsFlagDefense, flagAnchor, relayAnchor, sitesById, strategicBonuses, strategicFlag, connectionCount } from '../src/territory-rules.js';
import { newExpedition } from '../src/expedition.js';
import { huntContact, huntSweep, soundBearing } from '../src/tracking.js';
import { acquire, chooseReward, coinValues, flagIncome, newWallet, quote } from '../src/economy.js';
import { soundPerception } from '../src/sound-rules.js';
import { fixedLoot } from '../src/loot-layout.js';
import { regionalHeight, sites, worldEdge } from '../src/regions.js';
import { captureGeometry } from '../server/capture-world.js';

if(process.env.DUEL_DATABASE_URL) throw Error('Run with the local in-memory database.');
const realNow=Date.now;
let clock=realNow();
Date.now=()=>clock;
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const host='127.0.0.1:'+server.address().port;
const sockets=[];
function connect(){
  const connection=new WebSocket('ws://'+host+'/api/duel',{origin:'http://'+host});
  const received=[];
  const point={x:0,z:0};
  sockets.push(connection);
  connection.on('message',buffer=>{received.push(JSON.parse(buffer));});
  const send=(type,body={})=>connection.send(JSON.stringify({type,...body}));
  return {connection,point,received,send,
    async wait(type,filter=()=>true){
      for(let n=0;n<160;n++){
        const index=received.findIndex(message=>message.type===type&&filter(message));
        if(index!==-1) return received.splice(index,1)[0];
        await delay(5);
      }
      throw Error('Expected '+type+' · '+received.map(message=>message.type).slice(-12).join(', '));
    }};
}
async function open(client){
  await new Promise((resolve,reject)=>{client.connection.once('open',resolve);client.connection.once('error',reject);});
}
async function room(mode){
  const first=connect(), second=connect();
  await Promise.all([open(first),open(second)]);
  first.send('hello',{version:duelVersion,action:'create',title:'Vérification',mode,color:0});
  const created=await first.wait('ready');
  assert.equal(created.starts,null);
  assert.equal(created.mode,mode);
  clock+=400;
  first.send('lobby-ready',{value:true});
  await first.wait('state',state=>state.ready[0]);
  second.send('hello',{version:duelVersion,action:'join',code:created.code,color:0});
  const guest=await second.wait('ready');
  assert.equal(new Set(guest.colors).size,2);
  second.send('lobby-color',{color:4});
  await first.wait('state',state=>state.colors[1]==='#ffd167');
  second.send('lobby-ready',{value:true});
  const lobby=await first.wait('state',state=>state.starts);
  clock=lobby.starts+30;
  await pose(first,second,duelSpawns[0]);
  await pose(second,first,duelSpawns[1]);
  return {clients:[first,second],lobby,tokens:[created.token,guest.token]};
}
async function pose(client,other,at,yaw=0,flags=8,speed=0){
  clock+=75;
  client.send('pose',{pose:[at.x,at.y??regionalHeight(at.x,at.z),at.z,yaw,speed,flags]});
  await other.wait('pose',message=>message.at===clock);
  Object.assign(client.point,at);
  if(at.y===undefined) delete client.point.y;
}
async function travel(client,other,at){
  const from={...client.point}, hops=Math.max(1,Math.ceil(Math.hypot(at.x-from.x,at.z-from.z)/14));
  for(let i=1;i<=hops;i++){
    clock+=270;
    await pose(client,other,{x:from.x+(at.x-from.x)*i/hops,z:from.z+(at.z-from.z)*i/hops});
  }
}
async function holdPosition(client,other,duration){
  const steps=Math.ceil(duration/650), at={...client.point};
  for(let i=0;i<steps;i++){
    clock+=Math.ceil(duration/steps)-75;
    await pose(client,other,at);
  }
}
async function capture(clients,slot,expected,final=false){
  const [chaser,target]=[clients[slot],clients[1-slot]];
  const meeting={x:110,z:200};
  await travel(target,chaser,meeting);
  await travel(chaser,target,{x:meeting.x,z:meeting.z+1.6});
  await pose(target,chaser,meeting);
  await pose(chaser,target,{x:meeting.x,z:meeting.z+1.6});
  chaser.send('capture',{seen:clock-75});
  const points=await chaser.wait('score');
  const remote=await target.wait('score');
  assert.deepEqual(points.scores,expected);
  assert.deepEqual(remote.scores,expected);
  assert.equal(points.winner,final?slot:null);
  assert.equal(points.turn.hunter,1-slot);
  assert.equal(points.turn.deadline,points.at+roundMs);
  if(!final){
    for(let i=0;i<clients.length;i++) await pose(clients[i],clients[1-i],respawnPoint(i,points.total));
    clock+=500;
    await pose(chaser,target,respawnPoint(slot,points.total));
    target.send('capture',{seen:clock-75});
    await target.wait('error',error=>error.code==='capture');
  }
  return points.at;
}
try{
  assert.equal(worldEdge*2,650);
  assert.equal(sites.length,17);
  const ground=captureGeometry();
  for(const site of sites) for(const [kind,at] of [['drapeau',flagAnchor(site)],['relais',relayAnchor(site)]]){
    assert.ok(Math.max(Math.abs(at.x),Math.abs(at.z))<worldEdge);
    assert.ok(ground.footing(at),site.id+' · '+kind);
  }
  assert.deepEqual([0,1,2,3,4,5,6,7,8,16].map(flagIncome),[0,80,140,180,200,212,220,228,232,232]);
  assert.deepEqual(Object.values(coinValues),[1,6,40]);
  const savings=newWallet();
  for(let i=0;i<2;i++) chooseReward(savings,{kind:'coupon',target:'sound',value:24});
  chooseReward(savings,{kind:'coupon',target:'radar',value:12});
  assert.equal(quote(savings,'sound').discount,48);
  assert.equal(quote(savings,'turbo').discount,0);
  savings.gold=500;
  assert.equal(acquire(savings,'sound',12).discount,48);
  assert.deepEqual(savings.coupons,{radar:12});
  assert.ok(chooseReward(savings,{kind:'coupon',target:'sound',value:24}).cash>0);
  assert.equal(soundPerception({x:0,y:0,z:0},{x:69.5,y:0,z:0,kind:'walk'}),null);
  const extended=soundPerception({x:0,y:0,z:0},{x:120,y:0,z:0,kind:'walk'},2.5);
  assert.equal(extended.precision,'bearing');
  assert.equal(extended.x,0);
  const airborne={x:0,y:0,z:0};
  const nearJet=soundPerception(airborne,{x:44,y:27,z:0,kind:'jetpack'},1,()=>0);
  const farJet=soundPerception(airborne,{x:320,y:27,z:0,kind:'jetpack'},1,()=>0);
  assert.equal(nearJet.heightBand,24);
  assert.equal(nearJet.y,undefined);
  assert.equal(farJet.precision,'bearing');
  assert.equal(farJet.heightBand,undefined);
  const [fx,fz]=strategicFlag(0,0).view;
  const flagPoint={x:fx,z:fz};
  assert.equal(allowsFlagDefense(byId.net,flagPoint,[]),true);
  assert.equal(allowsFlagDefense(byId.net,flagPoint,[{...flagPoint,type:'slow',radius:byId.slow.radius}]),false);
  assert.equal(allowsFlagDefense(byId.dome,flagPoint,[]),false);

  let {clients:[first,second],lobby,tokens}=await room('normal');
  const listener={...first.point};
  const farSound=lobby.initialHunter===0?151:96;
  for(const distance of [farSound,77,12]){
    const source={x:listener.x+distance,z:listener.z};
    await travel(second,first,source);
    await pose(first,second,listener);await pose(second,first,source,0,8,7);
    second.send('noise',{kind:'sprint',range:9000,at:[source.x,regionalHeight(source.x,source.z),source.z],continuous:true});
    const heard=await first.wait('noise',message=>message.kind==='sprint');
    const role=lobby.initialHunter===0?'sat':'chouris';
    const expected=soundPerception({...listener,y:regionalHeight(listener.x,listener.z)},
      {...source,y:regionalHeight(source.x,source.z),kind:'sprint'},1,regionalHeight,role);
    assert.equal(heard.precision,expected.precision);
    assert.equal(heard.y,undefined);
    assert.equal(heard.range,undefined);
    assert.notEqual(heard.x,source.x);
    if(heard.precision==='bearing') assert.equal(heard.x,listener.x);
  }
  await pose(first,second,listener);await pose(second,first,second.point,0,9);
  second.send('noise',{kind:'sprint',at:[second.point.x,regionalHeight(second.point.x,second.point.z),second.point.z]});
  await delay(20);
  assert.equal(first.received.some(message=>message.type==='noise'&&message.kind==='sprint'),false);
  await travel(second,first,duelSpawns[1]);
  const opening=fixedLoot(lobby.seed).filter(item=>item.opening&&Math.hypot(item.x-first.point.x,item.z-first.point.z)<65);
  const chest=opening.find(item=>item.kind==='chest');
  await travel(first,second,chest);
  clock+=700;
  first.send('loot',{id:chest.id,choice:1});
  await first.wait('loot-denied',event=>event.reason==='sync');
  await pose(first,second,first.point);
  first.send('loot',{id:chest.id,choice:1});
  const coupon=await first.wait('economy',result=>result.receipt?.type==='reward');
  assert.equal(coupon.wallet.coupons.sound,chest.rewards[1].value);
  assert.equal(coupon.wallet.gold,0);
  assert.deepEqual(coupon.wallet.owned,[]);
  await second.wait('loot-taken',result=>result.id===chest.id);
  assert.equal(second.received.some(result=>result.type==='economy'),false);
  first.send('loot',{id:chest.id,choice:0});
  await first.wait('loot-denied',result=>result.id===chest.id&&result.reason==='taken');
  for(const item of opening.filter(item=>item.kind==='coin')){
    await travel(first,second,item);
    first.send('loot',{id:item.id});
    const result=await first.wait('economy',event=>event.receipt?.type==='coin');
    assert.equal(result.receipt.value,item.value);
  }
  first.send('loot',{id:'coin:16.80:46.00'});
  await first.wait('loot-denied');
  clock+=200;
  first.send('buy',{id:'double',request:1});
  await first.wait('wallet-denied',event=>event.request===1&&event.reason==='locked');
  const flag=strategicFlag(lobby.seed,0);
  await travel(first,second,flagAnchor(flag));
  await pose(first,second,flagAnchor(flag));
  first.send('flag-start',{id:flag.id});
  await delay(10);
  await holdPosition(first,second,6150);
  first.send('flag',{id:flag.id});
  const conquered=await first.wait('flag',point=>point.owner===0);
  clock=lobby.starts+roundMs+10;
  first.send('ping',{echo:clock});
  const payment=await first.wait('economy',event=>event.receipt?.kind==='dividend');
  const firstTerritoryYield=Math.floor(40*(lobby.starts+roundMs-conquered.at)/roundMs)+40;
  assert.equal(payment.receipt.value,100);
  assert.equal(payment.receipt.bonus,60);
  assert.equal(payment.wallet.gold,opening.filter(item=>item.kind==='coin').reduce((total,item)=>total+item.value,0)+60+firstTerritoryYield);
  clock+=200;
  first.send('buy',{id:'sound',request:2});
  const bought=await first.wait('economy',result=>result.request===2&&result.receipt?.type==='purchase');
  assert.equal(bought.wallet.owned[0],'sound');
  assert.ok(bought.receipt.cost<byId.sound.cost);
  assert.equal(bought.receipt.discount,coupon.wallet.coupons.sound);
  assert.equal(bought.wallet.coupons.sound,undefined);


  const bait={x:first.point.x-89,z:first.point.z+25};
  await travel(second,first,bait);
  await pose(first,second,first.point,0,8,6);
  await pose(second,first,bait);
  const sprint={kind:'sprint',at:[first.point.x,regionalHeight(first.point.x,first.point.z),first.point.z],continuous:true};
  first.send('noise',sprint);
  const trueSprint=await second.wait('noise',message=>message.kind==='sprint');
  await pose(first,second,first.point);
  await pose(second,first,bait);
  first.send('noise',{...sprint,fake:true,scripted:true});
  const falseSprint=await second.wait('noise',message=>message.kind==='sprint');
  assert.deepEqual(falseSprint,trueSprint);
  assert.equal(falseSprint.fake,undefined);

  second.send('ping',{echo:clock});
  await second.wait('pong');
  first.send('duel-report');
  let {report}=await first.wait('duel-report');
  assert.equal(report.income.territory,firstTerritoryYield);
  assert.equal(report.income.strategic,60);
  assert.equal(report.smallCoinGold,1);
  assert.equal(report.pickups,opening.filter(item=>item.kind==='coin').length);
  assert.equal(report.decisions['drapeau pris'],1);
  assert.equal(report.decisions.pickup,undefined);
  assert.equal(report.choices.coupon,1);

  const phase=lobby.initialHunter===0?6:7;
  clock=lobby.starts+phase*roundMs+10;
  first.send('ping',{echo:clock});
  await first.wait('economy',event=>event.receipt?.type==='territory'&&event.wallet.gold>=byId.antiAir.cost);
  clock+=200;
  first.send('buy',{id:'antiAir'});
  await first.wait('economy',event=>event.receipt?.id==='antiAir');
  await pose(first,second,first.point);
  first.send('use',{id:'antiAir'});
  first.send('network',{kind:'antiAir',id:'network-1',at:[first.point.x,regionalHeight(first.point.x,first.point.z),first.point.z]});
  await second.wait('network',event=>event.device?.type==='antiAir');
  first.connection.close();
  const resumed=connect();
  await open(resumed);
  resumed.send('hello',{version:duelVersion,action:'resume',code:lobby.code,token:tokens[0]});
  const snapshot=await resumed.wait('ready');
  assert.deepEqual(snapshot.wallet.owned,['sound','antiAir']);
  assert.ok(snapshot.networks.some(network=>network.id==='0-network-1'));
  assert.ok(snapshot.lastUses.antiAir>0);
  Object.assign(resumed.point,snapshot.own);
  first=resumed;

  const anchored={x:first.point.x,z:first.point.z};
  for(let i=0;i<5;i++){
    clock+=200;
    first.send('pose',{pose:[anchored.x+196,regionalHeight(anchored.x+196,anchored.z),anchored.z,0,0,8]});
    await delay(4);
  }
  const corrected=await first.wait('pose-resync');
  assert.deepEqual(corrected.position,anchored);
  await pose(first,second,anchored);
  first.send('wallet-sync');
  const synchronized=await first.wait('wallet-sync',event=>event.wallet.revision===snapshot.wallet.revision);
  assert.equal(synchronized.wallet.gold,snapshot.wallet.gold);
  const nextCoin=fixedLoot(lobby.seed).find(item=>item.opening&&item.kind==='coin'&&Math.hypot(item.x-duelSpawns[1].x,item.z-duelSpawns[1].z)<8);
  await travel(first,second,nextCoin);
  first.send('loot',{id:nextCoin.id});
  const pickup=await first.wait('economy',event=>event.receipt?.type==='coin');
  assert.equal(pickup.wallet.gold,snapshot.wallet.gold+nextCoin.value);
  first.send('buy',{id:'radar',request:3});
  const newPurchase=await first.wait('economy',event=>event.request===3);
  assert.ok(newPurchase.wallet.owned.includes('radar'));

  const list=[first,second];
  let at=await capture(list,0,[1,0]);
  clock=at+roundMs+groupProtectionMs+200;
  at=await capture(list,0,[2,0]);
  clock=at+roundMs+groupProtectionMs+200;
  await capture(list,0,[3,0],true);
  first.send('duel-report');
  ({report}=await first.wait('duel-report'));
  assert.equal(report.captures.length,3);
  assert.ok(report.captures.every(capture=>capture.owned.includes('sound')));
  assert.equal(report.winner,0);
  assert.ok(report.income.territory>=(phase+1)*80+firstTerritoryYield);
  assert.ok(report.income.strategic>=strategicBonuses(lobby.seed,0,phase+1,id=>id===flag.id));

  const sudden=await room('sudden');
  const hunter=sudden.lobby.initialHunter;
  await capture(sudden.clients,hunter,hunter===0?[1,0]:[0,1],true);

  const groupSize=6, players=Array.from({length:groupSize},connect);
  await Promise.all(players.map(open));
  players[0].send('hello',{version:duelVersion,action:'create',mode:'group',size:groupSize,public:true});
  const group=await players[0].wait('ready'), seats=[group];
  assert.equal(group.size,groupSize);
  assert.equal(group.scores.length,groupSize);
  for(const [index,member] of players.entries()){
    if(index){
      member.send('hello',{version:duelVersion,action:'join',code:group.code,nickname:'Chouris '+index});
      seats.push(await member.wait('ready'));
    }
    member.send('lobby-ready',{value:true});
    const state=await players[0].wait('state',state=>state.ready[index]);
    assert.equal(!!state.starts,index===groupSize-1);
  }
  const guest=connect();
  await open(guest);
  guest.send('hello',{version:duelVersion,action:'join',code:group.code});
  await guest.wait('error',error=>error.code==='full');
  const start=await players[1].wait('state',state=>!!state.starts);
  clock=start.starts+10;
  const cat=start.turn.hunter, mouse=(cat+2)%groupSize, witness=(cat+3)%groupSize;
  for(const [index,client] of players.entries()){
    await pose(client,players[(index+1)%groupSize],respawnPoint(index,0,groupSize));
  }
  const hunterClient=players[cat], mouseClient=players[mouse], observer=players[witness];
  const meeting={x:110,z:200}, hunterAt={...meeting,z:meeting.z+1.6};
  await travel(mouseClient,hunterClient,meeting);
  await travel(hunterClient,mouseClient,hunterAt);
  await pose(mouseClient,hunterClient,meeting,Math.PI);
  await pose(hunterClient,mouseClient,hunterAt);
  hunterClient.send('capture',{target:mouse,seen:clock-75});
  const captureAt=clock;
  for(const client of players){
    const changed=await client.wait('turn',message=>message.reason==='capture');
    assert.equal(changed.turn.hunter,mouse);
    assert.equal(changed.turn.deadline,captureAt+roundMs);
    assert.equal(changed.turn.protectedUntil,captureAt+groupProtectionMs);
    const score=await client.wait('score');
    assert.equal(score.target,mouse);
    assert.deepEqual(score.scores,players.map((_,slot)=>Number(slot===cat)));
  }
  hunterClient.received.length=mouseClient.received.length=0;
  await pose(hunterClient,mouseClient,hunterAt);
  await pose(mouseClient,hunterClient,meeting,Math.PI);
  await mouseClient.wait('tracking',packet=>packet.contacts.some(contact=>contact.distance>0));
  await mouseClient.wait('hunt-sweep');
  assert.equal(hunterClient.received.some(packet=>packet.type==='tracking'||packet.type==='hunt-sweep'),false);
  mouseClient.send('capture',{target:cat,seen:clock-75});
  await mouseClient.wait('error',error=>error.code==='capture');
  assert.ok(observer.received.some(message=>message.type==='pose'&&message.slot===cat&&message.at>captureAt));
  mouseClient.connection.close();
  await observer.wait('peer-left',message=>message.slot===mouse);
  const resumedMouse=connect();
  await open(resumedMouse);
  resumedMouse.send('hello',{version:duelVersion,action:'resume',code:group.code,token:seats[mouse].token});
  const recovered=await resumedMouse.wait('ready');
  assert.equal(recovered.slot,mouse);
  assert.equal(recovered.turn.hunter,mouse);
  assert.equal(recovered.own.x,meeting.x);
  assert.equal(recovered.turn.deadline,captureAt+roundMs);
  clock=captureAt+roundMs+100;
  observer.send('ping',{echo:clock});
  const timed=await observer.wait('turn',event=>event.reason==='clock');
  assert.notEqual(timed.turn.hunter,mouse);
  assert.equal(timed.turn.started,captureAt+roundMs);
  assert.equal(timed.turn.deadline,captureAt+roundMs*2);

  const listenerAt={x:0,z:0};
  const near=huntContact(listenerAt,{x:0,z:30},0);
  const mid=huntContact(listenerAt,{x:140,z:0},0);
  const far=huntContact(listenerAt,{x:400,z:0},0);
  const crawl=huntContact(listenerAt,{x:0,z:30,crawling:true},0);
  assert.equal(near.kind,'sector');
  assert.equal(near.distance,30);
  assert.ok(near.width<mid.width&&mid.width<far.width&&crawl.width>near.width);
  assert.equal(huntContact(listenerAt,{x:0,z:33,crawling:true},1,crawl),crawl);
  assert.equal(huntContact(listenerAt,{x:0,z:20,hidden:true},2,crawl),crawl);
  assert.deepEqual(huntSweep([{x:21,z:42},{x:22,z:41},{x:90,z:90,hidden:true}]),[{x:35,z:35,radius:35}]);
  assert.ok(soundPerception(listenerAt,{x:78,z:0,kind:'walk'},1,undefined,'sat'));
  assert.equal(soundPerception(listenerAt,{x:78,z:0,kind:'walk'},1,undefined,'chouris'),null);
  assert.equal(soundBearing(-Math.PI/2),0);
  assert.equal(soundBearing(0),Math.PI/2);
  const kit=newExpedition(42);
  const gear=['turbo','glider','binoculars','thermal','radar','sound','smoke','watch'];
  kit.syncEconomy({revision:1,gold:0,owned:gear,coupons:{}});
  assert.equal(kit.state.bar.length,7);
  assert.deepEqual(kit.nearbySlots(),[0,1,2,3,4]);
  kit.select(6);
  assert.deepEqual(kit.nearbySlots(),[2,3,4,5,6]);
  assert.equal(kit.state.bar[kit.state.slot],'watch');
  assert.equal(kit.equip(1,'watch'),true);
  assert.equal(kit.state.bar[kit.state.slot],'watch');
  assert.equal(kit.state.slot,1);

  const {clients:[holder,raider],lobby:territoryRoom}=await room('normal');
  clock+=450;
  await pose(holder,raider,holder.point);
  const [tracker,untracked]=territoryRoom.initialHunter===0?[holder,raider]:[raider,holder];
  await pose(tracker,untracked,tracker.point);
  const clue=await tracker.wait('tracking',packet=>packet.contacts.length>0);
  assert.ok(clue.contacts.every(contact=>contact.x===undefined&&contact.z===undefined&&contact.owner===undefined&&contact.distance>0));
  const sweep=await tracker.wait('hunt-sweep');
  assert.ok(sweep.marks.every(mark=>mark.radius===35));
  assert.equal(untracked.received.some(packet=>packet.type==='tracking'||packet.type==='hunt-sweep'),false);
  const valley=sitesById.vallon, shelter=sitesById.tunnel;
  assert.equal(connectionCount(id=>id===valley.id||id===shelter.id),0);
  async function standAt(actor,other,site){
    const at=flagAnchor(site);
    await travel(actor,other,at);
    await pose(actor,other,at);
  }
  async function claimNeutral(site){
    await standAt(holder,raider,site);
    holder.send('flag-start',{id:site.id});
    await delay(15);
    await holdPosition(holder,raider,6100);
    await holder.wait('flag',point=>point.id===site.id&&point.owner===0);
  }
  await claimNeutral(valley);
  await claimNeutral(shelter);
  const relay=relayAnchor(shelter), landing=relayAnchor(valley);
  await travel(holder,raider,relay);
  holder.send('travel-start',{from:shelter.id,to:valley.id});
  const flight=await holder.wait('travel',data=>data.status==='preparing');
  await holdPosition(holder,raider,flight.depart-120-clock);
  clock=flight.depart+30;
  await holder.wait('travel',data=>data.status==='flying');
  clock=flight.arrive+40;
  const arrived=await holder.wait('travel',data=>data.status==='landed');
  assert.equal(arrived.at.x,landing.x);
  assert.equal(arrived.at.z,landing.z);
  await pose(holder,raider,arrived.at);
  await travel(holder,raider,{x:landing.x+22,z:landing.z+12});
  await standAt(raider,holder,shelter);
  raider.send('flag-start',{id:shelter.id});
  await delay(15);
  await holdPosition(raider,holder,2250);
  const alert=await holder.wait('flag-alert',notice=>notice.status==='active');
  assert.equal(alert.id,shelter.id);
  assert.ok(alert.progress<.30);
  raider.send('flag-stop');
  await holder.wait('flag-alert',notice=>notice.status==='cancelled');
  await pose(raider,holder,raider.point);
  raider.send('flag-start',{id:shelter.id});
  await delay(15);
  await holdPosition(raider,holder,12100);
  await holder.wait('flag',data=>data.id===shelter.id&&data.owner===1);
  await travel(holder,raider,landing);
  holder.send('travel-start',{from:valley.id,to:shelter.id});
  await holder.wait('travel-denied');
  console.log('OK · secteurs anonymes, reptation, conquête ennemie, alerte annulée, vol autorisé puis refus après perte du drapeau.');
  console.log('OK · salon à deux, bons ciblés et choix exclusif, achats et prérequis, bruit graduel et leurre indiscernable, prime territoriale, reprise protégée, reconnexion, position recalée et achats/ramassages repris, normal à trois captures, mort subite, export des mesures.');
}finally{
  Date.now=realNow;
  for(const socket of sockets) socket.terminate();
  await new Promise(resolve=>server.close(resolve));
}
