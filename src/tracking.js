// Bearings are measured clockwise from map north. Only estimates cross the tracking channel.
export const huntTuning={far:350,mid:200,nearEnter:52,nearExit:73,farWidth:84,midWidth:108,edgeWidth:176,
  sectorPeriod:2.6,crawlPeriod:6.5,crawlWidth:165,fade:9,radarCell:100,
  ordinaryClueSeconds:1.55};
export const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));
export const bearing=(from,to)=>Math.atan2(to.x-from.x,from.z-to.z);
export const soundBearing=value=>angle(value+Math.PI/2);
const rad=Math.PI/180;
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const band=(width)=>width*rad;

export function huntContact(observer,target,time,previous,jammed=false,shift=0){
  if(!target||target.hidden) return previous;
  const d=gap(observer,target), tuning=huntTuning;
  const near=previous?.kind==='near'?d<tuning.nearExit:d<tuning.nearEnter;
  if(near) return {kind:'near',width:Math.PI*2,at:previous?.kind==='near'?previous.at:time,until:time+1.6};
  const concealed=target.crawling||target.disguised;
  const period=concealed?tuning.crawlPeriod:tuning.sectorPeriod;
  if(previous?.kind==='sector'&&time-previous.at<period){
    if(concealed&&previous.width<band(tuning.crawlWidth)) return {...previous,width:band(tuning.crawlWidth)};
    return previous;
  }
  const edge=Math.max(0,Math.min(1,(tuning.mid-d)/(tuning.mid-tuning.nearEnter)));
  const normal=d>tuning.far?tuning.farWidth:tuning.midWidth+(tuning.edgeWidth-tuning.midWidth)*edge;
  const width=band(Math.min(330,Math.max(normal,concealed?tuning.crawlWidth:0)+(jammed?33:0)));
  const step=Math.min(width*.52,Math.PI*.60);
  const estimate=angle(Math.round((bearing(observer,target)+shift*step)/step)*step);
  return {kind:'sector',bearing:estimate,width,at:time,until:time+period+tuning.fade};
}

export const hasProximity=(contacts,time)=>contacts.some(contact=>contact.kind==='near'&&contact.until>time);
export function withoutProximityBearing(contacts,time,group=false){
  const near=contacts.find(contact=>contact.kind==='near'&&contact.until>time);
  if(!near) return contacts;
  return group?[near,...contacts.filter(contact=>contact.kind==='sector')]:[near];
}

export function radarArea(from,target){
  const cell=huntTuning.radarCell;
  const x=Math.round(target.x/cell)*cell,z=Math.round(target.z/cell)*cell;
  return {x,z,radius:75,distance:Math.round(gap(from,{x,z})/75)*75};
}

const precise=new Set(['opponent-reveal','radar-exact','thermal-fix']);
const intelligence=new Set([...precise,'last-fix','radar-area','network-fix','flare-fix','inversion-fix','false-chest-fix','mimic-fix','net-trip','reciprocal-fix']);
export const isIntel=mark=>intelligence.has(mark.kind);
export const mapIntel=(marks,nearby=false)=>marks.filter(mark=>(!nearby||mark.kind!=='inversion-fix')&&
  (!mark.sound||mark.memory&&mark.precision!=='bearing'||
  mark.source==='player'&&['jetpack','explosion','flare','chest','chest-perched','chest-sealed'].includes(mark.kind)));

export function tracking(){
  let sectors=[];
  return {
    sync(contacts,time){sectors=contacts.map(contact=>({...contact,at:time-contact.age,until:time+contact.life}));},
    sample(observer,candidates,time,jammed){
      sectors=candidates.map((target,i)=>huntContact(observer,target,time,sectors[i],jammed,i%2*.16));
    },
    reset(){sectors=[];},
    nearby(time){return hasProximity(sectors.filter(Boolean),time);},
    clues(observer,marks,time,blocked,group=false){
      const nearby=this.nearby(time);
      const current=withoutProximityBearing(sectors.filter(Boolean),time,group).filter(contact=>contact.until>time).map(contact=>({...contact,
        width:Math.min(Math.PI*2,contact.width+Math.max(0,time-contact.at-2.7)*.09),
        alpha:contact.kind==='near'?1:Math.min(1,(contact.until-time)/4),className:contact.kind}));
      const estimated=marks.filter(mark=>mark.end>time&&(isIntel(mark)&&(!nearby||mark.kind!=='inversion-fix')||mark.sound&&mark.source==='rival'&&
        (mark.highlight||!nearby&&time-mark.start<huntTuning.ordinaryClueSeconds)))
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
