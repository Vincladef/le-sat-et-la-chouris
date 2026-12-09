import pg from 'pg';

const schema=`CREATE TABLE IF NOT EXISTS duel_rooms (
  code text primary key, host text not null, guest text, seed bigint not null,
  starts bigint, winner smallint, updated timestamptz not null default now(), flags jsonb not null default '{}'::jsonb
);
ALTER TABLE duel_rooms
  ADD COLUMN IF NOT EXISTS lobby_version smallint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT 'Duel des Grands Pins',
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS host_link text,
  ADD COLUMN IF NOT EXISTS guest_link text,
  ADD COLUMN IF NOT EXISTS host_seen bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS guest_seen bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS host_ready boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS guest_ready boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lobby_revision integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS host_name text,
  ADD COLUMN IF NOT EXISTS guest_name text,
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS match jsonb NOT NULL DEFAULT '{}'::jsonb`;

const fields=['guest','starts','host_link','guest_link','host_seen','guest_seen','host_ready','guest_ready',
  'host_name','guest_name','lobby_revision','winner','flags','match'];
const checkpointSql='UPDATE duel_rooms SET '+fields.map((field,i)=>field+'=$'+(i+3)).join(', ')+
  ',updated=now() WHERE code=$1 AND lobby_version=$2 AND lobby_revision<$'+(fields.indexOf('lobby_revision')+3);
const idleExpiry=15*60_000;
const maxRooms=256, maxPendingReads=16, maxPendingCreates=8;
const safeCause=error=>error.code??(error.message?.includes('timeout')?'timeout':error.name);
const logError=(operation,error)=>console.error(JSON.stringify({event:'duel-db-error',operation,cause:safeCause(error)}));

export function roomStore({connectionString,version}){
  let schemaReady, flushing, creating=0;
  const records=new Map(), dirty=new Set(), loading=new Map();
  const diagnostics={available:connectionString?null:true,errors:0,writeTimeouts:0,lastWrite:null};
  const pool=connectionString?new pg.Pool({connectionString,max:4,connectionTimeoutMillis:2400,
    idleTimeoutMillis:15_000,keepAlive:true,maxLifetimeSeconds:300,application_name:'sat-duel-persistent',
    statement_timeout:3800,query_timeout:4600,lock_timeout:900,idle_in_transaction_session_timeout:5000}):null;
  pool?.on('error',error=>logError('pool',error));
  async function query(operation,sql,params){
    try{
      const answer=await pool.query(sql,params);
      diagnostics.available=true;
      return answer;
    }catch(error){
      diagnostics.available=false;
      diagnostics.errors++;
      if(operation==='checkpoint'&&['55P03','57014','timeout'].includes(safeCause(error))) diagnostics.writeTimeouts++;
      logError(operation,error);
      throw error;
    }
  }

  async function initialize(){
    if(!pool) return;
    schemaReady??=query('schema','SELECT '+fields.join(', ')+' FROM duel_rooms LIMIT 0').catch(error=>{
      if(error.code==='42P01'||error.code==='42703') return query('migration',schema);
      throw error;
    }).catch(error=>{schemaReady=null;throw error;});
    await schemaReady;
  }

  function retain(record){
    if(records.size>=maxRooms) throw Error('room-capacity');
    records.set(record.code,{record,touched:Date.now(),retryAt:0,delay:800});
    return record;
  }

  async function get(code){
    const cached=records.get(code);
    if(cached){cached.touched=Date.now();return cached.record;}
    if(!pool) return null;
    if(loading.has(code)) return loading.get(code);
    if(loading.size>=maxPendingReads) throw Error('room-read-capacity');
    const pending=(async()=>{
      await initialize();
      const {rows}=await query('load',"SELECT * FROM duel_rooms WHERE code=$1 AND lobby_version=$2 AND updated>now()-interval '6 hours'",[code,version]);
      if(!rows[0]) return null;
      const record=rows[0];
      for(const player of record.match.guests??[]) {
        Object.assign(player,{link:null,seen:0,ready:false});
      }
      // Links belong to the previous process. Tokens and game data remain valid.
      Object.assign(record,{host_link:null,guest_link:null,host_seen:0,guest_seen:0});
      if(!record.starts||Number(record.starts)>Date.now()){
        Object.assign(record,{starts:null,host_ready:false,guest_ready:false});
        record.match.turn=null;
      }
      return retain(record);
    })().finally(()=>loading.delete(code));
    loading.set(code,pending);
    return pending;
  }

  async function create(record){
    if(records.size+creating>=maxRooms) throw Error('room-capacity');
    if(creating>=maxPendingCreates) throw Error('room-create-capacity');
    creating++;
    try{
      if(pool){
        await initialize();
        await query('create','INSERT INTO duel_rooms(code,host,seed,title,is_public,lobby_version,mode,match) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
          [record.code,record.host,record.seed,record.title,record.is_public,version,record.mode,record.match]);
      }
      return retain(record);
    }finally{
      creating--;
    }
  }

  function update(code,change){
    const entry=records.get(code);
    if(!entry||!change(entry.record)) return null;
    entry.record.lobby_revision++;
    entry.touched=Date.now();
    if(pool) dirty.add(code);
    return entry.record;
  }

  async function checkpoints(force){
    const deadline=Date.now()+(force?9500:950);
    for(const code of [...dirty]){
      if(Date.now()>deadline) return;
      const entry=records.get(code);
      if(!force&&entry.retryAt>Date.now()) continue;
      dirty.delete(code);
      dirty.add(code);
      const revision=entry.record.lobby_revision;
      const values=fields.map(field=>field==='match'||field==='flags'?JSON.stringify(entry.record[field]):entry.record[field]);
      try{
        const result=await query('checkpoint',checkpointSql,[code,version,...values]);
        if(!result.rowCount){
          const {rows}=await query('checkpoint-revision','SELECT lobby_revision FROM duel_rooms WHERE code=$1 AND lobby_version=$2',[code,version]);
          if(rows[0]?.lobby_revision!==revision){
            console.error(JSON.stringify({event:'duel-checkpoint-revision',room:code,revision,stored:rows[0]?.lobby_revision??null}));
            throw Error('checkpoint-revision');
          }
        }
        diagnostics.lastWrite=Date.now();
        entry.delay=800;
        entry.retryAt=0;
        if(entry.record.lobby_revision===revision) dirty.delete(code);
      }catch{
        entry.retryAt=Date.now()+entry.delay;
        entry.delay=Math.min(15_000,entry.delay*2);
      }
    }
  }

  function flush(force=false){
    if(flushing) return flushing;
    if(!pool||!dirty.size) return Promise.resolve();
    flushing=checkpoints(force).finally(()=>{flushing=null;});
    return flushing;
  }

  const clock=setInterval(()=>{
    const now=Date.now();
    for(const [code,entry] of records) if(!dirty.has(code)&&now-entry.touched>idleExpiry) records.delete(code);
    flush().catch(error=>logError('flush',error));
  },1250);
  clock.unref();

  return {initialize,get,create,update,flush,
    list:()=>[...records.values()].map(({record})=>record),
    status(){
      const retries=[...dirty].filter(code=>records.get(code).retryAt>0).length;
      return {...diagnostics,available:retries?false:diagnostics.available,queued:dirty.size,retries,resident:records.size};
    },
    async close(){
      clearInterval(clock);
      await flushing;
      await flush(true);
      await pool?.end();
    }};
}
