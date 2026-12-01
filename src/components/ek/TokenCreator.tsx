import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Flame } from "@/components/ek/SparkIcon";
import { useEffect, useState } from "react";
import { Loader2, Save, Stamp, Trash2 } from "lucide-react";
import { streamImage } from "@/lib/ek/ai/stream-image";
import { useStyles } from "@/lib/ek/ai/map-gen-client";
import { DEFAULT_STYLE_REF } from "@/lib/ek/map-styles";
import { TOKEN_SIZE, tokenPath, tokenProperties, tokenStyle } from "@/lib/ek/token";
import { useMyRole, useSignedUrl, type Property } from "@/lib/ek/api";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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

/** Downscale Spark's 1024px transparent render to a small WebP stamp. */
async function toToken(source: string): Promise<Blob> {
  const img = new Image(); img.src = source; await img.decode();
  const c = document.createElement("canvas"); c.width = TOKEN_SIZE; c.height = TOKEN_SIZE;
  const ctx = c.getContext("2d"); if (!ctx) throw new Error("Could not prepare the token.");
  ctx.imageSmoothingQuality = "high"; ctx.drawImage(img, 0, 0, TOKEN_SIZE, TOKEN_SIZE);
  return new Promise((res, rej) => c.toBlob((b) => b ? res(b) : rej(new Error("Could not export the token.")), "image/webp", 0.9));
}

export function TokenCreator({ launchRequest = 0, projectId, entryId, name, type = "", properties, onCommit, onBeforeGenerate }: { launchRequest?: number; projectId: string; type?: string; entryId: string; name: string; properties: Property[]; onCommit: (p: Property[]) => Promise<void>; onBeforeGenerate?: () => Promise<void> }) {
  const { data: styles = [] } = useStyles(projectId);
  const { data: role } = useMyRole(projectId);
  const canEdit = role === "owner" || role === "editor";
  const path = tokenPath(properties); const { data: url } = useSignedUrl(path);
  const [open, setOpen] = useState(false);
  useEffect(()=>{if(launchRequest>0)setOpen(true);},[launchRequest]);
  const [styleRef, setStyleRef] = useState(tokenStyle(properties) ?? DEFAULT_STYLE_REF);
  const [brief, setBrief] = useState("");
  const [frame, setFrame] = useState<string>();
  const [draft, setDraft] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { if (draft) URL.revokeObjectURL(draft); }, [draft]);

  async function generate() {
    if (!canEdit) return;
    setGenerating(true); setError(""); setFrame(undefined);
    try {
      await onBeforeGenerate?.();
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Please sign in again.");
      let final: string | undefined;
      await streamImage("/api/generate-token", { project_id: projectId, entry_id: entryId, brief, style_ref: styleRef }, (img, isFinal) => { setFrame(img); if (isFinal) final = img; }, undefined, { Authorization: `Bearer ${data.session.access_token}` });
      if (!final) throw new Error("Spark did not finish this token.");
      setDraft(URL.createObjectURL(await toToken(final))); setFrame(undefined);
    } catch (e) { setError((e as Error).message); setFrame(undefined); }
    finally { setGenerating(false); }
  }
  async function save() {
    if (!draft || !canEdit) return;
    setBusy(true); let uploaded: string | undefined;
    try {
      const blob = await (await fetch(draft)).blob();
      uploaded = `${projectId}/tokens/${entryId}/${crypto.randomUUID()}.webp`;
      const { error } = await supabase.storage.from("project-files").upload(uploaded, blob, { contentType: "image/webp" });
      if (error) throw error;
      await onCommit(tokenProperties(properties, uploaded, styleRef));
      toast.success(`Map token assigned to ${name}`); setOpen(false); setDraft(undefined);
    } catch (e) { if (uploaded) await supabase.storage.from("project-files").remove([uploaded]); setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!canEdit) return;
    setBusy(true);
    try { await onCommit(tokenProperties(properties)); toast.success("Map token removed"); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  const preview = frame ?? draft ?? url;
  if (!canEdit) return null;
  return <section className="space-y-3">
    <p className="eyebrow">Map token</p>
    {url ? <img src={url} alt={`${name} map token`} className="mx-auto h-20 w-20 object-contain" /> : <LoreTokenBadge type={type} name={name} className="mx-auto h-16 w-16" />}
    {!path && <p className="text-center text-xs text-muted-foreground">Generic token in use — create one with Spark for custom art.</p>}
    <p className="text-xs text-muted-foreground">A small stamp you can place on any map. Places it appears are listed under “On maps”.</p>
    <div className="flex flex-wrap gap-2">
      <SparkButton actions={["token"]} variant="spark" size="sm" onClick={() => { setError(""); setOpen(true); }}><Flame className="h-4 w-4" />{path ? "New token" : "Create token"}</SparkButton>
      {path && <Button variant="ghost" size="icon" aria-label="Remove map token" disabled={busy} onClick={remove}><Trash2 className="h-4 w-4" /></Button>}
    </div>
    <Dialog open={open} onOpenChange={(v) => { if (!busy && !generating) setOpen(v); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-auto">
        <DialogHeader><DialogTitle className="font-display text-2xl">Map token with Spark</DialogTitle><DialogDescription>{name} · {TOKEN_SIZE} × {TOKEN_SIZE} WebP · Transparent</DialogDescription></DialogHeader>
        <div className="grid gap-6 md:grid-cols-[1fr_240px]">
          <div className="heraldry-preview relative grid min-h-56 place-items-center rounded-md border">
            {preview ? <img src={preview} alt="Token preview" className={`h-48 w-48 object-contain transition-[filter] ${frame ? "blur-xl" : "blur-0"}`} /> : <Stamp className="h-14 w-14 text-muted-foreground" />}
            {generating && <span role="status" className="absolute bottom-3 flex items-center gap-2 bg-background px-3 py-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Spark is inking…</span>}
          </div>
          <div className="space-y-4">
            {open && <ArtworkReferences projectId={projectId} entryId={entryId} />}
            <div className="space-y-1.5"><Label htmlFor="token-art-style">Token art style</Label>
              <Select value={styleRef} onValueChange={setStyleRef} disabled={generating}>
                <SelectTrigger id="token-art-style" aria-label="Token art style"><SelectValue /></SelectTrigger>
                <SelectContent>{styles.map((s) => <SelectItem key={s.ref} value={s.ref}>{TOKEN_ART_NAMES[s.ref] ?? s.name}</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="space-y-1.5"><Label htmlFor="token-brief">Details (optional)</Label>
              <Textarea id="token-brief" value={brief} maxLength={2000} disabled={generating} onChange={(e) => setBrief(e.target.value)} placeholder="A heavy bunch of dusky purple grapes with two leaves…" className="min-h-28" /></div>
            <SparkButton actions={["token"]} variant="spark" onClick={generate} disabled={generating || busy} className="w-full"><Flame className="h-4 w-4" />{draft ? "Generate another" : "Generate with Spark"}</SparkButton>
            {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
          </div>
        </div>
        <div className="flex justify-end border-t pt-4"><Button disabled={busy || generating || !draft} onClick={save}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Assign to {name}</Button></div>
      </DialogContent>
    </Dialog>
  </section>;
}
