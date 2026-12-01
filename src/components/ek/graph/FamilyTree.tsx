import {bloodlineRules,bloodlineStatus,type BloodlineTrait} from "@/lib/ek/bloodline";
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { FAMILY_RELS, familyLayout, type Edge } from "@/lib/ek/graph";
import type { LoreEntry } from "@/lib/ek/api";
import { LoreTokenSvg } from "@/components/ek/LoreToken";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const CW = 170, RH = 120;

export function FamilyTree({ projectId, lore, edges }: { projectId: string; lore: Pick<LoreEntry, "id" | "name" | "type" | "start_year" | "end_year" | "properties">[]; edges: Edge[] }) {
  const family = edges.filter((e) => FAMILY_RELS.has(e.rel_type));
  const people = useMemo(() => lore.filter((l) => family.some((e) => e.source_id === l.id || e.target_id === l.id)).sort((a, b) => a.name.localeCompare(b.name)), [lore, family]);
  const [focus, setFocus] = useState<string | null>(null);
  const [trait,setTrait]=useState<BloodlineTrait|"">("");
  const traits=[...new Set(people.flatMap(p=>bloodlineRules(p.properties).map(r=>r.key)))].sort();
  const root = focus ?? people[0]?.id ?? null;
  const tree = useMemo(() => (root ? familyLayout(root, family) : null), [root, family]);
  if (!people.length || !tree) return <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">No family links yet. Add “parent of” or “married to” relationships on a character to grow a family tree.</p>;
  const gens = tree.nodes.map((n) => n.generation); const minG = Math.min(...gens), maxG = Math.max(...gens);
  const minX = Math.min(...tree.nodes.map((n) => n.x)), maxX = Math.max(...tree.nodes.map((n) => n.x));
  const W = (maxX - minX + 1) * CW + 40, H = (maxG - minG + 1) * RH + 20;
  const at = (id: string) => { const n = tree.nodes.find((x) => x.id === id)!; return { x: (n.x - minX) * CW + CW / 2 + 20, y: (n.generation - minG) * RH + 40 }; };
  const e = (id: string) => lore.find((l) => l.id === id);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm"><span className="text-muted-foreground">Family of</span>
        <Select value={root ?? undefined} onValueChange={setFocus}><SelectTrigger className="h-9 w-auto min-w-48"><SelectValue /></SelectTrigger>
          <SelectContent>{people.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select></div>
      <label className="block text-sm">Bloodline trait overlay<select className="mt-1 w-full max-w-sm rounded border bg-background p-2" value={trait} onChange={e=>setTrait(e.target.value as BloodlineTrait|"")}><option value="">Show years instead</option>{traits.map(t=><option key={t}>{t}</option>)}</select></label>
      {trait&&<p className="text-xs text-muted-foreground">Expressed = variant visible · Carrier = recessive variant hidden · Baseline = no variant · Unknown = no recorded rule. Compare exact rule definitions before treating matching trait names as one allele system.</p>}
      <div className="overflow-auto rounded-xl border bg-card">
        <svg width={W} height={H} role="img" aria-label="Family tree">
          {tree.marriages.map(([a, b], i) => { const p = at(a), q = at(b); return <line key={`m${i}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} strokeWidth={2} strokeDasharray="3 3" className="stroke-primary" />; })}
          {tree.siblings.map(([a, b], i) => { const p = at(a), q = at(b); const y = p.y - 30; return <path key={`s${i}`} d={`M${p.x},${p.y - 22} V${y} H${q.x} V${q.y - 22}`} fill="none" strokeWidth={1.5} strokeDasharray="1 3" className="stroke-muted-foreground" />; })}
          {tree.parentLinks.map(([a, b], i) => { const p = at(a), q = at(b); const mid = (p.y + q.y) / 2;
            return <path key={`p${i}`} d={`M${p.x},${p.y + 22} V${mid} H${q.x} V${q.y - 22}`} fill="none" strokeWidth={1.5} className="stroke-muted-foreground" />; })}
          {tree.nodes.map((n) => { const p = at(n.id); const x = e(n.id); const status=trait?bloodlineStatus(x?.properties,trait):undefined; return (
            <g key={n.id} transform={`translate(${p.x - 70},${p.y - 22})`}>
              <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: n.id }}>
                <rect width={140} height={44} rx={8} strokeWidth={n.id === root ? 2 : 1} className={status?.status==="expressed"?"fill-primary/15 stroke-primary":status?.status==="carrier"?"fill-amber-500/10 stroke-amber-500":n.id === root ? "fill-accent stroke-primary" : "fill-background stroke-border"} />
                <g transform="translate(20 22)"><LoreTokenSvg properties={x?.properties} type={x?.type ?? ""} name={x?.name ?? ""} r={14} /></g>
                <text x={82} y={19} textAnchor="middle" className="fill-foreground text-[13px] font-medium">{(x?.name ?? "?").slice(0, 15)}</text>
                <text x={82} y={34} textAnchor="middle" className="fill-muted-foreground text-[11px]">{status?status.label:x?.start_year !== null && x?.start_year !== undefined ? `${x.start_year}–${x.end_year ?? ""}` : ""}</text>
              </Link>
            </g>); })}
        </svg>
      </div>
      <p className="text-xs text-muted-foreground">Tap a name to open it. Dashed lines are marriages or betrothals, dotted brackets join siblings; years come from each entry’s active period.</p>
    </div>
  );
}
