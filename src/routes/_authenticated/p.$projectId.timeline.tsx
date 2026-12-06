import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { loreIndexQuery, realmsQuery, useRealms, qk, type LoreEntry } from "@/lib/ek/api";
import { entriesForRealm, projectSharedEntries, calendarForRealm, type ChronologyEntry } from "@/lib/ek/chronology";
import { ParallelTimeline } from "@/components/ek/ParallelTimeline";
import {MultiTimeline} from "@/components/ek/MultiTimeline";
import {parseYear} from "@/lib/ek/chronology";
import { MasterTimeline } from "@/components/ek/MasterTimeline";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect,useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { createEntry, useInvalidateLore, useLoreIndex } from "@/lib/ek/api";
import { typeDef } from "@/lib/ek/lore-types";
import { DEFAULT_MONTHS, daysInYear, eraFor, formatSpan, parseCalendarYear, timelineRange, toPct, validateEra, type EraDef, type Month, type YearFormat } from "@/lib/ek/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Clock } from "lucide-react";
import { EmptyPrimer } from "@/components/ek/EmptyPrimer";

export const Route = createFileRoute("/_authenticated/p/$projectId/timeline")({
  // Start reads early (also on link hover/tap) without blocking the page.
  loader: ({ context, params }) => { void context.queryClient.prefetchQuery(loreIndexQuery(params.projectId)); void context.queryClient.prefetchQuery(realmsQuery(params.projectId)); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: "Timeline — Forge & Ink" },
    { name: "description", content: "Your world's history across fictional calendars and eras." },
    { property: "og:title", content: "Timeline — Forge & Ink" },
    { property: "og:description", content: "Your world's history across fictional calendars and eras." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  validateSearch:(s:Record<string,unknown>):{realm?:string;year?:number;focus?:string;view?:"compare"}=>({realm:typeof s.realm==="string"?s.realm:undefined,year:typeof s.year==="number"||typeof s.year==="string"?parseYear(String(s.year))??undefined:undefined,focus:typeof s.focus==="string"?s.focus:undefined,view:s.view==="compare"?"compare":undefined}),
  component: Timeline,
});

type Era = EraDef & { description: string | null; calendar_id: string | null };
type Cal = YearFormat & { id: string; name: string; realm_id: string | null; is_default: boolean; months: Month[]; weekdays: string[] };

function useCalendars(projectId: string) {
  return useQuery({ queryKey: ["calendar", projectId], queryFn: async () => {
    const r = await supabase.from("calendars").select("*").eq("project_id", projectId).order("created_at");
    if (r.error) throw r.error;
    return r.data.map(c => ({ ...c, months: Array.isArray(c.months) ? c.months as unknown as Month[] : [], weekdays: Array.isArray(c.weekdays) ? c.weekdays as unknown as string[] : [] }) as Cal);
  } });
}
function useEras(projectId: string) {
  return useQuery({ queryKey: ["eras", projectId], queryFn: async () => {
    const r = await supabase.from("eras").select("*").eq("project_id", projectId).order("start_year");
    if (r.error) throw r.error; return r.data as Era[];
  } });
}

function useChronology(projectId: string) {
  return useQuery({ queryKey: ["chronology", projectId], queryFn: async () => {
    const [anchors, shares] = await Promise.all([supabase.from("chronology_anchors").select("*").eq("project_id",projectId), supabase.from("chronology_shared_events").select("*").eq("project_id",projectId)]);
    if (anchors.error) throw anchors.error;
    if (shares.error) throw shares.error;
    return {anchors:anchors.data,shares:shares.data};
  }});
}

function Timeline() {
  const { projectId } = Route.useParams();
  const search=Route.useSearch();
  const { data: lore = [], isLoading: loreLoading, isError: loreError } = useLoreIndex(projectId);
  const { data: realms = [], isLoading: realmsLoading, isError: realmsError } = useRealms(projectId);
  const { data: calendars = [], isLoading: calLoading, isError: calError } = useCalendars(projectId);
  const { data: projectEras = [], isLoading: erasLoading, isError: erasError } = useEras(projectId);
  const { data: chronology, isLoading: chronologyLoading, isError: chronologyError } = useChronology(projectId);
  const anchors = chronology?.anchors ?? [], shares = chronology?.shares ?? [];
  const allLore = useMemo(() => projectSharedEntries(lore, shares, anchors), [lore,shares,anchors]);
  const invalidate = useInvalidateLore(projectId);
  const [tab, setTab] = useState<"history" | "compare" | "master" | "calendar" | "align">(search.view==="compare"||search.year!==undefined?"compare":"history");
  const [scope, setScope] = useState<string | null>(search.realm??null);
  const [moving, setMoving] = useState<string | null>(null);
  const qc=useQueryClient();
  const [newRealm,setNewRealm]=useState("");
  const [registering,setRegistering]=useState(false);
  const [name, setName] = useState(""); const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [eraFilter, setEraFilter] = useState<string | null>(null);
  useEffect(()=>{if(search.view==="compare"||search.year!==undefined)setTab("compare");if(search.realm)setScope(search.realm);},[search.realm,search.year,search.view,search.focus]);

  const activeRealmId = scope === "__unassigned" ? null : (realms.find(r => r.id === scope)?.id ?? realms.find(r => lore.some(e => e.realm_id === r.id))?.id ?? null);
  const scopedLore = entriesForRealm(allLore, activeRealmId);
  const selectedCalendar = calendarForRealm(calendars,activeRealmId);
  const cal = activeRealmId === null && realms.length > 1 ? null : selectedCalendar;
  const scopedEras = projectEras.filter(e => selectedCalendar ? e.calendar_id === selectedCalendar.id || (activeRealmId === null && e.calendar_id === null) : activeRealmId === null && e.calendar_id === null);
  const eras = activeRealmId === null && realms.length > 1 ? [] : scopedEras;
  const dated = scopedLore.filter((e) => e.start_year !== null).sort((a, b) => (a.start_year! - b.start_year!) || a.name.localeCompare(b.name));
  const undated = scopedLore.filter((e) => e.type === "event" && e.start_year === null);
  const range = useMemo(() => timelineRange(dated.flatMap((e) => [e.start_year!, e.end_year ?? e.start_year!]), eras), [dated, eras]);
  const activeEra = eras.find((e) => e.id === eraFilter) ?? null;
  const shown = activeEra ? dated.filter((e) => e.start_year! <= (activeEra.end_year ?? Infinity) && (e.end_year ?? e.start_year!) >= activeEra.start_year) : dated;

  // group by era for headings
  const groups: { era: Era | null; items: typeof dated }[] = [];
  for (const e of shown) {
    const era = eraFor(e.start_year!, eras);
    const last = groups[groups.length - 1];
    if (last && last.era?.id === era?.id) last.items.push(e); else groups.push({ era, items: [e] });
  }

  async function add(e: React.FormEvent) {
    e.preventDefault(); if (!name.trim()) return;
    const start = from.trim() ? parseCalendarYear(from,cal) : null, end = to.trim() ? parseCalendarYear(to,cal) : null;
    if ((from.trim() && start === null) || (to.trim() && end === null)) return toast.error("Enter whole local years.");
    if (end !== null && (start === null || end < start)) return toast.error("The end year requires a start year and cannot precede it.");
    try { await createEntry({ project_id: projectId, realm_id: activeRealmId, type: "event", name: name.trim(), start_year: start, end_year: end }); setName(""); setFrom(""); setTo(""); invalidate(); toast.success("Event added"); }
    catch (err) { toast.error((err as Error).message); }
  }

  async function registerRealm() {
    const title=newRealm.trim();
    if(!title||registering)return;
    if(realms.some(r=>r.name.trim().toLowerCase()===title.toLowerCase()))return toast.error("A world with that name is already registered.");
    setRegistering(true);
    try{
      const r=await supabase.from("realms").insert({project_id:projectId,name:title,kind:"world",coordinate_system:"lat_lon"}).select("id").single();
      if(r.error)throw r.error;
      setNewRealm(""); await qc.invalidateQueries({queryKey:qk.realms(projectId)});await qc.invalidateQueries({queryKey:["chronology",projectId]});setScope(r.data.id);setEraFilter(null);toast.success("World registered. Assign its lore and calendar next.");
    }catch(err){toast.error((err as Error).message);}
    finally{setRegistering(false);}
  }
  async function moveEntry(id: string, realmId: string | null) {
    if (moving || (realmId !== null && !realms.some(r => r.id === realmId))) return;
    setMoving(id);
    try {
      const r = await supabase.from("lore_entries").update({ realm_id: realmId }).eq("project_id", projectId).eq("id", id).select("id").single();
      if (r.error) throw r.error;
      invalidate(); toast.success("World assignment updated. Stored dates were not changed.");
    } catch (error) { toast.error((error as Error).message); }
    finally { setMoving(null); }
  }
  if (loreError || realmsError || calError || erasError || chronologyError) return <p className="p-6 text-sm text-destructive">Could not load the timeline and its worlds. Refresh to try again.</p>;
  if (loreLoading || realmsLoading || calLoading || erasLoading || chronologyLoading) return <p className="p-6 text-sm text-muted-foreground">Loading timeline…</p>;
  function worldAssignment(entry: ChronologyEntry<LoreEntry>) {
    if (entry.chronology_source_realm) return <p className="mt-2 text-xs text-muted-foreground">Shared event · source: {realms.find(r=>r.id===entry.chronology_source_realm)?.name ?? "Another world"}</p>;
    return realms.length > 0 ? <label className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">World / realm<select aria-label={`World for ${entry.name}`} className="min-h-9 max-w-full rounded-md border bg-background px-2 text-foreground" value={entry.realm_id ?? "__unassigned"} disabled={moving !== null} onChange={ev => void moveEntry(entry.id, ev.target.value === "__unassigned" ? null : ev.target.value)}><option value="__unassigned">Unassigned</option>{realms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label> : null;
  }
  return (
    <div className={cn("mx-auto min-w-0 px-3 py-6 sm:px-5 md:px-10",tab==="compare"?"max-w-[1600px]":"max-w-5xl")}>
      <p className="eyebrow">History</p><h1 className="mt-1 text-3xl font-semibold">Timeline</h1>
      <div className="mt-4 inline-flex max-w-full flex-wrap rounded-lg border p-1">
        {(["history", "compare", "master", "align", "calendar"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cn("rounded-md px-4 py-1.5 text-sm", tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{t === "history" ? "History" : t === "compare" ? "Parallel timelines" : t === "master" ? "Master timeline" : t==="align"?"Align calendars":"Calendar & eras"}</button>
        ))}
      </div>

      {(tab === "history" || tab === "calendar") && realms.length > 0 && <div className="mt-5 space-y-2"><label className="block text-sm font-medium">World / realm<select aria-label="Timeline world" className="mt-1 min-h-11 w-full rounded-md border bg-background px-3 text-sm" value={activeRealmId ?? "__unassigned"} onChange={e => {setScope(e.target.value);setEraFilter(null);}}><option value="__unassigned">{tab === "calendar" ? "Legacy project calendar" : `Unassigned (${lore.filter(e => e.realm_id === null && e.start_year !== null).length} dated)`}</option>{realms.map(r => <option key={r.id} value={r.id}>{r.name} ({allLore.filter(e => e.realm_id === r.id && e.start_year !== null).length} dated)</option>)}</select></label>{tab === "history" && <p className="text-xs text-muted-foreground">{cal ? `Calendar: ${cal.name}. ` : "No local calendar configured. "}World assignment preserves stored dates; review their meaning if you move an entry.</p>}</div>}
      {tab === "calendar" && <details className="mt-4 rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Register another world</summary><form className="mt-3 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();void registerRealm();}}><Input className="h-11 min-w-0 flex-1" value={newRealm} onChange={e=>setNewRealm(e.target.value)} placeholder="World name"/><Button type="submit" disabled={!newRealm.trim()||registering}>{registering?"Registering…":"Register world"}</Button></form><p className="mt-2 text-xs text-muted-foreground">Creates a realm in the existing world structure. It does not create duplicate lore or infer dates.</p></details>}
      {tab === "calendar" ? <CalendarEditor key={(activeRealmId ?? "legacy")+":"+(selectedCalendar?.id ?? "new")} projectId={projectId} realmId={activeRealmId} cal={selectedCalendar} eras={scopedEras} /> : tab === "master" ? <MasterTimeline projectId={projectId} realms={realms} lore={lore} calendars={calendars} anchors={anchors} shares={shares}/> : tab === "compare" ? <MultiTimeline key={projectId+":"+String(search.realm)+":"+String(search.year)+":"+String(search.focus)} projectId={projectId} realms={realms} lore={lore} calendars={calendars} anchors={anchors} shares={shares} eras={projectEras} initialRealm={search.realm} initialYear={search.year} initialFocus={search.focus}/> : tab==="align"?<ParallelTimeline projectId={projectId} realms={realms} lore={lore} calendars={calendars} anchors={anchors} shares={shares}/>: <>
        <form onSubmit={add} className="mt-6 flex flex-wrap gap-2">
          <Input className="h-11 min-w-48 flex-1" placeholder="New event, e.g. The Siege of Halewick" value={name} onChange={(e) => setName(e.target.value)} />
          <Input className="h-11 w-28" placeholder={cal?.year_format === "gregorian" ? "1200 BC" : "Year"} value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input className="h-11 w-28" placeholder="Until" value={to} onChange={(e) => setTo(e.target.value)} />
          <Button className="h-11" type="submit" disabled={!name.trim()}>Add</Button>
        </form>

        {range && (
          <div className="mt-8">
            <div className="relative h-14 overflow-hidden rounded-lg border bg-card">
              {eras.map((er) => { const l = toPct(er.start_year, range); const r = toPct(er.end_year ?? range[1], range); return (
                <button key={er.id} title={er.name} onClick={() => setEraFilter(eraFilter === er.id ? null : er.id)}
                  className={cn("absolute top-0 h-6 truncate px-1.5 text-left text-[11px] font-medium text-foreground", eraFilter && eraFilter !== er.id && "opacity-40")}
                  style={{ left: `${l}%`, width: `${Math.max(1, r - l)}%`, background: `${er.color}55`, borderLeft: `2px solid ${er.color}` }}>{er.name}</button>); })}
              {dated.map((e) => { const l = toPct(e.start_year!, range); const r = toPct(e.end_year ?? e.start_year!, range); return (
                <span key={e.id} title={e.name} className="absolute bottom-2 h-3 rounded-full bg-primary" style={{ left: `${l}%`, width: `max(6px, ${r - l}%)` }} />); })}
            </div>
            <div className="mt-1 flex justify-between text-xs text-muted-foreground"><span>{formatSpan(range[0], null, cal)}</span><span>{formatSpan(range[1], null, cal)}</span></div>
            {activeEra && <p className="mt-2 text-sm">Showing <strong>{activeEra.name}</strong> · <button className="text-primary hover:underline" onClick={() => setEraFilter(null)}>show all</button></p>}
          </div>
        )}

        <div className="mt-8 space-y-8">
          {shown.length === 0 && (activeEra || undated.length > 0 || eras.length > 0) && <p className="text-sm text-muted-foreground">No dated entries {activeEra ? "in this era" : "yet"}. Dated lore entries assigned to this world appear here.</p>}
          {dated.length === 0 && undated.length === 0 && eras.length === 0 && (
            <EmptyPrimer className="mt-0" icon={Clock} chapter="timeline" title="Begin your history"
              intro="The timeline gathers dated moments assigned to this world — events, reigns, foundings and wars. Switch worlds or review unassigned entries above."
              points={["Add an event above with a year, or give any lore entry a year.", "Name your calendar, months and weekdays under Calendar & eras.", "Add coloured eras, then tap one to show only that age."]}>
              <Button variant="outline" onClick={() => setTab("calendar")}>Set up your calendar</Button>
            </EmptyPrimer>
          )}
          {groups.map((g, i) => (
            <section key={i}>
              {g.era && <div className="mb-3 flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ background: g.era.color }} /><h2 className="font-display text-lg">{g.era.name}</h2><span className="text-xs text-muted-foreground">{formatSpan(g.era.start_year, g.era.end_year, cal)}{g.era.end_year === null ? " onward" : ""}</span></div>}
              <ol className="relative border-l pl-6" style={g.era ? { borderColor: g.era.color } : undefined}>
                {g.items.map((e) => { const T = typeDef(e.type); return (
                  <li key={e.id} className="mb-5">
                    <span className="absolute -left-[5px] mt-2 h-2.5 w-2.5 rounded-full bg-primary" />
                    <div className="font-display text-primary">{formatSpan(e.start_year!, e.end_year, cal)}</div>
                    <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: e.id }} className="inline-flex min-w-0 items-center gap-2 text-lg hover:text-primary"><LoreEntryIcon type={e.type} properties={e.properties} className="size-6"/><span className="break-words">{e.name}</span></Link>
                    <div className="text-xs text-muted-foreground">{T.label}{e.summary ? ` · ${e.summary}` : ""}</div>
                    {worldAssignment(e)}
                  </li>); })}
              </ol>
            </section>
          ))}
        </div>
        {undated.length > 0 && <div className="mt-8"><p className="eyebrow">Events without a date</p><ul className="mt-2 space-y-1">{undated.map((e) => <li key={e.id}><Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: e.id }} className="inline-flex items-center gap-2 text-sm hover:text-primary"><LoreEntryIcon type={e.type} properties={e.properties} className="size-5"/><span className="break-words">{e.name}</span></Link>{worldAssignment(e)}</li>)}</ul></div>}
      </>}
    </div>
  );
}

function CalendarEditor({ projectId, realmId, cal, eras }: { projectId: string; realmId: string | null; cal: Cal | null; eras: Era[] }) {
  const qc = useQueryClient();
  const [calName, setCalName] = useState(cal?.name ?? "Reckoning");
  const [suffix, setSuffix] = useState(cal?.year_suffix ?? "");
  const [yearFormat,setYearFormat] = useState(cal?.year_format ?? "number");
  const [beforeLabel,setBeforeLabel] = useState(cal?.before_year_label ?? "");
  const [zeroLabel,setZeroLabel] = useState(cal?.year_zero_label ?? "");
  const [months, setMonths] = useState<Month[]>(cal?.months.length ? cal.months : DEFAULT_MONTHS);
  const [weekdays, setWeekdays] = useState((cal?.weekdays ?? []).join(", "));
  const [saving, setSaving] = useState(false);

  async function saveCal() {
    if (!calName.trim()) return toast.error("Name the calendar.");
    if (months.some((m) => !m.name.trim() || !(m.days > 0))) return toast.error("Every month needs a name and at least one day.");
    setSaving(true);
    const row = { project_id: projectId, realm_id:realmId, year_format:yearFormat, before_year_label:beforeLabel.trim() || null, year_zero_label:zeroLabel.trim() || null, name: calName.trim(), year_suffix: suffix.trim() || null, months: months as never, weekdays: weekdays.split(",").map((s) => s.trim()).filter(Boolean) as never, is_default: true };
    const r = cal ? await supabase.from("calendars").update(row).eq("id", cal.id) : await supabase.from("calendars").insert(row);
    setSaving(false);
    if (r.error) return toast.error(r.error.message);
    toast.success("Calendar saved"); qc.invalidateQueries({ queryKey: ["calendar", projectId] }); qc.invalidateQueries({queryKey:["chronology",projectId]});
  }

  const [en, setEn] = useState(""); const [es, setEs] = useState(""); const [ee, setEe] = useState(""); const [ec, setEc] = useState("#c8913a");
  async function addEra(e: React.FormEvent) {
    e.preventDefault();
    if (!cal) return toast.error("Save the calendar before adding eras.");
    const s = es.trim() ? parseCalendarYear(es,cal) : null, t = ee.trim() ? parseCalendarYear(ee,cal) : null;
    if (ee.trim() && t === null) return toast.error("Enter a valid end year.");
    const err = validateEra(en, s, t); if (err) return toast.error(err);
    const r = await supabase.from("eras").insert({ project_id: projectId, calendar_id: cal?.id ?? null, name: en.trim(), start_year: s!, end_year: t, color: ec });
    if (r.error) return toast.error(r.error.message);
    setEn(""); setEs(""); setEe(""); qc.invalidateQueries({ queryKey: ["eras", projectId] });
  }
  async function delEra(id: string) {
    const r = await supabase.from("eras").delete().eq("id", id);
    if (r.error) return toast.error(r.error.message);
    qc.invalidateQueries({ queryKey: ["eras", projectId] });
  }

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-2">
      <section className="rounded-xl border bg-card p-5">
        <h2 className="font-display text-xl">Calendar</h2>
        <p className="mt-1 text-sm text-muted-foreground">Define this world’s local calendar. Formatting never changes stored years. Gregorian years use 0 for 1 BC, and -1 for 2 BC; enter explicit BC/AD labels to avoid ambiguity.</p>
        <label className="mt-3 block text-sm">Year notation<select className="mt-1 min-h-11 w-full rounded-md border bg-background px-3" value={yearFormat} onChange={e=>setYearFormat(e.target.value)}><option value="number">Signed years / suffix</option><option value="gregorian">Gregorian BC / AD</option><option value="era">Before / after an epoch</option></select></label>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Name<Input className="mt-1 h-11" value={calName} onChange={(e) => setCalName(e.target.value)} /></label>
          <label className="text-sm">Year label / after epoch<Input className="mt-1 h-11" placeholder="e.g. AR" value={suffix} onChange={(e) => setSuffix(e.target.value)} /></label>
        </div>
        {yearFormat === "era" && <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm">Before epoch label<Input className="mt-1 h-11" value={beforeLabel} onChange={e=>setBeforeLabel(e.target.value)}/></label><label className="text-sm">Year zero label<Input className="mt-1 h-11" value={zeroLabel} onChange={e=>setZeroLabel(e.target.value)}/></label></div>}
        <label className="mt-3 block text-sm">Weekdays (comma separated)<Input className="mt-1 h-11" placeholder="Emberday, Ashday, …" value={weekdays} onChange={(e) => setWeekdays(e.target.value)} /></label>
        <div className="mt-4 flex items-center justify-between"><p className="text-sm font-medium">Months · {daysInYear({ months })} days a year</p>
          <Button size="sm" variant="outline" onClick={() => setMonths([...months, { name: `Month ${months.length + 1}`, days: 30 }])}>Add month</Button></div>
        <ul className="mt-2 space-y-2">
          {months.map((m, i) => (
            <li key={i} className="flex gap-2">
              <Input className="h-10 flex-1" aria-label={`Month ${i + 1} name`} value={m.name} onChange={(e) => setMonths(months.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
              <Input className="h-10 w-20" aria-label={`Month ${i + 1} days`} inputMode="numeric" value={String(m.days)} onChange={(e) => setMonths(months.map((x, j) => j === i ? { ...x, days: Number(e.target.value) || 0 } : x))} />
              <Button size="sm" variant="ghost" className="h-10" aria-label="Remove month" disabled={months.length <= 1} onClick={() => setMonths(months.filter((_, j) => j !== i))}>✕</Button>
            </li>
          ))}
        </ul>
        <Button className="mt-4 h-11 w-full" onClick={saveCal} disabled={saving}>{saving ? "Saving…" : "Save calendar"}</Button>
      </section>

      <section className="rounded-xl border bg-card p-5">
        <h2 className="font-display text-xl">Eras</h2>
        <p className="mt-1 text-sm text-muted-foreground">Named ages group your history and can be used to filter the timeline. Leave the end empty for an age that continues.</p>
        <form onSubmit={addEra} className="mt-4 grid grid-cols-[1fr_auto] gap-2">
          <Input className="col-span-2 h-11" placeholder="Era name, e.g. Age of Embers" value={en} onChange={(e) => setEn(e.target.value)} />
          <div className="flex gap-2">
            <Input className="h-11" placeholder="From" value={es} onChange={(e) => setEs(e.target.value)} />
            <Input className="h-11" placeholder="Until" value={ee} onChange={(e) => setEe(e.target.value)} />
          </div>
          <input type="color" aria-label="Era colour" value={ec} onChange={(e) => setEc(e.target.value)} className="h-11 w-11 cursor-pointer rounded-md border bg-transparent" />
          <Button className="col-span-2 h-11" type="submit">Add era</Button>
        </form>
        <ul className="mt-4 divide-y">
          {eras.length === 0 && <li className="py-3 text-sm text-muted-foreground">No eras yet.</li>}
          {eras.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-3">
              <span className="h-4 w-4 shrink-0 rounded-sm" style={{ background: e.color }} />
              <div className="min-w-0 flex-1"><div className="truncate">{e.name}</div><div className="text-xs text-muted-foreground">{formatSpan(e.start_year, e.end_year, cal)}{e.end_year === null ? " onward" : ""}</div></div>
              <Button size="sm" variant="ghost" onClick={() => delEra(e.id)}>Delete</Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
