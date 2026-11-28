import { SparkButton } from "@/components/ek/SparkButton";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Pencil, Wand2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { deriveStyle } from "@/lib/ek/ai/maps-ai.functions";
import { downscale, useStyles } from "@/lib/ek/ai/map-gen-client";
import type { StyleDef, StyleRules } from "@/lib/ek/map-styles";
import type { MapRow } from "@/lib/ek/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

/** Style chooser with "copy the parent map's look" and duplicate/edit of rulebooks. */
export function StylePicker({ projectId, value, onChange, parent, parentUrl }: {
  projectId: string; value: string; onChange: (ref: string) => void; parent?: MapRow | null; parentUrl?: string | null;
}) {
  const { data: styles = [] } = useStyles(projectId);
  const qc = useQueryClient();
  const derive = useServerFn(deriveStyle);
  const [editing, setEditing] = useState<{ id: string | null; name: string; rules: StyleRules; version: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = styles.find((s) => s.ref === value);
  const parentHasStyle = parent?.style_ref && styles.some((s) => s.ref === parent.style_ref);

  async function copyParent() {
    if (!parent || !parentUrl) return;
    setBusy(true);
    try {
      const r = await derive({ data: { mapId: parent.id, imageDataUrl: await downscale(parentUrl, 1024) } });
      if (!r.ok) throw new Error(r.error);
      setEditing({ id: null, name: `${parent.name} style`, rules: r.rules, version: 1 });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function save() {
    if (!editing) return;
    setBusy(true);
    try {
      let id = editing.id;
      if (id) {
        const { error } = await supabase.from("map_styles").update({ name: editing.name, rules: editing.rules as never, version: editing.version + 1 }).eq("id", id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("map_styles").insert({ project_id: projectId, name: editing.name, rules: editing.rules as never, source_map_id: parent && !parent.style_ref ? parent.id : null }).select("id").single();
        if (error) throw error; id = data.id;
        if (parent && !parent.style_ref) await supabase.from("maps").update({ style_ref: id }).eq("id", parent.id);
      }
      await qc.invalidateQueries({ queryKey: ["mapStyles", projectId] });
      qc.invalidateQueries({ queryKey: ["maps", projectId] });
      onChange(id!); setEditing(null); toast.success("Style saved");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  const edit = (s: StyleDef) => setEditing({ id: s.builtin ? null : s.ref, name: s.builtin ? `${s.name} (custom)` : s.name, rules: structuredClone(s.rules), version: s.version });
  const R = editing?.rules;
  const setR = (patch: Partial<StyleRules>) => editing && setEditing({ ...editing, rules: { ...editing.rules, ...patch } });

  return (
    <div className="space-y-2">
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-11"><SelectValue placeholder="Choose a style" /></SelectTrigger>
        <SelectContent>{styles.map((s) => <SelectItem key={s.ref} value={s.ref}>{s.name}{s.ref === parent?.style_ref ? " · parent's style" : ""}</SelectItem>)}</SelectContent>
      </Select>
      {cur && <div className="flex items-center gap-1.5">{Object.values(cur.rules.palette).map((c, i) => <span key={i} className="h-4 w-4 rounded-full border" style={{ background: c }} />)}
        <button type="button" onClick={() => edit(cur)} className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">{cur.builtin ? <><Copy className="h-3 w-3" />Duplicate & edit</> : <><Pencil className="h-3 w-3" />Edit rules</>}</button></div>}
      {parent && parentUrl && !parentHasStyle && (
        <SparkButton actions={["text"]} type="button" variant="outline" size="sm" disabled={busy} onClick={copyParent}><Wand2 className="mr-1.5 h-3.5 w-3.5" />{busy ? "Studying the map…" : `Copy ${parent.name}'s look`}</SparkButton>
      )}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>Style rulebook</DialogTitle></DialogHeader>
          {editing && R && (
            <div className="space-y-3 text-sm">
              <div className="space-y-1"><Label>Name</Label><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
              <div><Label>Palette</Label><div className="mt-1 grid grid-cols-5 gap-2">{(Object.keys(R.palette) as (keyof StyleRules["palette"])[]).map((k) => (
                <label key={k} className="text-center text-xs text-muted-foreground"><input type="color" value={R.palette[k]} onChange={(e) => setR({ palette: { ...R.palette, [k]: e.target.value } })} className="h-9 w-full cursor-pointer rounded border bg-transparent" />{k}</label>))}</div></div>
              {(["linework", "terrain", "texture", "view", "notes"] as const).map((k) => (
                <div key={k} className="space-y-1"><Label className="capitalize">{k}</Label><Textarea rows={2} value={R[k]} onChange={(e) => setR({ [k]: e.target.value })} /></div>
              ))}
              <div className="space-y-1"><Label>Never include (one per line)</Label><Textarea rows={3} value={R.forbidden.join("\n")} onChange={(e) => setR({ forbidden: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} /></div>
            </div>
          )}
          <DialogFooter><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button disabled={busy || !editing?.name.trim()} onClick={save}>Save style</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
