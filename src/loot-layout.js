import { random } from './geometry.js';
import { roadNear, roads, sites, wetAt, worldEdge, regionalHeight } from './regions.js';
import { coinValues, rewardsFor } from './economy.js';
import { duelSpawns } from './duel-rules.js';

export const wildCell=112;
const {small,large,pouch}=coinValues;
const lootId=(kind,x,z)=>kind+':'+x.toFixed(2)+':'+z.toFixed(2);
const nearStart=(x,z,radius)=>duelSpawns.some(spawn=>Math.hypot(x-spawn.x,z-spawn.z)<radius);
const inside=(x,z)=>Math.max(Math.abs(x),Math.abs(z))<=worldEdge-3;

export function eligibleGround(x,z){
  const y=regionalHeight(x,z);
  return y>=wetAt(x,z)+.30&&Math.abs(regionalHeight(x+.68,z)-y)<=1.16&&Math.abs(regionalHeight(x,z+.68)-y)<=1.16;
}

function generator(seed,emit,opening=false){
  const rng=random(seed);
  const coin=(x,z,value,authored=false,renew=false)=>{
    const spin=rng()*6.28;
    if(inside(x,z)&&(authored||!nearStart(x,z,62))) emit({id:lootId('coin',x,z),kind:'coin',x,z,value,authored,renew,spin,opening});
  };
  const chest=(x,z,chestType,authored=false)=>{
    const rare=chestType==='sealed'||chestType==='perched';
    const rewards=rewardsFor(rng(),rare,opening), spin=.25+(rng()-.5)*.64;
    if(!inside(x,z)||!authored&&nearStart(x,z,62)) return false;
    emit({id:lootId('chest',x,z),kind:'chest',x,z,chestType,authored,spin,rewards,opening});
    return true;
  };
  return {rng,coin,chest};
}

export function fixedLoot(seed){
  const list=[], emit=item=>list.push(item);
  for(const [slot,spawn] of duelSpawns.entries()){
    const {coin,chest}=generator(seed^4401,emit,true);
    const bearing=slot===0?.52:2.20;
    const point=(step,lateral=0)=>[spawn.x+Math.sin(bearing)*step+Math.cos(bearing)*lateral,
      spawn.z+Math.cos(bearing)*step-Math.sin(bearing)*lateral];
    for(const [distance,value] of [[4,small],[7,small],[10,small],[13,small],[16,large],[20,small],[24,small],
      [28,small],[33,large],[39,small],[43,small],[48,large],[52,small],[56,small]]) coin(...point(distance),value,true);
    chest(...point(22,2.4),'ordinary',true);
  }
  const {rng:rand,coin,chest}=generator(seed,emit);
  for(const [x,z,type] of [[305.3,-158.75,'perched'],[349.6,-153.3,'perched'],[638.8,752.7,'hidden']]){
    chest(x,z,type,true);
  }
    for(const [index,site] of sites.entries()){
      if(site.id==='vallon') continue;
      const [x,z,yaw]=site.view, c=Math.cos(yaw), s=Math.sin(yaw);
      for(let j=0;j<7;j++){
        const ahead=2.7+j*2.35+rand()*.63, side=(rand()-.5)*1.48;
        coin(x-s*ahead+c*side,z-c*ahead-s*side,j===6?large:small,false,j===2);
      }
      const side=rand()<.5?1:-1;
      const pack=6+rand()*6;
      if(index%7===1) coin(x-s*pack-c*side*2.5,z-c*pack+s*side*2.5,pouch);
    }
    for(const route of roads){
      for(let n=1;n<route.length;n++){
        const [x,z]=route[n-1], [xx,zz]=route[n];
        const span=Math.hypot(xx-x,zz-z);
        if(span<46 || rand()<.27) continue;
        const t=.28+rand()*.43;
        const ux=(xx-x)/span, uz=(zz-z)/span;
        const centerX=x+(xx-x)*t, centerZ=z+(zz-z)*t;
        const count=3+Math.floor(rand()*4);
        for(let i=0;i<count;i++){
          const side=(rand()-.5)*2.22, along=(i-count/2)*(1.13+rand()*.81);
          coin(centerX+along*ux+side*uz,centerZ+along*uz-side*ux,i===2?large:small,false,i===2&&rand()<.30);
        }
        if(rand()<.25) {
          const offset=(rand()<.5?-1:1)*(5+rand()*16);
          chest(centerX+uz*offset,centerZ-ux*offset,rand()<.54?'hidden':'ordinary');
        }else if(rand()<.13) coin(centerX-uz*3.5,centerZ+ux*3.5,pouch);
      }
    }
  return list;
}

export function wildLoot(seed,gx,gz){
  const list=[];
  const {rng,coin,chest}=generator(seed^Math.imul(gx,73856093)^Math.imul(gz,19349663),item=>list.push(item));
  const position=()=>[wildCell*(gx+.11+rng()*.78),wildCell*(gz+.11+rng()*.78)];
  for(let pocket=0;pocket<4;pocket++){
    const [x,z]=position();
    const angle=rng()*Math.PI*2;
    const count=6+Math.floor(rng()*4), cache=rng();
    for(let i=0;i<count;i++){
      const along=i*(1.9+rng()*1.35);
      const value=i===0||i===2||i===3&&cache<.38?large:i===count-1&&cache>.77?pouch:small;
      coin(x+Math.cos(angle)*along,z+Math.sin(angle)*along,value);
    }
  }
  if(rng()<.57){
    for(let attempt=0;attempt<5;attempt++){
      const [x,z]=position();
      if(roadNear(x,z).distance<11||!inside(x,z)||!eligibleGround(x,z)) continue;
      if(chest(x,z,rng()<.16?'sealed':'hidden')){
        if(rng()<.11) coin(x+4,z+3,pouch);
        break;
      }
    }
  }
  return list;
}

export function findLoot(seed,id,fixed){
  if(typeof id!=='string'||!/^(coin|chest):-?\d{1,3}\.\d{2}:-?\d{1,3}\.\d{2}$/.test(id)) return null;
  const authored=fixed.get(id);
  if(authored) return authored;
  const [,x,z]=id.split(':').map(Number);
  for(let gx=Math.floor((x-25)/wildCell);gx<=Math.floor((x+25)/wildCell);gx++){
    for(let gz=Math.floor((z-25)/wildCell);gz<=Math.floor((z+25)/wildCell);gz++){
      const found=wildLoot(seed,gx,gz).find(item=>item.id===id);
      if(found&&eligibleGround(found.x,found.z)) return found;
    }
  }
  return null;
}
