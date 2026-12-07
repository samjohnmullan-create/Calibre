/** Tencent emits opaque images. Remove only a flat, saturated keyed backdrop
 * connected to the image boundary, never crop or reposition the subject.
 * Reject unsuitable frames instead of passing an opaque base to Wardrobe. */
export const FIGURE_BACKDROPS=["magenta","green","blue"] as const;
export type FigureBackdrop=typeof FIGURE_BACKDROPS[number];
export const FIGURE_BACKDROP_LABELS:Record<FigureBackdrop,string>={magenta:"Bright magenta (#FF00FF)",green:"Bright green (#00FF00)",blue:"Bright blue (#0000FF)"};
export const FIGURE_CANVAS={width:1024,height:1536};
const channels:Record<FigureBackdrop,readonly [number,number,number]>={magenta:[0,2,1],green:[1,1,0],blue:[2,2,0]};
function score(r:number,g:number,b:number,key:FigureBackdrop){
 const values=[r,g,b];
 const [a,c,d]=channels[key];
 // Strong saturated key, allowing for provider compression and modest illumination shifts.
 const high=Math.min(values[a]!,values[c]!);
 const low=key==="magenta"?values[d]!:key==="green"?Math.max(r,b):Math.max(r,g);
 return high-low;
}
export function removeFigureBackdrop(rgba:Uint8ClampedArray,width:number,height:number,key:FigureBackdrop):{removed:number;retained:number}{
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<2||height<2||width*height>10_000_000||rgba.length!==width*height*4)throw Error("Unsupported figure dimensions.");
 const n=width*height,mask=new Uint8Array(n),queue=new Int32Array(n);let head=0,tail=0,edge=0,matched=0;
 const eligible=(i:number)=>rgba[i*4+3]!<12||score(rgba[i*4]!,rgba[i*4+1]!,rgba[i*4+2]!,key)>=100;
 const seed=(i:number)=>{edge++;if(eligible(i)){matched++;if(!mask[i]){mask[i]=1;queue[tail++]=i;}}};
 for(let x=0;x<width;x++){seed(x);seed((height-1)*width+x);}
 for(let y=1;y<height-1;y++){seed(y*width);seed(y*width+width-1);}
 if(matched/edge<.85)throw Error("Tencent did not return a consistent keyed background. Try another generation or choose a different backdrop colour.");
 const visit=(i:number)=>{if(!mask[i]&&eligible(i)){mask[i]=1;queue[tail++]=i;}};
 while(head<tail){
  const i=queue[head++]!,x=i%width,y=Math.floor(i/width);
  if(x>0)visit(i-1);if(x+1<width)visit(i+1);if(y>0)visit(i-width);if(y+1<height)visit(i+width);
 }
 // A suitable full-body silhouette must leave both backdrop and substantial foreground.
 if(tail/n<.08||tail/n>.94)throw Error("The figure could not be separated reliably from its background. Choose a contrasting backdrop and regenerate.");
 for(let i=0;i<n;i++)if(mask[i])rgba[i*4+3]=0;
 // Do not erase isolated subject-coloured pixels. Any key colour inside the
 // silhouette remains intact; the creator reviews the transparent preview.
 return {removed:tail,retained:n-tail};
}
export async function prepareTencentFigure(src:string,key:FigureBackdrop):Promise<Blob>{
 const img=new Image();img.src=src;await img.decode();
 if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>10_000_000)throw Error("Unsupported Tencent figure dimensions.");
 if(Math.abs(img.naturalWidth/img.naturalHeight-2/3)>.025)throw Error("Tencent returned a different aspect ratio. A 2:3 portrait is required for wardrobe layers.");
 const canvas=document.createElement("canvas");canvas.width=FIGURE_CANVAS.width;canvas.height=FIGURE_CANVAS.height;
 const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Background removal is unavailable.");
 // Normalise the portrait canvas once, retaining the entire source proportions.
 const scale=Math.min(canvas.width/img.naturalWidth,canvas.height/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;
 ctx.drawImage(img,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
 const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
 removeFigureBackdrop(pixels.data,canvas.width,canvas.height,key);
 ctx.putImageData(pixels,0,0);
 return new Promise((resolve,reject)=>canvas.toBlob(b=>b?.type==="image/webp"?resolve(b):reject(Error("Could not export a transparent WebP figure.")),"image/webp",.95));
}
