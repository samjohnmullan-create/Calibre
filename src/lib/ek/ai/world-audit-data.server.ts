import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import {readAllPages} from "../pagination";
import {scopedAuditData,type AuditData} from "../world-audit";
import type {AuditSource} from "../world-audit-reasoning";
import {createHash} from "node:crypto";
type Page<T>={data:T[]|null;error:unknown};
const pages=<T,>(read:(offset:number,end:number)=>PromiseLike<Page<T>>)=>readAllPages(async(offset,size)=>{const {data,error}=await read(offset,offset+size-1);if(error)throw new Error("A project data source could not be read.");return data??[];},200);
export async function loadWorldAudit(db:SupabaseClient<Database>,projectId:string):Promise<AuditData>{
 const [entries,relationships,maps,features,chapters,books,realms,eras,gallery]=await Promise.all([
 pages<AuditData["entries"][number]>((a,b)=>db.from("lore_entries").select("id,project_id,name,type,summary,body_text,properties,start_year,end_year,mentions,realm_id,cover_path,is_secret,updated_at,tags").eq("project_id",projectId).order("id").range(a,b)),
 pages<AuditData["relationships"][number]>((a,b)=>db.from("entity_relationships").select("id,project_id,source_id,target_id,rel_type,valid_from,valid_to,notes").eq("project_id",projectId).order("id").range(a,b)),
 pages<AuditData["maps"][number]>((a,b)=>db.from("maps").select("id,project_id,name,description,parent_map_id,realm_id,image_path,coverage,transform,calibration_status,span_km,width,height,lore_entry_id").eq("project_id",projectId).order("id").range(a,b)),
 pages<AuditData["features"][number]>((a,b)=>db.from("map_features").select("id,project_id,map_id,lore_entry_id,kind,label,note,geometry,valid_from,valid_to,is_secret").eq("project_id",projectId).order("id").range(a,b)),
 pages<AuditData["chapters"][number]>((a,b)=>db.from("chapters").select("id,project_id,manuscript_id,title,summary,recap,content_text,year,location_id,pov_character_id,mentions,updated_at").eq("project_id",projectId).order("id").range(a,b)),
 pages<AuditData["books"][number]>((a,b)=>db.from("manuscripts").select("id,project_id,title,synopsis,updated_at").eq("project_id",projectId).order("id").range(a,b)),
 pages<AuditData["realms"][number]>((a,b)=>db.from("realms").select("id,project_id,name,description,parent_realm_id,kind").eq("project_id",projectId).order("id").range(a,b)),
 pages<AuditData["eras"][number]>((a,b)=>db.from("eras").select("id,project_id,name,description,start_year,end_year").eq("project_id",projectId).order("id").range(a,b)),
 pages<AuditData["gallery"][number]>((a,b)=>db.from("lore_gallery_images").select("id,project_id,lore_entry_id,caption,storage_path").eq("project_id",projectId).order("id").range(a,b))
 ]);
 return scopedAuditData({projectId,entries,relationships,maps,features,chapters,books,realms,eras,gallery});
}
export function auditHash(value:unknown){return createHash("sha256").update(JSON.stringify(value)).digest("hex");}
export function sourceVersions(sources:readonly AuditSource[]){return sources.map(s=>({id:s.id,version:auditHash(s)}));}
