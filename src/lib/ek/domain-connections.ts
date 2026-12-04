import {isCanonical} from "./canon-status";
import {contextEdgeActive} from "./world-context";
export type Domain="faith"|"ecology"|"artisan"|"commerce";
const living=["flora","fauna","species"] as const;
const habitat=["biome","region","territory","landmark"] as const;
const makers=["character","ruler","faction","civilisation"] as const;
const works=["artefact","instrument","landmark","settlement"] as const;
export const commerceTypes=["kingdom","settlement","region","territory","civilisation","faction","road"] as const;
const markets=["kingdom","settlement","region","territory","civilisation","faction"] as const;
type Rule={key:string;source:readonly string[];target:readonly string[]};
export const DOMAIN_RULES:Record<Domain,readonly Rule[]>={
 faith:[
 {key:"worships",source:["religion","civilisation","faction","character","ruler"],target:["deity"]},
 {key:"has_sacred_site",source:["religion","deity"],target:["landmark","settlement","region"]},
 {key:"has_sacred_text",source:["religion","deity"],target:["lore","story","artefact"]},
 {key:"has_myth",source:["religion","deity"],target:["lore","story","event"]},
 {key:"branched_from",source:["religion"],target:["religion"]},
 {key:"patron_of",source:["deity"],target:["civilisation","faction","settlement"]},
 {key:"rival_of",source:["deity"],target:["deity"]},
 ],
 ecology:[
 {key:"feeds_on",source:["fauna","species"],target:living},
 {key:"pollinates",source:["fauna","species"],target:["flora"]},
 {key:"disperses_seeds_of",source:["fauna","species"],target:["flora"]},
 {key:"competes_with",source:living,target:living},
 {key:"symbiotic_with",source:living,target:living},
 {key:"inhabits",source:living,target:habitat},
 ],
 artisan:[
 {key:"created",source:makers,target:works},
 {key:"owns",source:makers,target:["artefact","instrument","landmark"]},
 {key:"commissioned",source:makers,target:works},
 {key:"crafted_in",source:["artefact","instrument"],target:["settlement","landmark","region"]},
 {key:"located_within",source:["landmark","settlement"],target:["settlement","region","kingdom","territory"]},
 {key:"architectural_tradition_of",source:["settlement","landmark"],target:["civilisation","faction"]},
 ],
 commerce:[
 {key:"trades_with",source:markets,target:markets},
 {key:"supplies",source:markets,target:markets},
 {key:"connects",source:["road"],target:["settlement","region","kingdom","territory","landmark"]},
 ],
};
type Entry={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown;start_year?:number|null};
type Edge={project_id:string;source_id:string;target_id:string;rel_type:string;valid_from?:number|null;valid_to?:number|null};
export function domainEligible<T extends Entry>(entries:readonly T[],projectId:string,year?:number){return entries.filter(e=>e.project_id===projectId&&!e.is_secret&&isCanonical(e.properties)&&(year===undefined||e.start_year==null||e.start_year<=year));}
export function domainOptions(domain:Domain,type:string){return DOMAIN_RULES[domain].flatMap(rule=>[...(rule.source.includes(type)?[{key:rule.key,direction:"out" as const,types:rule.target}]:[]),...(rule.target.includes(type)?[{key:rule.key,direction:"in" as const,types:rule.source}]:[])]);}
export function domainPairAllowed(domain:Domain,source:Entry,target:Entry,projectId:string,relation:string){
 return source.id!==target.id&&domainEligible([source,target],projectId).length===2&&DOMAIN_RULES[domain].some(r=>r.key===relation&&r.source.includes(source.type)&&r.target.includes(target.type));
}
export function domainLinks<T extends Entry,E extends Edge>(domain:Domain,subject:T,entries:readonly T[],edges:readonly E[],projectId:string,year?:number){
 const byId=new Map(domainEligible(entries,projectId,year).map(e=>[e.id,e]));
 if(!domainEligible([subject],projectId,year).length)return [];
 return edges.flatMap(edge=>{
  if(!contextEdgeActive(edge,projectId,year)||!DOMAIN_RULES[domain].some(r=>r.key===edge.rel_type))return [];
  const incoming=edge.target_id===subject.id;
  if(!incoming&&edge.source_id!==subject.id)return [];
  const other=byId.get(incoming?edge.source_id:edge.target_id);
  if(!other)return [];
  const source=incoming?other:subject,target=incoming?subject:other;
  if(!domainPairAllowed(domain,source,target,projectId,edge.rel_type))return [];
  return [{edge,other,incoming}];
 });
}
export function habitatNetwork<T extends Entry,E extends Edge>(subject:T,entries:readonly T[],edges:readonly E[],projectId:string,year?:number){
 if(!habitat.includes(subject.type as typeof habitat[number])||!domainEligible([subject],projectId,year).length)return {inhabitants:[] as T[],interactions:[] as {edge:E;source:T;target:T}[]};
 const inhabitants=[...new Map(domainLinks("ecology",subject,entries,edges,projectId,year).filter(r=>r.incoming&&r.edge.rel_type==="inhabits").map(r=>[r.other.id,r.other])).values()];
 const byId=new Map(inhabitants.map(e=>[e.id,e]));
 const interactions=edges.flatMap(edge=>{const source=byId.get(edge.source_id),target=byId.get(edge.target_id);return source&&target&&contextEdgeActive(edge,projectId,year)&&domainPairAllowed("ecology",source,target,projectId,edge.rel_type)?[{edge,source,target}]:[];});
 return {inhabitants,interactions};
}
export function parseRelationshipYears(from:string,to:string){const parse=(s:string)=>{if(!s.trim())return null;const n=Number(s);if(!Number.isSafeInteger(n)||Math.abs(n)>1000000000)throw new Error("Enter whole-number world years.");return n;};const valid_from=parse(from),valid_to=parse(to);if(valid_from!==null&&valid_to!==null&&valid_from>valid_to)throw new Error("End year cannot precede start year.");return {valid_from,valid_to};}
