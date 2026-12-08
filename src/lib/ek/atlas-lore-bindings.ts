import {z} from "zod";
import {isCanonical} from "./canon-status";
import {loreBoundary,boundaryWithin} from "./lore-drafts";
import {pointInPolygon,type Pt} from "./geometry";
import type {WorldPlan} from "./world-plan";
import type {GuidedDraft} from "./atlas-guided-draft";
import {approvedDevelopment,type ProposedDevelopmentFeature} from "./atlas-overlay-proposals";

export const loreOverlayKinds=["continent","region","political","culture","settlement","resource","route"] as const;
export type LoreOverlayKind=typeof loreOverlayKinds[number];
export const loreOverlayKindSchema=z.enum(loreOverlayKinds);
export const loreOverlayDefinitions:Record<LoreOverlayKind,{label:string;category:string;name:string;color:string;types:readonly string[];shape:"area"|"marker"|"line"}>={
 continent:{label:"Continent",category:"landmass",name:"Lore continents",color:"#a08c5b",types:["continent"],shape:"area"},
 region:{label:"Natural region",category:"natural",name:"Lore natural regions",color:"#73956b",types:["region","biome"],shape:"area"},
 political:{label:"Political territory",category:"political",name:"Lore political territories",color:"#c0504d",types:["kingdom","territory"],shape:"area"},
 culture:{label:"Culture / influence",category:"influence",name:"Lore cultural territories",color:"#a0566f",types:["civilisation","language","religion","faction"],shape:"area"},
 settlement:{label:"Settlement / landmark",category:"settlements",name:"Lore settlement sites",color:"#d4a24c",types:["settlement","landmark"],shape:"marker"},
 resource:{label:"Resource / habitat",category:"economy",name:"Lore resource sites",color:"#c9a227",types:["flora","fauna","landmark","artefact","material","resource","commodity"],shape:"marker"},
 route:{label:"Road / route",category:"infrastructure",name:"Lore trade routes",color:"#b07a3c",types:["road"],shape:"line"},
};
const year=z.number().int().min(-1000000000).max(1000000000).nullable();
const index=z.number().int().min(0).max(99);
export const loreBindingSchema=z.object({
 id:z.string().uuid(),kind:loreOverlayKindSchema,anchor:index,entryId:z.string().uuid(),from:year,to:year
}).refine(b=>b.from===null||b.to===null||b.from<=b.to,"Start year must not follow end year.");
export type LoreBinding=z.infer<typeof loreBindingSchema>;
export const loreBindingsSchema=z.object({realmId:z.string().uuid(),items:z.array(loreBindingSchema).max(40),approved:z.boolean()})
 .refine(b=>new Set(b.items.map(i=>i.id)).size===b.items.length,"Duplicate binding IDs.");
export type LoreBindings=z.infer<typeof loreBindingsSchema>;
const point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
export const lorePlacementSchema=z.object({id:z.string().uuid(),kind:loreOverlayKindSchema,anchor:index,entryId:z.string().uuid(),from:year,to:year,geometry:z.array(point).min(1).max(500)})
 .superRefine((p,c)=>{const shape=loreOverlayDefinitions[p.kind].shape;if((shape==="area"&&(!loreBoundary("region",p.geometry,400)))||(shape==="marker"&&p.geometry.length!==1)||(shape==="line"&&p.geometry.length<2)||(p.from!==null&&p.to!==null&&p.from>p.to))c.addIssue({code:"custom",message:"Invalid linked map geometry or dates."});});
export type LorePlacement=z.infer<typeof lorePlacementSchema>;
export const lorePlacementSetSchema=z.object({realmId:z.string().uuid(),items:z.array(lorePlacementSchema).max(40)})
 .refine(b=>b.items.reduce((n,p)=>n+p.geometry.length,0)<=7500&&new Set(b.items.map(p=>p.id)).size===b.items.length,"Too many linked map points or duplicate IDs.");
export type LorePlacementSet=z.infer<typeof lorePlacementSetSchema>;
export type BindableLore={id:string;realm_id:string|null;type:string;name:string;is_secret:boolean;properties:unknown;start_year:number|null;end_year:number|null};
export type LoreAnchor={index:number;label:string;geometry:Pt[]};
export function bindableLore(entry:BindableLore,realmId:string,kind?:LoreOverlayKind){
 return entry.realm_id===realmId&&!entry.is_secret&&isCanonical(entry.properties)&&(!kind||loreOverlayDefinitions[kind].types.includes(entry.type));
}
export function bindingAnchors(draft:Pick<GuidedDraft,"physical"|"regions"|"regionsApproved"|"development">,kind:LoreOverlayKind):LoreAnchor[]{
 const shape=loreOverlayDefinitions[kind].shape;
 if(kind==="continent")return (draft.physical?.landmasses??[]).map((geometry,index)=>({index,label:"Landmass outline "+(index+1),geometry}));
 if(shape==="area")return draft.regionsApproved?(draft.regions??[]).map((r,index)=>({index,label:r.label,geometry:r.geometry})):[];
 const layer=kind==="settlement"?"settlements":kind==="resource"?"resources":"infrastructure";
 if(!draft.development?.approved.includes(layer))return [];
 return (draft.development[layer]??[]).map((r,index)=>({index,label:r.label,geometry:r.geometry}));
}
export function materializeLoreBindings(draft:Pick<GuidedDraft,"physical"|"regions"|"regionsApproved"|"development"|"loreBindings">,includeOpen=false):LorePlacementSet|undefined{
 const b=draft.loreBindings;if(!b||(!b.approved&&!includeOpen))return undefined;
 const items=b.items.map(item=>{
  const anchor=bindingAnchors(draft,item.kind).find(a=>a.index===item.anchor);
  if(!anchor)throw Error("A linked placement no longer has an approved geographic anchor.");
  return {...item,geometry:anchor.geometry};
 });
 return lorePlacementSetSchema.parse({realmId:b.realmId,items});
}
export function effectiveBindingYears(b:Pick<LoreBinding,"from"|"to">,e:Pick<BindableLore,"start_year"|"end_year">){
 const from=Math.max(b.from??-Infinity,e.start_year??-Infinity),to=Math.min(b.to??Infinity,e.end_year??Infinity);
 return from<=to?{from,to}:null;
}
export function bindingAtYear(b:Pick<LoreBinding,"from"|"to">,e:Pick<BindableLore,"start_year"|"end_year">,year:number|null){
 const p=effectiveBindingYears(b,e);return !!p&&(year===null||p.from<=year&&p.to>=year);
}
/** Validate against current, caller-authorized canonical entries. Explicit
 * dates are in the same world calendar; never guess a cross-world conversion.
 * Political areas cannot have two overlapping owners in the same source
 * region/time. Disputed claims use the existing relationship tools instead. */
export function validateLorePlacements(set:LorePlacementSet,entries:readonly BindableLore[],plan?:WorldPlan){
 const parsed=lorePlacementSetSchema.parse(set),byId=new Map(entries.map(e=>[e.id,e]));
 const resolved=parsed.items.map(item=>{
  const entry=byId.get(item.entryId);
  if(!entry||!bindableLore(entry,parsed.realmId,item.kind))throw Error("A linked lore entry is no longer canonical, public, available or in this world.");
  const years=effectiveBindingYears(item,entry);
  if(!years)throw Error("The placement dates do not overlap the lore entry's lifetime.");
  if(plan?.landmasses?.length){
   const shape=loreOverlayDefinitions[item.kind].shape;
   if(shape==="area"&&!plan.landmasses.some(r=>boundaryWithin(item.geometry,r)))throw Error("A linked area extends outside the approved landmass.");
   if(shape==="marker"&&(!plan.landmasses.some(r=>pointInPolygon(item.geometry[0],r))||plan.lakes.some(l=>pointInPolygon(item.geometry[0],l.pts))))throw Error("A linked site is not on approved dry land.");
  }
  return {item,entry,years};
 });
 for(let i=0;i<resolved.length;i++)for(let j=i+1;j<resolved.length;j++){
  const a=resolved[i],b=resolved[j];
  if(a.item.kind!==b.item.kind||a.item.anchor!==b.item.anchor||a.years.from>b.years.to||b.years.from>a.years.to)continue;
  if(a.item.entryId===b.item.entryId)throw Error("The same entry is already linked to that anchor during this period.");
  if(a.item.kind==="political")throw Error("Overlapping political ownership for this region and era. Use separate non-overlapping dates, or record competing claims after import.");
 }
 return parsed;
}
/** Keep the natural substrate; avoid duplicate generic site/route markers
 * for proposals replaced by explicit lore placements. */
export function unboundDevelopment(draft:GuidedDraft):ProposedDevelopmentFeature[]{
 const binding=draft.loreBindings?.approved?draft.loreBindings.items:[];
 const list=approvedDevelopment(draft.development);
 const offsets={resources:0,settlements:0,infrastructure:0};
 return list.filter(p=>{
  const index=offsets[p.layer]++,kind=p.layer==="resources"?"resource":p.layer==="settlements"?"settlement":"route";
  return !binding.some(b=>b.kind===kind&&b.anchor===index);
 });
}
export type BindingRelationship={source_id:string;target_id:string;rel_type:string;valid_from:number|null;valid_to:number|null};
/** Suggestions only from explicit authored relationships to already
 * linked parents. Do not invent new lore or claim that a point is canonical.
 * Restrict to active same-world parent records, with conservative direction. */
export function relatedBindingAnchors(draft:GuidedDraft,entryId:string,kind:LoreOverlayKind,year:number|null,entries:readonly BindableLore[],edges:readonly BindingRelationship[]){
 const realm=draft.loreBindings?.realmId;if(!realm)return [];
 const child=entries.find(e=>e.id===entryId&&bindableLore(e,realm,kind));if(!child||!bindingAtYear({from:null,to:null},child,year))return [];
 const links=materializeLoreBindings(draft,true)?.items??[];
 const related=edges.filter(e=>e.source_id===entryId&&["located_within","capital_of","inhabits"].includes(e.rel_type)&&(year===null?e.valid_from===null&&e.valid_to===null:(e.valid_from===null||e.valid_from<=year)&&(e.valid_to===null||e.valid_to>=year)));
 const parents=links.filter(p=>{
  const e=entries.find(e=>e.id===p.entryId&&bindableLore(e,realm,p.kind));
  return e&&loreOverlayDefinitions[p.kind].shape==="area"&&related.some(r=>r.target_id===p.entryId)&&bindingAtYear(p,e,year);
 });
 return bindingAnchors(draft,kind).filter(a=>parents.some(p=>a.geometry.length===1?pointInPolygon(a.geometry[0],p.geometry):a.geometry.length>=3&&boundaryWithin(a.geometry,p.geometry))).map(a=>a.index);
}
