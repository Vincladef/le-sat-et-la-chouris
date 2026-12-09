import assert from 'node:assert/strict';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { spawn,execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { WebSocket } from 'ws';
import { duelVersion, respawnPoint } from '../src/duel-rules.js';
import { regionalHeight } from '../src/regions.js';

const gameFile=new URL('../src/game.js',import.meta.url);
const source=await readFile(gameFile,'utf8');
const anchor='  return {\n    startDuel(room,slot,own){';
assert.ok(source.includes(anchor));
const fixture=`
    globalThis.playtest={
      ready:()=>session.state.started,
      coupons(){
        const rewards=[{kind:'gold',value:88},{kind:'coupon',target:'turbo',value:32},{kind:'coupon',target:'radar',value:28}];
        session.reward(rewards[1]);
        session.reward(rewards[1]);
        presentChest({chestType:'ordinary',rewards});
      },
      remotePlayers:()=>connectedOpponent.allPositions().map(at=>at.slot),
      fill(){
        session.credit(6000);
        for(const id of ['turbo','glider','binoculars','radar','sound','smoke','watch']) {
          if(!buy(id)) throw Error('Achat '+id);
        }
      },
      relay(){
        const from=sitesById.vallon;
        for(const id of ['vallon','tunnel']) flags.sync(id,'player',session.state.seconds,1);
        const point=relayAnchor(from);
        prepare(point.x,point.z,point.yaw);
        movement.visit(point.x,point.z,point.yaw,0);
        movement.resume(false);
        chooseRelay({...point,id:from.id});
      },
      visibility(){
        const from=movement.view(), figure=scoutFigure();
        const eye={x:from.x,y:from.y+80,z:from.z,yaw:from.yaw,pitch:0};
        movement.observe(eye);
        const point={x:eye.x-Math.sin(eye.yaw)*8,y:eye.y-1.18,z:eye.z-Math.cos(eye.yaw)*8,speed:5};
        const moving=spotlight(figure,point,0);
        const sight=movement.sight, smoke=world.smokeBetween;
        let blocked, smoked;
        try{
          movement.sight=()=>false;
          blocked=spotlight(figure,point,100);
          world.smokeBetween=()=>true;
          smoked=spotlight(figure,point,200);
        }finally{
          movement.sight=sight;
          world.smokeBetween=smoke;
        }
        figure.root.position.set(point.x,point.y,point.z);
        figure.pose(eye.yaw,.6,1,false);
        figure.highlight(moving);
        scene.add(figure.root);
        return {
          moving,blocked,smoked,
          still:spotlight(figure,{...point,speed:0},200),
          hiding:spotlight(figure,{...point,crouching:true},200),
          behind:spotlight(figure,{...point,x:2*eye.x-point.x,z:2*eye.z-point.z},200),
        };
      },
      bearing(){
        session.state.role='sat';
        search.sample=()=>{};
        search.sync([{kind:'sector',bearing:0,width:.62,distance:80,age:0,life:8}],session.state.seconds);
        search.sweep([{x:70,z:105,radius:35}],session.state.seconds);
      },
    };
`;
try{
  await writeFile(gameFile,"import { scoutFigure } from './rival.js';\n"+source.replace(anchor,fixture+anchor));
  execFileSync(process.execPath,['build.mjs'],{stdio:'inherit'});
}finally{await writeFile(gameFile,source);}

const server=spawn(process.execPath,['dev.mjs'],{env:{...process.env,PORT:'4178'},stdio:'inherit'});
let browser;
const peers=[], messages=[];
try{
  const url='http://127.0.0.1:4178';
  for(let i=0;i<60;i++){
    if(await fetch(url).then(response=>response.ok).catch(()=>false)) break;
    await delay(250);
  }
  browser=await chromium.launch({args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1080,height:690},reducedMotion:'reduce'});
  const failures=[];
  page.on('pageerror',error=>failures.push(error.message));
  await page.goto(url);
  await page.locator('[data-lobby-view=join]').click();
  await page.locator('#duel-pasted-link').waitFor();
  await page.locator('[data-lobby-view=create]').click();
  await page.screenshot({path:'artifacts/accueil.png'});
  await page.locator('#enter').click();
  await page.locator('#field-compass').waitFor({state:'visible'});
  await page.waitForFunction(()=>playtest.ready());
  await page.locator('#quickbar .gear-slot.empty').first().waitFor();
  async function compactHud(){
    const compass=await page.locator('#field-compass').boundingBox();
    const clock=await page.locator('#cycle-clock').boundingBox();
    const vigor=await page.locator('#stamina-meter').boundingBox();
    assert.ok(compass.y<=10&&compass.height<=45);
    assert.ok(clock.y>=compass.y+compass.height-2&&clock.height<=28);
    assert.ok(vigor.height<=3);
    const mini=await page.locator('#mini-map-panel').boundingBox();
    assert.ok(mini.x+mini.width<=page.viewportSize().width-5);
    assert.equal(await page.getByText('Explore la forêt',{exact:true}).count(),0);
  }
  await compactHud();
  await page.screenshot({path:'artifacts/hud-compact.png'});
  await page.setViewportSize({width:390,height:844});
  await compactHud();
  await page.screenshot({path:'artifacts/hud-compact-mobile.png'});
  await page.setViewportSize({width:1080,height:690});
  await page.evaluate(()=>playtest.coupons());
  await page.getByText('Bon · Turbo',{exact:true}).waitFor();
  assert.equal(await page.locator('#chest-choices .reward-choice').count(),3);
  await page.screenshot({path:'artifacts/bons-coffre.png'});
  await page.locator('#chest-close').click();
  await page.keyboard.press('Escape');
  await page.locator('#skill-detail .coupon-callout').waitFor();
  assert.match(await page.locator('#skill-detail .coupon-callout').textContent(),/−64 or/);
  await page.locator('#atlas-close').click();
  await page.keyboard.press('h');
  await page.locator('#control-guide').waitFor();
  assert.equal(await page.locator('#control-guide kbd').filter({hasText:'Échap'}).count(),1);
  await page.screenshot({path:'artifacts/commandes.png'});
  await page.locator('#atlas-close').click();
  await page.evaluate(()=>playtest.fill());
  await page.waitForFunction(()=>document.querySelector('#quickbar-next b')?.textContent==='2');
  assert.deepEqual(await page.locator('#quickbar kbd').allTextContents(),['1','2','3','4','5']);
  assert.equal(await page.locator('#quickbar-back').isDisabled(),true);
  assert.equal(await page.locator('#quickbar-next').getAttribute('aria-label'),'2 équipements à droite');
  await page.keyboard.press('7');
  await page.waitForFunction(()=>document.querySelector('#quickbar .selected')?.dataset.slot==='6');
  assert.deepEqual(await page.locator('#quickbar kbd').allTextContents(),['3','4','5','6','7']);
  assert.equal(await page.locator('#quickbar-next').isDisabled(),true);
  await page.locator('#world canvas').dispatchEvent('wheel',{deltaY:90,bubbles:true,cancelable:true});
  assert.equal(await page.locator('#quickbar .selected').getAttribute('data-slot'),'6');
  const selected=()=>page.locator('#quickbar .selected').getAttribute('title');
  await page.locator('#world canvas').dispatchEvent('wheel',{deltaY:-90,bubbles:true,cancelable:true});
  await page.waitForFunction(()=>document.querySelector('#quickbar .selected')?.dataset.slot==='5');
  assert.ok((await selected()).includes('Fumigène'));
  await page.keyboard.press('1');
  await page.waitForFunction(()=>document.querySelector('#quickbar .selected')?.dataset.slot==='0');
  await page.keyboard.press('e');
  assert.equal(await page.locator('#inventory-slots .gear-slot').count(),7);
  const items=page.locator('#inventory-slots .gear-slot');
  await items.last().dragTo(items.first());
  await page.waitForFunction(()=>document.querySelector('#inventory-slots .gear-slot')?.title.includes('Réseau de surveillance'));
  await page.locator('#atlas-close').click();
  await mkdir('artifacts',{recursive:true});
  await page.screenshot({path:'artifacts/equipements.png'});
  const visibility=await page.evaluate(()=>playtest.visibility());
  assert.ok(visibility.moving>.7);
  assert.equal(visibility.blocked,0);
  assert.equal(visibility.smoked,0);
  await page.screenshot({path:'artifacts/silhouette.png'});
  assert.equal(visibility.still,0);
  assert.equal(visibility.hiding,0);
  assert.equal(visibility.behind,0);
  await page.evaluate(()=>playtest.bearing());
  await page.locator('#field-compass[data-hunt]').waitFor({state:'visible'});
  await page.screenshot({path:'artifacts/traque-compacte.png'});
  await page.evaluate(()=>playtest.relay());
  const release=page.locator('#map-relay-confirm');
  assert.equal(await release.isDisabled(),true);
  await page.getByRole('button',{name:'La Gueule de Schiste',exact:true}).click();
  assert.equal(await release.isEnabled(),true);
  assert.match(await page.locator('#map-relay-note').textContent(),/Schiste.*\d+ m/);
  await page.screenshot({path:'artifacts/relais.png'});
  await release.click();
  await page.locator('#atlas').waitFor({state:'hidden'});
  await page.getByText('Préparation du décollage',{exact:true}).waitFor({state:'visible'});
  await page.reload();
  await page.locator('[data-mode=group]').click();
  await page.locator('#duel-size').selectOption('3');
  await page.locator('#duel-nickname').fill('Hôte');
  await page.locator('#duel-color').selectOption('3');
  await page.locator('#duel-create-form button[type=submit]').click();
  await page.locator('#duel-seats li').first().waitFor({state:'visible'});
  assert.equal(await page.locator('#duel-seat-color').inputValue(),'3');
  const code=new URL(page.url()).searchParams.get('room');
  async function guest(name){
    const peer=new WebSocket('ws://127.0.0.1:4178/api/duel',{origin:url});
    peers.push(peer);
    return new Promise((resolve,reject)=>{
      peer.on('error',reject);
      peer.on('open',()=>{
        peer.send(JSON.stringify({type:'hello',version:duelVersion,action:'join',code,nickname:name}));
        messages.push(setInterval(()=>{
          if(peer.readyState===WebSocket.OPEN) peer.send(JSON.stringify({type:'ping',echo:Date.now()}));
        },1000));
      });
      peer.on('close',(code,reason)=>reject(Error('Invité déconnecté · '+code+' · '+reason)));
      peer.on('message',buffer=>{
        const packet=JSON.parse(buffer);
        if(packet.type==='error') reject(Error(packet.code));
        if(packet.type==='ready') resolve({peer,slot:packet.slot});
      });
    });
  }
  const guests=[await guest('Sous-Bois'),await guest('Fougère')];
  for(const {peer} of guests) peer.send(JSON.stringify({type:'lobby-ready',value:true}));
  await page.locator('#duel-seats li').filter({hasText:'Fougère · Prêt'}).waitFor();
  await page.screenshot({path:'artifacts/salon-groupe.png'});
  await page.locator('#duel-ready').click();
  await page.locator('#group-score-toggle').waitFor({state:'visible',timeout:45000});
  for(const {slot,peer} of guests){
    const at=respawnPoint(slot,0,3);
    const packet=JSON.stringify({type:'pose',pose:[at.x,regionalHeight(at.x,at.z),at.z,at.yaw,0,8]});
    messages.push(setInterval(()=>{if(peer.readyState===WebSocket.OPEN) peer.send(packet);},200));
  }
  await page.waitForFunction(()=>playtest.remotePlayers().length===2);
  await page.keyboard.press('Tab');
  await page.locator('#group-scores li').last().waitFor({state:'visible'});
  assert.equal(await page.locator('#group-scores li').count(),3);
  assert.equal(await page.locator('#group-scores li').filter({hasText:'Sous-Bois'}).count(),1);
  assert.equal(await page.locator('#group-scores li').filter({hasText:'Fougère'}).count(),1);
  assert.equal(await page.locator('#group-scores li').filter({hasText:'· Sat'}).count(),1);
  await page.screenshot({path:'artifacts/classement-groupe.png'});
  assert.deepEqual(failures,[]);
  console.log('OK · cinq cases, numéros fixes, extrémités, ordre, visibilité et vol depuis la carte');
}finally{
  for(const timer of messages) clearInterval(timer);
  for(const peer of peers) peer.terminate();
  await browser?.close();
  server.kill();
}
