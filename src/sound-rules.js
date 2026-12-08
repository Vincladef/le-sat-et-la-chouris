export const soundRanges={
  walk:65,sprint:200,turbo:350,jetpack:800,
  'collect-small':25,'collect-large':60,'collect-pouch':150,
  chest:350,'chest-hidden':350,'chest-perched':650,'chest-sealed':900,
};

export const chestNoiseKind=type=>type==='ordinary'?'chest':'chest-'+type;
export const soundRange=(kind,fallback)=>soundRanges[kind]??fallback;

export function soundFamily(kind){
  if(kind.startsWith('collect-')) return 'collect';
  if(kind.startsWith('chest')) return 'chest';
  if(kind==='walk'||kind==='sprint'||kind==='turbo'||kind==='landing') return 'step';
  return kind;
}

export function soundPerception(listener,sound,hearingMultiplier=1,groundHeight){
  const dx=sound.x-listener.x,dz=sound.z-listener.z;
  const d=Math.hypot(dx,dz), range=soundRange(sound.kind,sound.range);
  if(!Number.isFinite(d+range)||range<=0||d>range*hearingMultiplier) return null;
  const ratio=d/(range*hearingMultiplier);
  const family=soundFamily(sound.kind);
  const steps=family==='step';
  const blocked=groundHeight&&d>8&&[.25,.5,.75].some(t=>
    groundHeight(listener.x+dx*t,listener.z+dz*t)>listener.y+(sound.y-listener.y)*t+2.6);
  const acuity=(hearingMultiplier>1?1.32:1)*(blocked?.60:1);
  const near=d<=Math.min(steps?32:44,range*.38)*acuity;
  const middle=d<=Math.min(steps?115:190,range*.72)*acuity;
  const precision=near?'near':middle?'area':'bearing';
  const angle=Math.atan2(dz,dx), angularStep=Math.PI/(near?12:middle?8:6)/acuity;
  const bearing=Math.round(angle/angularStep)*angularStep;
  const volume=Math.max(.07,(1-ratio*.91)*(blocked?.60:.92));
  const clarity=blocked||precision==='bearing'?(steps?.24:.42):precision==='area'?.62:1;
  const heard={precision,bearing,volume,clarity,family,highlight:hearingMultiplier>1,
    duration:sound.duration,continuous:sound.continuous,kind:sound.kind};
  if(precision==='bearing') return {...heard,x:listener.x,z:listener.z};
  const cell=(near?4:steps?46:68)/acuity;
  const x=Math.round(sound.x/cell)*cell,z=Math.round(sound.z/cell)*cell;
  // Keep the third dimension at least as coarse as the estimated area.
  const elevation=groundHeight?sound.y-groundHeight(sound.x,sound.z):0;
  const band=near?12:Math.max(20,Math.round(cell*.55/10)*10);
  const heightBand=elevation>=band*.65?Math.min(240,Math.round(elevation/band)*band):undefined;
  return {...heard,x,z,uncertainty:near?4:cell*.80,...(heightBand===undefined?{}:{heightBand})};
}
