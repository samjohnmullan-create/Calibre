import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {soundRequestSchema,effectPayload,supportsSoundForge} from "@/lib/ek/sound-forge";
export const soundForgeAvailability=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async()=>({effects:Boolean(process.env.ELEVENLABS_API_KEY?.trim())}));
export const generateSoundEffect=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>soundRequestSchema.parse(input))
 .handler(async({data,context})=>{
 const db=context.supabase;
 const {data:allowed,error:denied}=await db.rpc("can_edit_project",{_project:data.projectId});
 if(denied||!allowed)return {ok:false as const,error:"Only world editors can generate sounds."};
 const {data:entry,error}=await db.from("lore_entries").select("id,type").eq("project_id",data.projectId).eq("id",data.entryId).maybeSingle();
 if(error||!entry||!supportsSoundForge(entry.type))return {ok:false as const,error:"Lore entry unavailable."};
 const key=process.env.ELEVENLABS_API_KEY?.trim();
 if(!key)return {ok:false as const,error:"Sound effects provider is not configured. No coins charged."};
 const payload=effectPayload(data.brief);
 const {charged}=await import("./coins.server");
 return charged(context.userId,"write",async()=>(await import("./sound-provider.server")).executePreparedSound(payload,key));
});
