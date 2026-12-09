import { angle,bearing } from './tracking.js';

const labels=['N','NE','E','SE','S','SO','O','NO'];
const color={player:'#80d7ee',rival:'#ff8b86',neutral:'#e5e3d3'};
const span=Math.PI*1.12;
const ownerLabel={player:'allié',rival:'adverse',neutral:'neutre'};

export function fieldCompass(){
  const host=document.querySelector('#field-compass'), canvas=host.querySelector('canvas'), ctx=canvas.getContext('2d');
  const target=host.querySelector('output');
  const {width:w,height:h}=canvas;
  const project=r=>w*(.5+r/span);
  let last=0;
  return (observer,clues,places,selected,role,time)=>{
    const now=performance.now();
    if(now-last<30) return;
    last=now;host.dataset.role=role;
    const heading=-observer.yaw;
    const tint=role==='sat'?'#f6bf7d':'#ffa09b';
    const near=clues.some(clue=>clue.kind==='near');
    host.toggleAttribute('data-near',near);
    host.toggleAttribute('data-hunt',clues.some(clue=>clue.className==='sector'&&clue.distance!==undefined));
    const location=places.find(place=>place.id===selected);
    const nearest=places.map(place=>({...place,distance:Math.hypot(place.x-observer.x,place.z-observer.z)}))
      .sort((a,b)=>a.distance-b.distance);
    const tracked=nearest.filter((place,index)=>index<4||place.strategic||place.id===selected);
    const caption=location?location.label+' · '+Math.round(Math.hypot(location.x-observer.x,location.z-observer.z))+' m · '+(location.ownerName??ownerLabel[location.owner]):'';
    if(target.textContent!==caption) target.textContent=caption;
    target.hidden=!caption;
    ctx.clearRect(0,0,w,h);
    for(let i=0;i<72;i++){
      const a=i*Math.PI/36,d=angle(a-heading);
      const x=project(d);
      if(x<8||x>w-8) continue;
      const major=i%9===0, tick=i%3===0;
      ctx.strokeStyle=major?'#dcd1b5':tick?'#c2af8c9a':'#c2af8c53';
      ctx.beginPath();ctx.moveTo(x,29);ctx.lineTo(x,major?21:tick?24:26);ctx.stroke();
      if(major){
        ctx.font='700 19px Georgia';ctx.textAlign='center';
        ctx.strokeStyle='#19221c';ctx.lineWidth=2.8;ctx.strokeText(labels[i/9],x,17);
        ctx.fillStyle='#fff0ce';ctx.fillText(labels[i/9],x,17);ctx.lineWidth=1;
      }
    }
    for(const clue of clues){
      if(clue.kind==='near'){
        ctx.save();
        ctx.globalAlpha=.78+Math.sin(time*(role==='sat'?4:7))*.17;
        ctx.fillStyle=role==='sat'?'#ffc166':'#ff7169';
        ctx.fillRect(6,37,w-12,13);
        ctx.strokeStyle=role==='sat'?'#543723':'#622529';
        ctx.lineWidth=1.5;
        for(let x=10;x<w-7;x+=13){ctx.beginPath();ctx.moveTo(x,49);ctx.lineTo(x+7,38);ctx.stroke();}
        ctx.restore();
        continue;
      }
      const fixed=clue.className==='fix';
      const raw=angle(clue.bearing-heading);
      const x=Math.max(12,Math.min(w-12,project(raw)));
      const width=Math.min(w*1.65,Math.max(9,clue.width*w/span));
      const half=Math.min(x-5,w-x-5,width/2);
      const y=clue.className==='sector'?(near?55:42):near?42:52;
      const ink=fixed?'#fff1c1':clue.className==='pulse'?'#ff8b79':tint;
      const glow=ctx.createLinearGradient(x-half,y,x+half,y);
      glow.addColorStop(0,ink+'00');glow.addColorStop(.47,ink);glow.addColorStop(.53,ink);glow.addColorStop(1,ink+'00');
      ctx.globalAlpha=clue.alpha*(clue.className==='sector'?.64:.84);
      ctx.fillStyle=glow;ctx.fillRect(x-half,y-3,half*2,fixed?8:6);
      if(fixed||clue.className==='pulse'){ctx.fillStyle=ink;ctx.fillRect(x-1,y-6,2,12);}
      if(clue.distance!==undefined){
        ctx.font='700 14px system-ui';ctx.textAlign='center';
        const label=(clue.exact?'':'≈ ')+clue.distance+' m', dx=Math.max(36,Math.min(w-36,x)), line=clue.className==='sector'?55:45;
        ctx.strokeStyle='#22211b';ctx.lineWidth=2.8;ctx.strokeText(label,dx,line);
        ctx.fillStyle='#fff0ce';ctx.fillText(label,dx,line);
      }
    }
    ctx.globalAlpha=1;
    for(const place of tracked){
      const d=angle(bearing(observer,place)-heading), selectedPlace=place.id===selected;
      const x=Math.max(10,Math.min(w-10,project(d)));
      if((x===10||x===w-10)&&!selectedPlace&&!place.strategic) continue;
      ctx.fillStyle=place.strategic?'#efc465':(place.color??color[place.owner]);ctx.strokeStyle='#161e19';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(x,61);ctx.lineTo(x+6,67);ctx.lineTo(x,73);ctx.lineTo(x-6,67);ctx.closePath();
      ctx.fill();ctx.stroke();
      if(selectedPlace){ctx.strokeStyle='#fff0c1';ctx.strokeRect(x-8,59,16,16);}
    }
    ctx.strokeStyle='#f7e5b3';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(w/2-4,33);ctx.lineTo(w/2,36);ctx.lineTo(w/2+4,33);ctx.stroke();
  };
}
