import http from 'node:http';
import { readFile } from 'node:fs/promises';
import duel from './server/duel.js';

const port=Number(process.env.PORT)||4173;
const host=http.createServer(async (req,res)=>{
  if(req.url.startsWith('/api/duel')){duel.emit('request',req,res);return;}
  if(req.url.split('?')[0]!=='/'){res.writeHead(404).end();return;}
  try{
    res.setHeader('content-type','text/html; charset=utf-8');
    res.end(await readFile(new URL('./carte.html',import.meta.url)));
  }catch{res.writeHead(503).end('Exécute npm run build avant de démarrer.');}
});
host.on('upgrade',(req,socket,head)=>{
  if(req.url!=='/api/duel'){socket.destroy();return;}
  duel.emit('upgrade',req,socket,head);
});
host.listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port));

