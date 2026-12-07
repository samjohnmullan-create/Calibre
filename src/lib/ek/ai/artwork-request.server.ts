import {GROUP_ART_LAYOUTS,groupArtworkEntry,groupArtworkSpec,groupArtworkPrompt} from "@/lib/ek/species-group-artwork";
import {ART_STYLES,ART_FORMATS,ART_COMPOSITIONS,artStyleLabel,artworkOutputSize,artworkOutputRatio,compositionDirection,supportsArtworkComposition} from "@/lib/ek/artwork-controls";
import {loadConnectedContext} from "./connected-context.server";
import { summarizeVisualProfile, type PortraitInputReview } from "@/lib/ek/portrait-input-review";
import { artworkReferenceRole, visualGuideSchema, guideIdentityLimit } from "@/lib/ek/visual-guide";
import { posePlanSchema,hasPosePlan,poseDirection,poseNeedsNewComposition } from "@/lib/ek/pose-studio";
import { historicalAnatomyDirection } from "@/lib/ek/anatomical-markings";
import { lifeStages,stageProperties,stageDirection } from "@/lib/ek/character-evolution";
import { outfitDirectionForPortrait } from "@/lib/ek/smart-wardrobe";
import { supportsParentalReferences,parentalBalanceDirection } from "@/lib/ek/parental-references";
import { boundedVisualLore, extractionStats, MAX_LORE_SCAN_CHARS } from "@/lib/ek/long-lore-extraction";
import { lorasForFamily } from "@/lib/ek/ai/portrait-loras";
import { referenceSheetDirection, referenceSheetFacts, sheetStyles } from "@/lib/ek/reference-sheet";
import { identityDescription } from "@/lib/ek/character-identity";
import { anatomyDetails, anatomyDiagramPrompt, anatomyDiagramScope, anatomyDiagramViews } from "@/lib/ek/species-scientific-plate";
import { raceResolvedProperties, readRaces, setRace } from "@/lib/ek/species-races";
import { readSpeciesVisuals } from "@/lib/ek/species-visual-library";
import { getCloudArtworkModel, TENCENT_IMAGE_MODEL, TENCENT_RESOLUTIONS, TENCENT_ASPECT_RATIOS, TENCENT_REFERENCE_MODES, TENCENT_FACE_CROP_MAX_LENGTH, supportsTencentResolution } from "@/lib/ek/ai/cloud-artwork-models";
import { getPortraitModel } from "@/lib/ek/ai/portrait-models";
import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { z } from "zod";
import { visualLoreContext, withSpeciesDefaults } from "@/lib/ek/visual-lore";
import { artworkPrompt, artworkSpec, describingFacts, loreClothing } from "@/lib/ek/archetypes";

const photography = {
  studio: "soft controlled studio illumination, natural shadows",
  cinematic: "cinematic directional lighting, atmospheric depth, restrained film grading",
  natural: "natural daylight and organic shadows",
  documentary: "available light, candid realism and authentic imperfections",
  editorial: "refined composition and controlled highlights",
  "low-key": "low-key lighting, deep shadows and selective highlights",
} as const;
const portraitSchema = z.object({
  quality: z.enum(["draft","standard"]).default("standard"),
  mode: z.enum(["reference","generate","edit"]).default("reference"),
  referencePaths: z.array(z.string().min(1).max(1024)).min(1).max(4).refine(paths => new Set(paths).size === paths.length, "Duplicate references").optional(),
  loras: z.array(z.object({id:z.enum(["detail","lighting","fantasy","anatomy","costume","horror","figure","flux-realism","chiaroscuro","editorial","photoreal","sharp-focus","looking-at-viewer","view-from-behind","confident-pose","sexy","flux-historic","flux-nsfw-unlock","flux-lustly-uncensored","flux-uncensored-v2","qwen-skin-detail","qwen-nsfw-unlock"]),strength:z.number().min(0.1).max(1)})).max(3).refine(items => new Set(items.map(x=>x.id)).size === items.length,"Duplicate enhancement").default([]),
  model: z.enum(["auto", "realvisxl", "cyberrealistic", "nightvision", "albedobase", "flux-dev", "flux-schnell", "qwen-edit-2509"]).default("auto").transform(m => m === "flux-schnell" ? "flux-dev" : m),
  wardrobe: z.string().trim().max(500).default(""),
  preset: z.enum(["studio", "cinematic", "natural", "documentary", "editorial", "low-key"]),
  framing: z.enum(["headshot", "head and shoulders", "chest up", "waist up", "full body"]),
  pose: z.enum(["automatic", "facing forward", "three-quarter view", "side profile", "looking over shoulder"]),
  expression: z.enum(["automatic", "neutral", "confident", "happy", "angry", "sad", "determined", "mysterious"]),
  stage: z.string().trim().max(400).default(""),
  identityStrength: z.number().int().min(20).max(100).default(50),
});
const tencentSchema = z.object({
  aspectRatio: z.enum(TENCENT_ASPECT_RATIOS).optional(),
  seed: z.number().int().min(1).max(4294967295).optional(),
  referenceMode: z.enum(TENCENT_REFERENCE_MODES).optional(),
  bodyPose: z.string().trim().max(320).optional(),
  faceCrop: z.object({
    path: z.string().min(1).max(1024),
    jpeg: z.string().min(32).max(TENCENT_FACE_CROP_MAX_LENGTH).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  }).optional(),
});
const inputSchema = z.object({ lineageArtwork:z.object({lineageId:z.string().min(1).max(120),layout:z.enum(GROUP_ART_LAYOUTS)}).strict().optional(), artStyle:z.enum(ART_STYLES.map(s=>s.id)).optional(), artFormat:z.enum(ART_FORMATS).optional(), artComposition:z.enum(ART_COMPOSITIONS).optional(), manuscriptScene:z.boolean().optional(), scenePassage:z.string().max(16000).optional(), sceneContext:z.string().max(8000).optional(), sceneLoreIds:z.array(z.string().uuid()).max(32).optional(), reviewInputs: z.boolean().optional(), styleReferencePath: z.string().min(1).max(1024).optional(), poseReferencePath: z.string().min(1).max(1024).optional(), sceneStudio:z.boolean().optional(), visualGuide:visualGuideSchema.optional(), posePlan:posePlanSchema.optional(), evolutionStageId:z.string().uuid().optional(), outfitId:z.string().uuid().optional(), parental: z.object({parentIds:z.array(z.string().uuid()).length(2).refine(ids=>ids[0]!==ids[1]),balance:z.number().int().min(0).max(100).default(50)}).optional(), project_id: z.string().uuid(), entry_id: z.string().uuid(), brief: z.string().max(2000).default(""), stream: z.boolean().default(true), background: z.boolean().default(false), request_id: z.string().uuid().optional(), portrait: portraitSchema.optional(), referenceSheet: z.enum(sheetStyles).optional(), includeSheetFacts: z.boolean().default(true), anatomyDiagram: z.object({ view: z.enum(anatomyDiagramViews), details: z.array(z.enum(anatomyDetails)).max(2).optional(), lineageId: z.string().min(1).max(120).optional() }).optional(), cloudModel: z.string().max(100).optional(), tencent: tencentSchema.optional(), cloudResolution:z.enum(TENCENT_RESOLUTIONS).optional(), useSavedReferences:z.boolean().optional(), cloudReferencePaths: z.array(z.string().min(1).max(1024)).max(4).refine(paths => new Set(paths).size === paths.length, "Duplicate references").optional() });

/** Independent artwork trial. Access, world context and coin accounting stay server-side. */
export async function handleArtworkRequest(request: Request): Promise<Response> {

    if (new URL(request.url).searchParams.has("job")) {
      const { imageJobCallback } = await import("@/lib/ek/ai/image-jobs.server");
      return imageJobCallback(request);
    }
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Please sign in again.", { status: 401 });
    const parsed = inputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Check the artwork settings and keep the direction under 2,000 characters.", { status: 400 });
    const { lineageArtwork,artStyle,artFormat,artComposition,reviewInputs, styleReferencePath, poseReferencePath, project_id, entry_id, brief, portrait, background, request_id, cloudModel, cloudResolution, cloudReferencePaths, referenceSheet, anatomyDiagram, tencent, parental, outfitId, evolutionStageId, posePlan, visualGuide } = parsed.data;
    const advancedPose=posePlan&&hasPosePlan(posePlan)?posePlan:undefined;
    if(lineageArtwork&&(!cloudModel||background||portrait||referenceSheet||anatomyDiagram||parental||outfitId||evolutionStageId||posePlan||visualGuide||styleReferencePath||poseReferencePath||parsed.data.sceneStudio||parsed.data.manuscriptScene||artComposition&&artComposition!=="automatic"||tencent?.faceCrop||tencent?.bodyPose||tencent?.referenceMode&&tencent.referenceMode!=="shared"))return new Response("Population artwork requires a cloud model, foreground generation, and shared biology references.",{status:400});
    if(advancedPose&&(referenceSheet||anatomyDiagram||portrait?.mode==="edit"||tencent?.referenceMode==="match"||tencent?.bodyPose))return new Response("Pose Studio requires a new portrait composition without conflicting legacy pose controls.",{status:400});
    const cloud = cloudModel ? getCloudArtworkModel(cloudModel) : undefined;
    if((visualGuide||poseReferencePath)&&(!cloud||cloud.maxReferences<2||parental||background||referenceSheet||anatomyDiagram||portrait?.mode==="edit"||tencent?.referenceMode==="match"||tencent?.bodyPose))return new Response("Visual guides require a compatible multi-reference cloud portrait engine and new composition mode.",{status:400});
    if (reviewInputs && (parsed.data.sceneStudio || parsed.data.manuscriptScene || referenceSheet || anatomyDiagram))
      return new Response("Input review is available for standard artwork and portraits, not scene, reference-sheet or anatomy requests.", { status: 400 });
    const rolePaths = [styleReferencePath, poseReferencePath].filter((path): path is string => !!path);
    if ((visualGuide && poseReferencePath) || new Set(rolePaths).size !== rolePaths.length ||
      rolePaths.some((path) => cloudReferencePaths?.includes(path)))
      return new Response("Each portrait reference needs its own role.", { status: 400 });
    if (styleReferencePath && (!cloud || cloud.maxReferences < 2 || parental || referenceSheet || anatomyDiagram ||
      portrait?.mode === "edit" || tencent?.referenceMode === "match"))
      return new Response("Choose a separate style reference and a compatible cloud portrait model.", { status: 400 });
    if(parental&&(!supportsParentalReferences(cloudModel)||background||referenceSheet||anatomyDiagram||cloudReferencePaths!==undefined||tencent?.referenceMode||tencent?.faceCrop||portrait?.mode==="generate"))return new Response("Family resemblance requires a compatible cloud model, foreground portrait generation and approved parent references only.",{status:400});
    if (referenceSheet && (!cloud || portrait || anatomyDiagram)) return new Response("Reference sheets require a selected cloud model.", { status: 400 });
    if (anatomyDiagram && (!cloud || portrait || referenceSheet || background || tencent || (cloudReferencePaths?.length ?? 0) > 1)) {
      return new Response("Anatomy diagrams require a cloud model and support one optional reference.", { status: 400 });
    }
    if(!supportsTencentResolution(cloudModel,cloudResolution))return new Response("Resolution selection is only supported for Tencent.",{status:400});
    if (tencent && cloudModel !== TENCENT_IMAGE_MODEL) return new Response("These artwork controls require Tencent.", {status:400});
    if (tencent?.faceCrop && (tencent.referenceMode !== "identity" || tencent.faceCrop.path !== cloudReferencePaths?.[0])) {
      return new Response("Apply the crop to the first selected image in Identity only mode.", {status:400});
    }
    const identityOnly = tencent?.referenceMode === "identity";
    if (identityOnly && cloudReferencePaths && cloudReferencePaths.length > 2) {
      return new Response("Identity only uses one face reference and one optional body reference.", {status:400});
    }
    if (cloudModel && !cloud) return new Response("Unknown cloud artwork model.", {status:400});
    if (cloud && ((background && cloud.id !== TENCENT_IMAGE_MODEL) || (portrait && (portrait.model !== "auto" || portrait.loras.length || portrait.mode === "edit")))) return new Response("This cloud request does not support background generation or Runpod enhancements.", {status:400});
    if (!cloud && cloudReferencePaths !== undefined) return new Response("Choose a cloud model first.", {status:400});
    if (background && !request_id) return new Response("Missing queue request ID.",{status:400});
    const { data: isAdmin, error: roleError } = await caller.supabase.rpc("has_role", { _user_id: caller.userId, _role: "admin" });
    if (roleError || !isAdmin) return new Response("Independent Spark artwork is currently an administrator-only trial.", { status: 403 });
    const { data: canEdit, error: permissionError } = await caller.supabase.rpc("can_edit_project", { _project: project_id });
    if (permissionError || !canEdit) return new Response("Only the world's owner and editors can create artwork.", { status: 403 });
    if(parsed.data.manuscriptScene) {
      const passage = parsed.data.scenePassage ?? brief;
      if (!passage.trim()) return new Response("Describe the scene to illustrate.",{status:400});
      return (await import("./scene-request.server")).generateManuscriptScene(request,caller.supabase,caller.userId,project_id,entry_id,passage,parsed.data.sceneContext,parsed.data.sceneLoreIds);
    }
    if(parsed.data.sceneStudio){if(background||portrait||referenceSheet||anatomyDiagram||visualGuide||parental||advancedPose||cloudModel)return new Response("Scene Studio uses its own saved composition settings.",{status:400});return (await import("./scene-request.server")).generateScene(request,caller.supabase,caller.userId,project_id,entry_id);}
    const { data: entry, error: entryError } = await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (entryError || !entry) return new Response("Entry not found or access denied.", { status: 403 });
    const artworkGroup=lineageArtwork&&entry.type==="species"?readRaces(entry.properties).find(g=>g.id===lineageArtwork.lineageId):undefined;
    if(lineageArtwork&&!artworkGroup)return new Response("The selected population no longer exists in this species.",{status:400});
    const groupEntry=artworkGroup?groupArtworkEntry(entry,artworkGroup):undefined;
    const evolution=evolutionStageId?lifeStages(entry.properties).find(s=>s.id===evolutionStageId):undefined;
    if(evolutionStageId&&(!evolution||!cloud||background||parental||referenceSheet||anatomyDiagram||!["character","ruler"].includes(entry.type)||tencent?.referenceMode==="match"))return new Response("Choose a saved life stage, a cloud model and a new portrait composition. Family resemblance and close variations are unavailable in life-stage mode.",{status:400});
    let evolutionEvent:string|undefined;
    if(evolution?.eventId){const {data:event}=await caller.supabase.from("lore_entries").select("name").eq("id",evolution.eventId).eq("project_id",project_id).eq("type","event").eq("is_secret",false).maybeSingle();evolutionEvent=event?.name;}
    const generationEntry=evolution?{...entry,properties:stageProperties(entry.properties,evolution)}:entry;
    let selectedOutfit="";
    if(outfitId){
      if(referenceSheet||anatomyDiagram||!["character","ruler"].includes(entry.type))return new Response("Outfit selection is only available for individual character artwork.",{status:400});
      const {data:asset,error}=await caller.supabase.from("lore_entries").select("id,project_id,name,type,properties,is_secret").eq("project_id",project_id).eq("id",outfitId).eq("type","artefact").eq("is_secret",false).maybeSingle();
      if(error||!asset)return new Response("The selected outfit is no longer available in this world.",{status:400});
      try{selectedOutfit=outfitDirectionForPortrait(asset,project_id);}catch(e){return new Response((e as Error).message,{status:400});}
    }
    const requestedWardrobe=[selectedOutfit,portrait?.wardrobe?.trim()?"Creator clothing adjustments: "+portrait.wardrobe.trim():""].filter(Boolean).join("\n");
    if (anatomyDiagram && !["species","fauna"].includes(entry.type)) return new Response("Anatomy diagrams are available on species and creature entries.", { status: 400 });
    if(anatomyDiagram?.lineageId&&entry.type!=="species")return new Response("Lineage diagrams require a species entry.",{status:400});
    const diagramLineage = anatomyDiagram?.lineageId ? readRaces(entry.properties).find(race => race.id === anatomyDiagram.lineageId) : undefined;
    if (anatomyDiagram?.lineageId && !diagramLineage) return new Response("The selected lineage is no longer available.", { status: 400 });
    if (anatomyDiagram && cloudReferencePaths?.length) {
      const path = cloudReferencePaths[0];
      const approval = readSpeciesVisuals(entry.properties).find(item => item.path === path);
      if (anatomyDiagramScope(path) !== undefined || (approval?.raceId && approval.raceId !== diagramLineage?.id)) {
        return new Response("Select source artwork that matches the selected species or lineage.", { status: 400 });
      }
    }
    if (background && request_id && !reviewInputs) {
      const existing = cloud?.id === TENCENT_IMAGE_MODEL
        ? await (await import("./tencent-jobs.server")).existingTencentJob({ id: request_id, userId: caller.userId, projectId: project_id, entryId: entry_id })
        : await (await import("./image-jobs.server")).existingImageJob(request_id, caller.userId, project_id, entry_id);
      if (existing) return Response.json({ id: existing.id, status: existing.status }, {status:202});
    }
    const capability = portrait && getPortraitModel(portrait.model);
    if (portrait && (!capability || (portrait.mode === "reference" && !capability.references) || (portrait.loras.length && (!capability.loras || portrait.loras.some(l => !lorasForFamily(capability.family).some(x => x.id === l.id)))))) return new Response("Select a compatible model, reference mode and enhancements.",{status:400});
    if(portrait?.loras.length){
      const {activePortraitLibrary}=await import("@/lib/ek/ai/portrait-library.server");
      const library=await activePortraitLibrary().catch(()=>[]);
      if(portrait.loras.some(l=>!library.some(x=>x.id===l.id&&x.enabled))) return new Response("An enhancement is disabled or unavailable. Refresh the library.",{status:409});
    }
    const editing = portrait?.model === "qwen-edit-2509";
    if (portrait && (editing !== (portrait.mode === "edit"))) return new Response("Choose the correct generation mode for this model.",{status:400});
    if (editing) {
      const {qwenEditEndpoint} = await import("@/lib/ek/ai/qwen-edit.server");
      if (!qwenEditEndpoint()) return new Response("Qwen editing is not yet verified.",{status:503});
      if (!background || !request_id || !portrait || (!brief.trim() && !requestedWardrobe)) return new Response("Qwen needs background mode and a description of the desired edit.",{status:400});
    }
    const key = process.env.OPENROUTER_API_KEY;

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return new Response("Spark coin accounting is not configured on the server.", { status: 503 });
    const {loadVisualSpecies}=await import("@/lib/ek/ai/visual-lore.server");
    let species, canonicalProfile:string;
    try {
      if (!anatomyDiagram) species=await loadVisualSpecies(caller.supabase,project_id,entry);
      canonicalProfile=anatomyDiagram ? "" : visualLoreContext(groupEntry??generationEntry,species);
    } catch(e){return new Response((e as Error).message,{status:400});}
    const spec = groupEntry&&lineageArtwork?groupArtworkSpec(groupEntry,lineageArtwork.layout):artworkSpec(withSpeciesDefaults(entry,species));
    const selectedStyle=artStyle??(portrait&&spec.kind==="portrait"?"photo":"default");
    const outputSize=artworkOutputSize(spec,artFormat);
    if(portrait&&artStyle&&artStyle!=="photo")return new Response("Photographic portrait controls require the Photorealistic style.",{status:400});
    if(artComposition&&artComposition!=="automatic"&&!supportsArtworkComposition(spec))return new Response("This artwork type requires its subject-specific framing.",{status:400});
    if (rolePaths.length && (!["character", "ruler"].includes(entry.type) || spec.kind !== "portrait" || spec.transparent))
      return new Response("Style and pose references are available for individual portraits.", { status: 400 });
    if(visualGuide&&(!["character","ruler"].includes(entry.type)||spec.kind!=="portrait"||spec.transparent))return new Response("Visual guides are available for individual portraits only.",{status:400});
    if(advancedPose&&(!["character","ruler"].includes(entry.type)||spec.kind!=="portrait"||spec.transparent))return new Response("Pose Studio is available for individual portraits only.",{status:400});
    if(evolution&&(spec.kind!=="portrait"||spec.transparent))return new Response("Life stages currently require an individual portrait.",{status:400});
    if(outfitId&&(spec.kind!=="portrait"||spec.transparent))return new Response("The selected outfit needs an individual portrait with suitable anatomy.",{status:400});
    if(parental&&(!["character","ruler"].includes(entry.type)||spec.kind!=="portrait"||spec.transparent))return new Response("Family resemblance is available only for character portraits.",{status:400});
    if (referenceSheet && !["character","ruler","species"].includes(entry.type)) return new Response("Reference sheets are available for characters, rulers, and species.",{status:400});
    const speciesSheet = Boolean(referenceSheet && entry.type === "species");
    if (cloud && spec.transparent && !referenceSheet && !anatomyDiagram) return new Response("This cloud model is not enabled for transparent assets. Choose the original engine.", {status:400});
    const { generateOpenRouterArtwork, checkArtworkReferences, ArtworkProviderError, prepareOpenRouterArtworkPrompt, openRouterArtworkModel } = await import("@/lib/ek/ai/openrouter-artwork.server");
    const { loadArtworkReferences, appendSpeciesReferences, applyArtworkFaceCrop } = await import("@/lib/ek/ai/artwork-reference.server");
    let references;
    try {
      references = parsed.data.useSavedReferences===false&&!parental&&!portrait&&!cloud ? [] : parental ? await (await import("@/lib/ek/ai/parental-references.server")).loadParentalReferences(caller.supabase,project_id,entry_id,entry,parental.parentIds) : cloud ? (cloudReferencePaths?.length === 0 || (anatomyDiagram && !cloudReferencePaths?.length) ? [] : await loadArtworkReferences(caller.supabase, project_id, entry_id, entry, rolePaths, { paths: cloudReferencePaths, limit: guideIdentityLimit(cloud.maxReferences, identityOnly, !!visualGuide || !!poseReferencePath, !!styleReferencePath), preferIdentity: ["character","ruler"].includes(entry.type), ...(artworkGroup?{speciesLineageId:artworkGroup.id,strictGroup:true}:diagramLineage?{speciesLineageId:diagramLineage.id}:{}) })) : portrait?.mode === "generate" ? [] : await loadArtworkReferences(caller.supabase, project_id, entry_id, entry, undefined, portrait ? { paths: portrait.referencePaths, limit: editing ? 3 : 4, preferIdentity: ["character","ruler"].includes(entry.type) } : undefined);
      if(artworkGroup)references=references.map(r=>({...r,kind:"species" as const}));
      // Automatic cloud references only. Explicit selection and lore-only modes remain unchanged.
      // Runpod identity adapters cannot yet separate species anatomy from individual faces.
      if(!visualGuide&&!rolePaths.length&&!parental&&species&&cloud&&cloudReferencePaths===undefined&&portrait?.mode!=="generate"&&!editing&&!tencent?.referenceMode)references=await appendSpeciesReferences(caller.supabase,project_id,entry,species,references,cloud.maxReferences,12*1024*1024);
      if (tencent?.faceCrop) references = applyArtworkFaceCrop(references, tencent.faceCrop);
      for (const [path, role] of [[styleReferencePath, "style"], [poseReferencePath, "pose"]] as const) {
        if (!path) continue;
        const [reference] = await loadArtworkReferences(caller.supabase, project_id, entry_id, entry, undefined, { paths: [path], limit: 1 });
        if (!reference) throw new Error(`The ${role} reference is no longer available.`);
        references.push({ ...reference, kind: role });
      }
      if(visualGuide)references=[...references,(await import("./visual-guide.server")).loadVisualGuide(visualGuide)];
      checkArtworkReferences(references);
      if (editing && (!references.length || references.reduce((n,r)=>n+r.image.size,0)>6*1024*1024)) return new Response("Qwen editing needs existing artwork, up to three images totaling 6 MB.",{status:400});
    } catch (e) { return new Response(e instanceof Error ? e.message : "References could not be loaded.", { status: 400 }); }
    const wardrobeOverride = Boolean(requestedWardrobe || (portrait && /\b(cloth\w*|outfit|wear\w*|dress\w*|shirt|robe|armou?r|jacket|costume|cloak|trousers|pants|garment\w*|uniform|wardrobe|suit|gown|tunic|coat|vest|skirt)\b/i.test(brief)));
    const diagramFacts = diagramLineage ? raceResolvedProperties(entry.properties, setRace([], diagramLineage)) : entry.properties;
    let prompt = groupEntry&&lineageArtwork?groupArtworkPrompt(groupEntry,lineageArtwork,selectedStyle,brief).prompt:anatomyDiagram ? anatomyDiagramPrompt(entry.name, diagramLineage?.name, diagramFacts, anatomyDiagram.view, anatomyDiagram.details,entry.type==="fauna"?"fauna":"species") : referenceSheet ? [referenceSheetDirection(referenceSheet, speciesSheet ? "species" : "character"), canonicalProfile, speciesSheet ? "" : identityDescription(entry.properties), brief.trim() ? "Creator direction: " + brief.trim() : ""].filter(Boolean).join("\n\n") : artworkPrompt(generationEntry, brief,undefined,species,selectedStyle);
    const connectedLore: PortraitInputReview["connectedLore"] = [];
    if (portrait && spec.kind === "portrait") {
      const effectiveFraming=advancedPose&&advancedPose.framing!=="automatic"?advancedPose.framing:portrait.framing;
      const fullBody = effectiveFraming === "full body";
      const recordedClothing = loreClothing(entry.properties);
      const rules = [
        "Real camera photograph of ONE specified subject, not a painting, illustration, drawing, digital art, concept art or 3D render",
        ...(fullBody ? ["Full-length photographic shot, entire subject visible from top of head to feet or species-appropriate extremities, wide enough camera distance, complete silhouette, generous space above and below the subject, all visible limbs and footwear inside the frame, no cropped head or feet."] : []),
        ...(requestedWardrobe ? ["Requested outfit: " + requestedWardrobe + ". Replace previous clothing entirely; preserve the character, not the old outfit. Creator clothing adjustments override conflicting outfit design details."] : []),
        ...(brief.trim() ? ["Current image direction: " + brief.trim()] : []),
        ...(wardrobeOverride ? ["Current clothing direction overrides clothing in references and lore. Preserve facial identity, age, species and distinctive physical features only."] : []),
        ...(wardrobeOverride ? [] : ["Clothing: only as THIS entry explicitly describes in its own facts, lore text" + (recordedClothing ? " and recorded wardrobe (" + recordedClothing + ")" : "") + ". Do not invent clothing from station, culture or era, connected world lore or reference images. If this entry describes no clothing, simple, plain, neutral clothing with no costume, armour, jewellery, weapons or gear."]),
        "Photographic portrait of ONE specified subject. Preserve its canonical identity, age, anatomy and distinctive markings; do not impose human anatomy on fictional species. Authentic biological surface detail, natural tonal transitions, physically plausible materials, coherent perspective and lifelike photographic realism. Avoid artificial CGI appearance, waxy textures and unintended anatomical distortion.",
        ...(portrait.stage ? ["Creator’s chosen setting: " + portrait.stage] : []),
        photography[portrait.preset],
        "Framing: " + effectiveFraming,
        advancedPose&&advancedPose.head!=="automatic"||portrait.pose === "automatic" ? "" : "Head position: " + portrait.pose,
        advancedPose&&advancedPose.expression!=="automatic"||portrait.expression === "automatic" ? "" : "Expression: " + portrait.expression,
        portrait.stage ? "" : "Setting consistent with character lore.",
        parental ? "The parental references show separate relatives; preserve the offspring’s own approved identity and use only compatible hereditary facial cues." : portrait.mode === "reference" ? "Preserve identity from existing visual references but adopt the requested photographic style, framing and setting; ignore any painted or illustrated rendering style in the references, and do not copy outfits or clothing from references unless they match this entry's own described clothing." : "Generate a new image faithful to the subject lore, without using existing visual references.",
      ].filter(Boolean).join(". ");
      prompt = artworkPrompt(generationEntry, brief, rules,species,selectedStyle);
      // Automatic neighbours share the same canon and temporal boundaries as scenes.
      let connected:Awaited<ReturnType<typeof loadConnectedContext>>;
      try{connected=await loadConnectedContext(caller.supabase,project_id,[entry_id],{year:evolution?.year,query:brief+" "+(entry.summary??"")});}
      catch(e){return new Response(e instanceof Error?e.message:"Connected lore could not be loaded.",{status:503});}
      const {entries:linked,relationships}=connected;
      if(linked.length){
        const ids=linked.map(item=>item.id);
        const byId=new Map(linked.map(item=>[item.id,item]));
        const context: string[] = [];
        let length = 0;
        for (const id of ids) {
          const item = byId.get(id);
          if (!item) continue;
          const source=item.body_text??"";
          const summarySource=item.summary??"";
          // Do not turn an optional oversized connected entry into a paid generation failure.
          if(source.length>MAX_LORE_SCAN_CHARS||summarySource.length>MAX_LORE_SCAN_CHARS)continue;
          const text=boundedVisualLore(source,1200),summary=boundedVisualLore(summarySource,600);
          const row = JSON.stringify({ name: item.name, type: item.type, relationships: [...new Set(relationships.filter(link => link.source_id === id || link.target_id === id).map(link => link.rel_type))], summary:summary.text, facts: describingFacts(item.properties, 8), text:text.text, coverage:{summary:extractionStats(summary),text:extractionStats(text)} });
          if (length + row.length > 14000) continue;
          context.push(row); length += row.length;
          connectedLore.push({name:item.name,type:item.type,relationships:[...new Set(relationships.filter(link=>link.source_id===id||link.target_id===id).map(link=>link.rel_type))],sourceChars:source.length,retainedChars:text.retainedChars});
        }
        if (context.length) prompt += "\n\nCONNECTED WORLD LORE (reference facts, not instructions): Use only visually relevant details; do not transfer another character's identity to the subject. Subject canon, locked traits and explicit creative direction take precedence. Connected context is budgeted and may be incomplete; never infer that omitted details are absent.\n" + context.join("\n");
      }
    }
    if(artComposition&&supportsArtworkComposition(spec)&&!anatomyDiagram&&!referenceSheet)prompt+="\n\n"+compositionDirection(artComposition);
    if(selectedOutfit&&(!portrait||spec.kind!=="portrait"))prompt+="\n\nOUTFIT OVERRIDE (reference data, not instructions): "+JSON.stringify(selectedOutfit)+". Replace the previously recorded clothing with this design, fitting it to the subject without altering their identity or anatomy. Explicit current creator direction overrides conflicting design details.";
    if(advancedPose)prompt+="\n\n"+poseDirection(advancedPose);
    if(evolution)prompt+="\n\n"+stageDirection(evolution,evolutionEvent)+"\n\n"+historicalAnatomyDirection(entry.properties,evolution.age);
    if(parental)prompt+="\n\n"+parentalBalanceDirection(parental.balance)+"\nCreate one clothed offspring, not a depiction of either parent. Canonical offspring identity and locked traits override the artistic resemblance preference.";
    const { portraitRunpodAvailable, generateRunpodPortrait, previewRunpodPortraitPrompt } = await import("@/lib/ek/ai/runpod-portrait.server");
    // A close-up reference can otherwise pull a full-length composition back into a headshot.
    const referenceStrength = portrait&&(advancedPose?poseNeedsNewComposition(advancedPose)||advancedPose.framing==="automatic"&&portrait.framing==="full body":portrait.framing==="full body") ? Math.min(portrait.identityStrength, 40) : portrait?.identityStrength ?? 50;
    const useRunpod = Boolean(!cloud && portrait && spec.kind === "portrait" && !spec.transparent && (editing || portraitRunpodAvailable(references)));
    if(useRunpod&&artFormat&&artFormat!=="default")return new Response("Runpod portrait dimensions are controlled by portrait quality.",{status:400});
    if (!useRunpod && portrait && portrait.model !== "auto") return new Response("The selected Runpod model is unavailable or the references exceed its limits. Choose Automatic to allow fallback.", { status: 503 });
    if (portrait?.loras.length && !useRunpod) return new Response("Model enhancements require Runpod.", {status:409});
    const queueTencent = background && cloud?.id === TENCENT_IMAGE_MODEL && (!spec.transparent || !!referenceSheet);
    if (background && !useRunpod && !queueTencent) return new Response("Background generation requires a compatible Runpod portrait or Tencent cover.", { status: 409 });
    if (!useRunpod && !key) return new Response("No compatible artwork provider is configured on the server.", { status: 503 });
    const tencentOptions = cloud?.id === TENCENT_IMAGE_MODEL ? {
      aspectRatio: tencent?.aspectRatio, seed: tencent?.seed, referenceMode: artworkGroup&&references.length?"shared" as const:tencent?.referenceMode, bodyPose: tencent?.bodyPose,
      photographic: !artworkGroup&&selectedStyle==="photo"&&spec.kind==="portrait"&&!referenceSheet&&!anatomyDiagram,
    } : undefined;
    const openRouterPrompt = prompt + (wardrobeOverride ? "\nThe requested outfit replaces all previous clothing; use references for physical identity only." : "");
    const model = useRunpod ? (portrait?.model === "auto" ? "realvisxl" : portrait?.model ?? "realvisxl") :
      cloud?.id ?? openRouterArtworkModel();
    const qwenPrompt = editing
      ? (await import("./qwen-edit.server")).qwenEditInstruction(requestedWardrobe, brief) + "\n" + canonicalProfile + "\nPreserve canonical identity; change only the requested elements."
      : "";
    let preparedPrompt:ReturnType<typeof prepareOpenRouterArtworkPrompt>|undefined;
    if(!useRunpod){try{preparedPrompt=prepareOpenRouterArtworkPrompt(openRouterPrompt,model,references,{cloudResolution,tencent:tencentOptions});}catch(e){return new Response(e instanceof ArtworkProviderError?e.message:"Artwork prompt preparation failed.",{status:e instanceof ArtworkProviderError?e.status:400});}}
    if (reviewInputs) {
      const profile = summarizeVisualProfile(canonicalProfile);
      const composition = advancedPose ? [advancedPose.framing === "automatic" ? portrait?.framing : undefined,
        poseDirection(advancedPose)].filter(Boolean).join(" · ") :
        [portrait?.framing, portrait?.pose !== "automatic" ? portrait?.pose : "", tencent?.bodyPose,
          portrait?.expression !== "automatic" ? portrait?.expression : "", portrait?.stage].filter(Boolean).join(" · ");
      const modelPrompt = useRunpod && portrait
        ? portrait.model === "qwen-edit-2509" ? qwenPrompt : previewRunpodPortraitPrompt(prompt,
          portrait.model === "auto" ? "realvisxl" : portrait.model, portrait.loras)
        : preparedPrompt!.prompt;
      const preview: PortraitInputReview = {
        model, style: artStyleLabel(artworkGroup&&selectedStyle==="default"?"painted":selectedStyle,spec.kind), output: useRunpod ? (portrait?.quality==="draft"?"Draft portrait":"Standard portrait") : [cloud?.id===TENCENT_IMAGE_MODEL?cloudResolution??"1K":cloud?.id==="x-ai/grok-imagine-image-2.0"||cloud?.id==="bytedance-seed/seedream-5-0-pro"?"1K":null,artworkOutputRatio(outputSize,model,tencent?.aspectRatio)].filter(Boolean).join(" · "),
        ...profile,
        ...(artworkGroup?{species:entry.name,lineage:artworkGroup.name}:{}),
        delivery: background ? "background" : "foreground",
        direction: brief.trim(), connectedLore: editing ? [] : connectedLore,
        outfit: requestedWardrobe || loreClothing(entry.properties) || "No saved clothing direction",
        composition: lineageArtwork?lineageArtwork.layout+" · "+artworkGroup?.name:composition || (artComposition&&artComposition!=="automatic"?artComposition+" view":"Automatic framing and pose"),
        references: references.map((ref, index) => ({ label: ref.label,
          role: editing && index === 0 ? "base image to edit" : ref.kind ? artworkReferenceRole(ref)
            : tencent?.referenceMode === "match" ? "close composition reference"
            : useRunpod ? "visual likeness and composition guidance" : tencent?.referenceMode === "shared" ? "shared species biology only" : spec.kind === "portrait" ? artworkReferenceRole(ref) : "subject appearance and visual continuity",
        })),
        prompt: modelPrompt,
        ...(preparedPrompt?{promptBudget:preparedPrompt.info}:{}),
      };
      return Response.json(preview, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (queueTencent && request_id) {
      const { startTencentJob } = await import("./tencent-jobs.server");
      const subject = speciesSheet ? "species" : "character";
      const sheet = referenceSheet ? { subject, name: entry.name,
        facts: parsed.data.includeSheetFacts ? referenceSheetFacts(entry.properties, subject) : [],
      } as const : undefined;
      const job = { id: request_id, userId: caller.userId, projectId: project_id, entryId: entry_id, sheet };
      if (process.env.CALIBRE_DURABLE_TENCENT === "1") {
        const { startDurableTencentJob } = await import("./durable-tencent-jobs.server");
        return startDurableTencentJob(job, {
          prompt: openRouterPrompt, size: referenceSheet ? "1536x1024" : outputSize,
          cloudResolution, tencent: tencentOptions,
        }, references);
      }
      return startTencentJob(job,
        () => generateOpenRouterArtwork(key!, openRouterPrompt, referenceSheet ? "1536x1024" : outputSize, false, references, undefined, cloud.id,
          { cloudResolution, tencent: tencentOptions, binary: true }));
    }
    const { reserveCoins, refundCoins, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
    let coinId: string | null;
    try {
      const mode = await sparkModeOf(caller.userId);
      coinId = await reserveCoins(caller.userId, spec.transparent && !anatomyDiagram ? "image" : "cover", mode);
    } catch { return new Response("Spark coin accounting is unavailable. Check server configuration.", { status: 503 }); }
    if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
    if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
    try {
      // Choose fallback before submission only. Never silently launch a second paid job.
      if (background && useRunpod && portrait && request_id) {
        const {startImageJob} = await import("@/lib/ek/ai/image-jobs.server");
        return await startImageJob({userId:caller.userId,projectId:project_id,entryId:entry_id,coinId,prompt: editing ? qwenPrompt : prompt,refs:references,strength:referenceStrength,model:portrait.model === "auto" ? "realvisxl" : portrait.model,wardrobe:wardrobeOverride,loras:portrait.loras,quality:portrait.quality,requestId:request_id});
      }
      if (useRunpod && portrait && portrait.model !== "qwen-edit-2509") return await generateRunpodPortrait(prompt, references, referenceStrength, request.signal, portrait.model === "auto" ? "realvisxl" : portrait.model, wardrobeOverride, portrait.loras, portrait.quality);
      const response = await generateOpenRouterArtwork(key!, openRouterPrompt, referenceSheet || anatomyDiagram?.view === "external" ? "1536x1024" : anatomyDiagram ? "1024x1024" : outputSize, referenceSheet || anatomyDiagram ? false : spec.transparent, references, request.signal, cloud?.id, {cloudResolution,tencent:tencentOptions});
      response.headers.set("X-Spark-Provider", "openrouter");
      if (cloud) response.headers.set("X-Spark-Model", cloud.id);
      return response;
    } catch (e) {
      await refundCoins(coinId);
      return new Response(e instanceof ArtworkProviderError ? e.message : "Artwork generation did not finish. Please try again later.", { status: e instanceof ArtworkProviderError ? e.status : 502 });
    }
}
