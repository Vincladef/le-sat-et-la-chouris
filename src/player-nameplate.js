import * as T from 'three';

export function playerNameplate(){
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=96;
  const ink=canvas.getContext('2d');
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  const material=new T.SpriteMaterial({map:texture,transparent:true,depthTest:true,depthWrite:false,toneMapped:false});
  const sprite=new T.Sprite(material);
  sprite.name='duel-player-nameplate';
  sprite.center.set(.5,0);
  sprite.scale.set(512/96*.46,.46,1);
  sprite.visible=false;
  let previous='';

  return {
    sprite,
    update(name,point){
      sprite.visible=!!point&&!!name;
      if(!sprite.visible) return;
      sprite.position.set(point.x,point.y+.16,point.z);
      if(name===previous) return;
      previous=name;
      ink.clearRect(0,0,512,96);
      ink.font='600 42px Georgia, serif';
      ink.textAlign='center';
      ink.textBaseline='middle';
      const width=Math.min(506,Math.ceil(ink.measureText(name).width)+43);
      const left=(512-width)/2;
      ink.fillStyle='#242b21ed';
      ink.fillRect(left,14,width,66);
      ink.strokeStyle='#c9ac75';
      ink.lineWidth=2;
      ink.strokeRect(left+1,15,width-2,64);
      ink.fillStyle='#fff0c8';
      ink.fillText(name,256,47,width-24);
      texture.needsUpdate=true;
    },
  };
}

