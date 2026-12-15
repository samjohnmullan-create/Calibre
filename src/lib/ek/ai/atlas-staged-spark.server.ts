import type {PreparedWorldPlanning} from "./world-plan-prepared.server";
import type {GuidedDraft} from "../atlas-guided-draft";
import {atlasWorldDraftSchema,loreBiomePrompt,biomeRequestPrompt} from "../world-plan";
import {NATURAL_BIOMES,FANTASY_BIOMES} from "../climate";
import {sparkStagedElevation,sparkStagedBiomes} from "../atlas-staged-geography";
import {effortFor,modelFor,type SparkMode} from "../spark-modes";
import {elevationForPrompt} from "../elevation";
import {terrainPlanningDirection} from "../terrain-detail";
import {regionOverlaySummary,scopeRegionOverlay} from "../atlas-region-overlay";
import {coastlinePromptRings} from "../coastline-prompt-summary";
export async function executeStagedSpark(prepared:PreparedWorldPlanning,draft:GuidedDraft,stage:"elevation"|"biomes",mode:SparkMode){
 const {runStructured}=await import("./seed.server"),request=draft.request,coast=request.approvedCoastlines;
 const seed=crypto.getRandomValues(new Uint32Array(1))[0],schema=atlasWorldDraftSchema(request.continentCount);
 // Pass the full approved rings, but round only the prompt's copy to
 // reduce token cost. The persisted outlines are never rounded again.
 const rings=coastlinePromptRings(coast.rings).map(r=>r.map(p=>p.map(v=>Math.round(v*10000)/10000)));
 const regionContext=draft.regionStage==="approved"&&draft.regionOverlay?"\nApproved planning areas (approximate bounding boxes, not political or natural boundaries): "+JSON.stringify(regionOverlaySummary(scopeRegionOverlay(draft.regionOverlay,coast)).sort((a,b)=>b.cells-a.cells).slice(0,60)):"";
 const instruction="You are planning ONE layer of an original fantasy world. Coordinates are normalized [0,1], north at top, 2:1 equirectangular projection. Never change the approved land outlines. Honor authored names and geographical facts; do not invent political borders. Return only the specified structured layer. Approximate placement guide rings (the saved fine coastline remains authoritative): "+JSON.stringify(rings)+regionContext;
 try{
  if(stage==="elevation"){
   const result=await runStructured(schema.pick({lowlandM:true,peaks:true,ridges:true,plateaus:true,notes:true}),instruction+"\nELEVATION ONLY. "+terrainPlanningDirection(request.reliefDetail)+" Plan connected mountain belts, inland ridges, plateaus and plausible heights. No rivers, lakes, biomes or artwork.",prepared.text,null,modelFor("write",mode),effortFor(mode),{label:"atlas elevation layer",maxTokens:12000});
   return {ok:true as const,plan:sparkStagedElevation(request,seed,result)};
  }
  if(!draft.physical)throw Error("Approved physical layers are missing.");
  const {elevation,rivers,lakes,latitudes}=draft.physical;
  const result=await runStructured(schema.pick({biomes:true}),instruction+"\nBIOME ZONES ONLY. Read the existing elevation and hydrology; use the latitude, height and rainfall constraints. Natural climate classification is already computed; propose authored zones or explicitly requested fantasy anomalies only. Do not invent magical zones unrequested. Keep each zone on land and avoid lakes. Return an empty list if no explicit lore or requested zone is appropriate; never duplicate the natural climate layer. Use EXACT catalog IDs or the supplied lore IDs as kind. Natural catalog: "+NATURAL_BIOMES.map(b=>b.id).join(", ")+". Fantasy catalog (only where explicitly supported): "+FANTASY_BIOMES.map(b=>b.id).join(", ")+". "+biomeRequestPrompt(request.requestedBiomes)+loreBiomePrompt(prepared.loreBiomes)+" Prior physical data: "+JSON.stringify({elevation:elevationForPrompt(elevation),rivers,lakes,latitudes}),prepared.text,null,modelFor("write",mode),effortFor(mode),{label:"atlas biome layer",maxTokens:10000});
  return {ok:true as const,plan:sparkStagedBiomes(draft.physical,request,result.biomes,prepared.loreBiomes,prepared.text)};
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"The selected layer could not be planned."};}
}
