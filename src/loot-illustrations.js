const ink='#262922';
const colors={
  brass:['#b17f43','#efc374','#f9dda1','#725238'],
  moss:['#678567','#a9bd7a','#d7db9a','#3e5a56'],
  water:['#567b86','#86aeb2','#c6dcd0','#435463'],
  flame:['#ad5d4c','#e09159','#f5c984','#6c4250'],
  plum:['#6d648c','#9e87ae','#dfb5c5','#4f4564'],
  smoke:['#5f7770','#98aa99','#d0d5ba','#415650'],
};

const shape=(d,fill,stroke=ink,w=2.3)=>'<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+w+'" stroke-linejoin="round" stroke-linecap="round"/>';
const pen=(d,color=ink,w=1.2)=>shape(d,'none',color,w);
const ellipse=(x,y,rx,ry,fill,stroke=ink,w=2)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+w+'"/>';
const marks=(tone)=>pen('M9 49l5-3m-7 9 10-6m38-37 4 3m-2-8 7 6M58 57l6 3',tone,.95);

const coin=([a,b,c,d])=>shape('M12 32c-2-13 9-21 22-23 13-1 25 6 27 16l2 11c0 11-10 20-23 24-13 3-24-2-26-12z',a)+
  ellipse(37,28,25,18,b)+ellipse(37,28,19,12,a,d,1.3)+shape('m38 15 7 11-8 14-7-11z',c)+
  pen('M16 43l5 8m1-5 5 9m2-6 4 8m4-8 3 6m5-9 2 6m5-10 2 5M20 24q4-8 15-10',d)+marks(a);

const chest=([a,b,c,d])=>shape('M8 33l8-18 25-6 22 17-3 31-31 6-21-13z',b)+shape('m8 33 21 9 34-16-3 31-31 6-21-13z',a)+
  shape('m29 42 34-16-3 31-31 6z',d)+shape('m21 14 7-1 20 18-3 26-7 2 3-24z',c)+
  shape('m36 40 14-5-1 11-12 5z',b)+pen('M43 40v5m-31-7 14 6m-14-1 13 6m-12-1 12 6m25-3 8-3m-7-1 8-4M14 30l9-13',ink);

const vial=([a,b,c,d],stamp)=>shape('m28 10 17 1 1 13 10 14 2 16q-1 8-17 10H23q-10-2-10-13l3-15 12-13z',b)+
  shape('M16 43q12-7 22-1t17-2l2 14q-1 8-16 9H24q-9-3-9-11z',a)+shape('m26 7 19 1 3 10-23-1z',d)+
  pen('M26 27q-9 7-10 13m4 8-1 7m3-2 2 6m24-2 4-5',c,1.8)+stamp(c,d)+marks(a);

const boot=([a,b,c,d],lift=false)=>shape('M16 13 37 10l5 24 11 8 10 1 4 11-9 8-37 1-13-9 1-17z',d)+
  shape('m17 14 18-2 4 20 14 11 10 3 1 6-17 4-26-1-11-7z',b)+
  shape('m13 37 12-1 3 9-7 8-10-6z',a)+shape('m57 46 7 2 2 6-8 3-3-5z',c)+
  pen('m17 22 18-1m-19 7 20-1m-20 8 19-1m-16 21 1 4m7-3 1 4m8-3 1 3m8-4 1 4m7-5 1 3',d,1.5)+
  (lift?shape('m44 25 8-15 9 13-5 0 0 12-6 0 0-12z',c):'');

const binoculars=([a,b,c,d])=>shape('M8 25 18 13l15 5 5 12 11-14 15 6 3 19-8 17-15-1-9-14-12 12-15-8z',d)+
  shape('m11 25 7-10 14 5 3 13-6 10-15-6z',b)+shape('m39 31 10-12 13 5 2 13-8 9-15-4z',b)+
  ellipse(18,39,12,13,a)+ellipse(18,40,8,9,c)+ellipse(52,45,13,13,a)+ellipse(53,45,9,9,c)+
  pen('M14 38l4-5m30 11 6-6m-33-16 8 2m20 1 10 3m-24 8 5-2',d,1.8)+marks(a);
const lens=([a,b,c,d])=>shape('m40 45 14 17 6-5-15-16z',d)+ellipse(31,28,22,22,b)+ellipse(31,28,16,16,a)+
  shape('m18 27 13-7 13 6-13 10z',c)+ellipse(31,27,4,4,d)+pen('M15 25q4-11 13-13m8 32 6-5',c,1.65)+marks(a);
const leaf=([a,b,c,d],moon=false)=>shape('M11 53Q-2 27 24 16l35-6 1 18Q51 56 19 59l-5 7-5-3z',a)+
  shape('m16 53q6-29 40-39-5 27-32 40z',b)+pen('M12 61 46 24M20 52l1-15m10 5 16-2m-11-6 1-9M14 42l5-7m-1 11 6-9',d,1.6)+
  (moon?shape('M45 11q-15 20 11 29-19 12-26-7-2-13 15-22z',c):shape('m54 45 4 7 7 3-7 4-3 8-4-8-7-4 7-2z',c));
const device=([a,b,c,d],tall=false)=>shape('M9 49l8-16 30-4 14 16-4 13-33 8-15-9z',a)+
  shape('m9 49 14 8 38-12-4 13-33 8-15-9z',d)+shape('m23 29 15-6 12 6 1 13-20 8-8-7z',b)+
  ellipse(36,34,8,6,c)+pen('M31 38l10-6m-28 20 6 4m8 2 5 2m4-5 4 1m5-4 4 1',c,1.4)+
  (tall?pen('M36 29V11m-9 9q9-13 18 0M22 14q14-18 28 0',a,2.4):pen('M25 21q11-12 22 0m-26-6q15-16 31 0',a,1.6));
const decoy=([a,b,c,d],falseWave=false)=>shape('m9 27 17 4 17-15 9-4-1 44-10 4-15-13-17 3-4-8z',d)+
  shape('m12 28 13 6 17-14 1 37-18-13-13 3z',a)+ellipse(48,34,9,20,b)+ellipse(50,34,5,12,c)+
  pen('m15 34 8 4m-9 0 8 4m9-10 11-8m-11 24 9 6m19-29q7 8 1 18',c,1.8)+
  (falseWave?pen('M6 17 22 8l9 5M8 56l10 7 12-3M64 17q10 16 1 36',a,2.2):marks(a));
const timepiece=([a,b,c,d],stamp)=>shape('m29 7 17 1-1 8-14 1z',d)+ellipse(36,39,25,25,b)+
  ellipse(36,39,18,18,a)+pen('M36 23v4m0 24v4m-15-16h4m22 0h4m-32 9 4 4m22-27 4 4',c,1.8)+stamp(c,d)+marks(a);
const cyclone=(c)=>shape('M29 36q1-9 11-10l-2 5 9-5-8-7 1 5q-11-1-15 10m18 8q-5 10-14 8l3-5-9 5 7 8-1-5q13 2 18-11',c,ink,1.4);
const bolt=(c)=>shape('m38 25-13 17 11-2-4 14 17-21-11 3z',c,ink,1.5);
const cross=(c)=>shape('m32 30 9 0v9h8v8h-8v8h-8v-8h-8v-8h7z',c,ink,1.5);
const cloud=(c,d)=>shape('M9 32q-6-8 5-14-1-10 10-10 5-9 15-2 11-3 14 9 12 1 10 12-5 8-13 6-6 7-15 1-12 8-19-2z',c,d,1.9)+pen('M16 22q6-6 12-3m10-9q8-1 12 6m-15 12q5-6 11-6',d);
const smoke=([a,b,c,d])=>shape('m16 35 13-6 25 10 3 13-15 12-27-9z',a)+shape('m17 41 22 8 16-8 1 10-15 10-25-10z',b)+
  pen('M20 49l18 7m5-6 10-5m-34 7 11 4',d,1.55)+cloud(c,d)+marks(a);

const pictures={
  jetpack:['flame',([a,b,c,d])=>shape('m16 18 11-7 10 5 10-5 11 8 1 32-13 9-10-9-10 9-12-9z',a)+
    shape('m23 24 11-6 10 4 1 25-11 5-11-6z',b)+pen('M18 28l-2 17m40-15v18M27 27l13-3',d,2.4)+
    shape('m19 52 6 2-1 13-7-6zm29 1 7-3 2 11-7 5z',c)],
  blink:['water',([a,b,c,d])=>ellipse(36,37,22,28,a)+ellipse(36,37,15,22,d)+
    shape('m9 37 25-7 4-13 21 18-21 17-3-10-24 3z',c)+pen('M16 20l5-6m28 46 7-10',b,2.5)],
  thermal:['flame',p=>binoculars(p)+pen('M27 17l3-7m8 7 3-8m3 13 5-5',p[2],2)],
  drone:['water',([a,b,c,d])=>shape('m10 22 17-2 10 9 10-9 17 2 1 6-14 3-7 16-14 1-10-16-12-3z',a)+
    ellipse(37,39,11,8,c)+ellipse(37,40,5,5,d)+pen('M3 19h23m20 0h23m-17 33 4 5M21 57l5-7',b,2.8)],
  radarExact:['plum',([a,b,c,d])=>ellipse(36,36,26,26,a)+ellipse(36,36,16,16,b)+
    pen('M36 8v17m0 22v18m-28-29h16m24 0h16',c,2.2)+ellipse(36,36,5,5,c)+marks(d)],
  hearing:['brass',([a,b,c,d])=>shape('M36 61c-11 0-5-13-14-19C7 31 16 11 32 10c17-2 26 15 18 26-9 11-5 25-14 25z',b)+
    pen('M27 32c-8-13 14-21 17-5 1 8-8 9-10 15m20-26q14 14 2 28',d,2.7)+ellipse(31,35,3,3,c)],
  spectre:['plum',([a,b,c,d])=>shape('M8 56q-1-24 17-39l12-9 15 15q13 13 12 35l-14 2-10-6-10 10-12-9z',a)+
    shape('m18 39 15-21 15 4 11 20-23 13z',b)+shape('m25 37 13-5 13 8-15 9z',d)+pen('m31 40 4-2m7 3 4-1',c,2.6)],
  jam:['plum',([a,b,c,d])=>timepiece([a,b,c,d],bolt)+pen('M7 56 65 15',ink,4.2)+pen('M7 56 65 15',c,2)],
  double:['plum',([a,b,c,d])=>shape('M6 57q1-12 13-17l6-19 10-5 10 3 8 21 13 10-3 12z',a)+
    shape('M18 60q3-14 15-18l-3-14 9-12 10 4 5 15-3 8 10 19z',b)+
    shape('m37 31 10-3 5 6-8 8-6-4z',c)+pen('M13 54l8-6m-2-24 5-7',c,2)],
  watch:['moss',p=>device(p,true)+ellipse(36,34,8,4,p[2])+ellipse(36,34,3,3,p[3])],
  slow:['moss',([a,b,c,d])=>leaf([a,b,c,d])+pen('M13 65 25 37l4-16m-4 17 14-11m-16 20 25-5m-17 12 18-3',ink,2.6)],
  saboteur:['flame',([a,b,c,d])=>device([a,b,c,d])+shape('m50 10 7 1-1 7-9 4-16 24-7-5 16-23v-8l6-3-1 8 5-3z',c)],
  grapple:['brass',([a,b,c,d])=>shape('M14 58q-6-10 5-15l23-8 9-17-2-9 10 5 5 12-10 14-24 8-7 12z',b)+
    pen('M18 57q-2-8 15-12l19-9 6-10m-15-6 7 6M10 59q-8-17 13-27',d,3)+marks(a)],
  glider:['water',([a,b,c,d])=>shape('M5 42Q29 5 67 34L50 49 36 38 23 51z',b)+
    shape('M5 42q15-9 31-4L24 23Q12 30 5 42z',a)+shape('m36 38 15-16 16 12-17 15z',c)+
    pen('m23 51 12 13 15-15M35 64l1-26',d,2)+marks(a)],
  tracks:['moss',([a,b,c,d])=>shape('M14 55q-7-11 0-19l7-1 6 10-1 10-7 6z',b)+
    shape('M33 31q-9-5-7-13l9-10 10 2 4 9-5 11z',c)+shape('M42 54q4-9 13-8l7 10-4 9-9 1z',a)+
    pen('M29 22l14-4M13 46l12-3m18 13 13-4',d,1.8)+marks(a)],
  radar:['water',([a,b,c,d])=>ellipse(36,36,26,26,a)+ellipse(36,36,15,15,b)+
    pen('M36 13v46M13 36h46',d,1.3)+shape('m36 36 13-20 8 9z',c)+ellipse(26,41,3,3,c)+marks(a)],
  camera:['brass',([a,b,c,d])=>shape('M7 25l13-8 39 5 6 23-19 9-33-4z',b)+
    shape('m13 38 36 3l16-9v13l-19 9-33-4z',a)+ellipse(39,33,12,10,d)+ellipse(39,33,7,6,c)+
    pen('m26 55-4 8m22-9 7 8M18 24l9-2',d,2.4)+marks(a)],
  net:['flame',([a,b,c,d])=>shape('M9 34 31 12 62 25l-4 31-31 6z',b)+
    pen('M9 34l49 22m-43-31 46 20M21 19l41 14M19 48l22-31M28 58l23-37M42 59l17-32', d,2.1)+
    ellipse(10,34,4,4,c)+ellipse(57,56,4,4,c)+marks(a)],
  coin:['brass',coin], collector:['brass',([a,b,c,d])=>coin([a,b,c,d])+shape('m46 50 4 7 8 2-7 5-2 6-5-5-7-2 6-5z',c)],
  saving:['moss',([a,b,c,d])=>coin([a,b,c,d])+shape('m42 45 20-1 2 17-19 5z',c)+pen('m49 56 9-4m-9-4 1 1m7 10 1 1',d,2.4)],
  fragments:['brass',([a,b,c,d])=>shape('M9 35l12-17 13 8 1 19-17 11z',b)+shape('M27 29l13-21 17 10-4 23-19 6z',c)+shape('M38 43l17-10 10 14-9 13-16-5z',b)+pen('M21 19l2 20-6 14m6-14 10 5m7-35 3 19 13-10M43 28l-8 17m20-11-3 15 11-2m-11 2 4 9',d,1.8)],
  flag:['flame',([a,b,c])=>shape('M20 13l8-5 4 53-7 3z',c)+shape('M26 13q13-8 32-1l-9 12 10 12q-19-5-31 2z',b)+pen('M34 16l2 13m4-15 2 12m4-12 1 5',a,1.8)],
  link:['water',([a,b,c])=>shape('M14 30l12-12 10 1 4 8-7 7-5-5-8 8 7 6-7 7-9-5-2-8z',b)+shape('M57 42 45 54l-10-1-4-8 7-7 5 5 8-8-7-6 7-7 9 5 2 8z',c)+pen('M29 43l15-15',a,4)],
  sat:['flame',([a,b,c,d])=>shape('M14 37 10 10l21 13 12-1L61 8l-1 29-8 20-17 8-18-11z',b)+
    shape('m13 16 15 13-9 5z',d)+shape('m57 16-14 14 12 4z',d)+shape('m14 43 21 5 25-8-12 17-13 6-14-10z',c)+
    pen('m23 39 8 3m10 0 8-4m-19 9 5 5 5-6m-19 3-10-3m11 7-10 2m39-9 11-4m-12 9 10 1M45 25l4 4m-7-2 5 5',ink,2.2)],
  chouris:['water',([a,b,c,d])=>ellipse(22,21,14,15,b)+ellipse(49,19,15,15,b)+ellipse(22,21,8,9,d)+ellipse(49,19,9,10,d)+
    shape('M16 31 30 21l17 4 9 14-7 12-14 13-16-12-5-13z',b)+shape('m18 39 18 10 17-12-5 14-13 11-14-11z',c)+
    ellipse(26,38,2.6,4,d)+ellipse(43,36,2.6,4,d)+ellipse(35,51,5,3,d)+pen('m23 50-16-5m18 9-15 2m34-7 17-8m-14 12 14-1m-28 3 3 3 5-4',ink,1.8)],
  voucher:['brass',([a,b,c,d])=>shape('m9 20 48-9 9 10q-13 4-1 13l-6 17-44 10-7-12q12-5 1-12z',b)+shape('m16 23 40-8 4 5-6 12 4 9-3 6-36 8-4-6 6-11z',c)+pen('M38 20l5 26m-21-13 12-2m-11 8 11-2m-9 7 9-2m11-7 7-7',d,1.8)],
  chest:['brass',chest], stamina:['moss',p=>vial(p,c=>cross(c))],
  jump:['water',p=>boot(p,true)],
  dash:['flame',p=>boot(p)+pen('M3 19l11-3M2 28l9-3m-8 9 6-2','#de8756',2)],
  recovery:['moss',p=>timepiece(p,cyclone)],
  binoculars:['water',binoculars], binocularUpgrade:['brass',lens], lynx:['moss',lens], lens:['brass',lens],
  device:['plum',p=>device(p,true)], drop:['water',p=>vial(p,cyclone)],
  listen:['water',p=>device(p,true)], alarm:['flame',p=>device(p)], beacon:['plum',p=>device(p,true)],
  engineer:['brass',p=>device(p)+shape('m50 10 5-3 2 4-3 4 4 3 4-4 4 2-4 9-7 1-10 19-5-3 10-19z',p[2])],
  quietGold:['moss',p=>leaf(p)+shape('m46 44 14-3 4 9-7 9-13-3-3-7z','#edc678')],
  silence:['plum',p=>leaf(p,true)], smoke:['smoke',smoke],
  decoy:['plum',p=>decoy(p)], falseSignal:['water',p=>decoy(p,true)],
  boost:['flame',p=>vial(p,bolt)], restore:['moss',p=>vial(p,cross)],
  breath:['moss',p=>timepiece(p,cross)], flash:['flame',p=>timepiece(p,bolt)],
  reactivate:['plum',p=>timepiece(p,cyclone)],
  portal:['plum',([a,b,c,d])=>ellipse(36,36,23,29,a)+ellipse(36,34,16,24,d)+
    pen('M36 15c18 9 15 31 1 36-9 4-17-10-10-20s15 4 9 10',c,3)+marks(b)],
  blast:['flame',([a,b,c,d])=>shape('m9 52 13-16 9 2 4-24 11 15 17-2-9 13 9 14-22-1-8 9-7-11z',a)+
    shape('m23 49 15-24 5 12 13-2-19 18z',c)+pen('M11 43l9-10m1 20-7 8m33-8 8 4',d,2)],
  reciprocal:['water',([a,b,c,d])=>ellipse(35,36,26,24,a)+pen('M13 44 58 26M14 30l44 15m-38 8 32-34',d,1.4)+
    ellipse(24,44,7,7,b)+ellipse(48,27,7,7,'#e5a181')+pen('m23 27 15-7-1 6m14 14-18 10 2-7',c,2)],
  flare:['flame',([a,b,c,d])=>shape('m17 54 28-35 11 11-27 35z',a)+shape('m41 24 7-14 15-6-2 16-9 15z',c)+
    pen('M20 53l10 8m-8-12 10 8M18 45 9 55m2-18-6 7m45-27 8-7',d,2)+marks(b)],
  traceVision:['brass',([a,b,c,d])=>shape('m12 49 4-15 10-7 10 5 1 10-5 12-10 6z',a)+
    shape('m35 22 9-13 13 1 5 8-4 14-10 10-8-5z',b)+pen('M15 43l15 5m-12-11 13 6m12-24 13 7m-11-1 10 7',d,2)+marks(c)],
  shock:['flame',([a,b,c,d])=>ellipse(36,44,28,16,a)+ellipse(36,41,20,10,b)+
    shape('m26 45 11-31 13 18-9 2 5 17-13-7z',c)+pen('M11 30l6-6m35 2 7 6M16 52l9 4m28-3-7 4',d,2)],
  morph:['moss',([a,b,c,d])=>shape('m9 45 8-18 12 1 8-16 7 13 13 2 7 19-17 13-19-4z',b)+
    shape('m9 45 20-8 7 11 10 11-23 1z',a)+pen('M36 14v31m3-7 12-12M32 46l-17 2m25 5 13-3',d,2)+marks(c)],
  falseChest:['plum',p=>chest(p)+pen('m43 23-5 9 8 7-9 10 3 8','#f4be99',2.4)],
  substitution:['plum',([a,b,c,d])=>shape('m7 33 12-14 15 11-7 14-16 4z',a)+
    shape('m37 43 14-10 14 12-5 15-15 1z',b)+pen('M19 54q15 10 30-7l-6-2m10-15Q42 14 27 21l3 5',c,3)+marks(d)],
  ghost:['water',([a,b,c,d])=>shape('M15 42q-2-26 20-29 21 0 23 24l-4 18-11-5-7 10-9-10-13 5z',a)+
    ellipse(28,33,3,4,c)+ellipse(43,32,3,4,c)+pen('M21 25q7-9 16-9m-17 30 3-6m24 7 3-7',b,2)+marks(d)],
  mimic:['plum',([a,b,c,d])=>shape('m9 34 15-13 15 10-3 16-16 7-11-6z',a)+
    shape('m33 25 15-14 15 9-2 17-14 5-13-4z',b)+shape('m28 48 15-12 15 8-3 15-18 6-10-7z',c)+pen('m14 34 8 8 14-10m2-9 10 8 11-10m-26 27 9 6 13-10',d,2)],
  banish:['plum',([a,b,c,d])=>shape('m8 51 9-26 21-7 18 10 9 25-16 9-31-3z',a)+
    ellipse(37,34,17,11,d)+pen('M20 34q12-21 27-9 12 11-12 16l2-8m-18 17 10 4m21-2 7-3',c,2.4)],
  antiAir:['water',([a,b,c,d])=>shape('m12 57 8-13 13-4 4-25 4 25 14 6 5 11-23 6z',a)+
    shape('m23 30 27-2 6 5-27 4z',b)+pen('M14 25l9-10m26 3 9 4M19 10l36 30m-21 8v8',c,2.1)+marks(d)],
  dome:['brass',([a,b,c,d])=>shape('M7 47q5-28 29-31 23-2 30 33l-16 11-28-1z',a)+ellipse(37,48,25,10,b)+
    pen('M18 39q19 10 38 0m-20-19q-14 14-12 36m16-38q11 13 10 38',c,2)+marks(d)],
  tower:['moss',([a,b,c,d])=>shape('m22 58 10-27 8-2 14 29-11 4-7-17-4 17z',d)+
    shape('m12 25 11-11 25-3 13 11-13 13-25 2z',a)+ellipse(37,24,10,7,b)+ellipse(39,23,4,4,c)+pen('M29 52l17 1m-21-26 7 5m16-12 6 3',ink,2)],

};

export function illustratedIcon(id,size){
  const picture=pictures[id];
  if(!picture) return null;
  const [inkset,draw]=picture;
  return '<svg class="illustration" aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 72 72" fill="none">'+draw(colors[inkset])+'</svg>';
}
