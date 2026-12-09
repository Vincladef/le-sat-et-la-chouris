import { clamp } from './geometry.js';
import { connections, sitesById, territoryRegions } from './territory-rules.js';

function drawTerritory(ctx,signals,project,time,labels){
  const flags=new Map(signals.filter(mark=>mark.kind==='territory-flag').map(mark=>[mark.id,mark]));
  if(!flags.size) return;
  for(const {id,shape} of territoryRegions){
    const flag=flags.get(id);
    if(!flag||!shape.length) continue;
    ctx.save();ctx.beginPath();
    shape.forEach((point,i)=>{const [x,y]=project(...point);if(i) ctx.lineTo(x,y);else ctx.moveTo(x,y);});
    ctx.closePath();
    const active=flag.owner!=='neutral', fade=clamp((time-flag.changed)/1.8,0,1);
    ctx.fillStyle=flag.strategic?'#ebbf60':active?flag.color:'#b9b8a0';
    ctx.globalAlpha=flag.strategic?.22:active?.06+fade*.16:.035;
    ctx.fill();
    ctx.strokeStyle=ctx.fillStyle;ctx.globalAlpha=flag.strategic?.8:active?.28+fade*.26:.27;
    ctx.lineWidth=flag.strategic?2:1;
    if(!flag.strategic) ctx.setLineDash([3,5]);
    ctx.stroke();ctx.restore();
  }
  for(const [a,b] of connections){
    const left=flags.get(a),right=flags.get(b);
    if(!left||!right) continue;
    const same=left.owner!=='neutral'&&right.owner!=='neutral'&&(left.ownerSeat??left.owner)===(right.ownerSeat??right.owner);
    if(!same&&!labels) continue;
    const [x,y]=project(sitesById[a].x,sitesById[a].z),[xx,yy]=project(sitesById[b].x,sitesById[b].z);
    ctx.save();ctx.globalAlpha=same?.87:.24;ctx.strokeStyle=same?left.color:'#ded4b6';ctx.lineWidth=same?2.8:1.6;
    ctx.setLineDash(same?[]:[3,5]);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(xx,yy);ctx.stroke();ctx.restore();
  }
}

export function drawSignals(ctx,signals,project,step,time,size,{labels=false}={}){
  drawTerritory(ctx,signals,project,time,labels);
  if(labels) for(const mark of signals){
    if(!mark.destination||mark.kind==='portal-node'&&mark.id!=='portal-0') continue;
    const [x,y]=project(mark.x,mark.z),[a,b]=project(mark.destination.x,mark.destination.z);
    ctx.save();ctx.strokeStyle=mark.color;ctx.globalAlpha=.78;ctx.lineWidth=2;ctx.setLineDash([6,6]);
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke();ctx.restore();
  }
  const areas=signals.filter(mark=>mark.radius);
  const points=signals.filter(mark=>!mark.radius);
  const unit=Math.max(.85,size/480);
  const oldest=new Map();
  for(const mark of [...areas,...points]){
    const [x,y]=project(mark.x,mark.z);
    if(!Number.isFinite(x+y)) continue;
    ctx.save();
    ctx.strokeStyle=mark.color;ctx.fillStyle=mark.color;
    const duration=Math.max(.1,(mark.end??time+1)-(mark.start??time));
    const phase=clamp((time-(mark.start??time))/duration,0,1);
    if(mark.kind==='territory-flag'){
      if(!labels&&x>=0&&x<=size&&y>=0&&y<=size){
        ctx.translate(x,y);ctx.scale(unit,unit);ctx.strokeStyle='#253333';ctx.lineWidth=2;
        if(mark.strategic){
          ctx.beginPath();ctx.arc(0,0,11,0,Math.PI*2);ctx.stroke();
          ctx.save();ctx.strokeStyle='#f9d376';ctx.lineWidth=1.6;ctx.stroke();ctx.restore();
        }
        ctx.beginPath();ctx.moveTo(-4,7);ctx.lineTo(-4,-7);ctx.lineTo(7,-7);ctx.lineTo(5,-3);ctx.lineTo(7,1);ctx.lineTo(-4,1);ctx.fill();ctx.stroke();
      }
    }else if(mark.kind==='hunt-sweep'){
      const radius=Math.max(9,mark.radius*step)*(1+.12*phase);
      ctx.globalAlpha=Math.sqrt(1-phase);
      ctx.fillStyle='#e49d63';
      ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);
      ctx.save();ctx.globalAlpha*=.23;ctx.fill();ctx.restore();
      ctx.strokeStyle='#2e2925';ctx.lineWidth=4*unit;ctx.stroke();
      ctx.strokeStyle='#ffd38d';ctx.lineWidth=2*unit;ctx.setLineDash([4*unit,4*unit]);ctx.stroke();
    }else if(mark.sound&&mark.precision){
      const faded=Math.sqrt(1-phase);
      ctx.globalAlpha=(mark.memory?.46:.92)*faded;
      ctx.lineWidth=2*unit;
      if(mark.precision==='bearing'){
        const reach=24*unit, angle=mark.bearing;
        ctx.beginPath();ctx.moveTo(x,y);ctx.arc(x,y,reach,angle-Math.PI/12,angle+Math.PI/12);ctx.closePath();
        ctx.save();ctx.globalAlpha*=.25;ctx.fill();ctx.restore();
        ctx.stroke();
        const px=x+Math.cos(angle)*reach,pz=y+Math.sin(angle)*reach;
        ctx.beginPath();ctx.arc(px,pz,2.1*unit,0,Math.PI*2);ctx.fill();
      }else{
        const radius=Math.max((mark.precision==='near'?4:9)*unit,mark.uncertainty*step);
        ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);
        ctx.save();ctx.globalAlpha*=.28;ctx.fill();ctx.restore();
        if(mark.precision==='area') ctx.setLineDash([4*unit,3*unit]);
        ctx.stroke();
      }
      if(labels&&x>=0&&x<=size&&y>=0&&y<=size){
        const key=Math.floor(x/50)+':'+Math.floor(y/32)+':'+(mark.precision==='bearing'?mark.bearing:'position');
        const previous=oldest.get(key);
        if(!previous||mark.start>previous.mark.start) oldest.set(key,{mark,x,y});
      }
    }else if(!labels&&(mark.sound&&mark.range>=600||mark.kind==='opponent-reveal')&&(x<0||x>size||y<0||y>size)){
      const angle=Math.atan2(y-size/2,x-size/2), dx=x-size/2,dy=y-size/2;
      const ratio=(size/2-9*unit)/Math.max(Math.abs(dx),Math.abs(dy));
      ctx.translate(size/2+dx*ratio,size/2+dy*ratio);ctx.rotate(angle);
      ctx.lineWidth=2*unit;ctx.strokeStyle='#253333';ctx.globalAlpha=.88;
      ctx.beginPath();ctx.moveTo(6*unit,0);ctx.lineTo(-4*unit,-4*unit);ctx.lineTo(-4*unit,4*unit);ctx.closePath();ctx.fill();ctx.stroke();
    }else if(mark.kind==='radar-sector'){
      const angle=mark.bearing-Math.PI/2, half=mark.width/2;
      ctx.beginPath();ctx.moveTo(x,y);ctx.arc(x,y,mark.radius*step,angle-half,angle+half);ctx.closePath();
      ctx.globalAlpha=.16;ctx.fill();
      ctx.globalAlpha=.82;ctx.setLineDash([6*unit,4*unit]);ctx.lineWidth=2.4*unit;ctx.stroke();
    }else if(mark.radius){
      ctx.beginPath();ctx.arc(x,y,mark.radius*step,0,Math.PI*2);
      ctx.globalAlpha=mark.disabled?.035:.14;ctx.fill();
      ctx.globalAlpha=mark.disabled?.32:.83;ctx.setLineDash([5*unit,3*unit]);ctx.lineWidth=2.25*unit;ctx.stroke();
      if(mark.kind!=='jam-zone'){
        ctx.setLineDash([]);ctx.globalAlpha=.96;
        ctx.beginPath();ctx.arc(x,y,4.4*unit,0,Math.PI*2);ctx.fill();
      }
    }else if(mark.sound){
      const radius=Math.max(11*unit,mark.range*step)*(mark.continuous?1:.22+phase*.78);
      const faded=Math.sqrt(1-phase);
      if(mark.memory){
        ctx.globalAlpha=.64*faded;
        ctx.beginPath();ctx.arc(x,y,3.8*unit,0,Math.PI*2);ctx.fill();
      }else{
        ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);
        ctx.globalAlpha=.12*faded;ctx.fill();
        ctx.globalAlpha=.90*faded;
        ctx.setLineDash(mark.continuous?[6*unit,5*unit]:[]);
        ctx.lineWidth=4.8*unit;ctx.strokeStyle='#253333';ctx.stroke();
        ctx.lineWidth=2.55*unit;ctx.strokeStyle=mark.color;ctx.stroke();
      }
      if(labels&&mark.source==='rival'&&x>=0&&x<=size&&y>=0&&y<=size){
        const key=Math.floor(x/50)+':'+Math.floor(y/32);
        const previous=oldest.get(key);
        if(!previous||mark.start>previous.mark.start) oldest.set(key,{mark,x,y});
      }
    }else if(mark.kind==='trace'){
      ctx.globalAlpha=Math.max(.35,1-phase*.65);
      ctx.translate(x,y);
      ctx.rotate(mark.yaw===null?Math.PI/4:-mark.yaw);
      ctx.lineWidth=1.5*unit;
      if(mark.illusory) ctx.setLineDash([2*unit,2*unit]);
      ctx.beginPath();ctx.moveTo(-3*unit,2*unit);ctx.lineTo(0,-4*unit);ctx.lineTo(3*unit,2*unit);ctx.stroke();
      ctx.beginPath();ctx.moveTo(0,-3*unit);ctx.lineTo(0,5*unit);ctx.stroke();
    }else if(mark.kind==='chest'||mark.kind==='portal-node'){
      ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.fillRect(-3.2*unit,-3.2*unit,6.4*unit,6.4*unit);
    }else{
      const precise=['opponent-reveal','radar-exact','thermal-fix'].includes(mark.kind);
      const r=precise?(8+3*Math.sin(time*8)**2)*unit:(4+phase*6)*unit;
      ctx.globalAlpha=precise?.95:.85;
      ctx.lineWidth=2.3*unit;
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,(precise?4.6:2.8)*unit,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
  }
  if(!labels) return;
  const newestTrace=signals.filter(mark=>mark.kind==='trace').sort((a,b)=>b.start-a.start).slice(0,1);
  for(const mark of newestTrace){
    const [x,y]=project(mark.x,mark.z);
    const age=Math.max(0,Math.floor(time-mark.start));
    ctx.save();ctx.fillStyle='#25362ddd';
    ctx.font='600 '+Math.round(9*unit)+'px system-ui';
    const title=(mark.identified?(mark.illusory?'Piste illusoire':'Piste réelle'):'Piste non identifiée')+' · '+age+' s';
    const width=ctx.measureText(title).width+8*unit;
    const left=clamp(x+8*unit,0,Math.max(0,size-width)),top=clamp(y+7*unit,0,size-16*unit);
    ctx.fillRect(left,top,width,15*unit);ctx.fillStyle=mark.color;ctx.fillText(title,left+4*unit,top+10*unit);ctx.restore();
  }
  for(const {mark,x,y} of [...oldest.values()].sort((a,b)=>b.mark.start-a.mark.start).slice(0,8)){
    const age=Math.max(0,Math.floor(time-mark.start));
    const text=(mark.label??'Bruit adverse')+' · '+age+' s';
    const pad=4*unit;
    ctx.font='600 '+Math.round(9*unit)+'px system-ui';
    const width=ctx.measureText(text).width+pad*2;
    const left=clamp(x+5*unit,0,Math.max(0,size-width)),top=clamp(y+5*unit,0,size-16*unit);
    ctx.fillStyle='#25362ddd';ctx.fillRect(left,top,width,15*unit);
    ctx.textBaseline='middle';ctx.fillStyle=mark.color;ctx.fillText(text,left+pad,top+7.5*unit);
  }
}
