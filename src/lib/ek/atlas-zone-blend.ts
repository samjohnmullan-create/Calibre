import polygonClipping from "polygon-clipping";
import {bbox,type Pt,type Rect} from "./geometry";
import {drawRegionCrop,loadImage} from "./ai/map-gen-client";

type BlendZone={geometry:Pt[];feather:number};
type BlendPolygon={rings:Pt[][];feather:number};

/** Merge fragments of the same painted selection before feathering. Otherwise
 * decomposition of brush strokes (e.g. around holes) makes artificial seams. */
export function zoneBlendPolygons(zones:readonly BlendZone[]):BlendPolygon[]{
 const byFeather=new Map<number,Pt[][][]>();
 for(const {geometry,feather} of zones){
  if(geometry.length<3)continue;
  const group=byFeather.get(feather)??[];
  group.push([[...geometry,geometry[0]]]);byFeather.set(feather,group);
 }
 return [...byFeather].flatMap(([feather,polys])=>polygonClipping.union(polys[0],...polys.slice(1)).map(rings=>({rings,feather})));
}

/** Inward smoothstep on a raster coverage mask. Distance in thirds of a
 * pixel keeps the transition consistent on both axes, at any resolution.
 * The input includes a one-pixel transparent border around the polygon.
 * Zero feather intentionally retains the raster's original crisp edge. */
export function featherZoneAlpha(alpha:Uint8ClampedArray,w:number,h:number,radius:number){
 if(alpha.length!==w*h||!Number.isFinite(radius)||radius<0)throw Error("Invalid zone blend mask.");
 if(radius<=0)return alpha;
 const d=new Uint16Array(alpha.length);
 for(let i=0;i<d.length;i++)d[i]=alpha[i]>=128?65535:0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x;if(!d[i])continue;
  d[i]=Math.min(d[i],x?d[i-1]+3:3,y?d[i-w]+3:3,
   x&&y?d[i-w-1]+4:65535,x+1<w&&y?d[i-w+1]+4:65535);
 }
 for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){
  const i=y*w+x;if(!d[i])continue;
  d[i]=Math.min(d[i],x+1<w?d[i+1]+3:3,y+1<h?d[i+w]+3:3,
   x&&y+1<h?d[i+w-1]+4:65535,x+1<w&&y+1<h?d[i+w+1]+4:65535);
 }
 for(let i=0;i<alpha.length;i++){
  const v=Math.min(1,Math.max(0,(d[i]/3-.5)/radius));
  alpha[i]=Math.round(alpha[i]*v*v*(3-2*v));
 }
 return alpha;
}

/** Freeze the active artwork before awaiting the provider: signed URLs can
 * expire during generation and temporary coastline/paint guides are not art. */
export async function captureZoneContext(url:string,frame:Rect,w:number,h:number){
 const base=await loadImage(url),canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
 try{const g=canvas.getContext("2d");if(!g)throw Error("Could not capture map surroundings.");drawRegionCrop(base,frame,g,w,h);return canvas.toDataURL("image/png");}
 finally{canvas.width=canvas.height=1;}
}

/** Produce the actual reviewed patch, with the frozen original neighbourhood,
 * not the AI's possibly repainted surroundings. Feather only inwards from
 * the polygon boundary; no writes to unpainted gaps or holes. */
export async function blendScopedZoneArtwork(candidate:string,original:string,zones:readonly BlendZone[]):Promise<string>{
 const [art,base]=await Promise.all([loadImage(candidate),loadImage(original)]);
 const w=art.naturalWidth,h=art.naturalHeight;
 const aspect=base.naturalWidth/base.naturalHeight;
 if(!w||!h||w*h>16777216||Math.max(w,h)>8192||Math.abs(Math.log(w/h/aspect))>=.04)throw Error("The generated artwork does not fit this region.");
 const result=document.createElement("canvas"),mask=document.createElement("canvas"),piece=document.createElement("canvas");
 result.width=mask.width=w;result.height=mask.height=h;
 try{
  const g=result.getContext("2d"),m=mask.getContext("2d");
  if(!g||!m)throw Error("Could not blend this map area.");
  g.imageSmoothingQuality="high";g.drawImage(base,0,0,w,h);
  const polygons=zoneBlendPolygons(zones);if(!polygons.length)throw Error("No valid render zones to blend.");
  for(const {rings,feather} of polygons){
   const b=bbox(rings[0]),left=Math.floor(b.x0*w)-1,top=Math.floor(b.y0*h)-1;
   const pw=Math.ceil(b.x1*w)-left+1,ph=Math.ceil(b.y1*h)-top+1;
   if(pw<=2||ph<=2)continue;
   piece.width=pw;piece.height=ph;
   const ctx=piece.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Could not prepare the transition mask.");
   ctx.beginPath();
   for(const ring of rings){ring.forEach(([x,y],i)=>i?ctx.lineTo(x*w-left,y*h-top):ctx.moveTo(x*w-left,y*h-top));ctx.closePath();}
   ctx.fillStyle="#fff";ctx.fill("evenodd");
   if(feather>0){
    const data=ctx.getImageData(0,0,pw,ph),a=new Uint8ClampedArray(pw*ph);
    for(let i=0;i<a.length;i++)a[i]=data.data[i*4+3];
    featherZoneAlpha(a,pw,ph,Math.min((b.x1-b.x0)*w,(b.y1-b.y0)*h)*feather/100);
    for(let i=0;i<a.length;i++)data.data[i*4+3]=a[i];
    ctx.putImageData(data,0,0);
   }
   m.drawImage(piece,left,top);
  }
  // Reuse the mask canvas as the transparent artwork patch.
  m.globalCompositeOperation="source-in";m.drawImage(art,0,0);
  g.drawImage(mask,0,0);
  return result.toDataURL("image/png");
 }finally{for(const c of [result,mask,piece])c.width=c.height=1;}
}
