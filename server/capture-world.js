import { Group } from 'three';
import { makeLandmarks } from '../src/landmarks.js';
import { makeStructures } from '../src/structures.js';
import { woodland } from '../src/nature.js';
import { regionalFlora } from '../src/regional-flora.js';
import { coreEdge, hideouts, regionalHeight, sectorSize, wetAt } from '../src/regions.js';
import { obstacleIndex } from '../src/spatial.js';

export function collisionHeight(x,z){
  const step=Math.max(Math.abs(x),Math.abs(z))<=coreEdge?1.5:4;
  const i=Math.floor(x/step),j=Math.floor(z/step),a=i*step,b=j*step;
  const u=x/step-i,v=z/step-j;
  const h=regionalHeight(a,b),right=regionalHeight(a+step,b),down=regionalHeight(a,b+step),far=regionalHeight(a+step,b+step);
  if((i+j)%2) return u>v?h+(right-h)*u+(far-right)*v:h+(far-down)*u+(down-h)*v;
  return u+v<1?h+(right-h)*u+(down-h)*v:far+(down-far)*(1-u)+(right-far)*(1-v);
}

export function captureGeometry(){
  const obstacles=obstacleIndex(), scene=new Group(), added=new Set();
  const flora=regionalFlora(true);
  woodland(scene,collisionHeight,obstacles,hideouts);
  const surfaces=[...makeStructures(scene,collisionHeight,obstacles),...makeLandmarks(scene,collisionHeight,obstacles).surfaces];
  scene.clear();
  function localSolids(x,z){
    const gx=Math.floor(x/sectorSize),gz=Math.floor(z/sectorSize), key=gx+','+gz;
    if(Math.max(Math.abs(x),Math.abs(z))>coreEdge&&!added.has(key)){
      added.add(key);
      for(const solid of flora.generate(null,gx,gz,0,collisionHeight,[])) obstacles.push(solid);
    }
    return obstacles.nearby(x,z);
  }
  function blocked(x,y,z){
    return [...localSolids(x,z)].some(obj=>{
      if(y<obj.bottom||y>obj.top) return false;
      if(obj.rockHeight) return y<obj.rockHeight(x,z);
      if(obj.contains) return obj.contains(x,z,y-.48,.02);
      if(obj.r!==undefined) return (x-obj.x)**2+(z-obj.z)**2<obj.r**2;
      return x>obj.left&&x<obj.right&&z>obj.front&&z<obj.back;
    });
  }
  function footing({x,z}){
    const solids=[...localSolids(x,z)];
    let y=Math.max(collisionHeight(x,z),wetAt(x,z)-.66);
    for(const surface of surfaces){
      if(x<surface.left||x>surface.right||z<surface.front||z>surface.back||surface.contains&&!surface.contains(x,z)) continue;
      y=Math.max(y,surface.getHeight(x,z));
    }
    for(const solid of solids) if(solid.rockHeight) y=Math.max(y,solid.rockHeight(x,z));
    if(y<=wetAt(x,z)+.03||blocked(x,y+1.55,z)) return null;
    const radius=.27;
    if(solids.some(obj=>{
      if(y>=obj.top-.105||y+1.55<=obj.bottom) return false;
      if(obj.rockHeight) return [[.22,0],[-.22,0],[0,.22],[0,-.22]].some(([a,b])=>obj.rockHeight(x+a,z+b)>y+.54);
      if(obj.contains) return obj.contains(x,z,y,radius);
      if(obj.r!==undefined) return (x-obj.x)**2+(z-obj.z)**2<(radius+obj.r)**2;
      return x>obj.left-radius&&x<obj.right+radius&&z>obj.front-radius&&z<obj.back+radius;
    })) return null;
    return {x,y,z};
  }
  return {blocked,footing,clear(from,to){
    const n=Math.ceil(Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z)/.32);
    for(let i=1;i<n;i++){
      const t=i/n,x=from.x+(to.x-from.x)*t,y=from.y+(to.y-from.y)*t,z=from.z+(to.z-from.z)*t;
      if(blocked(x,y,z)) return false;
    }
    return true;
  }};
}
