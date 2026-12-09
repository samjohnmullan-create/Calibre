import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {guidedSilhouetteSetupSchema,guidedRequestSchema,changeGuidedDraft} from "../atlas-guided-draft";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {aiSilhouettePrompt,blankSilhouetteFrame,cropSilhouetteFrame,silhouetteImageRequestSchema,traceOriginalSilhouette} from "../atlas-ai-silhouette";
import {coastlineLoreScope} from "../atlas-silhouette-lore";

const input=silhouetteImageRequestSchema.extend({workspace:z.object({expected:z.number().int().min(0).max(2147483646),setup:guidedSilhouetteSetupSchema}).optional()});
export const generateAtlasSilhouetteImage=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(input)
 .handler(async({data,context})=>{
  try{
   const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
   if(role.error||role.data!==true)throw Error("Only world owners and editors may generate Atlas silhouettes.");
   const key=process.env.OPENROUTER_API_KEY?.trim();if(!key)throw Error("GPT Image is not configured.");
   const scope={projectId:data.projectId,userId:context.userId},workspace=data.workspace;
   const store=await import("./atlas-guided-draft.server");
   const before=workspace?await store.readGuidedRevision(scope):null;
   if(workspace){
    if(workspace.setup.projectId!==data.projectId||workspace.setup.continentCount!==data.settings.count||workspace.setup.landBalance!==data.settings.balance||workspace.setup.islandDensity!==data.settings.islands||(data.focusEntryId&&workspace.setup.focusEntryId!==data.focusEntryId))throw Error("Silhouette setup does not match the selected world.");
    if((before?.revision??0)!==workspace.expected)throw Error("Saved draft changed. Refresh before generating.");
    if(before?.draft.planning)throw Error("Another layer is still generating. Finish or recover it before replacing the silhouette.");
   }
   const read=await context.supabase.from("lore_entries").select("id,type,name,realm_id,summary,is_secret,properties").eq("project_id",data.projectId).eq("is_secret",false).in("type",["world","continent"]).order("name").limit(250);
   if(read.error)throw Error("Could not read coastline lore.");
   const entries=coastlineLoreScope(read.data??[],data.focusEntryId);
   if(data.focusEntryId&&!entries.some(e=>e.id===data.focusEntryId))throw Error("The selected world is unavailable. Choose an accessible world or start without one.");
   const {charged}=await import("./coins.server");
   const {encodeAtlasPng}=await import("./atlas-geography-png.server");
   const {decodeAtlasMaskPng}=await import("./atlas-png-decode.server");
   const frame=blankSilhouetteFrame(),reference=new Blob([new Uint8Array(encodeAtlasPng(frame.width,frame.height,frame.rgba))],{type:"image/png"});
   const prompt=aiSilhouettePrompt(data.settings,entries,data.brief);
   return await charged(context.userId,"map",async()=>{
    const {generateOpenRouterArtwork}=await import("./openrouter-artwork.server");
    const response=await generateOpenRouterArtwork(key,prompt,"1536x1024",false,[{path:"atlas-empty-frame",label:"Empty projection guide, no land shapes",image:reference}],undefined,undefined,{legacyModel:"openai/gpt-image-2.6-flare",map:true,binary:true});
    if(!response.ok)throw Error("GPT Image could not generate a silhouette.");
    const decoded=decodeAtlasMaskPng(new Uint8Array(await response.arrayBuffer()));
    const image=cropSilhouetteFrame(decoded.rgba,decoded.width,decoded.height);
    const source="data:image/png;base64,"+encodeAtlasPng(image.width,image.height,image.rgba).toString("base64");
    // Geometry, Earth rejection and image/trace correspondence are checked
    // before this paid call is considered successful. Failures use refundCoins.
    try{
     const result=traceOriginalSilhouette(image.rgba,image.width,image.height,data.settings.poles,data.settings.balance);
     const stillAllowed=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
     if(stillAllowed.error||stillAllowed.data!==true)throw Error("Project access changed.");
     // Commit the validated trace before reporting a successful generation.
     // Failure or a conflicting revision never silently replaces old work.
     const current=workspace?await store.appendGuidedRevision(scope,workspace.expected,changeGuidedDraft(before?.draft??null,{kind:"replaceSilhouette",request:guidedRequestSchema.parse({...workspace.setup,approvedCoastlines:result.approved})})):null;
     return {ok:true as const,source,result,current};
    }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not validate the silhouette.",source};}
   });
  }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not generate the AI silhouette."};}
 });
