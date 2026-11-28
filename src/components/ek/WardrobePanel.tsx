import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Flame } from "@/components/ek/SparkIcon";
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Shirt, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Property } from "@/lib/ek/api";
import { CLOTHING_MATERIALS, CLOTHING_OCCASIONS } from "@/lib/ek/clothing";
import { WARDROBE_SLOTS, mergeWardrobe, saveWardrobe, wardrobeOf, type WardrobeDesign, type WardrobeSlot } from "@/lib/ek/wardrobe";
import { suggestWardrobe } from "@/lib/ek/ai/culture.functions";
import { FILL_ACTION } from "@/lib/ek/artwork-generation";
import { toast } from "sonner";

export function WardrobePanel({ entryId, properties, onChange, onGenerate, hasFigure }: { entryId: string; properties: Property[]; onChange: (p: Property[]) => void; onGenerate: () => void; hasFigure: boolean }) {
  const [slot, setSlot] = useState<WardrobeSlot>("torso");
  const [busy, setBusy] = useState(false);
  const latest = useRef(properties); latest.current = properties;
  const suggest = useServerFn(suggestWardrobe);
  const design = wardrobeOf(properties);
  function update(patch: Partial<WardrobeDesign>) { onChange(saveWardrobe(latest.current, { ...wardrobeOf(latest.current), ...patch })); }
  function describe(value: string) { update({ slots: { ...wardrobeOf(latest.current).slots, [slot]: value } }); }
  async function fill() {
    setBusy(true);
    try {
      const result = await suggest({ data: { entryId, design } });
      if (!result.ok) throw new Error(result.error);
      onChange(saveWardrobe(latest.current, mergeWardrobe(wardrobeOf(latest.current), result.slots)));
      toast.success("Outfit suggestions ready");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  const selected = WARDROBE_SLOTS.find(s => s.id === slot);
  return <section className="space-y-4 border-t pt-5" aria-label="Culture wardrobe">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 font-display text-2xl"><Shirt className="h-5 w-5 text-primary" />Wardrobe</h3>
      <SparkButton actions={[FILL_ACTION]} size="sm" variant="spark" disabled={busy} onClick={fill}>{busy ? <Loader2 className="animate-spin" /> : <Flame />}Fill empty slots with Spark</SparkButton>
    </div>
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {WARDROBE_SLOTS.map(s => <Button key={s.id} variant={slot === s.id ? "secondary" : "outline"} aria-pressed={slot === s.id} onClick={() => setSlot(s.id)} className="h-14 min-w-0 flex-col gap-0.5 px-2">
        <span>{s.label}</span><span className="text-[10px] font-normal text-muted-foreground">{design.slots[s.id] === "None" ? "None" : design.slots[s.id] ? "Designed" : "Unspecified"}</span>
      </Button>)}
    </div>
    <div className="space-y-2">
      <div className="flex items-center justify-between"><Label htmlFor={`wardrobe-${entryId}`}>{selected?.label}</Label><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => describe("None")}>None</Button><Button size="icon" variant="ghost" aria-label="Clear selected wardrobe slot" onClick={() => describe("")}><X /></Button></div></div>
      <Textarea id={`wardrobe-${entryId}`} aria-label={`${selected?.label} clothing`} value={design.slots[slot] ?? ""} maxLength={500} onChange={e => describe(e.target.value)} placeholder="Garment, shape, material, colour and ornament…" />
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><Label>Occasion</Label><Select value={design.occasion} onValueChange={occasion => update({ occasion })}><SelectTrigger aria-label="Wardrobe occasion"><SelectValue /></SelectTrigger><SelectContent>{CLOTHING_OCCASIONS.map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><Label>Materials</Label><Select value={design.material} onValueChange={material => update({ material })}><SelectTrigger aria-label="Wardrobe materials"><SelectValue /></SelectTrigger><SelectContent>{CLOTHING_MATERIALS.map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select></div>
    </div>
    <div className="space-y-2"><Label htmlFor={`wardrobe-direction-${entryId}`}>Outfit direction</Label><Textarea id={`wardrobe-direction-${entryId}`} value={design.brief} maxLength={2000} onChange={e => update({ brief: e.target.value })} placeholder="Shared motifs, climate, cultural traditions…" /></div>
    <SparkButton actions={["image"]} variant="spark" onClick={onGenerate} disabled={!hasFigure || busy}><Flame />Generate outfit on figure</SparkButton>
    {!hasFigure && <p className="text-sm text-muted-foreground">No saved figure</p>}
  </section>;
}
