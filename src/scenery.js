import * as T from 'three';
import { Geometry, addMesh, clamp, color, mix, random, tau, v } from './geometry.js';
import { inkMaterial } from './materials.js';
import { branch, instances, makeFir, stone, tuft } from './nature.js';
import { reeds } from './regional-flora.js';
import { rockCollider } from './rock-collision.js';

const pigment={
  fir:color('#604337'), oak:color('#987450'), beige:color('#a88961'),
  dark:color('#493a34'), slate:color('#4b6260'), red:color('#995745'),
  iron:color('#43524b'), bone:color('#ceb18a'), mortar:color('#877969'),
  gold:color('#e9b56b'), wine:color('#945346'), paper:color('#d5b686'),
};

export function sceneryKit(scene,height,obstacles) {
  const wood=inkMaterial({kind:1});
  const rock=inkMaterial({kind:3});
  const cloth=inkMaterial({kind:2,twoSided:true});
  const outline=inkMaterial({outline:.044});
  const firInk=inkMaterial({kind:2,wind:.018});
  const barkInk=inkMaterial({kind:1,wind:.010});
  const firOutline=inkMaterial({outline:.074,wind:.018});
  const understoryInk=inkMaterial({kind:4,wind:.16,twoSided:true});
  const rocks=[stone(217,0),stone(415,1),stone(57,0),stone(78,1)];
  const giantModels=[makeFir(51,0),makeFir(90,1),makeFir(129,2),makeFir(168,3)];
  const herbs=[tuft(12,0),tuft(56,1),tuft(59,2),reeds()];
  const surfaces=[];
  const inkEdges=[];

  function site() {
    const timber=new Geometry(), stonework=new Geometry(), fabric=new Geometry();
    const group=new T.Group();
    scene.add(group);
    return { timber,stonework,fabric,group, finish() {
      for(const [model,material] of [[timber,wood],[stonework,rock],[fabric,cloth]]){
        if(!model.positions.length) continue;
        const geo=model.make();
        addMesh(group,geo,material);
        if(material!==cloth){
          const edge=addMesh(group,geo,outline);
          geo.computeBoundingSphere();
          inkEdges.push([edge,geo.boundingSphere]);
        }
      }
    }};
  }

  function walls(left,right,front,back,bottom,top) { obstacles.push({left,right,front,back,bottom,top}); }
  function platform(left,right,front,back,y) {surfaces.push({left,right,front,back,getHeight:()=>y});}
  function pillar(x,z,r,bottom,top) {obstacles.push({x,z,r,bottom,top});}

  function landscapeRocks(batch,stones,seed=10) {
    const rand=random(seed);
    const groups=Array.from({length:rocks.length},()=>[]);
    for(const [x,z,width,rise,depth,dye,angle=0,base=null,collide=true] of stones){
      const y=(base??height(x,z))+rise*.24;
      const model=Math.floor(rand()*rocks.length);
      const points={x,y,z,sx:width,sy:rise,sz:depth,tint:color(dye),angle};
      groups[model].push(points);
      if(collide) obstacles.push(rockCollider(rocks[model],points));
    }
    groups.forEach((points,index)=>{
      if(!points.length) return;
      instances(batch.group,rocks[index],rock,points).userData.mimic=true;
      const edges=instances(batch.group,rocks[index],outline,points);
      inkEdges.push([edges,edges.boundingSphere]);
    });
  }

  function giants(batch,records){
    for(const [x,z,size,model,tint] of records) {
      const [trunk,leaf]=giantModels[model%giantModels.length];
      const y=height(x,z);
      const points=[{x,y:y-.21,z,sx:size*1.14,sy:size,sz:size*1.14,tint:color(tint),angle:model*.87}];
      instances(batch.group,trunk,barkInk,points);
      instances(batch.group,leaf,firInk,points);
      const edges=instances(batch.group,leaf,firOutline,points);
      inkEdges.push([edges,edges.boundingSphere]);
      obstacles.push({x,z,r:.50*size,bottom:y-.25,top:y+size*13,tree:true});
    }
  }

  function undergrowth(batch,patches,seed=12,scale=1){
    const rand=random(seed);
    const clusters=Array.from({length:herbs.length},()=>[]);
    for(const [x,z,r,count,model,dye,water=null] of patches) {
      for(let j=0;j<count;j++){
        const a=rand()*tau, d=Math.sqrt(rand())*r;
        const px=x+Math.cos(a)*d,pz=z+Math.sin(a)*d;
        const s=(.55+rand()**1.15*1.72)*(model===3?1.17:1)*scale;
        if(water!==null && surfaces.some(({left,right,front,back,contains,getHeight})=>
          px>left-.4&&px<right+.4&&pz>front-.4&&pz<back+.4&&(!contains||contains(px,pz))&&
          getHeight(px,pz)<water+2.7)) continue;
        const py=water===null?height(px,pz)-.055:Math.max(height(px,pz)-.06,water-.21);
        const tint=color(dye).multiplyScalar(.73+rand()*.45);
        clusters[model].push({x:px,y:py,z:pz,angle:rand()*tau,sx:s,sy:s,sz:s,tint});
      }
    }
    clusters.forEach((points,index)=>{
      if(points.length) instances(batch.group,herbs[index],understoryInk,points).userData.mimic=true;
    });
  }

  function deck(batch,x,z,w,d,y,seed=11,tall=false) {
    const rand=random(seed);
    const t=batch.timber;
    const count=Math.ceil(w/.57);
    for(let i=0;i<count;i++){
      const px=x-w/2+w*(i+.5)/count;
      t.box(px,y-.095,z,w/count-.025,.19,d,pigment.oak.clone().lerp(pigment.beige,rand()*.45)
        .multiplyScalar(.76+rand()*.35));
    }
    for(const s of [-1,1]) {
      t.beam(v(x-w*.52,y-.23,z+s*d*.38),v(x+w*.52,y-.23,z+s*d*.38),.25,.25,pigment.fir);
      for(const n of [-1,1]){
        const xx=x+w*.40*n,zz=z+s*d*.38;
        const h=height(xx,zz);
        const foot=Math.min(h-.42,y-.72);
        t.beam(v(xx,foot,zz),v(xx+n*.13,y-.07,zz),tall?.58:.33,tall?.59:.36,pigment.fir,.81);
        if(tall){
          const tint=pigment.oak;
          t.beam(v(xx,foot-.3,zz),v(xx,foot+1.1,zz),.98,1.04,pigment.mortar);
          for(let level=foot+2.9;level<y-1;level+=6.3){
            const upper=Math.min(y-.27,level+6.3), offset=n*w*.80;
            t.beam(v(xx-offset,level,zz),v(xx,upper,zz),.29,.34,tint);
            t.beam(v(xx,level,zz),v(xx-offset,level,zz),.28,.34,pigment.fir);
            t.beam(v(xx,level,zz),v(xx,upper,zz-s*d*.76),.22,.27,pigment.fir);
          }
        }
      }
    }
    platform(x-w/2,x+w/2,z-d/2,z+d/2,y);
  }

  function rails(batch,a,b,y=1.04){
    const t=batch.timber, ax=v(...a),bx=v(...b);
    const span=ax.distanceTo(bx);
    const count=Math.max(2,Math.ceil(span/2.5));
    const top=ax.clone().add(v(0,y,0)),end=bx.clone().add(v(0,y,0));
    t.beam(top,end,.14,.161,pigment.fir);
    t.beam(ax.clone().lerp(top,.46),bx.clone().lerp(end,.46),.078,.12,pigment.oak);
    for(let i=0;i<=count;i++){
      const point=ax.clone().lerp(bx,i/count);
      t.beam(point.clone().add(v(0,-.12,0)),point.clone().add(v(0,y+.045,0)),.15,.16,pigment.fir);
    }
    barrier(ax.x,ax.z,bx.x,bx.z,()=>ax.y,y,.09);
  }

  function barrier(x,z,xx,zz,bottom,height,thickness=.39) {
    const dx=xx-x,dz=zz-z,span=dx*dx+dz*dz;
    const low=bottom(x,z),high=bottom(xx,zz);
    obstacles.push({
      left:Math.min(x,xx)-thickness,right:Math.max(x,xx)+thickness,
      front:Math.min(z,zz)-thickness,back:Math.max(z,zz)+thickness,
      bottom:Math.min(low,high)-2,top:Math.max(low,high)+height+2,
      contains(px,pz,py,radius) {
        const t=clamp(((px-x)*dx+(pz-z)*dz)/span,0,1);
        const sx=x+dx*t,sz=z+dz*t,base=bottom(sx,sz);
        return (px-sx)**2+(pz-sz)**2<(radius+thickness)**2&&py>base-1.6&&py<base+height-.055;
      },
    });
  }

  function groundApproach(x,z,y,dx,dz,reach,width){
    const farX=x+dx*reach,farZ=z+dz*reach;
    const start=height(farX,farZ)+.13;
    const count=Math.ceil(reach/5.5);
    return Array.from({length:count+1},(_,i)=>{
      const progress=i/count, px=mix(farX,x,progress),pz=mix(farZ,z,progress);
      if(i===0) return [px,start,pz];
      if(i===count) return [x,y,z];
      const side=width*.43;
      const terrain=Math.max(height(px,pz),height(px-dz*side,pz+dx*side),height(px+dz*side,pz-dx*side));
      return [px,Math.max(mix(start,y,progress),terrain+.24),pz];
    });
  }

  function crossing(batch,points,width,{sag=0,railing=true,style='wood',seed=21,tallSupports=false}={}) {
    const rand=random(seed), t=batch.timber, s=batch.stonework;
    for(let i=1;i<points.length;i++){
      const [x,y,z]=points[i-1], [xx,yy,zz]=points[i];
      const dx=xx-x, dz=zz-z;
      const span=Math.hypot(dx,dz), sx=-dz/span, sz=dx/span;
      const fall=a=>mix(y,yy,a)-Math.sin(Math.PI*a)*sag;
      const at=(a,side=0)=>v(x+dx*a+sx*side,fall(a),z+dz*a+sz*side);
      const count=Math.ceil(span/(style==='stone'?1.08:.50));
      for(let j=0;j<count;j++){
        const a=(j+.5)/count;
        const cent=at(a).add(v(0,style==='stone'?-.20:-.10,0));
        const half=width*(.50+(rand()-.5)*.032);
        const start=cent.clone().add(v(sx*half,0,sz*half));
        const end=cent.clone().add(v(-sx*half,0,-sz*half));
        const stain=(style==='stone'?pigment.mortar:pigment.oak).clone().multiplyScalar(.78+rand()*.40);
        (style==='stone'?s:t).beam(start,end,span/count*.99,style==='stone'?.39:.18,stain);
      }
      const pieces=Math.ceil(span/2.55);
      for(const side of [-1,1]) {
        const offset=side*width*.49;
        for(let j=0;j<pieces;j++){
          const a=j/pieces,b=(j+1)/pieces;
          const p=at(a,offset),q=at(b,offset);
          if(style==='wood') t.beam(p.clone().add(v(0,-.26,0)),q.clone().add(v(0,-.26,0)),.18,.24,pigment.fir);
          if(!railing) continue;
          const rise=a=>1.03+sag*.33*Math.pow(Math.abs(a*2-1),3);
          const top=p.clone().add(v(0,rise(a),0)),end=q.clone().add(v(0,rise(b),0));
          t.beam(top,end,.082,.09,pigment.fir);
          t.beam(p.clone().add(v(0,.52,0)),q.clone().add(v(0,.52,0)),.051,.045,pigment.oak);
          t.beam(p.clone().add(v(0,-.19,0)),top,.115,.119,pigment.fir);
          if(j===pieces-1) t.beam(q.clone().add(v(0,-.19,0)),end,.115,.119,pigment.fir);
        }
      }
      if((span>5||tallSupports)&&sag<.02){
        for(let j=0;j<=Math.floor(span/7.5);j++){
          const progress=Math.min(.97,(j*7.5+.55)/span);
          for(const side of [-1,1]){
            const p=at(progress,side*width*.37);
            const ground=height(p.x,p.z);
            if(p.y-ground<.46||p.y-ground>18&&!tallSupports) continue;
            const bottom=v(p.x,ground-.66,p.z);
            t.beam(bottom,p.clone().add(v(0,-.08,0)),tallSupports?.36:.25,tallSupports?.39:.26,pigment.fir,.91);
          }
        }
      }
      const pad=width*.51;
      const coords=(px,pz)=>[(px-x)*dx/span**2+(pz-z)*dz/span**2,(px-x)*sx+(pz-z)*sz];
      surfaces.push({
        left:Math.min(x,xx)-pad,right:Math.max(x,xx)+pad,front:Math.min(z,zz)-pad,back:Math.max(z,zz)+pad,
        contains(px,pz){
          const [a,side]=coords(px,pz);
          return a>=-.031&&a<=1.031&&Math.abs(side)<=width*.53;
        },
        getHeight(px,pz){return fall(clamp(coords(px,pz)[0],0,1));},
      });
      if(railing) {
        for(const side of [-1,1]) {
          obstacles.push({
            left:Math.min(x,xx)-pad-.18,right:Math.max(x,xx)+pad+.18,front:Math.min(z,zz)-pad-.18,back:Math.max(z,zz)+pad+.18,
            bottom:Math.min(y,yy)-sag-.14,top:Math.max(y,yy)+1.55,
            contains(px,pz,py,radius) {
              const [a,across]=coords(px,pz);
              const floor=fall(clamp(a,0,1));
              return a>.026&&a<.974&&Math.abs(across-side*width*.50)<radius+.065&&py>floor-.22&&py<floor+.91;
            },
          });
        }
      }
    }
  }

  function cabin(batch,x,z,options={}) {
    const {w=4.2,d=3.1,rotate=0,door=true,cladding='#9c7854',roof='#65675b',
      heightScale=1,porch=true,seed=42}=options;
    const t=batch.timber,s=batch.stonework, trim=pigment.dark;
    const rand=random(seed), cos=Math.cos(rotate),sin=Math.sin(rotate);
    const terrain=(u,vv)=>height(x+u*cos+vv*sin,z-u*sin+vv*cos);
    const samples=[];
    for(let i=-2;i<=2;i++) for(let j=-2;j<=2;j++) samples.push(terrain(w*i/2,d*j/2));
    const root=options.y??Math.max(...samples), y=root+.20;
    const wallColor=color(cladding), roofColor=color(roof);
    const h=3.09*heightScale, peak=h+(w*.52+.41)*heightScale;
    const p=(a,b,c)=>v(x+a*cos+c*sin,y+b,z-a*sin+c*cos);
    function plank(model,u,vertical,vv,width,rise,depth,shade){
      const first=model.positions.length;
      model.beam(p(u,vertical-rise/2,vv),p(u,vertical+rise/2,vv),width,depth,shade);
      if(Math.abs(sin)>.5 && width!==depth){
        const center=p(u,vertical,vv);
        for(let i=first;i<model.positions.length;i+=3){
          const px=model.positions[i]-center.x,pz=model.positions[i+2]-center.z;
          model.positions[i]=center.x+pz;
          model.positions[i+2]=center.z-px;
          const nx=model.normals[i],nz=model.normals[i+2];
          model.normals[i]=nz; model.normals[i+2]=-nx;
        }
      }
    }
    function region(u0,u1,v0,v1,apply) {
      const a=p(u0,0,v0),b=p(u1,0,v1);
      apply(Math.min(a.x,b.x),Math.max(a.x,b.x),Math.min(a.z,b.z),Math.max(a.z,b.z));
    }
    const box=(...args)=>plank(t,...args);
    plank(s,0,-.33,0,w*2+.27,.64,d*2+.23,pigment.mortar);
    if(options.y===undefined){
      for(const side of [-1,1]){
        for(let i=0;i<Math.ceil(w*2);i++){
          const n=Math.ceil(w*2), u=w*((i+.5)*2/n-1);
          const bottom=terrain(u,side*d)-.28;
          const rise=y-.25-bottom;
          if(rise>0) plank(s,u,bottom-y+rise*.5,side*d,w*2/n+.045,rise,.36,
            pigment.mortar.clone().multiplyScalar(.82+rand()*.28));
        }
        for(let i=0;i<Math.ceil(d*2);i++){
          const n=Math.ceil(d*2), vv=d*((i+.5)*2/n-1);
          const bottom=terrain(side*w,vv)-.28;
          const rise=y-.25-bottom;
          if(rise>0) plank(s,side*w,bottom-y+rise*.5,vv,.34,rise,d*2/n+.045,
            pigment.mortar.clone().multiplyScalar(.81+rand()*.28));
        }
      }
    }else{
      for(const u of [-w*.83,w*.83]) for(const vv of [-d*.78,d*.78]){
        const bottom=terrain(u,vv)-.4;
        if(bottom<y-.25) t.beam(p(u,bottom-y,vv),p(u,-.19,vv),.36,.40,pigment.fir);
      }
    }
    box(0,-.05,0,w*2+.12,.14,d*2+.10,pigment.oak);
    const levels=Math.round(h/.34), row=h/levels;
    const wx=w*.57, window=.72;
    for(let j=0;j<levels;j++){
      const at=(j+.5)*row;
      const shade=wallColor.clone().multiplyScalar(.85+rand()*.24);
      box(0,at,-d,w*2,row*.961,.29,shade);
      for(const side of [-1,1]){
        box(side*w,at,0,.28,row*.955,d*2,shade);
        const gap=door?.82:0;
        const from=gap,to=wx-window;
        box(side*(from+to)/2,at,d,Math.max(to-from,.13),row*.943,.28,shade);
        const right=wx+window;
        box(side*(right+w)/2,at,d,w-right,row*.95,.28,shade);
        if(at<h*.30||at>h*.68) box(side*wx,at,d,window*2,row*.962,.28,shade);
      }
      if(door&&at>2.05) box(0,at,d,1.66,row*.98,.29,shade);
    }
    if(door){
      for(const side of [-1,1]) box(side*.85,1.02,d+.18,.17,2.13,.14,trim);
      box(0,2.12,d+.19,1.89,.16,.15,trim);
    }

    for(const side of [-1,1]){
      const zz=side*d;
      for(let i=-Math.floor(w/.32);i<=Math.floor(w/.32);i++){
        const u=.32*i;
        const b=(peak-h)*(1-Math.abs(u)/w);
        if(b>.035) box(u,h+b/2-.034,zz,.316,b+.064,.24,wallColor.clone().multiplyScalar(.81+rand()*.24));
      }
      for(const sign of [-1,1]){
        box(sign*w,h*.5,zz+side*.045,.23,h+.15,.23,trim);
        const edge=d+.46;
        t.beam(p(0,peak+.03,side*edge),p(sign*(w+.55),h-.29,side*edge),.19,.25,trim);
        const u=sign*wx;
        const vp=d+.165;
        if(side===1){
          box(u,h*.49,vp,window*2+.12,h*.43,.08,trim);
          box(u,h*.49,vp+.051,window*1.78,h*.34,.072,seed%2===0?color('#d6a461'):color('#84a59a'));
          box(u,h*.49,vp-.21,window*1.80,h*.34,.085,color('#866342'));
          box(u,h*.49,vp+.105,.082,h*.37,.08,trim);
          box(u,h*.49,vp+.106,window*1.84,.077,.087,trim);
          box(u,h*.266,vp+.14,window*2+.23,.12,.43,pigment.beige);
        }
      }
    }

    const slats=Math.ceil((d*2+.91)/.39);
    for(let i=0;i<slats;i++){
      const zz=-d-.455+(i+.5)*(d*2+.91)/slats;
      for(const side of [-1,1]){
        const shade=roofColor.clone().multiplyScalar(.72+rand()*.46);
        t.beam(p(0,peak,zz),p(side*(w+.57),h-.27,zz),.393,.141,shade);
        if(i%3===0) t.beam(p(0,peak+.096,zz-.19),p(side*(w+.57),h-.19,zz-.19),.038,.052,trim);
      }
    }
    t.beam(p(0,peak+.09,-d-.52),p(0,peak+.09,d+.52),.22,.19,roofColor.clone().multiplyScalar(.72));
    const stack=peak-(peak-h)*.31;
    for(let j=0;j<9;j++) plank(s,-w*.46,stack-.71+j*.181,-d*.42,.73+(j%3)*.07,.171,.81,pigment.mortar.clone().multiplyScalar(.79+rand()*.30));
    plank(s,-w*.46,stack+.97,-d*.42,.97,.15,1.01,trim);

    if(porch) {
      const zBack=d+1.23;
      for(let i=0;i<Math.floor(w*5);i++){
        const a=-w+(i+.5)/Math.floor(w*5)*w*2;
        box(a,-.032,d+.61,w*2/Math.floor(w*5)-.021,.17,1.42,pigment.oak.clone().multiplyScalar(.81+rand()*.30));
        t.beam(p(a,h-.33,d-.14),p(a,h-.82,zBack+.18),.405,.116,roofColor.clone().multiplyScalar(.8+rand()*.27));
      }
      t.beam(p(-w-.2,h-.83,zBack+.18),p(w+.2,h-.83,zBack+.18),.17,.155,trim);
      for(const side of [-1,1]){
        const u=side*(w-.29), ground=terrain(u,zBack)-.28-y;
        t.beam(p(u,Math.min(ground,-.10),zBack),p(u,h-.83,zBack),.18,.18,trim);
      }
    }
    if(door&&options.y===undefined){
      const lip=d+(porch?1.18:.05), rise=y-terrain(0,lip+.45);
      if(rise>.32){
        const reach=Math.min(8,Math.max(1.6,rise*2.35)), foot=lip+reach;
        const a=p(0,.026,lip);
        crossing(batch,groundApproach(a.x,a.z,a.y,sin,cos,foot-lip,1.54),1.54,{railing:rise>1,seed:seed+5});
      }
    }
    box(-w+.49,.36,-d*.13,.54,.66,Math.min(2,d),pigment.fir);
    box(-w+.49,.72,-d*.13,.65,.14,Math.min(2.12,d+.12),pigment.oak);
    box(w-.47,.48,-d+.56,.69,.94,.75,pigment.beige);
    box(w-.48,1.36,-d+.16,.91,.12,.43,pigment.fir);
    for(let i=0;i<4;i++) box(w-.76+i*.17,1.55,-d+.17,.118,.28,.22,
      [pigment.wine,pigment.slate,pigment.iron,pigment.gold][i]);
    box(0,.08,-d+.64,Math.min(2.3,w),.14,.91,pigment.dark);
    box(-.48,.57,-d+.53,.30,.87,.38,pigment.mortar);
    region(-w,w,-d,d+(porch?1.26:0),(a,b,c,d)=>platform(a,b,c,d,y+.03));
    const wall=(a,b,c,d)=>region(a,b,c,d,(u,v,x,z)=>walls(u,v,x,z,y-.5,y+h));
    wall(-w-.16,-w+.14,-d,d);
    wall(w-.14,w+.16,-d,d);
    wall(-w,w,-d-.15,-d+.15);
    if(door){wall(-w,-.81,d-.15,d+.15);wall(.81,w,d-.15,d+.15);}
    else wall(-w,w,d-.15,d+.15);
  }

  function watchtower(batch,x,z,deckY,width=4.8){
    const t=batch.timber, h=height(x,z), near=width*.45;
    deck(batch,x,z,width,width,deckY,217,true);
    rails(batch,[x-near,deckY,z-near],[x-near,deckY,z+near]);
    rails(batch,[x+near,deckY,z-near],[x+near,deckY,z+near]);
    rails(batch,[x-near,deckY,z-near],[x+near,deckY,z-near]);
    rails(batch,[x-near,deckY,z+near],[x-1.47,deckY,z+near]);
    rails(batch,[x+1.47,deckY,z+near],[x+near,deckY,z+near]);
    lookoutShelter(batch,x,z-1.15,deckY,width*.76,width*.57,143);
    lantern(batch,x+near-.45,deckY,z+near-.42,217);
    const reach=4+Math.max(3,deckY-h)*2.65;
    crossing(batch,groundApproach(x,z+near-.19,deckY,0,1,reach,2.50),2.50,{seed:68,tallSupports:true});
  }

  function lookoutShelter(batch,x,z,deckY,width,depth,seed){
    const rand=random(seed), t=batch.timber;
    const eave=deckY+2.96, rise=deckY+4.19;
    for(const u of [-1,1]) for(const vv of [-1,1]){
      const px=x+u*width*.43,pz=z+vv*depth*.45;
      t.beam(v(px,deckY-.14,pz),v(px,eave,pz),.22,.26,pigment.fir);
      t.beam(v(px,deckY+2.31,pz),v(px-u*.72,eave,pz),.115,.15,pigment.oak);
    }
    for(const side of [-1,1]) for(let i=0;i<14;i++){
      const zz=z-depth*.61+(i+.5)*depth*1.22/14;
      t.beam(v(x,rise,zz),v(x+side*width*.58,eave,zz),depth*.089,.16,
        pigment.slate.clone().multiplyScalar(.77+(i*19%13)*.026));
    }
    t.beam(v(x,rise+.07,z-depth*.64),v(x,rise+.07,z+depth*.64),.25,.18,pigment.dark);
    for(let i=0;i<6;i++) t.box(x,deckY+.48+i*.34,z-depth*.43,width*.85,.31,.14,
      pigment.oak.clone().multiplyScalar(.78+rand()*.28));
    t.box(x,deckY+.39,z-depth*.25,width*.56,.72,.54,pigment.fir);
    t.box(x,deckY+.81,z-depth*.25,width*.62,.13,.69,pigment.oak);
    batch.fabric.box(x-width*.09,deckY+.887,z-depth*.22,.83,.03,.43,pigment.paper);
    t.box(x+width*.26,deckY+.48,z+depth*.12,.59,.94,.68,pigment.beige);
  }

  function lantern(batch,x,y,z,seed=8) {
    const t=batch.timber, f=batch.fabric;
    const shade=seed%2===0?pigment.gold:color('#e0b475');
    t.beam(v(x,y-.05,z),v(x-.08,y+2.21,z-.04),.13,.15,pigment.fir);
    t.beam(v(x-.08,y+2.12,z-.04),v(x+.39,y+2.12,z-.04),.10,.10,pigment.fir,.82);
    t.box(x+.32,y+1.77,z-.04,.04,.58,.04,pigment.iron);
    f.box(x+.32,y+1.76,z-.04,.24,.31,.23,shade);
    t.box(x+.32,y+1.96,z-.04,.30,.087,.29,pigment.iron);
    t.box(x+.32,y+1.57,z-.04,.27,.078,.26,pigment.iron);
  }

  return {site,landscapeRocks,giants,undergrowth,cabin,deck,rails,crossing,groundApproach,watchtower,lookoutShelter,
    lantern,walls,barrier,pillar,platform,surfaces,
    animate(time,camera){
      for(const material of [firInk,firOutline,barkInk,understoryInk]) material.uniforms.uTime.value=time;
      for(const [mesh,sphere] of inkEdges) mesh.visible=sphere.center.distanceTo(camera)-sphere.radius<128;
    }};
}

export { pigment };

