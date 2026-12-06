import { PortraitInputReview } from "./PortraitInputReview";
import type { PortraitInputReview as Review } from "@/lib/ek/portrait-input-review";
import { imageActivityStatus, isActiveImageJob, sparkActivityImagesKey } from "@/lib/ek/spark-activity";
import { useSparkPreferences } from "./useSparkPreferences";
import { sparkPreferenceKey } from "@/lib/ek/spark-preferences";
import { VisualPoseGuide } from "./VisualPoseGuide";
import { guideIdentityLimit,type VisualGuide } from "@/lib/ek/visual-guide";
import { PoseStudio } from "./PoseStudio";
import { emptyPose,hasPosePlan,type PosePlan } from "@/lib/ek/pose-studio";
import { TencentResolutionPicker } from "@/components/ek/TencentResolutionPicker";
import { TENCENT_IMAGE_MODEL, type TencentResolution, type TencentAspectRatio, type TencentReferenceMode, type TencentFaceCrop } from "@/lib/ek/ai/cloud-artwork-models";
import { getCloudArtworkModel } from "@/lib/ek/ai/cloud-artwork-models";
import {artStyleLabel,artworkOutputSize,artworkOutputRatio,supportsArtworkComposition,ART_COMPOSITIONS,artworkDelivery,type ArtStyle,type ArtFormat,type ArtComposition} from "@/lib/ek/artwork-controls";
import { SparkCloudModelPicker, SparkAspectRatioPicker, SparkSelect, SparkArtStylePicker,SparkArtworkFormatPicker } from "./SparkGenerationControls";
import { portraitFamilies, modelsForFamily, getPortraitModel, type PortraitFamily, type PortraitModelId, type PortraitMode } from "@/lib/ek/ai/portrait-models";
import { portraitLoras, lorasForFamily, type PortraitLoraSelection, MAX_PORTRAIT_LORAS } from "@/lib/ek/ai/portrait-loras";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, ImageIcon, Loader2, Save } from "lucide-react";
import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Flame } from "@/components/ek/SparkIcon";
import { imageResponseError, streamImage } from "@/lib/ek/ai/stream-image";
import { artworkSpec, type EntryShape } from "@/lib/ek/archetypes";
import { deliverArtwork, usePreparedArtwork } from "@/lib/ek/artwork-download";
import { lifeStages,evolutionCaption,type LifeStage } from "@/lib/ek/character-evolution";
import { wardrobeLibrary,outfitDirectionForPortrait,wardrobeAssetKind } from "@/lib/ek/smart-wardrobe";
import { qk, loreIndexQuery, relationshipsQuery } from "@/lib/ek/api";
import { approvedParentFace, parentalCandidates, supportsParentalReferences } from "@/lib/ek/parental-references";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ArtworkReferences, PortraitRoleArtworkPicker } from "./ArtworkReferences";
import { galleryKey } from "@/lib/ek/lore-gallery";

/** Re-encode Spark's PNG as WebP, keeping transparency for creatures, plants, relics and emblems. */
async function toArtworkBlob(src: string, transparent: boolean): Promise<Blob> {
  const img = new Image(); img.src = src; await img.decode();
  const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext("2d"); if (!ctx) throw new Error("Image export is unavailable.");
  if (!transparent) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.drawImage(img, 0, 0);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not export the image."))), transparent ? "image/webp" : "image/jpeg", 0.92));
}

/** Stable reference — usePreparedArtwork re-runs when this changes. */
const asBlob = async (src: string) => (await fetch(src)).blob();

type ImageJob = { id: string; model: string; status: string; createdAt: string; error: string | null; imageUrl: string | null; authenticatedPreview?: boolean };
const IDEAS: Record<string, string> = {
  portrait: "Battle-worn, a scar across one brow, the house sigil on a cloak clasp…",
  creature: "Coiled on a hoard, wings half-folded, embers glowing between its scales…",
  botanical: "Night-blooming, petals glowing faintly blue, roots tangled around a bone…",
  relic: "Blade notched near the hilt, runes along the fuller glowing faintly…",
  divine: "Crowned in storm clouds, face hidden, lightning for hands…",
  architecture: "Seen at dusk from the river, lanterns lit along the walls…",
  landscape: "Morning fog in the valleys, snow on the far peaks…",
  culture: "Market day under striped awnings, children chasing goats…",
  scene: "The moment the gate falls, banners torn, smoke over the walls…",
  emblem: "An anvil within a ring of flame, rendered in bronze…",
  illustration: "Moody and mysterious, lit by a single lantern…",
};

/** Spark artwork tailored to what the entry is; the reviewed result becomes the entry's cover image. */
export function ArtworkCreator({ launchRequest = 0, launchJobId, historicalLaunch, queueOwner, projectId, entryId, entry, onBeforeGenerate, onSaved, initialBrief="", galleryCaption }: { initialBrief?:string; galleryCaption?:string; launchRequest?: number; launchJobId?: string; historicalLaunch?:{stageId:string;sequence:number}; queueOwner?: string | null;
  projectId: string; entryId: string; entry: EntryShape; onBeforeGenerate: () => Promise<void>; onSaved: (path: string) => void;
}) {
  const qc = useQueryClient();
  const spec = artworkSpec(entry);
  const [open, setOpen] = useState(false);
  const [requestedJobId,setRequestedJobId]=useState<string>();
  const autoPreview=useRef<string | undefined>(undefined);
  useEffect(()=>{
    if(launchRequest>0){setRequestedJobId(launchJobId);autoPreview.current=undefined;setOpen(true);}
  },[launchRequest,launchJobId]);
  const [brief, setBrief] = useState(initialBrief.slice(0,2000));
  const preferences=useSparkPreferences(sparkPreferenceKey(projectId,spec.kind));
  const {model:cloudModel,resolution:tencentResolution,ratio:tencentAspectRatio}=preferences.value;
  const artStyle:ArtStyle=preferences.value.artStyle??(preferences.value.photo?"photo":"default");
  const photo=artStyle==="photo";
  const artFormat=preferences.value.artFormat??"default";
  const artComposition=preferences.value.artComposition??"automatic";
  const setArtStyle=(artStyle:ArtStyle)=>preferences.update({artStyle,photo:artStyle==="photo"});
  const setArtFormat=(artFormat:ArtFormat)=>preferences.update({artFormat});
  const setCloudModel=(model:string)=>preferences.update({model});
  const setTencentResolution=(resolution:TencentResolution)=>preferences.update({resolution});
  const setTencentAspectRatio=(ratio:TencentAspectRatio|"")=>preferences.update({ratio});
  const cloud = spec.transparent ? undefined : getCloudArtworkModel(cloudModel);
  const [styleReference, setStyleReference] = useState("");
  const [poseReference, setPoseReference] = useState("");
  const [cloudReferencePaths, setCloudReferencePaths] = useState<string[] | undefined>(undefined);
  const [cloudUseReferences, setCloudUseReferences] = useState(true);
  const [legacyUseReferences,setLegacyUseReferences]=useState(true);
  const [referenceMode, setReferenceMode] = useState<TencentReferenceMode>();
  const [familyResemblance,setFamilyResemblance]=useState(false);
  const [parentA,setParentA]=useState(""); const [parentB,setParentB]=useState("");
  const [parentBalance,setParentBalance]=useState(50);
  const [tencentSeed, setTencentSeed] = useState("");
  const [tencentBodyPose, setTencentBodyPose] = useState("");
  const [faceCrop, setFaceCrop] = useState<TencentFaceCrop>();
  const tencent = cloud?.id === TENCENT_IMAGE_MODEL;
  const isIndividual = ["character", "ruler"].includes(entry.type);
  const parentalSupported=isIndividual&&spec.kind==="portrait"&&supportsParentalReferences(cloud?.id);
  const parental=familyResemblance&&parentalSupported&&cloudUseReferences;
  const familyLore=useQuery({...loreIndexQuery(projectId),enabled:open&&isIndividual&&spec.kind==="portrait"});
  const [outfitId,setOutfitId]=useState("");
  const [evolutionId,setEvolutionId]=useState("");
  const [draftStage,setDraftStage]=useState<Pick<LifeStage,"id"|"name"|"age">>();
  const evolutionStages=lifeStages(entry.properties);
  const evolution=evolutionStages.find(s=>s.id===evolutionId);
  const evolutionError=evolutionId&&(!evolution||!cloud||parental)? "Life stages require a saved stage and cloud model, without family resemblance.":"";
  useEffect(()=>{setEvolutionId("");setDraftStage(undefined);setDraft(undefined);},[entryId]);
  const historicalHandled=useRef<number|undefined>(undefined);
  useEffect(()=>{if(!historicalLaunch||historicalHandled.current===historicalLaunch.sequence)return;historicalHandled.current=historicalLaunch.sequence;if(!lifeStages(entry.properties).some(s=>s.id===historicalLaunch.stageId))return;setEvolutionId(historicalLaunch.stageId);setRequestedJobId(undefined);setFamilyResemblance(false);setReferenceMode("identity");setFaceCrop(undefined);setCloudReferencePaths(undefined);if(!cloud)setCloudModel(TENCENT_IMAGE_MODEL);setOpen(true);},[historicalLaunch]);
  const outfits=wardrobeLibrary(familyLore.data??[],projectId).filter(e=>wardrobeAssetKind(e.properties)==="outfit");
  const selectedOutfit=outfits.find(e=>e.id===outfitId);
  let outfitText="",outfitError="";
  if(outfitId){try{if(!selectedOutfit)throw new Error("Selected outfit unavailable.");outfitText=outfitDirectionForPortrait(selectedOutfit,projectId);}catch(e){outfitError=(e as Error).message;}}
  useEffect(()=>setOutfitId(""),[entryId]);
  const familyLinks=useQuery({...relationshipsQuery(projectId),enabled:open&&parentalSupported});
  const parents=parentalCandidates(projectId,entryId,familyLinks.data??[],familyLore.data??[]).sort((a,b)=>a.name.localeCompare(b.name));
  const readyParents=parents.filter(p=>approvedParentFace(projectId,p));
  const selectedA=readyParents.find(p=>p.id===parentA)??(readyParents.length===2?readyParents[0]:undefined);
  const selectedB=readyParents.find(p=>p.id===parentB)??(readyParents.length===2?readyParents[1]:undefined);
  const pairReady=!!selectedA&&!!selectedB&&selectedA.id!==selectedB.id&&!familyLore.isError&&!familyLinks.isError;
  useEffect(()=>{setFamilyResemblance(false);setParentA("");setParentB("");setParentBalance(50);},[entryId,cloudModel]);
  const canUseSharedTraits = ["species", "fauna"].includes(entry.type);
  const effectiveReferenceMode = referenceMode ?? (isIndividual ? "identity" : canUseSharedTraits ? "shared" : "match");
  const identityOnly = tencent && effectiveReferenceMode === "identity";
  const portraitReviewAvailable = isIndividual && spec.kind === "portrait" && !spec.transparent;
  const canAssignReferenceRoles = portraitReviewAvailable && !!cloud && cloud.maxReferences >= 2 && !parental
    && (!tencent || !cloudUseReferences || effectiveReferenceMode !== "match");
  const activeStyleReference = canAssignReferenceRoles ? styleReference : "";
  const activePoseReference = canAssignReferenceRoles ? poseReference : "";
  const rolePaths = [activeStyleReference, activePoseReference].filter(Boolean);
  useEffect(() => { setStyleReference(""); setPoseReference(""); }, [entryId, cloudModel]);
  useEffect(() => {
    setCloudReferencePaths(undefined);
    setFaceCrop(undefined);
  }, [entryId, cloudModel, effectiveReferenceMode]);
  const [background, setBackground] = useState(true);
  const [preset, setPreset] = useState("studio");
  const [family,setFamily] = useState<PortraitFamily>("sdxl");
  const [mode,setMode] = useState<PortraitMode>("reference");
  const [referencePaths,setReferencePaths] = useState<string[] | undefined>(undefined);
  useEffect(() => setReferencePaths(undefined), [entryId, family]);
  const [portraitModel, setPortraitModel] = useState<PortraitModelId>("auto");
  const [showMature,setShowMature] = useState(false);
  const capabilities = getPortraitModel(portraitModel);
  const [loras, setLoras] = useState<PortraitLoraSelection[]>([]);
  const [wardrobe, setWardrobe] = useState("");
  const [quality,setQuality] = useState<"draft"|"standard">("draft");
  const [framing, setFraming] = useState("head and shoulders");
  const [pose, setPose] = useState("automatic");
  const [expression, setExpression] = useState("automatic");
  const [stage, setStage] = useState("");
  const [posePlan,setPosePlan]=useState<PosePlan>(emptyPose);
  const [visualGuide,setVisualGuide]=useState<VisualGuide>();
  const guideSupported=!!cloud&&cloud.maxReferences>=2&&!parental&&(!tencent||!cloudUseReferences||effectiveReferenceMode!=="match");
  const guideError=visualGuide&&!guideSupported?"Remove the visual guide or select a compatible cloud model without family resemblance or close variation.":"";
  useEffect(()=>setVisualGuide(undefined),[entryId]);
  const poseActive=isIndividual&&spec.kind==="portrait"&&hasPosePlan(posePlan);
  const poseError=poseActive&&!cloud&&photo&&family==="qwen"?"Pose Studio is for new portraits. Choose another engine or reset the pose to use Qwen edit.":poseActive&&tencent&&cloudUseReferences&&!parental&&effectiveReferenceMode==="match"?"Select Tencent identity references rather than close variation for a new pose.":"";
  useEffect(()=>setPosePlan(emptyPose()),[entryId]);
  const poseGuideAttached = !!visualGuide || !!activePoseReference;
  const {queueSupported,queued:queueArtwork}=artworkDelivery({transparent:spec.transparent,cloudModel:cloud?.id,photoPortrait:photo&&spec.kind==="portrait",portraitAvailable:true,hasSpecialReference:!!(parental||evolution||poseGuideAttached),background});
  const canQueueTencent=tencent&&queueSupported;
  const runpodPortrait=!cloud&&photo&&spec.kind==="portrait"&&!spec.transparent;
  const effectiveFormat=runpodPortrait||tencent?"default":artFormat;
  const outputSize=artworkOutputSize(spec,effectiveFormat);
  const outputRatio=artworkOutputRatio(outputSize,cloud?.id??"",tencent?tencentAspectRatio:undefined);
  const deliveryText=queueArtwork?"Background generation · you can close this window.":queueSupported?"Foreground generation · keep this window open.":"Foreground only with these settings · keep this window open.";
  const queuedArtworkLabel = spec.kind === "portrait" ? "portrait" : "cover";
  const [identityStrength, setIdentityStrength] = useState(50);
  const [frame, setFrame] = useState<string>();
  const [draft, setDraft] = useState<string>();
  const [gen, setGen] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [inputReview, setInputReview] = useState<{ result: Review; settings: string }>();
  const [reviewError, setReviewError] = useState("");
  useEffect(() => { setInputReview(undefined); setReviewError(""); }, [entryId]);
  const prepared = usePreparedArtwork(open ? draft : undefined, asBlob);
  useEffect(() => () => { if (draft) URL.revokeObjectURL(draft); }, [draft]);

  const queueKey = ["spark-image-jobs", projectId, entryId];
  const jobQueryKey = [...queueKey, queueOwner ?? null, requestedJobId ?? "recent"];
  const queue = useQuery({
    queryKey: jobQueryKey, enabled: open && !spec.transparent && queueOwner !== null,
    refetchInterval: query => query.state.data?.jobs?.some(j=>isActiveImageJob(j.status)) ? 8000 : false, staleTime:15000, refetchOnWindowFocus: true,
    queryFn: async (): Promise<{jobs:ImageJob[];qwenReady?:boolean;library?:{id:string;strength:number}[]}> => {
      const { data } = await supabase.auth.getSession();
      if (!data.session || (queueOwner && data.session.user.id !== queueOwner)) throw new Error("Sign in again.");
      const response = await fetch("/api/generate-artwork?" + new URLSearchParams({project_id:projectId,entry_id:entryId,...(requestedJobId?{job_id:requestedJobId}:{})}), {headers:{Authorization:"Bearer " + data.session.access_token},cache:"no-store"});
      if (!response.ok) throw new Error("Queue could not be loaded.");
      return await response.json();
    },
  });
  const viewJob = useCallback(async (job: ImageJob) => {
    if (!job.imageUrl) return;
    autoPreview.current = requestedJobId;
    setBusy(true); setError(""); setDraftStage(undefined);
    try {
      const options = { cache: "no-store" as const, headers: new Headers() };
      const { data } = await supabase.auth.getSession();
      if (!data.session || (queueOwner !== undefined && data.session.user.id !== queueOwner)) throw new Error("Sign in again to open this preview.");
      if (job.authenticatedPreview) {
        if (!job.imageUrl.startsWith("/api/generate-artwork?")) throw new Error("Sign in again to open this preview.");
        options.headers.set("Authorization", "Bearer " + data.session.access_token);
      }
      if (!job.authenticatedPreview && new URL(job.imageUrl).protocol !== "https:") throw new Error("Invalid private artwork link.");
      const response = await fetch(job.imageUrl, options);
      if (!response.ok) throw new Error("Preview expired. Refresh the queue and try again.");
      const source = URL.createObjectURL(await response.blob());
      try { setDraft(URL.createObjectURL(await toArtworkBlob(source, spec.transparent))); }
      finally { URL.revokeObjectURL(source); }
      setFrame(undefined);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  },[requestedJobId,spec.transparent,queueOwner]);
  const selectedJob=queue.data?.jobs.find(job=>job.id===requestedJobId);
  useEffect(()=>{
    if(!open||!queueOwner||!requestedJobId||autoPreview.current===requestedJobId||busy||gen||reviewing||draft||queue.isFetching||!queue.isSuccess)return;
    if(selectedJob?.status==="completed"&&selectedJob.imageUrl){autoPreview.current=requestedJobId;void viewJob(selectedJob);}
  },[open,queueOwner,requestedJobId,selectedJob,busy,gen,reviewing,draft,queue.isFetching,queue.isSuccess,viewJob]);
  function artworkPayload() {
    const seed = tencentSeed ? Number(tencentSeed) : undefined;
    if (tencent && seed !== undefined && (!Number.isInteger(seed) || seed < 1 || seed > 4294967295)) {
      throw new Error("Enter a whole-number seed between 1 and 4294967295, or leave it blank.");
    }
    const tencentSettings = tencent ? {
      cloudResolution: tencentResolution,
      tencent: {
        aspectRatio: tencentAspectRatio || undefined,
        seed,
        referenceMode: cloudUseReferences && !parental ? (evolution ? "identity" : effectiveReferenceMode) : undefined,
        bodyPose: poseActive||poseGuideAttached?undefined:tencentBodyPose.trim() || undefined,
        faceCrop: identityOnly && cloudUseReferences && !parental ? faceCrop : undefined,
      },
    } : {};
    return {
      project_id: projectId,
      entry_id: entryId,
      brief,
      artStyle,
      artFormat:effectiveFormat,
      artComposition:supportsArtworkComposition(spec)?artComposition:undefined,
      useSavedReferences:!cloud&&!runpodPortrait?legacyUseReferences:undefined,
      visualGuide,
      posePlan: poseActive ? posePlan : undefined,
      evolutionStageId: evolution?.id,
      outfitId: isIndividual && spec.kind === "portrait" && outfitId ? outfitId : undefined,
      ...(cloud ? {
        cloudModel: cloud.id,
        ...tencentSettings,
        styleReferencePath: activeStyleReference || undefined,
        poseReferencePath: activePoseReference || undefined,
        cloudReferencePaths: parental ? undefined : cloudUseReferences ? cloudReferencePaths : [],
        parental: parental && selectedA && selectedB ? { parentIds: [selectedA.id, selectedB.id], balance: parentBalance } : undefined,
      } : {}),
      ...(spec.kind === "portrait" && photo ? {
        portrait: {
          preset, framing, pose, expression, stage, identityStrength, wardrobe, quality,
          model: cloud ? "auto" : portraitModel,
          loras: cloud ? [] : loras,
          mode: cloud ? (cloudUseReferences ? "reference" : "generate") : mode,
          referencePaths: !cloud && mode !== "generate" ? referencePaths : undefined,
        },
      } : {}),
    };
  }

  async function prepareArtworkRequest() {
    if (runpodPortrait && mode !== "generate" && referencePaths?.length === 0) throw new Error("Choose at least one reference image or use lore-only generation.");
    if(guideError)throw new Error(guideError);
    if(poseError)throw new Error(poseError);
    if(evolutionError)throw new Error(evolutionError);
    if(outfitId&&outfitError)throw new Error(outfitError);
    if (runpodPortrait && loras.some(l=>!queue.data?.library?.some(x=>x.id===l.id))) { setLoras([]); throw new Error("The enhancement library changed. Please select enhancements again."); }
    if(parental&&(!pairReady||!selectedA||!selectedB))throw new Error("Select two linked parents with approved primary face images.");
    if (cloud && !parental && cloudUseReferences && cloudReferencePaths?.length === 0 && !activeStyleReference && !poseGuideAttached) throw new Error("Select a reference or turn off reference images.");
    const payload = artworkPayload();
    await onBeforeGenerate();
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error("Please sign in again.");
    return { payload, session: data.session };
  }

  function reviewSettings() {
    try { return JSON.stringify([artworkPayload(), queueArtwork, entry]); }
    catch { return ""; }
  }

  async function reviewInputs() {
    setReviewing(true); setReviewError("");
    const settings = reviewSettings();
    try {
      const { payload, session } = await prepareArtworkRequest();
      const response = await fetch("/api/generate-artwork", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({ ...payload, reviewInputs: true, ...(queueArtwork ? { background: true, request_id: crypto.randomUUID() } : {}) }),
      });
      if (!response.ok) throw new Error(await imageResponseError(response));
      setInputReview({ result: await response.json() as Review, settings });
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : "Spark could not review these inputs.");
    } finally {
      setReviewing(false);
    }
  }

  function changeRoleReference(role: "style" | "pose", path: string) {
    if (role === "style") setStyleReference(path);
    else {
      setPoseReference(path);
      if (path) setVisualGuide(undefined);
    }
    setFaceCrop(undefined);
    if (!cloud) return;
    const hasPose = role === "pose" ? !!path : poseGuideAttached;
    const hasStyle = role === "style" ? !!path : !!activeStyleReference;
    const limit = guideIdentityLimit(cloud.maxReferences, identityOnly, hasPose, hasStyle);
    setCloudReferencePaths((paths) => paths?.filter((reference) => reference !== path).slice(0, limit));
  }

  async function generate() {
    autoPreview.current=requestedJobId;
    setGen(true); setError(""); setFrame(undefined); setDraft(undefined); setDraftStage(undefined);
    try {
      const { payload, session } = await prepareArtworkRequest();
      if (queueArtwork) {
        const requestId = crypto.randomUUID();
        try {
          const response = await fetch("/api/generate-artwork", {method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer " + session.access_token},body:JSON.stringify({...payload,background:true,request_id:requestId})});
          if (!response.ok) { const msg = await response.text(); setError(msg); return; }
          toast.success(spec.kind === "portrait" ? "Portrait queued" : "Cover queued", {
            description: "You can close this window or lock your phone.",
          });
        } catch { setError("Connection interrupted. Check your queue before submitting again; the job may already be running."); }
        finally {
          void qc.invalidateQueries({ queryKey: queueKey });
          void qc.invalidateQueries({ queryKey: sparkActivityImagesKey(session.user.id, projectId) });
        }
        return;
      }
      let final: string | undefined;
      await streamImage("/api/generate-artwork", payload, (img, isFinal) => { setFrame(img); if (isFinal) final = img; }, undefined, { Authorization: `Bearer ${session.access_token}` });
      if (!final) throw new Error("Spark did not finish this artwork.");
      setDraft(URL.createObjectURL(await toArtworkBlob(final, spec.transparent))); setDraftStage(evolution?{id:evolution.id,name:evolution.name,age:evolution.age}:undefined); setFrame(undefined);
    } catch (e) { setError((e as Error).message); setFrame(undefined); } finally { setGen(false); }
  }
  async function save() {
    if (!draft) return; setBusy(true); let up: string | undefined;
    try {
      const blob = await (await fetch(draft)).blob();
      const extension = spec.transparent ? "webp" : "jpg";
      up = galleryCaption ? `${projectId}/gallery/${entryId}/instrument-${crypto.randomUUID()}.${extension}` : draftStage ? `${projectId}/gallery/${entryId}/evolution-${draftStage.id}-${crypto.randomUUID()}.jpg` : `${projectId}/covers/${entryId}-${crypto.randomUUID()}.${extension}`;
      const { error: upErr } = await supabase.storage.from("project-files").upload(up, blob, { contentType: spec.transparent ? "image/webp" : "image/jpeg" });
      if (upErr) throw upErr;
      if(galleryCaption){const {error:dbErr}=await supabase.from("lore_gallery_images").insert({project_id:projectId,lore_entry_id:entryId,storage_path:up,caption:galleryCaption.slice(0,160)});if(dbErr)throw dbErr;}else if(draftStage){const {error:dbErr}=await supabase.from("lore_gallery_images").insert({project_id:projectId,lore_entry_id:entryId,storage_path:up,caption:evolutionCaption(draftStage)});if(dbErr)throw dbErr;}else{
      const { error: dbErr } = await supabase.from("lore_entries").update({ cover_path: up }).eq("id", entryId).eq("project_id", projectId).select("id").single();
      if (dbErr) throw dbErr;
      onSaved(up); }
      qc.invalidateQueries({ queryKey: galleryKey(entryId) });
      qc.invalidateQueries({ queryKey: qk.entry(entryId) }); qc.invalidateQueries({ queryKey: qk.lore(projectId) });
      toast.success(galleryCaption?"Artwork saved to gallery":draftStage?"Life-stage portrait saved to gallery":`${spec.label} saved as the cover`); setOpen(false); setDraft(undefined);
    } catch (e) { if (up) await supabase.storage.from("project-files").remove([up]); setError((e as Error).message); } finally { setBusy(false); }
  }
  async function download() {
    if (!prepared?.value) return;
    try { await deliverArtwork(prepared.value, `${entry.name.replace(/[^a-z0-9-]/gi, "-")}-${spec.kind}.${spec.transparent ? "webp" : "jpg"}`); } catch (e) { setError((e as Error).message); }
  }
  const preview = frame ?? draft;
  const [w,h]=(outputRatio.includes(":")?outputRatio.split(":"):outputSize.split("x")).map(Number);
  const artLabel=spec.kind==="scene"?"Historical artwork":spec.label;
  return <>
    <SparkButton actions={[spec.transparent ? "image" : "cover"]} variant="spark" size="sm" onClick={() => { setRequestedJobId(undefined);setError(""); setOpen(true); }}><Flame className="h-4 w-4" />{artLabel}</SparkButton>
    <Dialog open={open} onOpenChange={(v) => { if (!gen && !busy && !reviewing) {setOpen(v);if(!v)setRequestedJobId(undefined);} }}>
      <DialogContent className="max-h-[94dvh] w-[calc(100%-1rem)] max-w-3xl overflow-auto p-3 sm:p-6">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{artLabel} with Spark</DialogTitle>
          <DialogDescription>{entry.name} · {spec.kind==="portrait"?"Individual portrait faithful to recorded identity and clothing.":spec.description} {spec.transparent ? "Transparent background." : ""}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 md:gap-6 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className={cn("relative grid min-h-24 place-items-center overflow-hidden rounded-md border md:min-h-72",preview?"max-h-[36dvh] md:max-h-none":"h-24 md:h-auto", spec.transparent && "heraldry-preview")} style={preview?{ aspectRatio: `${w} / ${h}` }:undefined}>
            {preview ? <img src={preview} alt={`${spec.label} preview`} className={cn("max-h-[28rem] h-full w-full object-contain transition-[filter]", frame ? "blur-2xl" : "blur-0")} /> : <ImageIcon className="h-8 w-8 text-muted-foreground md:h-14 md:w-14" />}
            {gen && <span role="status" className="absolute bottom-4 flex items-center gap-2 rounded bg-background px-3 py-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Spark is painting…</span>}
          </div>
          <div className="min-w-0 space-y-3 md:space-y-4">
            {!spec.transparent && (queue.data?.jobs?.length||queue.isError||requestedJobId||queueArtwork) ? <details className="space-y-2 rounded-md border p-3" open={requestedJobId||queue.data?.jobs?.some(j=>isActiveImageJob(j.status))?true:undefined}><summary className="cursor-pointer text-sm font-medium">Generation queue · {queue.data?.jobs?.length??0} jobs</summary>
              <div className="flex items-center justify-between"><strong className="text-sm">Generation queue</strong><Button variant="ghost" size="sm" onClick={() => void queue.refetch()} disabled={queue.isFetching}>Refresh</Button></div>
              <p className="text-xs text-muted-foreground">Background jobs continue after you leave. Find finished artwork here or in Spark activity.</p>
              {queue.isError && <p className="text-xs text-destructive">Queue unavailable. Refresh to try again.</p>}
              {!queue.isError && !queue.data?.jobs?.length && <p className="text-xs text-muted-foreground">{queue.isPending ? "Loading…" : "No background jobs yet."}</p>}
              {requestedJobId&&queue.isSuccess&&!selectedJob&&<p role="status" className="text-xs text-muted-foreground">The selected job is no longer available. Refresh or return to Activity.</p>}
              <div className="max-h-56 space-y-2 overflow-y-auto">{[...(queue.data?.jobs??[])].sort((a,b)=>Number(b.id===requestedJobId)-Number(a.id===requestedJobId)).map(job => <div key={job.id} className={cn("rounded border p-2 text-xs",job.id===requestedJobId&&"border-primary")}>
                {job.id===requestedJobId&&<p className="mb-1 font-medium text-primary">Selected from Spark Activity</p>}
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="break-all">{getCloudArtworkModel(job.model)?.label??getPortraitModel(job.model)?.label??job.model} · {imageActivityStatus(job.status)}</span>
                  {job.status === "completed" && <Button size="sm" variant="outline" disabled={busy || gen || !job.imageUrl} onClick={() => void viewJob(job)}>View</Button>}</div>
                <p className="text-muted-foreground">{new Date(job.createdAt).toLocaleString()}</p>{job.error && job.status !== "completed" && <p className="text-muted-foreground">{job.error}</p>}
                {job.status==="completed"&&!job.imageUrl&&<p className="text-muted-foreground">Preview unavailable. Refresh the queue.</p>}
              </div>)}</div>
            </details>:null}
            <fieldset disabled={gen||busy||reviewing} className="space-y-3 rounded-md border p-3">
              <SparkArtStylePicker kind={spec.kind} value={artStyle} onChange={setArtStyle}/>
              {artStyle==="custom"&&<p className="text-xs text-muted-foreground">Describe the medium in Extra direction. Spark will not impose an artwork-type style.</p>}
              {supportsArtworkComposition(spec)&&<SparkSelect label="Composition" value={artComposition} onChange={v=>preferences.update({artComposition:v as ArtComposition})} hint="Prompt guidance for the view; canonical subject details remain unchanged.">{ART_COMPOSITIONS.map(c=><option key={c} value={c}>{c==="automatic"?"Automatic":c[0].toUpperCase()+c.slice(1)+" view"}</option>)}</SparkSelect>}
              {spec.transparent&&<p className="text-xs text-muted-foreground">Transparent asset · compatible automatic engine. The complete isolated subject remains visible.</p>}
            </fieldset>
            {!spec.transparent && <fieldset disabled={gen || busy || reviewing} className="space-y-2 rounded-md border p-3">
              <SparkCloudModelPicker value={cloudModel} onChange={setCloudModel} disabled={gen || busy} delivery={deliveryText} legacyLabel={runpodPortrait?"Runpod / automatic portrait":"Automatic artwork engine"}/>
              {!tencent&&!runpodPortrait&&<SparkArtworkFormatPicker value={artFormat} onChange={setArtFormat}/>}
              {cloud && <>
                {tencent && <>
                  {canQueueTencent && <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={background} onChange={(event) => setBackground(event.target.checked)} /> Generate in background
                  </label>}
                  <div className="grid gap-3 sm:grid-cols-2"><TencentResolutionPicker value={tencentResolution} onChange={setTencentResolution} disabled={gen || busy} /><SparkAspectRatioPicker value={tencentAspectRatio} onChange={setTencentAspectRatio} disabled={gen || busy} /></div>
                  <details className="space-y-2 rounded border p-3">
                    <summary className="cursor-pointer text-sm font-medium">Advanced output settings</summary>
                    <label className="block text-sm">Seed (optional)
                      <input className="mt-1 w-full rounded border bg-background p-2" inputMode="numeric" maxLength={10}
                        value={tencentSeed} disabled={gen || busy} onChange={event => setTencentSeed(event.target.value)} placeholder="Random" />
                    </label>
                  </details>
                  {isIndividual && !poseActive && !visualGuide && <label className="block text-sm">Body pose (optional)
                    <Textarea className="mt-1" rows={2} maxLength={320} disabled={gen || busy} value={tencentBodyPose}
                      onChange={event => setTencentBodyPose(event.target.value)} placeholder="Standing side-on, arms relaxed, looking back at the camera" />
                  </label>}
                </>}

                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={cloudUseReferences} disabled={gen || busy} onChange={event => setCloudUseReferences(event.target.checked)} /> Use saved references
                </label>
                {cloudUseReferences&&parentalSupported&&<div className="space-y-2 rounded border p-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={familyResemblance} disabled={gen||busy} onChange={e=>setFamilyResemblance(e.target.checked)}/> Family resemblance (biological parents)</label>{parental&&<><p className="text-xs text-muted-foreground">Creates one unique offspring using both approved parental faces. Your character’s own pinned face and locked traits take priority. No parent images are copied into the gallery.</p>{familyLore.isPending||familyLinks.isPending?<p className="text-xs">Loading family links…</p>:familyLore.isError||familyLinks.isError?<p role="alert" className="text-xs text-destructive">Could not load family links.</p>:<>{parents.length<2&&<p className="text-xs text-muted-foreground">Link two biological parents in Family lineage first.</p>}{parents.filter(p=>!approvedParentFace(projectId,p)).map(p=><p key={p.id} className="text-xs text-muted-foreground">{p.name}: pin a primary face in the identity sheet.</p>)}<label className="block text-xs">Parent A<select className="mt-1 w-full rounded border bg-background p-2" value={selectedA?.id??""} onChange={e=>setParentA(e.target.value)}><option value="">Choose parent</option>{readyParents.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label className="block text-xs">Parent B<select className="mt-1 w-full rounded border bg-background p-2" value={selectedB?.id??""} onChange={e=>setParentB(e.target.value)}><option value="">Choose parent</option>{readyParents.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label className="block text-xs">Resemblance preference · {parentBalance===50?"Balanced":parentBalance<50?"More like parent A":"More like parent B"}<input type="range" aria-label="Parental resemblance preference" min={0} max={100} step={10} value={parentBalance} onChange={e=>setParentBalance(Number(e.target.value))} className="w-full"/></label><p className="text-xs text-muted-foreground">Artistic prompt preference, not a precise genetic percentage or model weight.</p></>}</>}</div>}
                {cloudUseReferences && !parental && <>
                  {tencent && (isIndividual || canUseSharedTraits) && <SparkSelect label="What should the reference preserve?" value={effectiveReferenceMode} disabled={gen || busy} onChange={value=>setReferenceMode(value as TencentReferenceMode)} hint={effectiveReferenceMode==="identity"?"Preserve identity and physical traits; request a new pose, outfit and setting.":effectiveReferenceMode==="shared"?"Preserve shared species traits, not an individual face.":"Keep the original composition unless your direction changes it."}>
                      {isIndividual && <option value="identity">Identity only · new shot</option>}
                      {canUseSharedTraits && <option value="shared">Shared traits only</option>}
                      <option value="match">Match the reference</option>
                    </SparkSelect>}
                  {identityOnly && <p className="text-xs text-muted-foreground">Use the first image for the face and an optional second for build or markings. Crop the primary face to reduce composition copying. Set the new pose in Body pose. This is prompt guidance, not a numeric provider weight.</p>}
                  <ArtworkReferences projectId={projectId} entryId={entryId} selection={cloudReferencePaths}
                    onSelection={paths => { setCloudReferencePaths(paths); setFaceCrop(undefined); }}
                    limit={guideIdentityLimit(cloud.maxReferences,identityOnly,poseGuideAttached,!!activeStyleReference)}
                    excludePaths={rolePaths} disabled={gen || busy || reviewing} crop={faceCrop}
                    onCrop={identityOnly ? (crop, paths) => { if (crop) setCloudReferencePaths(paths); setFaceCrop(crop); } : undefined} />
                </>}
                {canAssignReferenceRoles && open && <>
                  <PortraitRoleArtworkPicker projectId={projectId} entryId={entryId} role="style" value={activeStyleReference}
                    excludePath={activePoseReference} disabled={gen || busy || reviewing} onChange={(path) => changeRoleReference("style", path)} />
                  <PortraitRoleArtworkPicker projectId={projectId} entryId={entryId} role="pose" value={activePoseReference}
                    excludePath={activeStyleReference} disabled={gen || busy || reviewing} onChange={(path) => changeRoleReference("pose", path)} />
                </>}
              </>}
            </fieldset>}
            {spec.transparent&&<fieldset disabled={gen||busy||reviewing} className="space-y-2 rounded-md border p-3"><SparkArtworkFormatPicker value={artFormat} onChange={setArtFormat}/></fieldset>}
            {!cloud&&!runpodPortrait&&<fieldset disabled={gen||busy||reviewing} className="space-y-2 rounded-md border p-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={legacyUseReferences} onChange={e=>setLegacyUseReferences(e.target.checked)}/> Use saved references</label>{open&&legacyUseReferences&&<ArtworkReferences projectId={projectId} entryId={entryId}/>}</fieldset>}
            <div className="rounded-md border bg-muted/20 p-2 text-xs space-y-1"><p><strong>Applied style:</strong> {artStyleLabel(artStyle,spec.kind)}</p><p><strong>Output:</strong> {runpodPortrait?(quality==="draft"?"Draft · 640 × 960":"Standard · 832 × 1248"):tencent?tencentResolution+" · "+outputRatio:outputRatio+(cloud?.id==="x-ai/grok-imagine-image-2.0"||cloud?.id==="bytedance-seed/seedream-5-0-pro"?" · 1K":" · provider dimensions")}{spec.transparent?" · transparent":""}</p><p>{deliveryText}</p></div>
            <p className="text-xs text-muted-foreground">Spark uses the saved lore and selected artwork settings for {entry.name}. Style and composition are prompt guidance; native output settings depend on the engine.</p>
            {spec.kind === "portrait" && <fieldset disabled={gen || busy || reviewing} className="space-y-3 rounded-md border p-3">
              <p className="text-sm font-medium">Portrait-specific controls</p>
              {isIndividual&&<><PoseStudio projectId={projectId} value={posePlan} onChange={next=>{setPosePlan(next);if(hasPosePlan(next)&&tencent){setReferenceMode("identity");setFaceCrop(undefined);}}} disabled={gen||busy}/>{poseError&&<p role="alert" className="text-xs text-destructive">{poseError}</p>}<VisualPoseGuide projectId={projectId} value={visualGuide} supported={guideSupported} disabled={gen||busy} onChange={next=>{setVisualGuide(next);if(next)setPoseReference("");setFaceCrop(undefined);setCloudReferencePaths(undefined);if(next&&tencent)setReferenceMode("identity");}}/>{guideError&&<p role="alert" className="text-xs text-destructive">{guideError}</p>}</>}
              {isIndividual&&<div className="space-y-2 rounded border p-2"><Label htmlFor="evolution-stage">Life stage</Label><select id="evolution-stage" className="w-full rounded border bg-background p-2 text-sm" value={evolutionId} onChange={e=>{setEvolutionId(e.target.value);if(e.target.value){setFamilyResemblance(false);setReferenceMode("identity");setFaceCrop(undefined);setCloudReferencePaths(undefined);if(!cloud)setCloudModel(TENCENT_IMAGE_MODEL);}}}><option value="">Current canonical appearance</option>{evolutionStages.map(s=><option key={s.id} value={s.id}>{s.name} · age {s.age}</option>)}</select>{!evolutionStages.length&&<p className="text-xs text-muted-foreground">Add a saved stage in Character evolution.</p>}{evolution&&<p className="text-xs text-muted-foreground">Historical portrait only. Save the result to the stage gallery; current cover and identity remain unchanged.</p>}{evolutionError&&<p role="alert" className="text-xs text-destructive">{evolutionError}</p>}</div>}
              {isIndividual&&<div className="space-y-2 rounded border p-2"><Label htmlFor="portrait-outfit">Saved outfit design</Label><select id="portrait-outfit" className="w-full rounded border bg-background p-2 text-sm" value={outfitId} onChange={e=>setOutfitId(e.target.value)}><option value="">Use character’s current clothing</option>{outfits.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select>{familyLore.isError?<p className="text-xs text-destructive">Wardrobe library could not be loaded.</p>:!outfits.length&&!familyLore.isPending?<p className="text-xs text-muted-foreground">Save a reusable outfit in Smart wardrobe to use it here.</p>:null}{outfitText&&<details className="text-xs"><summary className="cursor-pointer">Preview selected clothing</summary><p className="mt-1 whitespace-pre-wrap break-words">{outfitText}</p></details>}{outfitError&&<p role="alert" className="text-xs text-destructive">{outfitError}</p>}<p className="text-xs text-muted-foreground">For this image only. No wardrobe, figure or DNA records will be changed. Clothing overrides in the photography settings take priority.</p></div>}
              {photo && <>
                {tencent && <p className="text-xs text-muted-foreground">Tencent uses saved references for the selected identity or composition cues. Photorealistic controls the rendering style.</p>}
                {!cloud && <>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={background} disabled={family === "qwen"} onChange={e => setBackground(e.target.checked)} /> Generate in background</label>
                <p className="text-xs text-muted-foreground">Keep this on for Runpod. Turn off only if you need the original foreground fallback.</p>
                <div className="space-y-1"><Label htmlFor="art-family">Model family</Label><select id="art-family" className="w-full rounded-md border bg-background p-2 text-sm" value={family} onChange={e => { const next = e.target.value as PortraitFamily; setFamily(next); setPortraitModel(modelsForFamily(next)[0]?.id ?? "auto"); setLoras([]); setMode(next === "qwen" ? "edit" : "reference"); if(next === "qwen") setBackground(true); }}>{portraitFamilies.map(f => <option key={f.id} value={f.id} disabled={f.id === "qwen" && !queue.data?.qwenReady}>{f.label}{f.id === "qwen" && !queue.data?.qwenReady ? " · Testing" : ""}</option>)}</select><p className="text-xs text-muted-foreground">{portraitFamilies.find(f=>f.id===family)?.description}</p></div>
                <div className="space-y-1"><Label htmlFor="art-mode">Generation mode</Label><select id="art-mode" className="w-full rounded-md border bg-background p-2 text-sm" value={mode} onChange={e=>setMode(e.target.value as PortraitMode)}>{family === "qwen" ? <option value="edit">Edit existing profile image</option> : <><option value="reference" disabled={!capabilities?.references}>Use profile references</option><option value="generate">Generate new (lore only)</option></>}</select></div>
                <div className="space-y-1"><Label htmlFor="art-model">Portrait model</Label>
                  <select id="art-model" className="w-full rounded-md border bg-background p-2 text-sm" value={portraitModel} onChange={e => { setPortraitModel(e.target.value as PortraitModelId); setLoras([]); }}>
                    {modelsForFamily(family).map(m=><option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                  <p className="text-xs text-muted-foreground">Shared photography controls and lore. Reference support depends on the model. First use of a checkpoint may take longer.</p>
                </div>
                {mode !== "generate" && <ArtworkReferences projectId={projectId} entryId={entryId} selection={referencePaths} onSelection={setReferencePaths} limit={family === "qwen" ? 3 : 4} disabled={gen || busy} />}
                {family === "qwen" && <p className="text-xs text-muted-foreground">Edits the first selected image, using up to two additional references. Describe the exact changes in Clothing or Extra Direction.</p>}
                {family !== "qwen" && <div className="space-y-1"><Label htmlFor="art-quality">Generation quality</Label><select id="art-quality" className="w-full rounded-md border bg-background p-2 text-sm" value={quality} onChange={e=>setQuality(e.target.value as typeof quality)}><option value="draft">Fast draft · 640 × 960</option><option value="standard">Standard · 832 × 1248</option></select><p className="text-xs text-muted-foreground">Draft uses fewer pixels and, on SDXL, fewer sampling steps. Use Standard for final artwork.</p></div>}
                {capabilities?.loras && lorasForFamily(family).length > 0 && <details className="rounded-md border p-2 space-y-2"><summary className="cursor-pointer text-sm font-medium">Model enhancements ({loras.length}/3)</summary><p className="text-xs text-muted-foreground">Optional {family.toUpperCase()} LoRAs. Stack up to three; first use may take longer. Mature themes are opt-in.</p><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={showMature} onChange={e=>{setShowMature(e.target.checked); if(!e.target.checked)setLoras(old=>old.filter(x=>portraitLoras.find(l=>l.id===x.id)?.category!=="Mature themes"));}}/>Show mature art themes</label>{lorasForFamily(family).filter(item=>queue.data?.library?.some(x=>x.id===item.id) && (showMature || item.category!=="Mature themes")).map(item => { const selected = loras.find(l => l.id === item.id); return <div key={item.id} className="space-y-1 py-1"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!selected} disabled={!selected && loras.length >= MAX_PORTRAIT_LORAS} onChange={e => setLoras(old => e.target.checked ? [...old,{id:item.id,strength:queue.data?.library?.find(x=>x.id===item.id)?.strength ?? item.strength}] : old.filter(x=>x.id!==item.id))}/>{item.label}</label>{item.category === "Mature themes" && <p className="text-xs text-muted-foreground">Mature / artistic themes</p>}{selected && <><label className="text-xs">Strength {Math.round(selected.strength*100)}%</label><input aria-label={item.label + " strength"} type="range" min={0.1} max={1} step={0.05} value={selected.strength} onChange={e=>setLoras(old=>old.map(x=>x.id===item.id?{...x,strength:Number(e.target.value)}:x))} className="w-full"/></>}</div>;})}</details>}
                </>}
                {[
                  { id: "art-photo-preset", label: "Photography", value: preset, change: setPreset, options: ["studio", "cinematic", "natural", "documentary", "editorial", "low-key"] },
                  { id: "art-framing", label: "Framing", value: framing, change: setFraming, options: ["headshot", "head and shoulders", "chest up", "waist up", "full body"] },
                  { id: "art-pose", label: "Head position", value: pose, change: setPose, options: ["automatic", "facing forward", "three-quarter view", "side profile", "looking over shoulder"] },
                  { id: "art-expression", label: "Expression", value: expression, change: setExpression, options: ["automatic", "neutral", "confident", "happy", "angry", "sad", "determined", "mysterious"] },
                ].filter(field=>!poseActive||!(field.id==="art-framing"&&posePlan.framing!=="automatic"||field.id==="art-pose"&&posePlan.head!=="automatic"||field.id==="art-expression"&&posePlan.expression!=="automatic")).map(field => <div key={field.id} className="space-y-1">
                  <Label htmlFor={field.id}>{field.label}</Label>
                  <select id={field.id} className="w-full rounded-md border bg-background p-2 text-sm capitalize" value={field.value} onChange={e => field.change(e.target.value)}>
                    {field.options.map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </div>)}
                {!cloud && framing === "full body" && <p className="text-xs text-muted-foreground">Full-length composition, including feet and outfit. Close-up reference influence is capped at 40% to help keep the entire character in view.</p>}
                <div className="space-y-1"><Label htmlFor="art-stage">Stage or setting (optional)</Label>
                  <Textarea id="art-stage" value={stage} maxLength={400} onChange={e => setStage(e.target.value)} placeholder="Leave blank to use character lore" />
                </div>
                <div className="space-y-1"><Label htmlFor="art-wardrobe">Clothing / outfit override (optional)</Label>
                  <Textarea id="art-wardrobe" value={wardrobe} maxLength={500} onChange={e => setWardrobe(e.target.value)} placeholder="e.g. blue velvet coat, white shirt, silver brooch; replace the original outfit" />
                  <p className="text-xs text-muted-foreground">Overrides clothing from lore and reference images for this generation only. Reference influence is reduced to make the outfit change easier.</p>
                </div>
                {!cloud && <div className="space-y-1">
                  <Label htmlFor="art-identity">Reference strength · {identityStrength}%</Label>
                  <input id="art-identity" className="w-full" type="range" min={20} max={100} step={5} value={identityStrength} onChange={e => setIdentityStrength(Number(e.target.value))} />
                  <p className="text-xs text-muted-foreground">For FLUX, 20–40% prioritises creative direction; 45–100% prioritises reference likeness and composition. Full-body requests and outfit changes automatically use creative weighting. Higher likeness can carry over the reference’s framing or clothing. SDXL and other providers use their own reference handling.</p>
                </div>}
                <p className="text-xs text-muted-foreground">Spark compiles the photography prompt automatically and includes connected world lore. Reference mode also uses existing profile artwork.</p>
              </>}
            </fieldset>}
            <div className="space-y-1.5"><Label htmlFor="art-brief">Extra direction (optional)</Label>
              <Textarea id="art-brief" value={brief} maxLength={2000} disabled={gen || reviewing} onChange={(e) => setBrief(e.target.value)} placeholder={IDEAS[spec.kind]} className="min-h-28" /></div>
            {<PortraitInputReview review={inputReview?.result}
              stale={!!inputReview && inputReview.settings !== reviewSettings()} loading={reviewing}
              error={reviewError} disabled={gen || busy} onReview={() => void reviewInputs()} />}
            <SparkButton actions={[spec.transparent ? "image" : "cover"]} variant="spark" onClick={generate} disabled={gen || busy || reviewing || (parental && !pairReady) || !!outfitError || !!evolutionError || !!poseError || !!guideError} className="w-full"><Flame className="h-4 w-4" />{queueArtwork ? `Queue ${queuedArtworkLabel}` : draft ? "Generate another" : "Generate with Spark"}</SparkButton>
            {(error || prepared?.error) && <p role="alert" className="break-words text-sm text-destructive">{error || prepared?.error}</p>}
            <Button variant="outline" size="sm" disabled={!prepared?.value || gen} onClick={download}><Download className="h-4 w-4" />{spec.transparent ? "WebP" : "JPEG"}</Button>
          </div>
        </div>
        <div className="flex justify-end border-t pt-4"><Button disabled={busy || gen || !draft} onClick={save}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{galleryCaption?"Save artwork to gallery":draftStage?"Save life-stage portrait":"Use as cover"}</Button></div>
      </DialogContent>
    </Dialog>
  </>;
}
