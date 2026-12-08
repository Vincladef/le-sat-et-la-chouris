export function obstacleIndex() {
  const size=12;
  const cells=new Map();

  function range(object, apply) {
    const {x,z,r}=object;
    const left=object.left ?? x-r, right=object.right ?? x+r;
    const front=object.front ?? z-r, back=object.back ?? z+r;
    for(let i=Math.floor((left-.35)/size);i<=Math.floor((right+.35)/size);i++){
      for(let j=Math.floor((front-.35)/size);j<=Math.floor((back+.35)/size);j++) apply(i+','+j);
    }
  }

  return {
    push(object) {
      range(object,key=>{
        if(!cells.has(key)) cells.set(key,new Set());
        cells.get(key).add(object);
      });
    },
    remove(object) {
      range(object,key=>{
        const cell=cells.get(key);
        if(!cell) return;
        cell.delete(object);
        if(!cell.size) cells.delete(key);
      });
    },
    nearby(x,z) {
      return cells.get(Math.floor(x/size)+','+Math.floor(z/size)) ?? [];
    },
  };
}

