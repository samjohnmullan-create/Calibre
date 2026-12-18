import {readNamedCatalog} from "../atlas-named-geography-data";
import {readNamedWaterCatalogue} from "../atlas-named-water-data";
import {namedLakeTerrainContext} from "../atlas-named-water";
import {namedReliefContext,terrainTargets} from "../atlas-physical-consistency";
import {readGeographicRealmData} from "../geographic-realm-data";
import {validateNamedLore,namedGeographyContext,materializeNamedGeography} from "../atlas-named-geography";
import {readResolvedAtlasLore} from "../geographic-realm-data";
import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {startGuidedRegionPlanning,finishGuidedRegionPlanning,startGuidedImagePlanning,finishGuidedImagePlanning,changeGuidedDraft,type GuidedRevision} from "../atlas-guided-draft";
import {regionLoreScope,regionOverlayPrompt,traceRegionOverlay,regionOverlayPixels,REGION_WIDTH,REGION_HEIGHT} from "../atlas-region-overlay";
import {terrainLoreScope,terrainOverlayPrompt,traceTerrainOverlay,terrainOverlayPixels,terrainPassSchema,terrainDensitySchema} from "../atlas-terrain-overlay";
import {cropCategoricalLayer} from "../atlas-overlay-mask";
import {builtinStyle,isStyleRules,type StyleRules} from "../map-styles";
import {atlasFinalArtistSchema,atlasFinalArtworkSchema,atlasFinalPath,atlasFinalSize,atlasFinalModel,atlasFinalSeedreamTier,ATLAS_FINAL_MAX_BYTES,type AtlasFinalArtwork} from "../atlas-final-artwork";
import {gptSatelliteDirection} from "./atlas-render-prompt";
import {TENCENT_IMAGE_MODEL} from "./cloud-artwork-models";
import {atlasEnvironmentStyleSchema,DEFAULT_ATLAS_ENVIRONMENT} from "../atlas-environment-style";
import {canRenderGuided} from "../atlas-guided-draft";
async function finalBucket(){return (await import("@/integrations/supabase/client.server")).supabaseAdmin.storage.from("calibre-spark-atlas");}
async function signFinal(userId:string,art:AtlasFinalArtwork){const {data,error}=await (await finalBucket()).createSignedUrl(atlasFinalPath(userId,art),300);if(error||!data)throw Error("The saved original artwork is unavailable. Reopen it from Atlas rather than generating again.");return data.signedUrl;}
export const getAtlasFinalArtwork=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({projectId:z.string().uuid(),expected:z.number().int().positive(),sourceArtwork:z.boolean().optional()})).handler(async({data,context})=>{
 try{
  const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});if(role.error||role.data!==true)throw Error("Only current world owners and editors may review saved final artwork.");
  const row=await (await import("./atlas-guided-draft.server")).readGuidedRevision({projectId:data.projectId,userId:context.userId});
  if(!row||row.revision!==data.expected)throw Error("Refresh the saved revision before opening artwork.");
  const art=data.sourceArtwork?row.draft.sourceArtwork:row.draft.finalArtwork;
  if(!art||(!data.sourceArtwork&&!canRenderGuided(row.draft)))throw Error("No original artwork is saved for this revision.");
  return {ok:true as const,source:await signFinal(context.userId,art)};
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not reopen saved artwork."};}
});
/** No AI call, no charge, no revision write: render exactly the same
 * registered colour guide used for the final image request. */
export const previewAtlasEnvironment=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({projectId:z.string().uuid(),expected:z.number().int().positive(),environment:atlasEnvironmentStyleSchema})).handler(async({data,context})=>{
 try{
  const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
  if(role.error||role.data!==true)throw Error("Only world owners and editors may preview this artwork.");
  const row=await (await import("./atlas-guided-draft.server")).readGuidedRevision({projectId:data.projectId,userId:context.userId});
  if(!row||row.revision!==data.expected||!canRenderGuided(row.draft))throw Error("Refresh and review the approved geography before previewing.");
  const {atlasFinalEditRaster}=await import("./atlas-layer-image.server");
  const {encodeAtlasPng}=await import("./atlas-geography-png.server");
  const frame=atlasFinalEditRaster(row.draft.physical,data.environment);
  return {ok:true as const,source:"data:image/png;base64,"+encodeAtlasPng(frame.width,frame.height,frame.rgba).toString("base64")};
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not preview the environment colours."};}
});
export const generateAtlasRegionOverlay=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({projectId:z.string().uuid(),expected:z.number().int().positive(),direction:z.string().max(500),stage:z.enum(["regions","terrain","final"]).optional(),artist:atlasFinalArtistSchema.optional(),styleRef:z.string().min(1).max(128).optional(),terrainPass:terrainPassSchema.optional(),terrainDensity:terrainDensitySchema.optional(),environment:atlasEnvironmentStyleSchema.optional()}))
 .handler(async({data,context})=>{
  const scope={projectId:data.projectId,userId:context.userId},store=await import("./atlas-guided-draft.server");
  let reserved:GuidedRevision|null=null;
  try{
   const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
   if(role.error||role.data!==true)throw Error("Only world owners and editors may generate Atlas layers.");
   const row=await store.readGuidedRevision(scope);
   if(!row||row.revision!==data.expected)throw Error("Saved world changed. Refresh before generating.");
   const key=process.env.OPENROUTER_API_KEY?.trim();if(!key)throw Error("OpenRouter image generation is not configured.");
   const request=row.draft.request,stage=data.stage??"regions",artist=data.artist??"gpt",seedreamTier=atlasFinalSeedreamTier(artist),terrainPass=data.terrainPass??"both",terrainDensity=data.terrainDensity??"normal";
   if(stage!=="terrain"&&(data.terrainPass||data.terrainDensity))throw Error("Terrain settings apply only to terrain generation.");
   const {atlasLayerReferences,finalAtlasImagePrompt,padAtlasRaster}=await import("./atlas-layer-image.server");
   let prompt:string;
   const finalStyle=data.styleRef??request.styleRef,environment=data.environment??DEFAULT_ATLAS_ENVIRONMENT;
   if(stage!=="final"&&data.environment)throw Error("Environment styling applies only to final artwork.");
   if(stage!=="final"&&data.styleRef)throw Error("Art styles apply only to final artwork.");
   if(stage==="final"){
    let rules:StyleRules|null=builtinStyle(finalStyle)?.rules??null;
    if(!rules){const s=await context.supabase.from("map_styles").select("rules").eq("project_id",data.projectId).eq("id",finalStyle).maybeSingle();if(!s.error&&s.data&&isStyleRules(s.data.rules))rules=s.data.rules;}
    if(!rules)throw Error("Choose an available final map style.");
    prompt=[gptSatelliteDirection(finalStyle,atlasFinalModel(artist),"world",row.draft.physical?.spanKm),finalAtlasImagePrompt(rules,data.direction,row.draft.physical??undefined,environment)].filter(Boolean).join("\n\n");
   }else{
    const entries=await readResolvedAtlasLore(context.supabase,data.projectId),focus=request.focusEntryId;
    if(focus&&!entries.some(e=>e.id===focus&&e.type==="world"))throw Error("The selected world has no resolved geographic lore. Review the world links first.");
    prompt=stage==="regions"?regionOverlayPrompt(regionLoreScope(entries,focus),data.direction,request.regionDensity):terrainOverlayPrompt(terrainLoreScope(entries,focus),data.direction,row.draft.regionStage==="approved"&&!!row.draft.regionOverlay,terrainPass,terrainDensity);
   }
   if(stage==="regions"&&row.draft.namedGeography)throw Error("Use the named geography workspace or explicitly reopen the anonymous-region alternative.");
   if(row.draft.namedGeography?.approved){const catalog=await readNamedCatalog(context.supabase,data.projectId,request.focusEntryId,request.approvedCoastlines);validateNamedLore(row.draft.namedGeography,catalog,request.approvedCoastlines);if(stage==="terrain"){const names=new Map(catalog!.continents.map(e=>[e.id,e.name]));const scoped=terrainLoreScope(await readResolvedAtlasLore(context.supabase,data.projectId),request.focusEntryId);prompt=terrainOverlayPrompt(scoped.map(e=>({...e,summary:e.summary?.slice(0,110)})).slice(0,10),data.direction,false,terrainPass,terrainDensity)+namedGeographyContext(row.draft.namedGeography,request.approvedCoastlines,names);}}
   if(stage==="terrain"&&row.draft.namedGeography?.approved){
    const catalog=await readNamedCatalog(context.supabase,data.projectId,request.focusEntryId,request.approvedCoastlines);
    const named=materializeNamedGeography(row.draft.namedGeography,request.approvedCoastlines,catalog);
    if(named){
     if(terrainPass!=="mountains"){const {targets}=await readNamedWaterCatalogue(context.supabase,data.projectId,named);prompt+=namedLakeTerrainContext(targets);}
     if(terrainPass!=="lakes"){const {entries,edges}=await readGeographicRealmData(context.supabase,data.projectId);prompt+=namedReliefContext(terrainTargets(entries,edges,named));}
    }
   }
   const id=crypto.randomUUID(),next=stage==="regions"?startGuidedRegionPlanning(row.draft,id):startGuidedImagePlanning(row.draft,id,stage==="terrain"?"terrainOverlay":"finalArtwork");
   const references=atlasLayerReferences(row.draft,stage,stage==="final"?environment:undefined);
   if(stage==="terrain"&&terrainPass!=="both"&&row.draft.terrainOverlay){
    const {layerReference}=await import("./atlas-layer-image.server");
    const keep=terrainPass==="mountains"?2:1,pixels=terrainOverlayPixels(row.draft.terrainOverlay);
    for(let i=0;i<row.draft.terrainOverlay.cells.length;i++)if(Number(row.draft.terrainOverlay.cells[i])!==keep)pixels.fill(0,i*4,i*4+4);
    references.push(layerReference(padAtlasRaster(pixels,REGION_WIDTH,REGION_HEIGHT),"atlas-retained-terrain","Existing "+(keep===1?"mountains":"lakes")+" to avoid"));
    prompt+="\nThe retained terrain reference shows existing "+(keep===1?"mountains":"lakes")+". Do not reproduce these marks or place the new marks over them. Return only the requested new colour layer.";
   }
   // For artwork-led drafts, use the retained original as a positional
   // reference for physical features, not as a replacement for the coastline.
   if(stage==="terrain"&&row.draft.sourceArtwork){
    const art=row.draft.sourceArtwork;
    const {data:original,error}=await (await finalBucket()).download(atlasFinalPath(context.userId,art));
    if(error||!original||original.size!==art.bytes)throw Error("The saved original artwork is unavailable. No terrain request was sent.");
    const label="Original world artwork: locate depicted mountains and enclosed lakes within the locked coastlines";
    if(art.mime==="image/png"){
     const {decodeAtlasMaskPng}=await import("./atlas-png-decode.server");
     const {sampleWorldArtwork}=await import("../atlas-artwork-coastline");
     const {layerReference}=await import("./atlas-layer-image.server");
     const decoded=decodeAtlasMaskPng(new Uint8Array(await original.arrayBuffer()),true);
     references.push(layerReference(padAtlasRaster(sampleWorldArtwork(decoded.rgba,decoded.width,decoded.height,768,384),768,384),"atlas-source-artwork",label));
    }else{
     references.push({path:"atlas-source-artwork",label,image:new Blob([original],{type:art.mime})});
    }
    prompt+="\nUse the original world artwork reference to locate "+(terrainPass==="mountains"?"depicted mountain ranges":terrainPass==="lakes"?"depicted inland lakes":"depicted mountain ranges and enclosed inland lakes")+". Preserve their positions within the locked land boundary. The first coastline reference defines the exact map frame and land ownership. Do not reproduce the artwork itself; produce only the requested categorical terrain layer. Ignore decorative texture, clouds and floating sea ice.";
    const {checkArtworkReferences}=await import("./openrouter-artwork.server");
    checkArtworkReferences(references);
   }
   if(stage==="final"&&(references.length!==1||references[0].path!=="atlas-final-edit"))throw Error("The approved world edit reference is missing. No artwork request was sent.");
   reserved=await store.appendGuidedRevision(scope,row.revision,next);
   const running=reserved;
   const {charged}=await import("./coins.server");
   const result=await charged(context.userId,stage==="final"?"map_hd":"map",async()=>{
    const {generateOpenRouterArtwork}=await import("./openrouter-artwork.server");
    // Categorical image generation does not depend on provider alpha. Atlas
    // validates and clips the colour map, then saves inside the charge scope.
    const response=stage==="final"?await generateOpenRouterArtwork(key,prompt,atlasFinalSize(artist),false,references,undefined,artist==="tencent"?TENCENT_IMAGE_MODEL:undefined,artist==="tencent"?{map:true,binary:true,cloudResolution:"4K",tencent:{aspectRatio:"2:1"}}:{legacyModel:atlasFinalModel(artist),map:true,binary:true,...(seedreamTier?{seedreamAtlasFinal:seedreamTier}:{nativeAtlasFinal:true})}):await generateOpenRouterArtwork(key,prompt,"1536x1024",false,references,undefined,undefined,{legacyModel:"openai/gpt-image-2.6-flare",map:true,binary:true});
    if(!response.ok)throw Error("GPT Image could not generate this Atlas layer.");
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(!bytes.length||bytes.length>(stage==="final"?ATLAS_FINAL_MAX_BYTES:6*1024*1024))throw Error("Atlas layer exceeds its storage size limit.");
    const {imageSize}=await import("image-size"),info=imageSize(bytes);
    if(!info.width||!info.height||info.width>(stage==="final"&&seedreamTier?8192:4096)||info.height>4096)throw Error("The provider returned unsupported image dimensions.");
    if(stage!=="final"&&(info.type!=="png"||(Math.abs(info.width/info.height-1.5)>.025&&Math.abs(info.width/info.height-2)>.025)))throw Error("GPT Image did not return a supported categorical map frame.");
    const check=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
    if(check.error||check.data!==true)throw Error("Project access changed.");
    let finished=stage==="regions"?finishGuidedRegionPlanning(running.draft,id,null):finishGuidedImagePlanning(running.draft,id,null);
    let source:string;
    if(stage==="final"){
     const {assertFinalArtworkAlignment}=await import("./atlas-final-artwork-review.server");
     assertFinalArtworkAlignment(bytes,info.type??"",running.draft.physical!);
     const mime=info.type==="png"?"image/png":info.type==="webp"?"image/webp":info.type==="jpg"?"image/jpeg":undefined;
     const art=atlasFinalArtworkSchema.parse({id,artist,width:info.width,height:info.height,mime,bytes:bytes.length,styleRef:finalStyle,environment});
     const path=atlasFinalPath(context.userId,art),bucket=await finalBucket();
     const uploaded=await bucket.upload(path,new Blob([bytes],{type:art.mime}),{contentType:art.mime,upsert:false,cacheControl:"0"});
     if(uploaded.error)throw Error("Could not store the native-resolution artwork. Your approved geography is unchanged.");
     try{
      source=await signFinal(context.userId,art);
      const current=await store.appendGuidedRevision(scope,running.revision,{...finished,finalArtwork:art});
      return {ok:true as const,current,source};
     }catch(e){await bucket.remove([path]).catch(()=>{});throw e;}
    }else{
     const {decodeAtlasMaskPng}=await import("./atlas-png-decode.server");
     const {encodeAtlasPng}=await import("./atlas-geography-png.server");
     const decoded=decodeAtlasMaskPng(bytes),rgba=cropCategoricalLayer(decoded.rgba,decoded.width,decoded.height,REGION_WIDTH,REGION_HEIGHT);
     let pixels:Uint8ClampedArray;
     if(stage==="regions"){
      const overlay=traceRegionOverlay(rgba,request.approvedCoastlines);
      finished=changeGuidedDraft(finished,{kind:"setRegionOverlay",overlay});
      pixels=regionOverlayPixels(overlay);
     }else{
      const overlay=traceTerrainOverlay(rgba,request.approvedCoastlines,terrainPass);
      finished=changeGuidedDraft(finished,{kind:"setTerrainOverlay",overlay,pass:terrainPass,seed:crypto.getRandomValues(new Uint32Array(1))[0]});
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
