import { Geometry, addMesh, clamp, color, mix, noise, random, smooth, tau, v } from './geometry.js';
import { inkMaterial, waterMaterial } from './materials.js';

export const start = { x: 16.8, z: 46, yaw: .225, pitch: -.065 };
export const coreEdge = 120;
export const waterLine = -4.15;
export const bridge = { west: -29, east: 8, z: 12, width: 3.06 };
export const cabin = { x: -39, z: 20, y: 3.55 };
export const tower = { x: 28, z: -35, y: 11.6 };

export const trails = [
  { width: 1.75, points: [[31,76,8],[23,61,8.35],[16.8,46,8.7],[15,38,7.85],[19,31,5.95],[20,23,4.35],[16,16,3.8],[8,12,3.55]] },
  { width: 1.29, points: [[20,23,4.35],[25,15,5.65],[27,4,7],[24,-6,8.05],[21,-16,9.3],[23,-27,10.15],[28,-35,11.55],[40,-43,12.6],[52,-46,14],[57,-56,16],[54,-65,22]] },
  { width: 1.49, points: [[-29,12,3.55],[-33,12,3.6],[-37,16,3.62],[-39,20,3.55],[-46,25,4.25],[-50,33,5.1],[-45,42,6.65],[-39,48,7.3],[-32,57,7.4]] },
  { width: 1.23, points: [[-33,12,3.6],[-37,3,4.9],[-38,-5,6.45],[-43,-14,8],[-48,-21,10.6],[-53,-35,15.2]] },
  { width: 1.28, points: [[27,4,7],[35,0,8.3],[41,-5,8.95],[46,-11,9.9],[52,-18,11],[61,-19,10.6],[70,-16,10.4]] },
  { width: 1.05, points: [[16,16,3.8],[12,20,2.1],[9,26,.1],[6,33,-2.8],[7,40,-3.85],[10,49,-2.5],[14,54,1.3],[18,57,5.1],[23,61,8.35]] },
  { width: 2.45, points: [[31,76,8],[34,85,9.3],[47,102,12.1],[61,117,13.4]] },
  { width: 2.26, points: [[-32,57,7.4],[-49,65,8.6],[-71,72,11.9],[-89,83,15.2],[-112,92,16.9]] },
  { width: 2.30, points: [[54,-65,22],[51,-76,24],[40,-84,26],[56,-99,27.7],[73,-119,31]] },
  { width: 2.12, points: [[70,-16,10.4],[83,-5,13.9],[95,16,15.2],[109,38,16.9]] },
];

export function riverX(z) {
  return -12 + 4.1 * Math.sin(z * .045 + .4) + 1.9 * Math.sin(z * .1 - .8);
}

export function riverRadius(z) {
  return 7.3 + 5.4 * Math.exp(-((z - 43) ** 2) / 610) + 1.1 * Math.cos(z * .092);
}

export function pathAt(x, z) {
  let nearest = { d: Infinity, width: 1, y: 0 };
  for (const { width, points } of trails) {
    for (let i = 1; i < points.length; i++) {
      const [ax, az, ay] = points[i-1];
      const [bx, bz, by] = points[i];
      const dx = bx - ax;
      const dz = bz - az;
      const t = clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz), 0, 1);
      const d = (x-ax-dx*t)**2 + (z-az-dz*t)**2;
      if (d < nearest.d) nearest = { d, width, y: mix(ay,by,t) };
    }
  }
  nearest.d = Math.sqrt(nearest.d);
  return nearest;
}

export function terrainHeight(x, z, path = pathAt(x,z)) {
  const offset = x - riverX(z);
  const shore = Math.abs(offset) - riverRadius(z);
  const bank = smooth(-2.2, 14.5, shore);
  const regularShelf = smooth(-44,-54,z + Math.sin(x*.065)*2.8);
  const shelf = mix(smooth(-52.3,-56.4,z),regularShelf,smooth(5.5,12,Math.abs(offset)));
  const east = smooth(5, 65, x);
  const west = smooth(-22, -86, x);
  const hills = 5.2 * (Math.cos(z*.034+.83)*.5+.5) + 3.95 * noise(x*.69, z*.74);
  const spine = Math.exp(-((x-30)**2)/860-((z+35)**2)/1250)*7.5;
  const outer = 21*west*west + 13.5*east*east + 8.5*smooth(66,145,z);
  let y = mix(-6.9 + noise(x,z)*.84, 3.2+hills+spine+outer, bank);
  y += shelf * (21 + 10 * west + noise(x*.67,z)*3.1);
  y += Math.sin(x*.277+z*.08)*.33 + Math.sin(z*.39-x*.21)*.19;
  y = mix(y, path.y + noise(x*1.9,z*1.9)*.13, 1-smooth(path.width*.66,path.width+3.45,path.d));
  const pad = 1-smooth(5.1,10.2,Math.hypot((x-cabin.x)*.91,z-cabin.z));
  const lookout = 1-smooth(3.2,7.3,Math.hypot(x-tower.x,z-tower.z));
  y = mix(y, cabin.y-.05, pad*.98);
  y = mix(y, tower.y-.08, lookout*.96);
  if (Math.abs(z-bridge.z) < 6) {
    const landing = 1-smooth(1.7,6,Math.abs(z-bridge.z));
    const ends = Math.max(1-smooth(1.5,5,Math.abs(x-bridge.east)), 1-smooth(1.5,5,Math.abs(x-bridge.west)));
    y = mix(y, 3.49, landing*ends);
  }
  return y;
}

export function seamHeight(x,z) {
  const across=Math.abs(x)>Math.abs(z);
  const edge=(across?Math.sign(x):Math.sign(z))*coreEdge;
  const along=clamp(across?z:x,-coreEdge,coreEdge);
  // Both the 1.5 m vallon grid and the 4 m sector grid sample each 12 m section.
  const step=12;
  const low=Math.floor(along/step)*step;
  const high=Math.min(coreEdge,low+step);
  const get=at=>across?terrainHeight(edge,at):terrainHeight(at,edge);
  return mix(get(low),get(high),(along-low)/step);
}

export function bridgeHeight(x) {
  const t = clamp((x-bridge.west)/(bridge.east-bridge.west),0,1);
  return 3.60 - Math.sin(Math.PI*t)*1.66;
}

export function landscape(scene) {
  const step = 1.5;
  const blocks = 16;
  const across = 10;
  const rows = 10;
  const originX = -coreEdge;
  const originZ = -coreEdge;
  const stride = across * blocks + 1;
  const points = [];
  const colors = [];
  const heights = new Float32Array(stride * (rows * blocks + 1));
  const ground = inkMaterial();
  const grass = color('#81934d');
  const moss = color('#526e49');
  const dryGrass = color('#ada16b');
  const loam = color('#c7a375');
  const soilDark = color('#90664d');
  const gravel = color('#666456');
  for (let j = 0; j <= rows*blocks; j++) {
    for (let i = 0; i <= across*blocks; i++) {
      const x = originX + i*step;
      const z = originZ + j*step;
      const path = pathAt(x,z);
      const edge=Math.max(Math.abs(x),Math.abs(z));
      const raw=terrainHeight(x,z,path);
      const y=edge>104?mix(raw,seamHeight(x,z),smooth(104,coreEdge,edge)):raw;
      const slope = Math.max(Math.abs(terrainHeight(x+.82,z)-y),Math.abs(terrainHeight(x,z+.82)-y));
      const pattern = noise(x,z)*.5+.5;
      const pathBlend = 1-smooth(path.width*.7,path.width*1.24,path.d+noise(x*5,z*5)*.24);
      const bank = smooth(waterLine-1.6,waterLine+.8,y)*.66 + smooth(waterLine+.8,waterLine+2.6,y)*.34;
      const shade = moss.clone().lerp(grass,pattern).lerp(dryGrass,smooth(.61,.92,pattern)*.71)
        .lerp(gravel,smooth(.57,1.6,slope)*.9)
        .lerp(soilDark,(1-bank)*.68)
        .lerp(soilDark.clone().lerp(loam,.55+.44*pattern),pathBlend*.97);
      points.push(v(x,y,z));
      colors.push(shade);
      heights[j*stride+i] = y;
    }
  }
  for (let bz=0; bz<rows; bz++) {
    for (let bx=0; bx<across; bx++) {
      const mesh = new Geometry();
      const rand = random(91 + bx + bz*across);
      for (let j=bz*blocks; j<(bz+1)*blocks; j++) {
        for (let i=bx*blocks; i<(bx+1)*blocks; i++) {
          const a=j*stride+i, b=a+1, c=a+stride, d=c+1;
          const pigment = (u, w, q) => {
            const value = .93 + rand()*.145;
            return [u,w,q].map(k => colors[k].clone().multiplyScalar(value));
          };
          if ((i+j)%2) {
            mesh.tri(points[a],points[c],points[d],pigment(a,c,d));
            mesh.tri(points[a],points[d],points[b],pigment(a,d,b));
          } else {
            mesh.tri(points[a],points[c],points[b],pigment(a,c,b));
            mesh.tri(points[b],points[c],points[d],pigment(b,c,d));
          }
        }
      }
      addMesh(scene,mesh.make(),ground);
    }
  }
  return {
    ground,
    height(x,z) {
      const ix = clamp((x-originX)/step,0,stride-1.001);
      const iz = clamp((z-originZ)/step,0,rows*blocks-.001);
      const i = Math.floor(ix), j = Math.floor(iz);
      const u = ix-i, w = iz-j;
      const a=j*stride+i;
      const h=heights[a], b=heights[a+1], c=heights[a+stride], d=heights[a+stride+1];
      if ((i+j)%2) return u>w ? h+(b-h)*u+(d-b)*w : h+(d-c)*u+(c-h)*w;
      return u+w<1 ? h+(b-h)*u+(c-h)*w : d+(c-d)*(1-u)+(b-d)*(1-w);
    },
  };
}

export function makeWater(scene) {
  const pool = new Geometry();
  const flood = new Geometry();
  const opal = color('#75b7a5');
  const jade = color('#2f7774');
  const blue = color('#326c72');
  for(let z=-49;z<137;z+=1.55) {
    const next=Math.min(120,z+1.55);
    const strip = (at, i) => v(riverX(at)+(i/4-1)*(riverRadius(at)+8),waterLine,at);
    for(let i=0;i<8;i++){
      const tint = jade.clone().lerp(blue,.55+.25*noise(i,z)).lerp(opal,.13+.20*Math.abs(i-3.5)/3.5);
      pool.quad(strip(z,i),strip(next,i),strip(next,i+1),strip(z,i+1),tint);
    }
    if(next===120) break;
  }
  const span = 5.15;
  const streamX = riverX(-50);
  for(let i=0;i<19;i++) {
    const a=streamX-span+2*span*i/19;
    const b=streamX-span+2*span*(i+1)/19;
    const fallPoint = (x, t) => {
      const spread = (1.03 - t*.11) + (1-smooth(0,.27,t))*.12;
      return v(streamX+(x-streamX)*spread, mix(waterLine-.43,17.4,t)
        + (Math.sin((x-streamX)*.53)*.41+.22*Math.sin(x*3.1))*t,
      -48.5 - t*t*4.7 + .28*Math.sin(x*2.35) + .21*Math.sin(t*7.+x));
    };
    for(let j=0;j<20;j++){
      const t=j/20, n=(j+1)/20;
      const tint = opal.clone().lerp(jade,.07+.59*Math.abs(Math.sin(i*1.86)));
      flood.quad(fallPoint(a,t),fallPoint(b,t),fallPoint(b,n),fallPoint(a,n),tint);
    }
    const lipA=fallPoint(a,1), lipB=fallPoint(b,1);
    const upstreamA=lipA.clone().add(v(0,.29,-5.7)), upstreamB=lipB.clone().add(v(0,.29,-5.7));
    flood.quad(lipA,upstreamA,upstreamB,lipB,opal.clone().lerp(jade,.24+(i%5)*.11));
  }
  const still = waterMaterial();
  still.uniforms.uSource.value = streamX;
  const falling = waterMaterial(true);
  addMesh(scene,pool.make(),still);
  addMesh(scene,flood.make(),falling);
  return { streamX, animate(time) {
    still.uniforms.uTime.value = time;
    falling.uniforms.uTime.value = time;
  } };
}

export const viewPlaces = [
  { title:'Le vallon des Grands Pins', x:16.8, z:46, radius:17 },
  { title:'Le pont des Aulnes', x:-8, z:12, radius:22 },
  { title:'La cabane forestière', x:-39, z:20, radius:16 },
  { title:'La tour de veille', x:28, z:-35, radius:19 },
  { title:'La porte de schiste', x:53, z:-17, radius:17 },
  { title:'Le bassin des chutes', x:3, z:-33, radius:17 },
];

