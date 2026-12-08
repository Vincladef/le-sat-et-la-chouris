import { openDuelSocket } from './duel-transport.js';
import { interpolatePose, poseIntervalMs, duelRole, duelVersion, modes } from './duel-rules.js';
import { scoutFigure } from './rival.js';
import { camouflage } from './power-effects.js';
import { playerNameplate } from './player-nameplate.js';

const errors={
  missing:'Cette invitation est invalide ou a expiré.', full:'Ce salon a déjà deux joueurs.',
  expired:'Cette partie a expiré. Crée un nouveau salon.', service:'Le serveur est momentanément indisponible.',
  capture:'Capture refusée · Vérifie la distance et la ligne de vue.',
  reload:'Une nouvelle version du jeu est disponible. Recharge la page.',
};

export function onlineDuel(scene){
  const status=document.querySelector('#duel-status'), actions=document.querySelector('#duel-actions');
  const practice=document.querySelector('#practice-link'), create=document.querySelector('#duel-create');
  const title=document.querySelector('#duel-title'), publicList=document.querySelector('#duel-public-list');
  const profile=document.querySelector('#duel-profile'), nickname=document.querySelector('#duel-nickname');
  const invitation=document.querySelector('#duel-invitation'), accept=document.querySelector('#duel-accept');
  const readyButton=document.querySelector('#duel-ready'), seats=document.querySelector('#duel-seats').children;
  const invite=document.querySelector('#duel-invite'), roomInfo=document.querySelector('#duel-room');
  const start=document.querySelector('#duel-enter'), copy=document.querySelector('#duel-copy'), leave=document.querySelector('#duel-leave');
  const indicator=document.querySelector('#duel-indicator'), appearance=scoutFigure(), rock=camouflage('stone');
  const nameplate=playerNameplate();
  scene.add(appearance.root,rock,nameplate.sprite);
  nickname.value=localStorage.getItem('duel-nickname')??'';
  nickname.addEventListener('input',()=>localStorage.setItem('duel-nickname',nickname.value));
  appearance.root.visible=rock.visible=false;
  let game, socket, room, intent, slot, timer, reconnectDelay=600, manual=false, online=false, pending=false;
  let lastPose=-Infinity, lastPing=-Infinity, offset=null, rtt=0, ghost=null, seen=null;
  let lastPong=0, handshakeTimer, walletAction=null, nextRequest=0;
  let autoEnter=false, lastHall=-Infinity, listKey='', hallPending=false, invitedCode=null;
  let jitter=0, lastSampleTime=0, lastArrival=0, snapshots=[];
  const endpoint=new URL('/api/duel',__DUEL_SERVER_URL__||location.href);
  const details=document.querySelector('#network-details');
  details.checked=localStorage.getItem('duel-network-details')==='1';
  details.addEventListener('change',()=>localStorage.setItem('duel-network-details',details.checked?'1':'0'));
  let diagnostics={closed:0,corrections:0,code:null,checkpoint:null};
  let renderAt=null;
  const claims=new Map(), remoteDoubles=new Map(), remoteNetworks=new Map();
  const effectTimes=new Map();
  let trackPose=null, trackedAt=0, reportedDoubles=false;
  const serverNow=()=>Date.now()+(offset??0);
  const supported=location.protocol==='http:'||location.protocol==='https:';
  const stored=new URL(location.href).searchParams.get('room');
  const tokenFor=code=>sessionStorage.getItem('duel-token-'+code);
  const show=message=>{status.hidden=!message;if(status.textContent!==message) status.textContent=message;};
  const notify=message=>game?.duelMessage(message);
  const historyCode=code=>{
    const url=new URL(location.href);
    if(code) url.searchParams.set('room',code);else url.searchParams.delete('room');
    history.replaceState(null,'',url);
  };

  function send(data){
    if(socket?.readyState!==WebSocket.OPEN||socket.bufferedAmount>24000&&data.type==='pose') return false;
    socket.send(JSON.stringify(data),data.type==='capture'||data.type==='loot'||data.type==='flag');return true;
  }

  function settleClaim(id,accepted,reason){
    const claim=claims.get(id);
    claims.delete(id);
    claim?.finish(accepted,reason);
  }

  function cancelRequests(){
    for(const id of claims.keys()) settleClaim(id,false,'sync');
    if(walletAction){walletAction=null;game?.walletDenied('offline');}
  }

  function requestWallet(type,fields={}){
    if(!online||walletAction) return false;
    const request=++nextRequest;
    if(!send({type,...fields,request})) return false;
    walletAction={request,deadline:performance.now()+4500};
    return true;
  }

  function sendPose(now){
    if(!room?.starts||serverNow()<room.starts||now-lastPose<poseIntervalMs) return false;
    const player=game?.duelPose();
    if(!player?.started||room.winner!==null) return false;
    const bits=Number(player.crawling)+2*Number(player.hidden)+4*Number(player.disguised)+8*Number(player.grounded)+16*Number(player.flying);
    const data={type:'pose',pose:[player.x,player.y,player.z,player.yaw,player.speed,bits,player.pitch]};
    if(socket?.sample&&socket.readyState===WebSocket.OPEN) socket.sample(JSON.stringify(data));
    else if(!send(data)) return false;
    lastPose=lastPose===-Infinity||now-lastPose>poseIntervalMs*2?now:lastPose+poseIntervalMs;
    return true;
  }

  function lobby(){
    document.body.classList.add('lobby-open');
    updateLobby();
    const target=room?(!start.hidden&&!start.disabled?start:!readyButton.hidden?readyButton:copy):create;
    target.focus({preventScroll:true});
  }

  function connecting(value){
    pending=value;
    for(const node of document.querySelectorAll('#duel-create-form button,#duel-create-form input,#duel-create-form select,#duel-accept')) node.disabled=value;
    practice.querySelector('button').disabled=value;
    nickname.disabled=value;
  }

  function updateLobby(){
    if(!room) return;
    roomInfo.hidden=false;
    invitation.hidden=practice.hidden=actions.hidden=profile.hidden=true;
    title.textContent=room.title;
    document.querySelector('#duel-rules').textContent=modes[room.mode].label+' · '+modes[room.mode].captures+(room.mode==='normal'?' captures':' capture');
    const running=!!room.starts&&serverNow()>=room.starts;
    if(running&&(!room.joined||!room.ready.every(Boolean))) autoEnter=false;
    readyButton.hidden=running||room.winner!==null;
    readyButton.disabled=!online;
    readyButton.setAttribute('aria-pressed',String(!!room.ready?.[slot]));
    readyButton.textContent=room.ready?.[slot]?'Annuler « Prêt »':'Prêt';
    start.hidden=!running||room.winner!==null||autoEnter;
    start.disabled=!online||(!room.joined&&!game?.duelPose().started);
    for(let i=0;i<2;i++){
      const name=room.present?.[i]?room.names?.[i]:null;
      const label=(name??(i===0?'Hôte':'Invité'))+(i===slot?' · toi':'');
      const state=room.present?.[i]?(room.ready?.[i]?'Prêt':'Connecté'):'En attente';
      const text=label+' · '+state;
      if(seats[i].textContent!==text) seats[i].textContent=text;
      seats[i].dataset.state=state;
    }
    const countdown=room.starts?Math.ceil((room.starts-serverNow())/1000):0;
    show(!online?'Connexion interrompue. Reconnexion…':
      room.winner!==null?'Cette manche est terminée.':
      countdown>0?'Départ dans '+countdown+' s':
      running?'Ton duel est en cours.':
      room.joined?'Le duel démarre quand vous êtes tous les deux prêts.':'En attente d’un adversaire.');
  }

  async function refreshHall(){
    if(hallPending||room||!supported) return;
    hallPending=true;
    try{
      const response=await fetch(new URL('?hall=1',endpoint),{cache:'no-store'});
      const {rooms}=await response.json();
      if(room) return;
      if(!response.ok||!Array.isArray(rooms)) throw Error('Hall indisponible');
      const key=JSON.stringify(rooms);
      if(key===listKey) return;
      listKey=key;
      if(!rooms.length){
        const empty=document.createElement('p');empty.textContent='Aucune partie publique pour le moment.';
        publicList.replaceChildren(empty);
        return;
      }
      publicList.replaceChildren(...rooms.map(entry=>{
        const row=document.createElement('div'), label=document.createElement('strong');
        const occupancy=document.createElement('small'), button=document.createElement('button');
        label.textContent=entry.title;
        occupancy.textContent=modes[entry.mode].label+' · '+(entry.playing?'En cours':entry.players+' / 2');
        button.type='button';button.textContent=entry.joinable?'Rejoindre':entry.playing?'Démarrée':'Complet';
        button.disabled=!entry.joinable||pending;
        button.dataset.join=entry.code;
        row.append(label,occupancy,button);
        return row;
      }));
    }catch{
      if(!room){const message=document.createElement('p');message.textContent='Le hall est momentanément indisponible.';publicList.replaceChildren(message);listKey='';}
    }finally{hallPending=false;}
  }

  async function previewInvitation(code){
    try{
      const response=await fetch(new URL('?invite='+encodeURIComponent(code),endpoint),{cache:'no-store'});
      const entry=await response.json();
      if(room) return;
      if(!response.ok) throw Error(entry.error??'service');
      invitedCode=code;
      invitation.hidden=false;
      document.querySelector('#duel-invitation-name').textContent=entry.title;
      const resume=!!tokenFor(code);
      accept.disabled=!entry.joinable&&!resume;
      accept.textContent=resume?'Revenir dans le salon':'Rejoindre le salon';
      show(accept.disabled?(entry.playing?'Ce duel est déjà en cours.':entry.players===2?'Ce salon est complet.':'L’hôte est absent.'):null);
    }catch(error){
      if(!room){show(errors[error.message]??errors.service);if(error.message==='missing') historyCode(null);}
    }
  }

  function join(code){
    if(room||pending) return;
    const token=tokenFor(code);
    show('Connexion au salon…');
    connect(token?{action:'resume',code,token}:{action:'join',code});
  }

  const secondsAt=at=>room?.starts?(at-room.starts)/1000:0;
  const deviceData=device=>({...device,expire:secondsAt(device.expires),ready:secondsAt(device.armedAt)});
  const worldAt=at=>[at.x,at.y,at.z];
  function remoteDevice(device){
    const data=deviceData(device);
    if(remoteNetworks.has(data.id)) return;
    remoteNetworks.set(data.id,data);
    game?.remoteNetwork(data);
  }
  function remoteTrace(pose){
    const time=secondsAt(pose.at);
    if(!trackPose||trackPose.warp!==pose.warp||Math.hypot(pose.x-trackPose.x,pose.z-trackPose.z)>12){
      trackPose=pose;trackedAt=time;return;
    }
    const distance=Math.hypot(pose.x-trackPose.x,pose.z-trackPose.z);
    if(distance<3.6||time-trackedAt<.56) return;
    if(pose.grounded&&!pose.hidden&&!pose.crawling) game?.remoteTrace({...pose,yaw:Math.atan2(trackPose.x-pose.x,trackPose.z-pose.z)},false);
    trackPose=pose;trackedAt=time;
  }

  function drawDoubles(items){
    const remaining=new Set(items.map(item=>item[0]));
    for(const [id,entry] of remoteDoubles) if(!remaining.has(id)){
      scene.remove(entry.figure.root);remoteDoubles.delete(id);
    }
    for(const [id,x,y,z,angle,life] of items){
      let entry=remoteDoubles.get(id);
      if(!entry){
        const figure=scoutFigure();
        scene.add(figure.root);
        entry={figure,x,y,z,angle,markX:x,markZ:z};
        remoteDoubles.set(id,entry);
      }
      entry.to={x,y,z,angle};entry.until=Date.now()+Math.min(900,life*1000);
      if(Math.hypot(x-entry.markX,z-entry.markZ)>4){
        game?.remoteTrace({x,y,z,yaw:angle},true);
        entry.markX=x;entry.markZ=z;
      }
    }
  }

  function receive(message){
    switch(message.type){
      case 'ready': {
        clearTimeout(handshakeTimer);
        socket?.joined?.();
        const first=room?.code!==message.code;
        const lastRespawn=room?.respawnAt??0;
        room=message;slot=message.slot;online=true;lastPong=performance.now();lastPose=-Infinity;reconnectDelay=600;connecting(false);
        if(first){autoEnter=false;reportedDoubles=false;trackPose=null;renderAt=null;lastArrival=0;snapshots=[];remoteNetworks.clear();drawDoubles([]);}
        if(offset===null) offset=message.now-Date.now();
        sessionStorage.setItem('duel-token-'+message.code,message.token);
        historyCode(room.code);
        if(first) game?.startDuel(room,slot,message.own);
        if(!first&&message.respawnAt>lastRespawn) game?.scoreDuel(message,slot);
        game?.economyDuel(message.wallet);
        game?.restoreCooldowns(message.lastUses);
        updateLobby();
        if(!document.body.classList.contains('lobby-open')) notify('Connexion rétablie');
        const networks=(room.networks??[]).map(deviceData);
        remoteNetworks.clear();
        for(const device of networks) if(device.owner!==slot) remoteNetworks.set(device.id,device);
        game?.restoreDuelWorld(networks,(room.illusions??[]).map(deviceData),slot);
        if(!first&&message.recovered&&message.own) game?.repositionOnReconnect(message.own);
        for(const id of room.loot??[]) game?.removeDuelLoot(id);
        for(const flag of Object.values(room.flags??{})) game?.receiveDuelFlag(flag.id,flag.owner===slot,flag.revision);
        game?.restoreTravels(message.travels??[],slot);
        if(room.winner!==null) game?.finishDuel(room.winner===slot);
        break;
      }
      case 'state':
        if(!room||message.revision<room.revision) return;
        Object.assign(room,message);updateLobby();
        break;
      case 'pose':{
        if(message.at<=(snapshots.at(-1)?.at??0)) return;
        const now=performance.now();
        if(lastArrival&&now-lastArrival<1800){
          const deviation=Math.abs(now-lastArrival-(message.at-lastSampleTime));
          jitter=.88*jitter+.12*Math.min(deviation,140);
        }
        lastArrival=now;lastSampleTime=message.at;
        remoteTrace(message);
        snapshots.push(message);
        if(snapshots.length>36) snapshots.shift();
        break;
      }
      case 'noise':game?.receiveOpponentNoise(message);break;
      case 'tracking':game?.receiveTracking(message.contacts);break;
      case 'tracking-intel':game?.receiveTrackingIntel(message.kind,message.marks);break;
      case 'flag-progress':game?.receiveFlagProgress(message.id,message.progress,message.contested);break;
      case 'flag-stop':game?.receiveFlagStop(message.id);break;
      case 'flag-alert':game?.receiveFlagAlert(message);break;
      case 'travel':game?.receiveTravel(message,slot);break;
      case 'travel-denied':game?.denyTravel();break;
      case 'smoke':game?.receiveDuelSmoke(message);break;
      case 'doubles':drawDoubles(message.items);break;
      case 'network':remoteDevice(message.device);break;
      case 'network-state': {
        const device=remoteNetworks.get(message.id);
        if(device){
          device.disabled=message.mode==='pause';
          if(message.mode==='remove') remoteNetworks.delete(message.id);
        }
        game?.remoteManagement(message.id,message.mode,Number(message.id.split('-')[0])===slot);
        break;
      }
      case 'illusions':game?.remoteIllusions(message.items.map(deviceData));break;
      case 'illusion-inspected': {
        const own=message.owner===slot;
        game?.illusionInspected(own?message.id.slice(2):message.id,message,message.kind,own);
        break;
      }
      case 'loot-taken': {
        settleClaim(message.id,message.owner===slot);
        game?.removeDuelLoot(message.id);
        break;
      }
      case 'loot-denied': {
        settleClaim(message.id,false,message.reason);
        if(message.reason==='taken'||message.reason==='invalid') game?.removeDuelLoot(message.id);
        break;
      }
      case 'effect':game?.receiveOpponentEffect(message.kind,message.data);break;
      case 'flag':game?.receiveDuelFlag(message.id,message.owner===slot,message.revision);break;
      case 'economy':
        if(walletAction?.request===message.request||message.request===undefined&&message.receipt?.type==='purchase') walletAction=null;
        game?.economyDuel(message.wallet,message.receipt);
        break;
      case 'wallet-sync':game?.economyDuel(message.wallet);break;
      case 'wallet-denied':
        if(walletAction?.request===message.request||message.request===undefined) walletAction=null;
        game?.walletDenied(message.reason??'service');
        break;
      case 'pose-resync':
        diagnostics.corrections++;
        game?.repositionOnReconnect(message.position,true);
        lastPose=-Infinity;
        break;
      case 'duel-report':game?.downloadReport(message.report);break;
      case 'score':
        if(!room||message.at<=room.respawnAt) break;
        Object.assign(room,{scores:message.scores,respawnAt:message.at,winner:message.winner});
        ghost=null;snapshots=[];lastArrival=0;renderAt=null;
        if(message.winner!==null) socket?.sample?.(null);
        game?.scoreDuel(message,slot);
        updateLobby();
        break;
      case 'result':
        if(room) room.winner=message.winner;
        updateLobby();
        game?.finishDuel(message.winner===slot);
        break;
      case 'peer-left':
        drawDoubles([]);
        notify('Adversaire déconnecté');
        break;
      case 'pong': {
        lastPong=performance.now();
        diagnostics.checkpoint=message.checkpoint??null;
        if(typeof message.echo!=='number') return;
        const now=Date.now(), next=Math.min(1000,Math.max(0,now-message.echo));
        rtt=rtt?.75*rtt+.25*next:next;
        const bound=message.now-(now+message.echo)/2;
        offset=offset===null?bound:offset*.82+bound*.18;
        break;
      }
      case 'error':
        if(message.code==='capture'){notify(errors.capture);return;}
        if(message.code==='service'&&!online){socket?.close();return;}
        connecting(false);show(errors[message.code]??errors.service);
        if(['missing','full','expired','reload'].includes(message.code)){
          manual=true;socket?.close();
          if(message.code==='expired') sessionStorage.removeItem('duel-token-'+intent.code);
          if(!room){historyCode(null);if(invitedCode) invitation.hidden=true;invitedCode=null;listKey='';refreshHall();}
        }
        break;
    }
  }

  function connect(request){
    clearTimeout(timer);clearTimeout(handshakeTimer);
    manual=true;socket?.close();manual=false;
    intent=request;
    if(!supported){show('Ouvre la version en ligne pour jouer en duel.');return;}
    if(!room) connecting(true);
    const socketUrl=new URL(endpoint);
    socketUrl.protocol=endpoint.protocol==='https:'?'wss:':'ws:';
    const current=openDuelSocket(socketUrl);
    socket=current;
    handshakeTimer=setTimeout(()=>{
      if(socket!==current||online) return;
      if(current.abort) current.abort(4000,'handshake-timeout');
      else current.close(4000,'handshake-timeout');
    },17_000);
    current.addEventListener('open',()=>{
      if(socket!==current) return;
      send({type:'hello',version:duelVersion,nickname:nickname.value,...intent});
    });
    current.addEventListener('message',event=>{
      if(socket!==current) return;
      try{receive(JSON.parse(event.data));}catch(error){console.error(error);}
    });
    current.addEventListener('close',event=>{
      if(socket!==current||manual) return;
      clearTimeout(handshakeTimer);
      connecting(false);
      online=false;diagnostics.closed++;diagnostics.code=event.code;trackPose=null;drawDoubles([]);
      cancelRequests();
      if(event.code===4001){updateLobby();show('Partie reprise dans un autre onglet.');return;}
      if(room){
        updateLobby();
        reconnectDelay=Math.min(9000,reconnectDelay*1.6);
        timer=setTimeout(()=>connect({action:'resume',code:room.code,token:tokenFor(room.code)}),reconnectDelay);
      }else show(errors.service);
    });
  }

  document.querySelector('#enter').addEventListener('click',()=>{
    if(!room&&!pending) game?.enterPractice();
  });
  document.querySelector('#duel-create-form').addEventListener('submit',event=>{
    event.preventDefault();
    if(room||pending) return;
    const name=document.querySelector('#duel-room-name').value;
    const visible=document.querySelector('#duel-public').checked;
    const mode=document.querySelector('#duel-mode').value;
    show('Création du salon…');connect({action:'create',title:name,public:visible,mode});
  });
  document.querySelector('#duel-refresh').addEventListener('click',()=>refreshHall());
  publicList.addEventListener('click',event=>{
    const button=event.target.closest('button[data-join]');
    if(button) join(button.dataset.join);
  });
  accept.addEventListener('click',()=>{if(invitedCode) join(invitedCode);});
  readyButton.addEventListener('click',()=>{
    if(!online||!room||room.winner!==null) return;
    const value=!room.ready?.[slot];
    if(send({type:'lobby-ready',value})) autoEnter=value;
  });
  copy.addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(location.href);show('Lien copié. Envoie-le à ton adversaire.');}
    catch {
      invite.value=location.href;invite.hidden=false;invite.focus();invite.select();
      show('Copie le lien sélectionné pour inviter ton adversaire.');
    }
  });
  leave.addEventListener('click',()=>{
    if(room) sessionStorage.removeItem('duel-token-'+room.code);
    manual=true;socket?.close();clearTimeout(timer);
    const url=new URL(location.href);url.searchParams.delete('room');location.assign(url);
  });
  start.addEventListener('click',()=>{
    if(!room?.starts||!online||room.winner!==null) return;
    if(serverNow()>=room.starts) game?.enterDuel();
  });
  function render(now){
    const age=lastArrival?now-lastArrival:Infinity;
    const fresh=age<1050;
    const held=age<10000;
    const candidate=serverNow()-Math.min(245,Math.max(80,60+rtt*.45+jitter*2.4));
    const time=renderAt=Math.max(renderAt??candidate,candidate);
    while(snapshots.length>2&&snapshots[1].at<time-65) snapshots.shift();
    const next=snapshots.findIndex(pose=>pose.at>=time);
    const newest=snapshots.at(-1);
    let at;
    if(next===0) at=snapshots[0];
    else if(next>0) at=interpolatePose(snapshots[next-1],snapshots[next],time);
    else if(newest){
      const previous=snapshots.at(-2);
      const extra=Math.max(0,Math.min(time-newest.at,100));
      const delta=previous?newest.at-previous.at:0;
      const scale=delta>0&&delta<250&&previous.warp===newest.warp?extra/delta:0;
      at={...newest,x:newest.x+(newest.x-(previous?.x??newest.x))*scale,
        y:newest.y+(newest.y-(previous?.y??newest.y))*scale,z:newest.z+(newest.z-(previous?.z??newest.z))*scale};
    }
    ghost=held?at:null;
    seen=fresh?ghost?.at??null:null;
    const timeNow=Date.now();
    for(const [id,device] of remoteNetworks) if(device.expire<secondsAt(serverNow())) remoteNetworks.delete(id);
    for(const [id,entry] of remoteDoubles){
      if(entry.until<timeNow){scene.remove(entry.figure.root);remoteDoubles.delete(id);continue;}
      const moved=Math.hypot(entry.x-entry.to.x,entry.z-entry.to.z)>.15;
      for(const axis of ['x','y','z','angle']) entry[axis]+=(entry.to[axis]-entry[axis])*.17;
      entry.figure.root.position.set(entry.x,entry.y,entry.z);
      entry.figure.pose(entry.angle+Math.PI,moved?.65:0,now/1000,false);
    }
    const local=game?.duelPose();
    const distance=ghost&&local?Math.hypot(local.x-ghost.x,local.z-ghost.z):Infinity;
    const visible=distance<350&&!ghost.hidden&&!game?.isOpponentFlying();
    appearance.root.visible=visible&&!ghost.disguised;
    rock.visible=visible&&ghost.disguised;
    if(visible){
      appearance.root.position.set(ghost.x,ghost.y,ghost.z);
      appearance.root.scale.set(1,ghost.crawling?.40:1,1);
      appearance.pose(ghost.yaw+Math.PI,ghost.grounded?Math.min(1,ghost.speed/10):.19,now/1000,false);
      rock.position.copy(appearance.root.position);
    }
    const head=appearance.root.visible&&distance<=55&&local?.started?{x:ghost.x,y:ghost.y+(ghost.crawling?.78:1.88),z:ghost.z}:null;
    nameplate.update(room?.names?.[1-slot],head&&game.canSeeDuelTag(head)?head:null);
    if(room&&local?.started){
      indicator.hidden=false;
      const summary=!online?'Reconnexion au duel…':fresh?'Duel · '+Math.round(rtt)+' ms':held?'Synchronisation de l’adversaire…':'En attente de l’adversaire…';
      const text=details.checked?summary+' · gigue '+Math.round(jitter)+' ms'+
        (Number.isFinite(age)?' · pose '+Math.round(age)+' ms':'')+' · resync '+diagnostics.corrections+
        (diagnostics.code?' · WS '+diagnostics.code:'')+(diagnostics.checkpoint>0?' · sauvegarde en attente':''):summary;
      if(indicator.textContent!==text) indicator.textContent=text;
    }
  }
  function networkTick(){
    const now=performance.now();
    if(document.body.classList.contains('lobby-open')){
      if(room){
        if(room.starts&&room.winner===null){
          const begun=serverNow()>=room.starts;
          if(autoEnter&&begun&&online&&room.joined&&room.ready.every(Boolean)){
            autoEnter=false;
            game?.enterDuel(false);
          }else if(!begun||autoEnter) updateLobby();
        }
      }else if(now-lastHall>4800){lastHall=now;refreshHall();}
    }
    if(!online) return;
    if(now-lastPong>15000){
      if(socket.abort) socket.abort(4000,'heartbeat-timeout');
      else socket.close(4000,'heartbeat-timeout');
      return;
    }
    let needsSync=false;
    for(const [id,claim] of claims){
      if(now<claim.deadline) continue;
      settleClaim(id,false,'sync');
      needsSync=true;
    }
    if(walletAction&&now>=walletAction.deadline){
      walletAction=null;
      game?.walletDenied('timeout');
      needsSync=true;
    }
    if(needsSync) send({type:'wallet-sync'});
    if(!socket?.joined&&now-lastPing>1000){lastPing=now;send({type:'ping',echo:Date.now()});}
    sendPose(now);
  }
  return {
    attach(value){
      game=value;
      setInterval(networkTick,20);
      refreshHall();
      if(!stored) return;
      const code=stored.toUpperCase();
      if(!/^[A-HJ-NP-Z2-9]{7}$/.test(code)){historyCode(null);show(errors.missing);return;}
      previewInvitation(code);
    },
    open:lobby,
    active:()=>!!room,
    launchReady:()=>!!room?.starts&&online&&serverNow()>=room.starts,
    serverTime:serverNow,
    secondsAt,
    seconds:()=>room?.starts?(serverNow()-room.starts)/1000:0,
    role:()=>room?.starts?duelRole(slot,serverNow(),room.starts,room.initialHunter):'chouris',
    position:()=>lastArrival&&performance.now()-lastArrival<1600?ghost:null,
    illusions:()=>[...remoteDoubles.values()],
    snares:()=>[...remoteNetworks.values()],
    hit(kind,data){
      const now=performance.now();
      if(['jam','reciprocal'].includes(kind)&&now-(effectTimes.get(kind)??-Infinity)<390) return false;
      effectTimes.set(kind,now);
      return send({type:'effect',kind,id:data.id});
    },
    jam(){return this.hit('jam',{});},
    reportDoubles(doubles,time){
      if(!doubles.length&&!reportedDoubles) return;
      reportedDoubles=!!doubles.length;
      send({type:'doubles',items:doubles.map(({id,x,y,z,angle,end})=>[id,x,y,z,angle,end-time])});
    },
    install(prop){send({type:'network',id:prop.id,kind:prop.item,at:worldAt(prop),destination:prop.destination?worldAt(prop.destination):null});},
    manageNetwork(id,mode,delay){return send({type:'network-state',id,mode,delay});},
    disableNetwork(id,mode,replacement){return send({type:'network-state',id,mode:mode==='divert'?'divert':'sabotage',replacement});},
    illusion(kind,props){send({type:'illusions',kind,items:props.map(prop=>({id:prop.id,kind:prop.kind,at:worldAt(prop)}))});},
    inspectIllusion({id}){send({type:'illusion-inspect',id});},
    claim(id,finish,choice){
      if(!online){finish(false,'sync');return;}
      if(claims.has(id)) return;
      const now=performance.now();
      sendPose(now);
      if(send({type:'loot',id,choice})) claims.set(id,{finish,deadline:now+4500});
      else finish(false,'sync');
    },
    walletBusy:()=>!!walletAction,
    buy(id,fragments){return requestWallet('buy',{id,fragments});},
    exchange(){return requestWallet('exchange');},
    used(id){send({type:'use',id});},
    reportDuel(){return send({type:'duel-report'});},
    smoke(at){send({type:'smoke',at:[at.x,at.y,at.z]});},
    beginFlag(id){send({type:'flag-start',id});},
    travel(from,to){return online&&send({type:'travel-start',from,to});},
    stopFlag(){send({type:'flag-stop'});},
    flag(id){send({type:'flag',id});return true;},
    warp(reason){send({type:'warp',reason});},
    report(signal){if(signal.source==='player'&&(signal.fake||!signal.kind.startsWith('collect-'))) send({type:'noise',kind:signal.kind,range:signal.range,continuous:signal.continuous,fake:signal.fake,scripted:signal.scripted,at:[signal.x,signal.y,signal.z]});},
    canCapture:()=>online&&ghost&&seen!==null,
    capture(){
      if(!ghost||seen===null) return false;
      sendPose(performance.now());
      return send({type:'capture',seen});
    },
    step:render,
  };
}
