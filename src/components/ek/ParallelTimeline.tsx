import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { LoreEntryIcon } from "@/components/ek/LoreEntryIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LoreEntry, Realm } from "@/lib/ek/api";
import { formatSpan } from "@/lib/ek/calendar";
import { comparisonYear, datedEntries, entriesForRealm, parallelRows, parseTemporalAnchor, type TemporalAnchor } from "@/lib/ek/chronology";

const selectClass = "min-h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm text-foreground";
export function ParallelTimeline({ projectId, realms, lore }: { projectId: string; realms: Realm[]; lore: LoreEntry[] }) {
  const [leftId, setLeftId] = useState(realms[0]?.id ?? "");
  const [rightId, setRightId] = useState(realms[1]?.id ?? "");
  if (realms.length < 2) return <p className="mt-6 text-sm text-muted-foreground">Add at least two worlds or realms to your project to compare them. Entries without a realm can be assigned in History.</p>;
  const left = realms.find(r => r.id === leftId) ?? realms[0]!;
  const right = realms.find(r => r.id === rightId && r.id !== left.id) ?? realms.find(r => r.id !== left.id)!;
  return <section className="mt-6 space-y-4">
    <p className="text-sm text-muted-foreground">Compare two local histories. Until you enter a temporal anchor, their dates are independent.</p>
    <div className="grid grid-cols-2 gap-2">
      <label className="min-w-0 text-sm">Left world / realm<select className={selectClass} value={left.id} onChange={e => setLeftId(e.target.value)}>{realms.filter(r => r.id !== right.id).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <label className="min-w-0 text-sm">Right world / realm<select className={selectClass} value={right.id} onChange={e => setRightId(e.target.value)}>{realms.filter(r => r.id !== left.id).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    </div>
    <Comparison key={left.id + ":" + right.id} projectId={projectId} left={left} right={right} leftEntries={entriesForRealm(lore,left.id)} rightEntries={entriesForRealm(lore,right.id)}/>
  </section>;
}
function EntryCard({ projectId, entry }: { projectId: string; entry: LoreEntry & { start_year: number } }) {
  return <div className="min-w-0 rounded-lg border bg-card p-2 sm:p-3">
    <div className="text-xs font-medium text-primary">{formatSpan(entry.start_year, entry.end_year, null)}</div>
    <Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:entry.id}} className="mt-1 flex min-w-0 items-start gap-1.5 text-sm hover:text-primary"><LoreEntryIcon type={entry.type} properties={entry.properties} className="size-5 shrink-0"/><span className="min-w-0 break-words">{entry.name}</span></Link>
    {entry.summary && <p className="mt-1 break-words text-xs text-muted-foreground">{entry.summary}</p>}
  </div>;
}
function Comparison({projectId,left,right,leftEntries,rightEntries}: {projectId:string;left:Realm;right:Realm;leftEntries:LoreEntry[];rightEntries:LoreEntry[]}) {
  const [leftYear,setLeftYear] = useState("");
  const [rightYear,setRightYear] = useState("");
  const [rate,setRate] = useState("1");
  const [anchor,setAnchor] = useState<TemporalAnchor|null>(null);
  const [error,setError] = useState("");
  const a = datedEntries(leftEntries), b = datedEntries(rightEntries);
  const rows = anchor ? parallelRows(a,b,anchor) : [];
  return <>
    <form className="space-y-3 rounded-xl border bg-card p-3 sm:p-4" onSubmit={e => {e.preventDefault(); const next = parseTemporalAnchor(leftYear,rightYear,rate); if (!next) {setError("Enter two whole local years and a positive rate between 0.000001 and 1000000."); return;} setError(""); setAnchor(next);}}>
      <h2 className="font-display text-lg">Temporal anchor</h2>
      <p className="text-xs text-muted-foreground">Choose two local years known to occur at the same time. Enter the stored year numbers, not converted BC/AD labels. The rate is the number of {right.name} calendar years per {left.name} calendar year.</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0 break-words text-sm">{left.name} year<Input className="mt-1 h-11" value={leftYear} onChange={e => setLeftYear(e.target.value)} placeholder="Local year"/></label>
        <label className="min-w-0 break-words text-sm">{right.name} year<Input className="mt-1 h-11" value={rightYear} onChange={e => setRightYear(e.target.value)} placeholder="Local year"/></label>
      </div>
      <label className="block text-sm">Relative time rate<Input className="mt-1 h-11" type="number" min="0.000001" max="1000000" step="any" value={rate} onChange={e => setRate(e.target.value)}/></label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit">Preview alignment</Button>{anchor && <Button type="button" variant="outline" onClick={() => {setAnchor(null);setError("");}}>Clear alignment</Button>}</div>
      <p className="text-xs text-muted-foreground">Preview only — not saved as canon. No dates are rewritten. World-specific calendars and persistent anchors require a later database migration.</p>
      {anchor && <p role="status" className="text-sm text-primary">Active alignment: {left.name} {anchor.leftYear} = {right.name} {anchor.rightYear}; rate {anchor.rightYearsPerLeftYear}:1.</p>}
    </form>
    <div className="grid grid-cols-2 gap-2 border-b pb-2">
      <div className="min-w-0 break-words font-medium">{left.name}<p className="text-xs font-normal text-muted-foreground">{a.length} dated entries</p></div>
      <div className="min-w-0 break-words font-medium">{right.name}<p className="text-xs font-normal text-muted-foreground">{b.length} dated entries</p></div>
    </div>
    {anchor ? <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Aligned by event start year, not a proportional time scale. Empty cells indicate no event starting at that time; approximate years are marked ≈.</p>
      {rows.map(row => <div key={row.leftYear} className="grid grid-cols-2 gap-2 border-b pb-2">
        <div className="min-w-0 space-y-2"><p className="text-xs font-medium text-muted-foreground">{comparisonYear(row.leftYear)}</p>{row.left.map(e => <EntryCard key={e.id} projectId={projectId} entry={e}/>)}{!row.left.length && <p className="text-xs text-muted-foreground">—</p>}</div>
        <div className="min-w-0 space-y-2"><p className="text-xs font-medium text-muted-foreground">{comparisonYear(row.rightYear)}</p>{row.right.map(e => <EntryCard key={e.id} projectId={projectId} entry={e}/>)}{!row.right.length && <p className="text-xs text-muted-foreground">—</p>}</div>
      </div>)}
      {!rows.length && <p className="text-sm text-muted-foreground">No dated entries in either realm.</p>}
    </div> : <>
      <p className="text-xs text-muted-foreground">Independent histories — rows are not simultaneous.</p>
      <div className="grid grid-cols-2 items-start gap-2"><div className="min-w-0 space-y-2">{a.map(e => <EntryCard key={e.id} projectId={projectId} entry={e}/>)}{!a.length && <p className="text-sm text-muted-foreground">No dated entries.</p>}</div><div className="min-w-0 space-y-2">{b.map(e => <EntryCard key={e.id} projectId={projectId} entry={e}/>)}{!b.length && <p className="text-sm text-muted-foreground">No dated entries.</p>}</div></div>
    </>}
  </>;
}
