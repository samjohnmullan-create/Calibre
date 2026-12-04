import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import {automaticContextAllowed,contextEdgeActive,rankContextNeighbors} from "../world-context";
/** Bounded traversal using the caller's RLS client. Only public canonical neighbours
 * may become a frontier. Explicit roots are authorized by the calling workflow. */
export async function loadConnectedContext(db:SupabaseClient<Database>,projectId:string,seedIds:readonly string[],options:{year?:number|null;query?:string;depth?:1|2;limit?:number}={}){
 const seeds=new Set(seedIds),seen=new Set(seeds);
 let frontier=[...seeds];
 const limit=Math.max(1,Math.min(24,options.limit??24));
 type Row=Pick<Database["public"]["Tables"]["lore_entries"]["Row"],"id"|"project_id"|"name"|"type"|"summary"|"properties"|"body_text"|"is_secret"|"start_year">;
 const entries:Row[]=[];
 type Edge=Pick<Database["public"]["Tables"]["entity_relationships"]["Row"],"project_id"|"source_id"|"target_id"|"rel_type"|"valid_from"|"valid_to">;
 const relationships:Edge[]=[];
 for(let depth=0;depth<(options.depth??2)&&frontier.length&&entries.length<limit;depth++){
  const [outgoing,incoming]=await Promise.all([
   db.from("entity_relationships").select("project_id,source_id,target_id,rel_type,valid_from,valid_to").eq("project_id",projectId).in("source_id",frontier).order("id").limit(80),
   db.from("entity_relationships").select("project_id,source_id,target_id,rel_type,valid_from,valid_to").eq("project_id",projectId).in("target_id",frontier).order("id").limit(80),
  ]);
  if(outgoing.error||incoming.error)throw new Error("Connected lore could not be loaded. Please try again.");
  const edges=[...(outgoing.data??[]),...(incoming.data??[])].filter(e=>contextEdgeActive(e,projectId,options.year));
  const current=new Set(frontier);
  const candidates=[...new Set(edges.flatMap(e=>[...(current.has(e.source_id)?[e.target_id]:[]),...(current.has(e.target_id)?[e.source_id]:[])]))].filter(id=>!seen.has(id));
  if(!candidates.length)break;
  const linked=await db.from("lore_entries").select("id,project_id,name,type,summary,properties,body_text,is_secret,start_year").eq("project_id",projectId).eq("is_secret",false).in("id",candidates);
  if(linked.error)throw new Error("Connected lore could not be loaded. Please try again.");
  const selected=rankContextNeighbors((linked.data??[]).filter(e=>automaticContextAllowed(e,projectId,options.year)),options.query??"").slice(0,limit-entries.length);
  for(const id of candidates)seen.add(id);
  entries.push(...selected);frontier=selected.map(e=>e.id);
  const allowed=new Set([...seeds,...entries.map(e=>e.id)]);
  relationships.push(...edges.filter(e=>allowed.has(e.source_id)&&allowed.has(e.target_id)));
 }
 return {entries,relationships};
}
