import * as T from 'three';
import { clamp } from './geometry.js';
import { sites } from './regions.js';
import { connectionCount, flagAnchor, flagDuration, flagReach, strategicFlag } from './territory-rules.js';

export const flagColors={neutral:'#f4d28e',player:'#60c7ff',rival:'#ff676b'};

const segments=10, rows=4;

export function territoryFlags(scene,movement,onCapture,{online,cancelOnline}){
  const flags=new Map();
  let objective=null;
  const postMaterial=new T.MeshBasicMaterial({color:'#3a3025'});
  const footMaterial=new T.MeshBasicMaterial({color:'#746651'});
  const finialMaterial=new T.MeshBasicMaterial({color:'#e4b46e'});
  const post=new T.CylinderGeometry(.07,.12,4.35,8);
  const foot=new T.CylinderGeometry(.58,.8,.39,7);
  const finial=new T.DodecahedronGeometry(.17);
  const marker=new T.RingGeometry(1.43,1.52,40);
  let current=null;

  function mesh(geometry,material,x,y,z){
    const node=new T.Mesh(geometry,material);
    node.position.set(x,y,z);
    return node;
  }

  for(const site of sites){
    const at=flagAnchor(site);
    const root=new T.Group();
    root.position.set(at.x,at.y,at.z);
    root.rotation.y=at.yaw;
    root.add(mesh(post,postMaterial,0,2.18,0),mesh(foot,footMaterial,0,.19,0),mesh(finial,finialMaterial,0,4.49,0));
    const geometry=new T.PlaneGeometry(2.42,1.34,segments,rows);
    const colors=[];
    for(let i=0;i<geometry.attributes.position.count;i++){
      const row=Math.floor(i/(segments+1)), col=i%(segments+1);
      const edge=col===0||col===segments||row===0||row===rows;
      const shade=edge?.42:(row+col)%3===0?.81:1;
      colors.push(shade,shade,shade);
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    const cloth=mesh(geometry,new T.MeshBasicMaterial({color:flagColors.neutral,side:T.DoubleSide,vertexColors:true}),0,3.54,0);
    const halo=mesh(marker,new T.MeshBasicMaterial({color:flagColors.neutral,side:T.DoubleSide,transparent:true,opacity:.43,depthWrite:false}),0,.043,0);
    halo.rotation.x=-Math.PI/2;
    root.add(cloth,halo);
    scene.add(root);
    flags.set(site.id,{id:site.id,name:site.name,...at,root,cloth,halo,owner:'neutral',revision:0,changed:-Infinity});
  }

  function closeTo(flag,player){
    return Math.hypot(flag.x-player.x,flag.z-player.z)<=flagReach&&Math.abs(flag.y-player.y)<2.1;
  }

  function near(player){
    if(current) return null;
    return [...flags.values()].find(flag=>flag.owner!=='player'&&closeTo(flag,player)&&movement.clearTo(flag.x,flag.y+1.4,flag.z))??null;
  }

  function start(flag,time){
    if(!flag||current) return false;
    current={flag,start:time,last:time,progress:0};
    return true;
  }

  function finish(flag,owner,time,revision){
    if(revision<=flag.revision) return false;
    flag.owner=owner;flag.revision=revision;flag.changed=time;
    if(current?.flag===flag) current=null;
    onCapture(flag,owner,revision);
    return true;
  }

  function step(time,player,canCapture,rival){
    if(current){
      if(!canCapture||!closeTo(current.flag,player)){current=null;if(online()) cancelOnline();}
      else if(!online()){
        const contested=!!rival&&closeTo(current.flag,rival);
        if(contested) current.start+=Math.max(0,time-(current.last??time));
        current.last=time;
        current.contested=contested;
        current.progress=clamp((time-current.start)/flagDuration(current.flag.owner==='neutral'),0,1);
        if(current.progress>=1){
          const flag=current.flag;
          finish(flag,'player',time,flag.revision+1);
        }
      }
    }
    const view=movement.view();
    for(const flag of flags.values()){
      flag.root.visible=Math.hypot(view.x-flag.x,view.z-flag.z)<260;
      if(!flag.root.visible) continue;
      const capturing=current?.flag===flag, progress=capturing?current.progress:1;
      const lower=capturing?progress<.46?progress/.46:(1-progress)/.54:0;
      const tint=capturing&&progress>=.46?(playerInk??flagColors.player):(flag.ink??flagColors[flag.owner]);
      flag.cloth.position.y=3.54-lower*2.35;
      flag.cloth.material.color.set(flag.id===objective?.id&&!capturing?'#eec467':tint);
      const vertices=flag.cloth.geometry.attributes.position;
      for(let j=0;j<=rows;j++) for(let i=0;i<=segments;i++){
        const s=i/segments, k=j*(segments+1)+i;
        const wave=Math.sin(time*3.1-s*5.7+j*.38);
        vertices.setXYZ(k,s*2.42+s*wave*.09,.67-j/rows*1.34+s*wave*.16,s*wave*.28+s*Math.sin(time*4.8-s*9)*.09);
      }
      vertices.needsUpdate=true;
      const burst=clamp(1-(time-flag.changed)/1.8,0,1);
      flag.halo.material.color.set(tint);
      flag.halo.material.opacity=capturing?.58+Math.sin(time*7)*.14:burst*.55+(flag.id===objective?.id? .46+Math.sin(time*2.7)*.12:.23);
      flag.halo.scale.setScalar(capturing?1.18+progress*.62:1+burst*.8);
    }
  }

  let playerInk;
  return {
    near,start,step,
    setPlayerColor(color){playerInk=color;},
    strategic:()=>objective,
    updateObjective(seed,cycle){objective=strategicFlag(seed,cycle);},
    controls:id=>flags.get(id)?.owner==='player',
    cancel(){if(current&&online()) cancelOnline();current=null;},
    onlineProgress(id,value,contested){if(current?.flag.id===id) Object.assign(current,{progress:value,contested});},
    onlineStop(id){if(current?.flag.id===id) current=null;},
    ownedCount:()=>[...flags.values()].filter(flag=>flag.owner==='player').length,
    links:()=>connectionCount(id=>flags.get(id)?.owner==='player'),
    owner:id=>flags.get(id)?.owner??'neutral',
    progress:()=>current&&{name:current.flag.name,value:current.progress,contested:current.contested},
    sync(id,owner,time,revision,ownerName,ownerSeat,ink){
      const flag=flags.get(id);
      if(!flag||!Number.isSafeInteger(revision)||flag.revision>=revision) return;
      Object.assign(flag,{ownerName,ownerSeat,ink});
      finish(flag,owner,time,revision);
    },
    receive({id,revision},time){
      const flag=flags.get(id);
      return !!flag&&Number.isSafeInteger(revision)&&finish(flag,'rival',time,revision);
    },
    signals:()=>[...flags.values()].map(({id,x,z,name,owner,ownerName,ownerSeat,changed,ink})=>({id,kind:'territory-flag',x,z,label:name,owner,ownerName,ownerSeat,changed,strategic:id===objective?.id,color:ink??flagColors[owner]})),
    reset(){current=objective=null;for(const flag of flags.values()) Object.assign(flag,{owner:'neutral',ownerName:null,ownerSeat:undefined,ink:null,revision:0,changed:-Infinity});},
  };
}
