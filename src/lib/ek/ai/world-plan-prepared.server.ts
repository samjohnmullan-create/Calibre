import { effortFor, modelFor, type SparkMode } from "@/lib/ek/spark-modes";
import {ZodError} from "zod";
import {WorldPlanningFailure,correctableWorldPlanFailure,type WorldPlanningErrorCode} from "./world-planning-failure.server";
import { completePhysicalPlan } from "@/lib/ek/world-geography";
import {prepareWorldGeology,geologicalPlanningDirection} from "@/lib/ek/world-geology";
import {prepareWorldTerrain,terrainPlanningDirection} from "@/lib/ek/terrain-detail";
import {landBalanceDirection,assertWorldLandBalance,worldLandBalanceTarget} from "@/lib/ek/world-land-balance";
import {fitProposedWorldLayout} from "@/lib/ek/world-layout";
import {assertApprovedCoastlines} from "@/lib/ek/coastline-study";
import {coastlinePromptRings} from "@/lib/ek/coastline-prompt-summary";
import {polarDirection} from "@/lib/ek/polar-settings";
import {biomeStageLoreScope} from "../atlas-biome-zones";
import { cleanLatitudes, planetPrompt, loreBiome, NATURAL_BIOMES, FANTASY_BIOMES } from "@/lib/ek/climate";
import { biomeRequestPrompt, loreBiomePrompt, makeGeographyVariation, geographyVariationPrompt, makeWorldPlan, worldPlanSchema, atlasWorldDraftSchema,worldPlanInputSchema } from "@/lib/ek/world-plan";

import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import type {GeographyVariation} from "@/lib/ek/world-plan";
import type {LoreBiome} from "@/lib/ek/climate";

import type {WorldPlanningInput} from "../world-planning-input";
export type PreparedWorldPlanning={version:1;data:WorldPlanningInput;instructions:string;text:string;loreBiomes:LoreBiome[];variation?:GeographyVariation;project:{name:string;description:string|null}};

/** Capture only caller-authorized lore, before dispatching a worker. */
export async function prepareWorldPlanning(db:SupabaseClient<Database>,data:WorldPlanningInput,biomesOnly=false){
    const { data: project } = await db.from("projects").select("id, name, description").eq("id", data.projectId).maybeSingle();
    if (!project) return { ok: false as const, error: "Project not found." };
    const { data: lore, error } = await db.from("lore_entries").select("id, name, type, summary, properties").eq("project_id", data.projectId).in("type", ["world", "continent", "region", "biome", "settlement", "landmark", "kingdom", "territory"]).limit(60);
    if (error) return { ok: false as const, error: "Couldn't read your world lore." };
    let selectedLore = null;
    if (data.focusEntryId) {
      const result = await db.from("lore_entries").select("id, name, type, summary, properties, body_text").eq("project_id", data.projectId).eq("id", data.focusEntryId).maybeSingle();
      if (result.error || !result.data) return { ok: false as const, error: "The selected lore entry could not be read." };
      selectedLore = result.data;
    }
    // Biomes the author wrote are planned from their own lore, whether or not the catalog knows the kind.
    const { data: biomeLore } = await db.from("lore_entries").select("id, name, summary, properties").eq("project_id", data.projectId).eq("type", "biome").eq("is_secret", false).limit(12);
    let loreBiomes = (biomeLore ?? []).map(loreBiome);
    let scopedBiomeText:string|undefined;
    if(biomesOnly){
      const read=await db.from("lore_entries").select("id,type,name,realm_id,summary,is_secret,properties").eq("project_id",data.projectId).eq("is_secret",false).in("type",["world","continent","region","biome"]).order("name").limit(250);
      if(read.error)return {ok:false as const,error:"Could not read biome lore."};
      const scoped=biomeStageLoreScope(read.data??[],data.focusEntryId);
      loreBiomes=scoped.filter(e=>e.type==="biome").slice(0,20).map(loreBiome);
      scopedBiomeText=JSON.stringify(scoped.map(e=>({id:e.id,type:e.type,name:e.name,summary:e.summary?.slice(0,900),properties:e.properties}))).slice(0,16000);
    }

    if(data.approvedCoastlines){try{if(!data.globeTexture||data.imageDataUrl)throw Error("A coastline study requires a full globe.");assertApprovedCoastlines(data.approvedCoastlines,data.landBalance);}catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Invalid approved coastlines."};}}
    const lat=cleanLatitudes({north:data.north,south:data.south});
    const variation=data.imageDataUrl?undefined:makeGeographyVariation(data.continentCount);
    const instructions="Plan coherent fantasy geography BEFORE its map is drawn. All coordinates are normalised 0..1, origin top-left; north is up. " +
        "Use Earth-like physical climate, gravity, rotation and seasons unless authored lore says otherwise; invent original continental geography, never the real Earth map or its continents. These are mean annual estimates, not weather forecasts. " +
        (data.globeTexture ? "Plan a 2:1 equirectangular world from pole to pole. The left and right edges are one meridian; reserve an open-ocean seam where possible for new maps. For original geography put a substantial mainland through interior longitudes and midlatitudes. Distribute terrain anchors across continental interiors. Avoid clusters at the four corners. Leave supplied sketch geography intact. " : "") +
        (data.imageDataUrl||data.approvedCoastlines ? "" : "Supply landmasses as coastline polygons, each with 3–24 distinct ordered boundary points (numeric x and y in [0,1], not coordinate strings). The closing edge is implicit: do not repeat the first point. Include major islands. Use irregular silhouettes; no self-intersections, touching or overlapping rings. Keep all land terrain, lakes and river courses inside them except coastal mouths. For a globe keep a matching ocean seam unless lore demands otherwise. ") +
        (data.imageDataUrl||data.approvedCoastlines ? "" : landBalanceDirection(data.landBalance,variation?.landShares)+" "+geologicalPlanningDirection(data.coastlineDetail,data.islandDensity)+" "+terrainPlanningDirection(data.reliefDetail)+" ") +
        "Keep it compact: up to 12 peaks, 6 ridges, 4 plateaus, 6 rivers, 4 lakes, 12 biome polygons. Heights in metres (0..9000), peak r and ridge w as image-height fractions. " +
        "Rivers have source-to-mouth points, flow downhill through valleys, drain lakes toward the sea, and never cross mountain crests. Lakes are polygons. " +
        "Biome polygons must be on land, avoid overlaps, follow latitude, height and rain shadows. Farmland remains fertile; cultivated use is not a desert biome. " +
        "Fantasy zones are separate anomalies ONLY when explicitly requested in biome preferences, the brief or existing lore. Use catalog kind IDs. " +
        "Preserve authored names, traits and geographic constraints; do not rename existing lore or invent political ownership. Proposed names remain drafts. " +
        "If a sketch is attached, keep its coastline, ridges, rivers and stamps in their exact positions; infer heights rather than rearranging it. notes: short climate/watershed rationale and uncertainties. " + biomeRequestPrompt(data.requestedBiomes) + loreBiomePrompt(loreBiomes) + (variation&&!data.approvedCoastlines ? geographyVariationPrompt(variation) : "");
    const text=`${project.name}: ${project.description ?? ""}\n${planetPrompt(lat, data.spanKm, false)}\nBrief: ${data.brief}\nSelected map subject (primary authored constraints; other worlds are not this world): ${JSON.stringify(selectedLore)}\nExisting lore: ${JSON.stringify(lore ?? [])}\nNatural kinds: ${NATURAL_BIOMES.map((b) => b.id).join(", ")}\nFantasy kinds: ${FANTASY_BIOMES.map((b) => b.id).join(", ")}`;
    const fixed=data.approvedCoastlines?`\nAPPROVED COASTLINE — the following polygons are immutable. Do not generate new landmasses or change their shapes, positions or sizes. Place terrestrial terrain and named biome features inside approved land. Rivers may end on the shore. ${polarDirection(data.approvedCoastlines.poles)} Return terrain, rivers, lakes and biomes only, not coastlines. Approximate normalized placement guide rings: ${JSON.stringify(coastlinePromptRings(data.approvedCoastlines.rings))}`:"";
    const scopedText=biomesOnly?`${project.name}\nBrief: ${data.brief}\nScoped established world/region/biome lore: ${scopedBiomeText??"[]"}`:text;
    const payload:PreparedWorldPlanning={version:1,data,instructions:instructions+fixed,text:scopedText,loreBiomes,variation,project:{name:project.name,description:project.description}};
    return {ok:true as const,payload};
}


/** A single bounded correction is part of the same map-planning reservation.
 * A completed but invalid new-world proposal may be regenerated once using
 * the already-integrated alternate structured model. Never replay timeouts,
 * refusals, rate limits, or uncertain provider failures. A confirmed output-limit
 * response may receive the same one bounded correction, never a partial-plan import.
 * Sketches are not regenerated automatically. */
export async function executeWorldPlanning(payload:PreparedWorldPlanning,mode:SparkMode){
 const {data,loreBiomes,variation}=payload;
 const lat=cleanLatitudes({north:data.north,south:data.south});
 const {runStructured,GatewayError}=await import("./seed.server");
 let prior:WorldPlanningFailure|undefined;
 const failure=(e:unknown):WorldPlanningFailure=>{
  if(e instanceof WorldPlanningFailure)return e;
  if(e instanceof GatewayError){
   if(e.kind==="output-limit")return new WorldPlanningFailure("output-limit","The geography model exhausted its output limit before completing the plan.");
   if(e.status===502&&["The AI returned an unreadable answer. Try again.","The AI returned an invalid answer. Try again.","OpenRouter returned no usable answer."].includes(e.message))return new WorldPlanningFailure("invalid-response","Spark received an invalid structured geography response.");
   return new WorldPlanningFailure("provider",e.message);
  }
  if(e instanceof ZodError)return new WorldPlanningFailure("invalid-plan","Spark proposed invalid geography values or coastline coordinates.");
  if(e instanceof Error){
   if(e.message.startsWith("Spark proposed ")&&e.message.includes("outside the"))return new WorldPlanningFailure("land-coverage",e.message);
   if(e.message==="Invalid planned coastline."||e.message==="No valid coastlines planned."||e.message==="Spark proposed an invalid coastline. Generate a fresh world plan."||e.message==="Spark proposed overlapping landmasses. Generate a fresh world plan.")
    return new WorldPlanningFailure("invalid-geography",e.message==="Spark proposed overlapping landmasses. Generate a fresh world plan."?"Spark proposed overlapping landmasses.":"Spark proposed an invalid or self-intersecting coastline.");
  }
  return new WorldPlanningFailure("internal","Atlas encountered an unexpected error while validating the world plan.");
 };
 for(let attempt=0;attempt<2;attempt++){
  const correction=attempt>0;
  try{
   const compactDirection=data.imageDataUrl?"":"\nOUTPUT BUDGET — produce only the requested JSON object. Use the fewest points necessary for coherent geography, decimal coordinates rounded to three or four places, short names and one brief reason per zone. Respect the schema array and string limits; do not repeat points or add prose outside the result. Major coastlines are anchors for deterministic refinement, not exhaustive coastline traces.";
   const instructions=payload.instructions+compactDirection+(correction&&prior?"\nCORRECTION — the previous new-world proposal was rejected: "+prior.message+" Produce a fresh complete valid plan using the original world settings and authored lore. Verify numeric coordinates and terrain placement before returning. Preserve any approved outlines; otherwise check land area and distinct ordered nonintersecting outlines. Do not return an explanation in place of the structured result.":"");
   if(data.approvedCoastlines){try{if(!data.globeTexture||data.imageDataUrl)throw Error("A full globe is required.");assertApprovedCoastlines(data.approvedCoastlines,data.landBalance);}catch{throw new WorldPlanningFailure("request","The approved coastline is invalid or does not match the world settings.");}}
   const schema=data.approvedCoastlines?atlasWorldDraftSchema(data.continentCount,correction).omit({landmasses:true}):data.imageDataUrl?worldPlanSchema:atlasWorldDraftSchema(data.continentCount,correction);
   const draft=await runStructured(schema,
    instructions,payload.text,data.imageDataUrl,correction?"z-ai/glm-5.3-flash":modelFor("write",mode),effortFor(mode),
    {label:correction?"atlas world plan correction":"atlas world plan",maxTokens:data.imageDataUrl?16000:24000});
   const planned=makeWorldPlan(data.approvedCoastlines?{...draft,landmasses:undefined}:draft,lat,data.spanKm,data.requestedBiomes,loreBiomes);
   const plan:import("@/lib/ek/world-plan").WorldPlan=data.approvedCoastlines?{...planned,landmasses:data.approvedCoastlines.rings,coastlineSource:data.approvedCoastlines.proceduralSeed!==undefined?"procedural":"image-silhouette",...(data.approvedCoastlines.proceduralSeed!==undefined?{coastlineSeed:data.approvedCoastlines.proceduralSeed}:{}),polarSettings:data.approvedCoastlines.poles}:planned;
   if(!data.imageDataUrl&&!plan.landmasses?.length)throw Error("No valid coastlines planned.");
   const aspect=data.globeTexture?2:data.aspect??1.5;
   // A new unconstrained world may repair overlapping or undersized AI proposals.
   // Never rearrange a sketch, exact outline, selected lore subject or lore-led coverage.
   const fitted=!data.approvedCoastlines&&!data.imageDataUrl&&!data.focusEntryId&&data.coastlineDetail==="natural"&&data.landBalance!=="lore"?fitProposedWorldLayout(plan,data.landBalance,aspect):null;
   if(fitted?.layoutAdjustment)console.info("Atlas repaired proposed geography",{reason:fitted.layoutAdjustment.reason,landmasses:fitted.layoutAdjustment.landmasses,before:fitted.layoutAdjustment.beforeCoverage,after:fitted.layoutAdjustment.afterCoverage,uncertainFeatures:fitted.layoutAdjustment.uncertainFeatures});
   const geography=fitted??plan;
   const geology=variation?prepareWorldGeology(geography,{seed:variation.layoutSeed,coastlineDetail:data.approvedCoastlines?"exact":data.coastlineDetail,islandDensity:data.islandDensity},geography.layoutAdjustment?worldLandBalanceTarget(data.landBalance)??undefined:undefined):geography;
   if(!data.imageDataUrl)assertWorldLandBalance(geology,data.landBalance);
   const terrain=variation?prepareWorldTerrain(geology,data.reliefDetail,variation.layoutSeed,aspect,!!data.globeTexture):geology;
   const physical=data.imageDataUrl?plan:completePhysicalPlan(terrain,aspect,!!data.globeTexture);
   const result=worldPlanInputSchema.safeParse({...physical,...(variation&&!data.approvedCoastlines?{geographyVariation:variation}:{})});
   if(!result.success)throw new WorldPlanningFailure("invalid-plan","Spark proposed a world plan with invalid elevation, water or biome data.");
   return {ok:true as const,plan:result.data};
  }catch(e){
   prior=failure(e);
   const retry=!correction&&!data.imageDataUrl&&correctableWorldPlanFailure(prior.code);
   console.warn("Atlas world planning validation",{code:prior.code,attempt:attempt+1,correction:retry});
   if(!retry)return {ok:false as const,error:prior.message+(correction?" The alternate planner also could not produce a valid plan.":"")+" No artwork was requested.",code:prior.code};
  }
 }
 return {ok:false as const,error:"Atlas could not produce a valid world plan. No artwork was requested.",code:"internal" as WorldPlanningErrorCode};
}
