import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {universeRequestSchema} from "@/lib/ek/universe-request";
import type {SupabaseClient} from "@supabase/supabase-js";
export const manageUniverse=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(universeRequestSchema).handler(async({data,context})=>{
 try{return await (await import("./living-universe.server")).manageUniverseRequest(context.supabase as unknown as SupabaseClient,context.userId,data);}catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Living Universe unavailable."};}
});
