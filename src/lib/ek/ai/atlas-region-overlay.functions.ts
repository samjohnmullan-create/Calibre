import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {startGuidedRegionPlanning,finishGuidedRegionPlanning,type GuidedRevision} from "../atlas-guided-draft";
import {regionLoreScope,regionOverlayPrompt,paddedRegionReference} from "../atlas-region-overlay";
export const generateAtlasRegionOverlay=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({projectId:z.string().uuid(),expected:z.number().int().positive(),direction:z.string().max(500)}))
 .handler(async({data,context})=>{
  const scope={projectId:data.projectId,userId:context.userId},store=await import("./atlas-guided-draft.server");
  let reserved:GuidedRevision|null=null;
  try{
   const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
   if(role.error||role.data!==true)throw Error("Only world owners and editors may generate region overlays.");
   const row=await store.readGuidedRevision(scope);
   if(!row||row.revision!==data.expected)throw Error("Saved world changed. Refresh before generating.");
   const key=process.env.OPENROUTER_API_KEY?.trim();if(!key)throw Error("GPT Image is not configured.");
   const read=await context.supabase.from("lore_entries").select("id,type,name,realm_id,summary,is_secret").eq("project_id",data.projectId).eq("is_secret",false).in("type",["world","continent","region"]).order("name").limit(250);
   if(read.error)throw Error("Could not read geographic region lore.");
   const request=row.draft.request,entries=read.data??[];
   const focus=request.focusEntryId&&entries.some(e=>e.id===request.focusEntryId&&e.type==="world")?request.focusEntryId:null;
   const lore=regionLoreScope(entries,focus);
   const id=crypto.randomUUID(),next=startGuidedRegionPlanning(row.draft,id);
   const {encodeAtlasPng}=await import("./atlas-geography-png.server");
   const frame=paddedRegionReference(request.approvedCoastlines);
   const reference=new Blob([new Uint8Array(encodeAtlasPng(frame.width,frame.height,frame.rgba))],{type:"image/png"});
   const prompt=regionOverlayPrompt(lore,data.direction,request.regionDensity);
   reserved=await store.appendGuidedRevision(scope,row.revision,next);
   const running=reserved;
   const {charged}=await import("./coins.server");
   const result=await charged(context.userId,"map",async()=>{
    const {generateOpenRouterArtwork}=await import("./openrouter-artwork.server");
    // The existing GPT adapter supports a native 3:2 image, not a
    // guaranteed 2:1 output. Crop the fixed centred map frame on the client.
    const response=await generateOpenRouterArtwork(key,prompt,"1536x1024",true,[{path:"atlas-region-silhouette",label:"Locked coastline and padded map frame",image:reference}],undefined,undefined,{legacyModel:"openai/gpt-image-2.6-flare",map:true,binary:true,requirePngAlpha:true});
    if(!response.ok)throw Error("GPT Image could not generate the transparent region overlay.");
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(!bytes.length||bytes.length>6*1024*1024)throw Error("Region overlay exceeds the preview size limit.");
    const {imageSize}=await import("image-size"),info=imageSize(bytes);
    if(info.type!=="png"||!info.width||!info.height||info.width>4096||info.height>4096||Math.abs(info.width/info.height-1.5)>.025)throw Error("GPT Image did not return the expected transparent 3:2 frame.");
    const check=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
    if(check.error||check.data!==true)throw Error("Project access changed.");
    const current=await store.appendGuidedRevision(scope,running.revision,finishGuidedRegionPlanning(running.draft,id,null));
    return {ok:true as const,current,source:"data:image/png;base64,"+Buffer.from(bytes).toString("base64")};
   });
   if(!result.ok)throw Error(result.error);
   return result;
  }catch(e){
   const error=e instanceof Error?e.message:"Region overlay generation failed.";
   if(reserved?.draft.planning?.stage==="regionOverlay"){try{await store.appendGuidedRevision(scope,reserved.revision,finishGuidedRegionPlanning(reserved.draft,reserved.draft.planning.id,error));}catch{/* Keep the recorded attempt recoverable, never replay a paid request. */}}
   return {ok:false as const,error};
  }
 });
