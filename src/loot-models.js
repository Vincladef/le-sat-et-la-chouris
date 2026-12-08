import { coinTier } from './economy.js';
import * as T from 'three';
import { Geometry, color, tau, v } from './geometry.js';
import { inkMaterial } from './materials.js';

const brass=color('#c59b52');
const bright=color('#ffdf84');
const dark=color('#765027');
const iron=color('#3d4942');
const wood=color('#936243');

function coinShape(large) {
  const shape=new Geometry(), r=large?.223:.157, n=large?11:9;
  const ring=(radius,y)=>Array.from({length:n},(_,i)=>v(Math.cos(i*tau/n)*radius,y,Math.sin(i*tau/n)*radius));
  shape.profile([ring(r*.91,-.037),ring(r,-.022),ring(r,.022),ring(r*.91,.037)],
    (j,i)=>[goldShade(i),i%2===0?dark:brass,goldShade(i+1)][j]);
  for(const s of [-1,1]){
    const center=v(0,s*.044,0);
    const rim=ring(r*.79,s*.038);
    for(let i=0;i<n;i++){
      const a=rim[i], b=rim[(i+1)%n];
      shape.tri(center,s===1?b:a,s===1?a:b,i%3===0?bright:brass);
    }
    const leaf=(x,z)=>v(x*r,s*.046,z*r);
    shape.quad(leaf(0,-.55),leaf(-.27,0),leaf(0,.52),leaf(.27,0),dark);
    shape.quad(leaf(0,-.44),leaf(-.15,0),leaf(0,.39),leaf(.15,0),bright);
  }
  const geo=shape.make();
  geo.rotateX(Math.PI/2);
  return geo;
}

function goldShade(i){return i%3===0?bright:brass;}

function bagShape(){
  const model=new Geometry();
  const rings=[
    [-.18,.079],[-.12,.19],[-.005,.217],[.13,.14],[.19,.084],[.216,.087],[.264,.128],
  ].map(([y,r],j)=>Array.from({length:8},(_,i)=>{
    const a=i*tau/8+.22;
    const pulse=.83+.24*Math.sin(i*3.86+j*.45);
    return v(Math.cos(a)*r*pulse,y+Math.sin(i*2.7+j)*.021,Math.sin(a)*r*.82*pulse);
  }));
  model.profile(rings,(i,j)=>i===4?dark:color('#d4a467').multiplyScalar(.77+.27*(j*173%7)/6));
  const strap=color('#ffcf7e');
  model.beam(v(-.029,.184,.076),v(-.116,.065,.132),.026,.018,strap,.70);
  model.beam(v(.022,.196,.075),v(.087,.131,.183),.022,.018,strap,.70);
  model.box(0,.08,.157,.089,.093,.017,dark);
  return model.make();
}

function chestShape(){
  const base=new Geometry(), lid=new Geometry(), inside=new Geometry();
  const studs=color('#d8ad69');
  for(const s of [-1,1]){
    for(let i=0;i<4;i++){
      const at=.090+i*.087;
      const shade=wood.clone().multiplyScalar(.82+(i*3%4)*.078);
      base.box(0,at,s*.278,.955,.084,.093,shade);
      base.box(s*.476,at,0,.079,.086,.51,shade);
    }
    base.box(s*.408,.202,.328,.10,.399,.040,iron);
    base.box(s*.407,.19,-.320,.094,.355,.042,iron);
    for(const dy of [.09,.31]){
      base.box(s*.405,dy,.356,.033,.030,.023,studs);
      base.box(s*.427,dy,-.34,.033,.030,.022,studs);
    }
  }
  base.box(0,.039,0,1.012,.079,.662,dark);
  for(const s of [-1,1]){
    base.box(0,.392,s*.31,1.035,.053,.068,iron);
    base.box(s*.479,.392,0,.076,.053,.551,iron);
  }
  base.box(0,.282,.346,.192,.230,.059,brass);
  base.box(0,.284,.380,.061,.092,.017,iron);
  for(let i=0;i<7;i++){
    const a=i/7,b=(i+1)/7;
    const pt=(x,t)=>v(x,.18*Math.sin(t*Math.PI)+.018,.662*t);
    const shade=wood.clone().multiplyScalar(.86+(i*11%9)*.038);
    lid.quad(pt(-.522,a),pt(-.522,b),pt(.522,b),pt(.522,a),shade);
    for(const s of [-1,1]){
      const x=s*.415;
      lid.quad(pt(x-.041,a).add(v(0,.018,0)),pt(x-.041,b).add(v(0,.018,0)),
        pt(x+.041,b).add(v(0,.018,0)),pt(x+.041,a).add(v(0,.018,0)),iron);
      lid.tri(v(s*.518,0,.33),pt(s*.518,a),pt(s*.518,b),shade);
    }
  }
  lid.box(0,-.015,.335,1.045,.055,.681,wood);
  inside.box(0,.295,0,.84,.025,.44,color('#e8b84f'));
  return [base.make(),lid.make(),inside.make()];
}

function deviceShape(){
  const model=new Geometry();
  model.box(0,.09,0,.57,.17,.53,iron);
  model.box(0,.18,0,.42,.072,.417,brass);
  model.beam(v(0,.17,0),v(0,.37,0),.14,.14,wood,.62);
  model.box(0,.389,0,.14,.088,.14,color('#e9b569'));
  for(const s of [-1,1]) model.beam(v(s*.25,.09,.19),v(s*.36,.032,.29),.076,.084,iron);
  return model.make();
}

function canisterShape(){
  const model=new Geometry();
  const rings=[[0,.10],[.033,.143],[.125,.144],[.214,.144],[.283,.118],[.318,.086]].map(([y,r])=>
    Array.from({length:8},(_,i)=>v(Math.cos(i*tau/8)*r,y,Math.sin(i*tau/8)*r)));
  const body=color('#788d70');
  model.profile(rings,(i,j)=>(i===2?bright:i===0||i===4?iron:body).clone().multiplyScalar(j%2?.83:1));
  model.box(0,.334,0,.147,.053,.138,iron);
  model.beam(v(.057,.357,-.016),v(.157,.36,-.016),.042,.059,brass);
  return model.make();
}

export function lootModels() {
  const paint=inkMaterial({kind:1});
  const gold=inkMaterial({kind:2,twoSided:true});
  const ink=inkMaterial({outline:.019});
  const edge=inkMaterial({outline:.024});
  const coin=coinShape(false), large=coinShape(true), bag=bagShape(), device=deviceShape(), canister=canisterShape();
  const [chest,lid,inside]=chestShape();
  const ghostMaterial=new T.MeshBasicMaterial({color:'#d6e8aa',transparent:true,opacity:.38,depthWrite:false,wireframe:false});
  const traceGeometry=new T.RingGeometry(.19,.245,10);
  traceGeometry.rotateX(-Math.PI/2);
  const traceBase=new T.MeshBasicMaterial({color:'#e4af53',transparent:true,depthWrite:false,side:T.DoubleSide});
  function engraved(geometry,material,line=edge){
    const root=new T.Group();
    root.add(new T.Mesh(geometry,material),new T.Mesh(geometry,line));
    return root;
  }
  return {
    coin(value){const tier=coinTier(value);return engraved(tier==='pouch'?bag:tier==='large'?large:coin,tier==='pouch'?paint:gold,ink);},
    chest(){
      const root=new T.Group();
      root.add(engraved(chest,paint));
      const hinge=new T.Group();
      hinge.position.set(0,.417,-.333);
      hinge.add(engraved(lid,paint));
      const shine=new T.Mesh(inside,gold);
      shine.visible=false;
      root.add(hinge,shine);
      return {root,hinge,shine};
    },
    device:()=>engraved(device,paint),
    canister:()=>engraved(canister,paint,ink),
    ghost:()=>new T.Mesh(device,ghostMaterial),
    ghostMaterial,
    trace(){return new T.Mesh(traceGeometry,traceBase.clone());},
  };
}

export function smokeCloud(x,y,z,radius,duration,seconds,floor) {
  const positions=[], seeds=[];
  const count=radius>100?560:278;
  for(let i=0;i<count;i++){
    const a=i*2.399963, r=Math.sqrt(i/count)*radius*.91;
    const px=x+Math.cos(a)*r, pz=z+Math.sin(a)*r;
    const bottom=floor(px,pz);
    positions.push(px,bottom+.6+(i*7%19)*(radius>100?.62:.37),pz);
    seeds.push((i*37%41)/41,(i*71%43)/43);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('seed',new T.Float32BufferAttribute(seeds,2));
  geo.computeBoundingSphere();
  geo.boundingSphere.radius+=15;
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{age:{value:0},elapsed:{value:0},scale:{value:radius>100?2.35:1}},
    vertexShader:`
      attribute vec2 seed;
      uniform float elapsed;
      uniform float age;
      uniform float scale;
      varying vec2 tint;
      void main(){
        tint=seed;
        vec3 p=position;
        p.y+=seed.y*4.6*age+sin(seed.x*13.4+elapsed*.8)*.88;
        p.x+=sin(seed.x*29.+age*3.3)*age*3.5;
        p.z+=age*4.8;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((4400.+seed.x*3550.)*scale/max(-mv.z,.15),4.,340.);
      }
    `,
    fragmentShader:`
      uniform float age;
      varying vec2 tint;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=length(vec2(p.x*1.03,p.y*1.17))+.073*sin(p.x*16.3+tint.x*19.)*sin(p.y*18.1-tint.y*27.);
        float silhouette=1.-smoothstep(.38,.51,d);
        float density=silhouette*smoothstep(0.,.055,age)*(1.-smoothstep(.72,1.,age));
        float ridge=smoothstep(.22,.40,d)*.36;
        float strokes=(1.-smoothstep(.10,.23,abs(fract(p.x*17.+p.y*9.+tint.x)-.5)))*ridge*.23;
        vec3 pigment=mix(vec3(.33,.405,.38),vec3(.75,.78,.70),tint.x*.82+.13);
        gl_FragColor=vec4(pigment*(1.-ridge-strokes),density*.78);
        #include <colorspace_fragment>
      }
    `,
  });
  const point=new T.Points(geo,material);
  return {point,animate(time){
    material.uniforms.age.value=(time-seconds)/duration;
    material.uniforms.elapsed.value=time;
  },dispose(){geo.dispose();material.dispose();}};
}

