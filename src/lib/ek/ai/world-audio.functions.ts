import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
// Rollout flag is separate from the code deployment. Turn on only after validating the private bucket and RLS.
export const worldAudioAvailability=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async()=>({enabled:process.env.WORLD_AUDIO_ENABLED==="true"}));
