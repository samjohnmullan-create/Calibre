import {createHash} from "node:crypto";
import {z} from "zod";
import {defineAppTool,openOwnedWorld} from "../access";
import {fail,reply,READ,worldIdArg,type Db} from "../common";
import {recordId,expectedVersion,checkVersion,EDIT,year} from "../world-write";
import {documentChunk} from "./owner-workspace";
import {fitTransform,coverageFromAffine,invertAffine,type Anchor,type Pt,type Rect} from "@/lib/ek/geometry";
import {mapIntegrity} from "@/lib/ek/atlas-integrity";
import {descendants,mapChain} from "@/lib/ek/maps";
import {spanOf,TRAVEL} from "@/lib/ek/distance";
import {cleanLatitudes,climatePath} from "@/lib/ek/climate";
import {ancestorLatitude} from "@/lib/ek/atlas-latitude";
import {elevationPath,matchesMapArtwork,type ElevationModel} from "@/lib/ek/elevation";
import {worldPlanPath,worldPlanInputSchema} from "@/lib/ek/world-plan";
import {hydrologyPath,hydrologySchema} from "@/lib/ek/hydrology";
import {addTerrainFeature,updateTerrainFeature,removeTerrainFeature,terrainFeature,manualTerrainDraft,terrainDraftWarnings} from "@/lib/ek/terrain-edit";
import {crossMapNetwork,crossMapJourney,MAX_NETWORK_MAPS} from "@/lib/ek/atlas-network";
import {isWorldArtworkPath} from "@/lib/ek/artwork-reference";
import type {MapRow,Feature,LoreEntry,Layer} from "@/lib/ek/api";
import type {Database} from "@/integrations/supabase/types";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const scope={project_id:worldIdArg,map_id:recordId};
const target={...scope,expected_updated_at:expectedVersion};
type Target={project_id:string;map_id:string;expected_updated_at:string};
const pagination={char_offset:z.number().int().min(0).default(0),max_chars:z.number().int().min(500).max(24000).default(12000)};
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const coordinate=z.number().finite().min(0).max(1);
const point=z.tuple([coordinate,coordinate]);
const rect=z.object({x0:coordinate,y0:coordinate,x1:coordinate,y1:coordinate}).strict().refine(r=>r.x1>r.x0&&r.y1>r.y0,"Placement must have positive width and height.");
const anchorSchema=z.object({child:point,parent:point}).strict();
const anchorList=z.array(anchorSchema).max(100);
type AnchorRow=Database["public"]["Tables"]["map_anchors"]["Row"];
type GeoKind="latitudes"|"elevation"|"world_plan"|"hydrology";
async function mapRecord(db:Db,projectId:string,mapId:string):Promise<MapRow>{
 const r=await db.from("maps").select("*").eq("project_id",projectId).eq("id",mapId).maybeSingle();
 if(r.error||!r.data)fail("Map not found in your world.");return r.data;
}
async function mapsInWorld(db:Db,projectId:string){
 const rows:MapRow[]=[];
 for(let i=0;i<=2000;i+=500){
  const r=await db.from("maps").select("*").eq("project_id",projectId).order("id").range(i,i+499);
  if(r.error||!r.data)fail("Could not load map hierarchy.");rows.push(...r.data);
  if(rows.length>2000)fail("Map hierarchy exceeds the MCP review limit.");
  if(r.data.length<500)return rows;
 }
 return fail("Map hierarchy exceeds the MCP review limit.");
}
async function anchorsFor(db:Db,projectId:string,mapId:string){
 const r=await db.from("map_anchors").select("*").eq("project_id",projectId).eq("map_id",mapId).order("id").limit(101);
 if(r.error||!r.data)fail("Could not inspect saved calibration anchors.");
 if(r.data.length>100)fail("Map has more than 100 anchors. Review calibration in Atlas.");
 return r.data;
}
function anchorCoordinates(rows:AnchorRow[]):Anchor[]{return anchorList.parse(rows.map(a=>({child:[a.child_x,a.child_y],parent:[a.parent_x,a.parent_y]})));}
function mapSummary(m:MapRow){return {id:m.id,name:m.name,parent_map_id:m.parent_map_id,realm_id:m.realm_id,scale:m.scale,span_km:m.span_km,width:m.width,height:m.height,has_artwork:!!m.image_path,calibration_status:m.calibration_status,calibration_error:m.calibration_error,coverage:m.coverage,transform:m.transform,updated_at:m.updated_at};}
export const inspectAtlas=defineAppTool({
 name:"inspect_owned_atlas_setup",title:"Inspect map hierarchy and calibration",description:"Owner administrator only. Read the exact map's placement, calibration anchors, ancestor chain, direct children and integrity issues. Reports inherited distance scale without changing maps or exposing private storage paths.",
 enabled,annotations:READ,inputSchema:scope,
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),maps=await mapsInWorld(db,args.project_id),m=maps.find(v=>v.id===args.map_id);
  if(!m)fail("Map not found in your world.");
  const anchors=await anchorsFor(db,args.project_id,args.map_id),chain=mapChain(maps,m.id),related=new Set([...chain.map(x=>x.id),...maps.filter(x=>x.parent_map_id===m.id).map(x=>x.id)]);
  return reply({map:mapSummary(m),ancestors:chain.slice(0,-1).map(mapSummary),children:maps.filter(v=>v.parent_map_id===m.id).map(mapSummary),anchors:anchors.map(a=>({id:a.id,label:a.label,child:[a.child_x,a.child_y],parent:[a.parent_x,a.parent_y]})),effective_span_km:spanOf(m.id,maps.map(x=>({...x,coverage:Array.isArray(x.coverage)&&x.coverage.every(p=>point.safeParse(p).success)?x.coverage:null}))),issues:mapIntegrity(maps).filter(i=>related.has(i.mapId))});
 }
});
type CalibrationInput=Target&{parent_map_id:string|null;placement?:Rect;proposed_anchors?:Anchor[]};
export function calculateCalibration(anchors:Anchor[],placement:Rect|undefined,child:{width:number|null;height:number|null},parent:{width:number|null;height:number|null}){
 if(!child.width||!child.height||!parent.width||!parent.height)fail("Both maps require recorded artwork dimensions before calibration.");
 const distinct=(points:Pt[])=>new Set(points.map(p=>p.join(","))).size===points.length;
 if(!distinct(anchors.map(a=>a.child))||!distinct(anchors.map(a=>a.parent)))fail("Choose distinct child and parent anchor points.");
 const fit=fitTransform({anchors,coverage:placement,childSize:{w:child.width,h:child.height},parentSize:{w:parent.width,h:parent.height}});
 if(!fit.matrix||!fit.matrix.every(Number.isFinite)||!invertAffine(fit.matrix))fail("Calibration is singular or insufficient. Choose a nondegenerate placement or anchors.");
 const footprint=coverageFromAffine(fit.matrix);
 if(footprint.some(p=>p.some(v=>!Number.isFinite(v)||v<-.000001||v>1.000001)))fail("The calibrated footprint extends outside the parent artwork.");
 return {matrix:fit.matrix,coverage:footprint,status:fit.status,error:fit.error};
}
async function reviewCalibration(db:Db,args:CalibrationInput){
 const maps=await mapsInWorld(db,args.project_id),m=maps.find(v=>v.id===args.map_id);
 if(!m)fail("Map not found in your world.");checkVersion(m.updated_at,args.expected_updated_at);
 const stored=await anchorsFor(db,args.project_id,m.id),anchors=args.proposed_anchors??anchorCoordinates(stored);
 let result:{matrix:number[]|null;coverage:Pt[]|null;status:string;error:number|null}={matrix:null,coverage:null,status:"uncalibrated",error:null};
 const parent=args.parent_map_id?maps.find(v=>v.id===args.parent_map_id):undefined;
 if(args.parent_map_id&&!parent)fail("Parent map must belong to this world.");
 if(parent){
  if(descendants(maps,m.id).has(parent.id))fail("A map cannot be nested under itself or a descendant.");
  const chain=mapChain(maps,parent.id);
  if(chain[0]?.parent_map_id)fail("Parent map hierarchy is incomplete or circular.");
  if(m.realm_id&&chain.some(v=>v.realm_id&&v.realm_id!==m.realm_id))fail("Child and parent belong to different realms.");
  if(!m.image_path||!parent.image_path)fail("Save artwork for both maps before calibration.");
  result=calculateCalibration(anchors,args.placement,m,parent);
 }else if(anchors.length||args.placement)fail("A root map cannot use child-to-parent anchors or coverage.");
 const changesParent=m.parent_map_id!==args.parent_map_id;
 const canApply=args.proposed_anchors===undefined&&(!changesParent||!stored.length);
 const nested=descendants(maps,m.id),affected=maps.filter(v=>nested.has(v.id)&&v.id!==m.id).map(v=>v.id);
 const binding=hash([args.project_id,m.id,m.updated_at,args.parent_map_id,stored.map(a=>[a.id,a.child_x,a.child_y,a.parent_x,a.parent_y,a.label]),args.proposed_anchors??null,args.placement??null,parent?mapChain(maps,parent.id).map(v=>[v.id,v.updated_at,v.image_path]):[],result,affected]);
 return {map:m,parent,result,anchors,stored,canApply,affected,binding};
}
const calibration={...target,parent_map_id:recordId.nullable(),placement:rect.optional(),proposed_anchors:anchorList.optional()};
export const previewCalibration=defineAppTool({
 name:"preview_atlas_calibration",title:"Review map calibration and nesting",description:"Owner administrator only. Fit the existing Atlas affine calibration from saved anchors or a proposed landmark set, optionally using a normalized parent rectangle. Reject circular or foreign hierarchies and invalid footprints. Proposed replacement anchors are preview-only until an atomic save workflow exists.",
 enabled,annotations:READ,inputSchema:calibration,
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),r=await reviewCalibration(db,args);
  return reply({map_id:r.map.id,parent_map_id:args.parent_map_id,expected_updated_at:r.map.updated_at,calibration:r.result,anchors:r.anchors,affected_descendants:r.affected,review_digest:r.binding,can_apply:r.canApply,note:r.canApply?"Review the footprint against the parent artwork before applying.":"Replacing saved anchor rows or reparenting a map with old anchors requires the Atlas calibration editor."});
 }
});
export const applyCalibration=defineAppTool({
 name:"apply_reviewed_atlas_calibration",title:"Save a reviewed map placement or recalibration",description:"Owner administrator only. Apply an exact reviewed placement using the current saved anchors (or a rectangle when no anchors exist), with version and review digest. Reparenting a map with saved anchors is not permitted by this tool. Does not change anchor rows, terrain, artwork, lore links or descendant records.",
 enabled,annotations:EDIT,inputSchema:{...target,parent_map_id:recordId.nullable(),placement:rect.optional(),review_digest:digest,approval:z.literal("apply_reviewed_map_calibration"),reviewed_artwork:z.literal(true)},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id);
  if(args.approval!=="apply_reviewed_map_calibration"||args.reviewed_artwork!==true)fail("Explicit approval and visual review of the parent and child artwork are required.");
  const r=await reviewCalibration(db,args);
  if(!r.canApply)fail("Existing anchors must be replaced together in the Atlas calibration editor.");
  if(r.binding!==args.review_digest)fail("Map placement, hierarchy or anchors changed. Prepare a new preview.");
  const patch={parent_map_id:args.parent_map_id,transform:r.result.matrix,coverage:r.result.coverage,calibration_status:r.result.status,calibration_error:r.result.error};
  const saved=await db.from("maps").update(patch).eq("project_id",args.project_id).eq("id",args.map_id).eq("updated_at",args.expected_updated_at).select("id,name,updated_at,calibration_status,calibration_error").maybeSingle();
  if(saved.error||!saved.data)fail("Map changed or calibration could not be saved.");
  return reply({map:saved.data,affected_descendants:r.affected});
 }
});
const MAX_DOC_BYTES=512*1024;
function geoPath(kind:GeoKind,projectId:string,mapId:string){return ({latitudes:climatePath,elevation:elevationPath,world_plan:worldPlanPath,hydrology:hydrologyPath})[kind](projectId,mapId);}
async function readGeo(db:Db,projectId:string,mapId:string,kind:GeoKind){
 const path=geoPath(kind,projectId,mapId),cut=path.lastIndexOf("/"),name=path.slice(cut+1),bucket=db.storage.from("project-files");
 const listed=await bucket.list(path.slice(0,cut),{search:name,limit:100});
 if(listed.error||!listed.data)fail("Could not verify saved map geography.");
 const file=listed.data.find(f=>f.name===name);
 if(!file&&listed.data.length<100)return {path,raw:null,digest:null};
 if(file&&Number(file.metadata?.size??0)>MAX_DOC_BYTES)fail("Saved geography exceeds the MCP document limit.");
 const loaded=await bucket.download(path);
 if(loaded.error||!loaded.data||loaded.data.size>MAX_DOC_BYTES)fail("Could not read saved map geography within the document limit.");
 const rawText=await loaded.data.text();
 let raw:unknown;
 try{raw=JSON.parse(rawText);}catch{fail("Saved geography contains invalid JSON. The original has been retained.");}
 if(raw===null)fail("Saved geography is invalid.");
 return {path,raw,digest:hash(rawText)};
}
const latitudeSchema=z.object({version:z.literal(1),north:z.number().finite().min(-90).max(90),south:z.number().finite().min(-90).max(90),wind:z.enum(["auto","west","east"]).optional()}).strict().refine(v=>v.north>v.south,"North latitude must exceed south latitude.");
const geoSchema=z.object({version:z.literal(1),sourceImagePath:z.string().optional(),lowlandM:z.number().finite().min(0).max(2000),peaks:z.array(z.object({x:coordinate,y:coordinate,m:z.number().finite().min(0).max(9000),r:z.number().finite().min(.005).max(.5),name:z.string().max(60)}).strict()).max(80),ridges:z.array(z.object({pts:z.array(point).min(2).max(40),m:z.number().finite().min(0).max(9000),w:z.number().finite().min(.005).max(.3)}).strict()).max(40),plateaus:z.array(z.object({pts:z.array(point).min(3).max(40),m:z.number().finite().min(0).max(6000)}).strict()).max(30),notes:z.string().max(500)}).strict();
function parseGeography(kind:GeoKind,raw:unknown){
 if(kind==="latitudes")return latitudeSchema.parse(raw);
 if(kind==="elevation")return geoSchema.parse(raw);
 if(kind==="hydrology")return hydrologySchema.strict().parse(raw);
 return worldPlanInputSchema.parse(raw);
}
function geographySourceCurrent(kind:GeoKind,parsed:ReturnType<typeof parseGeography>,m:MapRow){
 if(kind==="latitudes")return null;
 if(!matchesMapArtwork(parsed as {sourceImagePath?:string},m.image_path))return false;
 if(kind==="world_plan"){
  const plan=worldPlanInputSchema.parse(parsed);
  return !plan.elevation.sourceImagePath||plan.elevation.sourceImagePath===m.image_path;
 }
 return true;
}
function withoutPaths(value:unknown):unknown{
 if(Array.isArray(value))return value.map(withoutPaths);
 if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).filter(([k])=>k!=="sourceImagePath").map(([k,v])=>[k,withoutPaths(v)]));
 return value;
}
export const readGeography=defineAppTool({
 name:"read_owned_atlas_geography",title:"Read recorded climate, elevation, water and world plan",description:"Owner administrator only. Read one fixed Atlas geography document with bounded JSON paging, its current file digest, and whether terrain belongs to the current map artwork. Missing data is reported as missing; invalid or stale data is never fabricated or automatically replaced. For latitude, inspect inherited bands separately from saved author settings.",
 enabled,annotations:READ,inputSchema:{...scope,kind:z.enum(["latitudes","elevation","world_plan","hydrology"]),...pagination},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),m=await mapRecord(db,args.project_id,args.map_id),r=await readGeo(db,args.project_id,args.map_id,args.kind);
  const parsed=r.raw===null?null:parseGeography(args.kind,r.raw);
  let inherited=null;
  if(args.kind==="latitudes"&&!parsed){
   const maps=await mapsInWorld(db,args.project_id);
   inherited=await ancestorLatitude(m,maps,async parent=>{
    const lat=await readGeo(db,args.project_id,parent.id,"latitudes");if(lat.raw!==null)return latitudeSchema.parse(lat.raw);
    const saved=await readGeo(db,args.project_id,parent.id,"world_plan");if(saved.raw===null)return null;
    const plan=worldPlanInputSchema.parse(saved.raw);
    return geographySourceCurrent("world_plan",plan,parent)?plan.latitudes:null;
   });
  }
  return reply({map_id:m.id,updated_at:m.updated_at,kind:args.kind,file_digest:r.digest,source_current:parsed===null?null:geographySourceCurrent(args.kind,parsed,m),inherited_latitude:inherited,...documentChunk(withoutPaths(parsed),args.char_offset,args.max_chars)});
 }
});
async function writeGeo(db:Db,args:Target,kind:GeoKind,expected:string|null,value:unknown,source:string|null){
 const map=await mapRecord(db,args.project_id,args.map_id);checkVersion(map.updated_at,args.expected_updated_at);
 if(map.image_path!==source)fail("Map artwork changed. Review again.");
 const current=await readGeo(db,args.project_id,args.map_id,kind);
 if(current.digest!==expected)fail("Saved geography changed. Read it again.");
 const serialized=JSON.stringify(value);
 if(Buffer.byteLength(serialized)>MAX_DOC_BYTES)fail("Geography document exceeds the save limit.");
 const result=await db.storage.from("project-files").upload(current.path,new Blob([serialized],{type:"application/json"}),{upsert:expected!==null,contentType:"application/json"});
 if(result.error)fail("Geography could not be saved. Read the current record before retrying.");
 const confirmed=await readGeo(db,args.project_id,args.map_id,kind);
 if(confirmed.digest!==hash(serialized))fail("Could not confirm saved geography. Reload in Atlas.");
 return {file_digest:confirmed.digest};
}
export const setLatitudes=defineAppTool({
 name:"set_atlas_latitude_band",title:"Edit author-recorded map latitude and prevailing wind",description:"Owner administrator only. Save the exact latitude band and optional wind direction using the map's current version and prior file digest (null when absent). Does not generate climate, weather, elevation, or modify other geography. Review the existing band and map first.",
 enabled,annotations:EDIT,inputSchema:{...target,expected_file_digest:digest.nullable(),latitudes:latitudeSchema,approval:z.literal("set_reviewed_latitude_band")},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),m=await mapRecord(db,args.project_id,args.map_id);checkVersion(m.updated_at,args.expected_updated_at);
  if(args.approval!=="set_reviewed_latitude_band")fail("Explicit latitude approval required.");
  const r=await readGeo(db,args.project_id,args.map_id,"latitudes");
  if(r.digest!==args.expected_file_digest)fail("Latitude file changed. Read it again.");
  if(r.raw!==null)latitudeSchema.parse(r.raw);
  const value=cleanLatitudes(latitudeSchema.parse(args.latitudes));
  return reply({map_id:m.id,latitudes:value,...await writeGeo(db,args,"latitudes",r.digest,value,m.image_path)});
 }
});
const terrainKind=z.enum(["peak","ridge","plateau"]);
const selection=z.object({kind:terrainKind,index:z.number().int().min(0).max(79)}).strict();
const terrainPatch=z.object({name:z.string().max(60).optional(),height:z.number().finite().min(0).max(9000).optional(),width:z.number().finite().min(.005).max(.5).optional(),points:z.array(point).min(1).max(40).optional()}).strict();
const terrainChange=z.discriminatedUnion("operation",[
 z.object({operation:z.literal("add"),kind:terrainKind,points:z.array(point).min(1).max(40),attributes:terrainPatch.omit({points:true}).optional()}).strict(),
 z.object({operation:z.literal("update"),selection,patch:terrainPatch}).strict(),
 z.object({operation:z.literal("remove"),selection}).strict(),
 z.object({operation:z.literal("settings"),lowland_m:z.number().finite().min(0).max(2000),notes:z.string().max(500)}).strict()
]);
type TerrainChange=z.infer<typeof terrainChange>;
export function changeTerrain(model:ElevationModel,c:TerrainChange){
 let next=model;
 if(c.operation==="add"){
  if(c.kind!=="peak"&&c.attributes?.name!==undefined||c.kind==="plateau"&&c.attributes?.width!==undefined)fail("This terrain feature does not support the requested attribute.");
  const created=addTerrainFeature(model,c.kind,c.points);
  next=c.attributes?updateTerrainFeature(created.model,created.selection,c.attributes):created.model;
 }else if(c.operation==="update"){
  if(c.selection.kind!=="peak"&&c.patch.name!==undefined||c.selection.kind==="plateau"&&c.patch.width!==undefined)fail("This terrain feature does not support the requested attribute.");
  next=updateTerrainFeature(model,c.selection,c.patch);
 }else if(c.operation==="remove"){
  if(!terrainFeature(model,c.selection))fail("Terrain feature no longer exists.");
  next=removeTerrainFeature(model,c.selection);
 }else next={...model,lowlandM:c.lowland_m,notes:c.notes};
 return geoSchema.parse(next);
}
type TerrainArgs=Target&{expected_file_digest:string|null;change:TerrainChange};
async function reviewTerrain(db:Db,args:TerrainArgs){
 const m=await mapRecord(db,args.project_id,args.map_id);checkVersion(m.updated_at,args.expected_updated_at);
 if(!m.image_path||!isWorldArtworkPath(args.project_id,m.image_path)||!m.width||!m.height)fail("Save valid map artwork before editing terrain.");
 const r=await readGeo(db,args.project_id,args.map_id,"elevation");
 if(r.digest!==args.expected_file_digest)fail("Terrain file changed. Read it again.");
 const saved=r.raw===null?null:geoSchema.parse(r.raw);
 if(saved&&!matchesMapArtwork(saved,m.image_path))fail("Existing elevation belongs to different artwork. Review and re-read terrain in Atlas before editing.");
 const model=manualTerrainDraft(saved,m.image_path),next=changeTerrain(model,args.change);
 return {map:m,next,binding:hash([args.project_id,m.id,m.updated_at,m.image_path,r.digest,args.change,next]),warnings:terrainDraftWarnings(next,null,0,0)};
}
const terrainArgs={...target,expected_file_digest:digest.nullable(),change:terrainChange};
export const previewTerrain=defineAppTool({
 name:"preview_atlas_terrain_change",title:"Review a manual terrain edit",description:"Owner administrator only. Preview one terrain feature addition, edit or removal or lowland settings change against the saved terrain and current artwork. Uses the Atlas geometry editor and preserves other features. Land/water cannot be checked by this tool: inspect actual map artwork and proposed points before approval. No AI calls.",
 enabled,annotations:READ,inputSchema:{...terrainArgs,...pagination},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),r=await reviewTerrain(db,args);
  return reply({map_id:r.map.id,expected_updated_at:r.map.updated_at,expected_file_digest:args.expected_file_digest,review_digest:r.binding,warnings:r.warnings,...documentChunk(withoutPaths(r.next),args.char_offset,args.max_chars)});
 }
});
export const applyTerrain=defineAppTool({
 name:"apply_reviewed_atlas_terrain_change",title:"Save a reviewed terrain feature edit",description:"Owner administrator only. Save exactly one previously previewed manual terrain edit, using current map version, prior file digest and review digest. Requires explicit user approval after visual inspection of all edited points against the map artwork, since MCP does not perform the browser land-mask check. No automatic generation or stale terrain replacement.",
 enabled,annotations:EDIT,inputSchema:{...terrainArgs,review_digest:digest,approval:z.literal("apply_reviewed_terrain_change"),reviewed_land_water:z.literal(true)},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id);
  if(args.approval!=="apply_reviewed_terrain_change"||args.reviewed_land_water!==true)fail("Explicit approval after reviewing the map and land/water boundaries is required.");
  const r=await reviewTerrain(db,args);
  if(r.binding!==args.review_digest)fail("Terrain or artwork changed. Review the edit again.");
  return reply({map_id:r.map.id,saved:true,...await writeGeo(db,args,"elevation",args.expected_file_digest,r.next,r.map.image_path),warnings:r.warnings});
 }
});
export const planJourney=defineAppTool({
 name:"plan_owned_atlas_journey",title:"Calculate recorded cross-map journeys",description:"Owner administrator only. Use the existing Atlas network planner on selected maps sharing a calibrated root, connecting only recorded visible canonical roads and mapped endpoints in the chosen fictional year. No inferred roads, hidden lore, new placements, or spherical distance estimates.",
 enabled,annotations:READ,inputSchema:{project_id:worldIdArg,root_map_id:recordId,map_ids:z.array(recordId).min(1).max(MAX_NETWORK_MAPS).refine(ids=>new Set(ids).size===ids.length),start_entry_id:recordId,end_entry_id:recordId,travel_mode:z.string().refine(v=>TRAVEL.some(t=>t.id===v)),year:year.nullable().default(null)},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),maps=await mapsInWorld(db,args.project_id);
  if(!maps.some(m=>m.id===args.root_map_id)||args.map_ids.some(id=>!maps.some(m=>m.id===id)))fail("All selected maps must belong to this world.");
  const features:Feature[]=[];
  for(let offset=0;offset<=5000;offset+=500){
   const r=await db.from("map_features").select("*").eq("project_id",args.project_id).eq("is_secret",false).in("map_id",args.map_ids).order("id").range(offset,offset+499);
   if(r.error||!r.data)fail("Could not read mapped roads.");
   features.push(...r.data.filter(f=>Array.isArray(f.geometry)&&f.geometry.every(p=>point.safeParse(p).success)).map(f=>({...f,geometry:f.geometry as Pt[],style:f.style as Feature["style"]})));
   if(offset+r.data.length>5000)fail("Select fewer maps; this network exceeds 5,000 features.");
   if(r.data.length<500)break;
  }
  const edgeRows:Pick<Database["public"]["Tables"]["entity_relationships"]["Row"],"project_id"|"source_id"|"target_id"|"rel_type"|"valid_from"|"valid_to">[]=[];
  for(let offset=0;offset<=10000;offset+=500){
   const r=await db.from("entity_relationships").select("project_id,source_id,target_id,rel_type,valid_from,valid_to").eq("project_id",args.project_id).eq("rel_type","connects").order("id").range(offset,offset+499);
   if(r.error||!r.data)fail("Could not read recorded road connections.");edgeRows.push(...r.data);
   if(edgeRows.length>10000)fail("Road connections exceed the network review limit.");
   if(r.data.length<500)break;
  }
  const ids=[...new Set([...maps.map(m=>m.lore_entry_id),...features.map(f=>f.lore_entry_id),args.start_entry_id,args.end_entry_id].filter((id):id is string=>!!id))];
  if(ids.length>5000)fail("Selected map network exceeds the lore review limit.");
  const entries:Pick<LoreEntry,"id"|"project_id"|"name"|"type"|"is_secret"|"properties"|"start_year"|"end_year">[]=[];
  for(let i=0;i<ids.length;i+=80){
   const r=await db.from("lore_entries").select("id,project_id,name,type,is_secret,properties,start_year,end_year").eq("project_id",args.project_id).eq("is_secret",false).in("id",ids.slice(i,i+80));
   if(r.error||!r.data)fail("Could not read linked geographic lore.");entries.push(...r.data);
  }
  const layers:Layer[]=[];
  for(let offset=0;offset<=1000;offset+=500){
   const r=await db.from("overlay_layers").select("*").eq("project_id",args.project_id).order("id").range(offset,offset+499);
   if(r.error||!r.data)fail("Could not read Atlas layer visibility.");layers.push(...r.data);
   if(layers.length>1000)fail("Layer count exceeds network review limit.");if(r.data.length<500)break;
  }
  const network=crossMapNetwork({projectId:args.project_id,rootId:args.root_map_id,mapIds:args.map_ids,maps,entries,features,edges:edgeRows,layers,year:args.year});
  const route=crossMapJourney(network.legs,args.start_entry_id,args.end_entry_id,args.travel_mode);
  const names=new Map(entries.map(e=>[e.id,e.name]));
  return reply({route:route?{...route,steps:route.steps.map(s=>({...s,from_name:names.get(s.from)??null,to_name:names.get(s.to)??null}))}:null,rejected_maps:network.rejected,problems:network.problems,incomplete_roads:network.incomplete,reviewed_maps:network.maps,note:"Only recorded eligible roads are used. Distance is unknown when the selected route lacks a supported scale."});
 }
});
export const advancedAtlasTools=[inspectAtlas,previewCalibration,applyCalibration,readGeography,setLatitudes,previewTerrain,applyTerrain,planJourney];
