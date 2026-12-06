import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
import { ArrowUpRight, MapPin } from "lucide-react";
import { useEntryFeatures, useLoreIndex } from "@/lib/ek/api";
import { typeDef } from "@/lib/ek/lore-types";
import { EntryArtwork } from "./EntryArtwork";
import { Button } from "@/components/ui/button";

/** Quick card for an @-linked entry, shown while hovering a link so writers keep their place. */
export function MentionPreview({ projectId, entryId, rect, onOpen, onEnter, onLeave }: {
  projectId: string; entryId: string; rect: DOMRect; onOpen: (id: string) => void; onEnter: () => void; onLeave: () => void;
}) {
  const { data: lore = [] } = useLoreIndex(projectId);
  const { data: features = [] } = useEntryFeatures(entryId);
  const e = lore.find((x) => x.id === entryId);
  if (!e) return null;
  const T = typeDef(e.type);
  const width = 288;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  const below = rect.bottom + 260 < window.innerHeight;
  const props = (Array.isArray(e.properties) ? (e.properties as { key: string; value: string }[]) : []).filter((p) => p.value && !p.key.startsWith("_") && p.value.length < 60).slice(0, 3);
  return (
    <div role="dialog" aria-label={`Preview of ${e.name}`} onMouseEnter={onEnter} onMouseLeave={onLeave}
      style={{ left, width, ...(below ? { top: rect.bottom + 6 } : { bottom: window.innerHeight - rect.top + 6 }) }}
      className="fixed z-[90] rounded-lg border bg-popover p-4 text-popover-foreground shadow-lg">
      <EntryArtwork entry={e} />
      <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><LoreEntryIcon type={e.type} properties={e.properties} className="size-6"/>{T.label}
        {e.start_year !== null && <span className="ml-auto">{e.start_year}{e.end_year !== null ? `–${e.end_year}` : ""}</span>}</div>
      <p className="mt-1 font-display text-xl leading-snug">{e.name}</p>
      {e.summary && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{e.summary}</p>}
      {props.length > 0 && <dl className="mt-2 space-y-0.5 text-xs">{props.map((p) => <div key={p.key} className="flex gap-2"><dt className="text-muted-foreground">{p.key}</dt><dd className="truncate">{p.value}</dd></div>)}</dl>}
      <div className="mt-3 flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => onOpen(e.id)}><ArrowUpRight />Open</Button>
        {features.length > 0 && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5" />On {features.length} map{features.length > 1 ? "s" : ""}</span>}
      </div>
    </div>
  );
}
