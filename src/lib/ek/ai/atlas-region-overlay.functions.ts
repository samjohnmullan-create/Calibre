import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {startGuidedRegionPlanning,finishGuidedRegionPlanning,startGuidedImagePlanning,finishGuidedImagePlanning,changeGuidedDraft,type GuidedRevision} from "../atlas-guided-draft";
import {regionLoreScope,regionOverlayPrompt,traceRegionOverlay,regionOverlayPixels,REGION_WIDTH,REGION_HEIGHT} from "../atlas-region-overlay";
import {terrainLoreScope,terrainOverlayPrompt,traceTerrainOverlay,terrainOverlayPixels} from "../atlas-terrain-overlay";
import {cropCategoricalLayer} from "../atlas-overlay-mask";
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
   const {atlasLayerReferences,finalAtlasImagePrompt,padAtlasRaster}=await import("./atlas-layer-image.server");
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
    // Categorical image generation does not depend on provider alpha. Atlas
    // validates and clips the colour map, then saves inside the charge scope.
    const response=await generateOpenRouterArtwork(key,prompt,"1536x1024",false,references,undefined,undefined,{legacyModel:"openai/gpt-image-2.6-flare",map:true,binary:true});
    if(!response.ok)throw Error("GPT Image could not generate this Atlas layer.");
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(!bytes.length||bytes.length>6*1024*1024)throw Error("Atlas layer exceeds the preview size limit.");
    const {imageSize}=await import("image-size"),info=imageSize(bytes);
    if(info.type!=="png"||!info.width||!info.height||info.width>4096||info.height>4096||(Math.abs(info.width/info.height-1.5)>.025&&(stage==="final"||Math.abs(info.width/info.height-2)>.025)))throw Error("GPT Image did not return a supported map frame.");
    const check=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
    if(check.error||check.data!==true)throw Error("Project access changed.");
    let finished=stage==="regions"?finishGuidedRegionPlanning(running.draft,id,null):finishGuidedImagePlanning(running.draft,id,null);
    let source:string;
    if(stage==="final")source="data:image/png;base64,"+Buffer.from(bytes).toString("base64");
    else{
     const {decodeAtlasMaskPng}=await import("./atlas-png-decode.server");
     const {encodeAtlasPng}=await import("./atlas-geography-png.server");
     const decoded=decodeAtlasMaskPng(bytes),rgba=cropCategoricalLayer(decoded.rgba,decoded.width,decoded.height,REGION_WIDTH,REGION_HEIGHT);
     let pixels:Uint8ClampedArray;
     if(stage==="regions"){
      const overlay=traceRegionOverlay(rgba,request.approvedCoastlines);
      finished=changeGuidedDraft(finished,{kind:"setRegionOverlay",overlay});
      pixels=regionOverlayPixels(overlay);
     }else{
      const overlay=traceTerrainOverlay(rgba,request.approvedCoastlines);
      finished=changeGuidedDraft(finished,{kind:"setTerrainOverlay",overlay,seed:crypto.getRandomValues(new Uint32Array(1))[0]});
      pixels=terrainOverlayPixels(finished.terrainOverlay??overlay);
     }
     // Return a clean, registered transparent raster, never provider matte.
     const frame=padAtlasRaster(pixels,REGION_WIDTH,REGION_HEIGHT);
     source="data:image/png;base64,"+encodeAtlasPng(frame.width,frame.height,frame.rgba).toString("base64");
    }
    const current=await store.appendGuidedRevision(scope,running.revision,finished);
    return {ok:true as const,current,source};
   });
   if(!result.ok)throw Error(result.error);
   return result;
  }catch(e){
   const error=e instanceof Error?e.message:"Region overlay generation failed.";
   if(reserved?.draft.planning){try{const p=reserved.draft.planning;await store.appendGuidedRevision(scope,reserved.revision,p.stage==="regionOverlay"?finishGuidedRegionPlanning(reserved.draft,p.id,error):finishGuidedImagePlanning(reserved.draft,p.id,error));}catch{/* Keep the recorded attempt recoverable, never replay a paid request. */}}
   return {ok:false as const,error};
  }
 });
