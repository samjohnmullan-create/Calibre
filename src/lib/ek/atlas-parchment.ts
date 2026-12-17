import type { registeredPaint } from "./atlas-world-paint";

const clamp=(v:number)=>Math.min(1,Math.max(0,v));
export function smoothStep(t:number) { t=clamp(t);return t*t*(3-2*t); }

// A small stationary multiscale field varies the edges of colour washes.
// It changes the sampling location of the pigment, never of the ink or coast.
function grain(x:number,y:number){
  const n=Math.imul(x,374761393)+Math.imul(y,668265263);
  const m=Math.imul(n^(n>>>13),1274126177);
  return ((m^(m>>>16))>>>0)/2147483648-1;
}
function noise(x:number,y:number){
  const u=Math.floor(x),v=Math.floor(y),a=smoothStep(x-u),b=smoothStep(y-v);
  return (1-b)*((1-a)*grain(u,v)+a*grain(u+1,v))+b*((1-a)*grain(u,v+1)+a*grain(u+1,v+1));
}
export function pigmentOffset(x:number,y:number,r:number){
  const u=x/r,v=y/r;
  return r*(.68*noise(u*.73,v*.73)+.31*noise(u*2.1,v*2.1)+.16*noise(u*5.6,v*5.6)+.065*noise(u*13,v*13));
}

// Two separable box passes approximate a soft wash. Restart on the far
// side of every dry run, so ink cannot wash across a channel to an island.
// Alpha is a sampling weight and can exclude dark penwork within a run.
export function washField(src:Uint8ClampedArray,dry:Uint8Array,w:number,h:number,r:number){
  const a=new Uint8ClampedArray(src.length),b=new Uint8ClampedArray(src.length);
  function box(input:Uint8ClampedArray,output:Uint8ClampedArray,rows:number,cols:number,stride:number,step:number){
    for(let row=0;row<rows;row++){
      const end=row*stride+cols*step;
      let j=row*stride;
      while(j<end){
        if(!dry[j]){j+=step;continue;}
        let last=j;
        while(last<end&&dry[last])last+=step;
        let red=0,green=0,blue=0,sum=0,lo=j,hi=j;
        for(;j<last;j+=step){
          for(;hi<last&&hi<=j+r*step;hi+=step){
            const k=hi*4,t=input[k+3];
            sum+=t;red+=input[k]*t;green+=input[k+1]*t;blue+=input[k+2]*t;
          }
          if(lo<j-r*step){
            const k=lo*4,t=input[k+3];
            sum-=t;red-=input[k]*t;green-=input[k+1]*t;blue-=input[k+2]*t;lo+=step;
          }
          const i=j*4;
          if(sum){output[i]=red/sum;output[i+1]=green/sum;output[i+2]=blue/sum;}
          output[i+3]=sum*step/(hi-lo);
        }
      }
    }
  }
  box(src,a,h,w,w,1);box(a,b,w,h,1,w);
  box(b,a,h,w,w,1);box(a,b,w,h,1,w);
  return b;
}

// Sample only within this run of dry pixels. Check intermediate pixels
// as well so displaced edges never pull pigment across narrow waterways.
export function washSample(x:number,y:number,r:number,w:number,h:number,dry:Uint8Array){
  const u=Math.round(pigmentOffset(x,y,r)),v=Math.round(pigmentOffset(y+47,x+173,r));
  const steps=Math.max(Math.abs(u),Math.abs(v));
  let index=y*w+x;
  for(let n=1;n<=steps;n++){
    const a=x+Math.round(u*n/steps),b=y+Math.round(v*n/steps);
    if(a<0||b<0||a>=w||b>=h||!dry[b*w+a])break;
    index=b*w+a;
  }
  return index;
}

/** Keep the exact labelled guide for validation. Only soften the colour
 * reference for a parchment artist, after crop clipping and layer ordering. */
export function parchmentGuide(paint:ReturnType<typeof registeredPaint>):Uint8ClampedArray{
  const {paper,width:w,height:h,rgba}=paint;
  if(!paper||!paint.visible.length)return rgba;
  const {dry,feather,strength,fine}=paper;
  const src=rgba.slice(),tan=[188,182,150];
  for(let i=0;i<dry.length;i++){
    if(!dry[i]||!strength[i]||fine[i])continue;
    for(let c=0;c<3;c++)src[i*4+c]=tan[c]+(src[i*4+c]-tan[c])*(.58+.0042*strength[i]);
  }
  const r=Math.max(2,Math.round(.013*Math.max(w,h)));
  const broad=washField(src,dry,w,h,r);
  const narrow=washField(src,dry,w,h,Math.max(1,Math.round(r*.28)));
  const out=src.slice();
  for(let i=0;i<dry.length;i++){
    if(!dry[i]||fine[i])continue;
    const f=strength[i]?feather[i]/100:.45;
    const j=washSample(i%w,Math.floor(i/w),r*(.46+f),w,h,dry);
    const blend=.16+.8*f;
    for(let c=0;c<3;c++){
      const colour=narrow[4*j+c]*(1-blend)+broad[4*j+c]*blend;
      const k=4*i+c;
      out[k]=src[k]+(colour-src[k])*(strength[i] ? .83+.16*f : .72);
    }
  }
  return out;
}
