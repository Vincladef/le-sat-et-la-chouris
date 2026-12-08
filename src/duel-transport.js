// The worker owns the socket and sends the latest input sample even when WebGL is busy.
function runWorker(){
  let connection, poses=null, joined=false, lastPose=-Infinity, nextPose=0, nextPing=0, timer;
  function flushPose(now,urgent=false){
    if(!poses||connection?.readyState!==1||connection.bufferedAmount>24000||now-lastPose<32) return;
    if(!urgent&&now+1<nextPose) return;
    connection.send(poses);
    lastPose=now;
    nextPose=nextPose>0&&now-nextPose<60?Math.max(now+32,nextPose+50):now+50;
  }
  self.onmessage=({data})=>{
    if(data.type==='open'){
      connection=new WebSocket(data.url);
      connection.onopen=()=>self.postMessage({type:'open'});
      connection.onmessage=event=>self.postMessage({type:'message',data:event.data});
      connection.onclose=event=>{
        clearInterval(timer);
        self.postMessage({type:'close',code:event.code,reason:event.reason});
      };
      timer=setInterval(()=>{
        const now=performance.now();
        flushPose(now);
        if(joined&&connection.readyState===1&&now>=nextPing){
          nextPing=now+1000;
          connection.send(JSON.stringify({type:'ping',echo:Date.now()}));
        }
      },8);
    }else if(data.type==='send'){
      if(connection?.readyState!==1) return;
      if(data.urgent) flushPose(performance.now(),true);
      connection.send(data.payload);
    }else if(data.type==='pose'){
      poses=data.payload;
      if(lastPose===-Infinity) flushPose(performance.now(),true);
    }else if(data.type==='joined'){
      joined=true;
    }else if(data.type==='close'){
      connection?.close(data.code,data.reason);
    }
  };
}

export function openDuelSocket(url){
  if(typeof Worker==='undefined') return new WebSocket(url);
  const objectUrl=URL.createObjectURL(new Blob(['('+runWorker.toString()+')();'],{type:'text/javascript'}));
  let worker;
  try{worker=new Worker(objectUrl);}
  catch{return new WebSocket(url);}
  finally{URL.revokeObjectURL(objectUrl);}
  let state=WebSocket.CONNECTING;
  const events=new EventTarget();
  function closed(code,reason){
    if(state===WebSocket.CLOSED) return;
    state=WebSocket.CLOSED;
    worker.terminate();
    events.dispatchEvent(new CloseEvent('close',{code,reason}));
  }
  worker.onmessage=({data})=>{
    if(data.type==='open'){
      if(state!==WebSocket.CONNECTING) return;
      state=WebSocket.OPEN;
      events.dispatchEvent(new Event('open'));
    }else if(data.type==='message'){
      events.dispatchEvent(new MessageEvent('message',{data:data.data}));
    }else if(data.type==='close') closed(data.code,data.reason);
  };
  worker.onerror=()=>closed(1006,'network-worker');
  worker.postMessage({type:'open',url:url.href});
  return {
    get readyState(){return state;},
    bufferedAmount:0,
    addEventListener:(...args)=>events.addEventListener(...args),
    send(payload,urgent){worker.postMessage({type:'send',payload,urgent});},
    sample(payload){worker.postMessage({type:'pose',payload});},
    joined(){worker.postMessage({type:'joined'});},
    abort(code,reason){closed(code,reason);},
    close(code,reason){
      if(state>=WebSocket.CLOSING) return;
      state=WebSocket.CLOSING;
      worker.postMessage({type:'close',code,reason});
    },
  };
}
