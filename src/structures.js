import * as T from 'three';
import { Geometry, addMesh, color, mix, random, v } from './geometry.js';
import { inkMaterial } from './materials.js';
import { bridge, bridgeHeight, cabin, tower } from './land.js';

const darkWood=color('#634536');
const endGrain=color('#926b49');
const oldWood=color('#816246');
const trim=color('#543d33');
const rope=color('#6c5540');
const iron=color('#3d4943');

export function makeStructures(scene, height, obstacles) {
  const built=new Geometry();
  const masonry=new Geometry();
  const mass=inkMaterial({kind:1});
  const stone=inkMaterial({kind:3});
  const detailInk=inkMaterial({outline:.026});
  const solidInk=inkMaterial({outline:.045});
  const surfaces=[];
  const surface=(left,right,front,back,getHeight)=>surfaces.push({left,right,front,back,getHeight});
  const wall=(left,right,front,back,bottom,top)=>obstacles.push({left,right,front,back,bottom,top});

  makeBridge(built,surface,wall);
  makeCabin(built,masonry,surface,wall);
  makeTower(built,height,surface,wall);
  makeGate(masonry,height,wall);
  makeLookout(built,height,wall);
  const props=built.make();
  const rocks=masonry.make();
  addMesh(scene,props,mass);
  addMesh(scene,props,detailInk);
  addMesh(scene,rocks,stone);
  addMesh(scene,rocks,solidInk);
  return surfaces;
}

function makeBridge(model,surface,wall) {
  const rand=random(981);
  const {west,east,z,width}=bridge;
  const count=82;
  const dx=(east-west)/count;
  for(let i=0;i<count;i++){
    const x=west+(i+.5)*dx;
    const y=bridgeHeight(x)-.073;
    const stain=oldWood.clone().lerp(endGrain,rand()*.65).multiplyScalar(.77+rand()*.47);
    model.beam(v(x,y,z-width/2+.011+rand()*.06),v(x,y,z+width/2+rand()*.055),dx*.94,.14,stain);
    if(i%3===0) {
      for(const s of [-1,1]){
        model.box(x,y+.074,z+s*(width*.412),.075,.012,.075,iron);
      }
    }
  }
  for(const s of [-1,1]){
    const side=z+s*(width/2+.025);
    for(const x of [west+.45,east-.45]){
      const y=bridgeHeight(x);
      const post=v(x,y+2.25,side+s*.062);
      model.beam(v(x+s*.06,y-.79,side+s*.047),post,.31,.32,darkWood,.76);
      model.box(x,y+1.82,side+s*.055,.37,.11,.34,iron);
      model.beam(v(x<0?x-1.6:x+1.7,y-.18,side+s*.32),post,.117,.11,rope);
    }
    const hang=(x)=>v(x,bridgeHeight(x)+1.15+.77*Math.pow(Math.abs((x-west)/(east-west)*2-1),3),side);
    const foot=x=>v(x,bridgeHeight(x)-.16,side);
    for(let i=0;i<34;i++){
      const a=west+(east-west)*i/34, b=west+(east-west)*(i+1)/34;
      model.beam(hang(a),hang(b),.085,.087,rope);
      model.beam(foot(a),foot(b),.124,.113,trim);
      if(i % 2===1){
        model.beam(foot(a),hang(a),.039,.042,rope);
        model.box(a,hang(a).y,side,.10,.08,.105,endGrain);
      }
      model.beam(v(a,bridgeHeight(a)+.66,side),v(b,bridgeHeight(b)+.66,side),.034,.034,rope);
    }
    wall(west,east,side-.075,side+.075,1.58,4.55);
  }
  surface(west-.75,east+.75,z-width/2-.02,z+width/2+.02,bridgeHeight);
}

function makeCabin(model,stone,surface,wall) {
  const rand=random(53);
  const {x,y,z}=cabin;
  const W=3.48, D=2.15, base=y+.24, eaves=base+2.68, peak=eaves+1.67;
  const front=z+D, back=z-D;
  const siding=color('#976e4d');
  const tin=color('#97573e');

  model.box(x,y+.09,z,W*2+.18,.29,D*2+.17,darkWood);
  const porch=front+1.22;
  for(let j=0;j<20;j++){
    const px=x-W-.08+(j+.5)*(W*2+.20)/20;
    model.box(px,base-.077,front+.68,.343,.143,1.52,oldWood.clone().multiplyScalar(.87+rand()*.31));
  }
  for(let level=0;level<9;level++){
    const yy=base+(level+.5)*.298;
    const pigment=siding.clone().multiplyScalar(.88+rand()*.27);
    model.box(x,yy,back,W*2,.282,.23,pigment);
    for(const s of [-1,1]) {
      model.box(x+s*W,yy,z,.22,.28,D*2,pigment);
      model.box(x+s*1.11,yy,front,.61,.282,.22,pigment);
      model.box(x+s*2.88,yy,front,1.21,.282,.22,pigment);
      if(level<3 || level>6) model.box(x+s*1.85,yy,front,.91,.282,.22,pigment);
    }
    if(level>6) model.box(x,yy,front,1.65,.282,.24,pigment);
  }
  for(const side of [-1,1]){
    const zed=z+side*D;
    for(let i=-10;i<=10;i++){
      const px=x+i*.316;
      const roof=peak-(Math.abs(px-x)/W)*(peak-eaves);
      const h=roof-eaves;
      model.box(px,eaves+h/2-.02,zed,.308,h+.04,.20,siding.clone().multiplyScalar(.8+rand()*.25));
    }
    for(const s of [-1,1]){
      model.beam(v(x+s*(W+.09),y,zed+side*.07),v(x+s*(W+.05),eaves+.06,zed+side*.07),.19,.20,trim);
    }
  }
  const ridge=eaves+1.73;
  const slope=(ridge-eaves)/W;
  const by=px=>ridge-Math.abs(px-x)*slope;
  for(const s of [-1,1]){
    for(let j=0;j<15;j++){
      const zz=z-D-.43+(j+.5)*(D*2+.86)/15;
      const a=v(x+s*.01,ridge,zz);
      const b=v(x+s*(W+.48),by(x+W+.48),zz);
      model.beam(a,b,.327,.137,tin.clone().multiplyScalar(.81+rand()*.39));
      model.beam(a.clone().add(v(0,.08,-.153)),b.clone().add(v(0,.074,-.153)),.032,.04,trim);
    }
    for(const side of [-1,1]){
      const zz=z+side*(D+.47);
      model.beam(v(x,ridge-.018,zz),v(x+s*(W+.55),by(x+W+.55)-.047,zz),.11,.22,trim);
    }
  }
  model.beam(v(x,ridge+.075,z-D-.55),v(x,ridge+.075,z+D+.55),.24,.14,tin.clone().multiplyScalar(.74));

  for(const s of [-1,1]){
    const cx=x+s*1.85, zz=front+.125;
    const cy=base+1.48;
    model.box(cx,cy,zz,1.00,1.04,.052,trim);
    model.box(cx,cy,zz+.035,.79,.80,.028,color(s>0?'#dca95e':'#c79557'));
    for(const d of [-1,1]){
      model.box(cx+d*.49,cy,zz+.087,.14,1.08,.085,color('#455749'));
      model.box(cx,cy+d*.455,zz+.087,.99,.14,.08,trim);
    }
    model.box(cx,cy,zz+.088,.065,.88,.084,trim);
    model.box(cx,cy,zz+.090,.84,.069,.086,trim);
    model.box(cx,cy-.54,zz+.185,1.14,.097,.34,endGrain);
    model.box(cx,cy,zz-.266,1.01,1.04,.055,trim);
    model.box(cx,cy,zz-.301,.79,.80,.028,color('#b8864e'));
    model.box(cx,cy,zz-.32,.055,.82,.055,trim);
    model.box(cx,cy,zz-.321,.81,.055,.055,trim);
  }
  const lintel=base+2.105;
  model.box(x-2.54,base+.43,z-.7,1.1,.80,.62,oldWood);
  model.box(x-2.54,base+.88,z-.7,1.19,.13,.71,trim);
  model.box(x+2.18,base+.34,z-.94,1.02,.64,.77,endGrain);
  model.box(x+2.18,base+.68,z-.94,1.09,.12,.84,trim);
  model.box(x+.74,base+.07,z+.13,1.48,.10,.80,color('#776752'));
  for(const s of [-1,1]) model.box(x+s*.83,base+1.03,front+.16,.17,2.06,.21,trim);
  model.box(x,lintel,front+.17,1.84,.20,.22,trim);
  for(const s of [-1,1]){
    model.beam(v(x+s*3.18,y-.1,porch-.10),v(x+s*3.18,eaves-.57,porch-.10),.18,.19,trim);
    model.beam(v(x+s*3.18,base+1.53,porch-.10),v(x+s*3.18,eaves-.62,front),.12,.13,trim);
  }
  for(let j=0;j<23;j++){
    const px=x-W-.32+(j+.5)*(W*2+.64)/23;
    model.beam(v(px,eaves-.13,front-.05),v(px,eaves-.61,porch+.22),.33,.092,tin.clone().multiplyScalar(.78+rand()*.35));
  }
  model.beam(v(x-W-.4,eaves-.62,porch+.27),v(x+W+.4,eaves-.62,porch+.27),.15,.17,trim);
  const gx=x-2.08, gz=z-.71;
  for(let i=0;i<12;i++){
    const yy=base+2.2+i*.187;
    const size=.69-(i>9?.04:0);
    stone.box(gx,yy,gz,size,.177,.78,color('#817460').multiplyScalar(.86+rand()*.25));
  }
  stone.box(gx,base+4.4,gz,.91,.16,1.02,color('#4f5049'));
  for(let i=0;i<8;i++){
    const zz=z-D+.19+i*.49;
    model.box(x+W+.58,y+.12,zz,.91,.40,.37,darkWood);
    model.box(x+W+.99,y+.13,zz,.071,.29,.26,endGrain);
  }

  const benchX=x-1.82, benchZ=back+.56;
  for(let i=0;i<4;i++){
    model.box(benchX,base+.87,benchZ+.18*(i-1.5),2.09,.098,.172,oldWood);
  }
  for(const s of [-1,1]){
    for(const d of [-1,1]) model.box(benchX+s*.83,base+.42,benchZ+d*.26,.13,.84,.13,trim);
  }
  model.box(benchX,base+.18,benchZ,1.83,.07,.53,darkWood);
  const crateX=x+2.38, crateZ=back+.73;
  for(let i=0;i<4;i++){
    model.box(crateX,base+.17*i+.085,crateZ,1.15,.161,.94,darkWood.clone().lerp(oldWood,i*.11));
  }
  for(const s of [-1,1]){
    model.box(crateX+s*.46,base+.34,crateZ+.49,.155,.69,.095,oldWood);
  }
  model.box(crateX,base+.71,crateZ,1.24,.081,1.01,oldWood);
  const low=base-.32, top=eaves+.11;
  wall(x-W-.13,x-W+.13,back-.08,front+.06,low,top);
  wall(x+W-.13,x+W+.13,back-.08,front+.06,low,top);
  wall(x-W,x+W,back-.14,back+.12,low,top);
  wall(x-W,x-.8,front-.13,front+.14,low,top);
  wall(x+.8,x+W,front-.13,front+.14,low,top);
  wall(benchX-1.04,benchX+1.04,benchZ-.35,benchZ+.35,base,base+.92);
  wall(crateX-.62,crateX+.62,crateZ-.51,crateZ+.51,base,base+.75);
  surface(x-W-.12,x+W+.13,back,porch+.19,()=>base);
}

function makeTower(model,height,surface,wall){
  const rand=random(1111);
  const {x,y,z}=tower;
  const deck=y+8.8;
  const top=deck+3.26;
  for(const sx of [-1,1]) for(const sz of [-1,1]){
    const px=x+sx*2.21,pz=z+sz*2.07;
    const postA=v(px,height(px,pz)-.66,pz);
    const postB=v(x+sx*1.9,top+.23,z+sz*1.64);
    model.beam(postA,postB,.36,.33,darkWood,.78);
    const brace=v(x-sx*1.98,deck-.46,z+sz*1.90);
    model.beam(v(x+sx*2.15,y+.46,z+sz*2.0),brace,.15,.25,trim);
    model.box(x+sx*1.91,deck-.23,z+sz*1.75,.41,.16,.41,iron);
  }
  for(let i=0;i<15;i++){
    const px=x-2.37+(i+.5)*4.74/15;
    model.box(px,deck-.11,z,.303,.21,4.58,oldWood.clone().multiplyScalar(.78+rand()*.33));
  }
  const rail=deck+1.06;
  for(const s of [-1,1]){
    model.beam(v(x+s*2.22,rail,z-2.24),v(x+s*2.22,rail,z+2.24),.135,.19,trim);
    model.beam(v(x+s*2.22,rail-.52,z-2.24),v(x+s*2.22,rail-.52,z+2.24),.082,.095,oldWood);
    model.beam(v(x+s*.89,rail,z+2.20),v(x+s*2.22,rail,z+2.20),.13,.19,trim);
    for(let j=0;j<7;j++){
      const zz=z-2.13+j*.70;
      model.box(x+s*2.22,deck+.48,zz,.13,1.01,.108,darkWood);
    }
    wall(x+s*2.22-.065,x+s*2.22+.065,z-2.24,z+2.24,deck-.04,rail+.09);
    wall(x+s*1.57-.67,x+s*1.57+.67,z+2.13,z+2.26,deck-.04,rail+.09);
  }
  model.beam(v(x-2.24,rail,z-2.2),v(x+2.24,rail,z-2.2),.15,.19,trim);
  model.beam(v(x-2.24,rail-.54,z-2.2),v(x+2.24,rail-.54,z-2.2),.09,.11,oldWood);
  wall(x-2.24,x+2.24,z-2.27,z-2.13,deck-.04,rail+.09);
  const roof=color('#725c46');
  for(const s of [-1,1]) {
    for(let i=0;i<16;i++){
      const zz=z-2.42+(i+.5)*4.84/16;
      model.beam(v(x,top+1.22,zz),v(x+s*2.58,top-.10,zz),.296,.115,roof.clone().multiplyScalar(.8+rand()*.25));
    }
    model.beam(v(x+s*2.6,top-.15,z-2.47),v(x+s*2.6,top-.15,z+2.47),.13,.18,trim);
  }
  model.beam(v(x,top+1.27,z-2.52),v(x,top+1.27,z+2.52),.145,.145,trim);
  const stairFront=z+20.4;
  const stairEnd=z+2.18;
  const stairBase=height(x,stairFront)+.12;
  const slope=zz=>Math.max(height(x,zz)+.08,mix(deck,stairBase,(zz-stairEnd)/(stairFront-stairEnd)));
  const stairCount=46;
  for(let i=0;i<stairCount;i++){
    const step=(stairFront-stairEnd)/stairCount;
    const zz=stairEnd+(i+.5)*step;
    model.box(x,slope(zz)-.10,zz,1.75,.22,step+.009,endGrain.clone().multiplyScalar(.88+rand()*.24));
  }
  for(const s of [-1,1]){
    const xx=x+s*.89;
    model.beam(v(xx,stairBase-.16,stairFront+.18),v(xx,deck-.22,stairEnd),.19,.28,darkWood);
    model.beam(v(xx,stairBase+.85,stairFront+.08),v(xx,deck+1.06,stairEnd),.112,.117,oldWood);
    for(let i=0;i<5;i++){
      const zz=mix(stairEnd,stairFront,i/4);
      model.box(xx,slope(zz)+.47,zz,.119,.98,.12,trim);
      if(i%2!==0) model.beam(v(xx,height(xx,zz)-.45,zz),v(xx,slope(zz)-.05,zz),.23,.26,darkWood);
      wall(xx-.081,xx+.081,zz-.073,zz+.073,slope(zz)-.35,slope(zz)+1.05);
    }
  }
  surface(x-.86,x+.86,stairEnd-.08,stairFront+.25,(_,zz)=>slope(Math.min(stairFront,zz)));
  surface(x-2.30,x+2.30,z-2.23,z+2.27,()=>deck);
}

function makeGate(model,height,wall) {
  const x=54,z=-18.7,y=height(x,z)-.07;
  const rand=random(944);
  const dark=color('#645f54'), light=color('#a29375');
  const stone=()=>dark.clone().lerp(light,.35+rand()*.61);
  for(const s of [-1,1]){
    const post=z+s*2.19;
    for(let i=0;i<6;i++){
      model.box(x+(rand()-.5)*.26,y+i*.53+.15,post+(rand()-.5)*.13,1.64+rand()*.27,.522,1.06+rand()*.20,stone());
    }
    for(let j=0;j<3;j++){
      for(let i=0;i<3-j;i++) {
        model.box(x+(rand()-.5)*.43,y+i*.52+.12,z+s*(3+j*.84),1.32,.49,1.02,stone());
      }
    }
    wall(x-.9,x+.9,post-.50,post+.50,y-.4,y+3.6);
  }
  for(let i=0;i<12;i++){
    const a=i*Math.PI/12+.015;
    const b=(i+1)*Math.PI/12-.014;
    const o=2.64+(rand()-.5)*.17, inner=1.69, layer=y+2.91;
    const block=(xx,r,t)=>v(xx,layer+Math.sin(t)*r,z+Math.cos(t)*r);
    const p=x-.76, q=x+.76;
    const rings=[p,q].map(xx=>[block(xx,inner,a),block(xx,o,a),block(xx,o,b),block(xx,inner,b)].reverse());
    model.profile(rings,()=>stone());
  }
}

function makeLookout(model,height,wall) {
  const z=44, x=11.2;
  for(let i=0;i<6;i++){
    const zz=z+i*1.03;
    const xx=x+(zz-z)*.31;
    const a=v(xx,height(xx,zz)-.21,zz);
    const b=a.clone().add(v(-.05,1.09+(i%3)*.10,.04));
    model.beam(a,b,.16,.19,darkWood,.73);
    wall(xx-.10,xx+.10,zz-.10,zz+.10,a.y,b.y);
    if(i<5) {
      const px=x+(i+1)*1.03*.31, pz=zz+1.03;
      model.beam(a.clone().lerp(b,.62),v(px,height(px,pz)+.46,pz),.073,.089,oldWood);
      model.beam(a.clone().lerp(b,.91),v(px,height(px,pz)+.77,pz),.13,.15,endGrain);
    }
  }
}

