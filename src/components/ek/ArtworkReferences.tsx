import { useEntry, useSignedUrl } from "@/lib/ek/api";
import { artworkSources, type ArtworkSource } from "@/lib/ek/artwork-reference";
import { useLoreGallery } from "@/lib/ek/lore-gallery";

function Reference({ source }: { source: ArtworkSource }) {
  const { data: url } = useSignedUrl(source.path);
  return <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-md border bg-muted/20" title={source.label}>
    {url && <img src={url} alt={source.label} className="h-full w-full object-contain" />}
  </div>;
}

export function ArtworkReferences({ projectId, entryId }: { projectId: string; entryId: string }) {
  const { data: entry } = useEntry(entryId);
  const { data: gallery = [], error } = useLoreGallery(projectId, entryId);
  const sources = artworkSources(entry ?? {}, gallery);
  if (error) return <p role="alert" className="text-xs text-destructive">Reference artwork could not be loaded.</p>;
  if (!sources.length) return null;
  return <div className="space-y-2">
    <p className="eyebrow">References · {sources.length}</p>
    <div className="flex gap-2 overflow-x-auto pb-1">{sources.map((source) => <Reference key={source.path} source={source} />)}</div>
  </div>;
}