import {satelliteTerrainSwatch} from "./atlas-satellite-palette";
import {satelliteWeights} from "./atlas-satellite-guide";
import {clipDetailGeometry,clipDetailOutline} from "./atlas-detail-context";
import {pointInPolygon,rectToAffine,type Pt,type Rect} from "./geometry";
import {plannedLandMask} from "./world-geography";
import {WORLD_MASK_GROUPS,worldMaskType,worldMaskSurface,maskSurfaceAt,maskOverlaps,orderWorldMasks,type WorldMaskCoast,type WorldMask} from "./atlas-world-masks";

export const FULL_FRAME={x0:0,y0:0,x1:1,y1:1};
const rgb=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const inside=([x,y]:Pt,r:Rect)=>x>=r.x0&&x<=r.x1&&y>=r.y0&&y<=r.y1;
export function maskInFrame(m:WorldMask,crop:Rect,w:number,h:number){
 if(m.centre&&!inside(m.centre,crop))return false;
 if(!maskOverlaps(m,crop,w,h))return false;
 return m.meta.mode==="area"||clipDetailGeometry(m.geometry,"line",rectToAffine(crop)).length>0;
}

export type PaintExtent={at:Pt;bounds:[number,number,number,number];pixels:number;contained:boolean};
type Options={selection?:Pt[];panels?:boolean;parchment?:boolean;satellite?:boolean;naturalReference?:boolean};
const fraction=(n:number)=>Number(n.toFixed(4));

/** Resolve last-paint ownership per channel before combining them into one
 * registered image. Share the same raster and extents with the editor. */
export function registeredPaint(masks:WorldMask[],crop:Rect,mapW:number,mapH:number,coast:WorldMaskCoast|null,options:Options={}){
 const dx=crop.x1-crop.x0,dy=crop.y1-crop.y0,aspect=dx*mapW/(dy*mapH);
 if(!(dx>0&&dy>0&&mapW>0&&mapH>0&&Number.isFinite(aspect)))throw Error("Invalid mask crop.");
 const longest=options.panels?400:1024;
 const w=Math.max(2,Math.round(longest*Math.min(1,aspect))),h=Math.max(2,Math.round(longest*Math.min(1,1/aspect)));
 const project=([x,y]:Pt):Pt=>[(x-crop.x0)/dx,(y-crop.y0)/dy];
 const tf=rectToAffine(crop);
 const selected=options.selection?plannedLandMask({landmasses:[options.selection.map(project)],lakes:[]},w,h):null;
 const continents=coast?.landmasses?.map(r=>r.map(project))??[];
 const land=coast?plannedLandMask({landmasses:continents,lakes:coast.lakes.map(l=>({...l,pts:l.pts.map(project)}))},w,h):null;
 const continental=coast?plannedLandMask({landmasses:continents,lakes:[]},w,h):null;
 const paintStroke=(pts:Pt[],radius:number,set:(x:number,y:number)=>void,partial?:(x:number,y:number,p:Pt)=>void)=>{
  const reach=partial?radius+Math.SQRT1_2:radius;
  for(let i=1;i<pts.length;i++){
   const a=pts[i-1],b=pts[i],ax=a[0]*w,ay=a[1]*h,bx=b[0]*w,by=b[1]*h,vx=bx-ax,vy=by-ay,den=vx*vx+vy*vy||1;
   const x0=Math.max(0,Math.floor(Math.min(ax,bx)-reach)),x1=Math.min(w-1,Math.ceil(Math.max(ax,bx)+reach));
   const y0=Math.max(0,Math.floor(Math.min(ay,by)-reach)),y1=Math.min(h-1,Math.ceil(Math.max(ay,by)+reach));
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const px=x+.5-ax,py=y+.5-ay,t=Math.max(0,Math.min(1,(px*vx+py*vy)/den));
    const rx=px-t*vx,ry=py-t*vy,d2=rx*rx+ry*ry;
    if(d2<=radius*radius)set(x,y);
    else if(partial&&d2<=reach*reach){
     // Keep a thin brush edge only if it actually enters this pixel.
     const gap=1-radius/Math.sqrt(d2),u=rx*gap,v=ry*gap;
     if(Math.abs(u)<.5&&Math.abs(v)<.5)
      partial(x,y,[crop.x0+dx*(x+.5-u)/w,crop.y0+dy*(y+.5-v)/h]);
    }
   }
  }
 };
 if(land&&coast)for(const r of coast.rivers??[])if(r.width)
  for(const line of clipDetailGeometry(r.pts,"line",tf))paintStroke(line,r.width*mapH*w/(dx*mapW)/2,(x,y)=>{land[y*w+x]=0;});
 const ordered=orderWorldMasks(masks.filter(m=>maskInFrame(m,crop,mapW,mapH)));
 if(ordered.length>1600)throw Error("Too many world mask areas in this crop. Render a smaller area.");
 const channels=new Map<number,Uint16Array>();
 const colors=ordered.map(m=>rgb(worldMaskType(m.meta.type)![3]));
 const naturalColors=options.naturalReference?ordered.map(m=>rgb(satelliteTerrainSwatch(m.meta.type))):null;
 for(let order=0;order<ordered.length;order++){
  const m=ordered[order],type=worldMaskType(m.meta.type)!;
  const group=WORLD_MASK_GROUPS.findIndex(g=>g.id===type[1]);
  const owners=channels.get(group)??new Uint16Array(w*h);
  channels.set(group,owners);
  const surface=worldMaskSurface(m.meta.type);
  const set=(x:number,y:number)=>{
   const j=y*w+x;
   if(selected&&!selected[j]||surface==="land"&&!land?.[j]||surface==="ocean"&&(!continental||continental[j]))return;
   owners[j]=order+1;
  };
  // Sand can touch land between the dry pixel centre and the water. Test
  // both the contact point and destination, including single-tap ellipses.
  // Deltas share this channel and must be able to overpaint the same pixels.
  const partial=m.meta.type==="coastal-sand"||m.meta.type==="delta"?(x:number,y:number,p:Pt)=>{
   const j=y*w+x;
   if(!land?.[j]||owners[j]===order+1||selected&&!selected[j])return;
   if(options.selection&&!pointInPolygon(p,options.selection))return;
   if(maskSurfaceAt(m.meta.type,p,coast,mapW,mapH))set(x,y);
  }:undefined;
  if(m.meta.mode==="area"){
   const mask=plannedLandMask({landmasses:[m.geometry.map(project)],lakes:[]},w,h);
   for(let j=0;j<mask.length;j++)if(mask[j])set(j%w,Math.floor(j/w));
   if(partial)for(const line of clipDetailOutline(m.geometry,true,tf))paintStroke(line,0,set,partial);
  }else{
   // Exclude the halo of strokes whose centrelines are outside the frame.
   const radius=m.meta.width*Math.min(mapW,mapH)*w/(dx*mapW)/2;
   for(const line of clipDetailGeometry(m.geometry,"line",tf))paintStroke(line,partial?radius:Math.max(Math.SQRT1_2,radius),set,partial);
  }
 }
 const width=options.panels?w*2:w,height=options.panels?h*3:h;
 const rgba=new Uint8ClampedArray(width*height*4);
 const stats=ordered.map(()=>({left:w,top:h,right:0,bottom:0,sx:0,sy:0,n:0,dist:Infinity,point:0}));
 const painted=new Uint8Array(w*h);
 // Optional presentation data. Neither this nor the soft guide participates
 // in the ownership, crop checks or signature of the registered paint.
 const paper=options.parchment&&!options.panels&&land
  ?{dry:new Uint8Array(w*h),feather:new Uint8Array(w*h),strength:new Uint8Array(w*h),fine:new Uint8Array(w*h)}
  :null;
 for(let j=0;j<width*height;j++){
  const i=j*4;rgba[i+3]=255;
  if(options.panels)continue;
  const dry=land?.[j]&&(!selected||selected[j]);
  if(paper&&dry)paper.dry[j]=1;
  rgba[i]=dry?188:35;rgba[i+1]=dry?182:85;rgba[i+2]=dry?150:117;
 }
 // Recompose the reference from the same owners as the signed raster.
 // Sand never obliterates the underlying inland biome in the satellite guide.
 const satellite=options.satellite&&!options.panels&&continental&&ordered.some(m=>m.meta.type==="coastal-sand"||worldMaskSurface(m.meta.type)!=="land")
  ? {rgba:rgba.slice(),sand:new Map<string,Pt>()}:null;
 const applied=satellite?new Uint8Array(w*h):null;
 const naturalRgba=naturalColors&&!options.panels?rgba.slice():null;
 const nearest=new Map<string,number>();
 for(const [group,owners] of [...channels].sort(([a],[b])=>a-b)){
  const weights=satellite&&continental?satelliteWeights(owners,ordered,continental,w,h):null;
  for(let j=0;j<owners.length;j++){
   const owner=owners[j]-1;
   if(owner<0)continue;
   const x=j%w,y=Math.floor(j/w),s=stats[owner];
   s.left=Math.min(x,s.left);s.right=Math.max(x,s.right);s.top=Math.min(y,s.top);s.bottom=Math.max(y,s.bottom);
   s.sx+=x;s.sy+=y;s.n++;
   const i=4*(options.panels?(Math.floor(group/2)*h+y)*width+group%2*w+x:j);
   const alpha=options.panels||!painted[j]?1:group===4 ? .85 : .58;
   for(let k=0;k<3;k++)rgba[i+k]=rgba[i+k]*(1-alpha)+colors[owner][k]*alpha;
   if(naturalRgba&&naturalColors&&(!weights||weights[j])){
    const opacity=satellite&&applied?(!applied[j]?1:group===4?.85:.58)*(weights?weights[j]/255:1):alpha;
    for(let k=0;k<3;k++)naturalRgba[i+k]=naturalRgba[i+k]*(1-opacity)+naturalColors[owner][k]*opacity;
   }
   painted[j]=1;
   if(satellite&&applied&&(!weights||weights[j])){
    const opacity=(!applied[j]?1:group===4 ? .85 : .58)*(weights?weights[j]/255:1);
    for(let k=0;k<3;k++)satellite.rgba[i+k]=satellite.rgba[i+k]*(1-opacity)+colors[owner][k]*opacity;
    applied[j]=1;
   }
   if(paper){
    const meta=ordered[owner].meta;
    if(group===4||worldMaskSurface(meta.type)!=="land")paper.dry[j]=0;
    paper.feather[j]=meta.feather;
    paper.strength[j]=meta.strength;
   }
  }
  // Use an owned pixel nearest the visible centroid, even for concave areas.
  for(let j=0;j<owners.length;j++){
   const owner=owners[j]-1;if(owner<0)continue;
   const s=stats[owner],d=(j%w-s.sx/s.n)**2+(Math.floor(j/w)-s.sy/s.n)**2;
   if(d<s.dist){s.dist=d;s.point=j;}
   if(satellite&&weights&&weights[j]&&ordered[owner].meta.type==="coastal-sand"){
    const id=ordered[owner].id;
    if(d<(nearest.get(id)??Infinity)){
     nearest.set(id,d);
     satellite.sand.set(id,[fraction((j%w+.5)/w),fraction((Math.floor(j/w)+.5)/h)]);
    }
   }
   if(paper&&s.n<=4*Math.max(s.right-s.left+1,s.bottom-s.top+1))paper.fine[j]=1;
  }
 }
 const extents=new Map<string,PaintExtent>(),anchors=new Map<string,Pt>();
 let digest=2166136261;
 for(const [index,m] of ordered.entries()){
  const s=stats[index];if(!s.n)continue;
  const at:Pt=[fraction((s.point%w+.5)/w),fraction((Math.floor(s.point/w)+.5)/h)];
  const radius=m.meta.mode==="brush"?m.meta.width*Math.min(mapW,mapH)/2:0;
  const contained=m.geometry.every(([x,y])=>inside([Math.max(0,x-radius/mapW),Math.max(0,y-radius/mapH)],crop)&&inside([Math.min(1,x+radius/mapW),Math.min(1,y+radius/mapH)],crop));
  const info:PaintExtent={at,bounds:[fraction(s.left/w),fraction(s.top/h),fraction((s.right+1)/w),fraction((s.bottom+1)/h)],pixels:s.n,contained};
  extents.set(m.id,info);anchors.set(m.id,at);
  // Detect stale previews only. The server independently re-reads authorised rows.
  for(const char of JSON.stringify([m.id,m.meta,info,m.loreId]))digest=Math.imul(digest^char.charCodeAt(0),16777619);
 }
 if(extents.size)for(let j=0;j<painted.length;j++)if(painted[j])digest=Math.imul(digest^(rgba[4*j]<<16|rgba[4*j+1]<<8|rgba[4*j+2]),16777619);
 return {width,height,rgba,paper,satellite,naturalRgba,extents,anchors,signature:extents.size?digest.toString(36):"empty",visible:ordered.filter(m=>extents.has(m.id))};
}

/** An inland-only mark still participates in edit invalidation but has
 * no registered beach to describe in a satellite image. */
export function guideMasks(paint: ReturnType<typeof registeredPaint>) {
 const satellite=paint.satellite;
 return satellite?paint.visible.filter(m=>m.meta.type!=="coastal-sand"||satellite.sand.has(m.id)):paint.visible;
}
