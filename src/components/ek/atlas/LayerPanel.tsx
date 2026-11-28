import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Lock, Unlock, ArrowUp, ArrowDown, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { qk, useUpdateLayer, type Layer } from "@/lib/ek/api";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ARCHETYPES, archetype } from "@/lib/ek/lenses";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const PRESETS: Record<string, string[] | null> = {
  All: null,
  Political: ["political", "settlements"],
  Geography: ["natural", "biomes", "settlements"],
  Trade: ["infrastructure", "settlements"],
  Mystic: ["magical", "settlements"],
};

export function LayerPanel({ projectId, layers, showChildren, setShowChildren }: { projectId: string; layers: Layer[]; showChildren: boolean; setShowChildren: (v: boolean) => void }) {
  const upd = useUpdateLayer(projectId);
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [cat, setCat] = useState("custom");
  async function add(e: React.FormEvent) {
    e.preventDefault(); const a = archetype(cat); const n = name.trim() || a.label;
    const { error } = await supabase.from("overlay_layers").insert({ project_id: projectId, name: n, category: a.category, sort: layers.length, color: a.color });
    if (error) return toast.error(error.message);
    setName(""); setCat("custom"); qc.invalidateQueries({ queryKey: qk.layers(projectId) });
  }
  function move(i: number, d: number) {
    const j = i + d; if (j < 0 || j >= layers.length) return;
    upd.mutate({ id: layers[i].id, sort: layers[j].sort }); upd.mutate({ id: layers[j].id, sort: layers[i].sort });
  }
  function preset(cats: string[] | null) { layers.forEach((l) => { const v = !cats || cats.includes(l.category) || l.category === "custom"; if (v !== l.visible) upd.mutate({ id: l.id, visible: v }); }); }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">{Object.entries(PRESETS).map(([k, v]) => <button key={k} onClick={() => preset(v)} className="rounded-full border px-3 py-1 text-xs hover:border-primary">{k} view</button>)}</div>
      <ul className="space-y-1">
        {layers.map((l, i) => (
          <li key={l.id} className="rounded-md border p-2">
            <div className="flex items-center gap-1.5">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: l.color }} />
              <span className="min-w-0 flex-1 truncate text-sm" title={archetype(l.category).hint}>{l.name}</span>
              <button aria-label="Toggle visibility" onClick={() => upd.mutate({ id: l.id, visible: !l.visible })} className="grid h-8 w-8 place-items-center rounded hover:bg-accent">{l.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4 text-muted-foreground" />}</button>
              <button aria-label="Toggle lock" onClick={() => upd.mutate({ id: l.id, locked: !l.locked })} className="grid h-8 w-8 place-items-center rounded hover:bg-accent">{l.locked ? <Lock className="h-4 w-4 text-primary" /> : <Unlock className="h-4 w-4 text-muted-foreground" />}</button>
              <button aria-label="Move up" onClick={() => move(i, -1)} className="grid h-8 w-6 place-items-center rounded hover:bg-accent"><ArrowUp className="h-3.5 w-3.5" /></button>
              <button aria-label="Move down" onClick={() => move(i, 1)} className="grid h-8 w-6 place-items-center rounded hover:bg-accent"><ArrowDown className="h-3.5 w-3.5" /></button>
            </div>
            {l.visible && <Slider className="mt-2 px-1" value={[l.opacity]} min={0.1} max={1} step={0.05} onValueChange={([v]) => qc.setQueryData<Layer[]>(qk.layers(projectId), (o) => o?.map((x) => (x.id === l.id ? { ...x, opacity: v } : x)))} onValueCommit={([v]) => upd.mutate({ id: l.id, opacity: v })} />}
          </li>
        ))}
        <li className="flex items-center gap-2 rounded-md border p-2 text-sm"><span className="flex-1">Child map outlines</span>
          <button aria-label="Toggle child maps" onClick={() => setShowChildren(!showChildren)} className="grid h-8 w-8 place-items-center rounded hover:bg-accent">{showChildren ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4 text-muted-foreground" />}</button></li>
      </ul>
      <form onSubmit={add} className="space-y-2"><p className="eyebrow">New layer</p>
        <Select value={cat} onValueChange={setCat}><SelectTrigger aria-label="Layer type"><SelectValue /></SelectTrigger>
          <SelectContent>{ARCHETYPES.map((a) => <SelectItem key={a.category} value={a.category}>{a.label}</SelectItem>)}</SelectContent></Select>
        <p className="text-xs text-muted-foreground">{archetype(cat).hint}</p>
        <div className="flex gap-2"><Input placeholder={archetype(cat).label} value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" size="icon" variant="secondary" aria-label="Add layer"><Plus className="h-4 w-4" /></Button></div></form>
    </div>
  );
}
