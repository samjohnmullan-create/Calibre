import { LibraryPlaceButton, type LibraryDropProps } from "./LibraryPlaceButton";
import {TokenCircle} from "@/components/ek/TokenCircle";
import { useMemo,useState, type Dispatch, type SetStateAction } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Building2, Leaf, Crown, Route, History, BookOpen, ChevronRight, Search, MapPin, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MAP_CONTENT, availableFilters, contentArtwork, filterContent, navigateContent, permittedContent, sectionEntries, type ContentNavigation, type NavigationEntry, type NavigationFeature } from "@/lib/ek/map-navigation";
import { useSignedUrl } from "@/lib/ek/api";

const ICONS = { places: Building2, nature: Leaf, realms: Crown, routes: Route, history: History, lore: BookOpen };

/** Read-only discovery. Editing actions are supplied by the existing route, never by this browser. */
export function ContentBrowser({ projectId, entries, features, canReadSecrets, state, setState, loading, error, onPlace, onCreateToken, ...drop }: LibraryDropProps & {
  projectId: string; entries: NavigationEntry[]; features: NavigationFeature[]; canReadSecrets: boolean;
  state: ContentNavigation; setState: Dispatch<SetStateAction<ContentNavigation>>; loading?: boolean; error?: boolean;
  onPlace?: (entry: NavigationEntry) => void; onCreateToken?: (entry: NavigationEntry) => void;
}) {
  const permitted = useMemo(() => permittedContent(entries, projectId, canReadSecrets), [entries, projectId, canReadSecrets]);
  const safeFeatures = useMemo(() => features.filter((f) => canReadSecrets || !f.is_secret), [features, canReadSecrets]);
  const category = MAP_CONTENT.find((c) => c.id === state.category);
  const section = category?.sections.find((s) => s.id === state.section);
  const scoped = useMemo(() => sectionEntries(permitted, section, safeFeatures).filter((e) => section || !category || category.sections.some((s) => sectionEntries([e], s, safeFeatures).length)), [permitted, section, category, safeFeatures]);
  const filters = useMemo(() => availableFilters(scoped), [scoped]);
  const [placement,setPlacement]=useState<"all"|"unplaced"|"placed">("all");
  const [browseCategories,setBrowseCategories]=useState(false);
  const linkedIds=useMemo(()=>new Set(safeFeatures.map(f=>f.lore_entry_id)),[safeFeatures]);
  const results = useMemo(() => filterContent(scoped, state.query, state.filters).filter(e=>placement==="all"||(placement==="placed")===linkedIds.has(e.id)).sort((a,b)=>Number(linkedIds.has(a.id))-Number(linkedIds.has(b.id))||a.name.localeCompare(b.name)), [scoped, state.query, state.filters,placement,linkedIds]);
  const annotations = section?.annotations ? safeFeatures.filter((f) => !f.lore_entry_id && f.label && f.label.toLowerCase().includes(state.query.toLowerCase())) : [];
  const go = (cat: string | null, sub: string | null = null) => setState((s) => navigateContent(s, cat, sub));
  return <section aria-label="Map content" className="w-full min-w-0 space-y-3 border-t pt-3">
    <nav aria-label="Lore library navigation" className="flex min-w-0 flex-wrap items-center gap-1 text-xs">
      {category && <Button variant="ghost" size="icon" aria-label="Back to categories" className="h-11 w-11" onClick={() => go(section ? category.id : null)}><ArrowLeft className="h-4 w-4" /></Button>}
      <Button variant="ghost" size="sm" className="h-11 px-2" onClick={() => go(null)}>Lore library</Button>
      {category && <><ChevronRight className="h-3 w-3" /><Button variant="ghost" size="sm" className="h-11 px-2" onClick={() => go(category.id)}>{category.label}</Button></>}
      {section && <><ChevronRight className="h-3 w-3" /><span aria-current="page" className="font-medium">{section.label}</span></>}
    </nav>
    <div className="relative"><Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" /><Input aria-label="Search map content" placeholder={section ? `Search ${section.label.toLowerCase()}…` : category ? `Search ${category.label.toLowerCase()}…` : "Search existing lore…"} value={state.query} onChange={(e) => setState((s) => ({ ...s, query: e.target.value }))} className="h-11 pl-9" /></div>
    <div role="group" aria-label="Placement status" className="flex flex-wrap gap-1">{(["all","unplaced","placed"] as const).map(v=><Button key={v} type="button" size="sm" className="min-h-10" variant={placement===v?"secondary":"ghost"} aria-pressed={placement===v} onClick={()=>setPlacement(v)}>{v==="all"?"All lore":v==="unplaced"?"Unplaced":"On this map"}</Button>)}{!section&&<Button size="sm" variant="outline" className="min-h-10" aria-expanded={browseCategories} onClick={()=>setBrowseCategories(v=>!v)}>Categories</Button>}</div>
    {!section && (browseCategories||!!category) && <div className="grid grid-cols-2 gap-1.5">
      {(category ? category.sections : MAP_CONTENT).map((item) => {
        const Icon = category ? ICONS[category.icon] : ICONS[MAP_CONTENT.find((c) => c.id === item.id)?.icon ?? "lore"];
        return <Button key={item.id} variant="outline" onClick={() => go(category?.id ?? item.id, category ? item.id : null)} className="h-auto min-h-11 justify-start gap-2 whitespace-normal px-2 py-2 text-left text-xs"><Icon className="h-4 w-4 shrink-0 text-primary" /><span className="min-w-0">{item.label}</span></Button>;
      })}
    </div>}
    {!category && state.recent.length > 0 && <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"><span>Recent</span>{state.recent.map((path) => {
      const [catId, subId] = path.split("/"); const cat = MAP_CONTENT.find((c) => c.id === catId); const sub = cat?.sections.find((s) => s.id === subId);
      return cat ? <Button key={path} variant="ghost" size="sm" className="h-11 px-2 text-xs" onClick={() => go(cat.id, sub?.id ?? null)}>{sub?.label ?? cat.label}</Button> : null;
    })}</div>}
    {<>
      {!section?.annotations && filters.length > 0 && <div className="grid grid-cols-2 gap-2">{filters.map((filter) => <Select key={filter.key} value={state.filters[filter.key] ?? "all"} onValueChange={(v) => setState((s) => ({ ...s, filters: { ...s.filters, [filter.key]: v === "all" ? "" : v } }))}><SelectTrigger aria-label={`Filter ${filter.key}`} className="h-11 min-w-0 text-xs"><SelectValue placeholder={filter.key} /></SelectTrigger><SelectContent><SelectItem value="all">All {filter.key.toLowerCase()}</SelectItem>{filter.values.map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select>)}
        {Object.values(state.filters).some(Boolean) && <Button variant="ghost" size="sm" className="h-11 text-xs" onClick={() => setState((s) => ({ ...s, filters: {} }))}><X className="h-3 w-3" />Clear filters</Button>}
      </div>}
      {drop.onDropEntry && !section?.annotations && <p className="text-xs text-muted-foreground">Drag an icon onto the map, or tap an entry and choose a spot.</p>}
      <div aria-live="polite" className="text-xs text-muted-foreground">{loading ? "Loading lore…" : error ? "Lore could not be loaded." : `${section?.annotations ? annotations.length : results.length} ${section?.annotations ? "annotations" : "entries"}`}</div>
      {!loading && !error && <div className="space-y-1">
        {section?.annotations ? annotations.map((f) => <div key={f.id} className="border-b py-2 text-sm">{f.label}</div>) : <div className="space-y-1">{results.slice(0, 50).map((entry) => <LibraryItem {...drop} key={entry.id} projectId={projectId} entry={entry} linked={safeFeatures.some((f) => f.lore_entry_id === entry.id)} onPlace={onPlace} onCreateToken={onCreateToken} />)}</div>}
        {(section?.annotations ? annotations.length === 0 : results.length === 0) && <p className="py-3 text-sm text-muted-foreground">{state.query || Object.values(state.filters).some(Boolean) ? "No matching entries." : section?.annotations ? "No annotations on this map." : section?.classification ? "No entries classified here yet." : "No existing entries in this category."}</p>}
        {!section?.annotations && results.length > 50 && <p className="text-xs text-muted-foreground">Showing 50 of {results.length}. Narrow your search.</p>}
      </div>}
    </>}
  </section>;
}

function LibraryItem({ projectId, entry, linked, onPlace, onCreateToken, ...drop }: LibraryDropProps & { projectId: string; entry: NavigationEntry; linked: boolean; onPlace?: (entry: NavigationEntry) => void; onCreateToken?: (entry: NavigationEntry) => void }) {
  const art = contentArtwork(entry);
  const { data: url, isError } = useSignedUrl(art.token ?? art.banner ?? art.cover);
  return <article className="min-w-0 rounded-md border p-1.5">
    <LibraryPlaceButton {...drop} entry={entry} onPlace={onPlace}>
      <span data-drag-icon className="grid size-12 shrink-0 touch-none place-items-center overflow-hidden">{art.token?<TokenCircle diameter="preview">{url&&!isError?<img draggable={false} src={url} alt={`${entry.name} token`} loading="lazy" className="h-full w-full object-contain"/>:<MapPin className="size-7 text-muted-foreground"/>}</TokenCircle>:url && !isError ? <img draggable={false} src={url} alt={`${entry.name} artwork`} loading="lazy" className="size-12 object-contain" /> : <TokenCircle diameter="preview"><MapPin className="size-7 text-muted-foreground"/></TokenCircle>}</span>
      <span className="min-w-0 flex-1 break-words text-left text-xs font-medium">{entry.name}<span className="block font-normal text-muted-foreground">{entry.type}{linked?" · On map":""}</span></span>
    </LibraryPlaceButton>

    <p className="px-1 text-[10px] text-muted-foreground">{art.token ? (isError ? "Token unavailable · fallback" : "Lore token") : art.banner ? "Banner · no token" : "No token · fallback symbol"}</p>
    <div className="mt-1 flex flex-wrap justify-center gap-1">
      <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: entry.id }} aria-label={`Open ${entry.name} lore`} className="grid h-11 w-11 place-items-center rounded-md text-muted-foreground hover:bg-accent" title="Open lore"><BookOpen className="h-4 w-4" /></Link>
      {onCreateToken && <Button variant="ghost" size="sm" aria-label={`Open token controls in lore for ${entry.name}`} className="h-11 px-2 text-[11px]" onClick={() => onCreateToken(entry)}>{art.token ? "Edit token in lore" : "Create token in lore"}</Button>}
    </div>
  </article>;
}