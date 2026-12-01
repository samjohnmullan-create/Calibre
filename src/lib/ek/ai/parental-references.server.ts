import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { resolveParentalPair } from "@/lib/ek/parental-references";
import { identityValue } from "@/lib/ek/character-identity";
import { loadArtworkReferences,type LoadedReference } from "./artwork-reference.server";
import type { ArtworkEntry } from "@/lib/ek/artwork-reference";

export async function loadParentalReferences(db:SupabaseClient<Database>,projectId:string,childId:string,child:ArtworkEntry,ids:string[]):Promise<LoadedReference[]>{
 const {data:edges,error:edgeError}=await db.from("entity_relationships").select("source_id,target_id,rel_type").eq("project_id",projectId).eq("target_id",childId).eq("rel_type","parent_of").in("source_id",ids);
 if(edgeError)throw new Error("Could not verify biological parent links.");
 const {data:people,error}=await db.from("lore_entries").select("id,project_id,name,type,is_secret,properties,cover_path").eq("project_id",projectId).eq("is_secret",false).in("id",ids);
 if(error)throw new Error("Could not load parent identity sheets.");
 const pair=resolveParentalPair(projectId,childId,ids,edges??[],people??[]);
 if(pair[0].path===pair[1].path)throw new Error("Both parents need distinct approved face images.");
 const out:LoadedReference[]=[];
 const own=identityValue(child.properties,"_identity_face");
 if(own){
  const [face]=await loadArtworkReferences(db,projectId,childId,child,undefined,{paths:[own],limit:1});
  if(!face)throw new Error("The offspring's approved face is unavailable.");
  out.push({...face,label:"Offspring approved face"});
 }
 for(const [i,{person,path}] of pair.entries()){
  if(out.some(r=>r.path===path))throw new Error("Each family member needs a distinct approved face.");
  const source=people?.find(p=>p.id===person.id);
  if(!source)throw new Error("Parent no longer available.");
  const [face]=await loadArtworkReferences(db,projectId,person.id,source,undefined,{paths:[path],limit:1});
  if(!face)throw new Error("A parent's approved face is unavailable.");
  out.push({...face,kind:"parent",label:i===0?"Parent A":"Parent B"});
 }
 return out;
}
