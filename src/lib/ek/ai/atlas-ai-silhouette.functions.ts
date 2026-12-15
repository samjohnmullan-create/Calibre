import { ATLAS_TERRAIN_ONLY } from "../world-artwork-prompt";
import {readResolvedAtlasLore} from "../geographic-realm-data";
import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {guidedSilhouetteSetupSchema,guidedRequestSchema,guidedDraftSchema,changeGuidedDraft} from "../atlas-guided-draft";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {aiSilhouettePrompt,blankSilhouetteFrame,cropSilhouetteFrame,silhouetteImageRequestSchema,traceOriginalSilhouette} from "../atlas-ai-silhouette";
import {coastlineLoreScope,coastlineRoleText,silhouetteLoreText} from "../atlas-silhouette-lore";
import {polarDirection,polarSettingsSchema} from "../polar-settings";
import {landBalanceDirection} from "../world-land-balance";
import {builtinStyle,isStyleRules,rulesToPrompt,type StyleRules} from "../map-styles";
import {ATLAS_FINAL_GPT,ATLAS_FINAL_GPT_SIZE,ATLAS_FINAL_MAX_BYTES,atlasFinalArtworkSchema,atlasFinalPath} from "../atlas-final-artwork";
import {sampleWorldArtwork,traceArtworkCoastline} from "../atlas-artwork-coastline";
import {terrainLoreScope} from "../atlas-terrain-overlay";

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
   const entries=coastlineLoreScope(await readResolvedAtlasLore(context.supabase,data.projectId),data.focusEntryId);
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
    let image:ReturnType<typeof cropSilhouetteFrame>;
    try{image=cropSilhouetteFrame(decoded.rgba,decoded.width,decoded.height);}
    catch(e){
     // Return a bounded preview of the failed provider frame, so the author
     // can save or retry it without paying for a new image. Never save a draft.
     const scale=Math.min(1,768/Math.max(decoded.width,decoded.height)),w=Math.max(1,Math.round(decoded.width*scale)),h=Math.max(1,Math.round(decoded.height*scale));
     const pixels=new Uint8ClampedArray(w*h*4);
     for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(Math.min(decoded.height-1,Math.floor((y+.5)*decoded.height/h))*decoded.width+Math.min(decoded.width-1,Math.floor((x+.5)*decoded.width/w)))*4;
      pixels.set(decoded.rgba.subarray(i,i+4),(y*w+x)*4);
     }
     return {ok:false as const,error:e instanceof Error?e.message:"The silhouette frame could not be read.",source:"data:image/png;base64,"+encodeAtlasPng(w,h,pixels).toString("base64")};
    }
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
     return {ok:true as const,source,result,current,frameAdjusted:image.frameAdjusted};
    }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not validate the silhouette.",source};}
   });
  }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not generate the AI silhouette."};}
 });

/** Generate the native image before inventing any coordinates. Only a validated
 * candidate creates an unlocked revision. Previous maps and drafts are immutable.
 * High-resolution PNG is requested because the bounded server decoder can trace
 * it without introducing a new image dependency or recompressing the original.
 */
export const generateAtlasArtworkFirst=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({
 projectId:z.string().uuid(),expected:z.number().int().min(0).max(2147483646),setup:guidedSilhouetteSetupSchema,poles:polarSettingsSchema,
})).handler(async({data,context})=>{
 try{
  const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
  if(role.error||role.data!==true)throw Error("Only world owners and editors may generate Atlas artwork.");
  if(data.setup.projectId!==data.projectId)throw Error("World setup belongs to another project.");
  const key=process.env.OPENROUTER_API_KEY?.trim();if(!key)throw Error("GPT Image is not configured.");
  const scope={projectId:data.projectId,userId:context.userId},store=await import("./atlas-guided-draft.server");
  const before=await store.readGuidedRevision(scope);
  if((before?.revision??0)!==data.expected||before?.draft.planning)throw Error("Saved draft changed or another layer is still generating.");
  const setup=data.setup,all=await readResolvedAtlasLore(context.supabase,data.projectId);
  const entries=coastlineLoreScope(all,setup.focusEntryId??null);
  if(setup.focusEntryId&&!entries.some(e=>e.id===setup.focusEntryId&&e.type==="world"))throw Error("Choose an accessible world or start without one.");
  let rules:StyleRules|null=builtinStyle(setup.styleRef)?.rules??null;
  if(!rules){const found=await context.supabase.from("map_styles").select("rules").eq("project_id",data.projectId).eq("id",setup.styleRef).maybeSingle();if(!found.error&&found.data&&isStyleRules(found.data.rules))rules=found.data.rules;}
  if(!rules)throw Error("Choose an available map style.");
  const prompt=[
   "Create an original high-detail fantasy WORLD MAP, not an edit or a copy of Earth. Full 2:1 equirectangular projection, edge-to-edge, north at top, south at bottom, left and right edges join at the same longitude. No border, labels, symbols, grid, political lines, clouds, fog, compass or text.",
   "Use clearly distinct blue/cyan ocean and inland lakes versus green, ochre or stone land. Do not use white clouds, pale foam islands, ambiguous coloured seas or heavy vignettes. Mountains as fine coherent ridgelines, natural connected valleys, rivers and lakes. Large irregular continents and secondary island chains, not equal-sized islands. Keep the seam in open ocean except for continuous polar land.",
   "Approximately "+setup.continentCount+" non-polar major continents, plus any permanent land poles separately. Polar caps and island chains never consume the requested mainland count. "+landBalanceDirection(setup.landBalance)+" "+polarDirection(data.poles)+" Floating sea ice is not land.",
   "World direction: "+setup.brief.slice(0,700),
   "World and continent roles: "+coastlineRoleText(entries).slice(0,900),
   "Scoped geographic lore: "+silhouetteLoreText(entries).slice(0,1800),
   "Terrain lore: "+silhouetteLoreText(terrainLoreScope(all,setup.focusEntryId??null)).slice(0,1100),
   "Visual treatment: "+rulesToPrompt(rules).slice(0,1000)+". Maintain clear blue water versus permanent land even if a style instruction conflicts.",
   ATLAS_TERRAIN_ONLY
  ].join("\n");
  const {charged}=await import("./coins.server");
  return await charged(context.userId,"map_hd",async()=>{
   const {generateOpenRouterArtwork}=await import("./openrouter-artwork.server");
   const response=await generateOpenRouterArtwork(key,prompt,ATLAS_FINAL_GPT_SIZE,false,[],undefined,undefined,{legacyModel:ATLAS_FINAL_GPT,map:true,binary:true,nativeAtlasFinal:true,nativeAtlasPng:true});
   if(!response.ok)throw Error("GPT Sunburst could not generate world artwork.");
   const bytes=new Uint8Array(await response.arrayBuffer());
   if(!bytes.length||bytes.length>ATLAS_FINAL_MAX_BYTES)throw Error("Native artwork exceeds its storage limit.");
   const {decodeAtlasMaskPng}=await import("./atlas-png-decode.server");
   const decoded=decodeAtlasMaskPng(bytes,true),id=crypto.randomUUID();
   const art=atlasFinalArtworkSchema.parse({id,artist:"gpt",width:decoded.width,height:decoded.height,mime:"image/png",bytes:bytes.length,styleRef:setup.styleRef});
   const result=traceArtworkCoastline(sampleWorldArtwork(decoded.rgba,decoded.width,decoded.height),512,256,data.poles);
   const next=changeGuidedDraft(before?.draft??null,{kind:"replaceSilhouette",request:guidedRequestSchema.parse({...setup,landBalance:"lore",approvedCoastlines:result.approved})});
   const candidate=guidedDraftSchema.parse({...next,sourceArtwork:art});
   const stillAllowed=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
   if(stillAllowed.error||stillAllowed.data!==true)throw Error("Project access changed.");
   const bucket=(await import("@/integrations/supabase/client.server")).supabaseAdmin.storage.from("calibre-spark-atlas"),path=atlasFinalPath(context.userId,art);
   const uploaded=await bucket.upload(path,new Blob([bytes],{type:art.mime}),{contentType:art.mime,upsert:false,cacheControl:"0"});
   if(uploaded.error)throw Error("Could not save the native original artwork. Previous drafts are unchanged.");
   try{
    const signed=await bucket.createSignedUrl(path,300);
    if(signed.error||!signed.data)throw Error("Could not open the saved artwork.");
    const current=await store.appendGuidedRevision(scope,data.expected,candidate);
    return {ok:true as const,current,source:signed.data.signedUrl,result};
   }catch(e){await bucket.remove([path]).catch(()=>{});throw e;}
  });
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not generate artwork-led geography."};}
});
