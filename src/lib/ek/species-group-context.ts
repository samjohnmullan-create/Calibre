import {z} from "zod";
import {groupDraftOutput,type GroupPlan} from "./species-group-draft";
import {budgetLoreRecords} from "./world-context";

export type PopulationCatalogRow={id:string;name:string;type:string;summary?:string|null;mentions?:readonly string[]|null;realm_id?:string|null};
export type PopulationContextCandidate={id:string;reasons:string[];priority:number};
const norm=(s:string)=>s.normalize("NFKC").trim().toLowerCase();
const escapeRegExp=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
function namedIn(name:string,text:string){
 const value=norm(name);
 if(value.length<4)return false;
 return new RegExp("(^|[^\\p{L}\\p{N}])"+escapeRegExp(value)+"(?=$|[^\\p{L}\\p{N}])","u").test(text);
}
const relevantTypes=new Set(["world","continent","kingdom","region","territory","settlement","landmark","biome","road","civilisation","culture","faction","language","event","species","character","ruler","deity","religion"]);
/** Ranking is a retrieval aid, not a claim of a relationship. Only verified
 * saved links, explicit membership, or exact name mentions establish eligibility. */
export function populationContextCandidates(catalog:readonly PopulationCatalogRow[],root:PopulationCatalogRow,rootText:string,memberIds:readonly string[],linkedIds:readonly string[],memberLinkedIds:readonly string[],brief=""):PopulationContextCandidate[]{
 const members=new Set(memberIds),linked=new Set(linkedIds),memberLinked=new Set(memberLinkedIds),mentioned=new Set(root.mentions??[]);
 const text=norm(rootText),direction=norm(brief);
 return catalog.flatMap(row=>{
  if(row.id===root.id)return [];
  const reasons:string[]=[];let priority=0;
  function add(reason:string,score:number){reasons.push(reason);priority=Math.max(priority,score);}
  if(mentioned.has(row.id))add("Mentioned by species",110);
  if(row.mentions?.includes(root.id))add("Mentions this species",108);
  if(linked.has(row.id))add("Connected lore",100);
  if(members.has(row.id))add("Recorded species member",96);
  if(memberLinked.has(row.id))add("Connected to a recorded member",86);
  if(namedIn(row.name,text))add("Named in species lore",94);
  if(namedIn(root.name,norm(row.summary??"")))add("Species named in summary",90);
  if(direction&&namedIn(row.name,direction))add("Named in creator direction",92);
  if(!reasons.length)return [];
  // Prefer geographical and historical context without excluding explicitly
  // connected other lore types.
  return [{id:row.id,reasons,priority:priority+(relevantTypes.has(row.type)?3:0)}];
 }).sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id));
}
const sourceEvidence=z.object({sourceId:z.string().max(120),quote:z.string().trim().min(8).max(400)}).strict();
export const groundedGroupDraftOutput=groupDraftOutput.extend({
 groups:z.array(groupDraftOutput.shape.groups.element.extend({rationale:z.string().max(1200),evidence:z.array(sourceEvidence).max(6),creativeAssumptions:z.array(z.string().max(600)).max(6)})).max(8)
});
export type GroundedGroupDraft=z.infer<typeof groundedGroupDraftOutput>;
export type PopulationSource={id:string;name:string;type:string;reasons:string[];summary?:string|null;body_text?:string|null;properties:{key:string;value:string}[];deepDive:{key:string;value:string}[];realmId?:string|null;startYear?:number|null;endYear?:number|null};
export type PopulationContextReport={sources:{id:string;name:string;type:string;reasons:string[];partial:boolean;omittedFacts:number}[];matched:number;omitted:number;notes:string[]};
export type PopulationGrounding=PopulationContextReport&{groups:{id:string;rationale:string;evidence:{sourceId:string;name:string;type:string;quote:string}[];creativeAssumptions:string[]}[]};
export function packPopulationSources(records:PopulationSource[],maxBytes:number,query:string){
 const packed=budgetLoreRecords(records,maxBytes,query);
 const byId=new Map(records.map(r=>[r.id,r]));
 return {records:packed.records.map(r=>({...r,realmId:byId.get(r.id)?.realmId,startYear:byId.get(r.id)?.startYear,endYear:byId.get(r.id)?.endYear,reasons:byId.get(r.id)?.reasons??[]})),report:packed.records.map(r=>({id:r.id,name:r.name,type:r.type,reasons:byId.get(r.id)?.reasons??[],partial:r.partial,omittedFacts:r.omittedFacts})),omitted:packed.omittedRecords};
}
export type EvidenceSource={id:string;name:string;type:string;passages:readonly string[]};
export function evidenceSource(record:{id:string;name:string;type:string;summary?:string|null;body_text?:string|null;properties?:readonly {key:string;value:string}[];deepDive?:readonly {key:string;value:string}[]},extra:readonly string[]=[]):EvidenceSource{
 return {id:record.id,name:record.name,type:record.type,passages:[record.summary??"",record.body_text??"",...(record.properties??[]).map(p=>p.key+": "+p.value),...(record.deepDive??[]).map(p=>p.key+": "+p.value),...extra].filter(v=>v.trim())};
}
/** Evidence is accepted only when it is a verbatim quote from a source actually
 * sent to the model. A verified quote is not proof of the model's inference. */
export function groundPopulationPlan(plan:GroupPlan,output:GroundedGroupDraft,report:PopulationContextReport,sources:readonly EvidenceSource[]):PopulationGrounding{
 const lookup=new Map(sources.map(s=>[s.id,s]));
 const warnings:string[]=[];
 const groups=plan.groups.map(g=>{
  const model=output.groups.find(r=>norm(r.name)===norm(g.name));
  const evidence:{sourceId:string;name:string;type:string;quote:string}[]=[];
  const seen=new Set<string>();
  for(const claim of model?.evidence??[]){
   const source=lookup.get(claim.sourceId),quote=claim.quote.trim(),key=claim.sourceId+":"+quote;
   if(seen.has(key))continue;
   if(!source||!source.passages.some(p=>p.includes(quote))){warnings.push(g.name+": an unsupported source quotation was omitted.");continue;}
   seen.add(key);evidence.push({sourceId:source.id,name:source.name,type:source.type,quote});
  }
  return {id:g.id,rationale:model?.rationale.trim()??"",evidence,creativeAssumptions:model?.creativeAssumptions.filter(a=>a.trim())??[]};
 });
 return {...report,notes:[...report.notes,...new Set(warnings)],groups};
}
