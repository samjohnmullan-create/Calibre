import { kmPerPixel } from "@/lib/ek/atlas-map-scale";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Ruler } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { qk, type MapRow } from "@/lib/ek/api";
import { WORLD_SIZES, fmtDist, niceLength, spanOf, UNITS, TRAVEL, fmtDays } from "@/lib/ek/distance";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** Cartographic scale bar: picks a round distance that fits ~140px at the current zoom. */
export function ScaleBar({ spanKm, W, k,equatorial=false }: { spanKm: number; W: number; k: number;equatorial?:boolean }) {
  const kmPerPx = kmPerPixel(spanKm, W * k);
  if (!kmPerPx) return null;
  const len = niceLength(kmPerPx * 140);
  if (!len) return null;
  const px = len / kmPerPx;
  return (
    <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-md bg-popover/90 px-2.5 py-1.5 shadow-panel atlas-scale" aria-label="Scale bar">
      <div className="flex h-2 border-x-2 border-b-2 border-foreground/80" style={{ width: px }}><div className="w-1/2 bg-foreground/70" /></div>
      <p className="mt-0.5 text-center text-[10px] tabular-nums">{fmtDist(len)} · {fmtDist(len, "mi")}{equatorial?" · equator":""}</p>
    </div>
  );
}

/** World size chooser; saving sets this map's own span (children inherit automatically). */
export function WorldSize({ projectId, map, maps, compact }: { projectId: string; map: MapRow; maps: MapRow[]; compact?: boolean }) {
  const qc = useQueryClient();
  const inherited = map.span_km ? null : spanOf(map.id, maps);
  const [custom, setCustom] = useState(""); const [unit, setUnit] = useState("km");
  async function save(km: number | null) {
    const { error } = await supabase.from("maps").update({ span_km: km }).eq("id", map.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: qk.maps(projectId) }); toast.success(km ? `Map is ${fmtDist(km)} across` : "Size cleared");
  }
  return (
    <div className={cn(!compact && "px-2 py-2")}>
      <p className="eyebrow flex items-center gap-1.5"><Ruler className="h-3.5 w-3.5" />Map width</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {map.span_km ? <>Set to <b>{fmtDist(Number(map.span_km))}</b> left to right.</> : inherited ? <>About <b>{fmtDist(inherited)}</b>, worked out from the map above.</> : "Choose a size to unlock distances, a scale bar and travel times."}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-1">
        {WORLD_SIZES.map((s) => (
          <button key={s.id} type="button" title={s.hint} onClick={() => save(s.km)} className={cn("rounded-md border px-2 py-1.5 text-left text-xs hover:bg-accent", Number(map.span_km) === s.km && "border-primary bg-primary/10")}>
            {s.label}<span className="block text-[10px] text-muted-foreground">{fmtDist(s.km)}</span></button>
        ))}
      </div>
      <form className="mt-2 flex gap-1" onSubmit={(e) => { e.preventDefault(); const v = Number(custom); const u = UNITS.find((x) => x.id === unit)!; if (v > 0) save(v / u.perKm); }}>
        <input type="number" min={0} step="any" placeholder="Custom" value={custom} onChange={(e) => setCustom(e.target.value)} className="h-8 w-20 rounded-md border bg-transparent px-2 text-xs" />
        <select value={unit} onChange={(e) => setUnit(e.target.value)} className="h-8 rounded-md border bg-popover px-1 text-xs">{UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}</select>
        <Button type="submit" size="sm" variant="secondary" className="h-8">Set</Button>
        {map.span_km && <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => save(null)}>Clear</Button>}
      </form>
    </div>
  );
}

/** Route length + journey times for the inspector. */
export function RouteDistance({ km, water }: { km: number; water?: boolean }) {
  const modes = TRAVEL.filter((t) => !!t.water === !!water);
  return (
    <div className="rounded-lg border p-3">
      <p className="eyebrow">Distance</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{fmtDist(km)} <span className="text-sm font-normal text-muted-foreground">· {fmtDist(km, "mi")} · {fmtDist(km, "lg")}</span></p>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-0.5 text-sm">{modes.map((t) => <div key={t.id} className="contents"><dt className="text-muted-foreground">{t.label}</dt><dd className="tabular-nums">{fmtDays(km / t.kmPerDay)}</dd></div>)}</dl>
    </div>
  );
}
