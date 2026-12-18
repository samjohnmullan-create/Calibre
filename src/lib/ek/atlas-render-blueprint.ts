import {z} from "zod";
import type {MapRow,Feature,LoreEntry} from "./api";
import {bbox,rectToAffine,applyAffine,type Pt,type Rect,type Affine} from "./geometry";
import {clipDetailGeometry} from "./atlas-detail-context";
import {settlementFootprint,mapDetailLevel} from "./atlas-map-scale";
import {isCanonical} from "./canon-status";

export const ZONE_KINDS=["land","shelf","ocean","reef","shallows","magical-sea","trees","farmland","settlement","mountains","water","roads","natural","structures","fantasy","custom","protected"] as const;
export const zoneLabels:Record<typeof ZONE_KINDS[number],string>={land:"Land terrain",shelf:"Continental shelf / shallows",ocean:"Deep ocean / marine terrain",reef:"Coral / reef",shallows:"Shallow water","magical-sea":"Enchanted ocean",trees:"Trees / woodland",farmland:"Agriculture",settlement:"Settlement footprint",mountains:"Mountains / relief",water:"Water",roads:"Roads / infrastructure",natural:"Natural terrain",structures:"Buildings / structures",fantasy:"Fantasy",custom:"Custom instruction",protected:"Protected artwork"};
const pt=z.tuple([z.number().finite().min(0).max(1),z.number().finite().min(0).max(1)]);
const ring=z.array(pt).min(3).max(128).refine(p=>polygonArea(p)>1e-12,"Draw a non-empty zone");
export const renderZoneSchema=z.object({id:z.string().uuid(),kind:z.enum(ZONE_KINDS),geometry:ring,brief:z.string().max(600),density:z.number().int().min(0).max(100),feather:z.number().int().min(0).max(50),locked:z.boolean(),promote:z.boolean(),loreId:z.string().uuid().optional(),rendered:z.string().max(12000).optional()}).strict().refine(z=>z.kind!=="settlement"||!!z.loreId,"Link a saved settlement");
export type RenderZone=z.infer<typeof renderZoneSchema>;
export const blueprintSchema=z.object({version:z.literal(1),basis:z.string().min(1).max(500),brief:z.string().max(12000),inherit:z.boolean(),zones:z.array(renderZoneSchema).max(40)}).strict().refine(b=>new Set(b.zones.map(z=>z.id)).size===b.zones.length,"Duplicate zones");
export type RenderBlueprint=z.infer<typeof blueprintSchema>;
export const emptyBlueprint=(basis:string):RenderBlueprint=>({version:1,basis,brief:"",inherit:true,zones:[]});
export const polygonArea=(p:readonly Pt[])=>Math.abs(p.reduce((s,[x,y],i)=>{const [a,b]=p[(i+1)%p.length];return s+x*b-y*a;},0))/2;
export function zoneSignature(zone:RenderZone){const {rendered:_,...rest}=zone;return JSON.stringify(rest);}
export const changedZone=(z:RenderZone)=>z.rendered!==zoneSignature(z);
export function zoneRole(kind:RenderZone["kind"],scale:string,span?:number|null){
 const level=mapDetailLevel(scale,span);
 if(kind==="land")return "Enhance dry ground within the registered coastline; preserve water and built structures; match the physical scale";
 if(kind==="shelf")return "Enhance existing coastal waters with realistic shallows, submerged shelf, sandbanks or reefs at physical scale; blend gradually into deep water; preserve shoreline and structures";
 if(kind==="ocean")return "Enhance existing ocean at physical scale with natural depth and water texture; preserve shoreline, harbours, piers and other structures; do not create new land";
 if(kind==="reef"||kind==="shallows"||kind==="magical-sea")return "Enhance only existing seawater within the painted area; preserve registered coastline and structures; scale underwater material and depth patterns to physical dimensions";
 if(kind==="trees")return level==="wide"?"Vegetation coverage, not individual trees":level==="regional"?"Forest, groves and tree clusters":"Groves and individual trees at physical scale";
 if(kind==="settlement")return level==="wide"?"Subtle developed land only; no individual buildings":level==="regional"?"Built-up footprint only":"Buildings and streets within the recorded footprint";
 if(kind==="farmland")return level==="wide"?"Agricultural coverage":level==="regional"?"Field patterns and farms":"Individual fields and crops";
 if(kind==="structures")return level==="local"?"Individual structures where resolution permits":"Only visible at their real footprint; no oversized icons";
 return level==="wide"?"Broad geographic extent":level==="regional"?"Regional feature extent":"Local feature extent";
}
export function shapeRing(shape:"rectangle"|"ellipse",a:Pt,b:Pt):Pt[]{
 const x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]);
 return shape==="rectangle"?[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]:Array.from({length:32},(_,i)=>{const t=i*Math.PI/16;return [(x0+x1)/2+(x1-x0)/2*Math.cos(t),(y0+y1)/2+(y1-y0)/2*Math.sin(t)];});
}
/** Physical diameter is converted independently on both axes. Never clamp an
 * out-of-map footprint into a misleading smaller settlement. */
export function settlementZone(properties:unknown,point:Pt,span:number|null|undefined,w:number,h:number):{geometry:Pt[];diameterKm:number;source:string;inside:boolean}|null{
 const f=settlementFootprint(properties,span,w);
 if(!f||!span||span<=0||w<=0||h<=0)return null;
 const rx=f.diameterKm/span/2,ry=rx*w/h;
 const geometry=shapeRing("rectangle",[point[0]-rx,point[1]-ry],[point[0]+rx,point[1]+ry]);
 return {geometry,diameterKm:f.diameterKm,source:f.source,inside:geometry.every(p=>p.every(n=>n>=0&&n<=1))};
}
/** Only visually relevant lore can be linked to drawn instruction zones.
 * Settlements use their registered point and physical footprint separately. */
export function zoneLoreCompatible(kind:RenderZone["kind"],type:string){
 if(kind==="settlement")return type==="settlement";
 if(kind==="protected"||type==="settlement")return false;
 const kinds:Partial<Record<RenderZone["kind"],string[]>>={
  land:["biome","landmark","region","flora"],shelf:["biome","landmark","region"],ocean:["biome","landmark","region"],reef:["biome","landmark","region"],shallows:["biome","landmark","region"],"magical-sea":["biome","landmark","region","magic"],trees:["flora","biome"],farmland:["flora","biome","landmark"],mountains:["landmark","biome","region"],
  water:["landmark","biome","region"],roads:["road","landmark"],natural:["biome","flora","fauna","landmark","region"],
  structures:["landmark","artefact"],fantasy:["landmark","biome","flora","fauna","magic","artefact"],
  custom:["landmark","flora","fauna","biome","road","region","artefact","magic"],
 };
 return kinds[kind]?.includes(type)??false;
}
/** A linked zone is a view of a current canonical placement, not a second
 * position or population record. Disappearing/secret/moved lore fails closed. */
export function resolveZone(z:RenderZone,features:readonly Feature[],lore:readonly LoreEntry[],map:Pick<MapRow,"width"|"height"|"realm_id">,span?:number|null):RenderZone|null{
 if(!z.loreId)return z.kind==="settlement"?null:z;
 const e=lore.find(e=>e.id===z.loreId&&!e.is_secret&&isCanonical(e.properties)&&(!map.realm_id||!e.realm_id||e.realm_id===map.realm_id));
 if(!e)return null;
 if(z.kind!=="settlement")return zoneLoreCompatible(z.kind,e.type)?z:null;
 const pins=features.filter(f=>f.lore_entry_id===e.id&&f.kind==="marker"&&!f.is_secret&&f.valid_from==null&&f.valid_to==null&&f.geometry.length===1);
 if(pins.length!==1||e.type!=="settlement")return null;
 const box=settlementZone(e.properties,pins[0].geometry[0],span,map.width??0,map.height??0);
 return box?.inside?{...z,geometry:box.geometry}:null;
}
export function cropZones(zones:readonly RenderZone[],rect:Rect):RenderZone[]{
 const tf=rectToAffine(rect);
 return zones.flatMap(z=>clipDetailGeometry(z.geometry,"area",tf).filter(p=>p.length>=3&&polygonArea(p)>1e-12) .map(geometry=>({...z,geometry,rendered:undefined})));
}
export function projectZones(zones:readonly RenderZone[],tf:Affine):RenderZone[]{
 return zones.filter(z=>z.promote&&z.kind!=="protected"&&!z.locked).flatMap(z=>{
  const geometry=z.geometry.map(p=>applyAffine(tf,p));
  return geometry.every(p=>p.every(n=>n>=0&&n<=1))?[{...z,geometry,rendered:undefined,locked:false}]:[];
 });
}
/** Keep bounded prompts; do not silently drop a zone. Coordinates are in the
 * current target image, never in the parent's dimensions. Guide polygons use Z codes. */
export const scopedZoneContextPrompt="Enhance the supplied crop only. Add or replace the requested features inside the magenta polygons, at their registered locations and scale. Keep existing terrain outside the polygons unchanged. Match local texture, relief, palette, lighting and drainage. Feather the new material inward at each zone boundary; remove the guide outlines. Do not zoom out, reconstruct a wider region or fit a complete landform into this crop.";
export function blueprintPrompt(brief:string,zones:readonly RenderZone[],scale:string,span?:number|null,lore:readonly LoreEntry[]=[],heightOverWidth?:number,scoped=false){
 const lines=zones.filter(z=>z.kind!=="protected"&&!z.locked).map((z,i)=>{const b=bbox(z.geometry);
 const linked=z.loreId&&z.kind!=="settlement"?lore.find(e=>e.id===z.loreId&&!e.is_secret&&isCanonical(e.properties)&&zoneLoreCompatible(z.kind,e.type)):undefined;
 const appearance=linked&&Array.isArray(linked.properties)?linked.properties.flatMap(p=>p&&typeof p==="object"&&!Array.isArray(p)&&typeof p.key==="string"&&typeof p.value==="string"&&["appearance","terrain","habitat","climate","vegetation","architecture","physical description","size","dimensions"].includes(p.key.toLowerCase().trim())?[p.key+": "+p.value]:[]).join("; ").slice(0,250):"";
 const dimensions=span&&span>0&&heightOverWidth&&heightOverWidth>0?" Physical guide dimensions "+Number(((b.x1-b.x0)*span).toPrecision(4))+" km wide × "+Number(((b.y1-b.y0)*span*heightOverWidth).toPrecision(4))+" km tall.":"";
 const description=linked?(" Linked lore: "+linked.name.slice(0,120)+" ("+linked.type+"). "+(linked.summary??"").slice(0,300)+" "+appearance):"";
 return `Z${i+1} ${zoneLabels[z.kind]} at ${[b.x0,b.y0,b.x1,b.y1].map(n=>Math.round(n*10000)/100).join(",")}% (left,top,right,bottom); density ${z.density}%; feather ${z.feather}%; ${zoneRole(z.kind,scale,span)}.${dimensions} ${z.brief}${description}`;});
 return [brief.trim(),lines.length?"Geographic instruction zones (magenta Z guides, approximate extents, not visible symbols). Preserve registered coastline, water, terrain and the saved settlement whitelist. Do not invent settlements. Within each unlocked guide, visibly replace or add the specified terrain or items rather than retaining the old appearance. Density is the intended coverage within the guide, not image opacity. Preserve registered coasts, rivers, protected features and surrounding geography, but let explicitly requested terrain changes take priority over the old terrain texture. Blend edges naturally; remove guides.":!brief?"":"Preserve registered geography and settlement whitelist.",scoped&&lines.length?scopedZoneContextPrompt:"",...lines].filter(Boolean).join("\n");
}
/** Display-only grouping: every actual polygon and its prompt coordinates
 * remain independent, even when several use identical material instructions. */
export function summarizeRenderZones(zones:readonly RenderZone[],lore:readonly LoreEntry[]=[]){
 const groups=new Map<string,{label:string;brief:string;density:number;feather:number;count:number}>();
 for(const zone of zones){
  if(zone.locked||zone.kind==="protected")continue;
  const label=lore.find(e=>e.id===zone.loreId)?.name??zoneLabels[zone.kind];
  const brief=zone.brief||"Apply the selected material";
  const key=JSON.stringify([zone.kind,zone.loreId??null,brief,zone.density,zone.feather]);
  const existing=groups.get(key);
  if(existing)existing.count++;
  else groups.set(key,{label,brief,density:zone.density,feather:zone.feather,count:1});
 }
 return [...groups.values()];
}
export function zoneGuideRings(zones:readonly RenderZone[]){return zones.filter(z=>z.kind!=="protected"&&!z.locked).map((z,i)=>({code:"Z"+(i+1),geometry:z.geometry}));}
export function blueprintIssues(b:RenderBlueprint,features:readonly Feature[],lore:readonly LoreEntry[],map:MapRow,span?:number|null,land?:readonly Pt[][]){
 const issues:string[]=[];
 for(const z of b.zones){
  if(!resolveZone(z,features,lore,map,span))issues.push(zoneLabels[z.kind]+": linked lore/placement or physical size needs review.");
  if(z.kind==="settlement"&&land?.length){const p=features.find(f=>f.lore_entry_id===z.loreId&&f.kind==="marker")?.geometry[0];if(p&&!land.some(r=>inside(p,r)))issues.push("Settlement centre is outside recorded land.");}
 }
 for(let i=0;i<b.zones.length;i++)for(let j=i+1;j<b.zones.length;j++){const a=b.zones[i],c=b.zones[j];if(a.kind===c.kind||a.locked||c.locked)continue;const A=bbox(a.geometry),B=bbox(c.geometry);if(Math.min(A.x1,B.x1)>Math.max(A.x0,B.x0)&&Math.min(A.y1,B.y1)>Math.max(A.y0,B.y0)&&(a.kind==="water"||c.kind==="water")&&(a.kind==="settlement"||c.kind==="settlement"||a.kind==="farmland"||c.kind==="farmland"))issues.push("Overlapping water and developed zones: review the boundaries.");}
 return [...new Set(issues)];
}
function inside(p:Pt,r:readonly Pt[]){let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const [x,y]=r[i],[a,b]=r[j];if((y>p[1])!==(b>p[1])&&p[0]<(a-x)*(p[1]-y)/(b-y)+x)hit=!hit;}return hit;}
