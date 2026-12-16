import polygonClipping from "polygon-clipping";
import {applyAffine,bbox,invertAffine,pointInPolygon,rectToAffine,type Affine,type Pt,type Rect} from "./geometry";
import type {Feature,LoreEntry,MapRow} from "./api";
import {heightAt,resampleElevation,type ElevationModel} from "./elevation";
import {latAt,temperatureC,type Latitudes} from "./climate";
import {worldPlanInputSchema,type WorldPlan} from "./world-plan";
import {mapArtworkFacts} from "./atlas-pin-fields";
import {isCanonical} from "./canon-status";
import {z} from "zod";
import {mapDetailLevel,mapScalePrompt,scaleWidthKm,settlementFootprint} from "./atlas-map-scale";
import {WATER_SETTINGS} from "./settlement";
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const pointOK=(p:Pt)=>p.length===2&&p.every(Number.isFinite);
const same=(a:Pt,b:Pt)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-9;
const clean=(p:Pt):Pt=>[clamp(p[0]),clamp(p[1])];
const frame:Pt[]=[[0,0],[1,0],[1,1],[0,1],[0,0]];
const close=(p:Pt[])=>same(p[0],p.at(-1)!)?p:[...p,p[0]];
const open=(p:Pt[])=>same(p[0],p.at(-1)!)?p.slice(0,-1):p;
export function clipDetailGeometry(points:Pt[],kind:string,transform:Affine):Pt[][]{
 if(!points.length||!points.every(pointOK))return [];
 const inv=invertAffine(transform);if(!inv)return [];
 const p=points.map(v=>applyAffine(inv,v));
 const inside=(v:Pt)=>v.every(n=>n>=0&&n<=1);
 if(kind==="marker"||kind==="label")return inside(p[0])?[[clean(p[0])]]:[];
 if(kind==="area"){
  if(p.length<3)return [];
  // Polygon clipping rather than vertex clamping: an enclosing area or
  // crossing boundary can intersect the crop even without an interior vertex.
  const pieces=polygonClipping.intersection([close(p)],[frame]);
  if(pieces.some(piece=>piece.length!==1))throw Error("A clipped outline has holes that this map format cannot represent.");
  return pieces.map(piece=>open(piece[0] as Pt[]).map(clean)).filter(r=>r.length>=3);
 }
 const result:Pt[][]=[];
 for(let i=1;i<p.length;i++){
  const a=p[i-1]!,b=p[i]!,dx=b[0]-a[0],dy=b[1]-a[1];let lo=0,hi=1,ok=true;
  for(const [d,q] of [[-dx,a[0]],[dx,1-a[0]],[-dy,a[1]],[dy,1-a[1]]]){
   if(Math.abs(d)<1e-12){if(q<0){ok=false;break;}}else if(d<0)lo=Math.max(lo,q/d);else hi=Math.min(hi,q/d);
  }
  if(!ok||hi-lo<1e-10)continue;
  const u=clean([a[0]+dx*lo,a[1]+dy*lo]),v=clean([a[0]+dx*hi,a[1]+dy*hi]);
  const last=result.at(-1);if(last&&same(last.at(-1)!,u))last.push(v);else result.push([u,v]);
 }
 return result;
}
// Clip real edges as open lines. A polygon intersection would also draw
// synthetic "coastlines" where the selection cuts through inland terrain.
export function clipDetailOutline(points:Pt[],closed:boolean,transform:Affine=[1,0,0,0,1,0]):Pt[][]{
 if(points.length<2)return [];
 return clipDetailGeometry(closed?close(points):points,"line",transform);
}
export function clippedDetailFeatures(features:readonly Feature[],transform:Affine){
 const out:Feature[]=[];
 for(const f of features){
  if(!f.lore_entry_id&&!f.label)continue;
  for(const [i,geometry] of clipDetailGeometry(f.geometry,f.kind,transform).entries()){
   // Whole-frame enclosing areas are context, not an overlay filling
   // every pixel of the new map. Physical land is handled separately.
   if(f.kind==="area"&&geometry.length===4&&geometry.every(p=>p.every(v=>v===0||v===1)))continue;
   const {region_feature_id:_,history_group:__,...style}=f.style??{};
   // Brush positions and border parents belong to the source map.
   Reflect.deleteProperty(style,"atlas_draw");
   Reflect.deleteProperty(style,"atlas_parent");
   out.push({...f,id:f.id+":"+i,geometry,style});
  }
 }
 return out;
}
type WaterGeometry=Pick<WorldPlan,"rivers"|"lakes">;
export type DetailPhysical={plan:WorldPlan|null;water:WaterGeometry|null;elevation:ElevationModel|null;latitudes:Latitudes|null;spanKm:number|null;aspect:number;world:boolean};
export type LocalGeography={setting:typeof WATER_SETTINGS[number];elevationM:number|null;latitude:number|null;meanTemperatureC:number|null;coastKm:number|null;riverKm:number|null;lakeKm:number|null};
function segmentDistance(p:Pt,a:Pt,b:Pt,sx:number,sy:number){
 const ax=(a[0]-p[0])*sx,ay=(a[1]-p[1])*sy,dx=(b[0]-a[0])*sx,dy=(b[1]-a[1])*sy;
 const t=clamp(-(ax*dx+ay*dy)/(dx*dx+dy*dy||1));return Math.hypot(ax+t*dx,ay+t*dy);
}
export function localGeography(p:Pt,physical:DetailPhysical,crop?:Rect):LocalGeography{
 const {plan,elevation,latitudes,spanKm,aspect,world}=physical;
 const water=physical.water??plan;
 const transform=crop?rectToAffine(crop):null;
 const latitude=latitudes?latAt(latitudes,p[1]):null;
 const land=plan?.landmasses?.length?plan.landmasses.some(r=>pointInPolygon(p,r)):null;
 const inLake=!!water?.lakes.some(l=>pointInPolygon(p,l.pts));
 const elevationM=land===false||inLake?null:elevation?Math.round(heightAt(elevation,p[0],p[1],aspect)):null;
 const nearest=(rings:Pt[][],closed:boolean)=>{
  if(!spanKm||spanKm<=0||!rings.length||world&&latitude===null)return null;
  const sx=spanKm*(world?Math.max(.01,Math.cos(latitude!*Math.PI/180)):1),sy=spanKm/(world?2:aspect);
  let best=Infinity;
   for(const ring of rings){
    if(ring.length<2)continue;
    // Measure in parent coordinates, but only to segments inside the selection.
    const paths=transform?clipDetailOutline(ring,closed,transform).map(path=>path.map(q=>applyAffine(transform,q))):[closed?close(ring):ring];
    for(const path of paths)for(let i=1;i<path.length;i++){
     const a=path[i-1],b=path[i];
     for(const offset of world?[-1,0,1]:[0])best=Math.min(best,segmentDistance(p,[a[0]+offset,a[1]],[b[0]+offset,b[1]],sx,sy));
    }
  }
  return Number.isFinite(best)?Math.round(best*10)/10:null;
 };
 const coastKm=nearest(plan?.landmasses??[],true),riverKm=nearest(water?.rivers.map(r=>r.pts)??[],false),lakeKm=nearest(water?.lakes.map(l=>l.pts)??[],true);
 const setting:LocalGeography["setting"]=inLake?"lake":land===false?"offshore":coastKm!==null&&coastKm<=8?"coastal":riverKm!==null&&riverKm<=3?"river":lakeKm!==null&&lakeKm<=3?"lake":land===true&&(crop||coastKm!==null)?"inland":"unknown";
 return {setting,elevationM,latitude:latitude===null?null:Math.round(latitude*100)/100,meanTemperatureC:latitude===null||elevationM===null?null:Math.round(temperatureC(latitude,elevationM)*10)/10,coastKm,riverKm,lakeKm};
}
export function cropDetailPhysical(physical:DetailPhysical,rect:Rect,drawnLand?:Pt[][]):{plan:WorldPlan|null;warning:string|null}{
 const {plan,water,elevation,latitudes,spanKm}=physical;
 const sourceLand=plan?.landmasses?.length?plan.landmasses:drawnLand;
 if(!sourceLand?.length||!elevation||!latitudes)return {plan:null,warning:"No complete accepted physical plan is available. Registered coastlines and water can still guide artwork; inherited elevation may be approximate."};
 const tf=rectToAffine(rect),landmasses=sourceLand.flatMap(g=>clipDetailGeometry(g,"area",tf));
 if(!landmasses.length)return {plan:null,warning:"The selected crop contains no recorded permanent land. Review its location before generating."};
 const rivers=(water?.rivers??plan?.rivers??[]).flatMap(r=>clipDetailGeometry(r.pts,"line",tf).map(pts=>({name:r.name,pts})));
 const lakes=(water?.lakes??plan?.lakes??[]).flatMap(r=>clipDetailGeometry(r.pts,"area",tf).map(pts=>({...r,pts})));
 const biomes=(plan?.biomes??[]).flatMap(r=>clipDetailGeometry(r.pts,"area",tf).map(pts=>({...r,pts})));
 const model=resampleElevation(elevation,tf);
 if(!model)return {plan:null,warning:"Elevation could not be inherited for this crop."};
 const candidate={version:1 as const,landmasses,rivers,lakes,biomes,elevation:model,
  latitudes:{...latitudes,north:latAt(latitudes,rect.y0),south:latAt(latitudes,rect.y1)},
  spanKm:spanKm?spanKm*(rect.x1-rect.x0):null,
  customBiomes:plan?.customBiomes?.filter(b=>biomes.some(zone=>zone.kind===b.id)),seasonalClimate:plan?.seasonalClimate};
 // Do not silently simplify a physical boundary or drop water when the
 // existing file schema cannot represent it. Parent remains authoritative.
 const parsed=worldPlanInputSchema.safeParse(candidate);
 return parsed.success?{plan:parsed.data,warning:"Coastline, water and biome geometry are clipped from the accepted parent. Inherited elevation is approximate; inspect it after generation."}:{plan:null,warning:"The registered crop exceeds the current physical file limits. Parent geometry is retained; review a smaller crop."};
}
const point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
const fact=z.object({key:z.string().max(80),value:z.string().max(240)});
export const detailAnchorSchema=z.object({code:z.string().regex(/^A\d{1,3}$/),name:z.string().max(120),type:z.string().max(80),kind:z.enum(["marker","line","area"]),point,summary:z.string().max(300),facts:z.array(fact).max(10),artwork:z.boolean(),
 placementId:z.string().max(64).optional(),entryVersion:z.string().max(64).optional(),
 footprint:z.object({diameterKm:z.number().finite().positive(),source:z.string().max(80),fraction:z.number().positive().finite().optional(),pixels:z.number().positive().finite().optional()}).optional()});
export type DetailAnchor=z.infer<typeof detailAnchorSchema>;
export const detailContextSchema=z.object({version:z.literal(1),
 scale:z.string().max(50).optional(),widthKm:z.number().positive().finite().optional(),
 focus:z.object({name:z.string().max(120),type:z.string().max(80),code:z.string().max(4).optional(),artwork:z.boolean()}).optional(),
 subject:z.array(fact).max(12),anchors:z.array(detailAnchorSchema).max(40),omitted:z.number().int().min(0),geography:z.object({setting:z.enum(WATER_SETTINGS),elevationM:z.number().nullable(),latitude:z.number().nullable(),meanTemperatureC:z.number().nullable(),coastKm:z.number().nullable(),riverKm:z.number().nullable(),lakeKm:z.number().nullable()}),registeredPhysical:z.boolean()});
export type DetailContext=z.infer<typeof detailContextSchema>;
const facts=(entry:LoreEntry|undefined,max:number)=>mapArtworkFacts(entry?.type??"",entry?.properties).slice(0,max).map(f=>({key:f.key.slice(0,80),value:f.value.slice(0,240)}));
export function detailContext(features:readonly Feature[],entries:readonly LoreEntry[],subject:LoreEntry|undefined,geography:LocalGeography,registeredPhysical:boolean,scale?:string,widthKm?:number|null,pixels?:number):{context:DetailContext;guides:{anchor:DetailAnchor;geometry:Pt[]}[]}{
 const byId=new Map(entries.filter(e=>!e.is_secret&&isCanonical(e.properties)).map(e=>[e.id,e]));
 const focus=subject?byId.get(subject.id):undefined;
 const width=scaleWidthKm(scale??"region",widthKm);
 const depict=(type:string)=>["settlement","landmark","road","artefact","instrument","flora","fauna","biome"].includes(type);
 function priority(f:Feature){
   const entry=f.lore_entry_id?byId.get(f.lore_entry_id):undefined;
   return (entry && entry===focus?8:0)+(entry && depict(entry.type)?4:0)+(entry?.type==="settlement"?2:0)+Number(f.kind==="marker");
 }
 const candidates=features.filter(f=>!f.is_secret&&f.geometry.length>0&&["marker","line","area"].includes(f.kind)&&(!f.lore_entry_id||byId.has(f.lore_entry_id))).sort((a,b)=>priority(b)-priority(a)||a.id.localeCompare(b.id));
 let focusCode:string|undefined;
 const guides:{anchor:DetailAnchor;geometry:Pt[]}[]=[],seen=new Set<string>();
 for(const f of candidates){
  const entry=f.lore_entry_id?byId.get(f.lore_entry_id):undefined;
  const name=entry?.name??f.label;if(!name)continue;
  // Distinct placements of a single lore item are retained; the same
  // coordinates must not cause a second artwork feature.
  const b=bbox(f.geometry),point:Pt=f.kind==="marker"?f.geometry[0]:[(b.x0+b.x1)/2,(b.y0+b.y1)/2];
  const identity=(f.lore_entry_id??name)+"|"+f.kind+"|"+point.map(v=>v.toFixed(5)).join(",");
  if(seen.has(identity))continue;seen.add(identity);
  const settlement=entry?.type==="settlement";
  const footprint=settlement&&f.kind==="marker"?settlementFootprint(entry.properties,width,pixels):null;
  const artwork=settlement?!!footprint&&(!pixels||(footprint.pixels??0)>=1):entry?depict(entry.type):f.kind==="line";
  if(guides.length>=40)continue;
  if(entry && entry===focus && artwork)focusCode??="A"+(guides.length+1);
  guides.push({anchor:{code:"A"+(guides.length+1),name:name.slice(0,120),type:(entry?.type??"annotation").slice(0,80),kind:f.kind as DetailAnchor["kind"],point:clean(point),summary:(entry?.summary??"").slice(0,300),facts:facts(entry,entry?.type==="settlement"?10:6),artwork,...(footprint?{footprint,placementId:f.id.replace(/:0$/,""),entryVersion:entry?.updated_at}:{})},geometry:f.geometry});
 }
 const context:DetailContext={version:1,scale,widthKm:widthKm??undefined,
  focus:focus&&focusCode?{name:focus.name.slice(0,120),type:focus.type.slice(0,80),artwork:true,code:focusCode}:
   focus?.type==="settlement"?{name:"",type:"settlement",artwork:false}:undefined,
  subject:focusCode?facts(focus,12):[],anchors:guides.map(g=>g.anchor),omitted:Math.max(0,seen.size-guides.length),geography,registeredPhysical};
 // Cap actual serialized payload; each complete anchor stays intact.
 while(JSON.stringify(context).length>18000&&guides.length){guides.pop();context.anchors=guides.map(g=>g.anchor);context.omitted++;}
 if(context.focus?.code&&!context.anchors.some(a=>a.code===context.focus?.code)){
  context.focus=undefined;
  context.subject=[];
 }
 return {context,guides};
}
export function detailContextPrompt(context:DetailContext,pixels?:number){
 const render=context.anchors.filter(a=>a.artwork&&(a.type!=="settlement"||a.kind==="marker"&&a.footprint&&(a.footprint.pixels??1)>=1));
 const towns=render.filter(a=>a.type==="settlement");
 const focus=context.focus;
 const local=mapDetailLevel(context.scale??"region",context.widthKm)==="local";
 // Older clients may send a previous selection after the crop has moved.
 const allowedFocus=focus?.artwork&&render.some(a=>a.code===focus.code&&a.name===focus.name&&a.type===focus.type);
 const rules=towns.length?
  "Settlement whitelist (the complete list). Match the physical diameter at each exact centre. Guide dots indicate position only. "+towns.map(a=>a.code+" = "+a.footprint!.diameterKm+" km across"+(a.footprint!.fraction?" ("+Number((a.footprint!.fraction*100).toPrecision(3))+"% of map width)":"")).join(", ")+"."
  :"No eligible settlement placements. Leave the land free of villages, towns, cities, houses, blocks, settlement icons and built-up textures. Replace any such marks in the reference with surrounding natural terrain.";
 // Keep database IDs and all overlay-only records out of the artwork prompt.
 const anchors=render.map(({placementId:_,entryVersion:__,...a})=>a);
 return [
  mapScalePrompt(context.scale??"region",context.widthKm,pixels,context.scale==="world"),rules,
  "REGISTERED DETAIL CONTEXT — supplied worldbuilding data only. Coordinates are normalized in the cropped image, top-left origin. Render listed physical locations once at their positions and real scale. Keep nonphysical lore as overlays only. Preserve areas and routes. Remove reference marks, codes, tokens and labels.",
  allowedFocus && focus && "Primary subject: "+JSON.stringify(focus.name)+" ("+focus.type+"). Integrate it at guide "+focus.code+". This is the same subject as its guide, never an extra copy.",
  render.length>0 && "Draw these physical features in the finished image even if missing from the parent: "+render.map(a=>a.code+" "+JSON.stringify(a.name)+" ("+a.type+") at "+Math.round(1000*a.point[0])/10+"% across, "+Math.round(1000*a.point[1])/10+"% down").join(", ")+".",
  local&&towns.length>0&&"Within listed footprints use the recorded population, architecture, streets and approaches only where the resolution permits.",
  "Blend biomes into the terrain. Depict features at natural size where the scale permits. Ignore artwork=false markers when drawing.",
  context.registeredPhysical?"Cyan lines mark accepted coastlines and watercourses. Preserve their geometry.":"Use the parent crop as the geography reference.",
  JSON.stringify({...context,anchors,...(allowedFocus?{}:{focus:undefined,subject:[]})})].filter(Boolean).join("\n");
}
export function detailCoastAgreement(expected:Uint8Array,actual:Uint8Array){
 if(expected.length!==actual.length||!expected.length)return null;
 let land=0,water=0,landMatch=0,waterMatch=0;
 for(let i=0;i<expected.length;i++)if(expected[i]){land++;if(actual[i])landMatch++;}else{water++;if(!actual[i])waterMatch++;}
 if(Math.min(land,water)<expected.length*.04)return null;
 return Math.round((landMatch/land+waterMatch/water)*50);
}

/** A crop wholly inside a continent has no sea pixels, so balanced coast
 * agreement is inconclusive. Measure the retained land independently. */
export const MIN_DETAIL_LAND_RETENTION = 80;
export function detailLandRetention(expected: Uint8Array, actual: Uint8Array): number | null {
 if(expected.length!==actual.length||!expected.length)return null;
 let land=0,match=0;
 for(let i=0;i<expected.length;i++)if(expected[i]){land++;if(actual[i])match++;}
 return land<8?null:Math.round(match*100/land);
}
export function detailLandSafe(retention: number | null | undefined) {
 return retention==null||retention>=MIN_DETAIL_LAND_RETENTION;
}
