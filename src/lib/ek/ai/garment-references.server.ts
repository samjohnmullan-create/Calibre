import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import {resolveGarmentArtwork} from "@/lib/ek/garment-references";
import {wardrobeAssetKind} from "@/lib/ek/wardrobe";
import {loadArtworkReferences,type LoadedReference} from "./artwork-reference.server";

export async function loadGarmentReferences(db:SupabaseClient<Database>,projectId:string,ids:string[],limit:number):Promise<LoadedReference[]>{
 if(!ids.length)return [];
 if(ids.length>limit||new Set(ids).size!==ids.length)throw new Error("Too many garment references for this model.");
 const {data,error}=await db.from("lore_entries").select("id,project_id,name,type,properties,is_secret,cover_path").eq("project_id",projectId).eq("type","artefact").eq("is_secret",false).in("id",ids);
 if(error)throw new Error("Could not check garment artwork.");
 const selected=resolveGarmentArtwork(data??[],ids,projectId,limit);
 const refs:LoadedReference[]=[];
 for(const item of selected){
  const [ref]=await loadArtworkReferences(db,projectId,item.id,item,undefined,{paths:[item.cover_path!],limit:1});
  if(!ref)throw new Error("Selected garment artwork could not be loaded.");
  if(refs.some(r=>r.path===ref.path))throw new Error("Choose distinct garment artwork images.");
  refs.push({...ref,kind:"garment",label:(wardrobeAssetKind(item.properties)==="outfit"?"Outfit collection: ":"Garment: ")+item.name});
 }
 return refs;
}
