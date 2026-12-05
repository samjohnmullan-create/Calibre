import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {musicRequestSchema} from "@/lib/ek/music-forge";
export const generateMusicClip=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>musicRequestSchema.parse(input)).handler(async({data,context})=>(await import("./music-preview.server")).generateMusicPreview(data,context.supabase,context.userId));
