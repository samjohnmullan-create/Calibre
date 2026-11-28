import { useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Maximize, Minus, Plus } from "lucide-react";
import { TransformComponent, TransformWrapper } from "react-zoom-pan-pinch";
import { Button } from "@/components/ui/button";
import { forceLayout, type Edge } from "@/lib/ek/graph";
import { relLabel } from "@/lib/ek/lore-types";
import type { LoreEntry } from "@/lib/ek/api";
import { typeDef } from "@/lib/ek/lore-types";
import { LoreTokenSvg } from "@/components/ek/LoreToken";

const W = 1000, H = 700;
const HOSTILE = new Set(["enemy_of", "claims"]);
const BONDS = new Set(["allied_with", "married_to", "parent_of", "member_of", "worships", "sibling_of", "half_sibling_of", "adoptive_parent_of", "guardian_of", "betrothed_to", "lover_of", "friend_of", "mentor_of", "serves", "sworn_to"]);

export function RelationshipWeb({ projectId, lore, edges }: { projectId: string; lore: Pick<LoreEntry, "id" | "name" | "type" | "properties">[]; edges: Edge[] }) {
  const ids = useMemo(() => [...new Set(edges.flatMap((e) => [e.source_id, e.target_id]))].filter((id) => lore.some((l) => l.id === id)), [edges, lore]);
  const pos = useMemo(() => forceLayout(ids, edges, W, H), [ids, edges]);
  const [focus, setFocus] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const moved = useRef(false);
  const name = (id: string) => lore.find((l) => l.id === id)?.name ?? "?";
  const near = (id: string) => !focus || id === focus || edges.some((e) => (e.source_id === focus && e.target_id === id) || (e.target_id === focus && e.source_id === id));
  if (!ids.length) return <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">No connections to draw yet — add relationships from any lore entry.</p>;
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <TransformWrapper minScale={0.5} maxScale={4} limitToBounds={false}
        smooth={false} doubleClick={{ disabled: true }}
        zoomAnimation={{ disabled: true }} autoAlignment={{ disabled: true }} velocityAnimation={{ disabled: true }}
        onTransform={(_, state) => setScale(state.scale)}
        onPanning={() => { moved.current = true; }} onPinchStart={() => { moved.current = true; }}>
        {({ zoomIn, zoomOut, resetTransform }) => <>
          <div className="flex items-center justify-end gap-1 border-b px-3 py-2" role="toolbar" aria-label="Relationship diagram navigation">
            <Button variant="ghost" size="icon" aria-label="Zoom out" title="Zoom out" disabled={scale <= 0.5} onClick={() => zoomOut(0.25, 0)}><Minus /></Button>
            <output className="w-14 text-center text-xs tabular-nums text-muted-foreground" aria-label="Zoom level">{Math.round(scale * 100)}%</output>
            <Button variant="ghost" size="icon" aria-label="Zoom in" title="Zoom in" disabled={scale >= 4} onClick={() => zoomIn(0.25, 0)}><Plus /></Button>
            <Button variant="ghost" size="icon" aria-label="Reset view" title="Reset view" onClick={() => resetTransform(0)}><Maximize /></Button>
          </div>
          <div className="h-[70vh] min-h-80 w-full touch-none cursor-grab active:cursor-grabbing"
            onPointerDownCapture={() => { moved.current = false; }}
            onClickCapture={(event) => { if (moved.current) { event.preventDefault(); event.stopPropagation(); } }}>
            <TransformComponent wrapperClass="!h-full !w-full" contentClass="!h-full !w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full select-none" role="img" aria-label="Relationship web" onClick={() => setFocus(null)}>
        {edges.map((e, i) => { const a = pos[e.source_id], b = pos[e.target_id]; if (!a || !b) return null;
          const on = !focus || e.source_id === focus || e.target_id === focus;
          return <g key={i} opacity={on ? 1 : 0.1}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={1.5} strokeDasharray={HOSTILE.has(e.rel_type) ? "6 4" : undefined}
              className={HOSTILE.has(e.rel_type) ? "stroke-destructive" : BONDS.has(e.rel_type) ? "stroke-primary" : "stroke-muted-foreground"} />
            {focus && on && <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 4} textAnchor="middle" className="fill-muted-foreground text-[11px]">{relLabel(e.rel_type, false)}</text>}
          </g>; })}
        {ids.map((id) => { const p = pos[id]; const L = lore.find((l) => l.id === id); const T = typeDef(L?.type ?? ""); const deg = edges.filter((e) => e.source_id === id || e.target_id === id).length; const r = 12 + Math.min(10, deg * 1.5);
          return <g key={id} transform={`translate(${p.x},${p.y})`} opacity={near(id) ? 1 : 0.2} className="cursor-pointer" onClick={(ev) => { ev.stopPropagation(); setFocus(focus === id ? null : id); }}>
            {id === focus && <circle r={r + 4} fill="none" className="stroke-primary" strokeWidth={3} />}
            <LoreTokenSvg properties={L?.properties} type={L?.type ?? ""} name={name(id)} r={r} />
            <text y={-r - 6} textAnchor="middle" className="fill-foreground text-[13px] font-medium">{name(id)}</text>
            <title>{`${name(id)} · ${T.label}`}</title>
          </g>; })}
      </svg>
            </TransformComponent>
          </div>
        </>}
      </TransformWrapper>
      <div className="flex flex-wrap items-center gap-4 border-t px-4 py-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-5 bg-primary" />bonds & family</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-5 border-t-2 border-dashed border-destructive" />rivalries & claims</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-5 bg-muted-foreground" />other</span>
        {focus ? <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: focus }} className="ml-auto font-medium text-primary hover:underline">Open {name(focus)} →</Link>
          : <span className="ml-auto">Tap a name to see its connections</span>}
      </div>
    </div>
  );
}
