import {isCanonical} from "./canon-status";
import {regionBoundaryWithin} from "./atlas-region-vectors";
import {pointInPolygon} from "./geometry";
import type {WorldPlan} from "./world-plan";
import type {ProposedRegion} from "./world-regions";
import {approvedDevelopment,type ProposedDevelopmentFeature,type GuidedDevelopment} from "./atlas-overlay-proposals";

import {loreOverlayDefinitions,lorePlacementSetSchema,type LoreOverlayKind,type LoreBinding,type LorePlacementSet,type BindableLore,type LoreAnchor,type LoreBindings} from "./atlas-lore-binding-schema";
export * from "./atlas-lore-binding-schema";
type BindingDraft={physical:WorldPlan|null;regions?:ProposedRegion[];regionsApproved?:boolean;development?:GuidedDevelopment;loreBindings?:LoreBindings};
export function bindableLore(entry:BindableLore,realmId:string,kind?:LoreOverlayKind){
 return entry.realm_id===realmId&&!entry.is_secret&&isCanonical(entry.properties)&&(!kind||loreOverlayDefinitions[kind].types.includes(entry.type));
}
export function bindingAnchors(draft:Pick<BindingDraft,"physical"|"regions"|"regionsApproved"|"development">,kind:LoreOverlayKind):LoreAnchor[]{
 const shape=loreOverlayDefinitions[kind].shape;
 if(kind==="continent")return (draft.physical?.landmasses??[]).map((geometry,index)=>({index,label:"Landmass outline "+(index+1),geometry}));
 if(shape==="area")return draft.regionsApproved?(draft.regions??[]).map((r,index)=>({index,label:r.label,geometry:r.geometry})):[];
 const layer=kind==="settlement"?"settlements":kind==="resource"?"resources":"infrastructure";
 if(!draft.development?.approved.includes(layer))return [];
 return (draft.development[layer]??[]).map((r,index)=>({index,label:r.label,geometry:r.geometry}));
}
export function materializeLoreBindings(draft:BindingDraft,includeOpen=false):LorePlacementSet|undefined{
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
   if(shape==="area"&&!plan.landmasses.some(r=>regionBoundaryWithin(item.geometry,r)))throw Error("A linked area extends outside the approved landmass.");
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
export function unboundDevelopment(draft:BindingDraft):ProposedDevelopmentFeature[]{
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
export function relatedBindingAnchors(draft:BindingDraft,entryId:string,kind:LoreOverlayKind,year:number|null,entries:readonly BindableLore[],edges:readonly BindingRelationship[]){
 const realm=draft.loreBindings?.realmId;if(!realm)return [];
 const child=entries.find(e=>e.id===entryId&&bindableLore(e,realm,kind));if(!child||!bindingAtYear({from:null,to:null},child,year))return [];
 const links=materializeLoreBindings(draft,true)?.items??[];
 const related=edges.filter(e=>e.source_id===entryId&&["located_within","capital_of","inhabits"].includes(e.rel_type)&&(year===null?e.valid_from===null&&e.valid_to===null:(e.valid_from===null||e.valid_from<=year)&&(e.valid_to===null||e.valid_to>=year)));
 const parents=links.filter(p=>{
  const e=entries.find(e=>e.id===p.entryId&&bindableLore(e,realm,p.kind));
  return e&&loreOverlayDefinitions[p.kind].shape==="area"&&related.some(r=>r.target_id===p.entryId)&&bindingAtYear(p,e,year);
 });
 return bindingAnchors(draft,kind).filter(a=>parents.some(p=>a.geometry.length===1?pointInPolygon(a.geometry[0],p.geometry):a.geometry.length>=3&&regionBoundaryWithin(a.geometry,p.geometry))).map(a=>a.index);
}

/** Preserve unrelated approved geography links when a later source layer is reopened. */
export function retainLoreBindings(bindings:LoreBindings|undefined,removed:readonly LoreOverlayKind[]):LoreBindings|undefined{
 if(!bindings)return undefined;const items=bindings.items.filter(b=>!removed.includes(b.kind));return {...bindings,items,approved:bindings.approved&&items.length===bindings.items.length};
}
