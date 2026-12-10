import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {z} from "zod";
import {loadProjectChronology} from "../project-chronology";
import {referenceClock} from "../chronology-context";
import {budgetContext} from "../world-context";
const input=z.object({projectId:z.string().uuid(),subjectIds:z.array(z.string().uuid()).min(1).max(8),year:z.number().int().min(-1000000000).max(1000000000).nullable().default(null),realmId:z.string().uuid().nullable().default(null),journeys:z.boolean().default(false),phase:z.number().int().min(0).max(11).optional()}).strict();
export const inspectAtlasContext=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((raw:unknown)=>input.parse(raw)).handler(async({data,context})=>{
 const db=context.supabase,member=await db.rpc("is_project_member",{_project:data.projectId});
 if(member.error||!member.data)return {ok:false as const,error:"Project unavailable."};
 try{
  const chrono=await loadProjectChronology(db,data.projectId),realms=chrono.realms.map(r=>r.id);
  if(data.realmId&&!realms.includes(data.realmId))throw Error("Choose an available world calendar.");
  const clock=referenceClock(realms,chrono.anchors,data.year,data.realmId);
  if(data.year!==null&&realms.length>1&&!clock.realmId)throw Error("Choose a world calendar for dated context.");
  const seasonal=data.phase!==undefined&&data.subjectIds.length===2?[{fromId:data.subjectIds[0]!,toId:data.subjectIds[1]!,phase:data.phase}]:[];
  const {loadAtlasSubjects}=await import("./atlas-spatial-context.server");
  const records=await loadAtlasSubjects(db,data.projectId,data.subjectIds,clock,data.journeys,seasonal);
  return {ok:true as const,records:budgetContext(records,16000)};
 }catch(e){return {ok:false as const,error:e instanceof Error&&e.message.startsWith("Choose")?e.message:"Atlas context could not be loaded."};}
});
