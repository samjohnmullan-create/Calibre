import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { LoreEntryIcon } from "@/components/ek/LoreEntryIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LoreEntry, Realm } from "@/lib/ek/api";
import { formatSpan, formatYear, parseCalendarYear, type YearFormat } from "@/lib/ek/calendar";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { calendarForRealm, datedEntries, entriesForRealm, findAnchor, parallelRows, parseTemporalAnchor, projectSharedEntries, storedAnchor, type StoredAnchor, type SharedEvent, type ChronologyEntry, type TemporalAnchor } from "@/lib/ek/chronology";

const selectClass = "min-h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm text-foreground";
type LocalCalendar = YearFormat & { realm_id: string | null; is_default: boolean; name: string };
export function ParallelTimeline({ projectId, realms, lore, calendars, anchors, shares }: { projectId: string; realms: Realm[]; lore: LoreEntry[]; calendars: LocalCalendar[]; anchors: StoredAnchor[]; shares: SharedEvent[] }) {
  const [leftId, setLeftId] = useState(realms[0]?.id ?? "");
  const [rightId, setRightId] = useState(realms[1]?.id ?? "");
  if (realms.length < 2) return <p className="mt-6 text-sm text-muted-foreground">Add at least two worlds or realms to your project to compare them. Entries without a realm can be assigned in History.</p>;
  const left = realms.find(r => r.id === leftId) ?? realms[0]!;
  const right = realms.find(r => r.id === rightId && r.id !== left.id) ?? realms.find(r => r.id !== left.id)!;
  const saved=findAnchor(anchors,left.id,right.id);
  const leftCal=calendarForRealm(calendars,left.id),rightCal=calendarForRealm(calendars,right.id);
  return <section className="mt-6 space-y-4">
    <p className="text-sm text-muted-foreground">Compare two local histories. Until you enter a temporal anchor, their dates are independent.</p>
    <div className="grid grid-cols-2 gap-2">
      <label className="min-w-0 text-sm">Left world / realm<select className={selectClass} value={left.id} onChange={e => setLeftId(e.target.value)}>{realms.filter(r => r.id !== right.id).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <label className="min-w-0 text-sm">Right world / realm<select className={selectClass} value={right.id} onChange={e => setRightId(e.target.value)}>{realms.filter(r => r.id !== left.id).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    </div>
    <Comparison key={left.id + ":" + right.id + ":" + JSON.stringify(saved)} projectId={projectId} left={left} right={right} lore={lore} anchors={anchors} shares={shares} saved={saved} leftCal={leftCal} rightCal={rightCal}/>
  </section>;
}
function EntryCard({ projectId, entry, cal }: { projectId: string; entry: ChronologyEntry<LoreEntry> & { start_year: number }; cal: LocalCalendar | null }) {
  return <div className="min-w-0 rounded-lg border bg-card p-2 sm:p-3">
    <div className="text-xs font-medium text-primary">{formatSpan(entry.start_year, entry.end_year, cal)}{entry.chronology_source_realm && <span className="ml-1 text-muted-foreground">· Shared</span>}</div>
    <Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:entry.id}} className="mt-1 flex min-w-0 items-start gap-1.5 text-sm hover:text-primary"><LoreEntryIcon type={entry.type} properties={entry.properties} className="size-5 shrink-0"/><span className="min-w-0 break-words">{entry.name}</span></Link>
    {entry.summary && <p className="mt-1 break-words text-xs text-muted-foreground">{entry.summary}</p>}
  </div>;
}
function Comparison({projectId,left,right,lore,anchors,shares,saved,leftCal,rightCal}: {projectId:string;left:Realm;right:Realm;lore:LoreEntry[];anchors:StoredAnchor[];shares:SharedEvent[];saved:TemporalAnchor|null;leftCal:LocalCalendar|null;rightCal:LocalCalendar|null}) {
  const qc=useQueryClient();
  const [leftYear,setLeftYear] = useState(saved ? String(saved.leftYear) : "");
  const [rightYear,setRightYear] = useState(saved ? String(saved.rightYear) : "");
  const [rate,setRate] = useState(saved ? String(saved.rightYearsPerLeftYear) : "1");
  const [anchor,setAnchor] = useState<TemporalAnchor|null>(saved);
  const [error,setError] = useState("");
  const [saving,setSaving] = useState(false);
  const [notice,setNotice] = useState("");
  function readAnchor() {
    const a=parseCalendarYear(leftYear,leftCal),b=parseCalendarYear(rightYear,rightCal);
    return a===null || b===null ? null : parseTemporalAnchor(String(a),String(b),rate);
  }
  async function saveAnchor() {
    const next=readAnchor();
    if(!next) {setError("Enter valid local years and a positive rate.");return;}
    setSaving(true);setError("");setNotice("");
    try {
      const r=await supabase.from("chronology_anchors").upsert(storedAnchor(projectId,left.id,right.id,next),{onConflict:"project_id,left_realm_id,right_realm_id"}).select("*").single();
      if(r.error) throw r.error;
      setAnchor(next);setNotice("Alignment saved.");
      await qc.invalidateQueries({queryKey:["chronology",projectId]});
    }catch(err){setError(err instanceof Error?err.message:"Could not save the alignment. Check your editing permissions.");}
    finally{setSaving(false);}
  }
  const pair=anchor ? storedAnchor(projectId,left.id,right.id,anchor) : null;
  const otherAnchors=anchors.filter(a=>!findAnchor([a],left.id,right.id));
  const projected=projectSharedEntries(lore,shares,pair?[...otherAnchors,pair]:otherAnchors);
  const a = datedEntries(entriesForRealm(projected,left.id)), b = datedEntries(entriesForRealm(projected,right.id));
  const rows = anchor ? parallelRows(a,b,anchor) : [];
  return <>
    <form className="space-y-3 rounded-xl border bg-card p-3 sm:p-4" onSubmit={e => {e.preventDefault(); const next = readAnchor(); if (!next) {setError("Enter two whole local years and a positive rate between 0.000001 and 1000000."); return;} setError(""); setAnchor(next);}}>
      <h2 className="font-display text-lg">Temporal anchor</h2>
      <p className="text-xs text-muted-foreground">Choose two local years known to occur at the same time. For Gregorian dates, enter an explicit BC/AD label or the signed storage year. The rate is the number of {right.name} calendar years per {left.name} calendar year.</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0 break-words text-sm">{left.name} year<Input className="mt-1 h-11" value={leftYear} onChange={e => setLeftYear(e.target.value)} placeholder="Local year"/></label>
        <label className="min-w-0 break-words text-sm">{right.name} year<Input className="mt-1 h-11" value={rightYear} onChange={e => setRightYear(e.target.value)} placeholder="Local year"/></label>
      </div>
      <label className="block text-sm">Relative time rate<Input className="mt-1 h-11" type="number" min="0.000001" max="1000000" step="any" value={rate} onChange={e => setRate(e.target.value)}/></label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit">Preview alignment</Button><Button type="button" variant="outline" disabled={saving} onClick={()=>void saveAnchor()}>{saving ? "Saving…" : "Save alignment"}</Button>{anchor && <Button type="button" variant="ghost" onClick={() => {setAnchor(saved);setError("");setLeftYear(saved?String(saved.leftYear):"");setRightYear(saved?String(saved.rightYear):"");setRate(saved?String(saved.rightYearsPerLeftYear):"1");}}>Reset preview</Button>}</div>
      <p className="text-xs text-muted-foreground">Preview changes are temporary until saved. Saving an anchor changes projected shared occurrences, never the original lore dates.</p>
      {notice && <p role="status" className="text-sm text-primary">{notice}</p>}{anchor && <p className="text-sm text-primary">Active alignment: {left.name} {formatYear(anchor.leftYear,leftCal)} = {right.name} {formatYear(anchor.rightYear,rightCal)}; rate {anchor.rightYearsPerLeftYear}:1.</p>}
    </form>
    <div className="grid grid-cols-2 gap-2 border-b pb-2">
      <div className="min-w-0 break-words font-medium">{left.name}<p className="text-xs font-normal text-muted-foreground">{leftCal?.name ?? "Local years"} · {a.length} dated entries</p></div>
      <div className="min-w-0 break-words font-medium">{right.name}<p className="text-xs font-normal text-muted-foreground">{rightCal?.name ?? "Local years"} · {b.length} dated entries</p></div>
    </div>
    {anchor ? <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Aligned by event start year, not a proportional time scale. Empty cells indicate no event starting at that time; approximate years are marked ≈.</p>
      {rows.map(row => <div key={row.leftYear} className="grid grid-cols-2 gap-2 border-b pb-2">
        <div className="min-w-0 space-y-2"><p className="text-xs font-medium text-muted-foreground">{formatYear(row.leftYear,leftCal)}</p>{row.left.map(e => <EntryCard key={e.id} projectId={projectId} entry={e} cal={leftCal}/>)}{!row.left.length && <p className="text-xs text-muted-foreground">—</p>}</div>
        <div className="min-w-0 space-y-2"><p className="text-xs font-medium text-muted-foreground">{formatYear(row.rightYear,rightCal)}</p>{row.right.map(e => <EntryCard key={e.id} projectId={projectId} entry={e} cal={rightCal}/>)}{!row.right.length && <p className="text-xs text-muted-foreground">—</p>}</div>
      </div>)}
      {!rows.length && <p className="text-sm text-muted-foreground">No dated entries in either realm.</p>}
    </div> : <>
      <p className="text-xs text-muted-foreground">Independent histories — rows are not simultaneous.</p>
      <div className="grid grid-cols-2 items-start gap-2"><div className="min-w-0 space-y-2">{a.map(e => <EntryCard key={e.id} projectId={projectId} entry={e} cal={leftCal}/>)}{!a.length && <p className="text-sm text-muted-foreground">No dated entries.</p>}</div><div className="min-w-0 space-y-2">{b.map(e => <EntryCard key={e.id} projectId={projectId} entry={e} cal={rightCal}/>)}{!b.length && <p className="text-sm text-muted-foreground">No dated entries.</p>}</div></div>
    </>}
  </>;
}
