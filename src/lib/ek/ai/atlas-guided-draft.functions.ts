import {repairNamedBiomeZones} from "../atlas-named-world-import";
import {namedCatalog,materializeNamedGeography} from "../atlas-named-geography";
import {readGeographicRealmData} from "../geographic-realm-data";
import type {WorldPlan} from "../world-plan";
import {canRenderGuided,guidedDraftSchema,type GuidedDraft} from "../atlas-guided-draft";
import {readNamedCatalog,recoverAuthoredNamedRegions} from "../atlas-named-geography-data";
import {regionPayloadBytes} from "../atlas-region-vectors";
import {MAX_NAMED_AREA_BYTES,MAX_NAMED_STAGE_BYTES} from "../atlas-named-geography-schema";
import {validateNamedLore,missingNamedContinents,missingNamedRegions,namedGeographyContext,largestMainlandReviewIssue} from "../atlas-named-geography";
import {readResolvedAtlasLore} from "@/lib/ek/geographic-realm-data";
import {materializeLoreBindings,validateLorePlacements} from "../atlas-lore-bindings";
import {createServerFn} from "@tanstack/react-start";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {changeGuidedDraft,guidedChangeSchema,guidedPlanningInput,startGuidedPlanning,finishGuidedPlanning,startGuidedLayerPlanning,finishGuidedLayerPlanning,type GuidedRevision} from "../atlas-guided-draft";
const project=z.object({projectId:z.string().uuid()});
const edit=project.extend({expected:z.number().int().min(0).max(2147483646)});
async function checkRole(context:{supabase:SupabaseClient<Database>},projectId:string){
 const role=await context.supabase.rpc("can_edit_project",{_project:projectId});
 if(role.error||role.data!==true)throw Error("Only current project owners and editors may use saved Atlas drafts.");
}
const message=(e:unknown)=>e instanceof Error?e.message:"Atlas draft operation failed.";
export const getGuidedAtlasDraft=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(project)
 .handler(async({data,context})=>{
  await checkRole(context,data.projectId);
  const store=await import("./atlas-guided-draft.server");
  const scope={projectId:data.projectId,userId:context.userId};
  const current=await store.readGuidedRevision(scope);
  return {current,history:await store.readGuidedHistory(scope)};
 });
export const changeGuidedAtlasDraft=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(edit.extend({action:guidedChangeSchema}))
 .handler(async({data,context})=>{
  try{
   await checkRole(context,data.projectId);
   const store=await import("./atlas-guided-draft.server"),scope={projectId:data.projectId,userId:context.userId};
   const current=await store.readGuidedRevision(scope);
   if((current?.revision??0)!==data.expected)throw Error("Draft changed in another tab or device. Refresh before saving.");
   let next;
   if(data.action.kind==="restore"){
    if(current?.draft.planning)throw Error("Finish or recover the current planning request first.");
    const old=await store.readGuidedRevision(scope,data.action.revision);
    if(!old||old.draft.planning)throw Error("Choose a completed, saved revision.");
    next=old.draft;
   }else next=changeGuidedDraft(current?.draft??null,data.action);
   if(next.namedGeography&&["setNamedContinents","approveNamedContinents","approveNamedRegions","restore"].includes(data.action.kind)){
    const catalog=await readNamedCatalog(context.supabase,data.projectId,next.request.focusEntryId,next.request.approvedCoastlines);
    validateNamedLore(next.namedGeography,catalog,next.request.approvedCoastlines);
    if(data.action.kind==="approveNamedContinents"&&catalog){const issue=largestMainlandReviewIssue(catalog,next.request.approvedCoastlines,next.namedGeography.assignments);if(issue)throw Error(issue);}
    if(data.action.kind==="approveNamedContinents"&&!data.action.allowMissing&&missingNamedContinents(next.namedGeography,catalog!).length)throw Error("Some continent identities are missing. Review and explicitly approve the partial mapping.");
    if(data.action.kind==="approveNamedRegions"){
     if(catalog!.regions.length&&!next.namedGeography.areas.length)throw Error("No named regions have been placed. Place known coordinates or request Spark proposals before approval.");
     if(!data.action.allowMissing&&missingNamedRegions(next.namedGeography,catalog!).length)throw Error("Some named regions are missing. Review and explicitly approve the partial geography.");
    }
    if(data.action.kind==="approveNamedContinents"&&catalog){
     try{const budget=Math.max(0,Math.min(MAX_NAMED_AREA_BYTES,MAX_NAMED_STAGE_BYTES-regionPayloadBytes({...next,namedGeography:{...next.namedGeography,areas:[]}})));const placed=await recoverAuthoredNamedRegions(context.supabase,data.projectId,next.namedGeography,catalog,next.request.approvedCoastlines,budget);next={...next,namedGeography:placed.next};}catch{next={...next,error:"Continent identities were approved. Authored placement could not be completed; use Place known coordinates to try the free recovery."};}
    }
   }
   if(next.loreBindings){
    const realm=await context.supabase.from("realms").select("id").eq("project_id",data.projectId).eq("id",next.loreBindings.realmId).maybeSingle();
    if(realm.error||!realm.data)throw Error("The selected world is unavailable.");
    // Revalidate active bindings when adding, approving or restoring.
    // Removal/reopen remains possible if a linked entry has since disappeared.
    if(data.action.kind==="addLoreBinding"||data.action.kind==="approveLoreBindings"||data.action.kind==="restore"){
     const set=materializeLoreBindings(next,true);
     if(set?.items.length){
      const ids=[...new Set(set.items.map(i=>i.entryId))];
      const entries=(await readResolvedAtlasLore(context.supabase,data.projectId,true)).filter(e=>ids.includes(e.id));
      validateLorePlacements(set,entries,next.physical??undefined);
     }
    }
   }
   return {ok:true as const,current:await store.appendGuidedRevision(scope,data.expected,next)};
  }catch(e){return {ok:false as const,error:message(e)};}
 });
/** Repair a saved draft as a new immutable revision, without a paid request. */
async function repairBiomes(db:SupabaseClient<Database>,projectId:string,draft:GuidedDraft,plan:WorldPlan){
 if(!draft.namedGeography?.approved||!plan.customBiomes?.length)return plan;
 const {entries,edges}=await readGeographicRealmData(db,projectId,true);
 const named=materializeNamedGeography(draft.namedGeography,draft.request.approvedCoastlines,namedCatalog(entries,edges,draft.request.focusEntryId,draft.request.approvedCoastlines));
 if(!named)throw Error("Approved named geography is unavailable.");
 return repairNamedBiomeZones(plan,named,entries,edges);
}
export const repairGuidedAtlasBiomes=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(edit)
 .handler(async({data,context})=>{
  try{
   await checkRole(context,data.projectId);
   const store=await import("./atlas-guided-draft.server"),scope={projectId:data.projectId,userId:context.userId};
   const current=await store.readGuidedRevision(scope);
   if(!current||current.revision!==data.expected||!canRenderGuided(current.draft))throw Error("The saved draft changed or is not ready for artwork. Refresh first.");
   const physical=await repairBiomes(context.supabase,data.projectId,current.draft,current.draft.physical);
   if(physical===current.draft.physical)return {ok:true as const,current,changed:false};
   const next=guidedDraftSchema.parse({...current.draft,physical,finalArtwork:undefined,error:null});
   await checkRole(context,data.projectId);
   return {ok:true as const,current:await store.appendGuidedRevision(scope,current.revision,next),changed:true};
  }catch(e){return {ok:false as const,error:message(e)};}
 });
/** A foreground paid planning checkpoint. Reserve the revision BEFORE the
 * existing coin reservation/provider call. Persist success inside charged()
 * so a confirmed save failure follows the existing refund path. */
export const planGuidedAtlasDraft=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(edit.extend({stage:z.enum(["elevation","biomes"]).optional()}))
 .handler(async({data,context})=>{
  let reserved:GuidedRevision|null=null;
  const scope={projectId:data.projectId,userId:context.userId};
  const store=await import("./atlas-guided-draft.server");
  try{
   await checkRole(context,data.projectId);
   const row=await store.readGuidedRevision(scope);
   if(!row||row.revision!==data.expected)throw Error("Saved draft changed. Refresh before planning.");
   const id=crypto.randomUUID(),next=data.stage?startGuidedLayerPlanning(row.draft,id,data.stage):startGuidedPlanning(row.draft,id);
   const {prepareWorldPlanning,executeWorldPlanning}=await import("./world-plan-prepared.server");
   const prepared=await prepareWorldPlanning(context.supabase,guidedPlanningInput(next.request),data.stage==="biomes");
   if(!prepared.ok)throw Error(prepared.error);
   if(next.namedGeography?.approved){const catalog=await readNamedCatalog(context.supabase,data.projectId,next.request.focusEntryId,next.request.approvedCoastlines);validateNamedLore(next.namedGeography,catalog,next.request.approvedCoastlines);prepared.payload.text+=namedGeographyContext(next.namedGeography,next.request.approvedCoastlines,new Map(catalog!.continents.map(e=>[e.id,e.name])));}
   reserved=await store.appendGuidedRevision(scope,data.expected,next);
   const running=reserved;
   const {charged}=await import("./coins.server");
   const result=await charged(context.userId,"write",async mode=>{
    const planned=data.stage?await (await import("./atlas-staged-spark.server")).executeStagedSpark(prepared.payload,running.draft,data.stage,mode):await executeWorldPlanning(prepared.payload,mode);
    if(!planned.ok)return planned;
    await checkRole(context,data.projectId);
    const physical=data.stage==="biomes"||!data.stage?await repairBiomes(context.supabase,data.projectId,running.draft,planned.plan):planned.plan;
    const done=data.stage?finishGuidedLayerPlanning(running.draft,id,physical,null):finishGuidedPlanning(running.draft,id,physical,null);
    return {ok:true as const,current:await store.appendGuidedRevision(scope,running.revision,done)};
   });
   if(!result.ok)throw Error(result.error);
   return result;
  }catch(e){
   const error=message(e);
   if(reserved?.draft.planning){
    try{await store.appendGuidedRevision(scope,reserved.revision,reserved.draft.planning.stage?finishGuidedLayerPlanning(reserved.draft,reserved.draft.planning.id,null,error):finishGuidedPlanning(reserved.draft,reserved.draft.planning.id,null,error));}
    catch{/* The immutable reserved revision remains recoverable; don't retry a paid request. */}
   }
   return {ok:false as const,error};
  }
 });
