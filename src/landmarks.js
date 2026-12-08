import * as T from 'three';
import { Geometry, addMesh, color, mix, noise, random, smooth, tau, v } from './geometry.js';
import { inkMaterial, waterMaterial } from './materials.js';
import { branch } from './nature.js';
import { pigment as p, sceneryKit } from './scenery.js';
import { hideouts, regionalRiver, roads, sites, wetAt, worldEdge } from './regions.js';

export function makeLandmarks(scene,height,obstacles) {
  const kit=sceneryKit(scene,height,obstacles);
  const ground=(x,z)=>[x,height(x,z)+.12,z];
  const animations=[];
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??true;
  const loc=Object.fromEntries(sites.map(site=>[site.id,site]));
  const timber='#c0a184', chalk='#eddec6', shale='#b3a5a4', granite='#bbc0aa';
  const create=(id,build)=>{
    const site=loc[id];
    if(!site) return;
    const batch=kit.site();
    batch.group.name=site.name;
    build(batch,site.x,site.z,height(site.x,site.z));
    batch.finish();
  };

  create('cimes',(b,x,z,h)=>{
    const lane=z-4, entry=x-19, relay=x+18, peak=x+55;
    const decks=[[entry,14,10.8,9.6],[relay,24,11.4,10.2],[peak,35,13.4,11.2]];
    for(const [i,[a,lift,w,d]] of decks.entries()){
      const y=h+lift, left=a-w/2+.11, right=a+w/2-.11, north=lane-d/2+.10,south=lane+d/2-.10;
      kit.deck(b,a,lane,w,d,y,18+i,true);
      kit.rails(b,[left,y,north],[right,y,north]);
      if(i===0){
        kit.rails(b,[left,y,south],[a-1.56,y,south]);
        kit.rails(b,[a+1.56,y,south],[right,y,south]);
      }else kit.rails(b,[left,y,south],[right,y,south]);
      for(const [side,u] of [[-1,left],[1,right]]){
        const opening=side===-1?i>0:i<decks.length-1;
        if(opening){
          kit.rails(b,[u,y,north],[u,y,lane-1.49]);
          kit.rails(b,[u,y,lane+1.49],[u,y,south]);
        }else kit.rails(b,[u,y,north],[u,y,south]);
      }
      kit.lantern(b,right-.52,y,north+.51,8+i);
      if(i===1) b.timber.box(a+1.8,y+.41,lane+2.56,2.15,.84,.83,p.fir);
    }
    kit.crossing(b,kit.groundApproach(entry,lane+4.52,h+14,0,1,39,2.65),2.65,{seed:67,tallSupports:true});
    kit.crossing(b,[[entry+5.12,h+14,lane],[relay-5.44,h+24,lane]],2.55,{sag:.48,seed:47});
    kit.crossing(b,[[relay+5.45,h+24,lane],[peak-6.46,h+35,lane]],2.55,{sag:.40,seed:83});
    kit.lookoutShelter(b,peak+1.74,lane-.66,h+35,5.6,4.85,72);
    animations.push(trailPennant(b,peak+4.6,h+35,lane+3.9,'#a85e47',214));
    kit.giants(b,[[x-34,z-28,2.9,1,'#e3f0d7'],[x+1,z-32,3.5,2,'#fff1c8'],
      [x+30,z-37,3.25,3,'#e4f0e2'],[x+62,z-32,3.45,0,'#e6edd2'],[x-44,z+16,2.32,2,'#e6efcb']]);
    kit.landscapeRocks(b,[
      [x-29,z+20,7.3,3.8,5.1,granite,.38],[x-9,z+12,3.9,3.2,5.1,'#a2b197',.14],
      [x-4,z+37,8.0,4.0,6.6,granite,.78],[x+23,z+29,6.9,4.7,5.1,granite,.43],
      [x+29,z+12,7.8,3.45,7.1,shale,.38],[x-12,z-10,7.0,4.6,7.0,granite,1.15],
    ]);
    kit.undergrowth(b,[
      [x-23,z+16,6.0,52,1,'#dcdfae'],[x-30,z+28,7.1,58,1,'#eff0b3'],
      [x-11,z+29,4.5,35,2,'#efe0b0'],[x-6,z+24,6.4,46,1,'#c7e3ab'],
      [x+11,z+14,6.9,47,1,'#d7e5b4'],[x+20,z+21,7.4,54,0,'#e1ebbe'],
    ],999);
  });

  create('tunnel',(b,x,z)=>{
    const rand=random(478), count=18,sides=12, length=59;
    const ochres=['#655b58','#827564','#9a826d','#ac927c','#554e50'].map(color);
    const tunnelX=t=>x+26-length*t;
    const tunnelZ=t=>z+3.9+Math.sin(t*5.2)*2.1;
    const section=(t,outer)=>{
      const xx=tunnelX(t),zz=tunnelZ(t);
      const y=height(xx,zz);
      return Array.from({length:sides+1},(_,i)=>{
        const a=i*Math.PI/sides;
        const rad=4.8+.47*Math.sin(i*3.1+t*10.4)+(outer?2.16+.63*Math.sin(i*.72+t*4):0);
        const lift=outer?rad*1.04:rad*.73;
        return v(xx+.34*Math.sin(i*2.7+t*16),y-.64+Math.sin(a)*lift,zz+Math.cos(a)*rad);
      });
    };
    for(let i=0;i<count;i++){
      const a=i/count,c=(i+1)/count;
      const shell=section(a,true),shellNext=section(c,true),inner=section(a,false),innerNext=section(c,false);
      for(let j=0;j<sides;j++){
        const color=ochres[(j+Math.floor(i*.39))%ochres.length];
        b.stonework.quad(shell[j+1],shellNext[j+1],shellNext[j],shell[j],color.clone().multiplyScalar(.82+rand()*.31));
        b.fabric.quad(inner[j+1],innerNext[j+1],innerNext[j],inner[j],
          color.clone().multiplyScalar(.42+rand()*.22));
        if(i===0) b.stonework.quad(shell[j+1],inner[j+1],inner[j],shell[j],color);
        if(i===count-1) b.stonework.quad(shellNext[j],innerNext[j],innerNext[j+1],shellNext[j+1],color);
      }
      const xx=tunnelX((a+c)/2),zz=tunnelZ((a+c)/2), y=height(xx,zz);
      for(const sign of [-1,1]){
        const side=zz+sign*5.45;
        kit.walls(xx-1.72,xx+1.72,side-1.13,side+1.13,y-.76,y+4.6);
      }
      if(i%3===1) {
        const d=rand()>.5?2.5:-2.8;
        b.stonework.beam(v(xx,y+3.25,zz+d),v(xx+.10,y+2.06,zz+d+.19),.77,.57,ochres[4],.12);
      }
      if(i%5===1) {
        for(let j=0;j<4;j++){
          const base=v(xx+j*.34,y-.28,zz-3.47-j*.093);
          b.fabric.beam(base,base.clone().add(v(.4-rand()*.62,.84+rand()*.66,.08)),.39,.27,
            color(j%2===0?'#84b4a1':'#5f8e84'),.40);
        }
      }
    }
    const flank=[];
    for(let i=0;i<16;i++){
      const t=i/15, zz=tunnelZ(t), xx=tunnelX(t);
      const side=i%2===0?1:-1;
      flank.push([xx,zz+side*(8.4+rand()*2.9),8+rand()*8,8+rand()*6.5,6+rand()*4,i%2?shale:timber,rand()*tau]);
    }
    kit.landscapeRocks(b,flank,189);
    kit.lantern(b,x+19,height(x+19,z+7.0),z+7,2);
    kit.lantern(b,x-26,height(x-26,z+.2),z+.2,3);
    kit.undergrowth(b,[[x+33,z-5,4.4,33,1,'#d5e8b3'],[x+31,z+13,5.3,36,1,'#b8d2a7']],391);
  });

  create('hameau',(b,x,z,h)=>{
    const houses=[
      [-17,-15,{w:5.7,d:3.72,cladding:'#b38e70',roof:'#556f6e',heightScale:1.23,seed:229}],
      [12,-19,{w:4.7,d:3.18,cladding:'#a27b56',roof:'#975445',seed:63}],
      [26,-4,{w:5,d:3.3,rotate:Math.PI/2,cladding:'#9d8a6e',roof:'#586663',seed:518}],
      [-25,5,{w:3.8,d:2.9,rotate:Math.PI/2,cladding:'#a28060',roof:'#647373',seed:502}],
      [-11,21,{w:4.05,d:2.86,roof:'#86584c',cladding:'#a97758',seed:831}],
      [18,19,{w:4.94,d:3.04,cladding:'#ad8c68',roof:'#586a63',seed:87}],
    ];
    for(const [a,d,s] of houses) kit.cabin(b,x+a,z+d,s);
    const wellZ=z-1.1,wellY=height(x,wellZ);
    rubbleArc(b.stonework,x,wellY,wellZ,2.06,1.08,14,4,0,tau,208);
    kit.pillar(x,wellZ,2.13,wellY-.22,wellY+1.14);
    for(const dx of [-1,1]) b.timber.beam(v(x+dx*1.95,wellY-.1,wellZ),v(x+dx*1.95,wellY+2.77,wellZ),.19,.25,p.fir);
    b.timber.beam(v(x-2.2,wellY+2.1,wellZ),v(x+2.2,wellY+2.1,wellZ),.12,.18,p.oak);
    fence(b,x-38,z-16,x-38,z+21,height);
    fence(b,x+35,z-21,x+35,z+16,height);
    fence(b,x-10,z-32,x+19,z-32,height);
    for(const [a,c] of [[-8,11],[7,-9],[-27,23],[31,8]]) {
      const px=x+a,pz=z+c;
      kit.lantern(b,px,height(px,pz),pz,a);
    }
    marketShelter(b,x+5,z+10,height(x+5,z+10),'#a16749');
    marketShelter(b,x-6,z-8,height(x-6,z-8),'#647c6c');
    kit.giants(b,[[x-35,z-26,1.88,2,'#efe5cb'],[x+39,z-16,2.1,0,'#e7ebd8']]);
    const stock=random(51);
    for(const [px,pz,w] of [[x-18,z+24,3],[x+26,z+15,4],[x-28,z-10,3],[x+16,z-10,3]]){
      for(let i=0;i<w;i++){
        const a=px+(i%3)*.65,c=pz+Math.floor(i/3)*.76,bottom=height(a,c);
        b.timber.box(a,bottom+.32,c,.59,.65,.59,p.oak.clone().multiplyScalar(.81+stock()*.35));
        if(i%2===0) b.timber.box(a,bottom+.67,c,.63,.075,.63,p.fir);
      }
    }
    fence(b,x+20,z+28,x+37,z+28,height,.69);
    fence(b,x+37,z+28,x+37,z+14,height,.69);
    kit.undergrowth(b,[
      [x-20,z+30,4.7,44,2,'#f2d89a'],[x-3,z+31,3.4,25,0,'#e5e3b1'],[x+19,z+31,4.7,35,1,'#e2ecbb'],
      [x+30,z+23,4.2,47,2,'#f3d9aa'],[x-9,z+11,3.1,28,2,'#ffe0a6'],[x-32,z+12,4.9,45,1,'#dbe8b6'],
      [x+25,z-13,4.8,34,2,'#f1d9a8'],[x-32,z-21,6.2,46,1,'#d9e7b6'],
    ],412);
  });

  create('lac',(b,x,z,h)=>{
    const island=height(x,z);
    const routes=[
      [ground(-420,-294),[-432,18.3,-294],[-464,17.1,-298],[-502,17.45,-304],[-536,17.6,-297],[-560,19.5,-298],ground(-569,-298)],
      [ground(-597,-266),[-599,19.4,-254],[-605,17.4,-225],[-603,17.38,-201],ground(-602,-187)],
    ];
    routes.forEach(track=>kit.crossing(b,track,2.55,{seed:410}));
    shrine(b,kit,x,z,island,1.4);
    kit.landscapeRocks(b,[
      [x-22,z-13,12,8,7,'#c7c5ad',.28],[x-8,z-25,12,9,10,'#b4bda9',.64],
      [x+17,z+6,10,7,9,granite,.4],[x+7,z+26,7,3,7,granite,1.3],
      [-433,-316,15,12,10,granite,.5],[-434,-269,14,9,13,'#c6c6ab',1.8],
    ]);
    kit.giants(b,[[x-18,z-9,1.95,2,'#e5e6bf'],[x-11,z+21,1.49,1,'#eee8c1'],[x+15,z-16,2.10,3,'#d7eacb']]);
    kit.lantern(b,-435,18.95,-292.4,18);
    kit.lantern(b,-537,17.62,-296.6,17);
    kit.cabin(b,-407,-303,{w:3.6,d:2.7,roof:'#8f6650',cladding:'#a18262',seed:51});
    kit.undergrowth(b,[[-426,-274,5.1,58,3,'#ecdb9d',16],[-436,-300,4.7,38,3,'#c3d89e',16],
      [-416,-264,4.9,36,2,'#eed491'],[x-5,z+29,5.6,36,3,'#c6dba7',16]],628);
  });

  create('marais',(b,x,z)=>{
    const track=[ground(567,669),[582,-4.75,682],[603,-5.24,698],[625,-5.36,725],[634,-5.04,756],
      [664,-5.22,776],[690,-5.05,795],[710,-5.1,799],[736,-4.84,828],ground(752,846)];
    kit.crossing(b,track,2.36,{seed:395});
    kit.crossing(b,[[625,-5.36,725],[649,-5.18,705],[676,-5.02,695],ground(702,680)],1.89,{seed:196});
    kit.deck(b,641,753,9,8,-4.99);
    for(const [xx,yy,zz] of track.slice(1,-1)) kit.lantern(b,xx-1.23,yy,zz,xx);
    kit.cabin(b,649,752,{y:-4.98,porch:true,w:2.98,d:2.35,cladding:'#76815c',roof:'#735a42',seed:92});
    kit.giants(b,[[x-37,z+8,1.46,0,'#d1d9a5'],[x-36,z-27,1.24,1,'#c0d8ac'],[x+44,z-17,1.57,2,'#cbd9b3']]);
    kit.undergrowth(b,[
      [597,702,4.5,54,3,'#bace97',-6.9],[611,704,4.5,60,3,'#d5d09c',-6.9],
      [611,722,6.8,74,3,'#c4d29a',-6.9],[619,738,7,82,3,'#bfc995',-6.9],
      [633,724,5,50,3,'#d9d4a0',-6.9],[655,690,8,66,3,'#bdcf9a',-6.9],
      [660,769,4,43,3,'#c0d29a',-6.9],[690,765,9.3,91,3,'#c9d4a0',-6.9],
      [625,796,11,89,3,'#c1d097',-6.9],
    ],321);
    const rand=random(93);
    for(let i=0;i<14;i++){
      const angle=rand()*tau,r=38+rand()*82;
      const px=x+Math.sin(angle)*r,pz=z+Math.cos(angle)*r;
      const hy=height(px,pz), water=wetAt(px,pz);
      if(hy<water-3) continue;
      const tall=4+rand()*5.4;
      branch(b.timber,[v(px,hy-.1,pz),v(px+.20,hy+tall*.62,pz-.26),v(px+1.8,hy+tall,pz-.87)],
        [.43,.247,.05],rand,color('#686c4d'),6);
    }
  });

  create('chutes',(b,x,z)=>{
    const stones=[];
    for(let i=0;i<12;i++){
      const left=i<6, k=i%6;
      stones.push([x+(left?-1:1)*(18+k*5),-427-k*2.7,15+k*1.25,26+(i*19%14),16+k*.92,
        i%3===0?'#c5b194':'#adada0',i*.43,56+k*2.5]);
    }
    for(let i=0;i<5;i++) stones.push([x-11+i*5.5,-439.7,8,15+(i%3)*3,10,granite,.21*i,66,false]);
    kit.landscapeRocks(b,stones,59);
    const falls=new Geometry(), model=waterMaterial(true);
    for(let band=0;band<22;band++){
      const width=25/22,a=x-11+width*band,b=a+width*(band===1||band===16?.68:1);
      const sheet=(xx,t)=>{
        const spread=1.14-t*.25;
        return v(x+(xx-x)*spread+Math.sin(t*4+xx*.36)*.38,
          mix(47.0,83.5,t)+Math.sin(xx*1.35)*.47*t,
          -419.5-18.7*t*t+Math.sin(xx*.31+t*8)*.72);
      };
      for(let j=0;j<17;j++){
        const t=j/17,s=(j+1)/17;
        const c=color('#7bb9b4').lerp(color('#408788'),(band*391%23)/29);
        falls.quad(sheet(a,t),sheet(b,t),sheet(b,s),sheet(a,s),c);
      }
    }
    addMesh(b.group,falls.make(),model);
    animations.push(time=>model.uniforms.uTime.value=time);
    const foam=fallMist(b.group,x+1,-418,47.4);
    animations.push(foam);
    kit.giants(b,[[x+47,z-5,1.78,1,'#e7efcf'],[x+48,z+62,2.36,2,'#e7e8ba']]);
    const landing=Math.max(50.7,height(664,-337)+.09);
    kit.deck(b,664,-337,8,6,landing,201);
    kit.rails(b,[660.14,landing,-339.9],[667.85,landing,-339.9]);
    kit.crossing(b,[ground(671,-330),[667.4,landing,-334.8]],2.04,{seed:97});
    kit.undergrowth(b,[[644,-345,4.5,31,3,'#c4d7ae',47],[650,-333,4.9,33,1,'#d5e2ac'],
      [675,-346,5.5,38,1,'#bad29e'],[654,-346,3.5,29,2,'#f5d89d']],86);
  });

  create('moulin',(b,x,z,h)=>{
    const base=height(x+8,z);
    kit.cabin(b,x+8,z,{w:5.65,d:4.63,roof:'#755a4b',cladding:'#978667',heightScale:1.04,seed:312});
    kit.cabin(b,x+30,z+13,{w:3.4,d:2.75,cladding:'#737e67',roof:'#8c684e',seed:59});
    const river=regionalRiver(z+23), center=river.x;
    const west=center-river.width-29,east=center+river.width+24;
    kit.crossing(b,[ground(west,z+23),[center-20,river.y+3.6,z+23],[center+23,river.y+3.6,z+23],ground(east,z+23)],2.75,{seed:183});
    const wheel=millWheel(b.group,x+1.3,base+2.53,z+.57);
    animations.push(wheel);
    kit.landscapeRocks(b,[[x-9,z-2,8,6,6,timber,.49,base-3],[x-10,z+8,10,7,6,granite,.14,base-2]]);
    kit.lantern(b,x+14,height(x+14,z+9),z+9);
  });

  create('abbaye',(b,x,z,h)=>{
    for(let i=0;i<4;i++){ 
      const at=x-19+i*12;
      arch(b.stonework,at,height(at,z-14),z-14,4.1,5.6,2.45,634+i);
      kit.walls(at-5.7,at-3.30,z-15.35,z-12.65,h-.9,h+9);
      kit.walls(at+3.30,at+5.7,z-15.35,z-12.65,h-.9,h+9);
    }
    const walls=[
      [x-26,z-15,x-26,z+16,3.47,101],
      [x+30,z-15,x+30,z-3.1,2.75,322],
      [x+30,z+.9,x+30,z+12,2.6,322],
      [x-25,z+17,x-8,z+17,2.96,483],
      [x+8,z+17,x+29,z+17,1.97,218],
    ];
    for(const [a,c,d,e,tall,seed] of walls) {
      masonryWall(b.stonework,a,c,d,e,height,tall,seed);
      kit.barrier(a,c,d,e,height,tall*.78);
    }
    const covert=[[x+25,z-3.0],[x+31,z-1.2],[x+34,z+.4],[x+40,z+5.0]];
    kit.crossing(b,covert.map(([a,c])=>ground(a,c)),1.44,{style:'stone',railing:false,seed:140});
    kit.undergrowth(b,[[x+33,z-3.8,2.25,28,1,'#c4d5a5'],[x+38,z+7.6,3.1,28,1,'#b7d0ac']],239);
    shrine(b,kit,x+4,z+1,height(x+4,z+1),.83);
    kit.landscapeRocks(b,[[x-16,z+3,4,2,6,'#a4a98b',.5],[x+21,z+5,5,3.5,7,granite,1.4],
      [x-32,z-5,12,9,13,granite,.72],[x+31,z-29,9,9,8,shale,.27],[x+23,z+16,4,4,2,shale,.72]]);
    kit.giants(b,[[x-34,z-20,2.54,1,'#e2ecc1'],[x+29,z-23,2.21,3,'#e1e9b9']]);
  });

  create('veilleurs',(b,x,z,h)=>{
    kit.watchtower(b,x,z,h+18,8.2);
    kit.cabin(b,x-17,z+8,{w:3.5,d:2.56,roof:'#82685b',seed:81});
    for(const sign of [-1,1]){
      const zz=z+sign*21, y=height(x+6,zz);
      kit.deck(b,x+6,zz,5,4.3,y+.32,687);
      kit.rails(b,[x+3.65,y+.32,zz+sign*2.02],[x+8.34,y+.32,zz+sign*2.02]);
    }
    kit.landscapeRocks(b,[[x+30,z-10,15,12,21,chalk,.38],[x-12,z-26,15,14,14,shale,.81]]);
  });

  create('lisiere',(b,x,z,h)=>{
    kit.watchtower(b,x-6,z-8,height(x-6,z-8)+14,7.6);
    kit.giants(b,[[x-22,z-14,2.36,0,'#e7eac7'],[x+26,z-20,2.10,3,'#edebb6'],[x-23,z+11,1.53,2,'#eeefc5']]);
    camp(b,kit,height,x+9,z+8,240);
    const river=regionalRiver(184);
    const from=river.x-river.width-22,to=river.x+river.width+23;
    kit.crossing(b,[ground(from,184),[river.x-12,river.y+2.9,184],
      [river.x+12,river.y+2.9,184],ground(to,184)],2.35,{seed:191,sag:.2});
  });

  create('roux',(b,x,z)=>{
    camp(b,kit,height,x,z,910);
    kit.cabin(b,x-13,z-12,{w:4.1,d:3.1,cladding:'#9a795c',roof:'#91634c',seed:245});
    kit.giants(b,[[x-26,z+2,1.88,2,'#fff1c1'],[x+22,z-18,1.95,0,'#e9dfb4']]);
  });

  create('craie',(b,x,z)=>{
    const specs=[
      [-29,-22,14,36,13],[-12,-34,18,51,14],[7,-37,13,57,14],[30,-34,12,38,19],
      [-23,4,9,22,12],[-44,5,18,31,16],[22,-8,12,28,8],[42,-4,15,34,16],
      [3,20,7,15,8],[-29,36,12,18,10],[-5,58,8,11,8],
    ];
    kit.landscapeRocks(b,specs.map(([a,c,w,h,d],i)=>[x+a,z+c,w,h,d,i%3?chalk:'#f7e7c6',i*.43]));
    ruinPortal(b,kit,height,x+3,z-3,.98,195);
  });

  create('col',(b,x,z)=>{
    const rocks=[];
    for(let i=0;i<9;i++){
      const side=i%2?1:-1;
      rocks.push([x+side*(15+i*3.2),z-14-i*2.3,10+i*.91,15+i*1.99,13+i*.43,i%3===0?chalk:'#c0b9ab',i*.51]);
    }
    kit.landscapeRocks(b,rocks,391);
    kit.cabin(b,x+22,z+4,{w:3.2,d:2.85,cladding:'#919082',roof:'#735b4b',seed:151});
    fence(b,x-9,z+11,x-20,z+24,height,1.15);
  });

  create('cercle',(b,x,z,h)=>{
    const rocks=[];
    for(let i=0;i<11;i++){
      if(i===2||i===3) continue;
      const t=i*tau/11;
      rocks.push([x+Math.cos(t)*19,z+Math.sin(t)*16,3.3+i%3*.55,5.5+(i*19%7)*.51,2.9,
        i%3===0?chalk:granite,t]);
    }
    kit.landscapeRocks(b,rocks,486);
    shrine(b,kit,x,z,h,.85);
    for(const s of [-1,1]) masonryWall(b.stonework,x+s*7,z+30,x+s*13,z+23,height,1.04,315+s);
  });

  create('frontiere',(b,x,z)=>{
    kit.cabin(b,x,z,{w:5.3,d:3.52,roof:'#9b6653',cladding:'#96805e',seed:917});
    kit.cabin(b,x+17,z-5,{w:3.3,d:2.75,rotate:Math.PI/2,roof:'#656858',seed:423});
    fence(b,x-10,z+12,x+20,z+12,height,1.25);
    kit.giants(b,[[x-17,z-6,2.55,0,'#e8e5c4'],[x+21,z-15,2.48,1,'#d4e5cf']]);
    kit.landscapeRocks(b,[[x-23,z-8,13,18,12,shale,.77],[x-24,z+23,10,9,10,granite,.21]]);
  });

  create('aulnes',(b,x,z)=>{
    ruinPortal(b,kit,height,x,z,1.55,42);
    masonryWall(b.stonework,x-18,z-8,x-18,z+15,height,1.93,51);
    masonryWall(b.stonework,x-16,z-15,x+21,z-15,height,2.48,217);
    camp(b,kit,height,x+19,z+19,918);
    kit.giants(b,[[x-25,z-15,2.38,1,'#d7eac1'],[x+28,z-5,2.12,2,'#dadfba']]);
  });

  create('clairiere',(b,x,z)=>{
    for(const t of [-1,1]){
      masonryWall(b.stonework,x-32,z+t*24,x-5,z+t*28,height,1.03,367+t);
      masonryWall(b.stonework,x+8,z+t*27,x+37,z+t*25,height,1.16,872+t);
    }
    camp(b,kit,height,x+17,z-6,65);
    kit.giants(b,[[x-28,z+8,2.43,2,'#fff1bf'],[x+29,z-13,1.98,3,'#e8eacc']]);
  });

  for(const [index,site] of hideouts.entries()){
    create(site.id,(b,x,z)=>{
      const seed=308+index*29, rand=random(seed);
      const shelter=[0,2,4,5].includes(index);
      if(shelter){
        kit.cabin(b,x,z,{w:2.55+rand()*1.25,d:2.24,roof:index===4?'#596e65':'#8c6451',
          cladding:index%2?'#977b56':'#82755a',seed});
        kit.lantern(b,x+4.4,height(x+4.4,z+4.9),z+4.9,seed);
        if(index===0||index===5){
          const lx=x+7.5,lz=z-2.7;
          for(let row=0;row<3;row++) for(let i=0;i<5-row;i++){
            const u=lx+(i+row*.5)*.51,bottom=height(u,lz);
            b.timber.beam(v(u,bottom+.25+row*.42,lz-1.6),v(u+.09,bottom+.24+row*.42,lz+1.6),
              .41+rand()*.05,.44,p.oak.clone().multiplyScalar(.80+rand()*.33),.7);
          }
          kit.barrier(lx,lz,lx+2.6,lz,height,1.25,1.42);
        }
      }else if(index===3){
        ruinPortal(b,kit,height,x,z,.72,seed);
      }else{
        camp(b,kit,height,x,z,seed);
      }
      for(const [a,c,d,e] of [[-13,-8,-7,4],[8,-9,16,-14],[-10,9,-3,14]]){
        masonryWall(b.stonework,x+a,z+c,x+d,z+e,height,1.43,seed+a);
        kit.barrier(x+a,z+c,x+d,z+e,height,1.26,.34);
      }
      kit.landscapeRocks(b,[[x-15,z+12,5,4.2,4.6,shale,.63],[x+10,z+7,4.7,3.8,4.1,granite,.21],
        [x+16,z-4,5.1,3.3,4.5,shale,1.2]],seed);
      const dye=index===6?'#cfbd69':'#b7d189';
      kit.undergrowth(b,[[x-10,z+8,4.7,48,1,dye],[x+12,z+3,4.1,55,index===4?3:1,dye],
        [x+3,z-10,5.3,61,index===6?0:1,dye],[x-8,z-9,3.3,20,2,'#e1c583']],seed,1.66);
      if(index!==3){
        kit.giants(b,[[x-14,z-13,1.62,index,'#dae9bd'],[x+14,z-13,1.24,index+1,'#e4d7a4']]);
      }
      const px=x+4.5,pz=z+5.4, floor=height(px,pz);
      animations.push(trailPennant(b,px,floor,pz,index%2?'#a95b48':'#c79655',seed));
      if(!reduced) animations.push(woodlandWings(b.group,height,x,z,seed));
    });
  }

  const scatter=random(7921);
  for(let i=0;i<roads.length;i++){
    const way=roads[i], middle=Math.floor(way.length*.64);
    const [a,c]=way[middle], [d,e]=way[middle-1];
    if(Math.max(Math.abs(a),Math.abs(c))<200) continue;
    const angle=Math.atan2(c-e,a-d), x=mix(a,d,.42), z=mix(c,e,.42);
    const offset=i%2?1:-1, px=x-Math.sin(angle)*offset*13,pz=z+Math.cos(angle)*offset*13;
    if(Math.max(Math.abs(px),Math.abs(pz))>worldEdge-14||height(px,pz)<wetAt(px,pz)+1.4) continue;
    if(sites.some(site=>Math.hypot(site.x-px,site.z-pz)<47)) continue;
    const b=kit.site();
    if(i%4===0){
      camp(b,kit,height,px,pz,631+i);
    } else {
      const choice=i%3, rand=scatter;
      const stones=[];
      for(let j=0;j<5;j++) stones.push([px+(rand()-.5)*8,pz+(rand()-.5)*8,3+rand()*3,1+rand()*3.5,
        2+rand()*3,choice?'#b4ac96':shale,rand()*tau]);
      kit.landscapeRocks(b,stones,569+i);
      if(i%2===0) fence(b,px,pz,px+Math.cos(angle)*11,pz+Math.sin(angle)*11,height,.87);
    }
    b.finish();
  }

  return {surfaces:kit.surfaces, animate(time,camera) {
    kit.animate(time,camera);
    for(const animate of animations) animate(reduced?time*.46:time,camera);
  }};
}

function trailPennant(batch,x,y,z,tint,seed){
  const pole=batch.timber;
  pole.beam(v(x,y-.23,z),v(x,y+2.65,z),.13,.14,p.fir);
  pole.beam(v(x-.06,y+2.58,z),v(x+1.23,y+2.58,z),.10,.10,p.oak);
  const geo=new T.PlaneGeometry(1.16,.65,9,4);
  const pos=geo.attributes.position;
  const initial=pos.array.slice();
  const cloth=new T.Mesh(geo,new T.MeshBasicMaterial({color:tint,side:T.DoubleSide}));
  const edges=[];
  for(let i=0;i<9;i++){
    const u=-.58+1.16*i/9, next=u+1.16/9;
    edges.push(u,-.325,0,next,-.325,0,u,.325,0,next,.325,0);
    if(i%2) edges.push(u,.16,0,u+.075,.21,0,u-.04,-.23,0,u+.025,-.18,0);
  }
  edges.push(-.58,-.325,0,-.58,.325,0,.58,-.325,0,.58,.325,0);
  const pen=new T.BufferGeometry();
  pen.setAttribute('position',new T.Float32BufferAttribute(edges,3));
  const stitches=new T.LineSegments(pen,
    new T.LineBasicMaterial({color:'#3e322b',transparent:true,opacity:.76}));
  cloth.add(stitches);
  cloth.position.set(x+.62,y+2.22,z+.057);
  batch.group.add(cloth);
  return (time,camera)=>{
    cloth.visible=cloth.position.distanceTo(camera)<135;
    if(!cloth.visible) return;
    const fold=(u,v)=>Math.sin(time*3+u*5+seed)*(.33-v)*(.12+u*.16);
    for(let i=0;i<pos.count;i++) pos.setZ(i,fold(initial[i*3],initial[i*3+1]));
    pos.needsUpdate=true;
    stitches.visible=cloth.position.distanceTo(camera)<38;
    if(stitches.visible){
      const ink=pen.attributes.position;
      for(let i=0;i<ink.count;i++) ink.setZ(i,fold(edges[i*3],edges[i*3+1])+.008);
      ink.needsUpdate=true;
    }
  };
}

function woodlandWings(group,height,x,z,seed){
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute([0,0,0,.26,.02,.15,.11,0,-.17],3));
  const bright=new T.MeshBasicMaterial({color:seed%2?'#edb552':'#e9bd7a',side:T.DoubleSide});
  const edge=new T.LineBasicMaterial({color:'#382921'});
  const wings=Array.from({length:5},(_,i)=>{
    const pivot=new T.Group();
    const pair=[-1,1].map(side=>{
      const flap=new T.Group();
      const wing=new T.Mesh(geom,bright);
      wing.add(new T.LineSegments(new T.EdgesGeometry(geom),edge));
      flap.scale.x=side;
      flap.add(wing);pivot.add(flap);
      return flap;
    });
    group.add(pivot);
    return {pivot,pair,phase:i*2.4};
  });
  return (time,camera)=>{
    const visible=Math.hypot(camera.x-x,camera.z-z)<47;
    for(const {pivot,pair,phase} of wings){
      pivot.visible=visible;
      if(!visible) continue;
      const t=time*.7+phase;
      const px=x+8+Math.cos(t)*3.9,pz=z+6+Math.sin(t*1.27)*3;
      pivot.position.set(px,height(px,pz)+1.25+Math.sin(t*2.1)*.52,pz);
      pivot.rotation.y=t;
      for(const [i,flap] of pair.entries()) flap.rotation.z=Math.sin(time*16+phase)*1.02*(i?1:-1);
    }
  };
}

function fence(batch,x,z,xx,zz,height,h=1.0){
  const count=Math.ceil(Math.hypot(x-xx,z-zz)/2.45);
  const nodes=Array.from({length:count+1},(_,i)=>{
    const t=i/count, a=mix(x,xx,t), c=mix(z,zz,t);
    return v(a,height(a,c),c);
  });
  for(let i=0;i<nodes.length;i++){
    const here=nodes[i];
    batch.timber.beam(here.clone().add(v(0,-.17,0)),here.clone().add(v(.035,h+.12,0)),.15,.17,p.fir,.76);
    if(i===count) continue;
    for(const pos of [.35,.76]){
      const lift=v(0,h*pos,0);
      batch.timber.beam(here.clone().add(lift),nodes[i+1].clone().add(lift),.14,.12,p.oak);
    }
  }
}

function rubbleArc(model,x,y,z,r,h,n,m,arcStart,arcEnd,seed){
  const rand=random(seed);
  for(let row=0;row<m;row++) for(let i=0;i<n;i++){
    const da=(arcEnd-arcStart)/n;
    const a=arcStart+(i+(row%2)*.34)*da+.021;
    const b=a+da-.045;
    const at=(a,rr,yy)=>v(x+Math.cos(a)*rr,y+yy,z+Math.sin(a)*rr);
    const low=row*h/m,high=low+h/m-.036;
    const ring=dy=>[at(a,r-.35,dy),at(a,r+.25,dy),at(b,r+.25,dy),at(b,r-.35,dy)];
    model.profile([ring(low),ring(high)],()=>p.mortar.clone().multiplyScalar(.79+rand()*.4));
  }
}

function masonryWall(model,x,z,xx,zz,height,maximum,seed){
  const rand=random(seed);
  const span=Math.hypot(xx-x,zz-z), count=Math.ceil(span/1.26);
  for(let i=0;i<count;i++){
    const t=(i+.5)/count;
    const a=mix(x,xx,t),b=mix(z,zz,t),y=height(a,b)+.05;
    const h=maximum*(.67+rand()*.39);
    for(let j=0;j<h/.38;j++){
      const offset=(j%2-.5)*.24;
      const u1=mix(x,xx,(i+offset)/count),u2=mix(x,xx,(i+.98+offset)/count);
      const v1=mix(z,zz,(i+offset)/count),v2=mix(z,zz,(i+.98+offset)/count);
      model.beam(v(u1,y+j*.38,v1),v(u2,y+j*.38+.04,v2),.68+rand()*.19,.366,
        p.mortar.clone().lerp(p.beige,rand()*.44).multiplyScalar(.74+rand()*.34));
    }
  }
}

function arch(model,x,y,z,r,step,depth,seed){
  const rand=random(seed), rings=14, columns=Math.ceil(step/.67);
  const pigments=['#9c8b73','#b5a285','#857866','#a7977e'].map(color);
  for(const s of [-1,1]) for(let i=0;i<columns;i++){
    const w=2.49-.55*(i/columns);
    model.box(x+s*(r+.46)+(rand()-.5)*.17,y+i*step/columns,z+(rand()-.5)*.13,w,step/columns*.96,depth+.26,
      pigments[(i+s+5)%4].clone().multiplyScalar(.86+rand()*.24));
  }
  for(let i=0;i<rings;i++){
    const a=i*Math.PI/rings+.013,b=(i+1)*Math.PI/rings-.014;
    const outer=r+1.12+(rand()-.5)*.24;
    const pos=(rad,a,zz)=>v(x+Math.cos(a)*rad,y+step+Math.sin(a)*rad,z+zz);
    const profile=zz=>[pos(r,b,zz),pos(outer,b,zz),pos(outer,a,zz),pos(r,a,zz)];
    model.profile([profile(-depth/2),profile(depth/2)],()=>pigments[i%4].clone().multiplyScalar(.85+rand()*.24));
  }
}

function shrine(batch,kit,x,z,y,scale){
  const size=5.1*scale, model=batch.stonework;
  const rand=random(287);
  for(let i=0;i<3;i++){
    const r=size-i*.77*scale;
    rubbleArc(model,x,y+i*.24*scale,z,r,.36*scale,12,1,0,tau,748+i);
  }
  model.box(x,y+.43*scale,z,3.44*scale,.86*scale,2.65*scale,p.mortar);
  model.box(x,y+.93*scale,z,2.8*scale,.28*scale,2.4*scale,p.bone);
  for(let i=0;i<7;i++){
    if(i===1||i===2) continue;
    const a=i*tau/7;
    const x2=x+Math.cos(a)*size*.90,z2=z+Math.sin(a)*size*.90;
    const h=(i%2===0?3.05:2.34)*scale;
    branch(model,[v(x2,y-.08,z2),v(x2+.096,y+h*.63,z2+.09),v(x2+.34,y+h,z2-.19)],
      [scale*.58,scale*.49,scale*.29],rand,p.mortar.clone().lerp(p.bone,.25+rand()*.51),5);
    kit.pillar(x2,z2,.48*scale,y-.11,y+h);
  }
  kit.platform(x-1.71*scale,x+1.71*scale,z-1.31*scale,z+1.31*scale,y+1.06*scale);
}

function ruinPortal(batch,kit,height,x,z,scale,seed){
  const y=height(x,z);
  arch(batch.stonework,x,y,z,2.23*scale,2.25*scale,1.52*scale,seed);
  for(const s of [-1,1]) kit.pillar(x+s*(2.23*scale+.46),z,.92,y-.12,y+4.34*scale);
}

function marketShelter(batch,x,z,y,shade){
  const span=2.5;
  for(const s of [-1,1]) for(const d of [-1,1]){
    batch.timber.beam(v(x+s*span,y-.16,z+d*1.36),v(x+s*span,y+2.45+(d<0?.29:0),z+d*1.36),.12,.13,p.fir);
  }
  const cloth=color(shade);
  for(let stripe=0;stripe<10;stripe++){
    const a=x-span+(stripe*.50),b=a+.50;
    const color=cloth.clone().lerp(p.paper,stripe%2===0?.12:.29);
    const sail=(xx,z,t)=>v(xx,y+2.43+(1-t)*.31+Math.sin(t*2.65)*.22,z);
    batch.fabric.quad(sail(a,z-1.55,0),sail(b,z-1.55,0),sail(b,z+1.55,1),sail(a,z+1.55,1),color);
    batch.fabric.quad(sail(a,z+1.55,1),sail(b,z+1.55,1),v(b,y+2.18,z+1.57),v(a,y+2.20,z+1.57),color);
  }
  batch.timber.box(x,y+.87,z-.35,3.31,.154,1.16,p.oak);
  for(const s of [-1,1]) batch.timber.box(x+s*1.52,y+.433,z-.35,.20,.88,.94,p.fir);
}

function camp(batch,kit,height,x,z,seed){
  const rand=random(seed), y=height(x,z);
  rubbleArc(batch.stonework,x,y-.08,z,1.21,.34,9,1,0,tau,seed);
  for(let i=0;i<5;i++){
    const a=rand()*tau,r=.38+rand()*.39;
    batch.timber.beam(v(x+Math.cos(a)*r,y+.07,z+Math.sin(a)*r),v(x-Math.cos(a)*r,y+.10,z-Math.sin(a)*r),
      .19,.19,p.dark);
  }
  marketShelter(batch,x-5,z+4,height(x-5,z+4),seed%2===0?'#9b7955':'#68775a');
  for(const s of [-1,1]) {
    const xx=x+s*3.4, zz=z-s*.15, y=height(xx,zz)+.38;
    batch.timber.beam(v(xx,y,zz-1.32),v(xx,y,zz+1.32),.43,.44,p.oak);
  }
  for(let i=0;i<4;i++){
    const xx=x+3.45+i*.58, zz=z+3.4, hy=height(xx,zz);
    batch.timber.box(xx,hy+.29,zz,.52,.62,.56,p.oak.clone().multiplyScalar(.79+rand()*.42));
  }
  kit.lantern(batch,x+3.1,height(x+3.1,z-2.34),z-2.34,seed);
}

function millWheel(group,x,y,z){
  const model=new Geometry(), dims=[2.92,2.60], r=dims[0];
  const at=(x,r,i)=>v(x,Math.sin(i*tau/18)*r,Math.cos(i*tau/18)*r);
  for(let i=0;i<18;i++){
    for(const s of [-1,1]) {
      model.beam(at(s*.38,r,i),at(s*.38,r,i+1),.24,.34,p.fir);
      model.beam(at(s*.38,dims[1],i),at(s*.38,dims[1],i+1),.13,.18,p.oak);
      if(i%3===0) model.beam(v(s*.39,0,0),at(s*.39,r,i),.15,.23,p.fir);
    }
    const t=i*tau/18;
    model.beam(v(-.53,Math.sin(t)*r,Math.cos(t)*r),v(.53,Math.sin(t)*r,Math.cos(t)*r),.29,.29,p.oak);
  }
  model.beam(v(-.79,0,0),v(.79,0,0),.48,.46,p.iron);
  const geometry=model.make();
  const pivot=new T.Group();
  addMesh(pivot,geometry,inkMaterial({kind:1}));
  addMesh(pivot,geometry,inkMaterial({outline:.035}));
  pivot.position.set(x,y,z);
  group.add(pivot);
  return t=>pivot.rotation.x=t*.31;
}

function fallMist(group,x,z,y){
  const rand=random(801), positions=[], seeds=[];
  for(let i=0;i<156;i++){
    positions.push(x+(rand()-.5)*22,y+rand()*.42,z+(rand()-.5)*6.7);
    seeds.push(rand(),rand(),rand());
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('seed',new T.Float32BufferAttribute(seeds,3));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{time:{value:0}},
    vertexShader:`
      attribute vec3 seed;
      uniform float time;
      varying float mist;
      void main(){
        float phase=fract(time*(.17+.12*seed.x)+seed.y);
        vec3 p=position+vec3((seed.x-.5)*phase*12.,sin(phase*3.1416)*(1.3+seed.z*5.),phase*(3.+seed.y*8.));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((155.+330.*seed.z)/max(1.,-mv.z),1.,41.);
        mist=sin(phase*3.1416)*(.35+seed.x*.26);
      }
    `,
    fragmentShader:`
      varying float mist;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float grain=length(vec2(p.x,p.y*1.18))+.032*sin(p.x*45.+p.y*9.);
        gl_FragColor=vec4(.74,.87,.79,(1.-smoothstep(.15,.5,grain))*mist);
        #include <colorspace_fragment>
      }
    `,
  });
  const point=new T.Points(geo,material);
  group.add(point);
  return t=>material.uniforms.time.value=t;
}

