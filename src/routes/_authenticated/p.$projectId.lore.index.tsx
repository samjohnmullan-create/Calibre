import {WorldAuditWorkspace} from "@/components/ek/WorldAuditWorkspace";
import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
import {LoreCatalogueNav} from "@/components/ek/LoreCatalogueNav";
import {validCollection,matchesCollection,classifyLore,type LoreCollection} from "@/lib/ek/lore-catalogue";
import {NaturalForgeWorkspace} from "@/components/ek/NaturalForgeWorkspace";
import {handoffId} from "@/lib/ek/studio-handoff";
import {ProjectMediaGallery} from "@/components/ek/ProjectMediaGallery";
import { AudioStudio } from "@/components/ek/AudioStudio";
import { SceneLibrary } from "@/components/ek/SceneLibrary";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState,useEffect } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ChevronRight, LayoutGrid, ListTree, List, Plus, ScrollText, Star, Upload, SlidersHorizontal, EyeOff, ChevronLeft } from "lucide-react";
import { loreIndexQuery, useMyRole, useRelationships, type LoreEntry } from "@/lib/ek/api";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { containmentTree, type TreeNode } from "@/lib/ek/graph";
import { typeDef } from "@/lib/ek/lore-types";
import { EmptyPrimer } from "@/components/ek/EmptyPrimer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EntryArtwork } from "@/components/ek/EntryArtwork";
import { NewEntryDialog } from "@/components/ek/NewEntryDialog";
import { cn } from "@/lib/utils";
import {canonState,CANON_LABELS,CANON_STATES,type CanonState} from "@/lib/ek/canon-status";
import {filterLoreLibrary,pageOf,DEFAULT_LORE_FILTERS,type LoreFilters} from "@/lib/ek/lore-library";
import { worldTagCounts } from "@/lib/ek/tags";

export const Route = createFileRoute("/_authenticated/p/$projectId/lore/")({
  staticData: { sitemap: false },
  loader: async ({ context, params }) => { await context.queryClient.ensureQueryData(loreIndexQuery(params.projectId)); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  validateSearch: (s: Record<string, unknown>): { tag?: string; cat?: string; studio?: "scenes" | "audio" | "herbalist" | "alchemist" | "media" | "audit"; subject?: string; book?: string; chapter?: string; audioTool?: "sounds" | "music"; collection?:LoreCollection } => ({
    subject: handoffId(s.subject), book: handoffId(s.book), chapter: handoffId(s.chapter), audioTool:s.audioTool==="sounds"||s.audioTool==="music"?s.audioTool:undefined,collection:validCollection(s.collection),
    ...(s.studio==="scenes"||s.studio==="audio"||s.studio==="herbalist"||s.studio==="alchemist"||s.studio==="media"||s.studio==="audit"?{studio:s.studio}:{}),
    ...(typeof s.tag === "string" && s.tag ? { tag: s.tag } : {}),
    ...(typeof s.cat === "string" && s.cat ? { cat: s.cat } : {}),
  }),
  head: () => ({ meta: [{"title": "Lore — Forge & Ink"}, {"name": "description", "content": "Browse your world’s people, places, groups and canonical lore."}, {"property": "og:title", "content": "Lore — Forge & Ink"}, {"property": "og:description", "content": "Browse your world’s people, places, groups and canonical lore."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: LoreLibrary,
});

function LoreLibrary() {
  const { projectId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { data: lore } = useSuspenseQuery(loreIndexQuery(projectId));
  // Category and tag live in the address so entry pages can link straight to a filtered library.
  const cat = search.cat ?? null; const tag = search.tag ?? null;
  const collection=search.collection??(cat||tag?"all":"world");
  function setCollection(v:LoreCollection){setFilters(f=>({...f,type:""}));void navigate({search:prev=>({...prev,collection:v,cat:undefined}),replace:true});}
  const setTag = (t: string | null) => navigate({ search: (prev) => ({ ...prev, tag: t ?? undefined }), replace: true });
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"cards" | "list" | "tree">("list");
  const [filters,setFilters]=useState(DEFAULT_LORE_FILTERS),[page,setPage]=useState(0),[filterOpen,setFilterOpen]=useState(false);
  useEffect(()=>{try{const saved=localStorage.getItem("calibre:lore-view");if(saved==="cards"||saved==="list"||saved==="tree")setView(saved);}catch{}},[]);
  function changeView(v:typeof view){setView(v);setPage(0);try{localStorage.setItem("calibre:lore-view",v);}catch{}}
  const { data: rels = [] } = useRelationships(projectId);
  const { data: role } = useMyRole(projectId);
  const canEdit = role === "owner" || role === "editor";
  const tags = useMemo(() => worldTagCounts(lore), [lore]);
  const [allTags, setAllTags] = useState(false);
  const list=useMemo(()=>filterLoreLibrary(lore,{...filters,query:q,category:cat,tag},t=>typeDef(t).category).filter(e=>matchesCollection(e,collection)),[lore,filters,q,cat,tag,collection]);
  const paging=pageOf(list,page);
  useEffect(()=>setPage(0),[projectId,cat,tag,q,filters,collection]);
  const types=[...new Set(lore.filter(e=>(!cat||typeDef(e.type).category===cat)&&matchesCollection(e,collection)).map(e=>e.type))].sort((a,b)=>typeDef(a).label.localeCompare(typeDef(b).label));
  const filterCount=Number(!!filters.type)+Number(filters.canon!=="all")+Number(filters.favourite)+Number(filters.secret!=="all");
  if(search.studio==="audit")return <WorldAuditWorkspace key={projectId} projectId={projectId} canEdit={canEdit}/>;
  if(search.studio==="media")return <ProjectMediaGallery key={projectId} projectId={projectId} entries={lore} canEdit={canEdit}/>;
  if(search.studio==="audio")return <AudioStudio key={[projectId,search.subject,search.book,search.chapter,search.audioTool].join(":")} projectId={projectId} entries={lore} canEdit={canEdit} subjectId={search.subject} bookId={search.book} chapterId={search.chapter} audioTool={search.audioTool}/>;
  if(search.studio==="herbalist"||search.studio==="alchemist")return <NaturalForgeWorkspace key={[projectId,search.studio,search.subject].join(":")} projectId={projectId} mode={search.studio} entries={lore} canEdit={canEdit} subjectId={search.subject}/>;
  if(search.studio==="scenes")return <SceneLibrary key={[projectId,search.subject].join(":")} projectId={projectId} entries={lore} canEdit={canEdit} subjectId={search.subject}/>;

  return (
    <div className="workspace-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">Encyclopedia</p><h1 className="mt-1 text-4xl">Lore</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Start with the essentials, then build the details, connections and artwork for each part of your world.</p>
        </div>
        {canEdit && lore.length > 0 && <Button className="min-h-11 w-full sm:w-auto" onClick={() => setOpen(true)}><Plus className="mr-1 h-4 w-4" />New entry</Button>}
      </div>
      {lore.length === 0 ? (
        <EmptyPrimer icon={ScrollText} chapter="lore" title="Start your encyclopedia"
          intro="Keep one entry for every person, place, group, artefact and event. Your maps and writing can link back to it."
          points={["Choose a type and give your entry a name — that is enough to begin.", "Build its details, relationships and artwork in dedicated sections, at your own pace.", "Type @ in an entry to link existing lore or create another entry on the spot."]}>
          {canEdit && <>
            <Button className="min-h-11" onClick={() => setOpen(true)}><Plus />New entry</Button>
            <Button variant="outline" className="min-h-11" asChild><Link to="/p/$projectId/settings" params={{ projectId }}><Upload />Import notes</Link></Button>
          </>}
        </EmptyPrimer>
      ) : <>
      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(180px,220px)_minmax(0,1fr)] lg:items-start"><LoreCatalogueNav entries={lore} value={collection} onChange={setCollection}/><div className="min-w-0">
      {cat&&<div className="flex items-center gap-2 text-xs text-muted-foreground">Original category: {cat}<Button size="sm" variant="ghost" onClick={()=>setCollection("all")}>Clear category</Button></div>}
      <div className="flex gap-2"><Input value={q} onChange={e=>setQ(e.target.value)} aria-label="Filter lore" placeholder="Find people, places, tags…" className="min-w-0 flex-1 h-11"/><Button className="h-11" variant={filterOpen?"secondary":"outline"} aria-expanded={filterOpen} onClick={()=>setFilterOpen(v=>!v)}><SlidersHorizontal/>Filters{filterCount?" ("+filterCount+")":""}</Button></div>
      {filterOpen&&<section aria-label="Advanced lore filters" className="mt-2 rounded-xl border bg-card p-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs"><label className="block">Entry type<select className="mt-1 block w-full min-h-11 rounded border bg-background px-2" value={filters.type} onChange={e=>setFilters(f=>({...f,type:e.target.value}))}><option value="">Any type</option>{types.map(t=><option value={t} key={t}>{typeDef(t).label}</option>)}</select></label><label>Canon status<select className="mt-1 block w-full min-h-11 rounded border bg-background px-2" value={filters.canon} onChange={e=>setFilters(f=>({...f,canon:e.target.value as LoreFilters["canon"]}))}><option value="all">All statuses</option>{CANON_STATES.map(t=><option key={t} value={t}>{CANON_LABELS[t]}</option>)}</select></label><label>Sort by<select className="mt-1 block w-full min-h-11 rounded border bg-background px-2" value={filters.sort} onChange={e=>setFilters(f=>({...f,sort:e.target.value as LoreFilters["sort"]}))}><option value="recent">Recently edited</option><option value="name">Name A–Z</option><option value="type">Entry type</option><option value="oldest">Oldest created</option></select></label>{canEdit&&<label>Visibility<select className="mt-1 block w-full min-h-11 rounded border bg-background px-2" value={filters.secret} onChange={e=>setFilters(f=>({...f,secret:e.target.value as LoreFilters["secret"]}))}><option value="all">All entries</option><option value="visible">Visible to viewers</option><option value="secret">Secret only</option></select></label>}<label className="flex items-center gap-2"><input type="checkbox" checked={filters.favourite} onChange={e=>setFilters(f=>({...f,favourite:e.target.checked}))}/>Favourites only</label><Button variant="outline" size="sm" onClick={()=>{setFilters(DEFAULT_LORE_FILTERS);setQ("");void navigate({search:{},replace:true});}}>Clear filters</Button></section>}
      {tags.length > 0 && <details className="mt-2 rounded border p-2"><summary className="cursor-pointer text-xs font-medium">Tags{tag?" · #"+tag:""} ({tags.length})</summary><div className="mt-2 flex flex-wrap items-center gap-1.5">
        {(allTags ? tags : tags.slice(0, 18)).map((t) => { const on = tag?.toLowerCase() === t.tag.toLowerCase(); return <Chip key={t.tag} small on={on} onClick={() => setTag(on ? null : t.tag)}>#{t.tag} <span className="ml-1 text-muted-foreground">{t.count}</span></Chip>; })}
        {tags.length > 18 && <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setAllTags(!allTags)}>{allTags ? "Fewer tags" : `All ${tags.length} tags`}</Button>}
        {tag && !tags.some((t) => t.tag.toLowerCase() === tag.toLowerCase()) && <Chip small on onClick={() => setTag(null)}>#{tag}</Chip>}
      </div></details>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex max-w-full rounded-lg border bg-card p-0.5" role="group" aria-label="Lore view">
          <Button size="sm" variant="ghost" aria-pressed={view === "list"} onClick={() => changeView("list")} className={cn("min-h-11", view === "list" && "bg-accent")}><List />List</Button>
          <Button size="sm" variant="ghost" aria-pressed={view === "cards"} onClick={() => changeView("cards")} className={cn("min-h-11", view === "cards" && "bg-accent")}><LayoutGrid />Cards</Button>
          <Button size="sm" variant="ghost" aria-pressed={view === "tree"} onClick={() => changeView("tree")} className={cn("min-h-11", view === "tree" && "bg-accent")}><ListTree />Tree</Button>
        </div>
        <p role="status" className="text-xs text-muted-foreground">{list.length} matching entries{view !== "tree" && list.length > 0 ? " · " + paging.start + "–" + paging.end : ""}</p>
      </div>
      {view!=="tree"&&paging.count>1&&<div className="mt-3 flex items-center justify-end gap-1 text-xs text-muted-foreground"><Button variant="outline" size="icon" aria-label="Previous page" disabled={paging.page===0} onClick={()=>setPage(paging.page-1)}><ChevronLeft/></Button><span className="px-2">Page {paging.page+1} of {paging.count}</span><Button variant="outline" size="icon" aria-label="Next page" disabled={paging.page+1>=paging.count} onClick={()=>setPage(paging.page+1)}><ChevronRight/></Button></div>}
      {view === "tree" && <LoreTree projectId={projectId} list={list} rels={rels} />}
      {lore.length > 0 && view === "cards" && <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {list.length === 0 && <p className="text-sm text-muted-foreground">No entries match.</p>}
        {paging.items.map((e) => { const T = typeDef(e.type); return (
          <Link key={e.id} to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: e.id }} className="group min-w-0 rounded-lg border bg-card p-3 transition hover:border-primary/60">
            <EntryArtwork entry={e} /><div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><LoreEntryIcon type={e.type} properties={e.properties} className="size-5"/>{classifyLore(e).label}{e.is_secret&&<EyeOff className="size-3.5" aria-label="Secret"/>}{e.is_favorite && <Star className="ml-auto h-3.5 w-3.5 fill-primary text-primary" />}</div>
            <div className="mt-2 break-words font-display text-2xl leading-snug group-hover:text-primary">{e.name}</div>
            {canonState(e.properties)!=="canon"&&<p className="mt-1 text-xs text-muted-foreground">{CANON_LABELS[canonState(e.properties)]}</p>}{e.summary && <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{e.summary}</p>}
            {e.tags.length > 0 && <p className="mt-3 truncate text-xs text-muted-foreground">{e.tags.slice(0, 4).map((t) => `#${t}`).join("  ")}{e.tags.length > 4 ? `  +${e.tags.length - 4}` : ""}</p>}
          </Link>); })}
      </div>}
      {view==="list"&&<div className="mt-2 divide-y rounded-xl border bg-card">{paging.items.map(e=>{const T=typeDef(e.type);return <Link key={e.id} to="/p/$projectId/lore/$entryId" params={{projectId,entryId:e.id}} className="flex min-h-14 min-w-0 items-center gap-3 p-3 hover:bg-accent/40"><LoreEntryIcon type={e.type} properties={e.properties} className="size-7 text-primary"/><span className="min-w-0 flex-1"><span className="block font-medium break-words">{e.name}</span><span className="block text-xs text-muted-foreground">{classifyLore(e).label}{canonState(e.properties)!=="canon"?" · "+CANON_LABELS[canonState(e.properties)]:""}{e.is_secret?" · Secret":""}</span>{e.summary&&<span className="block truncate text-xs text-muted-foreground">{e.summary}</span>}</span>{e.is_favorite&&<Star className="size-4 shrink-0 fill-primary text-primary"/>}<ChevronRight className="size-4 shrink-0"/></Link>})}{!list.length&&<p className="p-3 text-sm text-muted-foreground">No entries match.</p>}</div>}
      {view!=="tree"&&paging.count>1&&<div className="mt-4 flex justify-end gap-2"><Button variant="outline" disabled={paging.page===0} onClick={()=>setPage(paging.page-1)}>Previous</Button><Button variant="outline" disabled={paging.page+1>=paging.count} onClick={()=>setPage(paging.page+1)}>Next page</Button></div>}
      </div></div>
      </>}
      {canEdit&&open&&<NewEntryDialog projectId={projectId} open={open} onOpenChange={setOpen} />}
    </div>
  );
}
function Chip({ on, onClick, children, small }: { on: boolean; onClick: () => void; children: React.ReactNode; small?: boolean }) {
  return <Button variant="outline" aria-pressed={on} onClick={onClick} className={cn("shrink-0 rounded-md border px-3 text-sm transition", small ? "h-8 text-xs" : "h-10", on ? "border-primary bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:border-primary/50")}>{children}</Button>;
}

function LoreTree({ projectId, list, rels }: { projectId: string; list: LoreEntry[]; rels: { source_id: string; target_id: string; rel_type: string }[] }) {
  const tree = useMemo(() => containmentTree(list.map((e) => e.id), rels), [list, rels]);
  const byId = useMemo(() => new Map(list.map((e) => [e.id, e])), [list]);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const row = (n: TreeNode, depth: number): React.ReactNode => { const e = byId.get(n.id)!; const T = typeDef(e.type); const isClosed = closed.has(n.id);
    return <li key={n.id}>
      <div className="flex min-h-10 items-center gap-1.5 rounded-md pr-2 hover:bg-accent/50" style={{ paddingLeft: depth * 20 + 4 }}>
        {n.children.length ? <button aria-label={isClosed ? `Expand ${e.name}` : `Collapse ${e.name}`} aria-expanded={!isClosed} onClick={() => setClosed((s) => { const x = new Set(s); x.has(n.id) ? x.delete(n.id) : x.add(n.id); return x; })} className="grid h-7 w-7 place-items-center rounded text-muted-foreground"><ChevronRight className={cn("h-4 w-4 transition", !isClosed && "rotate-90")} /></button> : <span className="w-7" />}
        <LoreEntryIcon type={e.type} properties={e.properties} className="size-5"/>
        <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: n.id }} className="truncate font-medium hover:text-primary">{e.name}</Link>
        <span className="truncate text-xs text-muted-foreground">{T.label}{n.children.length ? ` · ${n.children.length}` : ""}</span>
      </div>
      {!isClosed && n.children.length > 0 && <ul>{n.children.map((c) => row(c, depth + 1))}</ul>}
    </li>; };
  return <div className="mt-6 rounded-xl border bg-card p-3">
    <p className="px-2 pb-2 text-xs text-muted-foreground">Nesting follows “located within” relationships — add one on any entry to move it under another.</p>
    <ul>{tree.map((n) => row(n, 0))}</ul>
  </div>;
}
