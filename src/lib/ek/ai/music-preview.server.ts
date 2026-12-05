import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import type {z} from "zod";
import {musicRequestSchema,supportsMusicForge} from "@/lib/ek/music-forge";

/** Shared server implementation, tested directly without a paid provider request. */
export async function generateMusicPreview(data:z.infer<typeof musicRequestSchema>,db:SupabaseClient<Database>,userId:string){
 const {data:edit,error:denied}=await db.rpc("can_edit_project",{_project:data.projectId});
 if(denied||!edit)return {ok:false as const,error:"Only world editors can generate music."};
 const {data:entry,error}=await db.from("lore_entries").select("id,type").eq("project_id",data.projectId).eq("id",data.entryId).maybeSingle();
 if(error||!entry||!supportsMusicForge(entry.type))return {ok:false as const,error:"Lore entry unavailable."};
 const key=process.env.OPENROUTER_API_KEY?.trim();
 if(!key)return {ok:false as const,error:"Music provider is not configured. No coins charged."};
 const {charged}=await import("./coins.server");
 return charged(userId,"write",async()=>(await import("./music-provider.server")).executePreparedMusic({prompt:data.prompt},key));
}
