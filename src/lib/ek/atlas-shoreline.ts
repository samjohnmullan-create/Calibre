import { loadImage } from "./ai/map-gen-client";
import { clipDetailGeometry } from "./atlas-detail-context";
import { FULL_FRAME, maskInFrame } from "./atlas-world-paint";
import { orderWorldMasks, type WorldMask, type WorldMaskCoast } from "./atlas-world-masks";
import { applyAffine, bbox, pointInPolygon, rectToAffine, type Pt, type Rect } from "./geometry";
import { plannedLandMask } from "./world-geography";

type Options = {
  crop?: Rect;
  selection?: Pt[];
  spanKm?: number | null;
  /** Pixel width of the destination map when the patch will be downsampled. */
  destinationWidth?: number;
};
type Patch = { top: number; rows: number; rgba: Uint8ClampedArray };
export const hasSandyCoast = (masks: readonly WorldMask[]) => masks.some(m => m.meta.type === "coastal-sand");

// Distance to actual ocean in thirds of a pixel. Only continental footprints
// seed the distance field. A lake, crop edge or stencil must never form a beach.
function distanceToSea(continents: Pt[][], width: number, height: number) {
  const d = new Uint8Array(width * height);
  for (let top = 0; top < height; top += 128) {
    const rows = Math.max(2,Math.min(128, height - top));
    const rings = continents.map(ring => ring.map(([x,y]):Pt => [x, (y * height - top) / rows]));
    const land = plannedLandMask({landmasses:rings,lakes:[]},width,rows);
    for (let i=0; i<width*Math.min(rows,height-top); i++) d[top*width+i] = land[i] ? 255 : 0;
  }
  for(let y=0; y<height; y++) for(let x=0; x<width; x++) {
    const j=y*width+x;
    if(!d[j])continue;
    let v=x?Math.min(255,d[j-1]+3):255;
    if(y)v=Math.min(v,d[j-width]+3,x?d[j-width-1]+4:255,x+1<width?d[j-width+1]+4:255);
    d[j]=v;
  }
  for(let y=height-1; y>=0; y--) for(let x=width-1; x>=0; x--) {
    const j=y*width+x;
    if(!d[j])continue;
    let v=x+1<width?Math.min(d[j],d[j+1]+3):d[j];
    if(y+1<height)v=Math.min(v,d[j+width]+3,x?d[j+width-1]+4:255,x+1<width?d[j+width+1]+4:255);
    d[j]=v;
  }
  return d;
}

// Precompute bounds in the original frame so zooming a crop never changes
// the brush footprint. Test only near-shore samples, not each inland pixel.
function footprint(pts:Pt[],radius:number,W:number,H:number) {
  const b=bbox(pts),rx=radius/W,ry=radius/H;
  return (p:Pt) => {
    if(p[0]<b.x0-rx||p[0]>b.x1+rx||p[1]<b.y0-ry||p[1]>b.y1+ry)return false;
    if(!radius)return pointInPolygon(p,pts);
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],q=pts[i],u=(p[0]-a[0])*W,v=(p[1]-a[1])*H;
      const dx=(q[0]-a[0])*W,dy=(q[1]-a[1])*H;
      const t=Math.min(1,Math.max(0,(u*dx+v*dy)/(dx*dx+dy*dy||1)));
      if((u-t*dx)**2+(v-t*dy)**2<=radius*radius)return true;
    }
    return false;
  };
}

/** Produce translucent, landward coastal colour, in bounded strips. Painted
 * width selects shoreline segments. The orbital view uses a narrow tonal
 * trace and the inner edge feathers into the original terrain texture. */
export function sandyCoastStrips(width:number,height:number,masks:readonly WorldMask[],
  coast:WorldMaskCoast,options:Options,emit:(strip:Patch)=>void) {
  if(!hasSandyCoast(masks)||!coast.landmasses?.length)return 0;
  if(!Number.isInteger(width)||!Number.isInteger(height)||Math.min(width,height)<2||
    Math.max(width,height)>8192||width*height>16777216)throw Error("The map exceeds the coastline preview limit.");
  const crop=options.crop??FULL_FRAME,tf=rectToAffine(crop);
  const dx=crop.x1-crop.x0,dy=crop.y1-crop.y0;
  if(!(dx>0&&dy>0))throw Error("Choose a valid coastline frame.");
  const W=width/dx,H=height/dy;
  const project=([x,y]:Pt):Pt=>[(x-crop.x0)/dx,(y-crop.y0)/dy];
  const lines=(pts:Pt[],r:number)=>clipDetailGeometry(pts,"line",tf)
    .map(line=>footprint(line.map(p=>applyAffine(tf,p)),r,W,H));
  // Newer deltas replace sand. Marine water masks cannot cover dry land.
  const zones=orderWorldMasks(masks.filter(m=>(m.meta.type==="coastal-sand"||m.meta.type==="delta")
    &&maskInFrame(m,crop,W,H))).reverse().map(m=>({
      meta:m.meta, tests:m.meta.mode==="area"?[footprint(m.geometry,0,W,H)]
        :lines(m.geometry,m.meta.width*Math.min(W,H)/2),
    }));
  if(!zones.some(z=>z.meta.type==="coastal-sand"))return 0;
  const water=[...coast.lakes.map(l=>footprint(l.pts,0,W,H)),
    ...(coast.rivers??[]).flatMap(r=>r.width?lines(r.pts,r.width*H/2):[])];
  const selected=options.selection?footprint(options.selection,0,W,H):null;
  const distance=distanceToSea(coast.landmasses.map(ring=>ring.map(project)),width,height);
  const destination=options.destinationWidth??W;
  const visibleTrace=Math.min(5,Math.max(2.2,destination/900))*W/destination;
  const physical=options.spanKm&&options.spanKm>0 ? .18*W/options.spanKm:0;
  const band=Math.min(36,Math.max(visibleTrace,physical));
  let count=0;
  for(let top=0;top<height;top+=128){
    const rows=Math.min(128,height-top);
    let rgba:Uint8ClampedArray|undefined;
    for(let y=top;y<top+rows;y++)for(let x=0;x<width;x++){
      const d=distance[y*width+x];
      if(!d||d>3*(band*1.2+1))continue;
      const p:Pt=[crop.x0+(x+.5)/W,crop.y0+(y+.5)/H];
      const zone=zones.find(z=>z.tests.some(hit=>hit(p)));
      if(!zone||zone.meta.type!=="coastal-sand"||selected&&!selected(p)||water.some(hit=>hit(p)))continue;
      // Slight variation along the coast avoids a constant-width outline.
      const variation=.92+.12*Math.sin(413*p[0]+233*p[1])+.09*Math.cos(971*p[1]-1171*p[0]);
      const t=(d/3-.55)/(band*variation);
      if(t>=1)continue;
      const fade=Math.min(1,(1-t)/(.25+.7*zone.meta.feather/100));
      const opacity=.95*zone.meta.strength/100*fade*fade*(3-2*fade);
      const grain=(Math.imul(x,73856093)^Math.imul(y,19349663))&15;
      const light=grain-7+(t<.24?-6:4);
      const i=((y-top)*width+x)*4;
      rgba??=new Uint8ClampedArray(width*rows*4);
      rgba[i]=246+light;rgba[i+1]=220+light;rgba[i+2]=164+light;rgba[i+3]=opacity*255;
      count++;
    }
    if(rgba)emit({top,rows,rgba});
  }
  return count;
}

/** Use exactly the same overlay for the live editor, preview and export. */
export function paintSandyCoast(ctx:CanvasRenderingContext2D,masks:readonly WorldMask[],
  coast:WorldMaskCoast,options:Options={}):number {
  if(!hasSandyCoast(masks))return 0;
  const {width,height}=ctx.canvas;
  const strip=document.createElement("canvas");
  strip.width=width;strip.height=128;
  const layer=strip.getContext("2d");
  if(!layer)throw Error("Could not prepare the sandy coastline.");
  ctx.save();
  try{
    ctx.resetTransform();ctx.globalAlpha=1;ctx.globalCompositeOperation="source-over";
    return sandyCoastStrips(width,height,masks,coast,options,({top,rows,rgba})=>{
      const pixels=layer.createImageData(width,rows);
      pixels.data.set(rgba);
      layer.putImageData(pixels,0,0);
      ctx.drawImage(strip,0,0,width,rows,0,top,width,rows);
    });
  }finally{ctx.restore();strip.width=1;}
}

export async function applySandyCoast(art:string,masks:readonly WorldMask[],
  coast:WorldMaskCoast,options:Options={}):Promise<string> {
  if(!hasSandyCoast(masks))return art;
  const image=await loadImage(art);
  const canvas=document.createElement("canvas");
  canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  try{
    const g=canvas.getContext("2d");
    if(!g)throw Error("Could not prepare the shoreline preview.");
    g.drawImage(image,0,0);
    if(!paintSandyCoast(g,masks,coast,options))return art;
    const url=canvas.toDataURL("image/png");
    if(!url.startsWith("data:image/png;base64,"))throw Error("Could not export the shoreline preview.");
    return url;
  }finally{canvas.width=1;}
}
