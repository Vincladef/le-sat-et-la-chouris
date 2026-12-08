import * as T from 'three';
import { color, v } from './geometry.js';

export const sun = v(-0.47, 0.30, -0.83).normalize();

const atmosphere = `
  vec3 air(vec3 p, vec3 base) {
    float depth = length(p-cameraPosition);
    float elevation = clamp((p.y-cameraPosition.y+13.)/71.,0.,1.);
    float groundFog = (1.-elevation) * (1.-exp(-depth*.0066));
    float distanceFog = smoothstep(45.,708.,depth);
    vec3 mist = mix(vec3(.34,.48,.43),vec3(.39,.46,.575), smoothstep(76.,570.,depth)*.79 + elevation*.16);
    float veil = clamp(distanceFog*.91 + groundFog*.30,0.,.94);
    return mix(base,mist,veil);
  }
  float hash(vec2 p) {
    vec3 q=fract(vec3(p.xyx)*.1031);
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float grain(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    vec2 u=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
  }
`;

const objectVertex = `
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vColor;
  varying vec3 vDirection;
  varying float vEdge;
  uniform float uTime;
  uniform float uWind;
  uniform float uOutline;
  void main() {
    vec4 origin = vec4(0.,0.,0.,1.);
    vec4 point = vec4(position,1.);
    vec3 axis = normal;
    vColor = color;
    #ifdef USE_INSTANCING
      origin = instanceMatrix * origin;
      point = instanceMatrix * point;
      axis = normalize(mat3(instanceMatrix) * axis);
    #endif
    #ifdef USE_INSTANCING_COLOR
      vColor *= instanceColor;
    #endif
    origin = modelMatrix * origin;
    point = modelMatrix * point;
    axis = normalize(mat3(modelMatrix) * axis);
    float height = max(0.,position.y);
    float wind = uWind*height*(.45*sin(uTime*1.52+origin.x*.11+origin.z*.10)
                +.27*sin(uTime*2.7+origin.z*.23+height*.31));
    point.x += wind;
    point.z += wind*.49;
    float dist = length(point.xyz-cameraPosition);
    vEdge = 1.-smoothstep(70.,156.,dist);
    float pressure = .79 + .18*sin(position.y*9.3+position.x*11.) + .11*cos(position.z*14.-position.y*6.);
    point.xyz += axis*uOutline*pressure*mix(.5,1.22,vEdge);
    vLocal = position;
    vWorld = point.xyz;
    vDirection = axis;
    gl_Position = projectionMatrix * viewMatrix * point;
  }
`;

const objectVaryings = `
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vColor;
  varying vec3 vDirection;
  varying float vEdge;
`;

function uniformTime() { return { value: 0 }; }

export function inkMaterial({ kind = 0, wind = 0, outline = 0, twoSided = false } = {}) {
  const uTime = uniformTime();
  return new T.ShaderMaterial({
    side: outline ? T.BackSide : (twoSided ? T.DoubleSide : T.FrontSide),
    vertexColors: true,
    defines: { INK_KIND: kind.toFixed(1) },
    uniforms: {
      uTime, uWind: { value: wind }, uOutline: { value: outline },
      uSun: { value: sun },
    },
    vertexShader: objectVertex,
    fragmentShader: outline ? `
      ${objectVaryings}
      ${atmosphere}
      void main() {
        vec3 ink = mix(vec3(.013,.025,.023),vColor*.41,vEdge < .20 ? .62 : .16);
        gl_FragColor = vec4(air(vWorld,ink),1.);
        #include <colorspace_fragment>
      }
    ` : `
      ${objectVaryings}
      ${atmosphere}
      uniform vec3 uSun;
      const float uKind=INK_KIND;
      uniform float uTime;

      float pen(vec2 p, float spacing, float wobble) {
        p *= spacing;
        float rows = p.x + p.y*.37 + .15*sin(p.x*.55 + p.y*.27);
        float row = floor(rows);
        float along = p.y * .24;
        float seed = hash(vec2(row, floor(along)));
        float bend = .16*sin(p.y*.72+row*2.37)+.06*sin(p.y*1.84+seed);
        float stripe = abs(fract(rows + bend*wobble + seed*.17)-.5);
        float footprint = fwidth(rows);
        float width = .082+seed*.121;
        float stroke = 1.-smoothstep(width-footprint*.35,width+footprint*.65,stripe);
        float alongLine = fract(along+hash(vec2(row,2.)));
        float segment = smoothstep(.01,.13,alongLine)*(1.-smoothstep(.53+seed*.16,.97,alongLine));
        return stroke*segment*(1.-smoothstep(.24,.90,footprint));
      }

      void main() {
        vec3 n = normalize(cross(dFdx(vWorld),dFdy(vWorld)));
        if (!gl_FrontFacing) n = -n;
        float facing = dot(n,uSun);
        float stepLight = .58 + .17*smoothstep(-.32,-.22,facing) + .13*smoothstep(.04,.12,facing)
          + .25*smoothstep(.43,.50,facing);
        vec3 cool = vec3(.75,.91,1.10);
        vec3 gold = vec3(1.15,1.067,.850);
        vec3 base = vColor * stepLight * mix(cool,gold,smoothstep(-.25,.78,facing));

        if (uKind < .5) {
          float crowns = sin(vWorld.x*.205 + sin(vWorld.z*.123)*2.1)*sin(vWorld.z*.173-vWorld.x*.09);
          float breaks = sin(vWorld.x*.38+vWorld.z*.22)*.16 + sin(vWorld.z*.45)*.13;
          float dapple = smoothstep(-.04,.24,crowns + breaks + .08*sin(uTime*.32+vWorld.z*.18));
          base *= mix(vec3(.56,.71,.67),vec3(1.22,1.16,.93),dapple);
        }

        if (uKind < 3.5 && vEdge > .025) {
          vec3 q = uKind < .5 ? vWorld : vLocal;
          vec3 blend = abs(n);
          vec2 coords = blend.y > .64 ? vec2(q.x,q.z) : vec2(q.x*.64 + q.z*.77,q.y);
          if (uKind > .5 && uKind < 1.5) {
            coords = vec2(q.x*.76+q.z*.68,q.y*.47);
          }
          if (uKind > 2.5) coords = vec2(q.x*.88 + q.z*.30,q.y*.91 + q.z*.51);
          float textureScale = uKind < .5 ? 9.7 : (uKind < 1.5 ? 12.6 : 8.6);
          float dry = grain(coords*2.7);
          float slant = uKind > .5 && uKind < 1.5 ? .55 : 1.;
          vec2 bend=vec2(.09*sin(coords.y*1.14+coords.x*.73),.10*sin(coords.x*.65-coords.y*.76));
          float scratch = pen(vec2(coords.x*slant,coords.y)+bend,textureScale,1.);
          float crosses = pen(vec2(coords.x+.42*coords.y,-coords.y+.14),textureScale*.76,1.1);
          float shadow = 1.-smoothstep(-.62,.65,facing);
          float patches = smoothstep(.21,.76,dry);
          float mark = scratch*(.26+.54*shadow)*patches + crosses*shadow*shadow*.56*dry;
          base = mix(base,vec3(.017,.036,.034),clamp(mark,0.,.88)*vEdge*(uKind < .5 ? .83 : 1.));
          float specks = grain(coords*65.);
          base *= 1. + (specks-.47)*.14*mix(.22,1.,vEdge);
          if (uKind > 2.5) {
            vec2 strata=vec2(vWorld.x*.24+vWorld.z*.18,vWorld.y*.36+vWorld.x*.08);
            float rough=grain(strata*2.7);
            float fissure=1.-smoothstep(.043,.16,abs(fract(strata.y+rough*.25+strata.x*.27)-.5));
            base *= mix(1.,.91+rough*.24-fissure*.34*smoothstep(.21,.60,grain(strata*vec2(1.5,.51))),vEdge);
          }
        }
        if (uKind > 4.5) base = vColor;
        gl_FragColor = vec4(air(vWorld,base),1.);
        #include <colorspace_fragment>
      }
    `,
  });
}

export function sky(scene) {
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      uSun: { value: sun },
      uTime: uniformTime(),
      zenith: { value: color('#7caeb9') }, horizon: { value: color('#ffdb98') },
      twilight: { value: color('#d8e6d0') }, peach: { value: color('#e99b67') },
    },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 ray;
      uniform vec3 uSun;
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform vec3 twilight;
      uniform vec3 peach;
      uniform float uTime;
      ${atmosphere}
      void main() {
        vec3 dir = normalize(ray);
        float toward = max(dot(dir,uSun),0.);
        float elevation = max(0.,dir.y);
        float sunlight = pow(toward,4.);
        vec3 pale = mix(twilight,horizon,.36+.62*sunlight);
        vec3 base = mix(pale,zenith,smoothstep(.015,.77,elevation));
        base = mix(base,peach,pow(toward,12.)*.27);
        float sunDisk = smoothstep(.9982,.99875,toward);
        base = mix(base,vec3(1.,.86,.52),sunDisk*.96);
        vec2 uv = dir.xz / (max(dir.y,.0)+.29);
        vec2 flow = vec2(uv.x*4.7+uv.y*1.5,uv.y*9.6-uv.x*.46) + vec2(.021,-.012)*uTime;
        float cloud = grain(flow)*.53+grain(flow*2.04+12.)*.26+grain(flow*4.25-9.)*.13+grain(flow*8.)*.08;
        float ribbon = smoothstep(.53,.69,cloud) * smoothstep(.02,.19,elevation) * (1.-smoothstep(.52,.87,elevation));
        vec3 cloudColor = mix(vec3(.78,.76,.66),vec3(1.,.83,.56),sunlight);
        base = mix(base,cloudColor,ribbon*.76);
        base += (hash(gl_FragCoord.xy)-.5)*.014;
        gl_FragColor = vec4(base,1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new T.Mesh(new T.SphereGeometry(366, 34, 20), material);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);
  return dome;
}

export function waterMaterial(fall = false, stillness = 0) {
  return new T.ShaderMaterial({
    side: fall ? T.DoubleSide : T.FrontSide,
    vertexColors: true,
    uniforms: { uTime: uniformTime(), uFall: { value: fall ? 1 : 0 }, uSource: { value: 0 }, uStill: { value: stillness } },
    vertexShader: `
      varying vec3 vWorld;
      varying vec3 vColor;
      void main(){
        vColor = color;
        vWorld = (modelMatrix*vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.);
      }
    `,
    fragmentShader: `
      varying vec3 vWorld;
      varying vec3 vColor;
      uniform float uTime;
      uniform float uFall;
      uniform float uSource;
      uniform float uStill;
      ${atmosphere}
      void main(){
        vec3 p=vWorld;
        vec2 uv = p.xz;
        vec3 sea = vColor;
        if (uFall > .5) {
          float cuts = smoothstep(.67,.94,grain(vec2(p.x*3.1,p.y*.24+uTime*2.7)));
          float ripples = smoothstep(.70,.95,grain(vec2(p.x*10.,p.y*.65+uTime*4.0)));
          float stripe = .5+.5*sin(p.x*25.+sin(p.y*.47+uTime)*.46);
          sea = mix(vColor,vec3(.85,.91,.72),.16+cuts*.58+ripples*.24+stripe*.10);
        } else {
          float drift = grain(uv*.12) * 3.2;
          float swell = sin(uv.y*3.15 + sin(uv.x*1.45+uv.y*.19)*1.01 + drift + uTime*1.4);
          float glint = smoothstep(.80,.98,swell)*smoothstep(.52,.84,grain(vec2(uv.x*.53+uTime*.06,uv.y*.59)));
          glint *= 1.-smoothstep(.65,1.8,fwidth(uv.y*3.15));
          float broken = smoothstep(.26,.86,grain(vec2(uv.x*.86,uv.y*1.3+uTime*.24)));
          sea *= .85+.22*broken;
          sea = mix(sea,vec3(.76,.87,.68),glint*(.49-uStill*.26));
          float wake = length(vec2((p.x-uSource)*.83,(p.z+47.)*.83));
          float fizz = smoothstep(.45,.88,grain(uv*vec2(4.2,2.4)-vec2(0.,uTime*2.3)));
          float loops = pow(max(0.,sin(wake*5.2-uTime*2.6+fizz*1.7)),13.);
          float foam = (fizz*.71+loops*.54)*(1.-smoothstep(3.,11.,wake));
          sea = mix(sea,vec3(.79,.90,.77),clamp(foam,0.,.78));
        }
        gl_FragColor = vec4(air(vWorld,sea),1.);
        #include <colorspace_fragment>
      }
    `,
  });
}

