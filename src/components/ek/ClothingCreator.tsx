import { GarmentReferencePicker } from "./GarmentReferencePicker";
import { garmentReferenceLimit } from "@/lib/ek/garment-references";
import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Flame } from "@/components/ek/SparkIcon";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Loader2, Save, Shirt, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { type Property, useSignedUrl } from "@/lib/ek/api";
import { FIGURE_KEY, riverflowCanvasAllowed } from "@/lib/ek/culture";
import { CLOTHING_KEYS, CLOTHING_MATERIALS, CLOTHING_OCCASIONS, clothingModels, isWardrobeConceptModel, type ClothingModel, outfitPath, saveOutfit, savedOutfits, rememberOutfit, forgetOutfit } from "@/lib/ek/clothing";
import { getCloudArtworkModel } from "@/lib/ek/ai/cloud-artwork-models";
import { galleryKey } from "@/lib/ek/lore-gallery";
import { streamImage } from "@/lib/ek/ai/stream-image";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { deliverArtwork, usePreparedArtwork } from "@/lib/ek/artwork-download";
import { saveWardrobe, wardrobeDirection, wardrobeOf } from "@/lib/ek/wardrobe";
import { exportClothingArtwork, loadClothingFigure, verifyClothingAlpha } from "@/lib/ek/clothing-artwork";

function conceptExtension(blob: Blob) {
  return ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as Record<string, string>)[blob.type];
}

async function privateFigure(path: string) {
  return loadClothingFigure(async () => {
    const { data, error } = await supabase.storage.from("project-files").download(path);
    if (error || !data) throw new Error("Your base figure could not be loaded.");
    return data;
  });
}

export function ClothingCreator({ projectId, entryId, name, properties, onCommit, show, onShowChange: setShow, outfitRequest = 0 }: { projectId: string; entryId: string; name: string; properties: Property[]; onCommit: (p: Property[]) => Promise<void>; show: boolean; onShowChange: (show: boolean) => void; outfitRequest?: number }) {
  const queryClient = useQueryClient();
  const basePath = properties.find(p => p.key === FIGURE_KEY)?.value || null;
  const savedPath = outfitPath(properties);
  const { data: baseUrl } = useSignedUrl(basePath);
  const { data: savedUrl } = useSignedUrl(savedPath);
  const latest = useRef(properties); latest.current = properties;
  const [open, setOpen] = useState(false);
  const [outfitName,setOutfitName]=useState("");
  const [model, setModel] = useState<ClothingModel>(clothingModels[0]);
  const concept = isWardrobeConceptModel(model);
  const [garmentReferenceIds,setGarmentReferenceIds]=useState<string[]>([]);
  const library=savedOutfits(properties).filter(x=>x.source===basePath&&x.path.startsWith(projectId+"/clothing/"+entryId+"/"));
  const [occasion, setOccasion] = useState("Everyday");
  const [material, setMaterial] = useState("Culture-led");
  const [brief, setBrief] = useState("");
  const [frame, setFrame] = useState<string>();
  const [draft, setDraft] = useState<string>();
  const [conceptBlob, setConceptBlob] = useState<Blob>();
  const [draftSource, setDraftSource] = useState<string>();
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  function openOutfit() {
    const design = wardrobeOf(latest.current);
    setGarmentReferenceIds([]);setOutfitName("");setOccasion(design.occasion); setMaterial(design.material); setBrief(design.brief); setError(""); setOpen(true);
  }
  useEffect(() => { if (outfitRequest > 0) openOutfit(); }, [outfitRequest]);
  useEffect(() => () => { if (draft) URL.revokeObjectURL(draft); }, [draft]);
  const validDraft = draftSource === basePath ? draft : undefined;
  const preview = frame ?? validDraft ?? (concept ? undefined : savedUrl);
  const prepareDownloads = useCallback(async (source: string) => {
    if (!basePath) throw new Error("The figure is still loading.");
    const figure = await privateFigure(basePath);
    const [clothing, dressed] = await Promise.all([exportClothingArtwork(figure, source, false), exportClothingArtwork(figure, source, true)]);
    return { clothing, dressed };
  }, [basePath]);
  const downloadArtwork = usePreparedArtwork(open && !concept && !generating && baseUrl ? validDraft ?? savedUrl : undefined, prepareDownloads);
  async function generate() {
    if (!basePath || !baseUrl) return;
    setGenerating(true); setError(""); setFrame(undefined); setDraft(undefined); setConceptBlob(undefined);
    if (!concept) setShow(true);
    try {
      const { data } = await supabase.auth.getSession(); if (!data.session) throw new Error("Please sign in again.");
      // Keep decoded bytes, not the short-lived URL captured before a slow AI call.
      const figure = await privateFigure(basePath);
      let final: string | undefined;
      const design = { ...wardrobeOf(latest.current), occasion, material, brief };
      const ratio=figure.naturalWidth/figure.naturalHeight;
      const size=ratio<0.85?"1024x1536":ratio>1.2?"1536x1024":"1024x1024";
      const dimensions=model==="sourceful/riverflow-v2.6-pro"?{width:figure.naturalWidth,height:figure.naturalHeight}:undefined;
      if(dimensions&&!riverflowCanvasAllowed(dimensions.width,dimensions.height))throw new Error("Riverflow wardrobe supports base figures 256–4096 px and up to 10 MP.");
      await streamImage("/api/generate-clothing", { project_id: projectId, entry_id: entryId, source: basePath, size, occasion, material, brief, design, model, dimensions, garmentReferenceIds }, (src, done) => { setFrame(src); if (done) final = src; }, undefined, { Authorization: `Bearer ${data.session.access_token}` });
      if (!final) throw new Error("Spark did not finish this outfit.");
      if (concept) {
        const blob = await (await fetch(final)).blob();
        if (!conceptExtension(blob) || !blob.size || blob.size > 25 * 1024 * 1024) throw new Error("Spark returned an unsupported outfit concept.");
        setConceptBlob(blob);
        setDraftSource(basePath);
        setDraft(URL.createObjectURL(blob));
        return;
      }
      await verifyClothingAlpha(final);
      const validated = await exportClothingArtwork(figure, final, false);
      const blob = final.startsWith("data:image/webp;") ? await (await fetch(final)).blob() : validated;
      if(blob.type!=="image/webp")throw new Error("This browser cannot export WebP. Try a current Chrome browser.");
      setDraftSource(basePath); setDraft(URL.createObjectURL(blob));
    } catch (e) { setError((e as Error).message); } finally { setFrame(undefined); setGenerating(false); }
  }
  async function saveConcept() {
    if (!validDraft || !conceptBlob || saving) return;
    const extension = conceptExtension(conceptBlob);
    if (!extension) return;
    setSaving(true);
    setError("");
    try {
      const path = `${projectId}/gallery/${entryId}/wardrobe-concept-${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from("project-files").upload(path, conceptBlob, { contentType: conceptBlob.type });
      if (uploadError) throw uploadError;
      const { error: galleryError } = await supabase.from("lore_gallery_images").insert({
        project_id: projectId,
        lore_entry_id: entryId,
        storage_path: path,
        caption: "Wardrobe concept · " + (outfitName.trim() || occasion),
      });
      if (galleryError) {
        await supabase.storage.from("project-files").remove([path]);
        throw galleryError;
      }
      await queryClient.invalidateQueries({ queryKey: galleryKey(entryId) });
      toast.success("Outfit concept saved to gallery");
      setOpen(false);
      setDraft(undefined);
      setConceptBlob(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the outfit concept.");
    } finally {
      setSaving(false);
    }
  }

  async function downloadConcept() {
    if (!validDraft || !conceptBlob || generating) return;
    const extension = conceptExtension(conceptBlob);
    if (!extension) return;
    try {
      await deliverArtwork(conceptBlob, name.replace(/[^a-z0-9-]/gi, "-") + "-outfit-concept." + extension);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not download the outfit concept.");
    }
  }

  async function save() {
    if (!validDraft || !baseUrl || !basePath) return;
    setSaving(true); setError(""); let uploaded: string | undefined;
    try {
      const blob = await (await fetch(validDraft)).blob();
      if(blob.type!=="image/webp")throw new Error("WebP export unavailable.");
      uploaded = `${projectId}/clothing/${entryId}/${crypto.randomUUID()}.webp`;
      const { error: uploadError } = await supabase.storage.from("project-files").upload(uploaded, blob, { contentType: "image/webp" });
      if (uploadError) throw uploadError;
      const design = { ...wardrobeOf(latest.current), occasion, material, brief };
      if(blob.type!=="image/webp")throw new Error("WebP export unavailable.");
      let next=latest.current;
      const prior=outfitPath(next);
      if(prior&&!savedOutfits(next).some(x=>x.path===prior))next=rememberOutfit(next,{name:"Previous outfit",path:prior,source:basePath,design:wardrobeOf(next)});
      next=rememberOutfit(next,{name:outfitName||occasion,path:uploaded,source:basePath,design});
      await onCommit(saveOutfit(saveWardrobe(next, design), uploaded, basePath, `${occasion}; ${material}; ${brief}\n${wardrobeDirection(design)}`));
      toast.success("Outfit saved to wardrobe"); setOpen(false); setDraft(undefined);
    } catch (e) { if (uploaded) await supabase.storage.from("project-files").remove([uploaded]); setError((e as Error).message); } finally { setSaving(false); }
  }
  async function download(combined: boolean) {
    if (!downloadArtwork?.value || generating) return;
    try {
      await deliverArtwork(combined ? downloadArtwork.value.dressed : downloadArtwork.value.clothing, `${name.replace(/[^a-z0-9-]/gi, "-")}-${combined ? "dressed-figure" : "clothing"}.webp`);
    } catch (e) { setError((e as Error).message); }
  }
  if (!basePath) return null;
  return <section className="space-y-3">
    <p className="eyebrow">Wardrobe Studio</p>
    {library.length>0&&<div className="flex flex-wrap gap-2 items-center"><select aria-label="Saved outfits" className="min-w-0 flex-1 rounded border bg-background p-2 text-sm" value={savedPath??""} disabled={saving} onChange={async e=>{const item=library.find(x=>x.path===e.target.value);if(!item)return;setSaving(true);try{await onCommit(saveOutfit(saveWardrobe(latest.current,item.design),item.path,item.source,item.design.brief));setShow(true);}catch(err){toast.error((err as Error).message);}finally{setSaving(false);}}}><option value="">Choose saved outfit</option>{library.map(x=><option key={x.path} value={x.path}>{x.name}</option>)}</select>{library.some(x=>x.path===savedPath)&&<Button size="sm" variant="outline" disabled={saving} onClick={async()=>{if(!savedPath||!window.confirm("Remove this outfit from the wardrobe? The original image file is retained."))return;try{await onCommit(forgetOutfit(latest.current.filter(p=>!CLOTHING_KEYS.includes(p.key)),savedPath));}catch(err){toast.error((err as Error).message);}}}>Remove outfit</Button>}</div>}
    {savedUrl && <div className="flex items-center justify-between"><Label htmlFor={`outfit-${entryId}`}>Show clothing</Label><Switch id={`outfit-${entryId}`} checked={show} onCheckedChange={setShow} /></div>}
    <div className="flex flex-wrap gap-2">
      <SparkButton actions={["image"]} variant="spark" size="sm" disabled={!baseUrl} onClick={openOutfit}><Flame className="h-4 w-4" />{savedPath ? "New outfit with Spark" : "Create clothing"}</SparkButton>
      {savedPath && <Button variant="ghost" size="icon" aria-label="Remove clothing" onClick={async () => { try { await onCommit(latest.current.filter(p => !CLOTHING_KEYS.includes(p.key))); } catch (e) { toast.error((e as Error).message); } }}><Trash2 className="h-4 w-4" /></Button>}
    </div>
    <Dialog open={open} onOpenChange={value => { if (!generating && !saving) setOpen(value); }}>
      <DialogContent className="max-h-[94dvh] w-[calc(100%-1rem)] max-w-3xl overflow-auto p-3 sm:p-6">
        <DialogHeader><DialogTitle className="font-display text-2xl">Wardrobe Studio</DialogTitle><DialogDescription>{name} · {concept ? "Dressed-character concept" : "Transparent outfit layer"}</DialogDescription></DialogHeader>
        <div className="grid gap-3 md:gap-6 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="relative grid min-h-24 md:min-h-96 place-items-center rounded-md border">
            {concept && preview ? <img src={preview} alt="Dressed-character outfit concept" className="max-h-96 max-w-full object-contain" /> : baseUrl ? <div className="relative h-52 md:h-96 max-w-full"><img src={baseUrl} alt="Original figure" className="h-full w-auto max-w-full object-contain" />{preview && show && <img src={preview} alt="Clothing preview" className={cn("absolute inset-0 h-full w-full object-contain transition-[filter]", frame ? "blur-2xl" : "blur-0")} />}</div> : <Shirt className="h-16 w-16 text-muted-foreground" />}
            {generating && <span role="status" className="absolute bottom-4 flex items-center gap-2 bg-background px-3 py-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Spark is tailoring…</span>}
          </div>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">{concept ? "Full dressed-character illustration. Download it or save it to the entry gallery." : "Transparent WebP export. Outfit layers fit this base figure only."}</p>
            <div className="space-y-2"><Label>Image model</Label><Select value={model} onValueChange={v=>{
              setModel(v as ClothingModel);
              setGarmentReferenceIds(old=>old.slice(0,garmentReferenceLimit(v as ClothingModel)));
              setDraft(undefined);
              setConceptBlob(undefined);
              setError("");
            }} disabled={generating || saving}><SelectTrigger aria-label="Clothing image model"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="openai/gpt-image-2.6-flare">GPT Image 2.6 Flare</SelectItem><SelectItem value="sourceful/riverflow-v2.6-pro">Riverflow V2.6 Pro · trial</SelectItem>{clothingModels.slice(2).map(id => <SelectItem key={id} value={id}>{getCloudArtworkModel(id)?.label} · outfit concept</SelectItem>)}</SelectContent></Select>{model==="sourceful/riverflow-v2.6-pro"&&<p className="text-xs text-muted-foreground">Native WebP. Base figure must be under 3 MB and up to 10 MP; output fit is checked before saving. Larger images may cost more.</p>}</div>
            <GarmentReferencePicker projectId={projectId} properties={properties} model={model} ids={garmentReferenceIds} onChange={setGarmentReferenceIds} disabled={generating||saving}/>
            <label className="block text-sm">Outfit name<input className="mt-1 w-full rounded border bg-background p-2" maxLength={80} value={outfitName} onChange={e=>setOutfitName(e.target.value)} placeholder="e.g. Winter travel gear" /></label>
            {wardrobeDirection(wardrobeOf(properties)) && <dl className="space-y-1 border-b pb-3 text-xs">{Object.entries(wardrobeOf(properties).slots).map(([slot, description]) => <div key={slot} className="flex gap-2"><dt className="w-16 shrink-0 capitalize text-muted-foreground">{slot}</dt><dd className="min-w-0 break-words">{description}</dd></div>)}</dl>}
            <div className="space-y-2"><Label>Occasion</Label><Select value={occasion} onValueChange={setOccasion} disabled={generating || saving}><SelectTrigger aria-label="Clothing occasion"><SelectValue /></SelectTrigger><SelectContent>{CLOTHING_OCCASIONS.map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2"><Label>Materials</Label><Select value={material} onValueChange={setMaterial} disabled={generating || saving}><SelectTrigger aria-label="Clothing materials"><SelectValue /></SelectTrigger><SelectContent>{CLOTHING_MATERIALS.map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2"><Label htmlFor="outfit-brief">Clothing direction</Label><Textarea id="outfit-brief" value={brief} onChange={e => setBrief(e.target.value)} disabled={generating || saving} maxLength={2000} placeholder="Layered robes, woven patterns, open sleeves…" /></div>
            <SparkButton actions={["image"]} variant="spark" onClick={generate} disabled={generating || saving || !baseUrl} className="w-full"><Flame className="h-4 w-4" />{validDraft ? "Generate another outfit" : concept ? "Generate outfit concept" : "Generate clothing"}</SparkButton>
            {!concept && preview && <div className="flex items-center justify-between"><Label htmlFor="preview-clothing">Show clothing</Label><Switch id="preview-clothing" checked={show} onCheckedChange={setShow} /></div>}
            {(error || downloadArtwork?.error) && <p role="alert" className="break-words text-sm text-destructive">{error || downloadArtwork?.error}</p>}
            {concept ? <Button variant="outline" size="sm" disabled={!validDraft || !conceptBlob || generating || saving} onClick={downloadConcept}><Download className="h-4 w-4" />Download concept</Button> : <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={!downloadArtwork?.value || generating || saving} onClick={() => download(false)}><Download className="h-4 w-4" />Clothing WebP</Button><Button variant="outline" size="sm" disabled={!downloadArtwork?.value || generating || saving} onClick={() => download(true)}><Download className="h-4 w-4" />Dressed WebP</Button></div>}
          </div>
        </div>
        <div className="flex justify-end border-t pt-4"><Button disabled={!validDraft || (concept && !conceptBlob) || generating || saving} onClick={concept ? saveConcept : save}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{concept ? "Save concept to gallery" : "Save outfit"}</Button></div>
      </DialogContent>
    </Dialog>
  </section>;
}
