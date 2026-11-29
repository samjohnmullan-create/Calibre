import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { portraitLoras } from "./portrait-loras";

const db = () => supabaseAdmin as unknown as SupabaseClient;
export async function activePortraitLibrary() {
  const {data,error} = await db().from("spark_lora_settings").select("id,enabled,strength");
  if(error) throw new Error("Spark enhancement settings unavailable.");
  const settings = new Map((data ?? []).map(r=>[r.id,r]));
  return portraitLoras.map(l=>({...l,enabled:settings.get(l.id)?.enabled ?? true,strength:Number(settings.get(l.id)?.strength ?? l.strength)}));
}
export async function savePortraitSetting(id:string,enabled:boolean,strength:number) {
  if(!portraitLoras.some(l=>l.id===id)) throw new Error("Unknown enhancement.");
  const {error}=await db().from("spark_lora_settings").upsert({id,enabled,strength,updated_at:new Date().toISOString()});
  if(error) throw new Error("Could not save enhancement.");
}
export async function listCandidates() {
  const {data,error}=await db().from("spark_lora_candidates").select("*").order("created_at",{ascending:false}).limit(100);
  if(error) throw new Error("Could not load review queue.");
  return data ?? [];
}
export async function submitCandidate(candidate:{label:string;source_url:string;family:string;notes:string}) {
  // Store a review request only: do not fetch arbitrary URLs, install weights or execute repository code.
  const url=new URL(candidate.source_url);
  if(url.protocol!=="https:" || !["huggingface.co","civitai.com"].includes(url.hostname) || url.username || url.password || url.port || url.search || url.hash) throw new Error("Use a public model page URL from an approved host, without query parameters.");
  const {error}=await db().from("spark_lora_candidates").insert(candidate);
  if(error) throw new Error("Could not submit model for review.");
}
export async function removeCandidate(id:string) {
  const {error}=await db().from("spark_lora_candidates").delete().eq("id",id);
  if(error) throw new Error("Could not remove review request.");
}
