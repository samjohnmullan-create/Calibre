/** Restore local terrain colour where a previous render baked the pale
 * brush colour into the ground. Read a bounded halo of original pixels.
 * The actual brush, land, lakes and river tests come from the shore pass. */
export type BeachWindow = { top: number; data: Uint8ClampedArray };
export const BEACH_HALO = 72;

function grain(x:number,y:number) {
  const n=Math.imul(x,374761393)+Math.imul(y,668265263);
  const m=Math.imul(n^(n>>>13),1274126177);
  return ((m^(m>>>16))>>>0)/4294967296;
}
// Low frequency variation in the transition, distinct from fine grain.
function noise(x:number,y:number){
  const u=Math.floor(x),v=Math.floor(y),a=smooth(x-u),b=smooth(y-v);
  return (1-b)*(grain(u,v)*(1-a)+grain(u+1,v)*a)+b*(grain(u,v+1)*(1-a)+grain(u+1,v+1)*a);
}
const smooth = (n:number) => n<=0?0:n>=1?1:n*n*(3-2*n);

export function blendBeachStrip(
  original:BeachWindow, width:number, top:number, rows:number,
  distance:Uint8Array, band:number, allowed:(x:number,y:number,sampling?:boolean)=>boolean,
) {
  const {data}=original, start=original.top*width, n=data.length/4;

  const beach=new Uint8Array(n);
  const limit=BEACH_HALO-10;
  // A strong seed must touch the real sea. Include softer, resampled
  // edge pixels only when they are connected to a seed through sand.
  const queue:number[]=[];
  for(let p=0;p<n;p++){
    const d=distance[start+p];
    if(!d||d>3*limit)continue;
    const i=4*p,r=data[i],g=data[i+1],b=data[i+2];
    if(data[i+3]<250||r<183||g<154||b<89||r-g<2||r-g>48||g-b<17||r-b>111)continue;
    if(!allowed(p%width,original.top+Math.floor(p/width)))continue;
    if(d<=7&&r>=219&&g>=192&&b>=126&&g-b>=25){
      beach[p]=2;
      queue.push(p);
    }else beach[p]=1;
  }
  if(!queue.length)return;
  function add(p:number){
    if(beach[p]===1){beach[p]=2;queue.push(p);}
  }
  for(let k=0;k<queue.length;k++){
    const p=queue[k];
    if(p%width)add(p-1);
    if(p%width<width-1)add(p+1);
    add(p-width);add(p+width);
  }


  // Include only the one-pixel mixed fringe next to old paint. Without
  // this step a compressed map can retain a thin bright inner contour.
  const core=queue.length;
  for(let k=0;k<core;k++){
    const p=queue[k];
    for(const q of [p+1,p-1,p+width,p-width]){
      if(q<0||q>=n||beach[q]||Math.abs(q%width-p%width)>1||distance[start+q]<distance[start+p])continue;
      const i=q*4;
      if(data[i]<136||data[i+1]<116||data[i+1]-data[i+2]<12||data[i+3]<250)continue;
      if(allowed(q%width,original.top+Math.floor(q/width))){
        beach[q]=2;
        queue.push(q);
      }
    }
  }

  // Diffuse inland tones out through each connected patch. A front can
  // advance through sand only. Mixing nearby samples at every step avoids
  // extending thin straight streaks towards the water.
  const field=new Uint8ClampedArray(n*4);
  const steps=[1,-1,width,-width,width+1,width-1,1-width,-1-width];
  const front:number[]=[];
  function seedColour(p:number){
    const x=p%width,y=Math.floor(p/width);
    let red=0,green=0,blue=0,total=0;
    for(let dy=-5;dy<=5;dy++){
      if(y+dy<0||y+dy>=n/width)continue;
      for(let dx=-5;dx<=5;dx++){
        if(x+dx<0||x+dx>=width)continue;
        const q=p+dx+dy*width,k=q*4;
        if(beach[q]||distance[start+q]<Math.max(10,distance[start+p])||data[k+3]<250)continue;
        const r=data[k],g=data[k+1],b=data[k+2];
        if((b>r+6&&b>=g-20)||r+g+b<105||r+g+b>462||!allowed(x+dx,original.top+y+dy,true))continue;
        red+=r;green+=g;blue+=b;total++;
      }
    }
    if(total<3)return;
    const i=p*4;
    field[i]=red/total;field[i+1]=green/total;field[i+2]=blue/total;
    field[i+3]=1;front.push(p);
  }
  function neighbours(p:number){
    let red=0,green=0,blue=0,total=0;
    for(const step of steps){
      const q=p+step,k=q*4;
      if(q<0||q>=n||Math.abs(q%width-p%width)>1)continue;
      if(!field[k+3]||field[k+3]>=field[p*4+3])continue;
      red+=field[k];green+=field[k+1];blue+=field[k+2];
      total++;
    }
    if(!total)return;
    const i=p*4;
    field[i]=red/total;field[i+1]=green/total;field[i+2]=blue/total;

  }
  for(const p of queue){
    if(steps.some(step=>!beach[p+step]&&distance[start+p+step]>=distance[start+p]))seedColour(p);
  }
  for(let k=0;k<front.length;k++){
    const p=front[k],depth=field[4*p+3];
    if(depth>1)neighbours(p);
    if(depth>=limit)continue;
    for(const step of steps){
      const q=p+step;
      if(beach[q]!==2||field[q*4+3]||Math.abs(q%width-p%width)>1)continue;
      field[q*4+3]=depth+1;
      front.push(q);
    }
  }

  let rgba:Uint8ClampedArray|undefined;
  for(const p of front){
    const x=p%width,y=original.top+Math.floor(p/width);
    if(y<top||y>=top+rows)continue;
    const inland=distance[start+p]/3;
    const depth=field[p*4+3], pigment=noise(x/14,y/14), detail=noise(x/3,y/3);
    const broad=smooth((depth+inland-band-1.5)/4);
    if(!broad)continue;
    const apron=smooth((inland-.4)/(band*(1.4+3*pigment+detail)));
    const alpha=broad*(.50+.45*apron);
    const i=4*((y-top)*width+x);
    rgba??=new Uint8ClampedArray(width*rows*4);
    const relief=25*(detail-.5)+13*(grain(x,y)-.5)+27*(pigment-.5);
    let r=0,g=0,b=0,samples=0;
    for(let dy=-4;dy<=4;dy+=2)for(let dx=-4;dx<=4;dx+=2){
      if(x+dx<0||x+dx>=width)continue;
      const j=(p+dy*width+dx)*4;
      if(!field[j+3])continue;
      r+=field[j];g+=field[j+1];b+=field[j+2];samples++;
    }
    rgba[i]=r/samples+relief+4;
    rgba[i+1]=g/samples+relief+3;
    rgba[i+2]=b/samples+relief+1;
    rgba[i+3]=alpha*255;
  }
  return rgba;
}
