import {TokenCircle} from "@/components/ek/TokenCircle";
import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Flame } from "@/components/ek/SparkIcon";
import { useEffect, useState } from "react";
import { Loader2, Save, Stamp, Trash2 } from "lucide-react";
import { streamImage } from "@/lib/ek/ai/stream-image";
import { useStyles } from "@/lib/ek/ai/map-gen-client";
import { BUILTIN_STYLES, DEFAULT_STYLE_REF } from "@/lib/ek/map-styles";
import { SparkSelect } from "./SparkGenerationControls";
import {TENCENT_IMAGE_MODEL} from "@/lib/ek/ai/cloud-artwork-models";
import { TOKEN_SIZE,TOKEN_ENGINES,tokenEngineSettings,type TokenEngine, tokenPath, tokenProperties, tokenStyle } from "@/lib/ek/token";
import { useMyRole, useSignedUrl, type Property } from "@/lib/ek/api";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { artworkSources, isWorldArtworkPath, type ArtworkSource } from "@/lib/ek/artwork-reference";
import { useLoreGallery } from "@/lib/ek/lore-gallery";
import { toast } from "sonner";
import { ArtworkReferences } from "./ArtworkReferences";
import { LoreTokenBadge } from "./LoreToken";

// Presentation aliases only: canonical style refs and rulebooks remain unchanged.
const TOKEN_ART_NAMES: Record<string, string> = {
  "builtin:parchment": "Sepia ink illustration",
  "builtin:painted": "Painted fantasy illustration",
  "builtin:topographic": "Fine-line shaded illustration",
  "builtin:modern": "Clean flat illustration",
  "builtin:sketch": "Graphite sketch",
  "builtin:satellite": "Naturalistic realism",
};

/** Export a 256px WebP. Opaque Tencent output is cropped to a circle with alpha outside it. */
async function toToken(source: string, requireTransparency = false,circularCrop=false): Promise<Blob> {
  const img = new Image(); img.src = source; await img.decode();
  const c = document.createElement("canvas"); c.width = TOKEN_SIZE; c.height = TOKEN_SIZE;
  const ctx = c.getContext("2d"); if (!ctx) throw new Error("Could not prepare the token.");
  if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 32_000_000) throw new Error("Use an image under 32 megapixels.");
  const scale = TOKEN_SIZE / (circularCrop?Math.min(img.naturalWidth,img.naturalHeight):Math.max(img.naturalWidth,img.naturalHeight));
  const width = Math.round(img.naturalWidth * scale);
  const height = Math.round(img.naturalHeight * scale);
  ctx.imageSmoothingQuality = "high";
  if(circularCrop){ctx.save();ctx.beginPath();ctx.arc(TOKEN_SIZE/2,TOKEN_SIZE/2,TOKEN_SIZE/2-1,0,2*Math.PI);ctx.clip();}
  ctx.drawImage(img, (TOKEN_SIZE - width) / 2, (TOKEN_SIZE - height) / 2, width, height);
  if(circularCrop)ctx.restore();
  const pixels = ctx.getImageData(0, 0, TOKEN_SIZE, TOKEN_SIZE).data;
  let visible = false;
  let transparent = false;
  for (let i = 3; i < pixels.length; i += 4) {
    visible ||= pixels[i] > 12;
    transparent ||= pixels[i] < 12;
    if (visible && transparent) break;
  }
  if (!visible) throw new Error("This image has no visible artwork.");
  if (requireTransparency && !transparent) throw new Error("Spark returned an opaque square. Try a new token.");
  return new Promise((resolve, reject) => c.toBlob((blob) => {
    if (blob?.type === "image/webp") resolve(blob);
    else reject(new Error("This browser could not export the token as WebP."));
  }, "image/webp", 0.9));
}

export function TokenCreator({ launchRequest = 0, projectId, entryId, name, type = "", coverPath, properties, onCommit, onBeforeGenerate }: { launchRequest?: number; projectId: string; type?: string; entryId: string; name: string; coverPath?: string | null; properties: Property[]; onCommit: (p: Property[]) => Promise<void>; onBeforeGenerate?: () => Promise<void> }) {
  const { data: styles = BUILTIN_STYLES } = useStyles(projectId);
  const { data: role } = useMyRole(projectId);
  const canEdit = role === "owner" || role === "editor";
  const path = tokenPath(properties); const { data: url } = useSignedUrl(path);
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState("spark");
  useEffect(() => {
    if (launchRequest > 0) { setError(""); setOpen(true); }
  }, [launchRequest]);
  const [styleRef, setStyleRef] = useState(tokenStyle(properties) ?? DEFAULT_STYLE_REF);
  const resolvedStyleRef = styles.some((style) => style.ref === styleRef) ? styleRef : DEFAULT_STYLE_REF;
  const [useReferences, setUseReferences] = useState(true);
  const [engine,setEngine]=useState<TokenEngine>("auto");
  const engineSettings=tokenEngineSettings(engine);
  const [brief, setBrief] = useState("");
  const [frame, setFrame] = useState<string>();
  const [draft, setDraft] = useState<{ url: string; styleRef?: string }>();
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { if (draft) URL.revokeObjectURL(draft.url); }, [draft]);

  async function generate() {
    if (!canEdit) return;
    setGenerating(true); setError(""); setFrame(undefined); setDraft(undefined);
    try {
      await onBeforeGenerate?.();
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Please sign in again.");
      let final: string | undefined;
      await streamImage("/api/generate-token", { project_id: projectId, entry_id: entryId, brief, style_ref: resolvedStyleRef, use_references: useReferences,engine }, (img, isFinal) => { setFrame(img); if (isFinal) final = img; }, undefined, { Authorization: `Bearer ${data.session.access_token}` });
      if (!final) throw new Error("Spark did not finish this token.");
      setDraft({ url: URL.createObjectURL(await toToken(final, true,engineSettings.circularCrop)), styleRef: resolvedStyleRef }); setFrame(undefined);
    } catch (e) { setError((e as Error).message); setFrame(undefined); }
    finally { setGenerating(false); }
  }
  async function prepareArtwork(file: Blob) {
    if (!["image/png", "image/webp", "image/jpeg"].includes(file.type) || file.size > 12 * 1024 * 1024) {
      throw new Error("Choose a PNG, WebP or JPEG image up to 12 MB.");
    }
    const objectUrl = URL.createObjectURL(file);
    try { setDraft({ url: URL.createObjectURL(await toToken(objectUrl)) }); }
    finally { URL.revokeObjectURL(objectUrl); }
  }

  async function importToken(file?: File) {
    if (!file || !canEdit) return;
    setBusy(true); setError("");
    try { await prepareArtwork(file); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function useSavedArtwork(art: ArtworkSource) {
    if (!canEdit || !isWorldArtworkPath(projectId, art.path)) return;
    setBusy(true); setError("");
    try {
      const { data, error } = await supabase.storage.from("project-files").download(art.path);
      if (error || !data) throw new Error("This entry’s artwork could not be loaded.");
      await prepareArtwork(data);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!draft || !canEdit) return;
    setBusy(true); let uploaded: string | undefined;
    try {
      const blob = await (await fetch(draft.url)).blob();
      uploaded = `${projectId}/tokens/${entryId}/${crypto.randomUUID()}.webp`;
      const { error } = await supabase.storage.from("project-files").upload(uploaded, blob, { contentType: "image/webp" });
      if (error) throw error;
      await onCommit(tokenProperties(properties, uploaded, draft.styleRef));
      toast.success(`Token assigned to ${name}`); setOpen(false); setDraft(undefined);
    } catch (e) { if (uploaded) await supabase.storage.from("project-files").remove([uploaded]); setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!canEdit) return;
    setBusy(true);
    try { await onCommit(tokenProperties(properties)); toast.success("Token removed"); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  const preview = frame ?? draft?.url ?? url;
  if (!canEdit) return null;
  return <section className="space-y-3">
    <p className="eyebrow">Token</p>
    <LoreTokenBadge properties={properties} type={type} name={name} diameter="preview" className="mx-auto"/>
    {!path && <p className="text-center text-xs text-muted-foreground">This entry uses its default icon until you assign a token.</p>}
    <p className="text-xs text-muted-foreground">This token replaces the default icon in supported lore views, search, relationships and linked Atlas markers.</p>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" onClick={() => { setError(""); setOpen(true); }}><Stamp className="h-4 w-4" />{path ? "Edit token" : "Create token"}</Button>
      {path && <Button variant="ghost" size="icon" aria-label="Remove token" disabled={busy} onClick={remove}><Trash2 className="h-4 w-4" /></Button>}
    </div>
    <Dialog open={open} onOpenChange={(v) => { if (!busy && !generating) setOpen(v); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-auto">
        <DialogHeader><DialogTitle className="font-display text-2xl">Token</DialogTitle><DialogDescription>{name} · {TOKEN_SIZE} × {TOKEN_SIZE} WebP · Reusable entry icon</DialogDescription></DialogHeader>
        <div className="grid gap-6 md:grid-cols-[1fr_240px]">
          <div className="heraldry-preview relative grid min-h-56 place-items-center rounded-md border">
            <TokenCircle diameter="large">{preview ? <img src={preview} alt="Token preview" className={`h-full w-full object-contain transition-[filter] ${frame ? "blur-xl" : "blur-0"}`} /> : <Stamp className="h-14 w-14 text-muted-foreground" />}</TokenCircle>
            {generating && <span role="status" className="absolute bottom-3 flex items-center gap-2 bg-background px-3 py-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Generating token…</span>}
          </div>
          <div className="min-w-0 space-y-3">
            <Tabs value={source} onValueChange={setSource}>
              <TabsList className="grid h-auto w-full grid-cols-3">
                <TabsTrigger value="spark" className="min-h-9 px-1 text-xs" disabled={generating || busy}>Spark</TabsTrigger>
                <TabsTrigger value="saved" className="min-h-9 px-1 text-xs" disabled={generating || busy}>Saved art</TabsTrigger>
                <TabsTrigger value="upload" className="min-h-9 px-1 text-xs" disabled={generating || busy}>Upload</TabsTrigger>
              </TabsList>
              <TabsContent value="spark" className="space-y-3">
                <SparkSelect label="Generation engine" value={engine} disabled={generating||busy} onChange={value=>{const selected=TOKEN_ENGINES.find(e=>e===value);if(selected)setEngine(selected);}} hint={engine===TENCENT_IMAGE_MODEL?"Tencent generates a square image at 1K. Forge & Ink crops it to a 256px circular WebP with transparent corners. The background inside the circle is retained.":"GPT Image creates an isolated token with a transparent background. Spark Lite/Thinking selects the existing model."}><option value="auto">Automatic · GPT Image (transparent)</option><option value={TENCENT_IMAGE_MODEL}>Tencent HY Image 3.5 Preview</option></SparkSelect>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={useReferences} disabled={generating || busy} onChange={(event) => setUseReferences(event.target.checked)} />
                  Use saved reference artwork
                </label>
                {open && useReferences && <ArtworkReferences projectId={projectId} entryId={entryId} />}
                <div className="space-y-1.5"><Label htmlFor="token-art-style">Token art style</Label>
                  <Select value={resolvedStyleRef} onValueChange={setStyleRef} disabled={generating}>
                    <SelectTrigger id="token-art-style" aria-label="Token art style"><SelectValue /></SelectTrigger>
                    <SelectContent>{styles.map((s) => <SelectItem key={s.ref} value={s.ref}>{TOKEN_ART_NAMES[s.ref] ?? s.name}</SelectItem>)}</SelectContent>
                  </Select></div>
                <div className="space-y-1.5"><Label htmlFor="token-brief">Details (optional)</Label>
                  <Textarea id="token-brief" value={brief} maxLength={2000} disabled={generating} onChange={(e) => setBrief(e.target.value)} placeholder="A recognisable silhouette, distinctive colours or signature features…" className="min-h-28" /></div>
                <SparkButton actions={["token"]} variant="spark" onClick={generate} disabled={generating || busy} className="w-full"><Flame className="h-4 w-4" />{draft ? "Generate another" : "Generate with Spark"}</SparkButton>
              </TabsContent>
              <TabsContent value="saved">
                {open && source === "saved" && <SavedTokenArtwork projectId={projectId} entryId={entryId}
                  coverPath={coverPath} properties={properties} disabled={busy} onPick={useSavedArtwork} />}
              </TabsContent>
              <TabsContent value="upload">
                <label className="block space-y-1 text-xs font-medium">
                  <span>PNG, WebP or JPEG up to 12 MB</span>
                  <input className="block w-full text-sm" type="file" accept="image/png,image/webp,image/jpeg" disabled={generating || busy}
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      void importToken(file);
                    }} />
                </label>
              </TabsContent>
            </Tabs>
            {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
          </div>
        </div>
        <div className="flex justify-end border-t pt-4"><Button disabled={busy || generating || !draft} onClick={save}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Assign to {name}</Button></div>
      </DialogContent>
    </Dialog>
  </section>;
}

function SavedTokenArtwork({ projectId, entryId, coverPath, properties, disabled, onPick }: {
  projectId: string; entryId: string; coverPath?: string | null; properties: Property[];
  disabled: boolean; onPick: (art: ArtworkSource) => Promise<void>;
}) {
  const [visible, setVisible] = useState(12);
  const { data: gallery, isPending, isError } = useLoreGallery(projectId, entryId);
  const sources = artworkSources({ cover_path: coverPath, properties }, gallery)
    .filter(({ path }) => path !== tokenPath(properties) && isWorldArtworkPath(projectId, path));
  return <div className="space-y-2">
    {isPending && <p role="status" className="text-xs text-muted-foreground">Loading this entry’s artwork…</p>}
    {isError && <p role="alert" className="text-xs text-destructive">The gallery could not be loaded.</p>}
    {!isPending && !isError && !sources.length && <p className="text-xs text-muted-foreground">This entry has no saved artwork yet.</p>}
    {sources.length > 0 && <div className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto md:grid-cols-2">
      {sources.slice(0, visible).map((art) => <SavedTokenTile key={art.path} art={art} disabled={disabled} onPick={onPick} />)}
    </div>}
    {sources.length > visible && <Button type="button" size="sm" variant="ghost" onClick={() => setVisible((count) => count + 12)}>Show more artwork</Button>}
  </div>;
}

function SavedTokenTile({ art, disabled, onPick }: {
  art: ArtworkSource; disabled: boolean; onPick: (art: ArtworkSource) => Promise<void>;
}) {
  const { data: url } = useSignedUrl(art.path);
  return <button type="button" className="grid min-w-0 gap-1 rounded border p-1 text-xs hover:bg-accent disabled:opacity-50"
    aria-label={`Use ${art.label} as token`} disabled={disabled} onClick={() => void onPick(art)}>
    {url ? <img src={url} alt="" className="h-16 w-full object-contain" loading="lazy" />
      : <Stamp aria-hidden className="my-5 size-6 justify-self-center text-muted-foreground" />}
    <span className="truncate">{art.label}</span>
  </button>;
}
