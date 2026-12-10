import {Label} from "@/components/ui/label";
import {featureHistoryVersions,newHistoricalFeature,assertFeatureHistoryPeriod,freezeHistoricalBoundary} from "@/lib/ek/atlas-feature-history";
import {formatYear as historyFormatYear} from "@/lib/ek/calendar";
import type {YearFormat} from "@/lib/ek/calendar";
import {validFeatureYears} from "@/lib/ek/atlas-display";
import {supportsSoundForge} from "@/lib/ek/sound-forge";
import {commerceTypes} from "@/lib/ek/domain-connections";
import {economicFacts} from "@/lib/ek/commerce-forge";
import {audioToolFor} from "@/lib/ek/studio-handoff";
import {AtlasSelectionActions} from "./AtlasSelectionActions";
import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Sparkles } from "@/components/ek/SparkIcon";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { X, ExternalLink, Link2, Plus, StickyNote, Trash2, Unlink, Swords, PenTool, ChevronLeft, EyeOff, PanelRightClose, Grid3x3, Copy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createEntry, createRelationship, qk, useEntry, useEntryFeatures, useInvalidateLore, useLoreIndex, useMaps, useRelationships, useFeatures, type Feature, type Layer, type MapRow, type Property } from "@/lib/ek/api";
import { typeDef } from "@/lib/ek/lore-types";
import { EntryPicker } from "../EntryPicker";
import { TypeSelect } from "../TypeSelect";
import { RelationshipsPanel } from "../RelationshipsPanel";
import { defaultTypeFor, type Op } from "./features";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ROUTE_TYPES, TRAFFIC, routeType, routeStops } from "@/lib/ek/routes";
const routeTypeWater = (id?: string) => !!(id && routeType(id)?.water);
import { archetype, symbolsFor } from "@/lib/ek/lenses";
import { lengthKm, fmtDist, fmtDays } from "@/lib/ek/distance";
import { RouteDistance } from "./Scale";
import { isBannerProperty } from "@/lib/ek/banner";
import { EntryArtwork } from "../EntryArtwork";
import { markerLink } from "@/lib/ek/marker-library";
import {RegionalSparkPanel} from "./RegionalSparkPanel";

export function FeaturePanel({ projectId, map, feature, layers, onClose, run, onEditShape, isNew, onDetail,onFocus,onOpenChild, readOnly, onTrace, spanKm, aspect = 1, presetType, towns = [], onConnectRoad, onCollapse, onAddRegion, onSplitRegions, splitting, gridRef, calendar, calendarReady=true, year=null }: {
  /** Reference-grid square(s) this object sits in, shown while the grid is on. */
  gridRef?: string | null; calendar?: YearFormat|null; calendarReady?: boolean; year?:number|null;
  projectId: string; map: MapRow; feature: Feature; layers: Layer[]; onClose: () => void; presetType?: string; towns?: Feature[]; onConnectRoad?: (to: Feature) => void;
  onCollapse?: () => void; onAddRegion?: () => void; onSplitRegions?: () => void; splitting?: boolean;
  run: (op: Op) => Promise<void>; onEditShape: () => void; isNew: boolean; onDetail?: () => void;onFocus?:()=>void;onOpenChild?:()=>void; readOnly?: boolean; onTrace?: () => Promise<void>; spanKm?: number | null; aspect?: number;
}) {
  const { data: lore = [] } = useLoreIndex(projectId);
  const [browse, setBrowse] = useState<string[]>([]);
  const entry = lore.find((e) => e.id === feature.lore_entry_id);
  const layer = layers.find((l) => l.id === feature.layer_id);
  const [tracing, setTracing] = useState(false),[tab,setTab]=useState<"lore"|"geometry">("lore"),[fromYear,setFromYear]=useState(String(feature.valid_from??"")),[toYear,setToYear]=useState(String(feature.valid_to??""));
  const years=validFeatureYears(fromYear,toYear,calendar);
  const allFeatures=useFeatures(map.id);
  const [versionFrom,setVersionFrom]=useState(""),[versionTo,setVersionTo]=useState(""),[versionBusy,setVersionBusy]=useState(false);
  const versionPeriod=validFeatureYears(versionFrom,versionTo,calendar);
  const versions=featureHistoryVersions(feature,allFeatures.data??[]);
  const canVersion=calendarReady&&!readOnly&&!layer?.locked&&!allFeatures.isError&&!!allFeatures.data&&(!feature.lore_entry_id||!!entry&&((entry.start_year==null&&entry.end_year==null)||!!map.realm_id&&entry.realm_id===map.realm_id));
  let versionError="";
  if(canVersion&&versionPeriod&&versionPeriod.valid_from!==null){try{
   newHistoricalFeature(feature,allFeatures.data!,versionPeriod,"preview","");
   if(entry&&(entry.start_year!=null&&(versionPeriod.valid_to??Infinity)<entry.start_year||entry.end_year!=null&&versionPeriod.valid_from>entry.end_year))throw Error("This version falls outside the linked entry’s lifetime.");
  }catch(e){versionError=e instanceof Error?e.message:"Invalid historical version.";}}
  async function addHistoricalVersion(){
   if(!canVersion||versionBusy||versionError||!versionPeriod||versionPeriod.valid_from===null)return;
   setVersionBusy(true);
   try{
    const latest=await allFeatures.refetch();if(latest.isError||!latest.data)throw Error("Could not verify current map versions.");
    const fresh=latest.data.find(f=>f.id===feature.id);if(!fresh)throw Error("This feature was removed.");
    if(fresh.layer_id!==feature.layer_id||fresh.lore_entry_id!==feature.lore_entry_id||fresh.valid_from!==feature.valid_from||fresh.valid_to!==feature.valid_to)throw Error("This feature has changed. Reopen its inspector before versioning.");
    const copy=newHistoricalFeature(fresh,latest.data,versionPeriod,crypto.randomUUID(),new Date().toISOString());
    await run({t:"create",f:copy});toast.success("Historical version created. Choose its year on the Atlas timeline to edit its shape.");setVersionFrom("");setVersionTo("");
   }catch(e){toast.error(e instanceof Error?e.message:"Could not create historical version.");}finally{setVersionBusy(false);}
  }
  const shown = browse.length ? browse[browse.length - 1] : entry?.id;

  const update = async (after: Partial<Feature>) => {
    if (readOnly || layer?.locked) throw new Error("This object is read-only or its layer is locked.");
    const before = Object.fromEntries(Object.keys(after).map((k) => [k, feature[k as keyof Feature]])) as Partial<Feature>;
    await run({ t: "update", id: feature.id, before, after });
  };
  const upd = (after: Partial<Feature>) => { void update(after).catch((e) => toast.error(e.message)); };
  async function saveHistoricalDates(){
   if(!calendarReady||!years||versionBusy||readOnly||layer?.locked)return;
   setVersionBusy(true);
   try{const fresh=await allFeatures.refetch();if(fresh.isError||!fresh.data)throw Error("Could not verify feature history.");const old=fresh.data.find(f=>f.id===feature.id);if(!old||old.valid_from!==feature.valid_from||old.valid_to!==feature.valid_to||old.layer_id!==feature.layer_id)throw Error("This feature changed. Reopen the inspector before saving dates.");assertFeatureHistoryPeriod(old,fresh.data,years);await update(years);}
   catch(e){toast.error(e instanceof Error?e.message:"Could not save dates.");}finally{setVersionBusy(false);}
  }

  async function linkEntry(id: string) {
    const linked = lore.find((e) => e.id === id) ?? await supabase.from("lore_entries").select("*").eq("id", id).eq("project_id", projectId).single().then(({ data, error }) => { if (error) throw error; return data; });
    if (!linked) throw new Error("Lore is unavailable. Reload and try again.");
    await update(markerLink(feature, linked, layers));
  }

  return (
    <div role="region" aria-label="Object inspector" className="map-inspector absolute inset-x-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 flex max-h-[55dvh] min-w-0 flex-col overflow-hidden rounded-lg border bg-popover shadow-panel md:inset-x-auto md:bottom-24 md:right-3 md:top-32 md:max-h-none md:w-80">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        {browse.length > 0 && <button aria-label="Back" onClick={() => {setBrowse(browse.slice(0,-1));setTab("lore");}} className="-ml-1 grid h-8 w-8 place-items-center rounded hover:bg-accent"><ChevronLeft className="h-4 w-4" /></button>}
        <div className="min-w-0 flex-1"><p className="font-medium text-sm truncate">{entry?.name??feature.label??"Map feature"}</p><p className="text-[10px] text-muted-foreground truncate">{layer?.name??"Feature"} · {feature.kind}{readOnly?" · Read-only":""}</p></div>
        {!readOnly && !browse.length && <button aria-label={feature.is_secret ? "Secret — hidden from viewers" : "Hide from viewers"} aria-pressed={feature.is_secret} title={feature.is_secret ? "Secret: hidden from viewers" : "Hide from viewers"} onClick={() => upd({ is_secret: !feature.is_secret })}
          className={cn("inline-flex h-8 items-center gap-1 rounded px-2 text-xs hover:bg-accent", feature.is_secret ? "text-primary" : "text-muted-foreground")}><EyeOff className="h-3.5 w-3.5" />{feature.is_secret ? "Secret" : "Hide"}</button>}
        {onCollapse && <Button variant="ghost" size="icon" aria-label="Collapse inspector" onClick={onCollapse} className="h-11 w-11 shrink-0"><PanelRightClose /></Button>}
        <Button variant="ghost" size="icon" aria-label="Close inspector" onClick={onClose} className="h-11 w-11 shrink-0"><X /></Button>
      </div>
      {!browse.length&&!isNew&&<AtlasSelectionActions onFocus={onFocus} onOpenChild={onOpenChild} onDetail={!readOnly&&(feature.kind==="area"||feature.kind==="marker")?onDetail:undefined} onEditOutline={!readOnly&&(feature.kind==="area"||feature.kind==="line")?onEditShape:undefined}/>}
      {gridRef && <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b px-4 py-1.5 text-xs text-muted-foreground">
        <Grid3x3 aria-hidden className="h-3.5 w-3.5" /><span className="min-w-0 truncate">Grid <b className="font-semibold text-foreground">{gridRef}</b></span>
        <button type="button" aria-label="Copy grid reference" onClick={() => { void navigator.clipboard?.writeText(gridRef).then(() => toast.success("Grid reference copied"), () => toast.error("Couldn't copy the grid reference.")); }} className="grid h-8 w-8 place-items-center rounded hover:bg-accent"><Copy className="h-3.5 w-3.5" /></button>
      </div>}
      {!browse.length&&<div role="group" aria-label="Inspector sections" className="flex gap-1 border-b px-2 py-1"><Button size="sm" className="flex-1 min-h-10" variant={tab==="lore"?"secondary":"ghost"} aria-pressed={tab==="lore"} onClick={()=>setTab("lore")}>Lore & details</Button>{!readOnly&&<Button size="sm" className="flex-1 min-h-10" variant={tab==="geometry"?"secondary":"ghost"} aria-pressed={tab==="geometry"} onClick={()=>setTab("geometry")}>Map properties</Button>}</div>}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {!readOnly&&!layer?.locked&&!browse.length&&tab==="lore"&&calendarReady&&!feature.is_secret&&feature.kind==="area"&&!entry?.is_secret&&(entry?.type==="region"||(!feature.lore_entry_id&&layer?.category==="natural"&&(feature.style.region_proposal===true||layer.name==="Proposed regions")))&&<RegionalSparkPanel key={String(year)} map={map} feature={feature} year={year}/>}
        {(tab==="lore"||readOnly||browse.length>0)&&<>{shown ? (
          <EntryCard projectId={projectId} entryId={shown} onOpen={(id) => setBrowse([...browse, id])} mapId={map.id} />
        ) : readOnly ? (
          <p className="font-display text-xl">{feature.label || "Untitled place"}{feature.note && <span className="mt-2 block font-sans text-sm text-muted-foreground">{feature.note}</span>}</p>
        ) : (
          <LinkChooser projectId={projectId} map={map} feature={feature} layer={layer} isNew={isNew} presetType={presetType}
            onLinked={linkEntry} onNote={(label, note) => upd({ label, note })} />
        )}
        {!browse.length && feature.kind === "line" && spanKm && feature.geometry.length > 1 && (
          <div className="mt-4"><RouteDistance km={lengthKm(feature.geometry, spanKm, aspect)} water={routeTypeWater(feature.style.route)} /></div>
        )}
        {!browse.length && feature.kind === "line" && feature.geometry.length > 1 && <RoadStops projectId={projectId} map={map} feature={feature} spanKm={spanKm ?? null} aspect={aspect} readOnly={!!readOnly} onOpen={(id) => setBrowse([...browse, id])} />}</>}
        {!browse.length && !readOnly && tab==="geometry" && (
          <div className="space-y-5">
            {feature.kind === "area" && ["political", "landmass"].includes(layer?.category ?? "") && <div>
              <p className="eyebrow mb-1">Region</p>
              <Select value={entry?.type === "region" ? entry.id : "none"} onValueChange={(id) => { if (id !== "none") upd({ lore_entry_id: id, label: null }); }}>
                <SelectTrigger aria-label="Assign existing region"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="none">Select an existing region</SelectItem>{lore.filter((e) => e.type === "region").map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>}
            {feature.kind === "marker" && entry?.type === "settlement" && onConnectRoad && towns.length > 0 && <div>
              <p className="eyebrow mb-1">Connect road</p>
              <Select value="none" onValueChange={(id) => { const t = towns.find((x) => x.id === id); if (t) onConnectRoad(t); }}>
                <SelectTrigger aria-label="Connect a road to another town"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="none">Link a road to…</SelectItem>{towns.map((t) => <SelectItem key={t.id} value={t.id}>{lore.find((e) => e.id === t.lore_entry_id)?.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>}
            {entry && <button onClick={() => upd({ lore_entry_id: null, label: entry.name })} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"><Unlink className="h-3.5 w-3.5" />Unlink lore (keep as note)</button>}
            {feature.kind === "area" && entry && <Contested projectId={projectId} territoryId={entry.id} realmId={map.realm_id} feature={feature} upd={upd} />}
            <div className="grid grid-cols-2 gap-2">
              <div><p className="eyebrow mb-1">Layer</p>
                <Select value={feature.layer_id ?? ""} onValueChange={(v) => { const target = layers.find(l => l.id === v); if (target?.visible && !target.locked && archetype(target.category).tools.includes(feature.kind as 'marker')) upd({ layer_id: v }); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{layers.map((l) => <SelectItem key={l.id} value={l.id} disabled={l.locked || !l.visible || !archetype(l.category).tools.includes(feature.kind as 'marker')}>{l.name}</SelectItem>)}</SelectContent></Select></div>
              <div><p className="eyebrow mb-1">Colour</p>
                <input type="color" aria-label="Colour" value={feature.style.color ?? layer?.color ?? "#c8913a"} onChange={(e) => upd({ style: { ...feature.style, color: e.target.value } })} className="h-10 w-full cursor-pointer rounded-md border bg-transparent" /></div>
            </div>
            {feature.kind === "line" && archetype(layer?.category).routes && (
              <div className="grid grid-cols-2 gap-2">
                <div><p className="eyebrow mb-1">Route type</p>
                  <Select value={feature.style.route ?? "none"} onValueChange={(v) => upd({ style: { ...feature.style, route: v === "none" ? undefined : v, pattern: undefined, color: undefined } })}><SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="none">Plain line</SelectItem>{ROUTE_TYPES.map((r) => <SelectItem key={r.id} value={r.id}>{r.label}</SelectItem>)}</SelectContent></Select></div>
                <div><p className="eyebrow mb-1">Traffic</p>
                  <Select value={feature.style.traffic ?? "steady"} onValueChange={(v) => upd({ style: { ...feature.style, traffic: v } })}><SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{TRAFFIC.map((t) => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}</SelectContent></Select></div>
                {onTrace && <SparkButton actions={["text"]} variant="spark" size="sm" className="col-span-2" disabled={tracing} onClick={async () => { setTracing(true); try { await onTrace(); } finally { setTracing(false); } }}>
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" />{tracing ? "Spark is tracing…" : "Trace route with Spark"}</SparkButton>}
                {onTrace && <p className="col-span-2 text-xs text-muted-foreground">Spark keeps your start, end and stops, and finds a sensible way between them. Undo puts it back.</p>}
              </div>
            )}
            {feature.kind === "marker" && symbolsFor(layer?.category).length > 0 && (
              <div><p className="eyebrow mb-1">Symbol</p>
                <div className="grid grid-cols-5 gap-1.5">
                  <button onClick={() => upd({ style: { ...feature.style, icon: undefined } })} className={cn("rounded-md border py-2 text-xs", !feature.style.icon && "border-primary bg-primary/10")}>None</button>
                </div>
                {symbolsFor(layer?.category).map((set) => <div key={set.label} className="mt-2"><p className="mb-1 text-xs text-muted-foreground">{set.label}</p><div className="grid grid-cols-5 gap-1.5">
                  {set.symbols.map((w) => <button key={w.id} title={w.label} aria-label={w.label} onClick={() => upd({ style: { ...feature.style, icon: w.id } })} className={cn("grid place-items-center rounded-md border py-2", feature.style.icon === w.id && "border-primary bg-primary/10")}><w.icon className="h-4 w-4" /></button>)}
                </div></div>)}</div>
            )}
            {(feature.kind === "area" || feature.kind === "line") && (
              <div className="space-y-3">
                <div className="flex gap-1.5">
                  {(feature.kind === "area" ? ["solid", "stripes"] : ["solid", "dashed"]).map((p) => (
                    <button key={p} onClick={() => upd({ style: { ...feature.style, pattern: p as "solid" } })} className={cn("flex-1 rounded-md border py-2 text-xs capitalize", (feature.style.pattern ?? "solid") === p ? "border-primary bg-primary/10" : "")}>{p === "stripes" ? "Striped (contested)" : p}</button>
                  ))}
                </div>
                {feature.kind === "area" && <div><p className="eyebrow mb-1">Border line</p><div className="flex gap-1.5">
                  {(["solid", "dashed", "dotted"] as const).map((b) => <button key={b} onClick={() => upd({ style: { ...feature.style, border: b === "solid" ? undefined : b } })} className={cn("flex-1 rounded-md border py-2 text-xs capitalize", (feature.style.border ?? "solid") === b ? "border-primary bg-primary/10" : "")}>{b}</button>)}
                </div></div>}
                {feature.kind === "area" && <div><p className="eyebrow mb-2">Fill opacity</p><Slider value={[feature.style.fill ?? 0.25]} min={0} max={0.8} step={0.05} onValueCommit={([v]) => upd({ style: { ...feature.style, fill: v } })} /></div>}
              </div>
            )}
            <div><p className="eyebrow mb-1">Exists from / until (map calendar)</p>
              <div className="flex gap-2">
                <Input disabled={!calendarReady} aria-label="Exists from year" placeholder="Always" value={fromYear} onChange={e=>setFromYear(e.target.value)} />
                <Input disabled={!calendarReady} aria-label="Exists until year" placeholder="Still" value={toYear} onChange={e=>setToYear(e.target.value)} />
              </div>
              {!years&&<p className="text-xs text-destructive mt-1">Use whole years; start must not follow end.</p>}<Button size="sm" variant="outline" className="mt-2" disabled={!calendarReady||versionBusy||!years||years.valid_from===feature.valid_from&&years.valid_to===feature.valid_to} onClick={()=>void saveHistoricalDates()}>Save dates</Button>
            </div>
            <details className="rounded border p-2 text-xs space-y-2"><summary className="cursor-pointer font-medium">Historical versions ({versions.length||1})</summary>
              <p className="text-muted-foreground">Keep old borders and locations. Set the old feature’s end year, then copy it into a later, non-overlapping period. Edit the new shape at its own year. This does not alter lore dates or ownership relationships.</p>
              {versions.map(v=><p key={v.id}>{v.id===feature.id?"Current inspector: ":""}{v.valid_from==null?"Open start":historyFormatYear(v.valid_from,calendar)} – {v.valid_to==null?"Open end":historyFormatYear(v.valid_to,calendar)}</p>)}
              {feature.style.region_feature_id&&canVersion&&<Button size="sm" variant="outline" disabled={versionBusy} onClick={()=>{if(window.confirm("Freeze this feature’s current shared boundary? Future edits of the source region will no longer reshape this historical feature.")){void update(freezeHistoricalBoundary(feature,allFeatures.data!)).then(()=>toast.success("Boundary frozen"),e=>toast.error(e.message));}}}>Freeze shared boundary for history</Button>}
              {!canVersion?<p className="text-muted-foreground">Current feature data and a compatible map calendar are required. Dated cross-world lore needs its own aligned placement.</p>:<>
                <div className="grid grid-cols-2 gap-2"><div><Label htmlFor="atlas-version-from">New from year</Label><Input id="atlas-version-from" value={versionFrom} onChange={e=>setVersionFrom(e.target.value)} placeholder="Required"/></div><div><Label htmlFor="atlas-version-to">New until year</Label><Input id="atlas-version-to" value={versionTo} onChange={e=>setVersionTo(e.target.value)} placeholder="Open"/></div></div>
                {versionError&&<p role="alert" className="text-destructive">{versionError}</p>}
                <Button size="sm" variant="outline" disabled={versionBusy||!versionPeriod||versionPeriod.valid_from===null||!!versionError} onClick={()=>void addHistoricalVersion()}>Create historical version</Button>
              </>}
            </details>
            <div className="flex flex-wrap gap-2">
              {feature.kind === "area" && layer?.category === "landmass" && onAddRegion && <Button variant="default" size="sm" onClick={onAddRegion}><Plus className="mr-1.5 h-3.5 w-3.5" />Add state / region</Button>}
              {feature.kind === "area" && onSplitRegions && <SparkButton actions={["text"]} variant="spark" size="sm" disabled={splitting} onClick={onSplitRegions}><Sparkles className="mr-1.5 h-3.5 w-3.5" />{splitting ? "Spark is drawing…" : "Split into states with Spark"}</SparkButton>}
              {isNew&&(feature.kind==="area"||feature.kind==="line")&&<Button variant="outline" size="sm" onClick={onEditShape}><PenTool className="mr-1.5 h-3.5 w-3.5" />Edit outline</Button>}
              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => { if(window.confirm("Delete this map feature? Linked lore is retained."))void run({t:"delete",f:feature}).then(onClose,e=>toast.error(e.message)); }}><Trash2 className="mr-1.5 h-3.5 w-3.5" />Delete</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function LinkChooser({ projectId, map, feature, layer, isNew, onLinked, onNote, presetType }: {
  projectId: string; map: MapRow; feature: Feature; layer?: Layer; isNew: boolean; presetType?: string; onLinked: (id: string) => Promise<void>; onNote: (label: string, note: string) => void;
}) {
  const { data: lore = [] } = useLoreIndex(projectId);
  const invalidate = useInvalidateLore(projectId);
  const [mode, setMode] = useState<"create" | "link" | "note">(isNew ? "create" : feature.label || feature.note ? "note" : "create");
  const [name, setName] = useState(feature.label ?? ""); const [type, setType] = useState(presetType ?? defaultTypeFor(feature.kind, layer?.category));
  const [summary, setSummary] = useState(""); const [note, setNote] = useState(feature.note ?? "");
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!name.trim()) return; setBusy(true);
    try {
      const props: Property[] = (typeDef(type).props ?? []).map((k) => ({ key: k, value: "" }));
      const e = await createEntry({ project_id: projectId, name: name.trim(), type, summary: summary || null, realm_id: map.realm_id, properties: props });
      invalidate(); await onLinked(e.id);
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  }
  const tab = (m: typeof mode, icon: React.ReactNode, label: string) => (
    <button onClick={() => setMode(m)} className={cn("flex flex-1 flex-col items-center gap-1 rounded-md border py-2.5 text-xs", mode === m ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground")}>{icon}{label}</button>
  );
  return (
    <div>
      <div className="flex gap-2">{tab("create", <Plus className="h-4 w-4" />, "Create lore")}{tab("link", <Link2 className="h-4 w-4" />, "Link existing")}{tab("note", <StickyNote className="h-4 w-4" />, "Quick note")}</div>
      <div className="mt-4">
        {mode === "create" && (
          <form onSubmit={(e) => { e.preventDefault(); create(); }} className="space-y-3">
            <Input autoFocus placeholder="Name, e.g. Halewick" value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
            <TypeSelect value={type} onChange={setType} className="h-11" />
            <Textarea placeholder="A first line about it (optional)" value={summary} onChange={(e) => setSummary(e.target.value)} rows={2} />
            <p className="text-xs text-muted-foreground">Its “Found in” place is filled in from the area it sits in.</p>
            <Button type="submit" className="h-11 w-full" disabled={busy || !name.trim()}>Create & link</Button>
          </form>
        )}
        {mode === "link" && <EntryPicker autoFocus entries={presetType ? [...lore.filter((e) => e.type === presetType), ...lore.filter((e) => e.type !== presetType)] : lore} onPick={(e) => { void onLinked(e.id).catch((err) => toast.error(err.message)); }} />}
        {mode === "note" && (
          <form onSubmit={(e) => { e.preventDefault(); onNote(name, note); toast.success("Note saved"); }} className="space-y-3">
            <Input placeholder="Label" value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
            <Textarea placeholder="Note — convert to lore any time" value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
            <div className="flex gap-2"><Button type="submit" variant="secondary" className="flex-1">Save note</Button><Button type="button" variant="outline" onClick={() => { setSummary(note); setMode("create"); }}>Convert to lore</Button></div>
          </form>
        )}
      </div>
    </div>
  );
}

function EntryCard({ projectId, entryId, onOpen, mapId }: { projectId: string; entryId: string; onOpen: (id: string) => void; mapId: string }) {
  const { data: lore = [] } = useLoreIndex(projectId);
  const { data: maps = [] } = useMaps(projectId);
  const { data: feats = [] } = useEntryFeatures(entryId);
  const e = lore.find((x) => x.id === entryId);
  const { data: full } = useEntry(entryId);
  if (!e) return <p className="text-sm text-muted-foreground">This entry is hidden or still loading.</p>;
  const excerpt = publicText(full?.body).trim();
  const T = typeDef(e.type);
  const props = (Array.isArray(e.properties) ? (e.properties as unknown as Property[]) : []).filter((p) => p.key && p.value && !p.key.startsWith("_") && !isBannerProperty(p.key));
  const elsewhere = [...new Set(feats.map((f) => f.map_id))].filter((id) => id !== mapId);
  const ownMap = maps.find((m) => m.lore_entry_id === e.id && m.id !== mapId);
  return (
    <div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><T.icon className="h-3.5 w-3.5" />{T.label}</div>
      <h2 className="mt-1 text-2xl font-semibold">{e.name}</h2>
      {e.summary && <p className="mt-1 text-sm text-muted-foreground">{e.summary}</p>}
      <div className="mt-3 overflow-hidden rounded-lg empty:hidden [&_img]:max-h-48 [&_img]:w-full [&_img]:object-cover"><EntryArtwork entry={e} /></div>
      {excerpt && <p className="mt-3 line-clamp-6 whitespace-pre-line text-sm leading-relaxed">{excerpt}</p>}
      {props.length > 0 && <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">{props.map((p, i) => <div key={i} className="contents"><dt className="text-muted-foreground">{p.key}</dt><dd>{p.value}</dd></div>)}</dl>}
      {(commerceTypes as readonly string[]).includes(e.type)&&!e.is_secret&&<details className="mt-4 rounded border p-2"><summary className="cursor-pointer font-medium text-sm">Commerce & trade</summary><dl className="mt-2 space-y-1">{economicFacts(e.properties).map(f=><div key={f.label} className="text-xs break-words"><dt className="text-muted-foreground">{f.label}</dt><dd>{f.value}</dd></div>)}</dl><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:e.id}} hash="commerce-forge" className="mt-2 block text-sm text-primary hover:underline">Open Commerce Forge</Link></details>}
      <div className="mt-5"><RelationshipsPanel projectId={projectId} entryId={e.id} onOpen={onOpen} /></div>
      {(elsewhere.length > 0 || ownMap) && (
        <div className="mt-5"><p className="eyebrow">Also on</p>
          <ul className="mt-1.5 space-y-1 text-sm">
            {ownMap && <li><Link to="/p/$projectId/atlas/$mapId" params={{ projectId, mapId: ownMap.id }} className="text-primary hover:underline">Its own map: {ownMap.name} →</Link></li>}
            {elsewhere.map((id) => <li key={id}><Link to="/p/$projectId/atlas/$mapId" params={{ projectId, mapId: id }} search={{ focus: feats.find((f) => f.map_id === id)?.id }} className="text-primary hover:underline">{maps.find((m) => m.id === id)?.name}</Link></li>)}
          </ul>
        </div>
      )}
      <div className="mt-5 flex flex-wrap gap-2"><Button asChild variant="secondary" size="sm"><Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: e.id }}><ExternalLink className="mr-1.5 h-3.5 w-3.5" />Open full entry</Link></Button>{e.project_id===projectId&&!e.is_secret&&<><Button asChild variant="outline" size="sm"><Link to="/p/$projectId/lore" params={{projectId}} search={{studio:"scenes",subject:e.id}}>Open scenes here</Link></Button>{audioToolFor(e.type)&&<Button asChild variant="outline" size="sm"><Link to="/p/$projectId/lore" params={{projectId}} search={{studio:"audio",subject:e.id}}>Open audio</Link></Button>}{supportsSoundForge(e.type)&&<Button asChild variant="outline" size="sm"><Link to="/p/$projectId/lore" params={{projectId}} search={{studio:"audio",subject:e.id,audioTool:"sounds"}}>Open soundscape</Link></Button>}</>}</div>
    </div>
  );
}

function Contested({ projectId, territoryId, realmId, feature, upd }: { projectId: string; territoryId: string; realmId: string | null; feature: Feature; upd: (a: Partial<Feature>) => void }) {
  const { data: rels = [] } = useRelationships(projectId);
  const { data: lore = [] } = useLoreIndex(projectId);
  const qc = useQueryClient(); const invalidate = useInvalidateLore(projectId);
  const [adding, setAdding] = useState(false);
  const claimants = rels.filter((r) => r.rel_type === "claims" && r.target_id === territoryId);
  const holder = rels.find((r) => r.rel_type === "controls" && r.target_id === territoryId);
  const name = (id: string) => lore.find((e) => e.id === id)?.name ?? "?";
  const refresh = () => qc.invalidateQueries({ queryKey: qk.rels(projectId) });
  const contested = claimants.length >= 2;
  async function addClaim(id: string) {
    try {
      await createRelationship({ project_id: projectId, source_id: id, target_id: territoryId, rel_type: "claims" }); refresh(); setAdding(false);
      if (claimants.length + 1 >= 2 && feature.style.pattern !== "stripes") upd({ style: { ...feature.style, pattern: "stripes", stripe2: feature.style.stripe2 ?? "#3b6fb6" } });
    } catch (e) { toast.error((e as Error).message); }
  }
  async function removeClaim(id: string) {
    const { error } = await supabase.from("entity_relationships").delete().eq("id", id);
    if (error) toast.error(error.message); else refresh();
  }
  async function setHolder(id: string) {
    try {
      if (holder) await supabase.from("entity_relationships").delete().eq("id", holder.id);
      if (id !== "none") await createRelationship({ project_id: projectId, source_id: id, target_id: territoryId, rel_type: "controls" });
      refresh();
    } catch (e) { toast.error((e as Error).message); }
  }
  async function saveReason(id: string, reason: string) {
    const { error } = await supabase.from("entity_relationships").update({ notes: reason || null }).eq("id", id);
    if (error) toast.error(error.message); else refresh();
  }
  async function conflict() {
    try {
      const ev = await createEntry({ project_id: projectId, type: "event", realm_id: realmId, name: `Conflict over ${name(territoryId)}`, summary: `Claimed by ${claimants.map((c) => name(c.source_id)).join(" and ")}.${holder ? ` Held by ${name(holder.source_id)}.` : ""}` });
      await createRelationship({ project_id: projectId, source_id: ev.id, target_id: territoryId, rel_type: "occurred_at" });
      for (const c of claimants) await createRelationship({ project_id: projectId, source_id: c.source_id, target_id: ev.id, rel_type: "participated_in" });
      invalidate(); toast.success("Conflict recorded — add its dates on the timeline");
    } catch (e) { toast.error((e as Error).message); }
  }
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex items-center justify-between"><p className="eyebrow">Ownership & claims</p>{contested && <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] text-destructive">Contested</span>}</div>
      <div><p className="mb-1 text-xs text-muted-foreground">Held by (who actually controls it)</p>
        <Select value={holder?.source_id ?? "none"} onValueChange={setHolder}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="none">Nobody / unknown</SelectItem>{lore.filter((e) => CLAIMANT_TYPES.includes(e.type)).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select></div>
      <div><p className="text-xs text-muted-foreground">Claimed by</p>
        {claimants.length === 0 && <p className="mt-1 text-sm text-muted-foreground">No competing claims.</p>}
        <ul className="mt-1 space-y-2">{claimants.map((c) => (
          <li key={c.id} className="text-sm">
            <div className="flex items-center gap-2"><span className="flex-1 font-medium">{name(c.source_id)}</span>
              <button aria-label={`Remove ${name(c.source_id)}'s claim`} onClick={() => removeClaim(c.id)} className="text-muted-foreground hover:text-destructive"><X className="h-3.5 w-3.5" /></button></div>
            <input defaultValue={c.notes ?? ""} placeholder="Why? e.g. ancestral right, treaty of 1203" onBlur={(e) => { if (e.target.value !== (c.notes ?? "")) saveReason(c.id, e.target.value); }}
              className="mt-1 h-8 w-full rounded-md border bg-transparent px-2 text-xs" />
          </li>))}</ul>
      </div>
      {contested && (
        <div className="flex items-center gap-2 text-xs"><span className="text-muted-foreground">Stripe colours</span>
          <input type="color" aria-label="First stripe colour" value={feature.style.color ?? "#c0504d"} onChange={(e) => upd({ style: { ...feature.style, color: e.target.value, pattern: "stripes" } })} className="h-7 w-9 cursor-pointer rounded border bg-transparent" />
          <input type="color" aria-label="Second stripe colour" value={feature.style.stripe2 ?? "#3b6fb6"} onChange={(e) => upd({ style: { ...feature.style, stripe2: e.target.value, pattern: "stripes" } })} className="h-7 w-9 cursor-pointer rounded border bg-transparent" /></div>
      )}
      {adding ? <div><EntryPicker entries={lore.filter((e) => CLAIMANT_TYPES.includes(e.type))} exclude={claimants.map((c) => c.source_id)} onPick={(e) => addClaim(e.id)} /></div>
        : <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setAdding(true)}><Plus className="mr-1 h-3.5 w-3.5" />Add claimant</Button>
          {contested && <Button size="sm" variant="ghost" onClick={conflict}><Swords className="mr-1 h-3.5 w-3.5" />Record conflict</Button>}</div>}
    </div>
  );
}
const CLAIMANT_TYPES = ["faction", "kingdom", "civilisation", "character", "ruler", "house", "organisation", "religion"];

type Node = { type?: string; text?: string; content?: Node[] };
/** Body text without secret sections, so popovers never leak spoilers. */
export function publicText(doc: unknown): string {
  const walk = (n: Node): string => n.type === "secret" ? "" : n.text ?? (n.content ?? []).map(walk).join(["paragraph", "heading", "blockquote", "listItem"].includes(n.type ?? "") ? "" : "\n").concat(["paragraph", "heading"].includes(n.type ?? "") ? "\n" : "");
  return doc ? walk(doc as Node).replace(/\n{3,}/g, "\n\n") : "";
}

/** Towns and places this road passes, with the distance of each leg, and one click to record them as lore connections. */
function RoadStops({ projectId, map, feature, spanKm, aspect, readOnly, onOpen }: { projectId: string; map: MapRow; feature: Feature; spanKm: number | null; aspect: number; readOnly: boolean; onOpen: (id: string) => void }) {
  const { data: feats = [] } = useFeatures(map.id);
  const { data: lore = [] } = useLoreIndex(projectId);
  const { data: rels = [] } = useRelationships(projectId);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const markers = feats.filter((f) => f.kind === "marker" && f.lore_entry_id && f.id !== feature.id) as Feature[];
  const stops = routeStops(feature.geometry, markers, aspect);
  if (!stops.length) return <p className="mt-4 text-xs text-muted-foreground">Start and end this route on town markers to connect them and see the distance between each stop.</p>;
  const name = (id: string | null) => lore.find((e) => e.id === id)?.name ?? "Unnamed place";
  const road = feature.lore_entry_id;
  const ids = [...new Set(stops.map((s) => s.f.lore_entry_id!))];
  const missing = road ? ids.filter((id) => !rels.some((r) => r.rel_type === "connects" && r.source_id === road && r.target_id === id)) : [];
  async function record() {
    if (!road) return; setBusy(true);
    try { for (const id of missing) await createRelationship({ project_id: projectId, source_id: road, target_id: id, rel_type: "connects" }); await qc.invalidateQueries({ queryKey: qk.rels(projectId) }); toast.success("Road connections saved to lore"); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="mt-4">
      <p className="eyebrow">Stops along the way</p>
      <ol className="mt-2 space-y-1 text-sm">
        {stops.map((s, i) => (
          <li key={s.f.id} className="flex items-baseline gap-2">
            <button className="truncate text-left text-primary hover:underline" onClick={() => onOpen(s.f.lore_entry_id!)}>{name(s.f.lore_entry_id)}</button>
            {i > 0 && spanKm && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{fmtDist((s.along - stops[i - 1].along) * spanKm)} · {fmtDays(((s.along - stops[i - 1].along) * spanKm) / 30)} on foot</span>}
          </li>
        ))}
      </ol>
      {!readOnly && road && missing.length > 0 && <Button size="sm" variant="secondary" className="mt-3" disabled={busy} onClick={record}><Link2 className="mr-1.5 h-3.5 w-3.5" />Record {missing.length} connection{missing.length > 1 ? "s" : ""} in lore</Button>}
      {!readOnly && !road && <p className="mt-2 text-xs text-muted-foreground">Create a lore entry for this road above to save these connections and add notes about it.</p>}
    </div>
  );
}
