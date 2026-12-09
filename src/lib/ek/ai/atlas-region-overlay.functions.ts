import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {startGuidedRegionPlanning,finishGuidedRegionPlanning,startGuidedImagePlanning,finishGuidedImagePlanning,type GuidedRevision} from "../atlas-guided-draft";
import {regionLoreScope,regionOverlayPrompt} from "../atlas-region-overlay";
import {terrainLoreScope,terrainOverlayPrompt} from "../atlas-terrain-overlay";
import {builtinStyle,isStyleRules,type StyleRules} from "../map-styles";
export const generateAtlasRegionOverlay=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({projectId:z.string().uuid(),expected:z.number().int().positive(),direction:z.string().max(500),stage:z.enum(["regions","terrain","final"]).optional()}))
 .handler(async({data,context})=>{
  const scope={projectId:data.projectId,userId:context.userId},store=await import("./atlas-guided-draft.server");
  let reserved:GuidedRevision|null=null;
  try{
   const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
   if(role.error||role.data!==true)throw Error("Only world owners and editors may generate Atlas layers.");
   const row=await store.readGuidedRevision(scope);
   if(!row||row.revision!==data.expected)throw Error("Saved world changed. Refresh before generating.");
   const key=process.env.OPENROUTER_API_KEY?.trim();if(!key)throw Error("GPT Image is not configured.");
   const request=row.draft.request,stage=data.stage??"regions";
   const {atlasLayerReferences,finalAtlasImagePrompt}=await import("./atlas-layer-image.server");
   let prompt:string;
   if(stage==="final"){
    let rules:StyleRules|null=builtinStyle(request.styleRef)?.rules??null;
    if(!rules){const s=await context.supabase.from("map_styles").select("rules").eq("project_id",data.projectId).eq("id",request.styleRef).maybeSingle();if(!s.error&&s.data&&isStyleRules(s.data.rules))rules=s.data.rules;}
    if(!rules)throw Error("Choose an available final map style.");
    prompt=finalAtlasImagePrompt(rules,data.direction);
   }else{
    const read=await context.supabase.from("lore_entries").select("id,type,name,realm_id,summary,is_secret,properties").eq("project_id",data.projectId).eq("is_secret",false).in("type",stage==="regions"?["world","continent","region"]:["world","continent","region","landmark"]).order("name").limit(250);
    if(read.error)throw Error("Could not read layer-specific geographic lore.");
    const entries=read.data??[],focus=request.focusEntryId&&entries.some(e=>e.id===request.focusEntryId&&e.type==="world")?request.focusEntryId:null;
    prompt=stage==="regions"?regionOverlayPrompt(regionLoreScope(entries,focus),data.direction,request.regionDensity):terrainOverlayPrompt(terrainLoreScope(entries,focus),data.direction,row.draft.regionStage==="approved"&&!!row.draft.regionOverlay);
   }
   const id=crypto.randomUUID(),next=stage==="regions"?startGuidedRegionPlanning(row.draft,id):startGuidedImagePlanning(row.draft,id,stage==="terrain"?"terrainOverlay":"finalArtwork");
   const references=atlasLayerReferences(row.draft,stage);
   reserved=await store.appendGuidedRevision(scope,row.revision,next);
   const running=reserved;
   const {charged}=await import("./coins.server");
   const result=await charged(context.userId,"map",async()=>{
    const {generateOpenRouterArtwork}=await import("./openrouter-artwork.server");
    // The existing GPT adapter supports a native 3:2 image, not a
    // guaranteed 2:1 output. Crop the fixed centred map frame on the client.
    const response=await generateOpenRouterArtwork(key,prompt,"1536x1024",stage!=="final",references,undefined,undefined,{legacyModel:"openai/gpt-image-2.6-flare",map:true,binary:true,requirePngAlpha:stage!=="final"});
    if(!response.ok)throw Error("GPT Image could not generate the transparent region overlay.");
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(!bytes.length||bytes.length>6*1024*1024)throw Error("Region overlay exceeds the preview size limit.");
    const {imageSize}=await import("image-size"),info=imageSize(bytes);
    if(info.type!=="png"||!info.width||!info.height||info.width>4096||info.height>4096||Math.abs(info.width/info.height-1.5)>.025)throw Error("GPT Image did not return the expected transparent 3:2 frame.");
    const check=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
    if(check.error||check.data!==true)throw Error("Project access changed.");
    const current=await store.appendGuidedRevision(scope,running.revision,stage==="regions"?finishGuidedRegionPlanning(running.draft,id,null):finishGuidedImagePlanning(running.draft,id,null));
    return {ok:true as const,current,source:"data:image/png;base64,"+Buffer.from(bytes).toString("base64")};
   });
   if(!result.ok)throw Error(result.error);
   return result;
  }catch(e){
   const error=e instanceof Error?e.message:"Region overlay generation failed.";
   if(reserved?.draft.planning){try{const p=reserved.draft.planning;await store.appendGuidedRevision(scope,reserved.revision,p.stage==="regionOverlay"?finishGuidedRegionPlanning(reserved.draft,p.id,error):finishGuidedImagePlanning(reserved.draft,p.id,error));}catch{/* Keep the recorded attempt recoverable, never replay a paid request. */}}
   return {ok:false as const,error};
  }
 });
