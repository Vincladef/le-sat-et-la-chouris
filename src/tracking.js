// Bearings are measured clockwise from map north. Only estimates cross the tracking channel.
export const huntTuning={ranges:[350,120,35],periods:[2.6,1.65,.85,.85],widths:[104,74,43,360],
  crawlPeriod:6.5,crawlWidth:155,fade:11,visualRange:90,radarCell:100};
export const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));
export const bearing=(from,to)=>Math.atan2(to.x-from.x,from.z-to.z);
const rad=Math.PI/180;
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const band=(width)=>width*rad;

export function huntContact(observer,target,time,previous,jammed=false,shift=0){
  if(!target||target.hidden) return previous;
  const d=gap(observer,target), [far,approach,close]=huntTuning.ranges;
  const tier=d>far?0:d>approach?1:d>close?2:3;
  const concealed=target.crawling||target.disguised;
  const immediate=tier===3&&!concealed;
  const period=concealed?huntTuning.crawlPeriod:huntTuning.periods[tier];
  if(previous&&time-previous.at<period&&(!immediate||previous.kind==='near')) return previous;
  const width=band(concealed?huntTuning.crawlWidth:Math.min(360,huntTuning.widths[tier]+(jammed?33:0)));
  const step=Math.min(width*.52,Math.PI*.60);
  const estimate=angle(Math.round((bearing(observer,target)+shift*step)/step)*step);
  return {kind:immediate?'near':'sector',bearing:immediate?undefined:estimate,width,tier:concealed?1:tier,
    at:time,until:time+period+(immediate?1:huntTuning.fade)};
}

export function radarArea(from,target){
  const cell=huntTuning.radarCell;
  const x=Math.round(target.x/cell)*cell,z=Math.round(target.z/cell)*cell;
  return {x,z,radius:75,distance:Math.round(gap(from,{x,z})/75)*75};
}

const precise=new Set(['opponent-reveal','radar-exact','thermal-fix','visual-fix']);
const intelligence=new Set([...precise,'last-fix','radar-area','network-fix','flare-fix','inversion-fix','false-chest-fix','mimic-fix','net-trip','reciprocal-fix']);
export const isIntel=mark=>intelligence.has(mark.kind);
export const mapIntel=marks=>marks.filter(mark=>!mark.sound||mark.memory&&mark.precision!=='bearing'||
  mark.source==='player'&&['jetpack','explosion','flare','chest','chest-perched','chest-sealed'].includes(mark.kind));

export function tracking(){
  let sectors=[], visual=[], visualAt=-Infinity;
  return {
    sync(contacts,time){sectors=contacts.map(contact=>({...contact,at:time-contact.age,until:time+contact.life}));},
    sample(observer,candidates,time,jammed){sectors=candidates.map((target,i)=>huntContact(observer,target,time,sectors[i],jammed,i%2*.16)).filter(Boolean);},
    reset(){sectors=[];visual=[];visualAt=-Infinity;},
    visual(targets,time){
      if(!targets.length) return;
      if(time-visualAt<.20) return;
      visualAt=time;
      visual=targets.map(target=>({kind:'visual-fix',x:target.x,z:target.z,start:time,end:time+6,color:'#f9d690'}));
    },
    map(time){return visual.filter(mark=>mark.end>time);},
    clues(observer,marks,time,blocked){
      const current=sectors.filter(contact=>contact.until>time).map(contact=>({...contact,
        width:Math.min(Math.PI*2,contact.width+Math.max(0,time-contact.at-2.7)*.09),
        alpha:Math.min(1,(contact.until-time)/4),className:contact.kind}));
      const estimated=marks.filter(mark=>mark.end>time&&(mark.sound&&mark.source==='rival'||isIntel(mark)))
        .sort((a,b)=>Number(precise.has(b.kind))-Number(precise.has(a.kind))||b.start-a.start).slice(0,7);
      for(const mark of [...estimated,...this.map(time)]){
        const sound=mark.sound, point=precise.has(mark.kind)&&!blocked;
        if(blocked&&!sound&&mark.kind!=='visual-fix') continue;
        const age=Math.max(0,time-(mark.start??time));
        const direction=sound&&mark.precision==='bearing'?angle(mark.bearing+Math.PI/2):bearing(observer,mark);
        const spread=sound?(mark.precision==='near'?13:mark.precision==='area'?32:52)*(mark.clarity<.5?1.32:1):
          point?5:Math.max(14,Math.atan2(mark.radius??38,Math.max(12,gap(observer,mark)))/rad*2);
        current.push({kind:'direction',bearing:direction,width:band(spread+age*2.7),tier:0,
          className:sound?(age<1?'pulse':'memory'):point?(age<.55?'fix':'memory'):'estimate',
          alpha:Math.min(1,(mark.end-time)/2),distance:mark.distance,exact:mark.kind==='radar-exact'});
      }
      return current;
    },
  };
}
