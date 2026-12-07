import {speciesArtworkSources} from "@/lib/ek/species-group-artwork";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { useEntry, useSignedUrl } from "@/lib/ek/api";
import { artworkSources, isWorldArtworkPath, normalizeReferenceSelection, moveReferenceFirst, type ArtworkSource } from "@/lib/ek/artwork-reference";
import { prioritizeIdentity } from "@/lib/ek/character-identity";
import { useLoreGallery } from "@/lib/ek/lore-gallery";
import type { TencentFaceCrop } from "@/lib/ek/ai/cloud-artwork-models";
import { TencentFaceCropEditor } from "./TencentFaceCrop";

function Reference({ source, rank, onToggle, disabled }: { source: ArtworkSource; rank?: number; onToggle?: () => void; disabled?: boolean }) {
  const { data: url } = useSignedUrl(source.path);
  const tile = <div className="relative grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-md border bg-muted/20">
    {url && <img src={url} alt={source.label} loading="lazy" decoding="async" className="h-full w-full object-contain" />}
    {rank !== undefined && <span className="absolute left-0 top-0 rounded-br bg-primary px-1.5 text-xs font-bold text-primary-foreground">{rank}</span>}
  </div>;
  if (!onToggle) return <div title={source.label}>{tile}</div>;
  return <button type="button" disabled={disabled} onClick={onToggle} aria-pressed={rank !== undefined} aria-label={source.label + (rank ? ", selected " + rank : ", not selected")} className="flex w-20 shrink-0 flex-col items-center gap-1 rounded border p-1 text-xs disabled:opacity-50">
    {tile}<span className="w-full truncate">{source.label}</span>
  </button>;
}

export function ArtworkReferences({ projectId, entryId, selection, onSelection, limit = 4, disabled = false, excludePaths, crop, onCrop }: { projectId: string; entryId: string; selection?: string[]; onSelection?: (paths: string[] | undefined) => void; limit?: number; disabled?: boolean; excludePaths?: string[]; crop?: TencentFaceCrop; onCrop?: (crop?: TencentFaceCrop, paths?: string[]) => void }) {
  const [visible,setVisible]=useState(8);
  const { data: entry, isPending: entryLoading, error: entryError } = useEntry(entryId);
  const { data: gallery = [], error, isPending } = useLoreGallery(projectId, entryId);
  const orderedGallery = onSelection ? [...gallery].sort((a,b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)) : gallery;
  const candidates = artworkSources(entry ?? {}, orderedGallery).filter((source) => !excludePaths?.includes(source.path));
  const sources=entry?.type==="species"?speciesArtworkSources(candidates,entry.properties):candidates;
  if (error || entryError) return <p role="alert" className="text-xs text-destructive">Reference artwork could not be loaded.</p>;
  if (isPending || entryLoading) return <p className="text-xs text-muted-foreground">Loading reference artwork…</p>;
  if (!sources.length) return onSelection ? <p className="text-xs text-muted-foreground">{excludePaths?.length ? "No other saved reference artwork is available." : "No saved artwork for this lore entry yet. You can still generate from its lore."}</p> : null;
  const picked = selection ?? (onSelection && entry && ["character","ruler"].includes(entry.type) ? prioritizeIdentity(sources,entry.properties) : sources).slice(0, limit).map(s => s.path);
  const primary = sources.find(source => source.path === picked[0]);
  const validPicked=normalizeReferenceSelection(sources,picked,limit);
  const invalid=validPicked.length!==picked.length;
  const displayed=onSelection?[...sources.filter(s=>picked.includes(s.path)),...sources.filter(s=>!picked.includes(s.path)).slice(0,visible)]:sources.slice(0,visible);
  return <div className="space-y-2">
    <p className="eyebrow">References · {onSelection ? picked.length + "/" + limit : sources.length}</p>
    {onSelection && <>
      <p className="text-xs text-muted-foreground">Tap images to choose references. Selection 1 is primary; remove and reselect an image to change its order.</p>
      <div className="flex flex-wrap gap-1"><Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>onSelection(undefined)}>Automatic</Button><Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>onSelection(normalizeReferenceSelection(sources,[...validPicked,...sources.map(s=>s.path)],limit))}>Fill available slots</Button><Button type="button" size="sm" variant="ghost" disabled={disabled||!picked.length} onClick={()=>onSelection([])}>Clear</Button>{invalid&&<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>onSelection(validPicked)}>Fix selection</Button>}</div>
      {validPicked.length>1&&<label className="block text-xs font-medium">Primary reference<select className="mt-1 min-h-11 w-full rounded-md border bg-background px-2 text-sm" value={validPicked[0]} disabled={disabled} onChange={e=>onSelection(moveReferenceFirst(validPicked,e.target.value))}>{validPicked.map((path,i)=><option key={path} value={path}>{i+1}. {sources.find(s=>s.path===path)?.label}</option>)}</select></label>}
      {selection?.some(path => !sources.some(s => s.path === path)) && <p role="alert" className="text-xs text-destructive">A selected image is missing. Use Fix selection or choose again.</p>}
    </>}
    <div className="flex gap-2 overflow-x-auto pb-1">{displayed.map(source => {
      const index = picked.indexOf(source.path);
      return <Reference key={source.path} source={source} rank={onSelection && index >= 0 ? index + 1 : undefined} disabled={disabled || (index < 0 && picked.length >= limit)} onToggle={onSelection ? () => onSelection(index >= 0 ? picked.filter(p => p !== source.path) : [...picked, source.path]) : undefined} />;
    })}</div>
    {sources.length>displayed.length&&<button type="button" className="text-xs underline" onClick={()=>setVisible(n=>n+8)}>Show more references</button>}
    {onCrop && primary && <TencentFaceCropEditor key={primary.path} path={primary.path} disabled={disabled} applied={crop?.path === primary.path}
      onChange={jpeg => onCrop(jpeg ? { path: primary.path, jpeg } : undefined, picked)} />}
    {onSelection && picked.length === 0 && <p role="alert" className="text-xs text-destructive">Select at least one image, or switch to lore-only generation.</p>}
  </div>;
}


export function PortraitRoleArtworkPicker({ projectId, entryId, role, value, excludePath, disabled, onChange }: {
  projectId: string; entryId: string; role: "style" | "pose"; value: string; excludePath?: string; disabled: boolean; onChange: (path: string) => void;
}) {
  const { data: entry, isError: entryError } = useEntry(entryId);
  const { data: gallery, isError: galleryError, isPending } = useLoreGallery(projectId, entryId);
  const sources = artworkSources(entry ?? {}, gallery).filter(({ path }) => path !== excludePath && isWorldArtworkPath(projectId, path));
  const id = `portrait-${role}-reference`;
  return <div className="space-y-1">
    <label className="block text-sm font-medium" htmlFor={id}>{role === "style" ? "Style reference" : "Pose reference"}</label>
    <select id={id} value={value} disabled={disabled || isPending}
      className="min-h-10 w-full rounded border bg-background p-2 text-sm" onChange={(event) => onChange(event.target.value)}>
      <option value="">None</option>
      {value && !sources.some(({ path }) => path === value) && <option value={value}>Reference unavailable</option>}
      {sources.map((source, index) => <option key={source.path} value={source.path}>{index + 1}. {source.label}</option>)}
    </select>
    <p className="text-xs text-muted-foreground">
      {entryError || galleryError ? "Saved artwork could not be loaded." : role === "style" ? "Guides lighting and palette within your chosen art medium." : "Guides body position and gesture."}
    </p>
  </div>;
}
