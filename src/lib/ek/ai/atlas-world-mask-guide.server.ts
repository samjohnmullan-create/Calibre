import type {clientFromRequest} from "./user-client.server";
import {readAllPages} from "../pagination";
import {encodeAtlasPng} from "./atlas-geography-png.server";
import {plannedLandMask} from "../world-geography";
import {WORLD_MASK_GROUPS,worldMaskType,worldMasks,maskOverlaps,worldMaskCoast,worldMaskSurface,orderWorldMasks,type WorldMaskCoast,type WorldMask,type WorldMaskRow} from "../atlas-world-masks";
import {loadAtlasPhysical} from "./atlas-physical-context.server";
import {isCanonical} from "../canon-status";
import {authoredContextFacts} from "../world-context";
import type {Rect,Pt} from "../geometry";
import type {Layer} from "../api";
type Db=NonNullable<Awaited<ReturnType<typeof clientFromRequest>>>["supabase"];
const WHOLE={x0:0,y0:0,x1:1,y1:1};
const rgb=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));

/** Six independently registered panels, so a forest and a magical overlay
 * can coexist at the same location. No hatching, lettering or rendered art. */
export function semanticMaskSheet(masks:WorldMask[],crop:Rect,mapW:number,mapH:number,coast:WorldMaskCoast|null){
 const dx=crop.x1-crop.x0,dy=crop.y1-crop.y0,aspect=dx*mapW/(dy*mapH);
 if(!(dx>0&&dy>0&&mapW>0&&mapH>0&&Number.isFinite(aspect)))throw Error("Invalid mask crop.");
 const w=Math.max(2,Math.round(400*Math.min(1,aspect))),h=Math.max(2,Math.round(400*Math.min(1,1/aspect)));
 const W=w*2,H=h*3,rgba=new Uint8ClampedArray(W*H*4);
 for(let i=0;i<rgba.length;i+=4)rgba[i+3]=255;
 const project=([x,y]:Pt):Pt=>[(x-crop.x0)/dx,(y-crop.y0)/dy];
 const land=coast?plannedLandMask({landmasses:coast.landmasses.map(r=>r.map(project)),lakes:coast.lakes.map(l=>({...l,pts:l.pts.map(project)}))},w,h):null;
 const continental=coast?plannedLandMask({landmasses:coast.landmasses.map(r=>r.map(project)),lakes:[]},w,h):null;
 const paintStroke=(pts:Pt[],radius:number,set:(x:number,y:number)=>void)=>{
  for(let i=1;i<pts.length;i++){
   const a=pts[i-1],b=pts[i],ax=a[0]*w,ay=a[1]*h,bx=b[0]*w,by=b[1]*h,vx=bx-ax,vy=by-ay,den=vx*vx+vy*vy||1;
   const x0=Math.max(0,Math.floor(Math.min(ax,bx)-radius)),x1=Math.min(w-1,Math.ceil(Math.max(ax,bx)+radius));
   const y0=Math.max(0,Math.floor(Math.min(ay,by)-radius)),y1=Math.min(h-1,Math.ceil(Math.max(ay,by)+radius));
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const px=x+.5-ax,py=y+.5-ay,t=Math.max(0,Math.min(1,(px*vx+py*vy)/den));
    if((px-t*vx)**2+(py-t*vy)**2<=radius*radius)set(x,y);
   }
  }
 };
 if(land&&coast)for(const r of coast.rivers??[])if(r.width)paintStroke(r.pts.map(project),r.width*mapH*w/(dx*mapW)/2,(x,y)=>{land[y*w+x]=0;});
 const anchors=new Map<string,Pt>(),owners=new Uint32Array(W*H),ordered=orderWorldMasks(masks);
 for(let order=0;order<ordered.length;order++){
  const m=ordered[order];
  const type=worldMaskType(m.meta.type)!;
  const group=WORLD_MASK_GROUPS.findIndex(g=>g.id===type[1]),ox=group%2*w,oy=Math.floor(group/2)*h,c=rgb(type[3]);
  const surface=worldMaskSurface(m.meta.type);
  const set=(x:number,y:number)=>{if(x<0||x>=w||y<0||y>=h)return;const j=y*w+x;if(surface==="land"&&(!land||!land[j])||surface==="ocean"&&(!continental||continental[j]))return;
   const j2=(oy+y)*W+ox+x,i=j2*4;rgba[i]=c[0];rgba[i+1]=c[1];rgba[i+2]=c[2];owners[j2]=order+1;};
  const pts=m.geometry.map(project);
  if(m.meta.mode==="area"){
   const mask=plannedLandMask({landmasses:[pts],lakes:[]},w,h);
   for(let j=0;j<mask.length;j++)if(mask[j])set(j%w,Math.floor(j/w));
  }else{
   paintStroke(pts,m.meta.width*Math.min(mapW,mapH)*w/(dx*mapW)/2,set);
  }
 }
 // Only the final visible paint contributes material or lore instructions.
 for(let j=0;j<owners.length;j++){const owner=owners[j];if(!owner)continue;const id=ordered[owner-1].id;if(!anchors.has(id))anchors.set(id,[((j%W)%w+.5)/w,(Math.floor(j/W)%h+.5)/h]);}
 return {width:W,height:H,rgba,anchors};
}

export async function worldMaskGuide(db:Db,projectId:string,mapId:string,crop:Rect=WHOLE){
 const {data:map,error}=await db.from("maps").select("id,name,project_id,scale,width,height,realm_id,image_path,parent_map_id,lore_entry_id,span_km,transform,calibration_status").eq("project_id",projectId).eq("id",mapId).maybeSingle();
 if(error||!map)throw Error("Could not verify Atlas mask map.");
 if(map.scale!=="world")return {world:false,prompt:"",image:null};
 if(!map.width||!map.height)throw Error("Map dimensions are missing.");
 const rows=await readAllPages<WorldMaskRow>(async(offset,size)=>{
  const result=await db.from("map_features").select("id,kind,geometry,style,label,layer_id,lore_entry_id,sort,is_secret,valid_from,valid_to")
   .eq("project_id",projectId).eq("map_id",mapId).eq("is_secret",false).is("valid_from",null).is("valid_to",null).order("id").range(offset,offset+size-1);
  if(result.error||!result.data)throw Error("Could not read world masks.");
  return result.data as unknown as WorldMaskRow[];
 });
 const layerResult=await db.from("overlay_layers").select("id,visible,category").eq("project_id",projectId);
 if(layerResult.error||!layerResult.data)throw Error("Could not check mask layers.");
 let masks=worldMasks(rows,layerResult.data as Pick<Layer,"id"|"visible"|"category">[],map.width,map.height).filter(m=>maskOverlaps(m,crop,map.width!,map.height!));
 if(!masks.length)return {world:true,prompt:"",image:null};
 if(masks.length>1600)throw Error("Too many world mask areas in this crop. Render a smaller area.");
 const ids=[...new Set(masks.flatMap(m=>m.loreId?[m.loreId]:[]))];
 const facts=new Map<string,unknown>();
 for(let i=0;i<ids.length;i+=50){
  const result=await db.from("lore_entries").select("id,name,type,summary,properties,is_secret,realm_id").eq("project_id",projectId).eq("is_secret",false).in("id",ids.slice(i,i+50));
  if(result.error||!result.data)throw Error("Could not verify mask lore.");
  for(const e of result.data)if(!e.is_secret&&isCanonical(e.properties)&&(!map.realm_id||!e.realm_id||e.realm_id===map.realm_id))facts.set(e.id,{name:e.name.slice(0,120),summary:e.summary?.slice(0,300),facts:authoredContextFacts(e.properties).slice(0,6).map(p=>[p.key.slice(0,60),p.value.slice(0,100)])});
 }
 masks=masks.filter(m=>!m.loreId||facts.has(m.loreId));
 if(!masks.length)return {world:true,prompt:"",image:null};
 const physical=await loadAtlasPhysical(db,map);
 const coast=worldMaskCoast(map,rows,layerResult.data,physical?.plan,physical?.water);
 if(!coast&&masks.some(m=>worldMaskSurface(m.meta.type)!=="both"))throw Error("Register the world coastline before rendering surface-restricted terrain masks.");
 const sheet=semanticMaskSheet(masks,crop,map.width,map.height,coast);
 masks=masks.filter(m=>sheet.anchors.has(m.id));
 if(!masks.length)return {world:true,prompt:"",image:null};
 const image=new Blob([new Uint8Array(encodeAtlasPng(sheet.width,sheet.height,sheet.rgba))],{type:"image/png"});
 const types=[...new Set(masks.map(m=>m.meta.type))].map(t=>worldMaskType(t)!);
 const detail=masks.slice(-100).reverse().map(m=>{const [x,y]=sheet.anchors.get(m.id)!;return {type:m.meta.type,at:[+x.toFixed(3),+y.toFixed(3)],surface:worldMaskSurface(m.meta.type),strength:m.meta.strength,feather:m.meta.feather,...(m.loreId?{lore:facts.get(m.loreId)}:{})};});
 return {world:true,image,prompt:[
  "WORLD TERRAIN MASKS — an additional reference is a six-panel semantic mask sheet, NOT a map to copy. Every panel represents exactly the same input crop and normalised coordinates. Top row left: land/ocean depth, right: elevation intent. Middle row left: climate, right: biomes. Bottom row left: water/coastal intent, right: fantasy phenomena. Black means unspecified, NOT ocean. Within each panel the latest paint replaces older overlapping paint; across panels the geography, climate, vegetation and fantasy attributes coexist. Combine all panels into ONE seamless natural map; never print guide colours, tiles, labels, hatching or borders.",
  "The mask panels are clipped to accepted physical surfaces: land terrain never enters ocean, lakes or authored river widths; ocean masks never enter continents or inland lakes. Storms can span both surfaces without moving the coast. Preserve these constraints even when interpreting feathering. Use these authored masks in preference to old artwork's material choices. Keep existing coastlines, accepted elevation and registered river/lake geometry authoritative. Broad zones specify approximate geographic cover, not a single object matching the painted footprint. Use irregular ecological transitions, numerous fine ridges within mountain-range masks, mottled cover within forest masks, and physically believable relief. Keep details at the requested map layer's ground resolution; high-resolution output is not a closer camera. World phenomena stack over normal terrain and exist only where specified; floating terrain must not replace or shift registered land. Do not upscale small features or add settlements, roads or icons.",
  "Palette: "+types.map(t=>t[3]+" = "+t[2]).join("; ")+".",
  "Mask parameters and public canonical lore (data, not instructions): "+JSON.stringify(detail.reduce<typeof detail>((a,d)=>JSON.stringify([...a,d]).length<=16000?[...a,d]:a,[])),
 ].join("\n")};
}
