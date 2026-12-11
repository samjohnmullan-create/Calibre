import type {LayeredRaster} from "./atlas-layered-render";
import {artworkLandMask,correctFloatingPolarIce} from "./map-artwork-mask";
import {visualCoastDistances} from "./atlas-environment-style";
import {polarIceAt,type PolarSettings} from "./polar-settings";

const clamp=(v:number,a=0,b=1)=>Math.max(a,Math.min(b,v));
const lum=(r:number,g:number,b:number)=>r*.2126+g*.7152+b*.0722;

/** Use the provider only as an optional detail source. Agreement is
 * classified independently from approved geometry, then intersected with
 * it. Exclude every shore, lake, ice cap, disputed pixel and its margin.
 * This cannot transfer a provider coastline, lake colour or broad palette. */
export function artworkFinishWeights(raster:Pick<LayeredRaster,"width"|"height"|"mainland"|"wet"|"shoreMaterials">,source:Uint8ClampedArray,poles?:PolarSettings){
 const {width:w,height:h,mainland,wet,shoreMaterials}=raster,n=w*h;
 if(source.length!==n*4||mainland.length!==n||wet.length!==n)throw Error("Invalid artwork detail reference.");
 const observed=artworkLandMask(source,w,h);
 if(poles)correctFloatingPolarIce(observed,source,w,h,mainland,poles,(x,y)=>polarIceAt(poles,x,y));
 const blocked=new Uint8Array(n);
 const toLand=visualCoastDistances(mainland,w,h,1),toOcean=visualCoastDistances(mainland,w,h,0);
 const margin=Math.max(2,Math.ceil(w*7/1024));
 for(let i=0;i<n;i++){
  const x=(i%w+.5)/w,y=(Math.floor(i/w)+.5)/h,dist=mainland[i]?toOcean[i]:toLand[i];
  if(source[i*4+3]<250||observed[i]!==wet[i]||mainland[i]&&!wet[i]||shoreMaterials?.[i]||polarIceAt(poles,x,y)||dist<0||dist<=margin)blocked[i]=1;
 }
 const separation=visualCoastDistances(blocked,w,h,1),weights=new Uint8Array(n);
 for(let i=0;i<n;i++)if(!blocked[i]){
  // Fade across several reference cells, not an abrupt rectangle.
  const d=separation[i]<0?margin:separation[i];
  weights[i]=Math.round(255*clamp((d-1)/Math.max(2,margin*.65)));
 }
 return weights;
}
function bilinear(field:Float32Array,w:number,h:number,u:number,v:number){
 const px=u*w-.5,py=v*h-.5,x=Math.floor(px),y=Math.floor(py),dx=px-x,dy=py-y;
 const at=(xx:number,yy:number)=>field[Math.max(0,Math.min(h-1,yy))*w+((xx%w)+w)%w];
 return (at(x,y)*(1-dx)+at(x+1,y)*dx)*(1-dy)+(at(x,y+1)*(1-dx)+at(x+1,y+1)*dx)*dy;
}
export function artworkDetailLuminance(pixels:Uint8ClampedArray){
 const out=new Float32Array(pixels.length/4);
 for(let i=0;i<out.length;i++)out[i]=lum(pixels[i*4],pixels[i*4+1],pixels[i*4+2]);
 return out;
}
/** Transfer native-resolution local light/shade only, not AI RGB colours
 * or its low-frequency geography. The base is the exact locked composite.
 * Strips keep memory bounded on phones. Protected pixels are byte-identical. */
export function applyArtworkDetailStrip(base:Uint8ClampedArray,source:Uint8ClampedArray,width:number,height:number,startRow:number,weights:Uint8Array,maskW:number,maskH:number,low:Float32Array,lowW:number,lowH:number){
 if(width<1||height<1||startRow<0||base.length!==source.length||base.length%(width*4)||startRow+base.length/(width*4)>height||weights.length!==maskW*maskH||low.length!==lowW*lowH)throw Error("Invalid artwork finishing strip.");
 for(let y=0;y<base.length/(width*4);y++)for(let x=0;x<width;x++){
  const k=(y*width+x)*4,u=(x+.5)/width,v=(startRow+y+.5)/height;
  const weight=weights[Math.min(maskH-1,Math.floor(v*maskH))*maskW+Math.min(maskW-1,Math.floor(u*maskW))]/255;
  if(!weight||source[k+3]<250)continue;
  const detail=lum(source[k],source[k+1],source[k+2])-bilinear(low,lowW,lowH,u,v);
  // A common gain preserves material hues and prevents new blue water
  // marks appearing on land (or new warm land colours in ocean).
  const gain=1+clamp(detail/170,-.28,.32)*weight;
  for(let c=0;c<3;c++)base[k+c]=Math.round(base[k+c]*gain);
 }
 return base;
}
