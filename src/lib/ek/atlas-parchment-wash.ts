import {loadImage} from "./ai/map-gen-client";
import {smoothStep,washField,washSample} from "./atlas-parchment";
import {clipDetailGeometry} from "./atlas-detail-context";
import type {WorldMaskCoast} from "./atlas-world-masks";
import type {Pt} from "./geometry";
import {plannedLandMask} from "./world-geography";

type Options={inset?:boolean;amount?:number};

function dryPixels(coast:WorldMaskCoast,w:number,h:number){
  const dry=new Uint8Array(w*h);
  for(let top=0;top<h;top+=128){
    const rows=Math.max(2,Math.min(h-top,128));
    const local=(ring:Pt[])=>ring.map(([x,y]):Pt=>[x,(y*h-top)/rows]);
    const part=plannedLandMask({
      landmasses:coast.landmasses?.map(local),
      lakes:coast.lakes.map(l=>({...l,pts:local(l.pts)})),
    },w,rows);
    dry.set(part.subarray(0,Math.min(rows,h-top)*w),top*w);
  }
  // Rivers can be dark ink as well as blue. Reserve the actual centreline
  // and recorded channel before filtering or applying any colour.
  for(const river of coast.rivers??[]){
    const radius=Math.max(1,(river.width??0)*h/2+.6);
    for(const path of clipDetailGeometry(river.pts,"line",[1,0,0,0,1,0])){
      for(let i=1;i<path.length;i++){
        const ax=path[i-1][0]*w,ay=path[i-1][1]*h;
        const dx=path[i][0]*w-ax,dy=path[i][1]*h-ay;
        const length=dx*dx+dy*dy||1;
        const first=Math.max(0,Math.floor(Math.min(ay,ay+dy)-radius)),last=Math.min(h,Math.ceil(Math.max(ay,ay+dy)+radius));
        for(let y=first;y<last;y++){
          const py=y+.5-ay;
          const u=dy?Math.max(0,Math.min(1,(py-radius)/dy)):0,v=dy?Math.max(0,Math.min(1,(py+radius)/dy)):1;
          const l=Math.max(0,Math.floor(ax+Math.min(u*dx,v*dx)-radius));
          const r=Math.min(w,Math.ceil(ax+Math.max(u*dx,v*dx)+radius));
          for(let x=l;x<r;x++){
            const px=x+.5-ax,t=Math.max(0,Math.min(1,(dx*px+dy*py)/length));
            if((px-dx*t)**2+(py-dy*t)**2<=radius*radius)dry[y*w+x]=0;
          }
        }
      }
    }
  }
  return dry;
}

const luma=(r:number,g:number,b:number)=>(r*3+g*6+b)*.1;
const water=(r:number,g:number,b:number)=>b>r+12&&g>r+3&&b>=g-18;

/** Build the pigment layer at a bounded resolution. Return a strip filter
 * for the original raster, keeping the native linework at every zoom level. */
export function parchmentWash(source:Uint8ClampedArray,w:number,h:number,coast:WorldMaskCoast,
  width:number,height:number,{inset=false,amount=.9}:Options={}){
  const dry=dryPixels(coast,w,h);
  const full=w===width&&h===height?dry:dryPixels(coast,width,height);
  const colours=source.slice();
  for(let i=0;i<dry.length;i++){
    if(!dry[i])continue;
    const k=i*4,r=source[k],g=source[k+1],b=source[k+2];
    colours[k+3]=water(r,g,b)?0:source[k+3]*smoothStep((luma(r,g,b)-46)/74);
  }
  const radius=Math.max(2,Math.round(Math.max(w,h)*.032));
  const wide=washField(colours,dry,w,h,radius);
  const close=washField(colours,dry,w,h,Math.max(1,Math.round(radius*.1)));
  const target=new Uint8ClampedArray(source.length);
  for(let i=0;i<dry.length;i++){
    if(!dry[i])continue;
    const j=washSample(i%w,Math.floor(i/w),radius*1.18,w,h,dry);
    if(!wide[j*4+3])continue;
    for(let c=0;c<3;c++){
      const v=wide[j*4+c];
      target[4*i+c]=v*.8+wide[i*4+c]*.2;
    }
    target[i*4+3]=255;
  }
  const sx=w/width,sy=h/height;
  return function blend(data:Uint8ClampedArray,top:number) {
    let changed=0;
    const rows=data.length/(width*4);
    for(let row=0;row<rows;row++){
      const y=top+row,Y=Math.min(h-1.00001,Math.max(0,(y+.5)*sy-.5)),ty=Math.floor(Y),fy=Y-ty;
      for(let x=0;x<width;x++){
        if(!full[y*width+x])continue;
        const i=(row*width+x)*4,r=data[i],g=data[i+1],b=data[i+2];
        const tone=luma(r,g,b);
        if(data[i+3]<250||tone<60||water(r,g,b))continue;
        const X=Math.min(w-1.00001,Math.max(0,(x+.5)*sx-.5)),tx=Math.floor(X),fx=X-tx;
        const k=4*(ty*w+tx),step=4*w;
        if(!target[k+3]||!target[k+7]||!target[k+step+3]||!target[k+step+7])continue;
        const j=4*(Math.round(Y)*w+Math.round(X));
        if(!close[j+3])continue;
        const local=luma(close[j],close[j+1],close[j+2]);
        const contrast=tone-local;
        // Preserve dark contours and hatching, paper highlights and grain.
        const ink=smoothStep((tone-60)/58)*smoothStep((contrast+47)/31);
        const edge=inset?smoothStep(Math.min(x,width-1-x,y,height-1-y)/(.04*Math.min(width,height))):1;
        const opacity=ink*amount*edge;
        if(!opacity)continue;
        const t=(c:number)=>{
          const p=k+c;
          return (target[p]*(1-fx)+target[p+4]*fx)*(1-fy)+(target[p+step]*(1-fx)+target[p+step+4]*fx)*fy;
        };
        const tr=t(0),tg=t(1),tb=t(2);
        const grain=Math.min(1,Math.abs(contrast)/14);
        const relief=(tone-luma(tr,tg,tb))*.26+contrast*(1-grain)*.74;
        data[i]=r+opacity*(tr+relief-r);
        data[i+1]=g+opacity*(tg+relief-g);
        data[i+2]=b+opacity*(tb+relief-b);
        changed++;
      }
    }
    return changed;
  };
}

export async function blendParchment(art:string,coast:WorldMaskCoast,options:Options={}){
  if(!coast.landmasses?.length||options.amount===0)return art;
  const image=await loadImage(art);
  const width=image.naturalWidth,height=image.naturalHeight;
  if(Math.min(width,height)<2||Math.max(width,height)>8192||width*height>16777216)
    throw Error("This map exceeds the parchment preview limit.");
  const scale=Math.min(1,1024/Math.max(width,height));
  const w=Math.max(2,Math.round(width*scale)),h=Math.max(2,Math.round(height*scale));
  const canvas=document.createElement("canvas");
  try{
    canvas.width=w;canvas.height=h;
    const g=canvas.getContext("2d",{willReadFrequently:true});
    if(!g)throw Error("Could not prepare parchment colours.");
    g.imageSmoothingQuality="high";
    g.drawImage(image,0,0,w,h);
    const blend=parchmentWash(g.getImageData(0,0,w,h).data,w,h,coast,width,height,options);
    canvas.width=width;canvas.height=height;
    g.drawImage(image,0,0);
    let count=0,tick=performance.now();
    for(let y=0;y<height;y+=128){
      const pixels=g.getImageData(0,y,width,Math.min(128,height-y));
      count+=blend(pixels.data,y);
      g.putImageData(pixels,0,y);
      if(performance.now()-tick>55){
        await new Promise(resolve=>setTimeout(resolve,0));tick=performance.now();
      }
    }
    if(!count)return art;
    const result=canvas.toDataURL("image/png");
    if(!result.startsWith("data:image/png;base64,"))throw Error("Could not export the parchment preview.");
    return result;
  }finally{canvas.width=1;}
}
