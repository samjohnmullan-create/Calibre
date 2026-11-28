import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Map as MapIcon } from "lucide-react";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { supabase } from "@/integrations/supabase/client";
import { useLoreIndex, useMaps } from "@/lib/ek/api";
import { typeDef } from "@/lib/ek/lore-types";

export function SearchPalette({ projectId, open, onOpenChange }: { projectId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const { data: lore = [] } = useLoreIndex(projectId, open);
  const { data: maps = [] } = useMaps(projectId, open);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); onOpenChange(!open); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  // full-text over body content for longer queries
  const { data: deep = [] } = useQuery({
    queryKey: ["fts", projectId, q], enabled: open && q.trim().length > 2,
    queryFn: async () => {
      const { data } = await supabase.from("lore_entries").select("id").eq("project_id", projectId)
        .textSearch("search", q.trim().split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, "") + ":*").filter((w) => w.length > 2).join(" & "), { config: "simple" }).limit(30);
      return (data ?? []).map((d) => d.id);
    },
  });

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return lore.slice(0, 12);
    return lore.filter((e) =>
      e.name.toLowerCase().includes(s) || (e.summary ?? "").toLowerCase().includes(s) ||
      e.tags.some((t) => t.toLowerCase().includes(s)) || typeDef(e.type).label.toLowerCase().includes(s) || deep.includes(e.id),
    ).slice(0, 40);
  }, [q, lore, deep]);
  const mapResults = maps.filter((m) => q && m.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8);

  function go(fn: () => void) { onOpenChange(false); setQ(""); fn(); }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search people, places, factions, maps…" value={q} onValueChange={setQ} />
      <CommandList>
        <CommandEmpty>Nothing found.</CommandEmpty>
        {mapResults.length > 0 && (
          <CommandGroup heading="Maps">
            {mapResults.map((m) => (
              <CommandItem key={m.id} value={"map-" + m.id + m.name} onSelect={() => go(() => navigate({ to: "/p/$projectId/atlas/$mapId", params: { projectId, mapId: m.id } }))}>
                <MapIcon className="mr-2 h-4 w-4" />{m.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading={q ? "Lore" : "Recent"}>
          {results.map((e) => {
            const T = typeDef(e.type);
            return (
              <CommandItem key={e.id} value={e.id + e.name} onSelect={() => go(() => navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: e.id } }))}>
                <T.icon className="mr-2 h-4 w-4 text-muted-foreground" />
                <span className="truncate">{e.name}</span>
                <span className="ml-auto text-xs text-muted-foreground">{T.label}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
