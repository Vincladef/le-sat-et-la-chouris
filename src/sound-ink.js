import * as T from 'three';

const ink='#201a19';
const palettes={sat:['#ffe6ad','#eab16d'],chouris:['#ffe0ce','#ff987e']};
const styles={
  step:{power:1,life:560,rays:3,lift:2.05},
  rush:{power:1.25,life:650,rays:4,lift:2.25},
  jet:{power:1.55,life:790,rays:5,lift:2.4},
  burst:{power:1.72,life:860,rays:6,lift:2.05},
  tap:{power:.91,life:560,rays:3,lift:1.45},
};
const cueIntervals={step:1750,rush:1050,jet:1250};
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const polar=(r,a)=>[r*Math.cos(a),r*Math.sin(a)];

function styleOf(sound){
  if(sound.kind==='sprint'||sound.kind==='turbo'||sound.kind==='landing') return 'rush';
  if(sound.family==='step') return 'step';
  if(['jetpack','glider'].includes(sound.kind)) return 'jet';
  if(['explosion','flare','blast','shock','radarExact','portal','banish'].includes(sound.kind)) return 'burst';
  return 'tap';
}

function arc(radius,from,to,offset){
  return Array.from({length:9},(_,i)=>{
    const a=from+(to-from)*i/8;
    return polar(radius*(1+.022*Math.sin(i*2.7+offset)),a);
  });
}

function ribbons(paths,stroke){
  const positions=[],indices=[];
  for(const [points,width] of paths){
    const start=positions.length/3, last=points.length-1;
    for(let i=0;i<=last;i++){
      const [x,y]=points[i], [ax,ay]=points[Math.max(0,i-1)], [bx,by]=points[Math.min(last,i+1)];
      const dx=bx-ax,dy=by-ay,d=Math.hypot(dx,dy)||1;
      const taper=i===0||i===last?.32:i===1||i===last-1?.79:1;
      const weight=(width+stroke)*taper*(.9+.11*Math.sin(i*1.65+width*60));
      positions.push(x-dy/d*weight,y+dx/d*weight,0,x+dy/d*weight,y-dx/d*weight,0);
      if(i){
        const k=start+i*2;
        indices.push(k-2,k-1,k,k,k-1,k+1);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  return geometry;
}

function drawing(style,near){
  const paths=[];
  const radius=near?.52:.83;
  for(let i=0;i<3;i++){
    const a=.39+i*2.05;
    paths.push([arc(radius,a,a+(near?.53:.86),i),near?.026:.033]);
    paths.push([arc(radius+.20,a+.17,a+(near?.52:.72),i+3),.015]);
  }
  for(let i=0;i<style.rays;i++){
    const a=.19+i*Math.PI*2/style.rays, r=radius+.24+(i%2)*.08;
    paths.push([[polar(r-.07,a+.045),polar(r+.09,a),polar(r+.24+(i%3)*.035,a-.025)],.027]);
  }
  if(near){
    let glyph;
    if(style===styles.jet) glyph=[[-.12,.28],[.09,.24],[.02,.04],[.18,.06],[-.11,-.29],[-.04,-.06],[-.19,-.08],[-.12,.28]];
    else if(style===styles.burst) glyph=Array.from({length:11},(_,i)=>polar(i%2?.13:.31,i*Math.PI/5+Math.PI/2));
    else glyph=[[-.20,-.06],[-.08,.12],[-.027,.065],[.05,.26],[.12,.065],[.21,.11],[.16,-.11],[.04,-.21],[-.20,-.06]];
    paths.push([glyph,.056]);
  }
  return [ribbons(paths,.043),ribbons(paths,0)];
}

// Each stamp owns a fixed estimate. Neither the actor nor its current transform enters this renderer.
export function soundInk(scene,ground){
  const layer=new T.Group();
  layer.name='Indices sonores';
  scene.add(layer);
  const designs=new Map();
  const pool=Array.from({length:10},()=>{
    const root=new T.Group();
    const options={transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide};
    const outline=new T.Mesh(undefined,new T.MeshBasicMaterial({...options,color:ink}));
    const pigment=new T.Mesh(undefined,new T.MeshBasicMaterial(options));
    pigment.position.z=.006;
    root.add(outline,pigment);
    root.visible=false;
    layer.add(root);
    return {root,outline,pigment,until:-Infinity};
  });
  const continuous=new Map();
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

  function show(sound,listener,role,now,nearby=false){
    if(sound.precision!=='near'&&sound.precision!=='area') return;
    const {x,z,uncertainty}=sound;
    if(![x,z,uncertainty,sound.volume,sound.clarity].every(Number.isFinite)||uncertainty<=0) return;
    const distance=Math.hypot(x-listener.x,z-listener.z);
    if(distance>225) return;
    const key=styleOf(sound), style=styles[key];
    const ordinary=sound.family==='step'&&!sound.highlight;
    const near=sound.precision==='near'&&sound.clarity>=.5&&distance<=55&&!(nearby&&ordinary);
    if(sound.continuous){
      const interval=cueIntervals[key]??1150;
      if(now-(continuous.get(key)??-Infinity)<interval+(nearby&&ordinary?450:0)) return;
      continuous.set(key,now);
    }
    const stamp=pool.find(entry=>entry.until<=now)??pool.reduce((a,b)=>a.until<b.until?a:b);
    const design=key+':'+near;
    if(!designs.has(design)) designs.set(design,drawing(style,near));
    [stamp.outline.geometry,stamp.pigment.geometry]=designs.get(design);
    stamp.pigment.material.color.set(palettes[role==='sat'?'sat':'chouris'][near?0:1]);
    const base=ground(x,z);
    const height=Number.isFinite(sound.heightBand)?sound.heightBand:0;
    stamp.root.position.set(x,base+height+style.lift+(near?0:Math.min(3.2,uncertainty*.055)),z);
    stamp.root.visible=false;
    stamp.started=now;
    stamp.until=now+style.life;
    stamp.active=clamp(.53+sound.volume*.48,.6,.98)*(near?1:.86);
    stamp.scale=near?clamp(.74+distance*.029,.87,2.1)*style.power:
      clamp(1.35+distance*.036+uncertainty*.071,2.8,9.3)*style.power;
  }

  function step(now,view,visible){
    layer.visible=visible;
    const calm=reduced?.matches||globalThis.document?.body.hasAttribute('data-low-light');
    for(const stamp of pool){
      const live=visible&&now<stamp.until;
      stamp.root.visible=live;
      if(!live) continue;
      const t=clamp((now-stamp.started)/(stamp.until-stamp.started),0,1);
      const a=stamp.active*(1-t*t)*Math.min(1,.54+t*5);
      stamp.outline.material.opacity=a;
      stamp.pigment.material.opacity=a;
      stamp.root.rotation.set(view.pitch??0,view.yaw??0,calm?0:Math.sin(t*23)*.052*(1-t),'YXZ');
      stamp.root.scale.setScalar(stamp.scale*(calm?1:.83+.30*(1-(1-t)**3)));
    }
  }

  return {show,step,clear(){
    continuous.clear();
    for(const stamp of pool){stamp.until=-Infinity;stamp.root.visible=false;}
  }};
}
