import {PrivateThumbnail} from "@/components/ek/PrivateThumbnail";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, Save, Trash2, ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { MAX_UPLOAD_BYTES, readImageSize, useSignedUrl } from "@/lib/ek/api";
import { galleryLinkedPaths } from "@/lib/ek/gallery-cleanup";
import { artworkSources, type ArtworkEntry } from "@/lib/ek/artwork-reference";
import { galleryKey, useLoreGallery } from "@/lib/ek/lore-gallery";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

function GalleryPicture({ path, label, expanded = false }: { path: string; label: string; expanded?: boolean }) {
  const host=useRef<HTMLDivElement>(null);
  const [visible,setVisible]=useState(expanded);
  useEffect(()=>{if(expanded){setVisible(true);return;}if(!host.current || typeof IntersectionObserver==="undefined"){setVisible(true);return;}const observer=new IntersectionObserver(([item])=>setVisible(item.isIntersecting),{rootMargin:"200px"});observer.observe(host.current);return()=>observer.disconnect();},[expanded]);
  const { data: url, isError } = useSignedUrl(expanded&&visible?path:null);
  return <div ref={host} className="grid h-full w-full min-h-0 place-items-center overflow-hidden">{!expanded?<PrivateThumbnail path={path} alt={label} className="h-full w-full object-contain" fallback={<span className="text-xs text-muted-foreground">Preview</span>}/> : isError ? <span className="p-3 text-xs text-destructive">Image unavailable</span> : url ? <img src={url} alt={label} loading={expanded ? "eager" : "lazy"} decoding="async" className={expanded ? "max-h-[55dvh] w-full object-contain" : "h-full w-full object-contain"} /> : <Loader2 aria-label="Loading image" className="h-5 w-5 animate-spin text-muted-foreground" />}</div>;
}

export function LoreGallery({ projectId, entryId, name, entry, canEdit, onCover, onRemove, active = true }: {
  projectId: string; entryId: string; name: string; entry: ArtworkEntry; canEdit: boolean; active?: boolean; onCover: (path: string) => Promise<void>; onRemove: (paths:string[])=>Promise<void>;
}) {
  const qc = useQueryClient();
  const { data: gallery = [], isLoading, error, refetch } = useLoreGallery(projectId, entryId, active);
  const sources = useMemo(() => artworkSources({ cover_path: entry.cover_path, properties: entry.properties }, gallery), [entry.cover_path, entry.properties, gallery]);
  const canonical = useMemo(() => galleryLinkedPaths(entry.cover_path, entry.properties), [entry.cover_path, entry.properties]);
  const available = useMemo(() => new Set(sources.map(s => s.path)), [sources]);
  const byPath = useMemo(() => new Map(gallery.map(g => [g.storage_path, g])), [gallery]);
  const [limit,setLimit]=useState(8);
  const [selecting,setSelecting]=useState(false);
  const [picked,setPicked]=useState<string[]>([]);
  const chosen=picked.filter(path=>available.has(path));
  const selectedPaths = new Set(chosen);
  const linkedCount=chosen.filter(path=>canonical.has(path)).length;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [failure, setFailure] = useState("");
  const index = sources.findIndex((s) => s.path === selectedPath);
  const selected = sources[index];
  const row = selectedPath ? byPath.get(selectedPath) : undefined;
  function select(path: string) { setSelectedPath(path); setCaption(byPath.get(path)?.caption ?? ""); setFailure(""); }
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
  async function remove(paths:string[]) {
    if (!paths.length || !canEdit || busy) return;
    setBusy(true); setFailure("");
    try {
      await onRemove(paths);
      await refresh(); setSelectedPath(null);setPicked([]);setSelecting(false);toast.success(paths.length+" image(s) removed from gallery");
    } catch (e) { setFailure((e as Error).message); } finally { setBusy(false); }
  }
  async function makeCover() {
    if (!selected || !canEdit) return;
    setBusy(true); setFailure("");
    try { await onCover(selected.path); await refresh(); toast.success("Cover updated"); }
    catch (e) { setFailure((e as Error).message); } finally { setBusy(false); }
  }
  return <section aria-label="Gallery" className="min-w-0 scroll-mt-20 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-2xl">Gallery <span className="font-body text-sm text-muted-foreground">{sources.length || ""}</span></h2>
      {canEdit && <><input ref={input} aria-label="Upload gallery images" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => void upload(e.target.files)} />
        <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" className="min-h-11" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <ImagePlus />}Add images</Button>{sources.length>0&&<Button variant="outline" size="sm" className="min-h-11" disabled={busy} onClick={()=>{setSelecting(v=>!v);setPicked([]);}}>{selecting?"Cancel selection":"Select"}</Button>}</div></>}
    </div>
    {selecting&&canEdit&&<div className="flex flex-wrap items-center gap-2 rounded border p-2"><Button size="sm" variant="ghost" className="min-h-11" disabled={busy} onClick={()=>setPicked(chosen.length===sources.length?[]:sources.map(s=>s.path))}>{chosen.length===sources.length?"Clear selection":`Select all ${sources.length}`}</Button><span role="status" className="text-xs">{chosen.length} of {sources.length} selected{chosen.length>0&&sources.slice(limit).some(s=>selectedPaths.has(s.path))?" · includes images not shown":""}</span><AlertDialog><AlertDialogTrigger asChild><Button size="sm" variant="destructive" className="min-h-11" disabled={busy||!chosen.length}><Trash2/>Remove selected</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove {chosen.length} image(s)?</AlertDialogTitle><AlertDialogDescription>{linkedCount?linkedCount+" selected image(s) are linked as covers, identity views or other artwork. Those links will be cleared. ":""}Original files are retained to protect other uses and revisions.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={()=>void remove(chosen)}>Remove</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>}
    {error ? <div className="flex items-center gap-2 text-sm text-destructive">Gallery could not be loaded.<Button variant="ghost" size="sm" onClick={() => void refetch()}>Retry</Button></div>
      : isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading gallery…</p>
      : sources.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{sources.slice(0,limit).map((s) => {
        const label = byPath.get(s.path)?.caption || s.label;
        return <figure key={s.path} className="min-w-0">
          <Button variant="ghost" aria-label={`${selecting ? "Select" : "View"} ${label}`} disabled={busy} onClick={() => selecting?setPicked(old=>old.includes(s.path)?old.filter(p=>p!==s.path):[...old,s.path]):select(s.path)} aria-pressed={selecting?selectedPaths.has(s.path):undefined} className={"relative grid aspect-square h-auto w-full place-items-center overflow-hidden rounded-md border bg-muted/20 p-1 "+(selecting&&selectedPaths.has(s.path)?"ring-2 ring-primary":"")}><GalleryPicture path={s.path} label={label} />{selecting&&<span className="absolute left-1 top-1 rounded bg-background px-1 text-xs">{selectedPaths.has(s.path)?"✓":"○"}</span>}</Button>
          <figcaption className="mt-1 truncate text-xs text-muted-foreground">{label}{canonical.has(s.path)?" · Linked":""}</figcaption>
        </figure>;
      })}</div> : <p className="text-sm text-muted-foreground">No artwork yet.</p>}
    {sources.length>limit&&<Button size="sm" variant="outline" className="min-h-11 w-full" onClick={()=>setLimit(n=>n+8)}>Load more · {sources.length-limit} remaining</Button>}
    {failure && !selected && <p role="alert" className="text-sm text-destructive">{failure}</p>}
    <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open && !busy) setSelectedPath(null); }}>
      <DialogContent className="max-h-[92dvh] w-[calc(100%-1rem)] max-w-4xl overflow-auto overscroll-contain p-3 sm:p-6" onKeyDown={(e) => { if (e.target instanceof HTMLTextAreaElement || busy) return; if (e.key === "ArrowLeft") step(-1); if (e.key === "ArrowRight") step(1); }}>
        <DialogHeader><DialogTitle className="break-words font-display text-2xl">{name} · Gallery</DialogTitle><DialogDescription>{index + 1} / {sources.length}{selected ? ` · ${selected.label}` : ""}</DialogDescription></DialogHeader>
        {selected && <div className="grid min-h-40 place-items-center rounded-md bg-muted/20"><GalleryPicture path={selected.path} label={caption || selected.label} expanded /></div>}
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="icon" className="size-11" title="Previous image" aria-label="Previous image" disabled={busy || sources.length < 2} onClick={() => step(-1)}><ChevronLeft /></Button>
          <span className="text-sm text-muted-foreground">{index + 1} / {sources.length}</span>
          <Button variant="outline" size="icon" className="size-11" title="Next image" aria-label="Next image" disabled={busy || sources.length < 2} onClick={() => step(1)}><ChevronRight /></Button>
        </div>
        {canEdit && selected ? <div className="space-y-2">{row&&<Textarea aria-label="Image caption" value={caption} maxLength={500} disabled={busy} onChange={(e) => setCaption(e.target.value)} rows={2} />}
          <div className="flex flex-wrap gap-2">
            {row&&<Button variant="outline" size="sm" disabled={busy || caption === row.caption} onClick={saveCaption}><Save />Save caption</Button>}
            <Button variant="outline" size="sm" disabled={busy || selectedPath === entry.cover_path} onClick={makeCover}><ImageIcon />Use as cover</Button>
            <AlertDialog><AlertDialogTrigger asChild><Button variant="ghost" size="icon" title="Remove from gallery" aria-label="Remove from gallery" disabled={busy} className="text-destructive"><Trash2 /></Button></AlertDialogTrigger>
              <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove this image from the gallery?</AlertDialogTitle><AlertDialogDescription>{canonical.has(selected.path)?"This image is linked to the character. Removing it will clear its cover or pinned artwork links. ":""}Original file bytes are retained to protect other uses.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void remove([selected.path])}>Remove</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
            </AlertDialog>
          </div></div> : caption ? <p className="text-sm">{caption}</p> : null}
        {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      </DialogContent>
    </Dialog>
  </section>;
}