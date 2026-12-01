import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TencentResolutionPicker } from "@/components/ek/TencentResolutionPicker";
import { cloudArtworkModels, getCloudArtworkModel, TENCENT_IMAGE_MODEL, type TencentResolution } from "@/lib/ek/ai/cloud-artwork-models";
import { streamImage } from "@/lib/ek/ai/stream-image";
import { anatomyDetailLabels, anatomyDetails, anatomyDiagramFilename, anatomyDiagramLabels, anatomyDiagramViews, type AnatomyCallout, type AnatomyDetail, type AnatomyDiagramView, type ScientificSection } from "@/lib/ek/species-scientific-plate";
import type { ArtworkSource } from "@/lib/ek/artwork-reference";
import { galleryKey } from "@/lib/ek/lore-gallery";
import { AnatomyCallouts } from "@/components/ek/AnatomyCallouts";
import { supabase } from "@/integrations/supabase/client";

const diagramExtensions: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export function AnatomyDiagramGenerator({ projectId, entryId, lineageId, subject, sources, preferredPath, onBeforeGenerate, onApproved, sections }: {
  projectId: string;
  entryId: string;
  lineageId?: string;
  subject: string;
  sources: ArtworkSource[];
  preferredPath: string;
  onBeforeGenerate: () => Promise<void>;
  onApproved: (path: string, callouts: AnatomyCallout[]) => void;
  sections: ScientificSection[];
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<AnatomyDiagramView>("external");
  const [model, setModel] = useState<string>(TENCENT_IMAGE_MODEL);
  const [resolution, setResolution] = useState<TencentResolution>("1K");
  const [reference, setReference] = useState("");
  const [detailOne, setDetailOne] = useState<AnatomyDetail | "">("");
  const [detailTwo, setDetailTwo] = useState<AnatomyDetail | "">("");
  const [callouts, setCallouts] = useState<AnatomyCallout[]>([]);
  const [candidate, setCandidate] = useState<string>();
  const [working, setWorking] = useState<"generating" | "saving">();
  const [error, setError] = useState("");
  const validReference = !reference || sources.some(source => source.path === reference);

  function reset() {
    setCandidate(undefined);
    setCallouts([]);
    setError("");
  }

  async function generate() {
    if (working || !validReference || candidate) return;
    setWorking("generating");
    setError("");
    try {
      await onBeforeGenerate();
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Please sign in again.");
      let final: string | undefined;
      await streamImage("/api/generate-artwork", {
        project_id: projectId,
        entry_id: entryId,
        cloudModel: model,
        ...(model === TENCENT_IMAGE_MODEL ? { cloudResolution: resolution } : {}),
        cloudReferencePaths: reference ? [reference] : [],
        anatomyDiagram: { view, lineageId, details: view === "external" ? [detailOne, detailTwo].filter(Boolean) : undefined },
      }, (url, isFinal) => { if (isFinal) final = url; }, undefined, { Authorization: "Bearer " + data.session.access_token });
      if (!final) throw new Error("Spark returned no finished diagram.");
      setCandidate(final);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not generate a diagram.");
    } finally {
      setWorking(undefined);
    }
  }

  async function approve() {
    if (!candidate || working) return;
    setWorking("saving");
    setError("");
    try {
      const response = await fetch(candidate);
      if (!response.ok) throw new Error("The generated diagram could not be loaded.");
      const blob = await response.blob();
      const extension = diagramExtensions[blob.type];
      if (!extension || !blob.size || blob.size > 25 * 1024 * 1024) throw new Error("The diagram format or size is unsupported.");
      const path = projectId + "/gallery/" + entryId + "/" + anatomyDiagramFilename(lineageId, crypto.randomUUID(), extension);
      const { error: uploadError } = await supabase.storage.from("project-files").upload(path, blob, { contentType: blob.type });
      if (uploadError) throw uploadError;
      const { error: insertError } = await supabase.from("lore_gallery_images").insert({
        project_id: projectId,
        lore_entry_id: entryId,
        storage_path: path,
        caption: "Anatomy diagram · " + anatomyDiagramLabels[view],
      });
      if (insertError) {
        await supabase.storage.from("project-files").remove([path]);
        throw insertError;
      }
      await queryClient.invalidateQueries({ queryKey: galleryKey(entryId) });
      onApproved(path, callouts.filter(item => item.label.trim()).map(item => ({ ...item, label: item.label.trim() })));
      reset();
      setOpen(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the approved diagram.");
    } finally {
      setWorking(undefined);
    }
  }

  return <>
    <Button type="button" variant="spark" size="sm" onClick={() => {
      setReference(sources.some(source => source.path === preferredPath) ? preferredPath : "");
      reset();
      setOpen(true);
    }}><ImagePlus /> Generate diagram</Button>
    <Dialog open={open} onOpenChange={value => {
      if (working) return;
      setOpen(value);
      if (!value) reset();
    }}>
      <DialogContent className="max-h-[94dvh] w-[calc(100%-1rem)] overflow-auto p-3 sm:max-w-xl sm:p-6">
        <DialogHeader>
          <DialogTitle>Generate anatomy diagram</DialogTitle>
          <DialogDescription>{subject} · Review the draft before adding it to your gallery and plate.</DialogDescription>
        </DialogHeader>
        <fieldset disabled={!!working || !!candidate} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label className="min-w-0 text-sm font-medium">View
            <select className="mt-1 w-full rounded-md border bg-background p-2" value={view} onChange={event => setView(event.target.value as AnatomyDiagramView)}>
              {anatomyDiagramViews.map(item => <option key={item} value={item}>{anatomyDiagramLabels[item]}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-sm font-medium">Reference artwork
            <select className="mt-1 w-full rounded-md border bg-background p-2" value={reference} onChange={event => setReference(event.target.value)}>
              <option value="">Recorded anatomy only</option>
              {sources.map((source, index) => <option key={source.path} value={source.path}>{index + 1}. {source.label}</option>)}
            </select>
          </label>
          {view === "external" && ([[detailOne, setDetailOne, detailTwo], [detailTwo, setDetailTwo, detailOne]] as const).map(([detail, setDetail, other], index) =>
            <label key={index} className="min-w-0 text-sm font-medium">Close-up {index + 1}
              <select className="mt-1 w-full rounded-md border bg-background p-2" value={detail} onChange={event => setDetail(event.target.value as AnatomyDetail | "")}>
                <option value="">Automatic from lore</option>
                {anatomyDetails.map(item => <option key={item} value={item} disabled={item === other}>{anatomyDetailLabels[item]}</option>)}
              </select>
            </label>
          )}
          <label className="min-w-0 text-sm font-medium sm:col-span-2">Model
            <select className="mt-1 w-full rounded-md border bg-background p-2" value={model} onChange={event => setModel(event.target.value)}>
              {cloudArtworkModels.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          {model === TENCENT_IMAGE_MODEL && <TencentResolutionPicker value={resolution} onChange={setResolution} disabled={!!working || !!candidate} />}
        </fieldset>
        <p className="text-xs text-muted-foreground">{getCloudArtworkModel(model)?.price}. Each generation uses Spark credits. Keep this window open.</p>
        {candidate && <figure className="space-y-2 rounded-md border bg-muted/20 p-2">
          <figcaption className="text-sm font-medium">AI draft · {anatomyDiagramLabels[view]}</figcaption>
          <AnatomyCallouts src={candidate} alt={"Draft " + anatomyDiagramLabels[view] + " illustration"} callouts={callouts} sections={sections} onChange={working ? undefined : setCallouts} />
        </figure>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {candidate ? <>
            <Button type="button" disabled={!!working} onClick={() => void approve()}>
              {working === "saving" && <Loader2 className="animate-spin" />} Approve and use on plate
            </Button>
            <Button type="button" variant="outline" disabled={!!working} onClick={reset}>Discard draft</Button>
          </> : <Button type="button" disabled={!!working || !validReference} onClick={() => void generate()}>
            {working === "generating" && <Loader2 className="animate-spin" />} {working === "generating" ? "Generating…" : "Generate draft"}
          </Button>}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
