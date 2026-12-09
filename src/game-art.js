import { illustratedIcon } from './loot-illustrations.js';
import { byId } from './catalog.js';

const shapes={
  coin:'<path d="M7 17.4c-2.8-1-4.8-3.1-4.8-6.3 0-4.4 4.5-8 9.9-8s9.7 3.6 9.7 8-4.3 8-9.7 8c-1.6 0-3.2-.3-4.5-.9M2.3 11v2.7c0 4.6 4.5 8 9.8 8 5.4 0 9.7-3.4 9.7-8v-2.4"/><ellipse cx="12" cy="11.1" rx="6.8" ry="5.1"/><path d="m12 7-2 4.2 2 3.7 2-3.7L12 7Z"/>',
  chest:'<path d="M2.8 10.1 3.3 6l4-3h9.5l4.3 3.2.3 4v9.4l-3.1 1.8-12.6-.3-2.9-2.3zM3 10.1l4.9 1.5h8l5.5-1.6M7.1 3.8 6.5 8v11.6m11.2-15.8.6 4.7v11.1"/><path d="M10 10.3h4.8v6H10zM12.4 12.3v1.7m-3.7 3h7"/>',
  wing:'<path d="M2.4 15.8C7.2 7.3 13.2 5 21.8 3.6c-1.2 4.9-3.9 9.2-7.5 12.2l-4.9 3.4-6.7.7m3.3-2.3C11 13.9 15.5 9.2 19.8 6M10 14.3l.1-4.6m3.2 1.4 3.9.2m-9.7 5.7 2.8-.1"/>',
  jump:'<path d="m4 10 5-6 5 6H4Zm7 5 4-5 5 5h-9ZM9 11v8m6-2v4M3 22h7m3 0h8"/>',
  eye:'<path d="M2 12c2.6-4.4 6-7 10.1-7 4 0 7.6 2.6 9.9 7-2.3 4.4-6 7-9.9 7-4.1 0-7.7-2.6-10.1-7Z"/><circle cx="12" cy="12" r="3.6"/><path d="M12 1.9v1.7m-5.8-.8 1.1 1.3m10.5-1.3-1.1 1.3"/>',
  leaf:'<path d="M4.3 18.5c-1.6-2.3-2-5.1-.4-8.3 2-3.9 6.5-6.4 16.4-7.2.2 6.6-1.7 11.6-5.5 14.6-3 2.5-6.6 3.1-10.5.9ZM3 22C7.2 15.4 12.6 10 17.1 6.3m-7.5 7.8-.9-4m3.6 0 3 .3"/>',
  smoke:'<path d="M3.3 19.4c-2.5-2.6-.7-6.4 2.3-7-.5-2.9 1.6-5 4.6-4.7-.5-2.9 4.5-5.3 6.4-2.4 2-1.3 5.5.3 5.5 3.6 0 2.8-2.9 4.6-5.5 3.5.2 2.1-1.6 4-4.4 4 .5 2.4-1.3 5.1-4.1 4.9m-1.9-4.7c.8-1 1.6-1.4 3-1.6m5.1-5.1c.7-1 1.6-1.6 2.8-1.5"/>',
  echo:'<path d="m3.5 7.6 5.8 1.3L14 5.7v12.6l-4.7-3.2-5.8 1.3zm13.7 1.6c1.7 1.3 1.7 4.4 0 5.7m2.8-8.4c3 2.8 3 8.5 0 11.1M7.5 16v4"/>',
  device:'<path d="M4 13.5h16l1.5 5.3-2.7 2.3H5.1l-2.6-2.3zm2 0 1.7-4h8.5l1.8 4M12 9.6V3.5m-2.4 2.1a3 3 0 0 1 4.7 0M6 17.6h2.3m7.4 0H18M5 8.5l-2-1.3m16 1.3 2-1.3"/>',
  cycle:'<path d="M20 8.5a8.6 8.6 0 0 0-13.6-3L3.5 8.4m0-4.9v4.9h5m-4.5 7.1a8.6 8.6 0 0 0 13.6 3l2.9-2.9m0 4.9v-4.9h-5m-4-7.1v4.2l2.4 1.5"/>',
  drop:'<path d="M9 2.5h6v5.1l3.5 4.5c2.4 3.9.3 8.7-3.3 8.8H8.8c-3.6-.1-5.7-4.9-3.3-8.8L9 7.6zM8 3.4h8M5.2 14c3 1.4 5.3-1.4 8.4-.2 1.8.7 3.5 1 5 .4m-8.4 3.2h.1m3-.1h.1"/>',
  voucher:'<path d="M3 6.4h18V10a2.1 2.1 0 1 0 0 4v3.6H3V14a2.1 2.1 0 1 0 0-4zm10.6.1v1.6m0 1.8v1.3m0 1.9v1.3m0 1.8v1.4M6.5 9.5h4.2m-4.2 4.8h3.4"/>',
};

export function icon(name, size=24){
  const illustration=illustratedIcon(name,size)??illustratedIcon(byId[name]?.icon,size);
  if(illustration) return illustration;
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">'+(shapes[name]??shapes[byId[name]?.icon]??shapes.chest)+'</svg>';
}

export function fieldAudio(isEnabled) {
  let audio=null, damping=1;
  const patterns={
    coin:[[620,.08],[914,.074],[1252,.16]],
    bag:[[369,.11],[559,.10],[792,.10],[1106,.23]],
    chest:[[124,.17],[187,.13],[274,.20],[552,.22]],
    turbo:[[147,.11],[220,.12],[330,.22],[493,.24]],
    portal:[[198,.11],[293,.13],[466,.3]],
    flare:[[220,.075],[440,.22],[659,.28]],
    spectral:[[297,.23],[445,.25],[267,.37]],
    jet:[[57,.14],[82,.22]],wind:[[65,.25],[129,.18]],
    take:[[337,.09],[501,.10],[729,.18]],
    purchase:[[413,.12],[620,.10],[824,.23]],
    use:[[184,.11],[292,.16]],
    alert:[[420,.10],[410,.20]],
    step:[[115,.065],[72,.045]],
    decoy:[[173,.12],[102,.17],[187,.10]],
    count:[[294,.22]],
    inversion:[[147,.24],[196,.17],[251,.19],[372,.26]],
    hunt:[[168,.13],[226,.17],[339,.23],[509,.31]],
    hunted:[[271,.20],[208,.19],[121,.32],[84,.40]],
    victory:[[262,.15],[392,.13],[523,.15],[784,.38]],
    defeat:[[247,.19],[196,.23],[131,.39]],
    tag:[[180,.11],[405,.08],[608,.12],[902,.24]],
  };
  return {
    wake(){
      if(!isEnabled()||!window.AudioContext) return;
      audio ||= new AudioContext();
      if(audio.state==='suspended') audio.resume().catch(()=>{});
    },
    muffle(amount){damping=1-Math.max(0,Math.min(.55,amount));},
    play(cue,volume=.85,pan=0,clarity=1) {
      if(!audio||audio.state!=='running'||!isEnabled()) return;
      let at=audio.currentTime;
      const pattern=patterns[cue]??patterns.use;
      const spatial=pan&&typeof audio.createStereoPanner==='function'?audio.createStereoPanner():null;
      if(spatial){
        spatial.pan.value=pan;
        spatial.connect(audio.destination);
      }
      const filter=clarity<1?audio.createBiquadFilter():null;
      if(filter){
        filter.type='lowpass';filter.frequency.value=280+clarity*2900;
        filter.connect(spatial??audio.destination);
      }
      for(let i=0;i<pattern.length;i++){
        const [frequency,length]=pattern[i];
        const tone=audio.createOscillator(), envelope=audio.createGain();
        tone.type=cue==='decoy'||i===0&&cue==='chest'?'triangle':'sine';
        tone.frequency.setValueAtTime(frequency,at);
        tone.frequency.exponentialRampToValueAtTime(frequency*(cue==='count'?.86:.976),at+length);
        envelope.gain.setValueAtTime(.0001,at);
        envelope.gain.exponentialRampToValueAtTime(Math.max(.001,.08*volume*damping),at+.012);
        envelope.gain.exponentialRampToValueAtTime(.0001,at+length);
        tone.connect(envelope).connect(filter??spatial??audio.destination);
        if((spatial||filter)&&i===pattern.length-1) tone.onended=()=>{filter?.disconnect();spatial?.disconnect();};
        tone.start(at);tone.stop(at+length+.02);
        at+=length*.61;
      }
    },
  };
}
