import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { selectedSpeciesId, type VisualLoreEntry } from "@/lib/ek/visual-lore";
/** Caller RLS plus same-world/type checks. Never use an admin client or trust a supplied species description. */
export async function loadVisualSpecies(db:SupabaseClient<Database>,projectId:string,entry:VisualLoreEntry){
  if(!["character","ruler"].includes(entry.type??""))return null;
  const id=selectedSpeciesId(entry.properties);
  if(!id)return null;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw new Error("The linked species is invalid. Select it again in the character profile.");
  const {data,error}=await db.from("lore_entries").select("id,name,type,summary,properties,body_text,cover_path").eq("project_id",projectId).eq("id",id).eq("type","species").maybeSingle();
  if(error||!data)throw new Error("The linked species is missing or inaccessible. Select another species before generating.");
  return data;
}
