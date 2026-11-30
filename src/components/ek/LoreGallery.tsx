import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, Save, Trash2, ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { MAX_UPLOAD_BYTES, readImageSize, useSignedUrl } from "@/lib/ek/api";
import { identityPaths } from "@/lib/ek/character-identity";
import { artworkSources, type ArtworkEntry } from "@/lib/ek/artwork-reference";
import { galleryKey, useLoreGallery } from "@/lib/ek/lore-gallery";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

function GalleryPicture({ path, label, expanded = false }: { path: string; label: string; expanded?: boolean }) {
  const { data: url, isError } = useSignedUrl(path);
  if (isError) return <span className="p-3 text-xs text-destructive">Image unavailable</span>;
  return url ? <img src={url} alt={label} loading={expanded ? "eager" : "lazy"} className={expanded ? "max-h-[55dvh] w-full object-contain" : "h-full w-full object-contain"} /> : <Loader2 aria-label="Loading image" className="h-5 w-5 animate-spin text-muted-foreground" />;
}

export function LoreGallery({ projectId, entryId, name, entry, canEdit, onCover }: {
  projectId: string; entryId: string; name: string; entry: ArtworkEntry; canEdit: boolean; onCover: (path: string) => Promise<void>;
}) {
  const qc = useQueryClient();
  const { data: gallery = [], isLoading, error, refetch } = useLoreGallery(projectId, entryId);
  const sources = artworkSources(entry, gallery);
  const canonical = new Set([...artworkSources(entry).map((s) => s.path), ...identityPaths(entry.properties)]);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [failure, setFailure] = useState("");
  const index = sources.findIndex((s) => s.path === selectedPath);
  const selected = sources[index];
  const row = gallery.find((g) => g.storage_path === selectedPath);
  function select(path: string) { setSelectedPath(path); setCaption(gallery.find((g) => g.storage_path === path)?.caption ?? ""); setFailure(""); }
  function step(delta: number) { const next = sources[(index + delta + sources.length) % sources.length]; if (next) select(next.path); }
  async function refresh() { await qc.invalidateQueries({ queryKey: galleryKey(entryId) }); }
  async function upload(files: FileList | null) {
    if (!files?.length || !canEdit) return;
    setBusy(true); setFailure("");
    try {
      for (const file of Array.from(files)) {
        if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > MAX_UPLOAD_BYTES) throw new Error("Use PNG, JPG or WebP images under 25 MB.");
        await readImageSize(file);
        const path = `${projectId}/gallery/${entryId}/${crypto.randomUUID()}.${file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1]}`;
        const { error: uploadError } = await supabase.storage.from("project-files").upload(path, file, { contentType: file.type });
        if (uploadError) throw uploadError;
        const { error: saveError } = await supabase.from("lore_gallery_images").insert({ project_id: projectId, lore_entry_id: entryId, storage_path: path, caption: file.name.replace(/\.[^.]+$/, "").slice(0, 500) }).select("id").single();
        if (saveError) { await supabase.storage.from("project-files").remove([path]); throw saveError; }
      }
      toast.success("Gallery images saved");
    } catch (e) { setFailure((e as Error).message); }
    finally { await refresh(); setBusy(false); if (input.current) input.current.value = ""; }
  }
  async function saveCaption() {
    if (!row || !canEdit) return;
    setBusy(true); setFailure("");
    try {
      const { error } = await supabase.from("lore_gallery_images").update({ caption }).eq("id", row.id).eq("lore_entry_id", entryId).eq("project_id", projectId).select("id").single();
      if (error) throw error;
      await refresh(); toast.success("Caption saved");
    } catch (e) { setFailure((e as Error).message); } finally { setBusy(false); }
  }
  async function remove() {
    if (!row || !canEdit || canonical.has(row.storage_path)) return;
    setBusy(true); setFailure("");
    try {
      const { error } = await supabase.from("lore_gallery_images").delete().eq("id", row.id).eq("lore_entry_id", entryId).eq("project_id", projectId).select("id").single();
      if (error) throw error;
      // Do not delete bytes: another canonical entry, revision or placement may still reference them.
      await refresh(); setSelectedPath(null); toast.success("Removed from gallery");
    } catch (e) { setFailure((e as Error).message); } finally { setBusy(false); }
  }
  async function makeCover() {
    if (!selected || !canEdit) return;
    setBusy(true); setFailure("");
    try { await onCover(selected.path); await refresh(); toast.success("Cover updated"); }
    catch (e) { setFailure((e as Error).message); } finally { setBusy(false); }
  }
  return <section id="gallery" aria-label="Gallery" className="scroll-mt-20 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-2xl">Gallery <span className="font-body text-sm text-muted-foreground">{sources.length || ""}</span></h2>
      {canEdit && <><input ref={input} aria-label="Upload gallery images" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => void upload(e.target.files)} />
        <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <ImagePlus />}Add images</Button></>}
    </div>
    {error ? <div className="flex items-center gap-2 text-sm text-destructive">Gallery could not be loaded.<Button variant="ghost" size="sm" onClick={() => void refetch()}>Retry</Button></div>
      : isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading gallery…</p>
      : sources.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{sources.map((s) => {
        const label = gallery.find((g) => g.storage_path === s.path)?.caption || s.label;
        return <figure key={s.path} className="min-w-0">
          <Button variant="ghost" aria-label={`View ${label}`} onClick={() => select(s.path)} className="grid aspect-[4/3] h-auto w-full place-items-center overflow-hidden rounded-md border bg-muted/20 p-2"><GalleryPicture path={s.path} label={label} /></Button>
          <figcaption className="mt-1 break-words text-xs text-muted-foreground">{label}</figcaption>
        </figure>;
      })}</div> : <p className="text-sm text-muted-foreground">No artwork yet.</p>}
    {failure && !selected && <p role="alert" className="text-sm text-destructive">{failure}</p>}
    <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open && !busy) setSelectedPath(null); }}>
      <DialogContent className="max-h-[90dvh] max-w-4xl overflow-auto" onKeyDown={(e) => { if (e.target instanceof HTMLTextAreaElement || busy) return; if (e.key === "ArrowLeft") step(-1); if (e.key === "ArrowRight") step(1); }}>
        <DialogHeader><DialogTitle className="break-words font-display text-2xl">{name} · Gallery</DialogTitle><DialogDescription>{index + 1} / {sources.length}{selected ? ` · ${selected.label}` : ""}</DialogDescription></DialogHeader>
        {selected && <div className="grid min-h-40 place-items-center rounded-md bg-muted/20"><GalleryPicture path={selected.path} label={caption || selected.label} expanded /></div>}
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="icon" title="Previous image" aria-label="Previous image" disabled={busy || sources.length < 2} onClick={() => step(-1)}><ChevronLeft /></Button>
          <span className="text-sm text-muted-foreground">{index + 1} / {sources.length}</span>
          <Button variant="outline" size="icon" title="Next image" aria-label="Next image" disabled={busy || sources.length < 2} onClick={() => step(1)}><ChevronRight /></Button>
        </div>
        {canEdit && row ? <div className="space-y-2"><Textarea aria-label="Image caption" value={caption} maxLength={500} disabled={busy} onChange={(e) => setCaption(e.target.value)} rows={2} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={busy || caption === row.caption} onClick={saveCaption}><Save />Save caption</Button>
            <Button variant="outline" size="sm" disabled={busy || selectedPath === entry.cover_path} onClick={makeCover}><ImageIcon />Use as cover</Button>
            {!canonical.has(row.storage_path) && <AlertDialog><AlertDialogTrigger asChild><Button variant="ghost" size="icon" title="Remove from gallery" aria-label="Remove from gallery" disabled={busy} className="text-destructive"><Trash2 /></Button></AlertDialogTrigger>
              <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove this image from the gallery?</AlertDialogTitle><AlertDialogDescription>Existing artwork and map placements are not changed.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void remove()}>Remove</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
            </AlertDialog>}
          </div></div> : caption ? <p className="text-sm">{caption}</p> : null}
        {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      </DialogContent>
    </Dialog>
  </section>;
}