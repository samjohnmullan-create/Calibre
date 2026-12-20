import {withAtlasRenderReceipt,writtenMaskRecords} from "../atlas-render-receipt";
import { renderModels, renderRequestSize, isRenderQuality, gptRenderQuality, isGptAtlasRenderer } from "../atlas-render-model";
import { atlasRenderPrompt, gptSatelliteDirection } from "./atlas-render-prompt";
import { NOT_ENOUGH_COINS, RATE_LIMITED, isHdSize } from "@/lib/ek/coins";
import { builtinStyle, isStyleRules, rulesToPrompt, type StyleRules } from "@/lib/ek/map-styles";
import { cleanLatitudes, planetPrompt } from "@/lib/ek/climate";
import { isGlobeMapSize } from "@/lib/ek/globe-map-format";
import { elevationForPrompt } from "../elevation";
import { SKETCH_LEGEND } from "@/lib/ek/sketch-legend";
import {detailContextSchema,detailContextPrompt} from "@/lib/ek/atlas-detail-context";
import { settlementPlanningInputSchema,planDetailedSettlement,detailedSettlementPrompt } from "@/lib/ek/settlement";
import { biomeRequestPrompt, geographyVariationPrompt, worldPlanInputSchema, type WorldPlan } from "@/lib/ek/world-plan";

import { TENCENT_IMAGE_MODEL, type TencentAspectRatio } from "./cloud-artwork-models";
import { imageSize } from "image-size";
import {atlasBenchmarkSettings,atlasBenchmarkPrompt} from "./atlas-map-benchmark";
import {atlasMapQueueMetaSchema,atlasWorldArtworkModelSchema,atlasQueueMetadataFits} from "../atlas-map-queue";
import {z} from "zod";
import {ATLAS_FINAL_GPT, ATLAS_FINAL_GPT_SIZE, ATLAS_FINAL_TENCENT_SIZE} from "../atlas-final-artwork";
import {prepareDrawLand, drawLandResponse, drawLandStylePrompt} from "./atlas-draw-request.server";
import {commitPatchSchema,commitPatchPrompt} from "./atlas-commit-patch";

const SIZES = new Set(["1536x1024", "1024x1024", "1024x1536", "3072x2048", "2048x2048", "2048x3072"]);
import { ATLAS_REFERENCE_BUCKET, ATLAS_REFERENCE_FIELD, ATLAS_REFERENCE_LIMIT, atlasReferencePath } from "../atlas-map-transport";
import type {clientFromRequest as requestClient} from "./user-client.server";
type CallerDb=NonNullable<Awaited<ReturnType<typeof requestClient>>>["supabase"];

import {activeVisual} from "../atlas-visual-revisions";
import { PARCHMENT_WASH, worldMaskGuide } from "./atlas-world-mask-guide.server";
import { terrainStampPrompt } from "./atlas-stamp-prompt.server";
import { artworkSpan, verifiedDetailSpan, detailCropSchema, verifyDetailTowns, refreshTowns } from "./atlas-placed-towns.server";
import {mapScalePrompt,mapDetailLevel,orbitalTerrainPrompt} from "../atlas-map-scale";
import {ATLAS_TERRAIN_ONLY,GLOBE_LAYOUT,globeSurfaceStyle,plannedWorldArtworkPrompt,ORBITAL_PHOTO_DIRECTION,SATELLITE_PHOTO_DIRECTION} from "../world-artwork-prompt";
import {atlasGeographyPng} from "./atlas-geography-png.server";

async function mapReference(value: FormDataEntryValue | Blob | null): Promise<Blob | null> {
  if (!(value instanceof Blob) || !value.size || value.size > ATLAS_REFERENCE_LIMIT) return null;
  try {
    const bytes = new Uint8Array(await value.arrayBuffer());
    const { type, width, height } = imageSize(bytes);
    if (!width || !height || width > 8192 || height > 8192) return null;
    const mime = type === "jpg" ? "image/jpeg" : type === "png" ? "image/png" : type === "webp" ? "image/webp" : null;
    return mime ? new Blob([bytes], { type: mime }) : null;
  } catch {
    return null;
  }
}

/** Read only the caller-scoped private upload, with a streaming byte cap.
 * Never accept a URL or arbitrary storage path, and remove disposable inputs
 * once read (including rejected image data). */
async function stagedMapReference(db:CallerDb,path:string,signal:AbortSignal):Promise<Blob|null>{
 const store=db.storage.from(ATLAS_REFERENCE_BUCKET);
 try{
  const {data,error}=await store.download(path,{},{cache:"no-store",signal}).asStream();
  if(error||!data)return null;
  const reader=data.getReader();const parts:Uint8Array<ArrayBuffer>[]=[];let total=0;
  try{
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    if(!(value instanceof Uint8Array))return null;
    total+=value.byteLength;if(total>ATLAS_REFERENCE_LIMIT)return null;
    parts.push(new Uint8Array(value));
   }
  }finally{await reader.cancel().catch(()=>{});}
  return await mapReference(new Blob(parts));
 }catch{return null;}
 finally{try{await store.remove([path]);}catch{/* The client also cleans up its own upload. */}}
}

export async function handleMapArtworkRequest(request: Request): Promise<Response> {
  const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
  const caller = await clientFromRequest(request);
  if (!caller) return new Response("Please sign in again.", { status: 401 });
  let form: FormData;
  try { form = await request.formData(); }
  catch { return new Response("Invalid map request.", { status: 400 }); }
  const str = (k: string) => { const v = form.get(k); return typeof v === "string" ? v.slice(0, 2000) : ""; };
  const kind = str("kind"), projectId = str("project_id"), styleRef = str("style_ref"), requestedSize = str("size");
  const stream = str("stream") !== "false";
  const benchmarkModel=str("benchmark_model"),backgroundJob=str("background_job"),artworkModel=str("artwork_model");
  // Old clients must not pay for the retired, unconstrained silhouette mode.
  if(kind==="coastline-study")return new Response("AI silhouette generation has been retired because it could reproduce Earth. Refresh Atlas and choose the free original coastline generator.",{status:410});
  const refresh=kind==="refresh";
  const drawing=kind==="draw-land";
  const parchment = styleRef === "builtin:parchment" && str("interpretation") !== "precise" &&
    (refresh || kind === "region" || kind === "settlement");
  const terrainEdges = parchment
    ? PARCHMENT_WASH + " Explicitly requested relief changes may update the old terrain within their specified footprints. Retain unrelated terrain beyond the transitions."
    : styleRef==="builtin:satellite"&&str("interpretation")!=="precise"
      ? "Preserve unpainted terrain. Blend old artificial coastal bands into adjacent land and natural shoals. Follow the registered edge exactly, without adding sandy borders."
      : refresh ? "Preserve unpainted areas." : "Preserve unpainted terrain.";
  const worldMap = kind === "world" || kind === "sketch" || refresh;
  const globeMap = worldMap && isGlobeMapSize(requestedSize);
  if (drawing ? (requestedSize !== ATLAS_FINAL_GPT_SIZE || benchmarkModel || artworkModel || backgroundJob)
      : (!["world", "sketch", "region", "settlement","refresh","lore-commit"].includes(kind) || (!globeMap && !SIZES.has(requestedSize)))) {
    return new Response("Invalid request.", { status: 400 });
  }

  // Planned worlds and background jobs keep their own model contract.
  // Reject a stale, unsupported or ambiguous picker value before billing.
  const editing = kind==="draw-land"||kind==="refresh"||kind==="region"||kind==="settlement";
  const requested = form.getAll("render_model");
  const choices = editing ? renderModels(kind,requestedSize) : [];
  const selected = requested.length ? choices.find(m=>m.id===requested[0]) : choices[0];
  if(requested.length&&(requested.length!==1||!selected||benchmarkModel||backgroundJob||artworkModel))
    return new Response("Choose a valid map renderer for this size.",{status:400});
  const renderModel=selected?.id;
  const gptSatellite=isGptAtlasRenderer(renderModel)&&styleRef==="builtin:satellite";
  const qualities=form.getAll("render_quality");
  const chosenQuality=qualities[0]??"ultra";
  if(qualities.length>1||!isRenderQuality(chosenQuality)||qualities.length&&!isGptAtlasRenderer(renderModel))
    return new Response("Choose a valid GPT render quality.",{status:400});
  const quality=chosenQuality;
  const size=renderRequestSize(renderModel,requestedSize,quality);
  // Close-up guides and whitelisted settlement pixel sizes are prepared for
  // the requested resolution; do not silently downgrade them on the server.
  if((kind==="region"||kind==="settlement")&&size!==requestedSize)
    return new Response("Select the standard-resolution frame for a GPT draft.",{status:400});
  let referenceArtworkFirst=false,visibleMaskCount=0;
  const editContext:Partial<Parameters<typeof atlasRenderPrompt>[0]>={};
  const { supabase } = caller;
  const { data: allowed, error: roleError } = await supabase.rpc("can_edit_project", { _project: projectId });
  if (roleError || !allowed) return new Response("Only world owners and editors can generate maps.", { status: 403 });
  const uploaded=form.getAll(ATLAS_REFERENCE_FIELD),inline=form.getAll("image");
  const uploadPath=uploaded.length===1&&typeof uploaded[0]==="string"
    ?atlasReferencePath(projectId,caller.userId,uploaded[0]):null;
  // The authenticated project/editor check precedes all private file access.
  if(inline.length>1||uploaded.length>1||uploaded.length===1&&(!uploadPath||inline.length||kind==="world"))
    return new Response("Invalid map reference upload. Reopen the render.",{status:400});
  let refreshScale="";
  let terrainSource: { mapId: string; crop?: z.infer<typeof detailCropSchema> } | undefined;
  if(refresh){
    const mapId=str("map_id"),basis=str("basis_image_path");
    if(!z.string().uuid().safeParse(mapId).success||!basis||benchmarkModel||backgroundJob||artworkModel)return new Response("Invalid parent refresh request.",{status:400});
    const {data:parent,error}=await supabase.from("maps").select("id,project_id,realm_id,image_path,width,height,scale,visual_artwork,parent_map_id,span_km").eq("project_id",projectId).eq("id",mapId).maybeSingle();
    const [w,h]=size.split("x").map(Number);
    if(error||!parent||parent.image_path!==basis||!parent.width||!parent.height||Math.abs(Math.log((parent.width/parent.height)/(w/h)))>.01)return new Response("Parent map or original proportions changed. Review the current artwork.",{status:409});
    try{
      const span=await artworkSpan(supabase,projectId,parent);
      const towns=await refreshTowns(supabase,parent,span,w);
      Object.assign(editContext,{widthKm:span,scale:parent.scale,towns});
      terrainSource = { mapId: parent.id };
      refreshScale=[mapScalePrompt(parent.scale,span,w),parent.scale==="world"?"GEOGRAPHY LOCK: The registered coastline defines the only land. Treat existing open ocean, including shelves and reef areas, as water, not a new surface to populate. Never add an enclosing continent, coastal land halo, new islands, detached terrain or background copies. Use creative natural terrain interpretation inside the established land footprints. Render natural water depth and coast transitions inside the registered ocean; do not trade the land-water boundary for visual flair.":"",towns.length?
        "Only retain settlements at these registered normalized centres, with these diameters. Remove all other settlements. "+JSON.stringify(towns):
        "No eligible towns. Replace any urban textures, buildings and roads to invented settlements with matching natural terrain."].join(" ");
    }catch{return new Response("Could not verify the map scale or placed settlements. Review the current map first.",{status:409});}
  }
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return new Response("OpenRouter is not configured for map generation.", { status: 503 });
  const { data: project } = await supabase.from("projects").select("id, name, description").eq("id", projectId).maybeSingle();
  if (!project) return new Response("Project not found.", { status: 403 });


  let rules: StyleRules | null = builtinStyle(styleRef)?.rules ?? null;
  if (!rules && styleRef) {
    const { data: s } = await supabase.from("map_styles").select("rules").eq("id", styleRef).eq("project_id", projectId).maybeSingle();
    if (s && isStyleRules(s.rules)) rules = s.rules;
  }
  if (!rules) return new Response("Choose a style.", { status: 400 });

  const zoneBrief=form.get("zone_brief");
  if(zoneBrief!==null&&(typeof zoneBrief!=="string"||zoneBrief.length>12000||!(refresh||kind==="region"||kind==="settlement")))return new Response("Render instructions exceed the supported limit. Select a smaller area or shorten them.",{status:400});
  const scopedZones=str("scoped_zones")==="1";
  if(scopedZones&&(!(kind==="region"||kind==="settlement")||!form.has("crop")||!zoneBrief))return new Response("Choose a registered instruction zone before rendering.",{status:400});
  editContext.scopedZones=scopedZones;
  const brief = [str("brief"),typeof zoneBrief==="string"?zoneBrief:""].filter(Boolean).join("\n"), placeName = str("place_name"), placeSummary = str("place_summary"), context = str("context");
  const parts = [
    (kind==="region"||kind==="settlement") ? "EDIT, DO NOT RECREATE. Enhance the supplied map crop at its exact existing geographic extent. Add the requested features at their specified positions and scales. Keep the same framing, orientation, landmarks and composition. Do not zoom out, move the camera, recenter, or reconstruct the whole region. Features that extend beyond the frame stay cropped at the edges." :
    `${styleRef==="builtin:satellite"?"Create a true-colour remote-sensing photograph of the fictional geography":"You are a fantasy cartographer"} for the world-building project "${project.name}"${project.description ? ` (${project.description})` : ""}.`,
    ...(globeMap ? [GLOBE_LAYOUT, globeSurfaceStyle(rules, styleRef)] : [rulesToPrompt(rules)]),
  ];
  if (styleRef==="builtin:satellite"&&(kind==="region"||kind==="settlement"||refresh)) parts.push("Enhance only the ocean already visible within this exact image: natural coastal shallows, submerged sandbanks and appropriate reefs, smoothly transitioning into deeper water at the registered shoreline. Draw variable, natural shoreline contact: wet sediment, submerged terrain and rocky banks blending into water, never a uniform pale rim or sharp cutout. Preserve the land outline and marine masks; no additional land or wider geography. Keep surf and water texture at the map's physical scale.");
  if (kind === "world") parts.push(ATLAS_TERRAIN_ONLY,"For original geography place a substantial mainland through the middle latitudes and interior longitudes. Spread secondary landforms across the remaining midlatitudes. Avoid corner clusters around an empty centre. Respect explicit plans and authored geography.");
  const latN = Number(str("lat_north")), latS = Number(str("lat_south")), span = Number(str("span_km"));
  const mapLatitudes = globeMap ? cleanLatitudes({ north: 90, south: -90 })
    : str("lat_north") && Number.isFinite(latN) && Number.isFinite(latS) ? cleanLatitudes({ north: latN, south: latS }) : null;
  const planet = mapLatitudes
    ? planetPrompt(mapLatitudes, Number.isFinite(span) && span > 0 ? span : null, styleRef === "builtin:satellite" || /satellite|orbital/i.test(rules.terrain + rules.view), globeMap) : "";
  if (planet && (kind === "world" || kind === "sketch")) parts.push(planet);
  let geographyReferenceRequired = false,worldPlan:WorldPlan|undefined;
  if ((kind === "world" || kind === "sketch") && form.get("world_plan")) {
    const raw = form.get("world_plan");
    if (typeof raw !== "string" || raw.length > 512_000) return new Response("Invalid world plan.", { status: 400 });
    try {
      const plan = worldPlanInputSchema.parse(JSON.parse(raw));worldPlan=plan;
      geographyReferenceRequired = kind === "world" && !!plan.landmasses?.length;
      parts.push(biomeRequestPrompt(plan.requestedBiomes ?? []));
      if(plan.geology?.oceanDepthModel)parts.push("The physical guide includes an approximate shallow continental shelf and deeper offshore ocean colors. Preserve coastline and inland lake positions; do not depict the depth colors as new islands or political borders.");
      if (kind === "world" && plan.geographyVariation) parts.push(geographyVariationPrompt(plan.geographyVariation));
      parts.push("WORLD DATA BRIEF — draw coastlines around these proposed land anchors. Follow the exact normalised coordinates (0..1, origin top-left), heights, river courses and biome zones below. Do not print coordinates, names, grid lines or data on the image. Natural zones follow climate; fantasy zones are distinct authored anomalies. A zone whose kind begins with 'lore:' is one of the author's own biomes: paint it as its customBiomes entry describes (look), tinted toward its colour, so it reads as its own distinct land. Preserve the sketch when supplied. Rivers flow source to mouth downhill; snow follows altitude and latitude. Data is an intended plan, not a label overlay.", JSON.stringify({...plan,elevation:elevationForPrompt(plan.elevation)}));
    } catch { return new Response("Invalid world plan.", { status: 400 }); }
  }
  // A new world or a full-world sketch is an orbital rendering, even
  // without a complete physical plan. Planned-world and comparison prompts
  // independently include the same shared rule in their dedicated builders.
  if(styleRef==="builtin:satellite"&&str("interpretation")!=="precise")parts.push(kind==="world"||kind==="sketch"||refresh&&editContext.scale==="world"?ORBITAL_PHOTO_DIRECTION:SATELLITE_PHOTO_DIRECTION);
  if(kind==="world"||kind==="sketch")parts.push(orbitalTerrainPrompt("world",worldPlan?.spanKm??(Number.isFinite(span)&&span>0?span:null),Number(size.split("x")[0])));
  const chosenModel=artworkModel?atlasWorldArtworkModelSchema.safeParse(artworkModel):null;
  if(chosenModel&&(!chosenModel.success||kind!=="world"||!geographyReferenceRequired||benchmarkModel||(artworkModel!==TENCENT_IMAGE_MODEL&&!atlasBenchmarkSettings(artworkModel,size))))return new Response("Choose a supported planned-world artwork model and resolution.",{status:400});
  if(benchmarkModel&&(kind!=="world"||!geographyReferenceRequired||!atlasBenchmarkSettings(benchmarkModel,size)))return new Response("Map model comparisons require an original planned world at a supported standard size.",{status:400});
  const staged=uploadPath?await stagedMapReference(supabase,uploadPath,request.signal):null;
  if(uploadPath&&!staged)return new Response("Could not read the uploaded map reference. Retry the render; no generation was started.",{status:400});
  const reference=()=>staged?Promise.resolve(staged):mapReference(form.get("image"));
  let image: Blob | null = null, stencil: Blob | null = null, maskGuide:Blob|null=null;
  if (drawing) {
    image = await reference();
    if (!image) return new Response("Attach a valid drawing reference.", { status: 400 });
    const ref = imageSize(new Uint8Array(await image.arrayBuffer()));
    if (ref.width !== 2048 || ref.height !== 1024) return new Response("Invalid terrain guide proportions.", { status: 400 });
    const prepared = await prepareDrawLand(supabase, projectId, str);
    if (prepared instanceof Response) return prepared;
    Object.assign(editContext,prepared.renderContext);
    stencil = prepared.mask;
    maskGuide=prepared.maskGuide;
    parts.splice(0, parts.length, prepared.prompt, drawLandStylePrompt(rules, styleRef, prepared.interpretation));
  } else if (kind === "world") {
    if (geographyReferenceRequired) {
      // Rebuild from the current plan. Never trust a browser-supplied geography image
      // that may belong to a different generation or project.
      try{const [w,h]=size.split("x").map(Number);image=new Blob([new Uint8Array(atlasGeographyPng(worldPlan!,w/h,globeMap))],{type:"image/png"});}
      catch{return new Response("The geographical reference could not be rendered from this world plan.",{status:400});}
      parts.push("The input is the authoritative physical geography guide. Render its coastlines, relief, lakes, river network and biome distribution directly into the base artwork; do not relocate or remove them or invent major physical features. The reference is not a decorative overlay. Preserve exact positions, scale and projection; only change visual treatment.");
    }
    parts.push(`Create a top-level world map. ${brief}`, context && `Known world lore: ${context}`,
      "Fill the whole canvas edge to edge with geography, not a decorative frame. Do not shrink continents into equal framed slots. On a whole-world map, retain both polar regions at the top and bottom; polar coastlines and ice may meet the frame naturally. Ocean gaps must be uneven, not identical gutters.");
  } else if (kind === "lore-commit") {
    const mapId = str("map_id"), raw = form.get("lore_patch");
    if (!z.string().uuid().safeParse(mapId).success || typeof raw !== "string" || raw.length > 50_000 ||
        isHdSize(size) || benchmarkModel || artworkModel || backgroundJob)
      return new Response("Invalid map update.", { status: 400 });
    let patch: z.infer<typeof commitPatchSchema>;
    try { patch = commitPatchSchema.parse(JSON.parse(raw)); }
    catch { return new Response("Invalid site coordinates or change list.", { status: 400 }); }
    image = await reference();
    if (!image) return new Response("A valid crop of the current artwork is required.", { status: 400 });
    const { data: map, error } = await supabase.from("maps").select("id,project_id,realm_id,scale,updated_at,image_path,span_km,parent_map_id,width,height,visual_artwork")
      .eq("project_id", projectId).eq("id", mapId).maybeSingle();
    if (error || !map || !map.image_path || map.image_path !== str("basis_image_path") || map.updated_at !== str("basis_updated_at"))
      return new Response("Map changed. Review the current artwork again.", { status: 409 });
    const ids = [...new Set([...patch.draw, ...patch.keep, ...patch.erase].flatMap(m => m.subject ? [m.subject.entryId] : []))];
    const records = ids.length ? await supabase.from("lore_entries")
      .select("id,name,type,summary,properties,is_secret,project_id,realm_id,updated_at")
      .eq("project_id", projectId).eq("is_secret", false).in("id", ids) : { data: [], error: null };
    if (records.error) return new Response("Cannot verify placement lore.", { status: 409 });
    try { parts.push(commitPatchPrompt({...map,span_km:await artworkSpan(supabase,projectId,map),width:activeVisual(map)?.width??map.width}, patch, records.data ?? [])); }
    catch { return new Response("Lore changed. Review the selected placements again.", { status: 409 }); }
    // Old clients lack the reference origin. Whole-map coordinates would
    // position terrain incorrectly in these small placement crops.
    if (patch.crop) terrainSource = { mapId: map.id, crop: patch.crop };
  } else if(refresh){
    image=await reference();if(!image)return new Response("Choose a valid parent artwork reference.",{status:400});
    parts.push(refreshScale,"Enhance the supplied existing map artwork in place at its exact geographic extent. The reference already contains selected child details in their registered locations. Add the requested features and improve the existing terrain detail without zooming out, recentering or reconstructing a wider region. Preserve registered coastlines, lakes, rivers and routes at their original coordinates and scale. Apply current terrain paint, including newly painted elevation and biomes, before matching the old artwork. " +
      (gptSatellite?"Preserve unpainted terrain types and geography, not their illustrated appearance. Blend artificial coastal bands into the adjoining shore and natural shoals without changing the registered land edge. ":terrainEdges) + " Do not rearrange continents, invent new geography, or recenter settlements. Blend the transitions naturally. Keep existing visible ocean blue and continuous, with no black gaps or floating inset panels. Any cyan lines are authoritative physical guide marks, not artwork. No printed labels, tokens, borders, grids or guide marks.",brief&&"Author direction: "+brief);
  } else if (kind === "sketch") {
    image = await reference();
    if (!image) return new Response("Choose a PNG, JPEG or WebP sketch under 12 MB.", { status: 400 });
    parts.push(
      "The input image is the creator's rough blockout sketch. Render it as a finished map in the selected medium.",
      ATLAS_TERRAIN_ONLY, SKETCH_LEGEND.replace("red house squares = towns","red house squares are unregistered guides to remove"),
      "MUST follow the sketch exactly: every coastline, island, river course and mountain ridge stays in the same position and shape; keep physical stamps at their exact spots and remove all unregistered town and building stamps. Do not add major landmasses or move anything; only add fine detail and texture. Do not draw the sketch symbols or flat colours themselves.",
      str("sketch_summary") && `Sketch contains: ${str("sketch_summary")}.`, brief && `Creator's brief: ${brief}`, context && `Known world lore: ${context}`,
    );
  } else {
    image = await reference();
    if (!image) return new Response("Choose a PNG, JPEG or WebP region reference under 12 MB.", { status: 400 });
    const detailRaw=form.get("detail_context");
    const pixels=Number(size.split("x")[0]);
    // Even a crop without towns needs the registered map and an ordered
    // rectangle before we look up physical placements for this area.
    const cropRaw = form.get("crop");
    if (cropRaw !== null) {
      try {
        const mapId = z.string().uuid().parse(str("map_id"));
        if (typeof cropRaw !== "string" || cropRaw.length > 2000) throw Error("Invalid area.");
        const crop = detailCropSchema.parse(JSON.parse(cropRaw));
        terrainSource = { mapId, crop };
      } catch {
        return new Response("Invalid parent map or area bounds.", { status: 400 });
      }
    }
    let verifiedSpan:number|null|undefined;
    if(terrainSource?.crop){
      try{verifiedSpan=await verifiedDetailSpan(supabase,projectId,terrainSource.mapId,terrainSource.crop);}
      catch{return new Response("Could not verify the scale of this area. Reopen the map.",{status:409});}
    }
    let detail:z.infer<typeof detailContextSchema>|undefined;
    let population:number|null=null;
    if(detailRaw!==null){
      try{
        if(typeof detailRaw!=="string"||detailRaw.length>20000)throw Error("Invalid detail context");
        detail=detailContextSchema.parse(JSON.parse(detailRaw));
      }catch{return new Response("Invalid registered detail context.",{status:400});}
      try{population=await verifyDetailTowns(supabase,projectId,str("map_id"),str("crop"),detail,pixels,verifiedSpan);}
      catch{return new Response("A settlement pin, its lore or the map scale changed. Reopen this area before generating.",{status:409});}
    }
    Object.assign(editContext,{detail,scale:detail?.scale??"region",widthKm:verifiedSpan??detail?.widthKm});
    parts.push(
      (scopedZones?"Enhance only the magenta instruction zones in the supplied crop. Add or visibly replace the requested features at the registered positions. Leave the rest of this crop unchanged. Match the existing surface and taper new materials at the zone edges. ":"Enhance the existing crop with finer terrain detail. Add or visibly replace the features requested by the instructions and masks. Preserve all other terrain types and geography. Higher resolution means finer detail, not a different geographic extent. ") +
      (gptSatellite&&!scopedZones?"Retain unpainted terrain types and locations, but rephotograph their surface; blend artificial coastline bands into natural shoals without changing the registered edge. ":terrainEdges) + " Land remains land and water remains water; preserve the land coverage of the reference even when the entire crop is inland. Never turn a continent into open ocean.",
      "All open water continues to the frame in locally appropriate water tones, including between islands. No black void, blank background, transparency, offshore terrain tiles, inserted panels, floating cutouts or detached copies. Never reproduce codes, dots or coloured guide lines.",
      detail?detailContextPrompt(detail,pixels):[ATLAS_TERRAIN_ONLY,mapScalePrompt("region",verifiedSpan,pixels)].join(" "),
      !terrainSource?.crop && placeName ? "Area name for context only: "+placeName : "",
      !terrainSource?.crop && placeSummary ? "About this place: "+placeSummary : "", !terrainSource?.crop && context ? "Nearby lore: "+context : "", brief && "Terrain direction: "+brief,
    );
    if (kind === "settlement" && detail) {
      const planning=form.get("settlement_planning");
      if(!population||population!==Number(str("population"))||mapDetailLevel(detail.scale??"settlement",detail.widthKm)!=="local")
        return new Response("Choose a close-up of a saved settlement pin with a current population.",{status:409});
      try{
        if(typeof planning!=="string"||planning.length>2000)throw Error("Invalid settlement planning");
        const input=settlementPlanningInputSchema.parse(JSON.parse(planning));
        if(input.population!==population)throw Error("Population changed");
        editContext.settlement=detailedSettlementPrompt(planDetailedSettlement(input));
        parts.push(editContext.settlement,"Keep the subject at its registered position and diameter. Do not recenter or duplicate it.");
      }catch{return new Response("Invalid settlement planning assumptions.",{status:400});}
    }
    parts.push("The settlement whitelist and geographic scale take precedence over every style, image and brief. No extra towns or villages.");
  }
  if (terrainSource) {
    try {
      const { mapId, crop } = terrainSource;
      const naturalSatellite=styleRef==="builtin:satellite"&&str("interpretation")!=="precise";
      // Whole-world refresh must never inherit the semantic mask diagram as
      // its primary visual style (including compact-prompt providers).
      const artworkFirst=naturalSatellite&&(isGptAtlasRenderer(renderModel)&&!scopedZones||refresh&&editContext.scale==="world"||
        (kind==="region"||kind==="settlement")&&(!renderModel||renderModel===TENCENT_IMAGE_MODEL));
      const guide=str("world_masks")==="1"&&kind!=="lore-commit"?await worldMaskGuide(supabase,projectId,mapId,crop,undefined,parchment,naturalSatellite,artworkFirst):null;
      if(str("paint_signature")&&guide?.signature!==str("paint_signature"))
        return new Response("The visible terrain paint changed. Reopen the area and check its guide before rendering.",{status:409});
      if(guide?.world){
        editContext.guide=guide.prompt;
        editContext.islands=guide.islands;
        maskGuide=guide.image;
        referenceArtworkFirst=!!("artworkFirst" in guide&&guide.artworkFirst);
        editContext.artworkFirst=referenceArtworkFirst;
        visibleMaskCount="visibleMasks" in guide?guide.visibleMasks??0:0;
        if(guide.islands)parts.unshift(guide.islands);
        if(guide.prompt)parts.unshift(guide.prompt);
      }
      const stamps = guide?.world?"":crop
        ? await terrainStampPrompt(supabase, projectId, mapId, crop)
        : await terrainStampPrompt(supabase, projectId, mapId);
      editContext.stamps=stamps;
      if (stamps)
        parts.push(
          stamps,
          kind === "lore-commit"
            ? "Match this terrain only within the authorised edit discs. Keep all site, scale and padding rules unchanged."
            : "Preserve registered terrain at map scale. The verified settlement list still applies. Terrain placements never add settlements, roads, buildings or printed labels.",
        );
    } catch {
      return new Response("Could not verify saved terrain guides. Reopen the map and try again.", { status: 409 });
    }
  }
  if (globeMap) parts.push(
    "SEAM — the left and right edges meet at the same longitude. Coastlines, islands, water color and terrain must continue from one side to the other at the same height. Prefer to put the seam in open ocean for a new design. For a supplied sketch, keep the authored land and match its continuation at the edges. Make the outermost polar rows consistent around each pole to avoid pinching artifacts.",
    "FINAL CHECK — one continuous rectangular planet texture. Keep clear land and water boundaries and even lighting without baked clouds, weather, glints, cast shadows, vignette or edge fading. Exclude labels, lettering, frames, grids, legends, compass roses and symbols. The rectangular format takes precedence over conflicting style or brief instructions.",
  );
  const full = (benchmarkModel||artworkModel&&artworkModel!==TENCENT_IMAGE_MODEL) ? atlasBenchmarkPrompt(rules,brief,globeMap,worldPlan,Number(size.split("x")[0])) : kind==="world"&&worldPlan?.landmasses?.length ? plannedWorldArtworkPrompt({project,rules,styleRef,plan:worldPlan,brief,context,globeMap,pixels:Number(size.split("x")[0])}) : parts.filter(Boolean).join("\n\n");
  const prompt=renderModel&&renderModel!==TENCENT_IMAGE_MODEL
    ? atlasRenderPrompt({...editContext,full,model:renderModel,kind,size,styleRef,rules,brief:drawing?"":brief,
        scale:editContext.scale??"region",globe:globeMap,baseline:isGptAtlasRenderer(renderModel)&&quality==="draft",precise:str("interpretation")==="precise"})
    : artworkModel===ATLAS_FINAL_GPT&&!benchmarkModel ? [gptSatelliteDirection(styleRef,artworkModel,"world",worldPlan?.spanKm),full].filter(Boolean).join("\n\n") : full;
  if(!prompt)return new Response("These map details exceed this model’s prompt limit. Choose Tencent or shorten the brief.",{status:400});
  if([image,stencil,maskGuide].reduce((sum,ref)=>sum+(ref?.size??0),0)>ATLAS_REFERENCE_LIMIT)
    return new Response("The map guide and masks together exceed the renderer's reference limit. Reopen the render or reduce the guide detail.",{status:400});
  const { reserveCoins, refundCoins, userTier, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
  const mode = await sparkModeOf(caller.userId);
  const tier = await userTier(caller.userId);
  if (!drawing && kind !== "world" && kind !== "sketch" && tier < 2) return new Response("Detailed child maps are part of the Master Smith plan. Upgrade on the Coins page.", { status: 403 });
  if (isHdSize(size) && tier < 1) return new Response("High-res maps are part of the Smith plan. Upgrade on the Coins page.", { status: 403 });
  if(form.has("edit_job")){
    const id=str("edit_job"),mapId=str("map_id"),fingerprint=str("edit_fingerprint");
    if(backgroundJob||benchmarkModel||artworkModel||!renderModel||!isGptAtlasRenderer(renderModel)||!image||
       !z.string().uuid().safeParse(id).success||!z.string().uuid().safeParse(mapId).success||
       !/^[a-f0-9]{64}$/.test(fingerprint)||(kind!=="draw-land"&&kind!=="region"&&kind!=="settlement")||
       (drawing?!stencil:!terrainSource?.crop))return new Response("Invalid background edit.",{status:400});
    const references=[{path:"map-reference",label:"Parent map crop",image}];
    if(drawing&&stencil)references.push({path:"drawing-stencil",label:"Registered land mask",image:stencil});
    if(maskGuide){
      const mask=drawing?{path:"world-paint",label:"Selected land paint",image:maskGuide}
        :editContext.islands&&!editContext.guide?{path:"island-stencil",label:"Registered crop land mask",image:maskGuide}
        :{path:"world-paint",label:referenceArtworkFirst?"Terrain placement diagram only — do not copy its colours":"Current registered terrain paint",image:maskGuide};
      if(drawing||referenceArtworkFirst)references.push(mask);else references.unshift(mask);
    }
    const {startAtlasEdit}=await import("./durable-atlas-map.server");
    return startAtlasEdit({userId:caller.userId,projectId,id},mode,{kind,mapId,model:renderModel,quality,fingerprint,crop:terrainSource?.crop},
      (str("edit_label").trim()||"Atlas terrain").slice(0,120),size,prompt,references);
  }
  if(backgroundJob){
    if(kind!=="world"||benchmarkModel||!worldPlan||!geographyReferenceRequired||!image||!z.string().uuid().safeParse(backgroundJob).success)return new Response("Background artwork requires a new planned world and geography guide.",{status:400});
    const meta=atlasMapQueueMetaSchema.safeParse({plan:worldPlan,size,styleRef,brief,regionDensity:str("region_density"),focusEntryId:str("focus_entry_id")||null,label:str("region_name").slice(0,120)||"World map",...(chosenModel?.success?{artworkModel:chosenModel.data}:{})});
    if(!meta.success)return new Response("Invalid background map metadata.",{status:400});
    if(meta.data.focusEntryId){
      const focus=await supabase.from("lore_entries").select("id").eq("project_id",projectId).eq("id",meta.data.focusEntryId).maybeSingle();
      if(focus.error||!focus.data)return new Response("The map subject is unavailable.",{status:403});
    }
    const [w,h]=size.split("x").map(Number);
    const aspectRatio:TencentAspectRatio=globeMap?"2:1":w>h?"3:2":w<h?"2:3":"1:1";
    if(!atlasQueueMetadataFits(meta.data))return new Response("This detailed geography exceeds the background metadata limit. Turn off background artwork to render it in this session without losing approved layers.",{status:413});
    const {startDurableAtlasMap}=await import("./durable-atlas-map.server");
    return startDurableAtlasMap({userId:caller.userId,projectId,id:backgroundJob},meta.data,mode,prompt,image,aspectRatio,isHdSize(size)?"4K":globeMap?"2K":"1.5K");
  }
  const coinId = await reserveCoins(caller.userId, isHdSize(size) ? "map_hd" : "map", mode);
  if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
  if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
  const { ArtworkProviderError, generateOpenRouterArtwork } = await import("./openrouter-artwork.server");
  try {
    const [width, height] = size.split("x").map(Number);
    const aspectRatio: TencentAspectRatio = globeMap ? "2:1" : width > height ? "3:2" : width < height ? "2:3" : "1:1";
    const references = image ? [{ path: "map-reference", label: kind === "world" ? "Physical geography guide" : kind === "sketch" ? "Map sketch" : refresh?"Registered parent artwork":"Parent map crop", image }] : [];
    if (drawing && stencil) {
      references.push({path: "drawing-stencil", label: "Registered land mask", image: stencil});
      if(maskGuide)references.push({path:"world-paint",label:"Selected land paint",image:maskGuide});
      const art = isGptAtlasRenderer(renderModel)
        ? quality==="draft"||renderModel!==ATLAS_FINAL_GPT
          ? await generateOpenRouterArtwork(apiKey,prompt,size,false,references,request.signal,renderModel,{map:true,binary:true,atlasEdit:true,quality:gptRenderQuality(quality)})
          : await generateOpenRouterArtwork(apiKey,prompt,size,false,references,request.signal,undefined,
            {map:true,binary:true,legacyModel:ATLAS_FINAL_GPT,nativeAtlasFinal:true,quality:gptRenderQuality(quality)})
        : await generateOpenRouterArtwork(apiKey,prompt,ATLAS_FINAL_TENCENT_SIZE,false,references,request.signal,renderModel,
          renderModel===TENCENT_IMAGE_MODEL
            ? {map:true,binary:true,cloudResolution:"4K",tencent:{aspectRatio:"2:1"}}
            : {map:true,binary:true,atlasEdit:true});
      return await drawLandResponse(art,stream,renderModel,quality);
    }
    if(maskGuide){const maskRef=editContext.islands&&!editContext.guide
      ? {path:"island-stencil",label:"Registered crop land mask",image:maskGuide}
      : {path:"world-paint",label:referenceArtworkFirst?"Terrain placement diagram only — do not copy its colours":"Current registered terrain paint",image:maskGuide};
      if(referenceArtworkFirst)references.push(maskRef);else references.unshift(maskRef);
    }
    const result = await generateOpenRouterArtwork(apiKey, prompt, size, false, references, request.signal, renderModel||benchmarkModel||artworkModel||TENCENT_IMAGE_MODEL,
      renderModel&&renderModel!==TENCENT_IMAGE_MODEL
      ? {map:true,binary:!stream,atlasEdit:true,...(isGptAtlasRenderer(renderModel)?{quality:gptRenderQuality(quality)}:{})}
      : (benchmarkModel||artworkModel&&artworkModel!==TENCENT_IMAGE_MODEL)
      ? {map:true,binary:!stream,mapBenchmark:true}
      : {map:true,binary:!stream,cloudResolution:isHdSize(size)?"4K":globeMap?"2K":"1.5K",tencent:{aspectRatio}});
    if (stream) return str("render_receipt")==="1"&&(kind==="region"||kind==="settlement")
      ? withAtlasRenderReceipt(result,{model:renderModel||benchmarkModel||artworkModel||TENCENT_IMAGE_MODEL,prompt,references:references.map(({path,label})=>({path,label})),visibleMasks:visibleMaskCount,writtenMaskRecords:writtenMaskRecords(prompt)}) : result;
    return Response.json({ data: [{ b64_json: Buffer.from(await result.arrayBuffer()).toString("base64") }] },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    await refundCoins(coinId);
    const message = error instanceof ArtworkProviderError ? error.message : "The map could not be generated. Try again.";
    return new Response(message, { status: error instanceof ArtworkProviderError ? error.status : 502 });
  }
}
