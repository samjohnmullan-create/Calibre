import { useState } from "react";
import { BookOpen, ChevronDown } from "lucide-react";
import type { Feature, Layer } from "@/lib/ek/api";
import { routeType } from "@/lib/ek/routes";
import { symbolOf } from "@/lib/ek/lenses";

/** Scribe's legend: built only from what is actually visible on the map right now. */
export function MapLegend({ features, layers, fogOn, embedded=false }: { features: Feature[]; layers: Layer[]; fogOn: boolean;embedded?:boolean }) {
  const [open, setOpen] = useState(false);
  const used = new Set(features.map((f) => f.layer_id));
  const ls = layers.filter((l) => used.has(l.id));
  const routes = [...new Set(features.filter((f) => f.kind === "line" && f.style.route).map((f) => f.style.route!))].map(routeType).filter(Boolean);
  const syms = [...new Set(features.filter((f) => f.kind === "marker" && f.style.icon).map((f) => f.style.icon!))].map(symbolOf).filter((x): x is NonNullable<typeof x> => !!x);
  if (!ls.length && !fogOn) return embedded?<p className="text-xs text-muted-foreground">No visible feature symbols in this view.</p>:null;
  return (
    <div className={embedded?"rounded-lg border":"absolute bottom-20 right-3 z-20 w-56 rounded-xl border bg-popover/95 shadow-panel backdrop-blur md:bottom-3"}>
      {!embedded&&<button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2 text-xs"><BookOpen className="h-3.5 w-3.5 text-primary" /><span className="eyebrow flex-1 text-left">Legend</span><ChevronDown className={`h-3.5 w-3.5 transition ${open ? "rotate-180" : ""}`} /></button>}
      {(embedded||open) && <div className="max-h-72 space-y-3 overflow-y-auto border-t px-3 py-2 text-xs">
        <ul className="space-y-1">{ls.map((l) => <li key={l.id} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color }} />{l.name}</li>)}</ul>
        {routes.length > 0 && <ul className="space-y-1">{routes.map((r) => <li key={r!.id} className="flex items-center gap-2"><svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke={r!.color} strokeWidth={Math.min(4, r!.width)} strokeDasharray={r!.dash} /></svg>{r!.label}</li>)}</ul>}
        {syms.length > 0 && <ul className="grid grid-cols-2 gap-1">{syms.map((x) => <li key={x!.id} className="flex items-center gap-1.5"><x.icon className="h-3.5 w-3.5 text-muted-foreground" />{x!.label}</li>)}</ul>}
        {fogOn && <p className="flex items-center gap-2 text-muted-foreground"><span className="h-2.5 w-4 rounded-sm border border-dashed border-muted-foreground" />Unrevealed lands</p>}
      </div>}
    </div>
  );
}
