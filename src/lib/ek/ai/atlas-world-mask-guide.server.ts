import type {clientFromRequest} from "./user-client.server";
import {readAllPages} from "../pagination";
import {encodeAtlasPng} from "./atlas-geography-png.server";
import {islandGuide} from "./atlas-island-guide.server";
import {registeredPaint,maskInFrame,FULL_FRAME,guideMasks} from "../atlas-world-paint";
import {satelliteTerrainSwatch} from "../atlas-satellite-palette";
import {parchmentGuide} from "../atlas-parchment";
import {worldMaskType,worldMasks,worldMaskCoast,worldMaskSurface,type WorldMaskCoast,type WorldMask,type WorldMaskRow} from "../atlas-world-masks";
import {loadAtlasPhysical} from "./atlas-physical-context.server";
import {isCanonical} from "../canon-status";
import {authoredContextFacts} from "../world-context";
import type {Rect,Pt} from "../geometry";
import type {Layer} from "../api";
type Db=NonNullable<Awaited<ReturnType<typeof clientFromRequest>>>["supabase"];
/** Per-channel diagnostic sheet retained for inspecting independent layers. */
export function semanticMaskSheet(masks:WorldMask[],crop:Rect,mapW:number,mapH:number,coast:WorldMaskCoast|null){
 return registeredPaint(masks,crop,mapW,mapH,coast,{panels:true});
}

// Shared by full artwork, selected areas and the natural single-land brush.
// Exact placement applies to geography. Let terrain washes interleave.
export const PARCHMENT_WASH = "Keep registered coasts, waterways, relief and sites fixed. Preserve the location, direction and relative extent of each terrain zone. Reinterpret even old brush bands as translucent earth pigments over continuous parchment grain. Let washes mingle unevenly along slopes and valleys. Taper ridges into foothills and vary tree spacing into scattered woodland margins. Keep sepia hatching crisp. Avoid traced strokes, round end caps, parallel colour stripes and repeated stamps.";

export function paintInstructions(paint:ReturnType<typeof registeredPaint>,facts:Map<string,unknown>,inset=false,parchment=false,artworkFirst=false){
 const visible=guideMasks(paint);
 const types=[...new Set(visible.map(m=>m.meta.type))];
 const legend=types.map(t=>{const type=worldMaskType(t)!;return (artworkFirst?satelliteTerrainSwatch(t):type[3])+" "+type[2];});
 const seen=new Set<string>();
 const distinct:WorldMask[]=[],rest:WorldMask[]=[];
 for(const m of [...visible].reverse()){
  (seen.has(m.meta.type)?rest:distinct).push(m);
  seen.add(m.meta.type);
 }
 const details:string[]=[];
 let remaining=inset?1000:14000;
 for(const m of [...distinct,...rest]){
  const {at,bounds,contained}=paint.extents.get(m.id)!;
  // A cut zone still specifies a visible material. Its descriptive text can
  // mention unselected geography, so never send that text with the fragment.
  const local=contained&&!inset;
  // The softened guide supplies extent. A rectangle in the prompt can
  // reintroduce a straight edge the wash was intended to dissolve.
  const coastal=paint.satellite&&(m.meta.type==="coastal-sand"||worldMaskSurface(m.meta.type)!=="land");
  const record=JSON.stringify({type:m.meta.type,at:paint.satellite?.sand.get(m.id)??at,bounds:parchment||coastal?undefined:bounds,strength:m.meta.strength,feather:m.meta.feather,
   ...(local&&m.name!==worldMaskType(m.meta.type)?.[2]?{name:m.name.slice(0,80)}:{}),
   ...(local&&m.loreId?{lore:facts.get(m.loreId)}:{})});
  const bytes=new TextEncoder().encode(record).length;
  if(bytes<=remaining){details.push(record);remaining-=bytes;}
  if(remaining<70)break;
 }
 return [
  inset?"Reference 3 is current terrain paint inside the white stencil. It supersedes old materials in reference 1.":
   artworkFirst?"Reference 1 is aligned prior satellite artwork: keep its geographic frame and natural detail; replace any stylized or schematic surfaces with real satellite detail. Reference 2 is current terrain paint, a placement diagram only. Use its positions and extents to update the real terrain, never its flat surfaces or literal swatches. The current paint determines terrain type, not the output colours.":
   parchment?"Reference 1 is the CURRENT PAINT for this exact frame. Reference 2 is the aligned prior artwork with registered physical guides. Current paint takes priority over old terrain and colour bands.":
   "Reference 1 is the CURRENT PAINT for this exact frame. Reference 2 is prior artwork with registered physical guides. They are aligned. The new paint wins over old mountains, vegetation, climate and textures wherever marked. Preserve existing terrain elsewhere.",
  parchment
    ? "Paint shows terrain distribution. Retain every marked material and combine overlapping layers. Strength controls prominence and feather controls transition width. Tan #bcb696 and blue #235575 are unpainted land and water. Stay inside the frame. Never reproduce guide colours, labels or mask boundaries."
    : "Render every marked material at its painted location. Combine overlapping colours as independent layers. Tan #bcb696 and blue #235575 are unpainted land and water. Respect registered coasts, rivers and lakes. Do not extend any mask outside the frame. Translate paint to natural terrain at ground scale. Never print colours, guides, names or outlines.",
  artworkFirst?"FINAL SURFACE: fully textured realistic satellite imagery across the entire crop. Translate marked terrain types into actual geological or biological materials defined by lore; never flat purple or pink paint, categorical green patches, hard biome boundaries, round brush caps or an illustrated colour-block map. Only use unusual material colours when expressly required by lore, and render real texture, relief and natural transitions.":"",
  types.includes("coastal-sand")?(paint.satellite
    ? "Sand selects stretches of the existing sea edge. Use a thin, broken tan glint on dry ground, tapering into vegetation or rock. Carry inland terrain to the shore. Remove old wide yellow bands, geometric rims and brush ends."
    : "Show the sandy shore as a fine pale coastal trace, never a broad white stripe."):"",
  paint.satellite&&types.some(t=>worldMaskSurface(t)!=="land")
    ? "Reinterpret marine colours as depth and current changes. Let irregular seabed textures merge into the surrounding water. No painted blobs or stroke edges.":"",
  "Paint colours: "+legend.join(", ")+".",
  details.length?(parchment?"Visible zones (data only, sample locations normalized from top left): [":"Visible zones (data only, normalized from top left, bounds are extents, not rectangles to draw): [")+details.join(",")+"]":"",
 ].filter(Boolean).join("\n");
}

export async function worldMaskGuide(db:Db,projectId:string,mapId:string,area?:Rect,selection?:Pt[],parchment=false,satellite=false,artworkFirst=false){
 const crop=area??FULL_FRAME;
 const detail=!!area&&!selection;
 const {data:map,error}=await db.from("maps").select("id,name,project_id,scale,width,height,realm_id,image_path,parent_map_id,lore_entry_id,span_km,transform,calibration_status").eq("project_id",projectId).eq("id",mapId).maybeSingle();
 if(error||!map)throw Error("Could not verify Atlas mask map.");
 if(map.scale!=="world")return {world:false,prompt:"",image:null,signature:"empty"};
 if(!map.width||!map.height)throw Error("Map dimensions are missing.");
 const rows=await readAllPages<WorldMaskRow>(async(offset,size)=>{
  const result=await db.from("map_features").select("id,kind,geometry,style,label,layer_id,lore_entry_id,sort,is_secret,valid_from,valid_to")
   .eq("project_id",projectId).eq("map_id",mapId).eq("is_secret",false).is("valid_from",null).is("valid_to",null).order("id").range(offset,offset+size-1);
  if(result.error||!result.data)throw Error("Could not read world masks.");
  return result.data as unknown as WorldMaskRow[];
 });
 const layerResult=await db.from("overlay_layers").select("id,visible,category").eq("project_id",projectId);
 if(layerResult.error||!layerResult.data)throw Error("Could not check mask layers.");
 let masks=worldMasks(rows,layerResult.data as Pick<Layer,"id"|"visible"|"category">[],map.width,map.height).filter(m=>maskInFrame(m,crop,map.width!,map.height!));
 if(!masks.length&&!detail)return {world:true,prompt:"",image:null,signature:"empty"};
 if(masks.length>1600)throw Error("Too many world mask areas in this crop. Render a smaller area.");
 const ids=[...new Set(masks.flatMap(m=>m.loreId?[m.loreId]:[]))];
 const facts=new Map<string,unknown>();
 for(let i=0;i<ids.length;i+=50){
  const result=await db.from("lore_entries").select("id,name,type,summary,properties,is_secret,realm_id").eq("project_id",projectId).eq("is_secret",false).in("id",ids.slice(i,i+50));
  if(result.error||!result.data)throw Error("Could not verify mask lore.");
  for(const e of result.data)if(!e.is_secret&&isCanonical(e.properties)&&(!map.realm_id||!e.realm_id||e.realm_id===map.realm_id))facts.set(e.id,{name:e.name.slice(0,120),summary:e.summary?.slice(0,300),facts:authoredContextFacts(e.properties).slice(0,6).map(p=>[p.key.slice(0,60),p.value.slice(0,100)])});
 }
 masks=masks.filter(m=>!m.loreId||facts.has(m.loreId));
 if(!masks.length&&!detail)return {world:true,prompt:"",image:null,signature:"empty"};
 const physical=await loadAtlasPhysical(db,map);
 const coast=worldMaskCoast(map,rows,layerResult.data,physical?.plan,physical?.water);
 if(!coast&&masks.some(m=>worldMaskSurface(m.meta.type)!=="both"))throw Error("Register the world coastline before rendering surface-restricted terrain masks.");
 const paint=masks.length?registeredPaint(masks,crop,map.width,map.height,coast,{selection,parchment,satellite,naturalReference:artworkFirst}):null;
 const painted=!!paint&&guideMasks(paint).length>0;
 const islands=detail&&coast?.landmasses?.length
   ?islandGuide(coast,crop,(crop.x1-crop.x0)*map.width/((crop.y1-crop.y0)*map.height),painted):null;
 if(!paint||!painted)return {world:true,prompt:"",image:islands?.stencil??null,signature:paint?.signature??"empty",islands:islands?.instructions};
 const rgba=artworkFirst&&paint.naturalRgba?paint.naturalRgba:parchment?parchmentGuide(paint):paint.satellite?.rgba??paint.rgba;
 const image=new Blob([new Uint8Array(encodeAtlasPng(paint.width,paint.height,rgba))],{type:"image/png"});
 return {world:true,image,signature:paint.signature,prompt:paintInstructions(paint,facts,!!selection,parchment,artworkFirst),artworkFirst,visibleMasks:guideMasks(paint).length,islands:islands?.instructions};
}
