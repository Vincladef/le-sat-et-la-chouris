import * as T from 'three';
import { landscape, makeWater, start } from './land.js';
import { sky } from './materials.js';
import { woodland } from './nature.js';
import { makeStructures } from './structures.js';
import { makeEffects } from './effects.js';
import { explorer } from './explore.js';
import { largeWorld, regionalWater } from './sectors.js';
import { makeLandmarks } from './landmarks.js';
import { obstacleIndex } from './spatial.js';
import { onlineDuel } from './duel-client.js';
import { playableExpedition } from './game.js';
import { hideouts } from './regions.js';

function boot() {
  const host=document.querySelector('#world');
  const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setClearColor(0x758e7c);
  renderer.domElement.tabIndex=0;
  renderer.domElement.setAttribute('aria-label','Vue à la première personne');
  host.append(renderer.domElement);
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(54,1,.085,920);
  const dome=sky(scene);
  const terrain=landscape(scene);
  const obstacles=obstacleIndex();
  const region=largeWorld(scene,terrain,obstacles);
  region.arrive(start.x,start.z,start.yaw);
  const animateForest=woodland(scene,region.height,obstacles,hideouts);
  const floors=makeStructures(scene,terrain.height,obstacles);
  const landmarks=makeLandmarks(scene,region.height,obstacles);
  const water=makeWater(scene);
  const animateRegionalWater=regionalWater(scene);
  const animateAtmosphere=makeEffects(scene,water.streamX);
  const movement=explorer(camera,renderer.domElement,region.height,obstacles,[...floors,...landmarks.surfaces]);
  const duel=onlineDuel(scene);
  const game=playableExpedition(scene,movement,region.arrive,renderer.domElement,duel);
  duel.attach(game);
  let frame=0, previous=performance.now(), elapsed=0, contextLost=false;
  let resolution=1, sampleStart=previous, sampleFrames=0, stableSamples=0;

  function pixelRatio() {
    return Math.min(devicePixelRatio,1.42)*resolution;
  }

  function resize() {
    camera.aspect=innerWidth/Math.max(1,innerHeight);
    camera.fov=camera.aspect<.86?66:54;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(innerWidth,innerHeight);
  }

  function adjustResolution(now) {
    sampleFrames++;
    const duration=now-sampleStart;
    if(duration<1950) return;
    const rate=sampleFrames*1000/duration;
    sampleStart=now;
    sampleFrames=0;
    if(rate<52 && resolution>.76){
      resolution=Math.max(.76,resolution-.08);
      stableSamples=0;
      renderer.setPixelRatio(pixelRatio());
    }else if(rate>=59 && resolution<1){
      stableSamples++;
      if(stableSamples<4) return;
      resolution=Math.min(1,resolution+.04);
      stableSamples=0;
      renderer.setPixelRatio(pixelRatio());
    }else{
      stableSamples=0;
    }
  }

  function draw(now) {
    if(contextLost) return;
    const frameSeconds=Math.max(0,(now-previous)/1000);
    const delta=Math.min(frameSeconds,.047);
    previous=now;
    elapsed+=delta;
    movement.step(delta,Math.min(frameSeconds,.25));
    game.animate(now,elapsed);
    duel.step(now);
    region.animate(elapsed,camera.position,camera.rotation.y);
    animateForest(elapsed,camera.position);
    animateAtmosphere(elapsed);
    water.animate(elapsed);
    animateRegionalWater(elapsed);
    landmarks.animate(elapsed,camera.position);
    terrain.ground.uniforms.uTime.value=elapsed;
    dome.position.copy(camera.position);
    dome.material.uniforms.uTime.value=elapsed;
    renderer.render(scene,camera);
    adjustResolution(now);
    frame=requestAnimationFrame(draw);
  }

  window.addEventListener('resize',resize);
  document.addEventListener('visibilitychange',()=>{
    previous=sampleStart=performance.now();
    sampleFrames=0;
  });
  renderer.domElement.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    contextLost=true;
    cancelAnimationFrame(frame);
    movement.pause();
    const status=document.querySelector('#status');
    status.textContent='La carte attend le retour du rendu 3D.';
    status.hidden=false;
    document.querySelector('#enter').disabled=true;
  });
  renderer.domElement.addEventListener('webglcontextrestored',()=>{
    contextLost=false;
    previous=performance.now();
    document.querySelector('#status').hidden=true;
    document.querySelector('#enter').disabled=false;
    resize();
    frame=requestAnimationFrame(draw);
  });
  resize();
  frame=requestAnimationFrame(draw);
}

try { boot(); }
catch (error) {
  console.error(error);
  const status=document.querySelector('#status');
  document.querySelector('#enter-label').textContent='Carte indisponible';
  status.textContent='Impossible de démarrer la carte 3D. Essaie dans un navigateur avec WebGL 2 activé.';
  status.hidden=false;
}

