import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Flame } from "@/components/ek/SparkIcon";
import { useEffect, useState } from "react";
import { Download, Loader2, Save, Trash2, UserRound } from "lucide-react";
import { CULTURE_SECTIONS, FIGURE_KEY, mergeSuggested, toggleTrait, traitValues } from "@/lib/ek/culture";
import { suggestCulture } from "@/lib/ek/ai/culture.functions";
import { streamImage } from "@/lib/ek/ai/stream-image";
import { useSignedUrl, type Property } from "@/lib/ek/api";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ClothingCreator } from "@/components/ek/ClothingCreator";
import { outfitPath } from "@/lib/ek/clothing";
import { deliverArtwork, usePreparedArtwork } from "@/lib/ek/artwork-download";
import { WardrobePanel } from "@/components/ek/WardrobePanel";
import { ArtworkReferences } from "./ArtworkReferences";
import { hasUsableAlpha } from "@/lib/ek/clothing-artwork";
import { FILL_ACTION } from "@/lib/ek/artwork-generation";

export function CultureBlueprint({ entryId, properties, onChange, onGenerateOutfit, sections, humanoid = true, title = "Culture blueprint" }: {
  entryId: string; properties: Property[]; onChange: (p: Property[]) => void; onGenerateOutfit: () => void;
  /** Section ids to show — creature peoples skip appearance, skin and the wardrobe. */
  sections?: string[]; humanoid?: boolean; title?: string;
}) {
  const shown = CULTURE_SECTIONS.filter((s) => !sections || sections.includes(s.id));
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState<Record<string, string>>({});
  async function roll() {
    setBusy(true);
    try {
      const r = await suggestCulture({ data: { entryId } });
      if (!r.ok) throw new Error(r.error);
      onChange(mergeSuggested(properties, r.traits));
      toast.success("Spark filled the empty traits — your choices were kept.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-2xl">{title}</h2>
      <SparkButton actions={[FILL_ACTION]} variant="spark" size="sm" onClick={roll} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flame className="h-4 w-4" />}Fill blanks with Spark</SparkButton>
    </div>
    {shown.map((s) => <details key={s.id} open={s.id === "appearance" || s.id === "skin" || (!humanoid && s.id === "society")} className="rounded-lg border bg-card p-4">
      <summary className="cursor-pointer font-medium">{s.label}</summary>
      <div className="mt-3 space-y-4">{s.fields.map((f) => { const have = traitValues(properties, f.key); const extra = have.filter((v) => !f.options.includes(v)); return (
        <div key={f.key}>
          <p className="text-xs text-muted-foreground">{f.label}{f.multi ? " · choose any" : ""}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {[...f.options, ...extra].map((o) => { const on = have.includes(o); return <Button key={o} type="button" variant="outline" size="sm" aria-pressed={on} onClick={() => onChange(toggleTrait(properties, { ...f, options: [...f.options, ...extra] }, o))}
              className={cn("h-auto min-h-8 max-w-full whitespace-normal rounded-md px-2.5 py-1 text-xs transition", on ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground hover:border-primary")}>{o}</Button>; })}
            <form onSubmit={(e) => { e.preventDefault(); const v = (custom[f.key] ?? "").trim().replace(/,/g, " "); if (!v) return; onChange(toggleTrait(properties, { ...f, multi: f.multi, options: [] }, v)); setCustom({ ...custom, [f.key]: "" }); }}>
              <Input value={custom[f.key] ?? ""} onChange={(e) => setCustom({ ...custom, [f.key]: e.target.value })} placeholder="+ Custom" aria-label={`Custom ${f.label}`} className="h-7 w-28 text-xs" />
            </form>
          </div>
        </div>); })}</div>
    </details>)}
    {humanoid && <WardrobePanel entryId={entryId} properties={properties} onChange={onChange} onGenerate={onGenerateOutfit} hasFigure={Boolean(properties.find(p => p.key === FIGURE_KEY)?.value)} />}
  </section>;
}

async function toWebp(src: string, requireAlpha = false): Promise<Blob> {
  const img = new Image(); img.crossOrigin = "anonymous"; img.src = src; await img.decode();
  const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const context = c.getContext("2d"); if (!context) throw new Error("Image export is unavailable.");
  context.drawImage(img, 0, 0);
  if (requireAlpha && !hasUsableAlpha(context.getImageData(0,0,c.width,c.height).data)) throw new Error("The figure has no usable transparent background. It cannot be layered in Wardrobe Studio.");
  return new Promise((res, rej) => c.toBlob((b) => b?.type === "image/webp" ? res(b) : rej(new Error("Could not export a WebP image.")), "image/webp", 0.95));
}

export function FigureCreator({ projectId, entryId, name, properties, onCommit, outfitRequest = 0, onBeforeGenerate }: { projectId: string; entryId: string; name: string; properties: Property[]; onCommit: (p: Property[]) => Promise<void>; outfitRequest?: number; onBeforeGenerate?: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [showClothing, setShowClothing] = useState(true);
  const [brief, setBrief] = useState("");
  const [frame, setFrame] = useState<string>();
  const [draft, setDraft] = useState<string>();
  const [gen, setGen] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const path = properties.find((p) => p.key === FIGURE_KEY)?.value || null;
  const { data: url } = useSignedUrl(path);
  const { data: clothingUrl } = useSignedUrl(outfitPath(properties));
  const downloadArtwork = usePreparedArtwork(open ? draft ?? url : undefined, toWebp);
  useEffect(() => () => { if (draft) URL.revokeObjectURL(draft); }, [draft]);
  async function generate() {
    setGen(true); setError(""); setFrame(undefined);
    try {
      await onBeforeGenerate?.();
      const { data } = await supabase.auth.getSession(); if (!data.session) throw new Error("Please sign in again.");
      let final: string | undefined;
      await streamImage("/api/generate-figure", { project_id: projectId, entry_id: entryId, brief }, (img, isFinal) => { setFrame(img); if (isFinal) final = img; }, undefined, { Authorization: `Bearer ${data.session.access_token}` });
      if (!final) throw new Error("Spark did not finish this figure.");
      setDraft(URL.createObjectURL(await toWebp(final,true))); setFrame(undefined);
    } catch (e) { setError((e as Error).message); setFrame(undefined); } finally { setGen(false); }
  }
  async function save() {
    if (!draft) return; setBusy(true); let up: string | undefined;
    try {
      const blob = await (await fetch(draft)).blob(); if(blob.type!=="image/webp") throw new Error("WebP export unavailable."); up = `${projectId}/figures/${entryId}/${crypto.randomUUID()}.webp`;
      const { error } = await supabase.storage.from("project-files").upload(up, blob, { contentType: "image/webp" }); if (error) throw error;
      await onCommit([...properties.filter((p) => p.key !== FIGURE_KEY), { key: FIGURE_KEY, value: up }]);
      toast.success("Figure saved"); setOpen(false);
    } catch (e) { if (up) await supabase.storage.from("project-files").remove([up]); setError((e as Error).message); } finally { setBusy(false); }
  }
  async function download() {
    if (!downloadArtwork?.value) return;
    try { await deliverArtwork(downloadArtwork.value, `${name.replace(/[^a-z0-9-]/gi, "-")}-figure.webp`); }
    catch (e) { setError((e as Error).message); }
  }
  const preview = frame ?? draft ?? url;
  return <section className="space-y-3">
    <p className="eyebrow">Figure</p>
    {url && <div className="relative mx-auto h-64 w-fit max-w-full" aria-label="Figure preview">
      <img src={url} alt={`${name} figure`} className="h-full w-auto max-w-full rounded-md object-contain" />
      {clothingUrl && showClothing && <img src={clothingUrl} alt={`${name} clothing layer`} className="absolute inset-0 h-full w-full object-contain" />}
    </div>}
    <div className="flex gap-2">
      <SparkButton actions={["image"]} variant="spark" size="sm" onClick={() => { setError(""); setOpen(true); }}><Flame className="h-4 w-4" />{path ? "New figure with Spark" : "Create figure"}</SparkButton>
      {path && <Button variant="ghost" size="icon" aria-label="Remove figure" onClick={() => onCommit(properties.filter((p) => p.key !== FIGURE_KEY))}><Trash2 className="h-4 w-4" /></Button>}
    </div>
    <Dialog open={open} onOpenChange={(v) => { if (!gen && !busy) setOpen(v); }}>
      <DialogContent className="max-h-[94dvh] w-[calc(100%-1rem)] max-w-3xl overflow-auto p-3 sm:p-6">
        <DialogHeader><DialogTitle className="font-display text-2xl">Figure with Spark</DialogTitle><DialogDescription>{name} · Full body · Transparent WebP · Neutral base wraps, ready for a clothing layer later</DialogDescription></DialogHeader>
        <div className="grid gap-3 md:gap-6 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="relative grid min-h-24 md:min-h-96 place-items-center rounded-md border">
            {preview ? <img src={preview} alt="Figure preview" className={cn("max-h-[40dvh] md:max-h-[28rem] w-auto object-contain transition-[filter]", frame ? "blur-2xl" : "blur-0")} /> : <UserRound className="h-16 w-16 text-muted-foreground" />}
            {gen && <span role="status" className="absolute bottom-4 flex items-center gap-2 bg-background px-3 py-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Spark is painting…</span>}
          </div>
          <div className="space-y-4">
            {open && <ArtworkReferences projectId={projectId} entryId={entryId} />}
            <p className="text-xs text-muted-foreground">GPT Image 2.6 Flare · OpenRouter · Uses the appearance, skin and marking traits you picked.</p>
            <Label htmlFor="fig-brief">Extra direction</Label>
            <Textarea id="fig-brief" value={brief} maxLength={2000} disabled={gen} onChange={(e) => setBrief(e.target.value)} placeholder="An elder, spiral tattoos glowing faintly blue along both arms…" className="min-h-32" />
            <SparkButton actions={["image"]} variant="spark" onClick={generate} disabled={gen || busy} className="w-full"><Flame className="h-4 w-4" />{draft ? "Generate another" : "Generate with Spark"}</SparkButton>
            {(error || downloadArtwork?.error) && <p role="alert" className="break-words text-sm text-destructive">{error || downloadArtwork?.error}</p>}
            <Button variant="outline" size="sm" disabled={!downloadArtwork?.value || gen} onClick={download}><Download className="h-4 w-4" />WebP</Button>
          </div>
        </div>
        <div className="flex justify-end border-t pt-4"><Button disabled={busy || gen || !draft} onClick={save}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save to {name}</Button></div>
      </DialogContent>
    </Dialog>
    <ClothingCreator projectId={projectId} entryId={entryId} name={name} properties={properties} onCommit={onCommit} show={showClothing} onShowChange={setShowClothing} outfitRequest={outfitRequest} />
  </section>;
}
