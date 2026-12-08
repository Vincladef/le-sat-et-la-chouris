import server, { shutdown } from './duel.js';

if(!process.env.DUEL_DATABASE_URL||!process.env.DUEL_ALLOWED_ORIGINS) throw Error('DUEL_DATABASE_URL and DUEL_ALLOWED_ORIGINS are required');
const port=Number(process.env.PORT)||10000;
server.listen(port,'0.0.0.0',()=>console.info(JSON.stringify({event:'duel-listening',port})));
for(const signal of ['SIGTERM','SIGINT']) process.once(signal,async()=>{
  const deadline=setTimeout(()=>process.exit(1),15_000);
  deadline.unref();
  try{await shutdown();process.exitCode=0;}
  catch(error){console.error(JSON.stringify({event:'duel-shutdown-error',cause:error.code??error.name}));process.exitCode=1;}
});
