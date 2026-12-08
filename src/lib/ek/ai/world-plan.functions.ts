import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {worldPlanningInputSchema} from "../world-planning-input";
export const planWorld=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((d:unknown)=>worldPlanningInputSchema.parse(d))
 .handler(async({data,context})=>{
  const {prepareWorldPlanning,executeWorldPlanning}=await import("./world-plan-prepared.server");
  return (await import("./coins.server")).charged(context.userId,"write",async mode=>{
   const prepared=await prepareWorldPlanning(context.supabase,data);
   if(!prepared.ok)return prepared;
   return executeWorldPlanning(prepared.payload,mode);
  });
 });
