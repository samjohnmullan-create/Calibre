import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import type {JSONContent} from "@tiptap/react";
import {readAllPages} from "../pagination";
import {characterStoryText} from "../character-draft";
import {safeReviewFacts,specialistReviewContext} from "../specialist-review";
import {authoredContextFacts,automaticContextAllowed} from "../world-context";
import {speciesMemberContainment} from "../species-link-keys";
import {readRaces,selectedRaceId} from "../species-races";
import {canonState} from "../canon-status";
import {loadConnectedContext} from "./connected-context.server";
import {populationContextCandidates,packPopulationSources,evidenceSource,type PopulationSource,type PopulationContextReport} from "../species-group-context";
type Entry=Database["public"]["Tables"]["lore_entries"]["Row"];
type Root=Pick<Entry,"id"|"name"|"type"|"summary"|"properties"|"body"|"body_text"|"mentions"|"realm_id"|"start_year"|"end_year"|"updated_at">;
// Never use the cached plain text when a rich document is available; it may
// contain sections intentionally marked secret by the author.
const textOf=(e:Pick<Entry,"body"|"body_text">)=>e.body?characterStoryText(e.body as JSONContent):e.body_text??"";
const factsOf=(properties:unknown)=>authoredContextFacts(safeReviewFacts(properties));
const byId=(a:{id:string},b:{id:string})=>a.id.localeCompare(b.id);
const CONTEXT_LIMIT=36;
export async function preparePopulationContext(db:SupabaseClient<Database>,projectId:string,root:Root,brief:string){
 const [catalog,members,graph,realms]=await Promise.all([
  readAllPages(async(offset,size)=>{const r=await db.from("lore_entries").select("id,name,type,summary,mentions,realm_id").eq("project_id",projectId).eq("is_secret",false).order("id").range(offset,offset+size-1);if(r.error)throw Error("The lore catalogue could not be read.");return r.data??[];}),
  readAllPages(async(offset,size)=>{const r=await db.from("lore_entries").select("id,project_id,name,type,summary,properties,is_secret,start_year").eq("project_id",projectId).eq("is_secret",false).in("type",["character","ruler"]).contains("properties",speciesMemberContainment(root.id)).order("id").range(offset,offset+size-1);if(r.error)throw Error("Recorded species members could not be read.");return r.data??[];}),
  loadConnectedContext(db,projectId,[root.id],{query:root.name+" "+brief,limit:24}),
  readAllPages(async(offset,size)=>{const r=await db.from("realms").select("id,name").eq("project_id",projectId).order("id").range(offset,offset+size-1);if(r.error)throw Error("World names could not be read.");return r.data??[];})
 ]);
 const eligibleMembers=members.filter(m=>automaticContextAllowed(m,projectId));
 const rootFacts=factsOf(root.properties),rootText=textOf(root);
 const memberGraph=eligibleMembers.length?await loadConnectedContext(db,projectId,eligibleMembers.slice(0,8).map(m=>m.id),{query:root.name+" "+brief,limit:24,depth:1}):{entries:[],relationships:[]};
 const candidates=populationContextCandidates(catalog,root,[root.summary??"",rootText,...rootFacts.map(f=>f.value)].join("\n"),eligibleMembers.map(m=>m.id),graph.entries.map(e=>e.id),memberGraph.entries.map(e=>e.id),brief);
 // Fetch real saved records; a name match alone never overrides permission or
 // canon restrictions. Limit database and provider work independently.
 const requested=candidates.slice(0,72),rank=new Map(requested.map((r,i)=>[r.id,i]));
 const rows=requested.length?await db.from("lore_entries").select("id,project_id,name,type,summary,properties,body,body_text,is_secret,realm_id,start_year,end_year,updated_at").eq("project_id",projectId).eq("is_secret",false).in("id",requested.map(r=>r.id)):{data:[],error:null};
 if(rows.error)throw Error("Relevant population lore could not be loaded.");
 const usable=(rows.data??[]).filter(e=>automaticContextAllowed(e,projectId)).sort((a,b)=>(rank.get(a.id)??999)-(rank.get(b.id)??999)).slice(0,CONTEXT_LIMIT);
 const groupNames=new Map(readRaces(root.properties).map(g=>[g.id,g.name]));
 const memberIds=new Set(eligibleMembers.map(m=>m.id));
 const records:PopulationSource[]=usable.map(e=>{
  const facts=factsOf(e.properties),deepDive=facts.filter(f=>f.key.startsWith("Deep dive · "));
  const selected=memberIds.has(e.id)?groupNames.get(selectedRaceId(e.properties)):undefined;
  return {id:e.id,name:e.name,type:e.type,reasons:requested.find(r=>r.id===e.id)?.reasons??[],summary:e.summary,body_text:textOf(e),properties:[...facts.filter(f=>!f.key.startsWith("Deep dive · ")),...(memberIds.has(e.id)?[{key:"Recorded species membership",value:root.name}]:[]),...(selected?[{key:"Recorded population",value:selected}]:[])],deepDive,realmId:e.realm_id,startYear:e.start_year,endYear:e.end_year};
 });
 const packed=packPopulationSources(records,85000,root.name+" "+brief+" habitat migration history region ancestry ecology culture");
 const visibleIds=[root.id,...packed.records.map(r=>r.id)],allowed=new Set(visibleIds);
 const names=new Map([[root.id,root.name],...packed.records.map(r=>[r.id,r.name] as const)]);
 const relatedEdges=await db.from("entity_relationships").select("source_id,target_id,rel_type,valid_from,valid_to,notes").eq("project_id",projectId).in("source_id",visibleIds).in("target_id",visibleIds).order("id").limit(121);
 if(relatedEdges.error)throw Error("Relevant relationships could not be read.");
 const edges=(relatedEdges.data??[]).filter(r=>allowed.has(r.source_id)&&allowed.has(r.target_id)).slice(0,120);
 const relationshipText=edges.map(r=>({sourceId:r.source_id,targetId:r.target_id,text:names.get(r.source_id)+" · "+r.rel_type.replaceAll("_"," ")+" · "+names.get(r.target_id)+(r.valid_from!=null||r.valid_to!=null?" (recorded local years "+(r.valid_from??"unspecified")+"–"+(r.valid_to??"unspecified")+")":"")+(r.notes?.trim()?" · "+r.notes.trim().slice(0,1200):"")}));
 const rootContext={id:root.id,name:root.name,type:root.type,canon:canonState(root.properties),summary:root.summary,text:rootText,properties:rootFacts,specialists:specialistReviewContext(root.properties,visibleIds),existingGroups:readRaces(root.properties).map(g=>({name:g.name,kind:g.kind,description:g.description,traits:factsOf(g.properties)})),realmId:root.realm_id,startYear:root.start_year,endYear:root.end_year};
 const context={species:rootContext,related:packed.records,relationships:relationshipText,worlds:realms.filter(r=>r.id===root.realm_id||packed.records.some(e=>e.realmId===r.id))};
 const omitted=Math.max(0,candidates.length-packed.records.length);
 const report:PopulationContextReport={sources:[{id:root.id,name:root.name,type:root.type,reasons:["Parent species (explicit source)"],partial:false,omittedFacts:0},...packed.report],matched:candidates.length,omitted,notes:[
  "Related lore is restricted to readable, established-canon, non-secret entries. Name matches are contextual leads, not proof of membership. Personal traits are examples, not group-wide biology.",
  "Dates are local to their recorded worlds; do not assume different world calendars are aligned.",
  ...(omitted?["Some matching entries were unavailable, non-canonical or outside the bounded retrieval budget."]:[]),
  ...((relatedEdges.data?.length??0)>120?["Only the first 120 relationships among supplied entries were included."]:[]),
  ...(edges.some(e=>(e.notes?.trim().length??0)>1200)?["Long relationship notes were limited to 1,200 characters each."]:[]),
  ...(eligibleMembers.length>8?["Neighbour traversal starts from up to eight recorded members; other members remain eligible source entries."]:[]),
  ...(packed.report.some(r=>r.partial)?["Some related entries were supplied with partial facts or prose because of the context budget."]:[]),
 ]};
 const evidence=[
  evidenceSource({...rootContext,body_text:rootText},relationshipText.filter(r=>r.sourceId===root.id||r.targetId===root.id).map(r=>r.text)),
  ...packed.records.map(r=>evidenceSource(r,relationshipText.filter(edge=>edge.sourceId===r.id||edge.targetId===r.id).map(edge=>edge.text)))
 ];
 // Check source revisions after the model returns. Do not persist secrets or
 // provider inputs in the review result; only checked source quotes are returned.
 const revisions=[{id:root.id,updated_at:root.updated_at},...usable.filter(r=>allowed.has(r.id)).map(r=>({id:r.id,updated_at:r.updated_at}))].sort(byId);
 return {context,report,evidence,revisions};
}
export async function confirmPopulationContext(db:SupabaseClient<Database>,projectId:string,revisions:readonly {id:string;updated_at:string}[]){
 const r=await db.from("lore_entries").select("id,updated_at,is_secret").eq("project_id",projectId).in("id",revisions.map(e=>e.id));
 if(r.error||!r.data)return false;
 const current=new Map(r.data.map(e=>[e.id,e]));
 return revisions.every(e=>current.get(e.id)?.updated_at===e.updated_at);
}
