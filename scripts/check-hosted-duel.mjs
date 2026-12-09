import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { byId } from '../src/catalog.js';
import { duelSpawns, duelVersion, groupProtectionMs, poseIntervalMs, respawnPoint, roundMs } from '../src/duel-rules.js';
import { eligibleGround, fixedLoot, wildCell, wildLoot } from '../src/loot-layout.js';
import { regionalHeight } from '../src/regions.js';

const endpoint=new URL('/api/duel',process.env.DUEL_TEST_URL??'https://le-sat-et-la-chouris-duel.onrender.com');
const origin=process.env.DUEL_TEST_ORIGIN??'https://le-sat-et-la-chouris.vercel.app';
const seconds=Number(process.argv[2]??3600);
const transport=new URL(endpoint);
transport.protocol=endpoint.protocol==='https:'?'wss:':'ws:';
const sockets=[];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

async function connect(){
  const connection=new WebSocket(transport,{origin,handshakeTimeout:20_000});
  const events=[];
  const stats={poses:0,resync:0,pongs:0,close:null,peakGapMs:0,peakPingMs:0};
  let lastPoseAt=0, latestServerPose=0;
  sockets.push(connection);
  connection.on('close',(code,reason)=>{stats.close={code,reason:reason.toString()};});
  connection.on('error',error=>{stats.error=error.code??error.message;});
  connection.on('message',buffer=>{
    const packet=JSON.parse(buffer);
    const now=Date.now();
    if(packet.type==='pose'){
      if(lastPoseAt) stats.peakGapMs=Math.max(stats.peakGapMs,now-lastPoseAt);
      lastPoseAt=now;latestServerPose=Math.max(latestServerPose,packet.at);stats.poses++;
    }
    if(packet.type==='pose-resync') stats.resync++;
    if(packet.type==='pong'){
      stats.pongs++;
      if(Number.isFinite(packet.echo)) stats.peakPingMs=Math.max(stats.peakPingMs,now-packet.echo);
    }
    events.push(packet);
    if(events.length>512) events.shift();
  });
  await new Promise((ok,fail)=>{connection.once('open',ok);connection.once('error',fail);});
  return {connection,stats,latestPose:()=>latestServerPose,
    send(type,body={}){if(connection.readyState===1) connection.send(JSON.stringify({type,...body}));},
    async wait(type,predicate=()=>true){
      const expiry=Date.now()+12_000;
      do{
        if(stats.close||stats.error) throw Error(JSON.stringify(stats));
        const match=events.findIndex(packet=>packet.type===type&&predicate(packet));
        if(match>=0) return events.splice(match,1)[0];
        const fault=events.find(packet=>packet.type==='error');
        if(fault) throw Error(JSON.stringify(fault));
        await delay(25);
      }while(Date.now()<expiry);
      throw Error('No '+type+' · '+events.slice(-8).map(event=>event.type));
    }};
}

const sendPose=(client,point)=>client.send('pose',{pose:[point.x,regionalHeight(point.x,point.z),point.z,0,0,8]});
const keepAlive=client=>setInterval(()=>client.send('ping',{echo:Date.now()}),1000);

async function holdCapturePositions(cat,mouse,hunterAt,meeting){
  // Let both stationary poses reach the server before measuring the capture input delay.
  for(let i=0;i<4;i++){
    await delay(110);
    const catSeen=cat.latestPose(), mouseSeen=mouse.latestPose();
    sendPose(mouse,meeting);sendPose(cat,hunterAt);
    const [seen]=await Promise.all([
      cat.wait('pose',message=>distance(message,meeting)<.001&&message.at>catSeen),
      mouse.wait('pose',message=>distance(message,hunterAt)<.001&&message.at>mouseSeen),
    ]);
    if(i===3) return seen.at;
  }
}
const health=async()=>{
  const response=await fetch(new URL('/health',endpoint),{signal:AbortSignal.timeout(8000)});
  assert.equal(response.status,200);
  const info=await response.json();
  assert.equal(info.transport,'persistent-websocket');
  return info;
};
const timers=[];
try{
  const initialHealth=await health();
  const a=await connect(), b=await connect();
  timers.push(keepAlive(a),keepAlive(b));
  a.send('hello',{version:duelVersion,action:'create',mode:'normal',title:'Vérification multijoueur',nickname:'Test 1'});
  const room=await a.wait('ready');
  b.send('hello',{version:duelVersion,action:'join',code:room.code,nickname:'Test 2'});
  await b.wait('ready');
  await a.wait('state',state=>state.joined);
  a.send('lobby-ready',{value:true});
  await a.wait('state',state=>state.ready[0]);
  b.send('lobby-ready',{value:true});
  const clock=await a.wait('state',state=>state.starts);
  await b.wait('state',state=>state.starts===clock.starts);
  // Wait relative to receipt of the countdown to tolerate different machine clocks.
  await delay(3800);
  let loc=duelSpawns[0];
  sendPose(a,loc);sendPose(b,duelSpawns[1]);
  await a.wait('pose');await b.wait('pose');

  async function walk(actor,observer,from,to){
    const hops=Math.max(1,Math.ceil(distance(from,to)/5));
    for(let i=1;i<=hops;i++){
      await delay(125);
      const at={x:from.x+(to.x-from.x)*i/hops,z:from.z+(to.z-from.z)*i/hops};
      sendPose(actor,at);
      await observer.wait('pose',message=>distance(at,message)<.001);
    }
  }

  const fixed=fixedLoot(room.seed);
  const coin=fixed.find(item=>item.opening&&item.kind==='coin'&&distance(loc,item)<5);
  await walk(a,b,loc,coin);loc=coin;
  a.send('loot',{id:coin.id});
  const claim=await a.wait('economy',event=>event.receipt?.type==='coin');
  assert.equal(claim.wallet.gold,coin.value);
  await b.wait('loot-taken',event=>event.id===coin.id);
  console.log(JSON.stringify({event:'started',code:room.code,process:initialHealth.process,seconds,
    initialGold:claim.wallet.gold}));

  if(seconds>0){
    const start=Date.now();
    let lastPingReport=-1,next=performance.now(),sent=[0,0];
    const anchors=[loc,duelSpawns[1]];
    while(Date.now()-start<seconds*1000){
      const elapsed=(Date.now()-start)/1000;
      const angle=elapsed*.55;
      if(elapsed%193<191){
        sendPose(a,{x:anchors[0].x+3*Math.sin(angle),z:anchors[0].z+3*Math.cos(angle)});
        sent[0]++;
      }
      if(elapsed%167<165){
        sendPose(b,{x:anchors[1].x+3*Math.sin(angle),z:anchors[1].z+3*Math.cos(angle)});
        sent[1]++;
      }
      assert.equal(a.stats.close,null);assert.equal(b.stats.close,null);
      const report=Math.floor(elapsed/300);
      if(report!==lastPingReport){
        lastPingReport=report;
        const currentHealth=await health();
        assert.equal(currentHealth.boot??currentHealth.process,initialHealth.boot??initialHealth.process);
        console.log(JSON.stringify({event:'progress',seconds:Math.round(elapsed),seats:[a.stats,b.stats],health:currentHealth.database}));
      }
      next+=poseIntervalMs;
      if(next<performance.now()-poseIntervalMs) next=performance.now()+poseIntervalMs;
      await delay(Math.max(1,next-performance.now()));
    }
    a.send('wallet-sync');
    const sync=await a.wait('wallet-sync');
    assert.equal(sync.wallet.gold,claim.wallet.gold);
    assert.ok(a.stats.poses>=sent[1]*.92&&b.stats.poses>=sent[0]*.92);
    assert.deepEqual([a.stats.resync,b.stats.resync],[0,0]);
    console.log(JSON.stringify({event:'soak-complete',seconds,elapsedSeconds:Math.round((Date.now()-start)/1000),unexpectedDisconnects:0,
      initialGold:claim.wallet.gold,finalGold:sync.wallet.gold,posesSent:sent,seats:[a.stats,b.stats],health:(await health()).database}));
  }else{
    // Real hosting test for purchases and resumption using generated world resources.
    const all=[...fixed];
    for(let x=-1;x<=1;x++) for(let z=-1;z<=2;z++) all.push(...wildLoot(room.seed,x,z));
    const trail=fixed.filter(item=>item.opening&&item.id!==coin.id&&distance(item,duelSpawns[0])<65)
      .sort((left,right)=>distance(left,duelSpawns[0])-distance(right,duelSpawns[0]));
    let needed=byId.binoculars.cost, coupon=0;
    let gold=coin.value;
    const taken=new Set([coin.id]);
    while(gold<needed){
      const item=trail.shift()??all.filter(item=>!taken.has(item.id)&&item.kind==='coin'&&eligibleGround(item.x,item.z))
        .sort((left,right)=>distance(left,loc)-distance(right,loc))[0];
      assert.ok(item);
      await walk(a,b,loc,item);loc=item;taken.add(item.id);
      a.send('loot',{id:item.id,choice:item.kind==='chest'?2:0});
      const result=await a.wait('economy',event=>event.receipt?.type===(item.kind==='chest'?'reward':'coin'));
      gold=result.wallet.gold;
      if(item.kind==='chest'){
        coupon=result.wallet.coupons.binoculars;
        assert.equal(result.receipt.spec.target,'binoculars');
        assert.ok(coupon>0);
        needed=byId.binoculars.cost-coupon;
      }
    }
    a.send('buy',{id:'binoculars',request:1});
    const bought=await a.wait('economy',event=>event.request===1);
    assert.equal(bought.wallet.gold,gold-needed);
    assert.ok(coupon>0);
    assert.equal(bought.receipt.discount,coupon);
    assert.equal(bought.wallet.coupons.binoculars,undefined);
    if(seconds<0){
      const expiry=Date.now()+150_000;
      let status;
      do{
        status=await health();
        if(status.database.available&&status.database.queued===0) break;
        await delay(350);
      }while(Date.now()<expiry);
      assert.equal(status.database.queued,0);
      console.log(JSON.stringify({event:'ready-for-restart',gold:bought.wallet.gold,room:room.code}));
      while(!a.stats.close&&Date.now()<expiry) await delay(150);
      assert.ok(a.stats.close,'Le serveur n’a pas redémarré pendant le test.');
      const closed=a.stats.close;
      const resumed=await connect();
      timers.push(keepAlive(resumed));
      resumed.send('hello',{version:duelVersion,action:'resume',code:room.code,token:room.token});
      const state=await resumed.wait('ready');
      assert.ok(state.recovered);
      assert.ok(state.wallet.owned.includes('binoculars'));
      assert.equal(state.wallet.gold,bought.wallet.gold);
      console.log(JSON.stringify({event:'restart-complete',close:closed,gold:state.wallet.gold,owned:state.wallet.owned}));
      process.exitCode=0;
    }else{
      a.connection.terminate();
      const resumed=await connect();
      timers.push(keepAlive(resumed));
      resumed.send('hello',{version:duelVersion,action:'resume',code:room.code,token:room.token});
      const state=await resumed.wait('ready');
      assert.ok(state.wallet.owned.includes('binoculars'));
      assert.equal(state.wallet.gold,bought.wallet.gold);
      const target=all.filter(item=>!taken.has(item.id)&&item.kind==='coin'&&(item.authored||eligibleGround(item.x,item.z)))
        .sort((left,right)=>distance(left,loc)-distance(right,loc))[0];
      await walk(resumed,b,loc,target);
      resumed.send('loot',{id:target.id});
      const next=await resumed.wait('economy',event=>event.receipt?.type==='coin');
      assert.equal(next.wallet.gold,bought.wallet.gold+target.value);
      const meeting={x:110,z:200};
      const players=[resumed,b], hunter=clock.initialHunter, targetSeat=1-hunter;
      const positions=[target,duelSpawns[1]];
      const hunterAt={...meeting,z:meeting.z+1.6};
      await walk(players[targetSeat],players[hunter],positions[targetSeat],meeting);
      await walk(players[hunter],players[targetSeat],positions[hunter],hunterAt);
      const seen=await holdCapturePositions(players[hunter],players[targetSeat],hunterAt,meeting);
      await delay(110);
      players[hunter].send('capture',{seen});
      const capture=await players[hunter].wait('score');
      assert.equal(capture.scores[hunter],1);
      assert.equal(capture.winner,null);
      assert.equal(capture.turn.hunter,targetSeat);
      assert.equal(capture.turn.deadline,capture.at+roundMs);
      const done=await health();
      assert.equal(done.boot??done.process,initialHealth.boot??initialHealth.process);
      console.log(JSON.stringify({event:'reconnect-complete',purchaseVerified:true,couponVerified:true,pickupVerified:true,captureWithDelayMs:110,coins:next.wallet.gold,database:done.database}));
    }
  }
  if(seconds===0){
    const members=await Promise.all(Array.from({length:6},connect));
    for(const member of members) timers.push(keepAlive(member));
    const host=members[0], guestPackets=[];
    host.send('hello',{version:duelVersion,action:'create',mode:'group',size:members.length,title:'Vérification groupe'});
    const created=await host.wait('ready');
    for(let i=1;i<members.length;i++){
      members[i].send('hello',{version:duelVersion,action:'join',code:created.code,nickname:'Test '+i});
      guestPackets[i]=await members[i].wait('ready');
      assert.equal(guestPackets[i].slot,i);
    }
    await host.wait('state',state=>state.joined);
    for(const member of members) member.send('lobby-ready',{value:true});
    const group=await host.wait('state',state=>!!state.starts);
    await delay(3800);
    const positions=members.map((_,slot)=>respawnPoint(slot,0,members.length));
    for(const [slot,member] of members.entries()) sendPose(member,positions[slot]);
    for(const [slot,member] of members.entries()){
      await Promise.all(members.flatMap((_,other)=>other===slot?[]:[member.wait('pose',message=>message.slot===other)]));
    }
    const cat=group.turn.hunter, mouse=(cat+2)%members.length;
    const meeting={x:110,z:200}, hunterAt={...meeting,z:meeting.z+1.6};
    for(const [slot,destination] of [[mouse,meeting],[cat,hunterAt]]){
      const from=positions[slot], steps=Math.max(1,Math.ceil(distance(from,destination)/15));
      for(let step=1;step<=steps;step++){
        await delay(275);
        sendPose(members[slot],{x:from.x+(destination.x-from.x)*step/steps,z:from.z+(destination.z-from.z)*step/steps});
      }
    }
    const seen=await holdCapturePositions(members[cat],members[mouse],hunterAt,meeting);
    const scoreAt=Date.now();
    members[cat].send('capture',{target:mouse,seen});
    const scores=await Promise.all(members.map(member=>member.wait('score')));
    assert.ok(scores.every(score=>score.target===mouse&&score.turn.hunter===mouse&&score.turn.deadline===score.at+roundMs));
    assert.equal(scores[0].turn.protectedUntil,scores[0].at+groupProtectionMs);
    const returning=mouse;
    const token=returning===0?created.token:guestPackets[returning].token;
    members[returning].connection.close(1000);
    // Resume can replace an old transport before the proxy reports its close.
    await delay(250);
    const resumed=await connect();
    timers.push(keepAlive(resumed));
    resumed.send('hello',{version:duelVersion,action:'resume',code:created.code,token});
    const restored=await resumed.wait('ready');
    assert.equal(restored.slot,returning);
    assert.equal(restored.turn.hunter,mouse);
    assert.deepEqual(restored.scores,scores[0].scores);
    console.log(JSON.stringify({event:'group-complete',players:members.length,captureAndRoleSwap:true,
      scoreReplicated:true,reconnectVerified:true,elapsedMs:Date.now()-scoreAt}));
  }
}finally{
 for(const timer of timers) clearInterval(timer);
 for(const socket of sockets) socket.close();
}
