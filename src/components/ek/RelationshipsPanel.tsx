import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createRelationship, qk, useLoreIndex, useRelationships } from "@/lib/ek/api";
import { REL_TYPES, relLabel } from "@/lib/ek/lore-types";
import { LoreTokenBadge } from "./LoreToken";
import { EntryPicker } from "./EntryPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

export function RelationshipsPanel({ projectId, entryId, compact, onOpen, readOnly }: { projectId: string; entryId: string; compact?: boolean; onOpen?: (id: string) => void; readOnly?: boolean }) {
  const { data: rels = [] } = useRelationships(projectId);
  const { data: lore = [] } = useLoreIndex(projectId);
  const qc = useQueryClient();
  const name = (id: string) => lore.find((e) => e.id === id)?.name ?? "Unknown";
  const mine = rels.filter((r) => r.source_id === entryId || r.target_id === entryId);
  const [open, setOpen] = useState(false);
  const [relType, setRelType] = useState("located_within");
  const [dir, setDir] = useState<"out" | "in">("out");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");

  async function add(other: { id: string }) {
    try {
      await createRelationship({
        project_id: projectId, rel_type: relType,
        source_id: dir === "out" ? entryId : other.id, target_id: dir === "out" ? other.id : entryId,
        valid_from: from ? Number(from) : null, valid_to: to ? Number(to) : null,
      });
      qc.invalidateQueries({ queryKey: qk.rels(projectId) }); setOpen(false); setFrom(""); setTo("");
    } catch (e) { toast.error((e as Error).message); }
  }
  async function remove(id: string) {
    const { error } = await supabase.from("entity_relationships").delete().eq("id", id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: qk.rels(projectId) });
  }
  const opposite = (r: (typeof mine)[number]) => (r.source_id === entryId ? r.target_id : r.source_id);

  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="eyebrow">Relationships</p>
        {!readOnly && <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild><Button size="sm" variant="ghost" className="h-8"><Plus className="mr-1 h-3.5 w-3.5" />Add</Button></PopoverTrigger>
          <PopoverContent className="w-80" align="end">
            <div className="mb-2 flex gap-2">
              <Select value={dir} onValueChange={(v) => setDir(v as "out" | "in")}>
                <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="out">This</SelectItem><SelectItem value="in">Other</SelectItem></SelectContent>
              </Select>
              <Select value={relType} onValueChange={setRelType}>
                <SelectTrigger className="flex-1"><SelectValue /></SelectTrigger>
                <SelectContent>{REL_TYPES.map((r) => <SelectItem key={r.key} value={r.key}>{r.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <p className="mb-2 text-xs text-muted-foreground">{dir === "out" ? `This entry ${relLabel(relType, false)} …` : `… ${relLabel(relType, false)} this entry`}</p>
            <div className="mb-2 flex gap-2"><Input placeholder="From year" inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} /><Input placeholder="To year" inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            <EntryPicker entries={lore} exclude={[entryId]} onPick={add} />
          </PopoverContent>
        </Popover>}
      </div>
      {mine.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No connections yet.</p>}
      <ul className="mt-2 space-y-1">
        {mine.map((r) => {
          const incoming = r.target_id === entryId;
          const other = opposite(r);
          return (
            <li key={r.id} className="group flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">{relLabel(r.rel_type, incoming)}</span>
              {(() => { const o = lore.find((e) => e.id === other); return <LoreTokenBadge properties={o?.properties} type={o?.type ?? ""} name={name(other)} />; })()}
              {onOpen ? <button className="truncate text-primary hover:underline" onClick={() => onOpen(other)}>{name(other)}</button>
                : <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: other }} className="truncate text-primary hover:underline">{name(other)}</Link>}
              {(r.valid_from !== null || r.valid_to !== null) && <span className="text-xs text-muted-foreground">({r.valid_from ?? "…"}–{r.valid_to ?? "…"})</span>}
              {!compact && !readOnly && <button aria-label="Remove relationship" onClick={() => remove(r.id)} className="ml-auto opacity-60 hover:opacity-100 md:opacity-0 md:group-hover:opacity-100"><X className="h-3.5 w-3.5" /></button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
