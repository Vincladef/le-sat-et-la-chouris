// Sample the same facets used by the rendered rock, in the instance's local coordinates.
const shapes=new WeakMap();

function facets(geometry){
  if(shapes.has(geometry)) return shapes.get(geometry);
  geometry.computeBoundingBox();
  const triangles=[], positions=geometry.attributes.position;
  for(let i=0;i<positions.count;i+=3){
    const ax=positions.getX(i), az=positions.getZ(i), ay=positions.getY(i);
    const dx=positions.getX(i+1)-ax,dz=positions.getZ(i+1)-az;
    const ex=positions.getX(i+2)-ax,ez=positions.getZ(i+2)-az;
    const cross=dx*ez-dz*ex;
    if(Math.abs(cross)<1e-8) continue;
    triangles.push({ax,az,ay,dx,dz,ex,ez,cross,dy:positions.getY(i+1)-ay,ey:positions.getY(i+2)-ay});
  }
  const shape={triangles,bounds:geometry.boundingBox};
  shapes.set(geometry,shape);
  return shape;
}

export function rockCollider(geometry,{x,y,z,sx,sy,sz,angle}){
  const {triangles,bounds}=facets(geometry);
  const {min,max}=bounds,c=Math.cos(angle),s=Math.sin(angle);
  const corners=[];
  for(const a of [min.x,max.x]) for(const b of [min.z,max.z]) corners.push([a*sx*c+b*sz*s,-a*sx*s+b*sz*c]);
  return {
    left:x+Math.min(...corners.map(p=>p[0])),right:x+Math.max(...corners.map(p=>p[0])),
    front:z+Math.min(...corners.map(p=>p[1])),back:z+Math.max(...corners.map(p=>p[1])),
    bottom:y+min.y*sy,top:y+max.y*sy,
    rockHeight(px,pz){
      const rx=((px-x)*c-(pz-z)*s)/sx,rz=((px-x)*s+(pz-z)*c)/sz;
      if(rx<min.x||rx>max.x||rz<min.z||rz>max.z) return -Infinity;
      let surface=-Infinity;
      for(const {ax,az,ay,dx,dz,ex,ez,cross,dy,ey} of triangles){
        const u=((rx-ax)*ez-(rz-az)*ex)/cross, v=(dx*(rz-az)-dz*(rx-ax))/cross;
        if(u>=-.00001&&v>=-.00001&&u+v<=1.00001) surface=Math.max(surface,ay+u*dy+v*ey);
      }
      return y+surface*sy;
    },
  };
}
