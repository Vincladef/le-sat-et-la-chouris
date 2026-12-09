import assert from 'node:assert/strict';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { spawn,execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const gameFile=new URL('../src/game.js',import.meta.url);
const source=await readFile(gameFile,'utf8');
const anchor='  return {\n    startDuel(room,slot,own){';
assert.ok(source.includes(anchor));
const fixture=`
    globalThis.playtest={
      fill(){
        session.credit(6000);
        for(const id of ['turbo','glider','binoculars','radar','sound','smoke','watch']) {
          if(!buy(id)) throw Error('Achat '+id);
        }
      },
      relay(){
        const from=sitesById.vallon;
        for(const id of ['vallon','charbonniers']) flags.sync(id,'player',session.state.seconds,1);
        const point=relayAnchor(from);
        prepare(point.x,point.z,point.yaw);
        movement.visit(point.x,point.z,point.yaw,0);
        movement.resume(false);
        chooseRelay({...point,id:from.id});
      },
      nearby(){
        search.sample=()=>{};
        search.sync([{kind:'near',width:Math.PI*2,age:0,life:5}],session.state.seconds);
      },
    };
`;
try{
  await writeFile(gameFile,source.replace(anchor,fixture+anchor));
  execFileSync(process.execPath,['build.mjs'],{stdio:'inherit'});
}finally{await writeFile(gameFile,source);}

const server=spawn(process.execPath,['dev.mjs'],{env:{...process.env,PORT:'4178'},stdio:'inherit'});
let browser;
try{
  const url='http://127.0.0.1:4178';
  for(let i=0;i<60;i++){
    if(await fetch(url).then(response=>response.ok).catch(()=>false)) break;
    await delay(250);
  }
  browser=await chromium.launch({args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1080,height:690}});
  const failures=[];
  page.on('pageerror',error=>failures.push(error.message));
  await page.goto(url);
  await page.locator('#enter').click();
  await page.locator('#field-compass').waitFor({state:'visible'});
  await page.evaluate(()=>playtest.fill());
  await page.waitForFunction(()=>document.querySelectorAll('#quickbar .gear-slot').length===5);
  const selected=()=>page.locator('#quickbar .selected').getAttribute('title');
  await page.locator('#world').dispatchEvent('wheel',{deltaY:-90,bubbles:true,cancelable:true});
  await page.waitForFunction(()=>document.querySelector('#quickbar .selected')?.title.includes('Réseau de surveillance'));
  assert.ok((await selected()).includes('Réseau de surveillance'));
  await page.keyboard.press('e');
  assert.equal(await page.locator('#inventory-slots .gear-slot').count(),7);
  const items=page.locator('#inventory-slots .gear-slot');
  await items.filter({hasText:'7'}).dragTo(items.first());
  await page.waitForFunction(()=>document.querySelector('#inventory-slots .gear-slot')?.title.includes('Réseau de surveillance'));
  await page.locator('#atlas-close').click();
  await page.evaluate(()=>playtest.nearby());
  await page.locator('#field-compass[data-near]').waitFor({state:'visible'});
  await mkdir('artifacts',{recursive:true});
  await page.screenshot({path:'artifacts/proximite.png'});
  await page.evaluate(()=>playtest.relay());
  const release=page.locator('#map-relay-confirm');
  assert.equal(await release.isDisabled(),true);
  await page.getByRole('button',{name:'L’Abri des charbonniers',exact:true}).click();
  assert.equal(await release.isEnabled(),true);
  assert.match(await page.locator('#map-relay-note').textContent(),/charbonniers.*\d+ m/);
  await page.screenshot({path:'artifacts/relais.png'});
  await release.click();
  await page.locator('#atlas').waitFor({state:'hidden'});
  await page.getByText('Préparation du décollage',{exact:true}).waitFor({state:'visible'});
  assert.deepEqual(failures,[]);
  console.log('OK · cinq cases, boucle molette, ordre, alerte de proximité et vol depuis la carte');
}finally{
  await browser?.close();
  server.kill();
}
