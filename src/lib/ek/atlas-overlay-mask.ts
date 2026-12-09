/** AI supplies categorical colours; Atlas owns the alpha and land mask.
 * Neutral matte (white/grey/black) is background, not a colour category. */
export function categoricalPixel(rgba:Uint8ClampedArray,i:number,palette:readonly (readonly number[])[],maxDistance:number){
 const r=rgba[i*4],g=rgba[i*4+1],b=rgba[i*4+2];
 if(rgba[i*4+3]<128||Math.max(r,g,b)-Math.min(r,g,b)<30)return 0;
 let best=0,dist=Infinity;
 for(let p=0;p<palette.length;p++){const c=palette[p],d=(r-c[0])**2+(g-c[1])**2+(b-c[2])**2;if(d<dist){best=p+1;dist=d;}}
 return dist<=maxDistance**2?best:-1;
}
/** Bounded nearest-colour repair across connected land only. Never seed a
 * new region or invent one on a separate, unmarked island. */
export function fillNearbyLand(cells:Uint8Array,land:Uint8Array,w:number,h:number,maxSteps=2){
 const queue=new Int32Array(cells.length),distance=new Int8Array(cells.length).fill(-1);
 let tail=0;
 for(let i=0;i<cells.length;i++)if(land[i]&&cells[i]){queue[tail++]=i;distance[i]=0;}
 for(let k=0;k<tail;k++){
  const i=queue[k],d=distance[i],x=i%w,y=Math.floor(i/w);
  if(d>=maxSteps)continue;
  for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1]){
   if(j<0||!land[j]||distance[j]>=0)continue;
   distance[j]=d+1;cells[j]=cells[i];queue[tail++]=j;
  }
 }
 return cells;
}
/** The centred 2:1 map in a native padded 3:2 image, or a true 2:1 map.
 * Nearest-pixel sampling preserves categorical colour labels. */
export function cropCategoricalLayer(rgba:Uint8ClampedArray,width:number,height:number,w:number,h:number){
 if(width<64||height<32||width*height>4194304||rgba.length!==width*height*4||w!==h*2||w<2||w*h>1048576)throw Error("Invalid Atlas image dimensions.");
 const ratio=width/height,full=Math.abs(ratio-2)<=.025,padded=Math.abs(ratio-1.5)<=.025;
 if(!full&&!padded)throw Error("GPT Image returned an unexpected map frame.");
 const mapH=full?height:Math.round(width/2),top=full?0:Math.floor((height-mapH)/2),out=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const sx=Math.min(width-1,Math.floor((x+.5)*width/w)),sy=top+Math.min(mapH-1,Math.floor((y+.5)*mapH/h)),i=(sy*width+sx)*4;
  out.set(rgba.subarray(i,i+4),(y*w+x)*4);
 }
 return out;
}
