import {loreBindingsSchema,loreBindingSchema} from "./atlas-lore-binding-schema";
import {materializeLoreBindings,retainLoreBindings} from "./atlas-lore-bindings";
import {developmentLayers,developmentLayerSchema,guidedDevelopmentSchema,proposedNaturalRegionsSchema,type DevelopmentLayer} from "./atlas-overlay-proposals";
import {proposeDevelopment} from "./atlas-development-proposals";
import {z} from "zod";
import {fullAtlasWorldInputSchema} from "./atlas-full-world";
import {approvedCoastlinesSchema} from "./approved-coastlines";
import {assertApprovedCoastlines} from "./coastline-study";
import {assertOriginalImageCoastline} from "./atlas-earth-screen";
import {worldPlanInputSchema,type WorldPlan} from "./world-plan";
import {worldPlanningInputSchema} from "./world-planning-input";
import {atlasWorldArtworkModelSchema} from "./atlas-map-queue";
import {generateLocalPhysicalLayer} from "./atlas-staged-geography";
import {proposeWorldRegions} from "./world-regions";
import {seasonalClimateSettingsSchema} from "./atlas-seasonal-climate";
import {regionOverlaySchema,validateRegionOverlay,scopeRegionOverlay,vectorizeRegionOverlay,regionTraceReviewSchema} from "./atlas-region-overlay";
import {regionPayloadBytes} from "./atlas-region-vectors";
import {terrainOverlaySchema,validateTerrainOverlay,terrainCandidateFromOverlay,terrainPassSchema,mergeTerrainOverlay} from "./atlas-terrain-overlay";
import {atlasFinalArtworkSchema} from "./atlas-final-artwork";
import {namedGeographySchema,namedContinentAssignmentsSchema} from "./atlas-named-geography-schema";
import {namedSitesSchema} from "./atlas-named-sites-schema";
import {namedRoutesSchema} from "./atlas-named-routes-schema";
import {namedWaterSchema} from "./atlas-named-water-schema";
import {validateNamedWaterGeometry} from "./atlas-named-water";
import {validateNamedSiteGeometry} from "./atlas-named-sites";
import {validateNamedGeometry} from "./atlas-named-geography";
export const guidedPhysicalLayers=["elevation","hydrology","climate","biomes"] as const;
export type GuidedPhysicalLayer=typeof guidedPhysicalLayers[number];
export const guidedPresentationSchema=z.object({size:z.enum(["2048x1024","4096x2048"]),styleRef:z.string().min(1).max(128),artworkModel:atlasWorldArtworkModelSchema.nullable(),regionDensity:z.enum(["off","sparse","moderate","dense"])}).refine(p=>p.artworkModel!=="bytedance-seed/seedream-5-5"||p.size==="2048x1024","Seedream requires standard globe resolution.");
export type GuidedPresentation=z.infer<typeof guidedPresentationSchema>;
export const guidedRequestSchema=fullAtlasWorldInputSchema.omit({id:true}).extend({
 size:z.enum(["2048x1024","4096x2048"]),approvedCoastlines:approvedCoastlinesSchema,
 north:z.literal(90),south:z.literal(-90),spanKm:z.number().positive(),
 coastlineDetail:z.literal("exact"),
}).refine(p=>p.artworkModel!=="bytedance-seed/seedream-5-5"||p.size==="2048x1024","Seedream requires standard globe resolution.");
export type GuidedRequest=z.infer<typeof guidedRequestSchema>;
export const guidedSilhouetteSetupSchema=z.object(guidedRequestSchema.shape).omit({approvedCoastlines:true}).refine(p=>p.artworkModel!=="bytedance-seed/seedream-5-5"||p.size==="2048x1024","Seedream requires standard globe resolution.");
const layer=z.enum(guidedPhysicalLayers);
export const guidedDraftSchema=z.object({
 version:z.literal(1),request:guidedRequestSchema,coastlineLocked:z.boolean(),
 silhouetteReview:z.literal(true).optional(),
 physical:worldPlanInputSchema.nullable(),approved:z.array(layer).max(4),
 regionStage:z.enum(["open","approved","skipped"]).optional(),regionOverlay:regionOverlaySchema.optional(),terrainOverlay:terrainOverlaySchema.optional(),
 // Legacy combined plans have no generated prefix and remain readable.
 generated:z.array(layer).max(4).optional(),regions:proposedNaturalRegionsSchema.optional(),regionTraceReview:regionTraceReviewSchema.optional(),regionsApproved:z.boolean().optional(),development:guidedDevelopmentSchema.optional(),loreBindings:loreBindingsSchema.optional(),
 planning:z.object({id:z.string().uuid(),startedAt:z.number().int().nonnegative(),stage:z.enum(["elevation","biomes","regionOverlay","terrainOverlay","finalArtwork"]).optional()}).nullable(),
 namedGeography:namedGeographySchema.optional(),namedSites:namedSitesSchema.optional(),namedRoutes:namedRoutesSchema.optional(),namedWater:namedWaterSchema.optional(),
 finalArtwork:atlasFinalArtworkSchema.optional(),
 // Original provider artwork adopted as a reference; downstream edits may invalidate
 // finalArtwork, but must never discard the artwork that started this draft.
 sourceArtwork:atlasFinalArtworkSchema.optional(),
 error:z.string().max(1000).nullable(),
}).superRefine((draft,ctx)=>{
 if((draft.silhouetteReview&&draft.coastlineLocked)||draft.approved.some((value,i)=>value!==guidedPhysicalLayers[i])||
    (!draft.coastlineLocked&&(!!draft.physical||!!draft.planning||draft.approved.length>0))||
    (!draft.physical&&draft.approved.length>0)||
    (!!draft.planning&&!draft.planning.stage&&(!!draft.physical||draft.approved.length>0))||
    (!!draft.planning?.stage&&(draft.planning.stage==="elevation"||draft.planning.stage==="biomes")&&guidedPhysicalLayers[draft.approved.length]!==draft.planning.stage)||
    (draft.planning?.stage==="regionOverlay"&&(!draft.coastlineLocked||!!draft.physical||draft.regionStage!=="open"))||
    (draft.planning?.stage==="terrainOverlay"&&(!draft.coastlineLocked||draft.regionStage==="open"||draft.approved.length>0))||
    (draft.planning?.stage==="finalArtwork"&&(!draft.coastlineLocked||draft.approved.length!==4||!draft.physical))||
    (!draft.coastlineLocked&&(!!draft.regionStage||!!draft.regionOverlay||!!draft.terrainOverlay))||
    (draft.terrainOverlay&&!draft.physical)||
    (draft.regionStage==="approved"&&!draft.regionOverlay)||(draft.regionOverlay&&draft.regionStage!=="approved"&&draft.regionStage!=="open")||
    (draft.regionStage==="open"&&!!draft.physical)||
    (!!draft.namedGeography&&(!draft.coastlineLocked||draft.namedGeography.worldEntryId!==draft.request.focusEntryId||(draft.namedGeography.approved?draft.regionStage!=="skipped":draft.regionStage!=="open")))||
    (draft.generated!==undefined&&(draft.generated.some((v,i)=>v!==guidedPhysicalLayers[i])||draft.generated.length<draft.approved.length||(!draft.physical&&draft.generated.length>0)||(!!draft.physical&&!draft.generated.length)))||
    (draft.regions!==undefined&&draft.approved.length!==4)||
    (draft.regionsApproved===true&&(!draft.regions||draft.approved.length!==4))||
    (draft.development!==undefined&&(draft.approved.length!==4||(draft.request.regionDensity!=="off"&&!draft.regionsApproved&&!draft.namedGeography?.approved)))||
    (draft.loreBindings!==undefined&&draft.approved.length!==4)||
    (!!draft.namedSites&&(!draft.namedGeography?.approved||!draft.physical||draft.approved.length!==4))||
    (!!draft.namedWater&&(!draft.namedGeography?.approved||!draft.physical||draft.approved.length!==4))||
    (!!draft.namedRoutes&&(!draft.namedSites||draft.namedRoutes.realmId!==draft.namedSites.realmId||draft.namedRoutes.approved&&!draft.namedSites.approved))||
    (draft.physical&&!matchesGuidedCoast(draft.request,draft.physical))){
   ctx.addIssue({code:z.ZodIssueCode.custom,message:"Invalid guided layer approvals or physical geography."});
 }else{
  if(draft.namedGeography){try{validateNamedGeometry(draft.namedGeography,draft.request.approvedCoastlines);}catch{ctx.addIssue({code:z.ZodIssueCode.custom,message:"Invalid named geographic placement."});}}
  if(draft.regionOverlay){try{validateRegionOverlay(draft.regionOverlay,draft.request.approvedCoastlines);}catch{ctx.addIssue({code:z.ZodIssueCode.custom,message:"Invalid saved region overlay."});}}
  if(draft.terrainOverlay){try{validateTerrainOverlay(draft.terrainOverlay,draft.request.approvedCoastlines);}catch{ctx.addIssue({code:z.ZodIssueCode.custom,message:"Invalid saved terrain overlay."});}}
  if(draft.namedWater&&draft.namedGeography&&draft.physical){try{validateNamedWaterGeometry(draft.namedWater,draft.namedGeography.realmId,draft.physical);}catch{ctx.addIssue({code:z.ZodIssueCode.custom,message:"Invalid named water identity assignment."});}}
  if(draft.namedSites&&draft.namedGeography&&draft.physical){try{validateNamedSiteGeometry(draft.namedSites,{realmId:draft.namedGeography.realmId,continents:draft.namedGeography.assignments.map(a=>({...a,name:"",geometry:draft.request.approvedCoastlines.rings[a.anchor]}))},draft.physical);}catch{ctx.addIssue({code:z.ZodIssueCode.custom,message:"Invalid named site geography."});}}
  if(draft.loreBindings){try{materializeLoreBindings(draft,true);}catch{ctx.addIssue({code:z.ZodIssueCode.custom,message:"Invalid or unavailable lore binding anchors."});}}
 }
});
export type GuidedDraft=z.infer<typeof guidedDraftSchema>;
export type GuidedRevision={revision:number;createdAt:string;draft:GuidedDraft};
export type GuidedHistory={revision:number;createdAt:string;coastlineLocked:boolean;physical:boolean;approved:number;planning:boolean};
export const guidedChangeSchema=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("capture"),request:guidedRequestSchema}),
 z.object({kind:z.literal("captureAndLock"),request:guidedRequestSchema}),
 z.object({kind:z.literal("replaceSilhouette"),request:guidedRequestSchema}),
 z.object({kind:z.literal("adoptArtwork"),artworkId:z.string().uuid(),coast:approvedCoastlinesSchema}),
 z.object({kind:z.literal("setNamedContinents"),realmId:z.string().uuid(),assignments:namedContinentAssignmentsSchema}),
 z.object({kind:z.literal("approveNamedContinents"),allowMissing:z.boolean()}),
 z.object({kind:z.literal("reopenNamedContinents")}),
 z.object({kind:z.literal("removeNamedRegion"),entryId:z.string().uuid()}),
 z.object({kind:z.literal("approveNamedRegions"),allowMissing:z.boolean()}),
 z.object({kind:z.literal("reopenNamedRegions")}),
 z.object({kind:z.literal("openRegionOverlay")}),
 z.object({kind:z.literal("setRegionOverlay"),overlay:regionOverlaySchema}),
 z.object({kind:z.literal("approveRegionOverlay")}),
 z.object({kind:z.literal("repairRegionOverlay")}),
 z.object({kind:z.literal("skipRegionOverlay")}),
 z.object({kind:z.literal("setTerrainOverlay"),overlay:terrainOverlaySchema,seed:z.number().int().min(0).max(4294967295),pass:terrainPassSchema.optional()}),
 z.object({kind:z.literal("approveTerrainOverlay")}),
 z.object({kind:z.literal("approveEnvironment")}),
 z.object({kind:z.literal("generateNaturalRegions")}),
 z.object({kind:z.literal("lock")}),
 z.object({kind:z.literal("unlock")}),
 z.object({kind:z.literal("approve"),layer}),
 z.object({kind:z.literal("reopen"),layer}),
 z.object({kind:z.literal("discardPhysical")}),
 z.object({kind:z.literal("generateLayer"),layer,seed:z.number().int().min(0).max(4294967295)}),
 z.object({kind:z.literal("setSeasonalClimate"),settings:seasonalClimateSettingsSchema}),
 z.object({kind:z.literal("setClimateFeedback"),enabled:z.boolean()}),
 z.object({kind:z.literal("generateRegions")}),
 z.object({kind:z.literal("approveRegions")}),
 z.object({kind:z.literal("reopenRegions")}),
 z.object({kind:z.literal("generateDevelopment"),layer:developmentLayerSchema}),
 z.object({kind:z.literal("approveDevelopment"),layer:developmentLayerSchema}),
 z.object({kind:z.literal("reopenDevelopment"),layer:developmentLayerSchema}),
 z.object({kind:z.literal("presentation"),settings:guidedPresentationSchema}),
 z.object({kind:z.literal("setBindingRealm"),realmId:z.string().uuid()}),
 z.object({kind:z.literal("addLoreBinding"),binding:loreBindingSchema}),
 z.object({kind:z.literal("removeLoreBinding"),id:z.string().uuid()}),
 z.object({kind:z.literal("approveLoreBindings")}),
 z.object({kind:z.literal("reopenLoreBindings")}),
 z.object({kind:z.literal("recover")}),
 z.object({kind:z.literal("restore"),revision:z.number().int().positive()}),
]);
export type GuidedChange=z.infer<typeof guidedChangeSchema>;
export const GUIDED_PLANNING_LEASE_MS=15*60*1000;
export function generatedGuidedLayers(draft:GuidedDraft){return draft.generated??(draft.physical?[...guidedPhysicalLayers]:[]);}
export function nextGuidedLayer(draft:GuidedDraft){return guidedPhysicalLayers[draft.approved.length];}
function requireOpenLayer(draft:GuidedDraft,layer:GuidedPhysicalLayer){
 if(draft.regionStage==="open")throw Error("Review and approve or explicitly skip the region overlay first.");
 if(!draft.coastlineLocked||draft.planning||nextGuidedLayer(draft)!==layer)throw Error("Approve the preceding layers and reopen the layer you want to generate.");
 if(layer!=="elevation"&&!draft.physical)throw Error("Generate the elevation layer first.");
}
export function setGuidedPhysicalLayer(draft:GuidedDraft,layer:GuidedPhysicalLayer,physical:WorldPlan){
 requireOpenLayer(draft,layer);
 if(!matchesGuidedCoast(draft.request,physical))throw Error("A layer cannot change the approved coastline or planet settings.");
 // Prevent a generator result from modifying an already accepted upstream layer.
 const old=draft.physical;
 if(layer!=="elevation"&&old&&JSON.stringify(old.seasonalClimate)!==JSON.stringify(physical.seasonalClimate))throw Error("A layer generator cannot change the saved orbital settings.");
 if(layer!=="elevation"&&old&&old.climateFeedback!==physical.climateFeedback)throw Error("A layer generator cannot change the saved annual climate model.");
 if(layer!=="elevation"&&old&&JSON.stringify(old.elevation)!==JSON.stringify(physical.elevation))throw Error("A downstream layer cannot change approved elevation.");
 if((layer==="climate"||layer==="biomes")&&old&&(JSON.stringify(old.rivers)!==JSON.stringify(physical.rivers)||JSON.stringify(old.lakes)!==JSON.stringify(physical.lakes)))throw Error("A downstream layer cannot change approved water.");
 return guidedDraftSchema.parse({...draft,physical,namedSites:undefined,namedRoutes:undefined,namedWater:undefined,finalArtwork:undefined,...(layer==="elevation"||layer==="hydrology"?{terrainOverlay:undefined}:{}),generated:guidedPhysicalLayers.slice(0,guidedPhysicalLayers.indexOf(layer)+1),regions:undefined,regionTraceReview:undefined,regionsApproved:undefined,development:undefined,loreBindings:undefined,error:null});
}
export function matchesGuidedCoast(request:GuidedRequest,plan:WorldPlan){
 const coast=request.approvedCoastlines;
 return !plan.sourceImagePath&&!plan.elevation.sourceImagePath&&!plan.layerBasis&&!plan.generationOverlays&&
  JSON.stringify(plan.landmasses)===JSON.stringify(coast.rings)&&
  JSON.stringify(plan.polarSettings)===JSON.stringify(coast.poles)&&
  plan.spanKm===request.spanKm&&plan.latitudes.north===90&&plan.latitudes.south===-90&&
  plan.coastlineSeed===coast.proceduralSeed&&plan.coastlineSource===(coast.proceduralSeed===undefined?"image-silhouette":"procedural");
}
export function guidedPlanningInput(request:GuidedRequest){
 return worldPlanningInputSchema.parse({...request,aspect:2,globeTexture:true,imageDataUrl:null});
}
export function changeGuidedDraft(current:GuidedDraft|null,action:GuidedChange,now=Date.now()):GuidedDraft{
 if(current?.planning){
  if(action.kind!=="recover"||now-current.planning.startedAt<GUIDED_PLANNING_LEASE_MS)
   throw Error("A terrain planning request is still recorded. Refresh before making another change.");
  return guidedDraftSchema.parse({...current,planning:null,error:"The previous planning request could not be confirmed. Review Spark Activity and coin history before choosing to retry."});
 }
 if(action.kind==="adoptArtwork"){
  // Only adopt a saved original from the exact active draft. Never carry
  // coordinates or approvals across changed geography. Imported maps and
  // immutable earlier revisions are not changed by this operation.
  if(!current?.finalArtwork||current.finalArtwork.id!==action.artworkId||!canRenderGuided(current))throw Error("Open the current saved original artwork before adopting its geography.");
  if(action.coast.proceduralSeed!==undefined||JSON.stringify(action.coast.poles)!==JSON.stringify(current.request.approvedCoastlines.poles))throw Error("The artwork trace must use the saved world's polar settings.");
  assertApprovedCoastlines(action.coast,"lore");
  assertOriginalImageCoastline(action.coast);
  return guidedDraftSchema.parse({version:1,request:{...current.request,landBalance:"lore",approvedCoastlines:action.coast},coastlineLocked:false,silhouetteReview:true,physical:null,approved:[],planning:null,error:null,sourceArtwork:current.finalArtwork});
 }
 if(action.kind==="replaceSilhouette"){
  // A new immutable revision deliberately replaces the active draft only.
  // The store's expected revision prevents a concurrent overwrite.
  assertApprovedCoastlines(action.request.approvedCoastlines,action.request.landBalance);
  assertOriginalImageCoastline(action.request.approvedCoastlines);
  return guidedDraftSchema.parse({version:1,request:action.request,coastlineLocked:false,silhouetteReview:true,physical:null,approved:[],planning:null,error:null});
 }
 if(action.kind==="capture"||action.kind==="captureAndLock"){
  if(current?.coastlineLocked)throw Error("Unlock the saved coastline before replacing it. Previous revisions are retained.");
  assertApprovedCoastlines(action.request.approvedCoastlines,action.request.landBalance);
  // Screen newly captured image outlines without changing historical saved maps.
  if(action.kind==="captureAndLock")assertOriginalImageCoastline(action.request.approvedCoastlines);
  return guidedDraftSchema.parse({version:1,request:action.request,coastlineLocked:action.kind==="captureAndLock",...(action.kind==="captureAndLock"?{regionStage:"open"}:{}),physical:null,approved:[],planning:null,error:null});
 }
 if(!current)throw Error("Save a coastline first.");
 // The same marked pixels get independent identities; keep all downstream
 // approvals, existing vector regions, lore bindings and artwork unchanged.
 if(action.kind==="repairRegionOverlay"){
  if(!current.coastlineLocked||!current.regionOverlay||current.namedGeography)throw Error("No anonymous region overlay to repair.");
  return guidedDraftSchema.parse({...current,regionOverlay:scopeRegionOverlay(current.regionOverlay,current.request.approvedCoastlines),error:null});
 }
 let next:GuidedDraft;
 switch(action.kind){
  case "lock":next={...current,coastlineLocked:true,...(current.silhouetteReview?{silhouetteReview:undefined,regionStage:"open" as const}:{}),error:null};break;
  case "unlock":next={...current,coastlineLocked:false,silhouetteReview:current.regionStage!==undefined?true:current.silhouetteReview,regionStage:undefined,regionOverlay:undefined,namedGeography:undefined,terrainOverlay:undefined,physical:null,approved:[],generated:undefined,regions:undefined,regionTraceReview:undefined,regionsApproved:undefined,development:undefined,loreBindings:undefined,error:null};break;
  case "setNamedContinents":case "approveNamedContinents":case "reopenNamedContinents":case "removeNamedRegion":case "approveNamedRegions":case "reopenNamedRegions":{
   if(!current.coastlineLocked||current.physical||!current.request.focusEntryId)throw Error("Review named geography on the locked silhouette before generating terrain.");
   const g=current.namedGeography;
   if(action.kind==="setNamedContinents"){
    if(g?.continentsApproved)throw Error("Reopen continent identities before changing them.");
    next={...current,regionStage:"open",namedGeography:{worldEntryId:current.request.focusEntryId,realmId:action.realmId,assignments:action.assignments,continentsApproved:false,areas:[],issues:[],approved:false},error:null};break;
   }
   if(!g)throw Error("Assign the named continents first.");
   if(action.kind==="approveNamedContinents"){
    if(g.continentsApproved||!g.assignments.length)throw Error("Choose at least one continent identity first.");
    next={...current,namedGeography:{...g,continentsApproved:true},error:null};break;
   }
   if(action.kind==="reopenNamedContinents"){
    next={...current,regionStage:"open",namedGeography:{...g,continentsApproved:false,approved:false,areas:[],issues:[]},error:null};break;
   }
   if(action.kind==="reopenNamedRegions"){
    if(!g.approved)throw Error("Named regions are not approved.");
    next={...current,regionStage:"open",namedGeography:{...g,approved:false},error:null};break;
   }
   if(!g.continentsApproved||g.approved)throw Error("Approve continents and open the named region review first.");
   if(action.kind==="removeNamedRegion"){next={...current,namedGeography:{...g,areas:g.areas.filter(a=>a.entryId!==action.entryId)},error:null};break;}
   if(!g.areas.length&&!action.allowMissing)throw Error("Generate and review named areas first.");
   // The named layer replaces the anonymous categorical proposal, not
   // the coast or later independently calculated natural-region substrate.
   next={...current,regionStage:"skipped",regionOverlay:undefined,namedGeography:{...g,approved:true},error:null};break;
  }
  case "openRegionOverlay":case "setRegionOverlay":case "approveRegionOverlay":case "skipRegionOverlay":{
   if(!current.coastlineLocked||current.physical)throw Error("Region layout can be edited before terrain is generated. The saved terrain must be discarded explicitly first.");
   if(action.kind==="openRegionOverlay"){next={...current,regionStage:"open",namedGeography:undefined,error:null};break;}
   if(current.regionStage!=="open")throw Error("Open the region overlay for editing first.");
   if(action.kind==="skipRegionOverlay"){next={...current,regionStage:"skipped",regionOverlay:undefined,namedGeography:undefined,error:null};break;}
   if(action.kind==="setRegionOverlay"){if(current.namedGeography)throw Error("Choose the anonymous-region alternative explicitly before changing its overlay.");next={...current,regionOverlay:scopeRegionOverlay(action.overlay,current.request.approvedCoastlines),error:null};break;}
   if(!current.regionOverlay)throw Error("Generate and review a region overlay first.");
   if(current.namedGeography)throw Error("Review the named layer or explicitly reopen the anonymous alternative.");
   next={...current,regionStage:"approved",regionOverlay:scopeRegionOverlay(current.regionOverlay,current.request.approvedCoastlines),error:null};break;
  }
  case "setTerrainOverlay":{
   if(!current.coastlineLocked||current.regionStage==="open"||current.approved.length)throw Error("Review the regions and reopen elevation before replacing terrain.");
   const pass=action.pass??"both",coast=current.request.approvedCoastlines;
   const combined=mergeTerrainOverlay(current.terrainOverlay,action.overlay,coast,pass);
   const seed=pass!=="both"&&current.terrainOverlay?current.physical?.elevation.detail?.seed??action.seed:action.seed;
   const {overlay,physical}=terrainCandidateFromOverlay(current.request,combined,seed);
   // A partial replacement must survive vector conversion and preserve the
   // other reviewed candidate exactly at the mask level, or save nothing.
   if(pass!=="both"){
    const add=pass==="mountains"?"1":"2",keep=pass==="mountains"?"2":"1";
    if(!overlay.cells.includes(add))throw Error("No usable "+pass+" survived terrain conversion. The previous draft is unchanged.");
    if(current.terrainOverlay&&Array.from(current.terrainOverlay.cells).some((v,i)=>(v===keep)!==(overlay.cells[i]===keep)))throw Error("The proposed "+pass+" would change the retained terrain layer. The previous draft is unchanged.");
   }
   next={...current,terrainOverlay:overlay,physical,generated:["elevation","hydrology"],regions:undefined,regionTraceReview:undefined,regionsApproved:undefined,development:undefined,loreBindings:undefined,error:null};break;
  }
  case "approveTerrainOverlay":{
   if(!current.terrainOverlay||!current.physical||current.approved.length||current.regionStage==="open")throw Error("Review the generated mountains and lakes first.");
   const climate=generateLocalPhysicalLayer(current.request,current.physical,"climate",0);
   const physical=generateLocalPhysicalLayer(current.request,climate,"biomes",0);
   next={...current,physical,generated:[...guidedPhysicalLayers],approved:["elevation","hydrology"],error:null};break;
  }
  case "approveEnvironment":{
   if(!current.physical||!current.terrainOverlay||current.approved.length!==2||generatedGuidedLayers(current).length!==4)throw Error("Review the calculated environment first.");
   next={...current,approved:[...guidedPhysicalLayers],error:null};break;
  }
  case "approve":{
   if(!current.physical||!generatedGuidedLayers(current).includes(action.layer)||guidedPhysicalLayers[current.approved.length]!==action.layer)throw Error("Review and approve the preceding physical layers first.");
   next={...current,approved:[...current.approved,action.layer]};break;
  }
  case "reopen":{
   const index=current.approved.indexOf(action.layer);if(index<0)throw Error("That layer has not been approved.");
   next={...current,approved:current.approved.slice(0,index),regions:undefined,regionTraceReview:undefined,regionsApproved:undefined,development:undefined,loreBindings:undefined};break;
  }
  case "presentation":{
   const settings=guidedPresentationSchema.parse(action.settings);
   next={...current,request:{...current.request,...settings,artworkModel:settings.artworkModel??undefined},...(settings.regionDensity!==current.request.regionDensity?{regions:undefined,regionTraceReview:undefined,regionsApproved:undefined,development:undefined,loreBindings:retainLoreBindings(current.loreBindings,["region","political","culture","resource","settlement","route"])}:{})};break;
  }
  case "setSeasonalClimate":{
   requireOpenLayer(current,"climate");
   if(!generatedGuidedLayers(current).includes("climate"))throw Error("Generate and review the climate layer before saving orbital settings.");
   const settings=seasonalClimateSettingsSchema.parse(action.settings);
   // When circulation feedback is active, the new tilt also changes the annual
   // estimate. Accepted water is never rewritten. Downstream review is required.
   next={...current,physical:{...current.physical!,seasonalClimate:settings,biomes:[],customBiomes:undefined,biomeZoneReview:undefined},generated:guidedPhysicalLayers.slice(0,3),regions:undefined,regionTraceReview:undefined,regionsApproved:undefined,development:undefined,loreBindings:undefined,error:null};break;
  }
  case "setClimateFeedback":{
   requireOpenLayer(current,"climate");
   if(!generatedGuidedLayers(current).includes("climate"))throw Error("Generate and review the climate layer before selecting its model.");
   const old=current.physical!;
   const physical={...old,climateFeedback:action.enabled?"circulation-v1" as const:undefined,biomes:[],customBiomes:undefined,biomeZoneReview:undefined};
   next={...current,physical,generated:guidedPhysicalLayers.slice(0,3),regions:undefined,regionTraceReview:undefined,regionsApproved:undefined,development:undefined,loreBindings:undefined,error:null};break;
  }
  case "generateLayer":{
   requireOpenLayer(current,action.layer);
   const physical=generateLocalPhysicalLayer(current.request,current.physical,action.layer,action.seed);
   return setGuidedPhysicalLayer(current,action.layer,physical);
  }
  case "generateRegions":case "generateNaturalRegions":{
   if(!current.physical||current.approved.length!==4||current.regionsApproved)throw Error("Approve all physical layers and reopen natural regions before generating.");
   const base={...current,regions:undefined,regionTraceReview:undefined,regionsApproved:false,development:undefined,loreBindings:retainLoreBindings(current.loreBindings,["region","political","culture","resource","settlement","route"]),error:null};
   // Keep headroom for review data and later lore bindings inside the
   // existing 512 KiB immutable revision storage limit.
   const budget=Math.max(0,Math.min(220000,480000-regionPayloadBytes(base)));
   const trace=action.kind==="generateRegions"&&current.regionStage==="approved"&&current.regionOverlay?vectorizeRegionOverlay(current.regionOverlay,current.request.approvedCoastlines,budget):null;
   next={...base,regions:trace?.regions??proposeWorldRegions(current.physical,current.request.regionDensity,2,true),regionTraceReview:trace?.review};break;
  }
  case "approveRegions":{
   if(!current.regions||current.approved.length!==4)throw Error("Generate and review natural regions first.");
   next={...current,regionsApproved:true};break;
  }
  case "reopenRegions":{
   if(!current.regionsApproved)throw Error("Natural regions are not approved.");
   next={...current,regionsApproved:false,development:undefined,loreBindings:retainLoreBindings(current.loreBindings,["region","political","culture","resource","settlement","route"])};break;
  }
  case "generateDevelopment":case "approveDevelopment":case "reopenDevelopment":{
   if(!current.physical||current.approved.length!==4||(current.request.regionDensity!=="off"&&!current.regionsApproved&&!current.namedGeography?.approved))throw Error("Approve the physical geography and named or natural region layers first.");
   const d:import("./atlas-overlay-proposals").GuidedDevelopment=current.development??{approved:[]},index=developmentLayers.indexOf(action.layer);
   if(action.kind==="reopenDevelopment"){
    if(!d.approved.includes(action.layer))throw Error("That layer has not been approved.");
    const development={...d,approved:d.approved.slice(0,index)};
    for(const id of developmentLayers.slice(index+1))delete development[id];
    next={...current,development,loreBindings:retainLoreBindings(current.loreBindings,action.layer==="resources"?["resource","settlement","route"]:action.layer==="settlements"?["settlement","route"]:["route"])};break;
   }
   if(developmentLayers[d.approved.length]!==action.layer)throw Error("Approve the preceding development layers first.");
   if(action.kind==="generateDevelopment"){
    const development={...d,[action.layer]:proposeDevelopment(current.physical,action.layer,d,current.namedGeography)};
    for(const id of developmentLayers.slice(index+1))delete development[id];
    next={...current,development,loreBindings:retainLoreBindings(current.loreBindings,action.layer==="resources"?["resource","settlement","route"]:action.layer==="settlements"?["settlement","route"]:["route"])};break;
   }
   if(d[action.layer]===undefined)throw Error("Generate and review the proposals first.");
   next={...current,development:{...d,approved:[...d.approved,action.layer]}};break;
  }
  case "setBindingRealm":{
   if(current.approved.length!==4||!current.physical)throw Error("Approve the physical layers first.");
   if(current.namedGeography?.approved&&current.namedGeography.realmId!==action.realmId)throw Error("Use the world already reviewed in named geography.");
   if(current.loreBindings?.approved&&current.loreBindings.realmId!==action.realmId)throw Error("Reopen the lore placements before changing worlds.");
   if(current.loreBindings?.items.length&&current.loreBindings.realmId!==action.realmId)throw Error("Remove existing lore bindings before changing worlds.");
   next={...current,loreBindings:current.loreBindings??{realmId:action.realmId,items:[],approved:false}};
   if(next.loreBindings?.realmId!==action.realmId)next={...next,loreBindings:{realmId:action.realmId,items:[],approved:false}};break;
  }
  case "addLoreBinding":case "removeLoreBinding":case "approveLoreBindings":case "reopenLoreBindings":{
   const bindings=current.loreBindings;
   if(!current.physical||current.approved.length!==4||!bindings)throw Error("Choose a world and approve the physical layers first.");
   if(action.kind==="reopenLoreBindings"){next={...current,loreBindings:{...bindings,approved:false}};break;}
   if(bindings.approved)throw Error("Reopen the lore bindings before changing them.");
   if(action.kind==="addLoreBinding"){
    const b=action.binding,g=current.namedGeography;
    if(g?.approved&&b.from===null&&b.to===null&&((b.kind==="continent"&&g.assignments.some(a=>a.anchor===b.anchor&&a.entryId===b.entryId))||(b.kind==="region"&&g.areas.some(a=>a.entryId===b.entryId))))throw Error("This lore entry already has a reviewed named outline. Use a dated placement only if it represents a different historical extent.");
    next={...current,loreBindings:{...bindings,items:[...bindings.items,b]}};
   }
   else if(action.kind==="removeLoreBinding")next={...current,loreBindings:{...bindings,items:bindings.items.filter(b=>b.id!==action.id)}};
   else next={...current,loreBindings:{...bindings,approved:true}};
   break;
  }
  case "discardPhysical":
   if(current.approved.length)throw Error("Reopen elevation before replacing the physical plan.");
   next={...current,physical:null,terrainOverlay:undefined,generated:undefined,regions:undefined,regionTraceReview:undefined,regionsApproved:undefined,development:undefined,loreBindings:undefined,error:null};break;
  default:throw Error("Unsupported draft change.");
 }
 // Saved artwork belongs to this approved revision; an edited plan must
 // be rendered again. History still retains its original image reference.
 return guidedDraftSchema.parse({...next,...(next.physical!==current.physical||next.namedGeography!==current.namedGeography||next.approved.length!==4?{namedSites:undefined,namedRoutes:undefined,namedWater:undefined}:{}),finalArtwork:undefined});
}
export function startGuidedPlanning(current:GuidedDraft,id:string,now=Date.now()){
 if(current.regionStage==="open")throw Error("Approve or explicitly skip the region overlay first.");
 if(!current.coastlineLocked||current.physical||current.planning)throw Error("Approve the coastline and finish the existing physical draft first.");
 assertApprovedCoastlines(current.request.approvedCoastlines,current.request.landBalance);
 return guidedDraftSchema.parse({...current,planning:{id,startedAt:now},error:null});
}
export function finishGuidedPlanning(current:GuidedDraft,id:string,physical:WorldPlan|null,error:string|null){
 if(current.planning?.id!==id)throw Error("The planning revision is no longer current.");
 return guidedDraftSchema.parse({...current,planning:null,physical,approved:[],error:error?.slice(0,1000)??null});
}
export function startGuidedLayerPlanning(current:GuidedDraft,id:string,stage:"elevation"|"biomes",now=Date.now()){
 requireOpenLayer(current,stage);
 assertApprovedCoastlines(current.request.approvedCoastlines,current.request.landBalance);
 return guidedDraftSchema.parse({...current,finalArtwork:undefined,planning:{id,startedAt:now,stage},error:null});
}
export function finishGuidedLayerPlanning(current:GuidedDraft,id:string,physical:WorldPlan|null,error:string|null){
 if(current.planning?.id!==id||(current.planning.stage!=="elevation"&&current.planning.stage!=="biomes"))throw Error("The layer planning revision is no longer current.");
 const clean=guidedDraftSchema.parse({...current,planning:null,error:error?.slice(0,1000)??null});
 return physical?setGuidedPhysicalLayer(clean,current.planning.stage,physical):clean;
}
export function canRenderGuided(draft:GuidedDraft|null|undefined):draft is GuidedDraft&{physical:WorldPlan}{
 return !!draft?.coastlineLocked&&!!draft.physical&&!draft.planning&&draft.approved.length===guidedPhysicalLayers.length&&(draft.request.regionDensity==="off"||draft.regionsApproved===true||draft.namedGeography?.approved===true||(draft.generated===undefined&&draft.regions===undefined))&&matchesGuidedCoast(draft.request,draft.physical);
}

export function startGuidedRegionPlanning(current:GuidedDraft,id:string,now=Date.now()){
 if(!current.coastlineLocked||current.physical||current.planning||current.regionStage!=="open")throw Error("Open the region overlay on a locked silhouette before generating.");
 return guidedDraftSchema.parse({...current,planning:{id,startedAt:now,stage:"regionOverlay"},error:null});
}
export function finishGuidedRegionPlanning(current:GuidedDraft,id:string,error:string|null){
 if(current.planning?.id!==id||current.planning.stage!=="regionOverlay")throw Error("This region generation is no longer current.");
 return guidedDraftSchema.parse({...current,planning:null,error:error?.slice(0,1000)??null});
}

export function startGuidedImagePlanning(current:GuidedDraft,id:string,stage:"terrainOverlay"|"finalArtwork",now=Date.now()){
 if(current.planning)throw Error("Finish the recorded generation before starting another.");
 if(stage==="terrainOverlay"&&(!current.coastlineLocked||current.regionStage==="open"||current.approved.length))throw Error("Approve regions and reopen elevation first.");
 if(stage==="finalArtwork"&&!canRenderGuided(current))throw Error("Approve all geography before rendering.");
 return guidedDraftSchema.parse({...current,planning:{id,startedAt:now,stage},error:null});
}
export function finishGuidedImagePlanning(current:GuidedDraft,id:string,error:string|null){
 if(current.planning?.id!==id||(current.planning.stage!=="terrainOverlay"&&current.planning.stage!=="finalArtwork"))throw Error("The image generation is no longer current.");
 return guidedDraftSchema.parse({...current,planning:null,error:error?.slice(0,1000)??null});
}
