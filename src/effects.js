import * as T from 'three';
import { Geometry, addMesh, color, random, v } from './geometry.js';
import { inkMaterial, sun } from './materials.js';
import { waterLine } from './land.js';

export function makeEffects(scene, streamX) {
  const rand=random(3619);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pollen=particles(scene, rand, reduced?55:172, 'pollen', streamX);
  const spray=particles(scene, rand, reduced?84:174, 'spray', streamX);
  const shaft=shafts(scene);
  const birds=makeBirds(scene);
  return t=>{
    const time=reduced?t*.38:t;
    pollen.uniforms.uTime.value=time;
    spray.uniforms.uTime.value=time;
    shaft.uniforms.uTime.value=time;
    birds(time);
  };
}

function particles(scene,rand,count,type,streamX){
  const mist=type==='spray';
  const position=[], offset=[];
  for(let i=0;i<count;i++){
    const angle=rand()*Math.PI*2;
    const r=rand()**.65;
    const x=mist?streamX+Math.cos(angle)*r*9.5:-23+rand()*65;
    const z=mist?-45.5+Math.sin(angle)*r*7.9:-54+rand()*126;
    const y=mist?waterLine+.15+rand()**2*.65:1.75+rand()*16;
    position.push(x,y,z);
    offset.push(rand(),rand(),rand());
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geo.setAttribute('seed',new T.Float32BufferAttribute(offset,3));
  const mat=new T.ShaderMaterial({
    uniforms:{uTime:{value:0},mist:{value:mist?1:0}},
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 seed;
      uniform float mist;
      uniform float uTime;
      varying float opacity;
      varying float pigment;
      void main(){
        vec3 p=position;
        float age=fract(uTime*(.16+seed.x*.12)+seed.y);
        if(mist>.5){
          p.z+=age*(1.9+seed.x*4.);
          p.x+=sin(seed.z*17.)*age*2.7;
          p.y+=sin(age*3.14)*(1.2+seed.x*4.5)*(1.-seed.y*.35);
        } else {
          p.x+=sin(uTime*.52+seed.x*28.)*(.46+seed.y*1.1);
          p.z+=sin(uTime*.33+seed.z*16.)*1.4;
          p.y+=cos(uTime*.72+seed.x*30.)*.61;
        }
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((mist>.5?(205.+seed.z*410.):(12.+seed.z*53.))/max(-mv.z,.15),1.,46.);
        pigment=seed.z;
        opacity=mix(smoothstep(1.,8.,-mv.z)*(.39+.61*pow(abs(sin(seed.x*18.+uTime*.63)),2.)),sin(age*3.14)*.39,mist);
      }
    `,
    fragmentShader:`
      uniform float mist;
      varying float opacity;
      varying float pigment;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=length(vec2(p.x,p.y*(mist>.5?1.13:1.35)));
        float brush=(1.-smoothstep(.20,.50,d));
        float fray=1.-smoothstep(.30,.48,d+.045*sin(p.x*39.+pigment*21.));
        vec3 amber=mix(vec3(.64,.36,.078),vec3(.99,.88,.48),pigment);
        vec3 cream=mix(vec3(.43,.64,.59),vec3(.85,.91,.74),pigment);
        gl_FragColor=vec4(mix(amber,cream,mist),opacity*brush*fray);
        #include <colorspace_fragment>
      }
    `,
  });
  const points=new T.Points(geo,mat);
  points.frustumCulled=false;
  scene.add(points);
  return mat;
}

function shafts(scene){
  const positions=[], uvs=[];
  const beams=[
    [-17,24,-24,51,1.58],[-9,24,-28,43,1.85],[-3,25,-24,42,.86],
    [-33,25,-46,55,1.8],[-36,28,-45,52,1.29],[0,20,-7,44,.93],
    [-23,32,-53,48,1.65],[-10,29,-49,48,1.42],
  ];
  for(const [x,y,z,drop,w] of beams){
    const from=v(x,y,z);
    const to=from.clone().addScaledVector(sun,-drop);
    const right=v(.82,0,-.57);
    const a=from.clone().addScaledVector(right,-w*.22);
    const b=from.clone().addScaledVector(right,w*.22);
    const c=to.clone().addScaledVector(right,w);
    const d=to.clone().addScaledVector(right,-w);
    for(const p of [a,b,c,a,c,d]) positions.push(p.x,p.y,p.z);
    uvs.push(0,0,1,0,1,1,0,0,1,1,0,1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  const material=new T.ShaderMaterial({
    uniforms:{uTime:{value:0}},transparent:true,side:T.DoubleSide,depthWrite:false,
    vertexShader:`
      varying vec2 antialias;
      void main(){
        antialias=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      uniform float uTime;
      varying vec2 antialias;
      void main(){
        float sides=pow(max(0.,1.-abs(antialias.x*2.-1.)),1.28);
        float beam=smoothstep(.03,.24,antialias.y)*(1.-smoothstep(.40,1.,antialias.y));
        float streak=.8+.2*sin(antialias.x*21.+antialias.y*4.+uTime*.42);
        gl_FragColor=vec4(.98,.82,.46,sides*beam*streak*.165);
        #include <colorspace_fragment>
      }
    `,
  });
  addMesh(scene,geo,material);
  return material;
}

function makeBirds(scene){
  const wing=new Geometry();
  const cover=color('#2d423d');
  wing.tri(v(0,0,.24),v(.41,.035,-.26),v(1.02,0,-.1),cover);
  wing.tri(v(0,0,.24),v(1.02,0,-.1),v(.69,0,.195),cover);
  const model=wing.make();
  const ink=inkMaterial({kind:5,twoSided:true});
  const flock=Array.from({length:5},(_,i)=>{
    const bird=new T.Group();
    const right=new T.Mesh(model,ink), left=new T.Mesh(model,ink);
    left.scale.x=-1;
    bird.scale.setScalar(.60 + i*.12);
    bird.add(right,left);
    scene.add(bird);
    return { bird,right,left };
  });
  return time=>{
    const shift=time*.144;
    flock.forEach(({bird,left,right},i)=>{
      const t=shift-i*.077;
      bird.position.set(-11+Math.cos(t)*32+Math.sin(i*2.)*4,29+Math.sin(t*2.+i*.25)*2.1+i*.7,-66+Math.sin(t)*18-i*1.8);
      bird.rotation.y=-t+.55;
      const beat=Math.sin(time*5.7-i*.99)*(.36+.25*Math.sin(t+i));
      right.rotation.z=beat;
      left.rotation.z=-beat;
    });
  };
}

