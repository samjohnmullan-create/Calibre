import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { typeDef } from "@/lib/ek/lore-types";
import type { LoreEntry } from "@/lib/ek/api";

export function EntryPicker({ entries, onPick, exclude = [], autoFocus }: {
  entries: Pick<LoreEntry, "id" | "name" | "type" | "summary">[]; onPick: (e: Pick<LoreEntry, "id" | "name" | "type">) => void; exclude?: string[]; autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => entries.filter((e) => !exclude.includes(e.id) && e.name.toLowerCase().includes(q.toLowerCase())).slice(0, 30), [entries, q, exclude]);
  return (
    <div>
      <Input autoFocus={autoFocus} placeholder="Search this world's lore…" value={q} onChange={(e) => setQ(e.target.value)} className="h-11" />
      <div className="mt-2 max-h-64 overflow-y-auto">
        {list.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">No matching entries.</p>}
        {list.map((e) => {
          const T = typeDef(e.type);
          return (
            <button key={e.id} type="button" onClick={() => onPick(e)} className="flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left hover:bg-accent">
              <T.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm">{e.name}</span><span className="block truncate text-xs text-muted-foreground">{T.label}{e.summary ? ` · ${e.summary}` : ""}</span></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
