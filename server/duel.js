import { allowsFlagDefense, connectionCount, flagAnchor, flagDuration, flagReach, relayFlight, reachableTerritories, relayAnchor, sitesById, territoryTuning } from '../src/territory-rules.js';
import { soundFamily, soundPerception, soundRange, soundTuning } from '../src/sound-rules.js';
import http from 'node:http';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { roomStore } from './rooms.js';
import { regionalHeight, sites } from '../src/regions.js';
import { captureCheck, captureTuning, defaultMode, duelRole, duelVersion, initialHunter, modes, poseAt, respawnPoint, respawnProtectionMs, roundMs, worldLimit } from '../src/duel-rules.js';
import { huntContact, radarArea, withoutProximityBearing } from '../src/tracking.js';
import { acquire, chooseReward, coinTier, exchangeFragments, gather, newWallet, quote, settleHoldings, walletView } from '../src/economy.js';
import { fixedLoot, findLoot, eligibleGround } from '../src/loot-layout.js';
import { byId, fakeNoises } from '../src/catalog.js';
import { newTelemetry, observeDuel, recordCapture, recordDecision, recordUse, reportDuel } from '../src/duel-telemetry.js';
import { captureGeometry, collisionHeight } from './capture-world.js';

const lobbyVersion=duelVersion, presenceMs=12_000, launchDelay=3500;
const roomCode=/^[A-HJ-NP-Z2-9]{7}$/;
const roomAlphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const soundKinds=new Set('walk sprint turbo landing collect-small collect-large collect-pouch chest chest-hidden chest-perched chest-sealed jetpack glider blink exploration explosion network net radarExact flare portal blast flash shock substitution banish'.split(' '));
const warpRange={blink:[205,88_000],portal:[2500,1900],substitution:[byId.substitution.range+5,(byId.substitution.cooldown-1)*1000],banish:[310,1900]};
const impacts={shock:byId.shock,flash:byId.flash};
const spot=(at)=>Array.isArray(at)&&at.length===3&&at.every(Number.isFinite)&&Math.max(Math.abs(at[0]),Math.abs(at[2]))<=worldLimit&&at[1]>-75&&at[1]<550;
const worldState=match=>(match.world??={networks:{},illusions:{},casts:[{},{}]});
const point=at=>({x:at[0],y:at[1],z:at[2]});
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const identity=()=>randomBytes(24).toString('base64url');
const digest=text=>createHash('sha256').update(text).digest('hex');
const codeForRoom=()=>Array.from({length:7},()=>roomAlphabet[randomInt(roomAlphabet.length)]).join('');
const rooms=roomStore({connectionString:process.env.DUEL_DATABASE_URL,version:lobbyVersion});
const captureWorld=captureGeometry();
const live=new Map();
const allowedOrigins=new Set((process.env.DUEL_ALLOWED_ORIGINS??'').split(',').map(origin=>origin.trim()).filter(Boolean));
const boot=identity().slice(0,12);
let draining=false;
const getRoom=rooms.get,updateRoom=rooms.update;
const connections={opened:0,closed:0,corrections:0,rejectedPoses:0,timeout:0};
const log=(event,detail={})=>console.info(JSON.stringify({event,...detail}));

function forward(event){
  const room=live.get(event.code);
  if(!room) return;
  const {kind,from,body}=event;
  if(kind==='score'){
    if(body.total<=room.total) return;
    room.total=body.total;
    room.respawnAt=body.at;
    room.record.winner=body.winner;
    room.histories=[[],[]];
    room.decoys=[[],[]];
    for(const slot of room.travels.keys()) finishTravel(room,slot,'cancelled');
    for(const client of room.sockets) client.trackSamples=null;
    room.flagAttempts.clear();
  }
  const received=kind==='pose'?room.histories[from]:null;
  if(received){
    if(received.at(-1)?.at>=body.at) return;
    received.push(body);
    if(received.length>38) received.shift();
  }
  if(kind==='state'){
    if(body.revision<(room.record.revision??0)) return;
    room.record={...room.record,...body};
  }
  if(kind==='flag') room.record.flags[body.id]=body;
  if(kind==='loot-taken') room.loot.add(body.id);
  if(kind==='result') room.record.winner=body.winner;
  if(kind==='network') room.networks.set(body.id,{...body,owner:from});
  if(kind==='network-state'){
    const network=room.networks.get(body.id);
    if(network) Object.assign(network,{disabled:body.mode==='pause',armedAt:body.armedAt,expires:body.mode==='remove'?0:network.expires});
  }
  if(kind==='illusions') for(const entry of body.items) room.illusions.set(entry.id,{...entry,owner:from});
  if(kind==='illusion-inspected') room.illusions.delete(body.id);
  for(const client of room.sockets){
    if(client.readyState!==1||client.bufferedAmount>32000&&kind==='pose') continue;
    if((kind==='economy'||kind==='duel-report')&&client.slot!==from) continue;
    if(kind==='economy'&&body.wallet.revision>=client.walletRevision){
      client.walletRevision=body.wallet.revision;client.owned=new Set(body.wallet.owned);
    }
    if(client.slot===from&&['pose','noise','effect','smoke','doubles','network','illusions'].includes(kind)) continue;
    if(kind==='noise'){
      const listener=room.histories[client.slot].at(-1);
      const now=Date.now();
      if(!listener||now-listener.at>700) continue;
      const boost=client.hearingUntil>now?byId.hearing.hearingMultiplier:1;
      const heard=soundPerception(listener,body,boost,regionalHeight);
      if(heard) send(client,{type:'noise',...heard});
      continue;
    }
    send(client,kind==='network'?{type:kind,device:body}:{type:kind,...body});
  }
}

function publish(room,kind,body,from=-1){forward({code:room.record.code,kind,body,from});}

const seat=slot=>slot===0?'host':'guest';
const fresh=(room,slot,now=Date.now())=>!!room[seat(slot)+'_link']&&now-Number(room[seat(slot)+'_seen'])<presenceMs;

function roomTitle(input){
  return (typeof input==='string'?input.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,36):'')||'Duel des Grands Pins';
}

function nickname(input){
  if(typeof input!=='string') return null;
  const cleaned=input.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu,'').replace(/\s+/gu,' ').trim();
  return [...cleaned].slice(0,20).join('').trim()||null;
}

async function newRoom(auth,msg){
  const record={code:codeForRoom(),host:auth,guest:null,seed:randomInt(0x100000000),starts:null,winner:null,flags:{},
    mode:Object.hasOwn(modes,msg.mode)?msg.mode:defaultMode,
    match:{wallets:[newWallet(),newWallet()],scores:[0,0],claims:{},respawnAt:0,telemetry:newTelemetry()},
    title:roomTitle(msg.title),is_public:msg.public===true,lobby_revision:0,
    host_name:null,guest_name:null,host_link:null,guest_link:null,host_seen:0,guest_seen:0,host_ready:false,guest_ready:false};
  return rooms.create(record);
}

function publicState(record){
  const now=Date.now(), seats=[fresh(record,0,now),fresh(record,1,now)];
  return {code:record.code,title:record.title,public:record.is_public,revision:record.lobby_revision,
    seed:Number(record.seed),starts:Number(record.starts)||null,joined:seats.every(Boolean),present:seats,
    mode:record.mode,initialHunter:initialHunter(record.seed),scores:record.match.scores,respawnAt:record.match.respawnAt,
    names:[record.host_name??'Joueur 1',record.guest_name??'Joueur 2'],
    ready:[seats[0]&&record.host_ready,seats[1]&&record.guest_ready],winner:record.winner,flags:record.flags};
}

function listing(record,now=Date.now()){
  const playing=record.starts!==null&&Number(record.starts)<=now;
  const players=Number(fresh(record,0,now))+Number(fresh(record,1,now));
  return {code:record.code,title:record.title,mode:record.mode,players,playing,joinable:!record.starts&&fresh(record,0,now)&&!fresh(record,1,now)&&record.winner===null};
}

function hall(){
  const now=Date.now();
  return rooms.list().filter(room=>room.is_public&&room.winner===null&&fresh(room,0,now))
    .sort((a,b)=>Number(!!a.starts)-Number(!!b.starts)||b.host_seen-a.host_seen).slice(0,20).map(row=>listing(row,now));
}

function resetCountdown(row,now){
  if(row.starts&&now<Number(row.starts)&&(!fresh(row,0,now)||!fresh(row,1,now)||!row.host_ready||!row.guest_ready)) row.starts=null;
}

async function lobbySignal(socket,ready){
  const {room,slot,link}=socket, side=seat(slot);
  const payments=[];
  const record=await updateRoom(room.record.code,row=>{
    if(row[side+'_link']!==link) return false;
    if(row.winner!==null) return true;
    const now=Date.now();
    row[side+'_seen']=now;
    if(row.starts&&now>=Number(row.starts)){
      payments.push(...territoryPayments(row,now));
      for(const registry of [room.networks,room.illusions]) for(const [id,entry] of registry) if(entry.expires<=now) registry.delete(id);
      const poses=room.histories.map(history=>history.at(-1)).map(pose=>pose&&now-pose.at<400?pose:null);
      observeDuel(row.match.telemetry,slot,poses,elapsed(row,now));
      row.match.resumePoses??=[null,null];
      if(poses[slot]) row.match.resumePoses[slot]=poses[slot];
    }
    // Once a countdown has finished, the round clock can no longer be changed.
    if(!row.starts||now<Number(row.starts)){
      if(typeof ready==='boolean') row[side+'_ready']=ready;
      if(!fresh(row,0,now)) row.host_ready=false;
      if(!fresh(row,1,now)) row.guest_ready=false;
      resetCountdown(row,now);
      if(!row.starts&&row.host_ready&&row.guest_ready&&fresh(row,0,now)&&fresh(row,1,now)) row.starts=now+launchDelay;
    }
    return true;
  });
  if(record){
    sendPayments(room,record,payments);
    const wallet=record.match.wallets[slot];
    if(wallet.revision>socket.walletRevision) sendWallet(socket,wallet);
    const total=record.match.scores.reduce((sum,score)=>sum+score,0);
    if(total>room.total) forward({code:record.code,kind:'score',from:-1,body:{total,scores:record.match.scores,
      at:record.match.respawnAt,winner:record.winner,slot:record.match.telemetry.captures.at(-1)?.slot}});
  }
  if(record&&(!record.starts||Date.now()<Number(record.starts))) publish(room,'state',publicState(record));
}

async function depart(socket){
  const {room,slot,link}=socket, side=seat(slot);
  const record=await updateRoom(room.record.code,row=>{
    if(row[side+'_link']!==link) return false;
    row[side+'_link']=null;
    row[side+'_seen']=0;
    row[side+'_ready']=false;
    resetCountdown(row,Date.now());
    return true;
  });
  if(record){
    publish(room,'state',publicState(record));
    publish(room,'peer-left',{slot});
  }
}

function send(socket,data){
  if(socket.readyState===1) socket.send(JSON.stringify(data));
}

function error(socket,code){
  send(socket,{type:'error',code});
}

async function enter(socket,msg){
  if(socket.room||socket.joining) return;
  socket.joining=true;
  try{
    if(socket.readyState!==1) return;
    if(msg.version!==lobbyVersion){error(socket,'reload');return;}
    const token=typeof msg.token==='string'&&/^[\w-]{32}$/.test(msg.token)?msg.token:identity();
    const auth=digest(token), link=identity();
    const code=typeof msg.code==='string'?msg.code.toUpperCase():'';
    const target=msg.action==='create'?await newRoom(auth,msg):roomCode.test(code)?await getRoom(code):null;
    if(!target){error(socket,'missing');return;}
    let slot=-1;
    const record=await updateRoom(target.code,row=>{
      slot=row.host===auth?0:row.guest===auth?1:-1;
      const now=Date.now();
      if(slot<0&&msg.action==='join'&&row.winner===null&&!row.starts&&fresh(row,0,now)&&!fresh(row,1,now)){
        row.guest=auth;row.guest_name=null;slot=1;
      }
      if(slot<0) return false;
      const side=seat(slot);
      if(!row[side+'_name']) row[side+'_name']=nickname(msg.nickname)??'Joueur '+(slot+1);
      if(!row.starts||now<Number(row.starts)) row[side+'_ready']=false;
      row[side+'_link']=link;row[side+'_seen']=now;
      resetCountdown(row,now);
      return true;
    });
    if(!record){error(socket,msg.action==='resume'?'expired':'full');return;}
    let room=live.get(record.code);
    const total=record.match.scores.reduce((a,b)=>a+b,0);
    if(!room){
      const fixed=fixedLoot(Number(record.seed)).filter(item=>item.authored||eligibleGround(item.x,item.z));
      room={record,sockets:new Set(),histories:[[],[]],decoys:[[],[]],smokes:[],travels:new Map(),flagAttempts:new Map(),loot:new Set(),total,
        respawnAt:record.match.respawnAt,networks:new Map(),illusions:new Map(),fixed:new Map(fixed.map(item=>[item.id,item]))};
      live.set(record.code,room);
    }else if(total>room.total){
      room.total=total;room.respawnAt=record.match.respawnAt;room.histories=[[],[]];
    }
    for(const previous of room.sockets) if(previous.slot===slot){room.sockets.delete(previous);previous.close(4001);}
    const state=publicState(record);
    room.record={...record,...state};
    Object.assign(socket,{room,slot,link,lastPresence:Date.now(),lastPresenceAction:0,lastNoise:0,lastCast:new Map(),lastPose:0,lastTry:0,lastWarp:new Map(),respawnTotal:room.total,warp:1+room.total*1000,lastEconomyAction:0,walletRevision:record.match.wallets[slot].revision,owned:new Set(record.match.wallets[slot].owned),lastNetwork:-Infinity,lastDoubleReport:0});
    if(socket.readyState!==1){await depart(socket);return;}
    room.sockets.add(socket);
    log('duel-join',{room:record.code,slot,action:msg.action});
    const storedWorld=worldState(record.match);
    const now=Date.now();
    room.networks=new Map(Object.values(storedWorld.networks).filter(entry=>entry.expires>now).map(entry=>[entry.id,entry]));
    room.illusions=new Map(Object.values(storedWorld.illusions).filter(entry=>entry.expires>now).map(entry=>[entry.id,entry]));
    socket.lastCast=new Map(Object.entries(storedWorld.casts[slot]));
    socket.lastNetwork=storedWorld.casts[slot].installation??-Infinity;
    socket.hearingUntil=Number(record.starts)+((record.match.telemetry.players[slot].lastUses.hearing??-Infinity)+byId.hearing.duration)*1000;
    const saved=record.match.telemetry.players[slot].position;
    const previous=room.histories[slot].at(-1);
    socket.savedPose=record.match.resumePoses?.[slot]??(saved&&{x:saved[0],z:saved[1],yaw:saved[2]});
    if(previous) socket.warp=previous.warp;
    const claimed=Object.keys(record.match.claims);
    for(const id of claimed) room.loot.add(id);
    send(socket,{type:'ready',...state,token,slot,now:Date.now(),loot:claimed,networks:[...room.networks.values()],
      illusions:[...room.illusions.values()],lastUses:record.match.telemetry.players[slot].lastUses,wallet:walletView(record.match.wallets[slot]),own:previous??socket.savedPose,recovered:!previous&&!!socket.savedPose,
      travels:[...room.travels.values()]});
    publish(room,'state',state);
  }finally{socket.joining=false;}
}

function validPose(socket,input,now){
  if(now-socket.lastPose<32||!Array.isArray(input)||input.length<6||input.length>7) return null;
  const [x,y,z,yaw,speed,flags,pitch=0]=input;
  if(!input.every(Number.isFinite)||Math.max(Math.abs(x),Math.abs(z))>worldLimit+.01||y< -75||y>550||!Number.isInteger(flags)||flags<0||flags>63) return null;
  const previous=socket.room.histories[socket.slot].at(-1);
  const total=socket.room.total, spawn=respawnPoint(socket.slot,total);
  if(!previous&&Math.hypot(x-spawn.x,z-spawn.z)>18&&(!socket.savedPose||socket.respawnTotal!==total||gap({x,z},socket.savedPose)>50)) return null;
  if(socket.respawnTotal!==total){
    socket.respawnTotal=total;
    socket.warp=1+total*1000;
    socket.permit=null;
  }
  if(previous){
    const delta=Math.max(0,now-previous.at);
    const distance=Math.hypot(previous.x-x,previous.z-z);
    const vertical=Math.abs(previous.y-y);
    if(distance>2.0+Math.min(delta,3600)*.061||vertical>2.8+Math.min(delta,1800)*.10){
      if(!socket.permit||socket.permit.until<now||distance>socket.permit.range) return null;
      socket.warp++;socket.permit=null;
    }
  }
  socket.lastPose=now;
  return {x,y,z,yaw:Math.atan2(Math.sin(yaw),Math.cos(yaw)),pitch:Math.max(-1.57,Math.min(1.57,pitch)),speed:Math.max(0,Math.min(70,speed)),at:now,warp:socket.warp,
    crawling:!!(flags&1),hidden:!!(flags&2),disguised:!!(flags&4),grounded:!!(flags&8),flying:!!(flags&16),crouching:!!(flags&32)};
}

const elapsed=(row,now)=>Math.max(0,(now-Number(row.starts))/1000);
const playing=(row,socket,now)=>row.winner===null&&row.starts&&now>=Number(row.starts)&&row[seat(socket.slot)+'_link']===socket.link;

function captureInSmoke(room,attacker,target,now){
  return room.smokes.some(cloud=>cloud.end>now&&[0,.5,1].some(t=>{
    const x=attacker.x+(target.x-attacker.x)*t,z=attacker.z+(target.z-attacker.z)*t;
    const y=attacker.y+(target.y-attacker.y)*t+1;
    return gap({x,z},cloud)<byId.smoke.radius&&y<regionalHeight(x,z)+17;
  }));
}

function finishTravel(room,slot,status,at){
  const travel=room.travels.get(slot);
  if(!travel) return;
  room.travels.delete(slot);
  publish(room,'travel',{...travel,status,at});
}

function relayAvailable(room,slot,from,to){
  return reachableTerritories(from,id=>room.record.flags[id]?.owner===slot).has(to);
}

function travelDanger(room,slot,position,now){
  const enemy=room.histories[1-slot].at(-1);
  if(!enemy||enemy.hidden||enemy.disguised||now-enemy.at>=650||gap(enemy,position)>=territoryTuning.transportDanger||
    Math.abs(enemy.y-position.y)>captureTuning.vertical||
    duelRole(1-slot,now,room.record.starts,initialHunter(room.record.seed))!=='sat') return false;
  return captureWorld.clear({...enemy,y:enemy.y+1.4},{...position,y:position.y+1.1})&&!captureInSmoke(room,enemy,position,now);
}

function requestTravel(socket,msg,position,now){
  const {room,slot}=socket;
  const from=Object.hasOwn(sitesById,msg.from)?sitesById[msg.from]:null,to=Object.hasOwn(sitesById,msg.to)?sitesById[msg.to]:null;
  if(!from||!to||from===to||room.travels.has(slot)||room.flagAttempts.has(slot)||!position.grounded||
    !relayAvailable(room,slot,from.id,to.id)||travelDanger(room,slot,position,now)){
    send(socket,{type:'travel-denied'});return;
  }
  const at=relayAnchor(from);
  if(gap(at,position)>territoryTuning.relayReach+1||Math.abs(at.y-position.y)>4){
    send(socket,{type:'travel-denied'});return;
  }
  const travel={...relayFlight(at,relayAnchor(to),now),slot,origin:from.id,destination:to.id,status:'preparing'};
  room.travels.set(slot,travel);
  publish(room,'travel',travel);
}

function advanceTravel(room,slot,travel,now){
  const player=[...room.sockets].find(socket=>socket.slot===slot);
  const current=room.histories[slot].at(-1);
  const connected=relayAvailable(room,slot,travel.origin,travel.destination);
  if(travel.status==='preparing'){
    if(!player||!current||now-current.at>850||gap(current,travel.from)>territoryTuning.relayReach+1||
      !connected||travelDanger(room,slot,current,now)){
      finishTravel(room,slot,'cancelled');return;
    }
    if(now<travel.depart) return;
    travel.status='flying';
    publish(room,'travel',travel);
  }
  if(now<travel.arrive) return;
  const ground=connected?travel.to:travel.from;
  const at={...ground,y:collisionHeight(ground.x,ground.z),at:now,warp:(current?.warp??1)+1,grounded:true,speed:0};
  if(player){player.warp=at.warp;player.savedPose=at;}
  publish(room,'pose',at,slot);
  rooms.update(room.record.code,row=>{
    row.match.resumePoses??=[null,null];
    row.match.resumePoses[slot]=at;
    return true;
  });
  finishTravel(room,slot,connected?'landed':'returned',at);
}

function updateTracking(socket,position,now){
  if(now-(socket.lastTracking??-Infinity)<430) return;
  socket.lastTracking=now;
  const {room,slot}=socket;
  const opponent=room.histories[1-slot].at(-1);
  const enemy=opponent&&now-opponent.at<1700&&room.travels.get(1-slot)?.status!=='flying'?opponent:null;
  const other=[...room.sockets].find(peer=>peer.slot!==slot);
  const jammed=other?.transient?.jam>now&&enemy&&gap(position,enemy)<byId.jam.radius;
  const candidates=[['player',enemy],...room.decoys[1-slot].filter(entry=>entry.activeUntil>now)
    .map(entry=>[entry.id,entry])];
  const previous=socket.trackSamples??new Map();
  const shift=Math.sin(room.record.seed+slot+Math.floor(now/1400))*.23;
  const samples=new Map(candidates.map(([id,target])=>[id,huntContact(position,target,now/1000,previous.get(id),jammed,
    shift)]).filter(([,contact])=>contact?.until>now/1000));
  for(const [id,contact] of previous) if(!candidates.some(([key])=>key===id)&&contact.until>now/1000) samples.set(id,contact);
  socket.trackSamples=samples;
  const contacts=withoutProximityBearing([...samples.values()],now/1000).sort((a,b)=>(a.bearing??0)-(b.bearing??0)).map(({at,until,...mark})=>
    ({...mark,age:now/1000-at,life:until-now/1000}));
  send(socket,{type:'tracking',contacts});
  const reciprocal=other?.transient?.reciprocal>now||socket.transient?.reciprocal>now;
  if(enemy&&reciprocal&&!jammed&&now-(socket.lastReciprocal??-Infinity)>=1900&&gap(position,enemy)<=byId.reciprocal.range){
    socket.lastReciprocal=now;
    const marks=candidates.map(([,candidate])=>candidate).filter(candidate=>candidate&&!candidate.hidden&&!candidate.crawling)
      .map(candidate=>radarArea(position,candidate)).sort((a,b)=>a.x-b.x||a.z-b.z);
    send(socket,{type:'tracking-intel',kind:'reciprocal-fix',marks});
  }
}

function territoryPayments(row,now){
  return row.match.wallets.flatMap((wallet,slot)=>{
    const owns=id=>row.flags[id]?.owner===slot;
    const count=Object.keys(row.flags).filter(owns).length;
    return settleHoldings(wallet,now-Number(row.starts),count,connectionCount(owns),owns,Number(row.seed)).map(receipt=>({slot,...receipt}));
  });
}

function sendPayments(room,row,payments){
  for(const {slot,...receipt} of payments){
    publish(room,'economy',{wallet:walletView(row.match.wallets[slot]),receipt:{type:'territory',...receipt}},slot);
  }
}

async function lootClaim(socket,msg,position,now){
  const {room,slot}=socket;
  const denied=reason=>send(socket,{type:'loot-denied',id:msg.id,reason});
  const loot=findLoot(Number(room.record.seed),msg.id,room.fixed);
  if(room.loot.has(msg.id)) return denied('taken');
  if(!loot||loot.kind==='chest'&&!Number.isInteger(msg.choice)) return denied('invalid');
  if(Math.hypot(loot.x-position.x,loot.z-position.z)>3.55) return denied('range');
  const reward=loot.rewards?.[msg.choice];
  if(loot.kind==='chest'&&!reward) return denied('invalid');
  const payments=[];
  let conflict=false;
  const row=await updateRoom(room.record.code,record=>{
    if(!playing(record,socket,now)) return false;
    if(Object.hasOwn(record.match.claims,msg.id)){conflict=true;return false;}
    payments.push(...territoryPayments(record,now));
    const wallet=record.match.wallets[slot];
    record.match.claims[msg.id]=slot;
    if(reward) chooseReward(wallet,reward);
    else gather(wallet,loot.value);
    recordDecision(record.match.telemetry,slot,reward?'coffre':'pickup',elapsed(record,now));
    return true;
  });
  if(!row) return denied(conflict?'taken':'sync');
  sendPayments(room,row,payments);
  const receipt=reward?{type:'reward',spec:reward}:{type:'coin',value:loot.value};
  publish(room,'economy',{wallet:walletView(row.match.wallets[slot]),receipt},slot);
  publish(room,'loot-taken',{id:msg.id,owner:slot});
  if(loot.kind==='coin'&&!position.hidden){
    const kind='collect-'+coinTier(loot.value);
    publish(room,'noise',{x:loot.x,y:position.y,z:loot.z,kind,range:soundRange(kind),duration:2.6},slot);
  }
}

function sendWallet(socket,wallet){
  socket.walletRevision=wallet.revision;
  socket.owned=new Set(wallet.owned);
  send(socket,{type:'wallet-sync',wallet:walletView(wallet)});
}

function walletDenied(socket,msg,reason){
  send(socket,{type:'wallet-denied',id:msg.id,request:msg.request,reason});
}

async function manageWallet(socket,msg,now){
  const {room,slot}=socket;
  if(now-socket.lastEconomyAction<150) return walletDenied(socket,msg,'busy');
  socket.lastEconomyAction=now;
  let receipt, denied;
  const payments=[];
  const row=await updateRoom(room.record.code,record=>{
    if(!playing(record,socket,now)) return false;
    payments.push(...territoryPayments(record,now));
    const wallet=record.match.wallets[slot];
    if(msg.type==='buy'){
      const id=typeof msg.id==='string'&&Object.hasOwn(byId,msg.id)?msg.id:null;
      const item=id&&byId[id];
      if(!item||item.requires&&!wallet.owned.includes(item.requires)) denied='locked';
      else if(wallet.owned.includes(id)) denied='owned';
      else if(wallet.gold<quote(wallet,id,msg.fragments!==false).cost) denied='funds';
      else receipt={type:'purchase',id,...acquire(wallet,id,elapsed(record,now),msg.fragments!==false)};
    }else{
      const gold=exchangeFragments(wallet);
      if(gold) receipt={type:'coin',value:gold};
      else denied='empty';
    }
    if(receipt) recordDecision(record.match.telemetry,slot,msg.type==='buy'?'achat':'conversion',elapsed(record,now));
    return true;
  });
  if(!row) return walletDenied(socket,msg,'waiting');
  sendPayments(room,row,payments);
  const wallet=row.match.wallets[slot];
  if(!receipt){
    sendWallet(socket,wallet);
    return walletDenied(socket,msg,denied);
  }
  publish(room,'economy',{wallet:walletView(wallet),receipt,request:msg.request},slot);
}

function correctRejectedPose(socket,now){
  if(!socket.rejectedSince){socket.rejectedSince=now;return;}
  if(now-socket.rejectedSince<700||now-(socket.lastCorrection??-Infinity)<1800) return;
  const {room,slot}=socket;
  const previous=room.histories[slot].at(-1);
  if(previous&&now-previous.at<700) return;
  const saved=socket.respawnTotal===room.total?socket.savedPose:null;
  const anchor=previous??saved??respawnPoint(slot,room.total);
  socket.lastCorrection=now;
  connections.corrections++;
  log('duel-position-correction',{room:room.record.code,slot,age:previous?now-previous.at:null});
  send(socket,{type:'pose-resync',position:{x:anchor.x,z:anchor.z}});
}

async function attemptCapture(socket,seen,now){
  const {room,slot}=socket;
  if(now-socket.lastTry<475) return;
  socket.lastTry=now;
  const reject=()=>error(socket,'capture');
  if(room.travels.get(1-slot)?.status==='flying'||room.travels.get(slot)?.status==='flying') return reject();
  if(now-room.respawnAt<respawnProtectionMs||duelRole(slot,now,room.record.starts,initialHunter(room.record.seed))!=='sat') return reject();
  const actual=room.histories[slot].at(-1), other=room.histories[1-slot].at(-1);
  const allowance=Math.min(285,Math.max(190,90+(socket.rtt??0)*.65+(socket.jitter??0)*2));
  if(!actual||!other||now-actual.at>Math.max(350,allowance+75)||now-other.at>Math.max(450,allowance+110)) return reject();
  const rewind=Math.max(now-allowance,Math.min(other.at,Number.isFinite(seen)?seen:now));
  const target=poseAt(room.histories[1-slot],rewind);
  if(!captureCheck(actual,target,collisionHeight,captureWorld.clear)||captureInSmoke(room,actual,target,now)) return reject();
  if(gap(actual,other)>captureTuning.reach+captureTuning.latencyMargin) return reject();
  const payments=[];
  const row=await updateRoom(room.record.code,record=>{
    if(!playing(record,socket,now)||now-record.match.respawnAt<respawnProtectionMs) return false;
    payments.push(...territoryPayments(record,now));
    const match=record.match;
    match.scores[slot]++;
    recordCapture(match.telemetry,slot,match.wallets[slot],elapsed(record,now));
    match.respawnAt=now;
    match.resumePoses=[null,null];
    for(const stats of match.telemetry.players) stats.position=null;
    if(match.scores[slot]>=modes[record.mode].captures){
      record.winner=slot;
      match.telemetry.endedAt=now;
    }
    return true;
  });
  if(!row) return;
  sendPayments(room,row,payments);
  publish(room,'score',{winner:row.winner,slot,scores:row.match.scores,
    total:row.match.scores.reduce((a,b)=>a+b,0),at:now});
}

function flagStatus(room,pending,status='active'){
  const owner=[...room.sockets].find(peer=>peer.slot===pending.owner);
  if(pending.alerted&&owner) send(owner,{type:'flag-alert',id:pending.id,status,progress:pending.progress/pending.duration});
}

function cancelFlag(room,slot){
  const pending=room.flagAttempts.get(slot);
  if(!pending) return;
  room.flagAttempts.delete(slot);
  flagStatus(room,pending,'cancelled');
  const player=[...room.sockets].find(peer=>peer.slot===slot);
  if(player) send(player,{type:'flag-stop',id:pending.id});
}

async function captureFlag(socket,id,now){
  const {room,slot}=socket;
  const actual=room.histories[slot].at(-1);
  const pending=room.flagAttempts.get(slot);
  if(!pending||pending.id!==id||pending.contested||pending.progress<pending.duration||!actual||now-actual.at>650) return;
  room.flagAttempts.delete(slot);
  let flag;
  const payments=[];
  const record=await updateRoom(room.record.code,row=>{
    if(!playing(row,socket,now)) return false;
    const prior=row.flags[id];
    if(prior?.owner!==pending.owner||prior?.owner===slot) return false;
    payments.push(...territoryPayments(row,now));
    flag={id,owner:slot,revision:(prior?.revision??0)+1,at:now};
    row.flags[id]=flag;
    recordDecision(row.match.telemetry,slot,prior?'drapeau repris':'drapeau pris',elapsed(row,now));
    return true;
  });
  if(record){sendPayments(room,record,payments);publish(room,'flag',flag);flagStatus(room,pending,'captured');}
}

function advanceFlag(socket,position,now){
  const {room,slot}=socket,pending=room.flagAttempts.get(slot);
  if(!pending) return;
  if(gap(position,pending)>flagReach+1||Math.abs(position.y-pending.y)>2.4||pending.owner!==room.record.flags[pending.id]?.owner){
    cancelFlag(room,slot);return;
  }
  const other=room.histories[1-slot].at(-1);
  const contested=!!other&&now-other.at<500&&gap(pending,other)<5&&Math.abs(other.y-pending.y)<2.4;
  if(!contested) pending.progress+=Math.max(0,now-pending.last);
  pending.last=now;pending.contested=contested;
  if(!pending.alerted&&pending.progress>=territoryTuning.alertSeconds*1000&&pending.owner!==undefined) pending.alerted=true;
  if(now-pending.lastReport>=250){
    pending.lastReport=now;
    send(socket,{type:'flag-progress',id:pending.id,progress:Math.min(1,pending.progress/pending.duration),contested});
    flagStatus(room,pending);
  }
  if(pending.progress>=pending.duration&&!contested) captureFlag(socket,pending.id,now).catch(error=>log('duel-flag-error',{cause:error.code??error.name}));
}

async function updateWorld(socket,now,change){
  return updateRoom(socket.room.record.code,row=>{
    if(!playing(row,socket,now)) return false;
    const state=worldState(row.match);
    for(const entries of [state.networks,state.illusions]){
      for(const [id,entry] of Object.entries(entries)) if(entry.expires<=now) delete entries[id];
    }
    return change(state,row);
  });
}

async function worldAction(socket,msg,position,now){
  const {room,slot,owned}=socket;
  const item=typeof msg.kind==='string'&&Object.hasOwn(byId,msg.kind)?byId[msg.kind]:null;
  if(msg.type==='doubles'){
    if(now-socket.lastDoubleReport<160||!owned.has('ghost')&&!owned.has('double')||!Array.isArray(msg.items)||msg.items.length>4) return;
    socket.lastDoubleReport=now;
    const items=msg.items.filter(entry=>Array.isArray(entry)&&entry.length===6&&entry.every(Number.isFinite)&&
      Number.isInteger(entry[0])&&spot(entry.slice(1,4))&&gap(position,point(entry.slice(1,4)))<600);
    room.decoys[slot]=items.map(([id,x,y,z])=>({id,x,y,z,activeUntil:now+1050}));
    publish(room,'doubles',{items},slot);
    return;
  }
  if(msg.type==='network'){
    if(!item?.placement||!owned.has(item.id)||!spot(msg.at)||!/^network-\d{1,5}$/.test(msg.id)||
      gap(position,point(msg.at))>item.range+4) return;
    const body={id:slot+'-'+msg.id,owner:slot,...point(msg.at),type:item.id,
      armedAt:now+(item.delay??.45)*1000,expires:now+item.duration*1000};
    if(item.id==='banish'){
      if(!spot(msg.destination)||gap(body,point(msg.destination))>item.destinationRange) return;
      body.destination=point(msg.destination);
    }
    const row=await updateWorld(socket,now,state=>{
      const casts=state.casts[slot];
      if(now-(casts.installation??-Infinity)<29_000||now-(casts[item.id]??-Infinity)<(item.cooldown-1)*1000||
        Object.hasOwn(state.networks,body.id)) return false;
      const existing=Object.values(state.networks).filter(entry=>entry.owner===slot);
      if(existing.length>=5||!allowsFlagDefense(item,body,existing)) return false;
      casts.installation=casts[item.id]=now;
      state.networks[body.id]=body;
      return true;
    });
    if(row) publish(room,'network',body,slot);
    return;
  }
  if(msg.type==='illusions'){
    if(!['falseChest','mimic'].includes(item?.id)||!owned.has(item.id)||!Array.isArray(msg.items)||msg.items.length>(item.count??1)) return;
    const types=item.id==='falseChest'?['falseChest']:['scenery-copy','device-copy','chest-copy'];
    const items=msg.items.flatMap(entry=>{
      if(!entry||!spot(entry.at)||!types.includes(entry.kind)||!/^illusion-\d{1,5}$/.test(entry.id)||
        gap(position,point(entry.at))>item.range+(item.radius??0)+4) return [];
      return [{id:slot+'-'+entry.id,owner:slot,...point(entry.at),kind:entry.kind,expires:now+item.duration*1000}];
    });
    if(!items.length) return;
    const row=await updateWorld(socket,now,state=>{
      const casts=state.casts[slot];
      if(now-(casts[item.id]??-Infinity)<(item.cooldown-1)*1000||
        item.limit&&Object.values(state.illusions).filter(entry=>entry.owner===slot&&entry.kind===item.id).length>=item.limit||
        items.some(entry=>Object.hasOwn(state.illusions,entry.id))) return false;
      casts[item.id]=now;
      for(const entry of items) state.illusions[entry.id]=entry;
      return true;
    });
    if(row) publish(room,'illusions',{items},slot);
    return;
  }
  if(msg.type==='illusion-inspect'){
    if(typeof msg.id!=='string') return;
    let illusion;
    const row=await updateWorld(socket,now,state=>{
      illusion=Object.hasOwn(state.illusions,msg.id)?state.illusions[msg.id]:null;
      if(!illusion||illusion.owner===slot||gap(illusion,position)>3||Math.abs(illusion.y-position.y)>2) return false;
      delete state.illusions[msg.id];
      return true;
    });
    if(row) publish(room,'illusion-inspected',{id:illusion.id,owner:illusion.owner,kind:illusion.kind,x:position.x,z:position.z},slot);
    return;
  }
  if(msg.type!=='network-state'||typeof msg.id!=='string') return;
  const id=msg.id.startsWith('network-')?slot+'-'+msg.id:msg.id;
  let mode=msg.mode, armedAt=now, moved;
  if(!['remove','pause','time','cycle','activate','divert','sabotage'].includes(mode)) return;
  const row=await updateWorld(socket,now,(state,row)=>{
    const entry=Object.hasOwn(state.networks,id)?state.networks[id]:null;
    if(!entry) return false;
    if(entry.owner!==slot){
      const casts=state.casts[slot];
      if(!['sabotage','divert'].includes(mode)||!owned.has('saboteur')||now-(casts.sabotage??-Infinity)<1000||
        gap(entry,position)>byId.saboteur.range+2) return false;
      if(mode==='divert'){
        const replacement=slot+'-'+msg.replacement;
        if(!/^network-\d{1,5}$/.test(msg.replacement)||Object.hasOwn(state.networks,replacement)||
          Object.values(state.networks).filter(network=>network.owner===slot).length>=5||
          !allowsFlagDefense(byId[entry.type],entry,Object.values(state.networks).filter(network=>network.owner===slot))) return false;
        moved={...entry,id:replacement,owner:slot,disabled:false,armedAt:now+450};
        state.networks[replacement]=moved;
      }
      casts.sabotage=now;
      mode='remove';
    }else if(mode==='sabotage'||mode==='divert') return false;
    armedAt=mode==='cycle'?Number(row.starts)+(Math.floor((now-row.starts)/roundMs)+1)*roundMs:
      mode==='time'?now+Math.max(1,Math.min(180,Number(msg.delay)||1))*1000:now;
    if(mode==='remove') delete state.networks[id];
    else Object.assign(entry,{disabled:mode==='pause',armedAt});
    return true;
  });
  if(!row) return;
  publish(room,'network-state',{id,mode,armedAt},slot);
  if(moved) publish(room,'network',moved,slot);
}

async function impact(socket,msg,position,now){
  const {room,slot,owned}=socket, enemy=room.histories[1-slot].at(-1);
  if(!enemy||now-enemy.at>330||typeof msg.kind!=='string') return;
  const {kind}=msg, last=socket.lastCast.get('effect-'+kind)??-Infinity;
  let data=position;
  if(Object.hasOwn(impacts,kind)){
    const item=impacts[kind], distance=gap(position,enemy);
    if(!owned.has(kind)||now-last<(item.cooldown-1)*1000||distance>(item.radius??item.range)+2) return;
    if(kind==='flash'){
      const dot=(-Math.sin(position.yaw)*(enemy.x-position.x)-Math.cos(position.yaw)*(enemy.z-position.z))/Math.max(.1,distance);
      if(dot<Math.cos(item.angle/2)) return;
    }
    data={...position,strength:1-distance/(item.range??item.radius)};
  }else if(kind==='jam'||kind==='reciprocal'){
    if(!owned.has(kind)||now-last<350||gap(position,enemy)>(byId[kind].radius??byId[kind].range)) return;
    const active=socket.transient?.[kind];
    if(!active||active<now) return;
    if(kind==='reciprocal') return;
  }else if(['slow','net','antiAir','dome','banish'].includes(kind)){
    const entry=room.networks.get(slot+'-'+msg.id), item=byId[kind];
    const stamp='effect-'+msg.id;
    if(!entry||entry.type!==kind||entry.disabled||entry.expires<=now||entry.armedAt>now||
      gap(entry,enemy)>item.radius+2||enemy.y-entry.y> (item.height??9)||entry.y-enemy.y>12||
      now-(socket.lastCast.get(stamp)??-Infinity)<230) return;
    socket.lastCast.set(stamp,now);
    data=kind==='banish'?entry.destination:entry;
    if(kind==='net'||kind==='banish'){
      const row=await updateWorld(socket,now,state=>{
        const active=state.networks[entry.id];
        if(!active||active.disabled||active.armedAt>now) return false;
        delete state.networks[entry.id];
        return true;
      });
      if(!row) return;
      publish(room,'network-state',{id:entry.id,mode:'remove',armedAt:now},slot);
    }
  }else return;
  socket.lastCast.set('effect-'+kind,now);
  publish(room,'effect',{kind,data:{x:data.x,y:data.y,z:data.z,strength:data.strength}},slot);
}

async function message(socket,msg){
  if(draining||!msg||typeof msg.type!=='string') return;
  if(msg.type==='hello') return enter(socket,msg);
  const now=Date.now();
  const {room,slot}=socket;
  if(msg.type==='ping'){
    send(socket,{type:'pong',echo:msg.echo,now,checkpoint:rooms.status().available===false?rooms.status().queued:0});
    if(room&&now-socket.lastPresence>3200){socket.lastPresence=now;await lobbySignal(socket);}
    return;
  }
  if(msg.type==='lobby-ready'&&room&&typeof msg.value==='boolean'&&now-socket.lastPresenceAction>300){
    socket.lastPresenceAction=now;return lobbySignal(socket,msg.value);
  }
  if(msg.type==='duel-report'&&room){
    const row=await getRoom(room.record.code);
    if(row?.[seat(slot)+'_link']===socket.link&&row.starts) send(socket,{type:'duel-report',report:reportDuel(row,slot,now)});
    return;
  }
  if(msg.type==='wallet-sync'&&room){
    if(now-(socket.lastWalletSync??-Infinity)<800) return;
    socket.lastWalletSync=now;
    const row=await getRoom(room.record.code);
    if(row?.[seat(slot)+'_link']===socket.link) sendWallet(socket,row.match.wallets[slot]);
    return;
  }
  if(!room||!room.record.starts||now<room.record.starts||room.record.winner!==null){
    if(msg.type==='buy'||msg.type==='exchange') walletDenied(socket,msg,'waiting');
    if(msg.type==='loot') send(socket,{type:'loot-denied',id:msg.id,reason:'sync'});
    return;
  }
  if(msg.type==='pose'){
    if(room.travels.get(slot)?.status==='flying') return;
    const pose=validPose(socket,msg.pose,now);
    if(pose){
      socket.rejectedSince=null;
      publish(room,'pose',pose,slot);
      updateTracking(socket,pose,now);
      advanceFlag(socket,pose,now);
    }else if(now-socket.lastPose>=32){connections.rejectedPoses++;correctRejectedPose(socket,now);}
    return;
  }
  if(msg.type==='buy'||msg.type==='exchange') return manageWallet(socket,msg,now);
  if(room.travels.get(slot)?.status==='flying') return;
  const position=room.histories[slot].at(-1);
  if(!position||now-position.at>650){
    if(msg.type==='loot') send(socket,{type:'loot-denied',id:msg.id,reason:'sync'});
    return;
  }
  if(msg.type==='capture') return attemptCapture(socket,msg.seen,now);
  if(msg.type==='travel-start') return requestTravel(socket,msg,position,now);
  if(msg.type==='loot') return lootClaim(socket,msg,position,now);
  if(msg.type==='use'&&typeof msg.id==='string'&&Object.hasOwn(byId,msg.id)&&socket.owned.has(msg.id)){
    const row=await updateRoom(room.record.code,entry=>playing(entry,socket,now)&&
      recordUse(entry.match.telemetry,slot,byId[msg.id],elapsed(entry,now)));
    if(row&&msg.id==='hearing') socket.hearingUntil=now+byId.hearing.duration*1000;
    if(row&&['jam','reciprocal'].includes(msg.id)){
      socket.transient??={};
      socket.transient[msg.id]=now+byId[msg.id].duration*1000;
    }
    return;
  }
  if(['doubles','network','network-state','illusions','illusion-inspect'].includes(msg.type)) return worldAction(socket,msg,position,now);
  if(msg.type==='smoke'&&socket.owned.has('smoke')&&spot(msg.at)){
    const [x,y,z]=msg.at, last=socket.lastCast.get('smoke')??-Infinity;
    if(now-last<(byId.smoke.cooldown-.5)*1000||Math.hypot(x-position.x,z-position.z)>325||Math.max(Math.abs(x),Math.abs(z))>worldLimit) return;
    socket.lastCast.set('smoke',now);
    room.smokes=room.smokes.filter(cloud=>cloud.end>now);
    room.smokes.push({x,y,z,end:now+byId.smoke.duration*1000});
    publish(room,'smoke',{x,y,z},slot);return;
  }
  if(msg.type==='flag-start'&&typeof msg.id==='string'){
    const site=Object.hasOwn(sitesById,msg.id)?sitesById[msg.id]:null,owner=room.record.flags[msg.id]?.owner;
    const at=site&&flagAnchor(site);
    if(!at||owner===slot||room.flagAttempts.has(slot)||gap(at,position)>flagReach+.6||Math.abs(at.y-position.y)>2.1||
      !captureWorld.clear({...position,y:position.y+1.5},{...at,y:at.y+1.4})){
      send(socket,{type:'flag-stop',id:msg.id});return;
    }
    room.flagAttempts.set(slot,{id:msg.id,owner,...at,last:now,lastReport:0,progress:0,duration:flagDuration(owner===undefined)*1000});
  }
  if(msg.type==='flag-stop') cancelFlag(room,slot);
  if(msg.type==='flag'&&typeof msg.id==='string') return captureFlag(socket,msg.id,now);
  if(msg.type==='warp'&&Object.hasOwn(warpRange,msg.reason)){
    const [range,cooldown]=warpRange[msg.reason], last=socket.lastWarp.get(msg.reason)??-Infinity;
    if(now-last>=cooldown){socket.permit={range,until:now+1500};socket.lastWarp.set(msg.reason,now);}
  }
  if(msg.type==='noise'&&now-socket.lastNoise>85&&soundKinds.has(msg.kind)){
    const kind=msg.kind, scripted=msg.scripted===true;
    const fake=msg.fake===true;
    if(scripted&&(!fake||!socket.owned.has('sound')||!Object.hasOwn(fakeNoises,kind)||
      now-(socket.lastScripted??-Infinity)<(byId.sound.cooldown-1)*1000)) return;
    if(fake&&!scripted&&(!['walk','sprint'].includes(kind)||!socket.owned.has('double')&&!socket.owned.has('ghost'))) return;
    if(!scripted&&soundFamily(kind)==='collect') return;
    if(!fake&&(position.hidden||position.crawling&&soundFamily(kind)==='step'||
      ['walk','sprint','turbo'].includes(kind)&&position.speed<soundTuning.quietSpeed)) return;
    const radius=scripted?worldLimit*3:fake?540:['flare','portal','explosion','substitution','blink','banish'].includes(kind)?1240:270;
    if(!spot(msg.at)||gap(point(msg.at),position)>radius) return;
    const range=soundRange(kind,Math.max(1,Math.min(kind==='flare'?2400:1200,Number(msg.range)||0)));
    socket.lastNoise=now;
    if(scripted) socket.lastScripted=now;
    const family=soundFamily(kind);
    const duration=family==='step'?1.8:family==='chest'?4:family==='collect'?2.6:2.1;
    const origin=point(msg.at), continuous=msg.continuous===true;
    publish(room,'noise',{...origin,range,kind,duration,continuous},slot);
    if(scripted&&family==='step'){
      const direction=Math.random()*Math.PI*2;
      for(let step=1;step<=2;step++){
        const timer=setTimeout(()=>{
          if(socket.readyState!==1||room.record.winner!==null) return;
          const distance=step*(kind==='sprint'?3.4:1.75);
          const x=origin.x+Math.cos(direction)*distance,z=origin.z+Math.sin(direction)*distance;
          if(Math.max(Math.abs(x),Math.abs(z))>worldLimit) return;
          publish(room,'noise',{x,y:regionalHeight(x,z),z,range,kind,duration,continuous},slot);
        },step*(kind==='sprint'?290:410));
        timer.unref?.();
      }
    }
  }
  if(msg.type==='effect') return impact(socket,msg,position,now);
}

const server=http.createServer(async (request,response)=>{
  response.setHeader('content-type','application/json; charset=utf-8');
  response.setHeader('Cache-Control','no-store');
  const origin=request.headers.origin;
  if(origin&&allowedOrigins.has(origin)){
    response.setHeader('Access-Control-Allow-Origin',origin);
    response.setHeader('Vary','Origin');
  }
  if(request.method!=='GET'){response.writeHead(405).end();return;}
  if(request.url==='/health'){
    response.writeHead(draining?503:200).end(JSON.stringify({ok:!draining,process:process.pid,boot,protocol:lobbyVersion,
      transport:'persistent-websocket',database:rooms.status(),connections}));
    return;
  }
  response.setHeader('cache-control','no-store');
  try{
    const query=new URL(request.url,'http://localhost').searchParams;
    if(query.has('hall')){response.end(JSON.stringify({rooms:await hall()}));return;}
    if(query.has('invite')){
      const code=query.get('invite').toUpperCase();
      const record=roomCode.test(code)?await getRoom(code):null;
      if(!record){response.writeHead(404).end(JSON.stringify({error:'missing'}));return;}
      response.end(JSON.stringify(listing(record)));return;
    }
    response.end(JSON.stringify({ok:true,transport:'websocket'}));
  }catch{
    response.writeHead(503).end(JSON.stringify({error:'service'}));
  }
});
const matchClock=setInterval(()=>{
  const now=Date.now();
  for(const room of live.values()){
    if(!room.sockets.size&&!room.travels.size||!room.record.starts||room.record.starts>now||room.record.winner!==null) continue;
    for(const [slot,travel] of room.travels) advanceTravel(room,slot,travel,now);
    for(const [slot,pending] of room.flagAttempts){
      if(now-(room.histories[slot].at(-1)?.at??0)>1300||now-pending.last>1300) cancelFlag(room,slot);
    }
    const tick=Math.floor((now-room.record.starts)/territoryTuning.tickMs);
    if(tick<1||tick<=room.holdingsTick) continue;
    room.holdingsTick=tick;
    let payments=[];
    const record=updateRoom(room.record.code,row=>{payments=territoryPayments(row,now);return true;});
    if(record) sendPayments(room,record,payments);
  }
},220);
matchClock.unref();
const ws=new WebSocketServer({noServer:true,maxPayload:1600,perMessageDeflate:false});
server.on('upgrade',(request,socket,head)=>{
  try{
    const url=new URL(request.headers.origin);
    if(draining||new URL(request.url,'http://duel.local').pathname!=='/api/duel'||
      (allowedOrigins.size?!allowedOrigins.has(url.origin):url.host!==request.headers.host)){socket.destroy();return;}
  }catch{socket.destroy();return;}
  ws.handleUpgrade(request,socket,head,connection=>ws.emit('connection',connection));
});
ws.on('connection',socket=>{
  connections.opened++;
  const openedAt=performance.now();
  let lastMessageAt=openedAt;
  let closeCause;
  socket.alive=true;
  const heartbeat=setInterval(()=>{
    if(socket.readyState!==1) return;
    if(performance.now()-lastMessageAt>24_000){
      connections.timeout++;
      closeCause='application-heartbeat-timeout';
      socket.close(4000,closeCause);
      return;
    }
    if(!socket.alive){
      connections.timeout++;
      closeCause='websocket-heartbeat-timeout';
      socket.terminate();
      return;
    }
    socket.alive=false;
    socket.ping(String(Date.now()));
  },12000);
  heartbeat.unref();
  socket.on('pong',payload=>{
    socket.alive=true;
    const sample=Date.now()-Number(payload.toString());
    if(!Number.isFinite(sample)||sample<0||sample>12000) return;
    socket.jitter=socket.rtt===undefined?0:(socket.jitter??0)*.8+Math.abs(sample-socket.rtt)*.2;
    socket.rtt=socket.rtt===undefined?sample:socket.rtt*.75+sample*.25;
  });
  const timeout=setTimeout(()=>{
    if(socket.room) return;
    closeCause='join-timeout';
    socket.close(1008,closeCause);
  },20_000);
  timeout.unref?.();
  let budget=0, window=Date.now();
  socket.on('error',error=>log('duel-socket-error',{room:socket.room?.record.code,slot:socket.slot,cause:error.code??error.name}));
  socket.on('message',buffer=>{
    const now=Date.now();
    if(now-window>=1000){window=now;budget=0;}
    if(++budget>85){
      closeCause='too-many-messages';
      socket.close(1008,closeCause);
      return;
    }
    let input;
    try{input=JSON.parse(buffer.toString());}catch{return;}
    lastMessageAt=performance.now();
    message(socket,input).catch(errorValue=>{
      const lookup=['connection','timeout','terminated','disconnect','network'].find(word=>errorValue.message?.toLowerCase().includes(word));
      console.error('Duel error',String(input?.type??'unknown').replace(/[^a-z-]/g,'').slice(0,32),errorValue.code??errorValue.name,lookup??'operation');
      if(input?.type==='buy'||input?.type==='exchange') walletDenied(socket,input,'service');
      else if(input?.type==='loot') send(socket,{type:'loot-denied',id:input.id,reason:'service'});
      else error(socket,'service');
    });
  });
  socket.on('close',code=>{
    clearInterval(heartbeat);clearTimeout(timeout);
    connections.closed++;
    const now=performance.now();
    log('duel-close',{room:socket.room?.record.code,slot:socket.slot,code,cause:closeCause,
      duration:Math.round(now-openedAt),lastMessageAge:Math.round(now-lastMessageAt),rtt:Math.round(socket.rtt??0),jitter:Math.round(socket.jitter??0)});
    const room=socket.room;
    if(!room||!room.sockets.delete(socket)) return;
    cancelFlag(room,socket.slot);
    if(!draining) depart(socket).catch(error=>log('duel-depart-error',{cause:error.code??error.name}));
    if(!room.sockets.size){
      const timeout=setTimeout(()=>{if(!room.sockets.size&&live.get(room.record.code)===room) live.delete(room.record.code);},35_000);
      timeout.unref?.();
    }
  });
});

export async function shutdown(){
  draining=true;
  clearInterval(matchClock);
  server.close();
  await rooms.close();
  for(const client of ws.clients) client.close(1012,'restart');
}

export default server;

