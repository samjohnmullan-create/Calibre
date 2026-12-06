import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import {readAllPages} from "./pagination";
type Tables=Database["public"]["Tables"];
export type ProjectChronology={realms:Pick<Tables["realms"]["Row"],"id"|"name">[];calendars:Tables["calendars"]["Row"][];anchors:Tables["chronology_anchors"]["Row"][]};
export async function loadProjectChronology(db:SupabaseClient<Database>,projectId:string):Promise<ProjectChronology>{
 const [realms,calendars,anchors]=await Promise.all([
  readAllPages(async(offset,size)=>{const r=await db.from("realms").select("id,name").eq("project_id",projectId).order("id").range(offset,offset+size-1);if(r.error)throw new Error("World calendars could not be read.");return r.data;}),
  readAllPages(async(offset,size)=>{const r=await db.from("calendars").select("*").eq("project_id",projectId).order("created_at").order("id").range(offset,offset+size-1);if(r.error)throw new Error("Calendars could not be read.");return r.data;}),
  readAllPages(async(offset,size)=>{const r=await db.from("chronology_anchors").select("*").eq("project_id",projectId).order("left_realm_id").order("right_realm_id").range(offset,offset+size-1);if(r.error)throw new Error("Temporal anchors could not be read.");return r.data;})
 ]);
 return {realms,calendars,anchors};
}
