import {orderedDisplayLayers,layerMove,sharedLayerPreset} from "@/lib/ek/atlas-display";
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

export function LayerPanel({ projectId, layers, showChildren, setShowChildren, canEdit=true }: { projectId: string; layers: Layer[]; showChildren: boolean; setShowChildren: (v: boolean) => void; canEdit?:boolean }) {
  const upd = useUpdateLayer(projectId);
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [cat, setCat] = useState("custom"),[query,setQuery]=useState(""),[adding,setAdding]=useState(false);
  const ordered=orderedDisplayLayers(layers),shown=orderedDisplayLayers(layers,query);
  async function add(e: React.FormEvent) {
    e.preventDefault(); if(!canEdit||adding)return;setAdding(true); const a = archetype(cat); const n = name.trim() || a.label;
    const { error } = await supabase.from("overlay_layers").insert({ project_id: projectId, name: n, category: a.category, sort: layers.length, color: a.color });
    setAdding(false);if (error) return toast.error(error.message);
    setName(""); setCat("custom"); qc.invalidateQueries({ queryKey: qk.layers(projectId) });
  }
  const [applying,setApplying]=useState(false);
  async function apply(patches:({id:string;sort:number}|{id:string;visible:boolean})[]){if(!canEdit||applying||!patches.length)return;setApplying(true);try{for(const {id,...patch} of patches){const r=await supabase.from("overlay_layers").update(patch).eq("project_id",projectId).eq("id",id).select("id").single();if(r.error||!r.data)throw Error(r.error?.message??"Layer unavailable.");}}catch(e){toast.error("Some layer changes could not be saved. "+(e instanceof Error?e.message:"Review refreshed layers."));}finally{await qc.invalidateQueries({queryKey:qk.layers(projectId)});setApplying(false);}}
  function move(id:string,d:-1|1){void apply(layerMove(layers,id,d));}
  function preset(cats:string[]|null){if(!canEdit||!window.confirm("Change shared layer visibility for this world?"))return;void apply(sharedLayerPreset(layers,cats));}
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">{canEdit?"Visibility, opacity, locking and layer order are saved to the shared world.":"Shared layer settings are read-only."} Display lenses do not change these settings.</p><Input aria-label="Find overlay layer" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find layer…"/>
      {canEdit&&<details><summary className="cursor-pointer text-sm font-medium">Shared visibility presets</summary><div className="mt-2 flex flex-wrap gap-1.5">{Object.entries(PRESETS).map(([k,v])=><Button size="sm" variant="outline" key={k} disabled={applying} onClick={()=>preset(v)}>{k}</Button>)}</div></details>}
      <ul className="space-y-1">
        {shown.map(l => (
          <li key={l.id} className="rounded-md border p-2">
            <div className="flex items-center gap-1.5">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: l.color }} />
              <span className="min-w-0 flex-1 truncate text-sm" title={archetype(l.category).hint}>{l.name}</span>
              <button aria-label={(l.visible?"Hide ":"Show ")+l.name} disabled={!canEdit||applying||upd.isPending} onClick={() => upd.mutate({ id: l.id, visible: !l.visible })} className="grid h-10 w-10 place-items-center rounded hover:bg-accent disabled:opacity-50">{l.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4 text-muted-foreground" />}</button>
              <button aria-label={(l.locked?"Unlock ":"Lock ")+l.name} disabled={!canEdit||applying||upd.isPending} onClick={() => upd.mutate({ id: l.id, locked: !l.locked })} className="grid h-10 w-10 place-items-center rounded hover:bg-accent disabled:opacity-50">{l.locked ? <Lock className="h-4 w-4 text-primary" /> : <Unlock className="h-4 w-4 text-muted-foreground" />}</button>
              <button aria-label={"Move "+l.name+" up"} disabled={!canEdit||applying||upd.isPending||ordered[0]?.id===l.id} onClick={() => move(l.id, -1)} className="grid h-10 w-8 place-items-center rounded hover:bg-accent disabled:opacity-40"><ArrowUp className="h-3.5 w-3.5" /></button>
              <button aria-label={"Move "+l.name+" down"} disabled={!canEdit||applying||upd.isPending||ordered.at(-1)?.id===l.id} onClick={() => move(l.id, 1)} className="grid h-10 w-8 place-items-center rounded hover:bg-accent disabled:opacity-40"><ArrowDown className="h-3.5 w-3.5" /></button>
            </div>
            {l.visible && <Slider aria-label={l.name+" opacity"} disabled={!canEdit||applying} className="mt-2 px-1" value={[l.opacity]} min={0.1} max={1} step={0.05} onValueChange={([v]) => qc.setQueryData<Layer[]>(qk.layers(projectId), (o) => o?.map((x) => (x.id === l.id ? { ...x, opacity: v } : x)))} onValueCommit={([v]) => upd.mutate({ id: l.id, opacity: v })} />}
          </li>
        ))}
        <li className="flex items-center gap-2 rounded-md border p-2 text-sm"><span className="flex-1">Child map outlines</span>
          <button aria-label="Toggle child maps" onClick={() => setShowChildren(!showChildren)} className="grid h-8 w-8 place-items-center rounded hover:bg-accent">{showChildren ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4 text-muted-foreground" />}</button></li>
      </ul>
      {canEdit&&<form onSubmit={add} className="space-y-2"><p className="eyebrow">New layer</p>
        <Select value={cat} onValueChange={setCat}><SelectTrigger aria-label="Layer type"><SelectValue /></SelectTrigger>
          <SelectContent>{ARCHETYPES.map((a) => <SelectItem key={a.category} value={a.category}>{a.label}</SelectItem>)}</SelectContent></Select>
        <p className="text-xs text-muted-foreground">{archetype(cat).hint}</p>
        <div className="flex gap-2"><Input placeholder={archetype(cat).label} value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" size="icon" variant="secondary" aria-label="Add layer" disabled={adding||applying}><Plus className="h-4 w-4" /></Button></div></form>}
    </div>
  );
}
