import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {coastlineLoreScope,silhouetteLoreText,silhouetteSettingsSchema,silhouetteSuggestionSchema} from "../atlas-silhouette-lore";
export const planAtlasSilhouetteSettings=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({projectId:z.string().uuid(),focusEntryId:z.string().uuid().nullable(),brief:z.string().max(1000),defaults:silhouetteSettingsSchema}))
 .handler(async({data,context})=>{
  try{
   const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
   if(role.error||role.data!==true)throw Error("Only world owners and editors may plan Atlas geography.");
   const {data:rows,error}=await context.supabase.from("lore_entries").select("id,type,name,realm_id,summary,is_secret,properties").eq("project_id",data.projectId).eq("is_secret",false).in("type",["world","continent"]).order("name").limit(250);
   if(error)throw Error("Could not read coastline lore.");
   const selected=coastlineLoreScope(rows??[],data.focusEntryId);
   if(!selected.length)throw Error("Choose a world with readable continent lore first.");
   const {charged}=await import("./coins.server");
   const {runStructured}=await import("./seed.server");
   const {modelFor,effortFor}=await import("../spark-modes");
   return await charged(context.userId,"write",async mode=>{
    const settings=await runStructured(silhouetteSuggestionSchema,
     "Suggest ONLY settings for a new original fictional continent silhouette. Return a major continent count, broad land/sea balance, independently chosen poles, continental arrangement and island preference. Land poles count toward continents. Do not draw a map or plan terrain, kingdoms, borders, rivers, biomes, settlements or artwork. Respect explicit world/continent lore; keep supplied defaults where lore is silent. Never reproduce Earth. Briefly identify how the lore informed the settings and any uncertainty.",
     "Current defaults: "+JSON.stringify(data.defaults)+"\nAuthor direction: "+data.brief+"\nWorld and continent lore only:\n"+silhouetteLoreText(selected),
     null,modelFor("write",mode),effortFor(mode),{label:"atlas silhouette settings",maxTokens:1500});
    return {ok:true as const,settings};
   });
  }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not suggest silhouette settings."};}
 });
