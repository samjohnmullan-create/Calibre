import type { ReferenceSheetLaunch } from "@/lib/ek/spark-activity";
import { ReferenceSheetStudio } from "./ReferenceSheetStudio";
import { IdentityViewGenerator } from "./IdentityViewGenerator";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Fingerprint, ImageIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSignedUrl, type Property } from "@/lib/ek/api";
import { galleryKey, useLoreGallery } from "@/lib/ek/lore-gallery";
import { artworkSources, isWorldArtworkPath } from "@/lib/ek/artwork-reference";
import { identitySlots, identityFields, identityValue, identityPaths, type IdentitySlot } from "@/lib/ek/character-identity";
import { Textarea } from "@/components/ui/textarea";

function IdentityPicture({ path, label }: { path: string; label: string }) {
  const { data: url, isError } = useSignedUrl(path || null);
  return <div className="grid aspect-[4/3] sm:aspect-[3/4] place-items-center overflow-hidden rounded-md border bg-muted/20">
    {url ? <img src={url} alt={label} className="h-full w-full object-contain" loading="lazy" /> : isError ? <span className="p-2 text-xs text-destructive">Image unavailable</span> : path ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImageIcon className="h-7 w-7 text-muted-foreground" />}
  </div>;
}
export function CharacterIdentitySheet({ sheetLaunch, projectId, entryId, name, coverPath, properties, readOnly, canGenerate, onChange, onBeforePin, onApprove }: {
  sheetLaunch?: ReferenceSheetLaunch;
  projectId: string; entryId: string; name:string; coverPath: string | null; properties: Property[]; readOnly: boolean; canGenerate: boolean;
  onApprove: (key: IdentitySlot, value: string) => Promise<void>;
  onChange: (key: string, value: string) => void; onBeforePin: () => Promise<void>;
}) {
  const qc = useQueryClient();
  const { data: gallery = [], isPending, error } = useLoreGallery(projectId, entryId);
  const [busy, setBusy] = useState(false);
  const [expanded,setExpanded]=useState(false);
  const sources = artworkSources({ cover_path: coverPath, properties }, gallery).filter(s => isWorldArtworkPath(projectId,s.path));
  const paths = identityPaths(properties);
  async function pin(key: string, path: string) {
    if (readOnly || busy) return;
    if (!path) { onChange(key,""); return; }
    if (!sources.some(s => s.path === path)) return;
    setBusy(true);
    try {
      await onBeforePin();
      // Preserve a gallery link to the existing bytes even if the cover changes later.
      if (!gallery.some(row => row.storage_path === path)) {
        const { error } = await supabase.from("lore_gallery_images").upsert({ project_id:projectId, lore_entry_id:entryId, storage_path:path, caption:"Identity reference" }, { onConflict:"lore_entry_id,storage_path", ignoreDuplicates:true });
        if (error) throw error;
        await qc.invalidateQueries({queryKey:galleryKey(entryId)});
      }
      onChange(key,path);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not pin the reference. Try again."); }
    finally { setBusy(false); }
  }
  async function approveGenerated(key: IdentitySlot, blob: Blob) {
    if (readOnly || identityValue(properties,key)) throw new Error("This slot is already pinned. Clear it before replacing.");
    await onBeforePin();
    const extension=blob.type==="image/jpeg"?"jpg":blob.type==="image/webp"?"webp":"png";
    const path=projectId+"/gallery/"+entryId+"/"+crypto.randomUUID()+"."+extension;
    const {error:uploadError}=await supabase.storage.from("project-files").upload(path,blob,{contentType:blob.type});
    if(uploadError) throw uploadError;
    const {error:galleryError}=await supabase.from("lore_gallery_images").insert({project_id:projectId,lore_entry_id:entryId,storage_path:path,caption:"Identity · "+(identitySlots.find(s=>s.key===key)?.label??"View")});
    if(galleryError){await supabase.storage.from("project-files").remove([path]);throw galleryError;}
    await qc.invalidateQueries({queryKey:galleryKey(entryId)});
    await onApprove(key,path);
    toast.success("Identity reference approved");
  }
  return <section id="identity-sheet-content" className="scroll-mt-20 space-y-3 rounded-lg border bg-card p-3 sm:p-4" aria-label="Character identity sheet">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-display text-xl"><Fingerprint className="h-5 w-5 text-primary" />Character identity</h2>
      <span className="text-xs text-muted-foreground">{paths.length}/4 unique reference images</span>
      <button type="button" aria-expanded={expanded} className="rounded border px-3 py-1 text-sm" onClick={()=>setExpanded(v=>!v)}>{expanded?"Hide identity details":"Show identity details"}</button>
      {!readOnly && <ReferenceSheetStudio launch={sheetLaunch} projectId={projectId} entryId={entryId} name={name} properties={properties} sources={sources} onBeforeGenerate={onBeforePin} />}
    </div>
    {expanded && <>
    <p className="text-sm text-muted-foreground">Save the character’s permanent appearance. Spark prioritises these pinned images in automatic portrait reference mode, rather than the latest cover or unrelated gallery art. Manual selection still overrides them.</p>
    {error && <p role="alert" className="text-sm text-destructive">Gallery could not be loaded.</p>}
    {!readOnly && !isPending && !sources.length && <p className="text-sm text-muted-foreground">Upload images in Gallery or generate a cover to begin pinning views.</p>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {identitySlots.map(slot => {
        const path = identityValue(properties,slot.key);
        const available = sources.some(s => s.path === path);
        return <div key={slot.key} className="min-w-0 space-y-2">
          <IdentityPicture path={available ? path : ""} label={slot.label} />
          <label className="block text-xs font-medium" htmlFor={slot.key}>{slot.label}</label>
          {!readOnly && <select id={slot.key} className="w-full rounded-md border bg-background p-2 text-xs" disabled={busy || isPending || !!error} value={path} onChange={e=>void pin(slot.key,e.target.value)}>
            <option value="">Not pinned</option>
            {path && !available && <option value={path}>Missing reference</option>}
            {sources.map(s=><option key={s.path} value={s.path}>{s.label}</option>)}
          </select>}
          {!readOnly && canGenerate && !path && <IdentityViewGenerator projectId={projectId} entryId={entryId} slot={slot.key} label={slot.label} sources={sources} preferredPath={identityValue(properties,"_identity_face") || coverPath || ""} onBeforeGenerate={onBeforePin} onApprove={approveGenerated} />}
          {path && !available && <p className="text-xs text-destructive">Reference missing. Reassign or clear it.</p>}
        </div>;
      })}
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      {identityFields.map(field => <div key={field.key} className="space-y-1">
        <label htmlFor={field.key} className="text-sm font-medium">{field.label}</label>
        {readOnly ? <p className="text-sm text-muted-foreground whitespace-pre-wrap">{identityValue(properties,field.key) || "Not recorded"}</p> : <Textarea id={field.key} value={identityValue(properties,field.key)} maxLength={500} rows={2} placeholder="Optional canonical details" onChange={e=>onChange(field.key,e.target.value)} />}
      </div>)}
    </div>
    <p className="text-xs text-muted-foreground">These notes describe stable traits, not clothing or poses. Generating new artwork never changes the sheet automatically. Results still depend on the chosen image model.</p>
    </>}
  </section>;
}
