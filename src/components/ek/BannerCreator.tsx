import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Flame } from "@/components/ek/SparkIcon";
import { useEffect, useState } from "react";
import { Download, Flag, Loader2, Save, Trash2 } from "lucide-react";
import { bannerPath, bannerProperties, DEFAULT_BANNER } from "@/lib/ek/banner";
import { uniformBanner } from "@/lib/ek/banner-ai";
import { streamImage } from "@/lib/ek/ai/stream-image";
import { useSignedUrl, type Property } from "@/lib/ek/api";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";
import { deliverArtwork, usePreparedArtwork } from "@/lib/ek/artwork-download";
import { ArtworkReferences } from "./ArtworkReferences";

async function prepareBannerDownloads(source: string) {
  const [webp, png] = await Promise.all([uniformBanner(source, "image/webp"), uniformBanner(source, "image/png")]);
  return { webp, png };
}

export function BannerCreator({ launchRequest = 0, projectId, entryId, name, properties, onCommit, onBeforeGenerate }: { launchRequest?: number; projectId: string; entryId: string; name: string; properties: Property[]; onCommit: (properties: Property[]) => Promise<void>; onBeforeGenerate?: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  useEffect(()=>{if(launchRequest>0)setOpen(true);},[launchRequest]);
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [brief, setBrief] = useState("");
  const [frame, setFrame] = useState<string>();
  const [draftImage, setDraftImage] = useState<string>();
  const [error, setError] = useState("");
  const path = bannerPath(properties); const { data: url } = useSignedUrl(path);
  const downloadArtwork = usePreparedArtwork(open ? draftImage ?? url : undefined, prepareBannerDownloads);
  useEffect(() => () => { if (draftImage) URL.revokeObjectURL(draftImage); }, [draftImage]);
  async function generate() {
    setGenerating(true); setError(""); setFrame(undefined);
    try {
      await onBeforeGenerate?.();
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Please sign in again.");
      let final: string | undefined;
      await streamImage("/api/generate-banner", { project_id: projectId, entry_id: entryId, brief }, (image, isFinal) => { setFrame(image); if (isFinal) final = image; }, undefined, { Authorization: `Bearer ${data.session.access_token}` });
      if (!final) throw new Error("Spark did not finish this banner.");
      const blob = await uniformBanner(final); setDraftImage(URL.createObjectURL(blob)); setFrame(undefined);
    } catch (e) { setError((e as Error).message); setFrame(undefined); }
    finally { setGenerating(false); }
  }
  async function download(format: "image/webp" | "image/png") {
    if (!downloadArtwork?.value) return;
    try {
      const blob = format === "image/webp" ? downloadArtwork.value.webp : downloadArtwork.value.png;
      await deliverArtwork(blob, `${name.replace(/[^a-z0-9-]/gi, "-")}-standard.${blob.type === "image/webp" ? "webp" : "png"}`);
    } catch (e) { setError((e as Error).message); }
  }
  async function save() {
    if (!draftImage) return;
    setBusy(true); let uploaded: string | undefined;
    try {
      const blob = await uniformBanner(draftImage);
      uploaded = `${projectId}/heraldry/${entryId}/${crypto.randomUUID()}.${blob.type === "image/webp" ? "webp" : "png"}`;
      const { error } = await supabase.storage.from("project-files").upload(uploaded, blob, { contentType: blob.type });
      if (error) throw error;
      await onCommit(bannerProperties(properties, uploaded, DEFAULT_BANNER));
      toast.success(`Banner assigned to ${name}`); setOpen(false);
    } catch (e) { if (uploaded) await supabase.storage.from("project-files").remove([uploaded]); setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    try { await onCommit(bannerProperties(properties)); toast.success("Banner removed"); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }
  const preview = frame ?? draftImage ?? url;
  return <section className="space-y-3">
    <p className="eyebrow">Group banner</p>
    {url && <img src={url} alt={`${name} banner`} className="mx-auto h-36 w-36 object-contain" />}
    <div className="flex flex-wrap gap-2">
      <SparkButton actions={["image"]} variant="spark" size="sm" onClick={() => { setError(""); setOpen(true); }}><Flame className="h-4 w-4" />{path ? "Banner with Spark" : "Create banner"}</SparkButton>
      {path && <Button variant="ghost" size="icon" aria-label="Remove banner" title="Remove banner" disabled={busy} onClick={remove}><Trash2 className="h-4 w-4" /></Button>}
    </div>
    <Dialog open={open} onOpenChange={(v) => { if (!busy && !generating) setOpen(v); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-auto">
        <DialogHeader><DialogTitle className="font-display text-2xl">Banner with Spark</DialogTitle><DialogDescription>{name} · Swallowtail · 512 × 512 · Transparent</DialogDescription></DialogHeader>
        <div className="grid gap-6 md:grid-cols-[1fr_260px]">
          <div className="heraldry-preview relative grid min-h-64 place-items-center rounded-md border md:min-h-96">
            {preview ? <img src={preview} alt="Banner preview" className={`h-64 w-64 max-w-full object-contain transition-[filter] md:h-80 md:w-80 ${frame ? "blur-2xl" : "blur-0"}`} /> : <Flag className="h-16 w-16 text-muted-foreground" />}
            {generating && <span role="status" className="absolute bottom-4 flex items-center gap-2 bg-background px-3 py-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Spark is painting…</span>}
          </div>
          <div className="space-y-4">
            {open && <ArtworkReferences projectId={projectId} entryId={entryId} />}
            <Label htmlFor="banner-brief">Symbols, colours & character</Label>
            <Textarea id="banner-brief" value={brief} maxLength={2000} disabled={generating} onChange={(e) => setBrief(e.target.value)} placeholder="A silver stag beneath three stars, deep forest green, ancient woven silk…" className="min-h-40" />
            <SparkButton actions={["image"]} variant="spark" onClick={generate} disabled={generating || busy} className="w-full"><Flame className="h-4 w-4" />{draftImage ? "Generate another" : "Generate with Spark"}</SparkButton>
            {(error || downloadArtwork?.error) && <p role="alert" className="break-words text-sm text-destructive">{error || downloadArtwork?.error}</p>}
            <div className="flex gap-2 border-t pt-4"><Button aria-label="Download WebP" variant="outline" size="sm" disabled={!downloadArtwork?.value || generating} onClick={() => download("image/webp")}><Download className="h-4 w-4" />WebP</Button><Button aria-label="Download PNG" variant="outline" size="sm" disabled={!downloadArtwork?.value || generating} onClick={() => download("image/png")}><Download className="h-4 w-4" />PNG</Button></div>
          </div>
        </div>
        <div className="flex justify-end border-t pt-4"><Button disabled={busy || generating || !draftImage} onClick={save}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Assign to {name}</Button></div>
      </DialogContent>
    </Dialog>
  </section>;
}
