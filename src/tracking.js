// Bearings are measured clockwise from map north. Only estimates cross the tracking channel.
export const huntTuning={period:.75,quietPeriod:1.55,nearWidth:16,farWidth:92,fade:4,
  sweepSeconds:10,sweepRadius:35,radarCell:26,ordinaryClueSeconds:1.55};
export const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));
export const bearing=(from,to)=>Math.atan2(to.x-from.x,from.z-to.z);
export const soundBearing=value=>angle(value+Math.PI/2);
const rad=Math.PI/180;
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const band=(width)=>width*rad;

export function huntContact(observer,target,time,previous,jammed=false,shift=0){
  if(!target||target.hidden) return previous;
  const d=gap(observer,target), quiet=target.crawling||target.disguised;
  const period=quiet?huntTuning.quietPeriod:huntTuning.period;
  if(previous&&time-previous.at<period) return previous;
  const width=band(Math.min(140,huntTuning.nearWidth+Math.min(d/330,1)*(huntTuning.farWidth-huntTuning.nearWidth)
    +(quiet?22:0)+(jammed?32:0)));
  const step=width*.46, estimate=angle(Math.round((bearing(observer,target)+shift*step)/step)*step);
  const metres=d<65?10:d<180?20:35;
  return {kind:'sector',bearing:estimate,width,distance:Math.max(metres,Math.round(d/metres)*metres),
    at:time,until:time+period+huntTuning.fade};
}

export const hasProximity=(contacts,time)=>contacts.some(contact=>contact.kind==='near'&&contact.until>time);
export function huntSweep(candidates){
  const cell=huntTuning.sweepRadius;
  const marks=new Map();
  for(const at of candidates){
    if(!at||at.hidden) continue;
    const x=Math.round(at.x/cell)*cell,z=Math.round(at.z/cell)*cell;
    marks.set(x+':'+z,{x,z,radius:cell});
  }
  return [...marks.values()].sort((a,b)=>a.x-b.x||a.z-b.z);
}

export function radarArea(from,target){
  const cell=huntTuning.radarCell;
  const x=Math.round(target.x/cell)*cell,z=Math.round(target.z/cell)*cell;
  return {x,z,radius:22,distance:Math.round(gap(from,{x,z})/15)*15};
}

const precise=new Set(['opponent-reveal','radar-exact','thermal-fix']);
const intelligence=new Set([...precise,'last-fix','radar-area','network-fix','flare-fix','inversion-fix','false-chest-fix','mimic-fix','net-trip','reciprocal-fix']);
export const isIntel=mark=>intelligence.has(mark.kind);
export const mapIntel=(marks,nearby=false)=>marks.filter(mark=>(!nearby||mark.kind!=='inversion-fix')&&
  (!mark.sound||mark.memory&&mark.precision!=='bearing'||
  mark.source==='player'&&['jetpack','explosion','flare','chest','chest-perched','chest-sealed'].includes(mark.kind)));

export function tracking(){
  let sectors=[], pings=[], lastSweep=-Infinity;
  return {
    sync(contacts,time){sectors=contacts.map(contact=>({...contact,at:time-contact.age,until:time+contact.life}));},
    sample(observer,candidates,time,jammed,role){
      if(role!=='sat'){sectors=[];pings=[];return;}
      sectors=candidates.map((target,i)=>huntContact(observer,target,time,sectors[i],jammed,i%2*.16));
      if(time-lastSweep>=huntTuning.sweepSeconds) this.sweep(huntSweep(candidates),time);
    },
    sweep(marks,time){
      lastSweep=time;
      pings=marks.map(mark=>({...mark,kind:'hunt-sweep',color:'#f4b875',start:time,end:time+7}));
    },
    pings(time){return pings.filter(mark=>mark.end>time);},
    reset(){sectors=[];pings=[];lastSweep=-Infinity;},
    nearby(time){return hasProximity(sectors.filter(Boolean),time);},
    clues(observer,marks,time,blocked,role){
      const nearby=this.nearby(time);
      const current=sectors.filter(contact=>contact?.until>time).map(contact=>({...contact,
        width:Math.min(Math.PI*2,contact.width+Math.max(0,time-contact.at-2.7)*.09),
        alpha:contact.kind==='near'?1:Math.min(1,(contact.until-time)/4),className:contact.kind}));
      const estimated=marks.filter(mark=>mark.end>time&&(isIntel(mark)&&(!nearby||mark.kind!=='inversion-fix')||mark.sound&&mark.source==='rival'&&
        (mark.highlight||role==='sat'&&!nearby&&time-mark.start<huntTuning.ordinaryClueSeconds)))
        .sort((a,b)=>Number(precise.has(b.kind))-Number(precise.has(a.kind))||b.start-a.start).slice(0,7);
      for(const mark of estimated){
        const sound=mark.sound, point=precise.has(mark.kind)&&!blocked;
        if(blocked&&!sound) continue;
        const age=Math.max(0,time-(mark.start??time));
        const direction=sound&&mark.precision==='bearing'?soundBearing(mark.bearing):bearing(observer,mark);
        const spread=sound?(mark.precision==='near'?23:mark.precision==='area'?49:70)*(mark.clarity<.5?1.32:1):
          point?5:Math.max(14,Math.atan2(mark.radius??38,Math.max(12,gap(observer,mark)))/rad*2);
        current.push({kind:'direction',bearing:direction,width:band(spread+age*2.7),tier:0,
          className:sound?(age<1?'pulse':'memory'):point?(age<.55?'fix':'memory'):'estimate',
          alpha:Math.min(1,(mark.end-time)/2),distance:mark.distance,exact:mark.kind==='radar-exact'});
      }
      return current;
    },
  };
}
