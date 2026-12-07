import { z } from "zod";
import { bbox, pointInPolygon, type Pt } from "./geometry";
import { physicalGrid } from "./world-geography";
import { classifyBiome } from "./climate";
import type { WorldPlan } from "./world-plan";
import { loreBoundary } from "./lore-drafts";

export const REGIONAL_TYPES=["region","settlement","landmark","civilisation","species","flora","fauna","faction","event"] as const;
export const REGIONAL_FOCUS=["balanced","settlements","culture","ecology","history","resources"] as const;
export const regionalFocusSchema=z.enum(REGIONAL_FOCUS);
export const regionalDraftSchema=z.object({
 type:z.enum(REGIONAL_TYPES), name:z.string().trim().min(1).max(100),
 summary:z.string().trim().min(1).max(1500),
 properties:z.array(z.object({key:z.string().trim().min(1).max(80),value:z.string().trim().min(1).max(600)})).max(12),
 reason:z.string().trim().min(1).max(600),
});
export const regionalResultSchema=z.object({region:regionalDraftSchema,ideas:z.array(regionalDraftSchema).max(10)});
export type RegionalDraft=z.infer<typeof regionalDraftSchema>;
export type RegionalResult=z.infer<typeof regionalResultSchema>;
export const regionScopeSchema=z.object({mapId:z.string().uuid(),featureId:z.string().uuid(),year:z.number().int().nullable().default(null)});
export const regionStampSchema=z.object({featureStamp:z.string(),imagePath:z.string().nullable(),linkedId:z.string().uuid().nullable()});
export type RegionStamp=z.infer<typeof regionStampSchema>;
const norm=(v:string)=>v.trim().normalize("NFKC").toLocaleLowerCase();
const KEYS:Record<RegionalDraft["type"],readonly string[]>={
 region:["Climate","Terrain","Natural resources"], settlement:["Population","Settlement type","Current status","Exports","Imports","Wealth"],
 landmark:[], civilisation:["Government","Economy","Language","Values"],species:["Classification","Diet","Lifespan","Habitat"],
 flora:["Habitat","Appearance"],fauna:["Habitat","Lifespan"],faction:["Leader","Seat","Goals","Trade monopoly"],event:[],
};
export function cleanRegionalDraft(draft:RegionalDraft):RegionalDraft{
 const d=regionalDraftSchema.parse(draft),seen=new Set<string>();
 return {...d,properties:d.properties.flatMap(p=>{
  const key=KEYS[d.type].find(k=>norm(k)===norm(p.key));
  if(!key||seen.has(key))return [];
  seen.add(key);return [{key,value:p.value}];
 })};
}
export function cleanRegionalResult(raw:RegionalResult,existing:readonly string[],linked:boolean):RegionalResult{
 const seen=new Set(existing.map(norm)),region=cleanRegionalDraft({...raw.region,type:"region"});
 if(!linked&&seen.has(norm(region.name)))throw Error("The proposed region name is already used. Ask for another suggestion or link existing lore.");
 seen.add(norm(region.name));
 const ideas=raw.ideas.flatMap(i=>{
  const d=cleanRegionalDraft(i),n=norm(d.name);
  if(d.type==="region"||seen.has(n))return [];
  seen.add(n);return [d];
 });
 return {region,ideas};
}
export function regionalRelation(type:RegionalDraft["type"]){
 return type==="event"?"occurred_at":(["civilisation","species","flora","fauna"].includes(type)?"inhabits":"located_within");
}
export function regionGeometry(value:unknown):Pt[]|undefined{
 if(!Array.isArray(value)||!value.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>typeof v==="number")))return;
 return loreBoundary("region",value as Pt[],400);
}
/** A fresh sample of the accepted plan inside the selected region, not its original saved note. */
export function regionalPhysicalFacts(plan:WorldPlan,geometry:Pt[],aspect:number,world:boolean){
 if(!plan.landmasses?.length||!regionGeometry(geometry))return null;
 const g=physicalGrid(plan,aspect,world);
 let count=0,min=Infinity,max=-Infinity,temp=0,rain=0;
 const biomes=new Map<string,number>();
 for(let i=0;i<g.land.length;i++){
  if(!g.land[i]||!pointInPolygon([(i%g.width+.5)/g.width,(Math.floor(i/g.width)+.5)/g.height],geometry))continue;
  count++;min=Math.min(min,g.heightM[i]);max=Math.max(max,g.heightM[i]);temp+=g.temperature[i];rain+=g.rain[i];
  const name=classifyBiome(g.temperature[i],g.rain[i],g.heightM[i]).label;
  biomes.set(name,(biomes.get(name)??0)+1);
 }
 if(!count)return null;
 const names=(shapes:{name:string;pts:Pt[]}[])=>shapes.filter(s=>s.pts.some(p=>pointInPolygon(p,geometry))).map(s=>s.name).filter(Boolean).slice(0,12);
 return {elevationM:[Math.round(min),Math.round(max)],meanTemperatureC:Math.round(temp/count),meanAnnualRainMm:Math.round(rain/count),
  modelledBiomes:[...biomes].sort((a,b)=>b[1]-a[1]).slice(0,4).map(([name])=>name),
  riversWithPointsInside:names(plan.rivers),lakesWithPointsInside:names(plan.lakes),
  samples:count,description:"Approximate Earth-like survey of the accepted physical plan; not measured weather or verified resources."};
}
export function regionProximity(geometry:Pt[],other:Pt[]){
 if(!other.length)return Infinity;
 const a=bbox(geometry),b=bbox(other);
 return Math.hypot(Math.max(0,a.x0-b.x1,b.x0-a.x1),Math.max(0,a.y0-b.y1,b.y0-a.y1));
}
export function regionStampMatches(a:RegionStamp,b:RegionStamp){
 return a.featureStamp===b.featureStamp&&a.imagePath===b.imagePath&&a.linkedId===b.linkedId;
}
