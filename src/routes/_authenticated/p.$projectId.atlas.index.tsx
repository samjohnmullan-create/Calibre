import {PrivateThumbnail} from "@/components/ek/PrivateThumbnail";
import {isBlankWorld} from "@/lib/ek/atlas-blank";
import {displayArtworkPath} from "@/lib/ek/atlas-visual-revisions";
import {CrossMapJourneys} from "@/components/ek/atlas/CrossMapJourneys";
import {mapIntegrity} from "@/lib/ek/atlas-integrity";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { SparkIcon as Flame } from "@/components/ek/SparkIcon";
import { mapsQuery, realmsQuery } from "@/lib/ek/api";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FlaskConical, PencilLine, Upload, Globe, Plus, ChevronRight, ChevronDown, Map as MapIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { qk, useMaps, useMyRole, useRealms, type MapRow } from "@/lib/ek/api";
import { usePrefs } from "@/lib/ek/prefs";
import { EmptyPrimer } from "@/components/ek/EmptyPrimer";
import { atlasCatalog } from "@/lib/ek/atlas-catalog";
import { childrenOf } from "@/lib/ek/maps";
import { MAP_SCALES, REALM_KINDS } from "@/lib/ek/lore-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/p/$projectId/atlas/")({
  // Start reads early (also on link hover/tap) without blocking the page.
  loader: ({ context, params }) => { void context.queryClient.prefetchQuery(mapsQuery(params.projectId)); void context.queryClient.prefetchQuery(realmsQuery(params.projectId)); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  staticData: { sitemap: false },
  head: () => ({ meta: [{"title": "Atlas — Forge & Ink"}, {"name": "description", "content": "Browse your nested world maps and connected places."}, {"property": "og:title", "content": "Atlas — Forge & Ink"}, {"property": "og:description", "content": "Browse your nested world maps and connected places."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: AtlasIndex,
});

function AtlasIndex() {
  const { projectId } = Route.useParams();
  const { data: maps = [], isLoading } = useMaps(projectId);
  const { data: realms = [] } = useRealms(projectId);
  const qc = useQueryClient();
  const { data: role } = useMyRole(projectId);
  const { data: prefs } = usePrefs();
  const canEdit = role === "owner" || role === "editor";
  const sparkOn = prefs?.features.spark !== false;
  const [query,setQuery]=useState(""),[realmFilter,setRealmFilter]=useState(""),[scaleFilter,setScaleFilter]=useState(""),[libraryMode,setLibraryMode]=useState<"catalog"|"tree">("catalog");
  const catalog=atlasCatalog(maps,query,realmFilter,scaleFilter);
  const issues=canEdit?mapIntegrity(maps):[];
  const [realmName, setRealmName] = useState(""); const [kind, setKind] = useState("world");
  const roots = maps.filter((m) => !m.parent_map_id || !maps.some((x) => x.id === m.parent_map_id));

  async function addRealm(e: React.FormEvent) {
    e.preventDefault(); if (!realmName.trim()) return;
    const { error } = await supabase.from("realms").insert({ project_id: projectId, name: realmName.trim(), kind });
    if (error) return toast.error(error.message);
    setRealmName(""); qc.invalidateQueries({ queryKey: qk.realms(projectId) });
  }

  return (
    <div className="workspace-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="eyebrow">Living Atlas</p><h1 className="mt-1 text-4xl">Your maps</h1><p className="text-sm text-muted-foreground mt-1">Build a map, continue a saved draft or explore the worlds you have created.</p></div>
        <Button asChild><Link to="/p/$projectId/terrain-lab" params={{projectId}}><FlaskConical className="size-4" />Atlas Terrain Lab</Link></Button>
        {canEdit&&maps.length>0&&<div className="flex flex-wrap gap-2">
          <DrawWorld projectId={projectId}/>
          {sparkOn&&<Button variant="spark" asChild><Link to="/p/$projectId/atlas/import" params={{ projectId }} search={{ create: true }}><Flame className="mr-1.5 h-4 w-4" />Open map builder</Link></Button>}
          <Button variant="outline" asChild><Link to="/p/$projectId/atlas/import" params={{ projectId }}><Upload className="mr-1.5 h-4 w-4" />Import a map</Link></Button>
        </div>}
      </div>
      {isLoading ? <div className="mt-8"><div aria-busy="true" aria-label="Loading" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[0,1,2,3,4,5].map((i) => <div key={i} className="h-28 animate-pulse rounded-lg bg-muted/40" />)}</div></div> : roots.length === 0 ? (
        <EmptyPrimer icon={MapIcon} chapter="atlas" title="Chart your first map"
          intro="Paint land on an open ocean, generate a world with Spark or import your own map."
          points={["Choose a world and shape its coastlines.", "Add countries and states, then place lore from your library.", "Zoom in to draw a closer view of a town or landmark."]}>
          {canEdit && <>
            <DrawWorld projectId={projectId}/>
            {sparkOn && <Button variant="spark" asChild><Link to="/p/$projectId/atlas/import" params={{ projectId }} search={{ create: true }}><Flame />Open map builder</Link></Button>}
            <Button variant="outline" asChild><Link to="/p/$projectId/atlas/import" params={{ projectId }}><Upload />Import an existing map</Link></Button>
          </>}
        </EmptyPrimer>
      ) : (
        <div className="mt-5 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[["Maps",maps.length],["World globes",maps.filter(m=>m.scale==="world"&&m.image_path).length],["Nested maps",maps.filter(m=>m.parent_map_id).length],["Calibrated",maps.filter(m=>m.calibration_status==="calibrated").length]].map(([label,value])=><div key={label} className="rounded-lg border bg-card p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="font-display text-2xl">{value}</p></div>)}</div>
        <div className="flex gap-2"><Button variant={libraryMode==="catalog"?"default":"outline"} onClick={()=>setLibraryMode("catalog")}>Find maps</Button><Button variant={libraryMode==="tree"?"default":"outline"} onClick={()=>setLibraryMode("tree")}>World hierarchy</Button></div>
        {libraryMode==="catalog"?<><div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_180px]"><Input aria-label="Search atlas" placeholder="Search any map or ancestor…" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Filter realm" className="min-h-11 w-full rounded border bg-background p-2 text-sm" value={realmFilter} onChange={e=>setRealmFilter(e.target.value)}><option value="">All worlds & planes</option>{realms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select><select aria-label="Filter scale" className="min-h-11 w-full rounded border bg-background p-2 text-sm" value={scaleFilter} onChange={e=>setScaleFilter(e.target.value)}><option value="">Every map scale</option>{MAP_SCALES.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select></div>
        <p className="text-xs text-muted-foreground">{catalog.length} matching maps</p><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{catalog.map(r=><CatalogCard key={r.map.id} projectId={projectId} row={r}/>)}</div>{!catalog.length&&<p className="text-sm text-muted-foreground">No matching maps.</p>}</>:<div className="space-y-3">{roots.map(m=><MapNode key={m.id} m={m} maps={maps} projectId={projectId} depth={0} realmName={realms.find(r=>r.id===m.realm_id)?.name}/>)}
        {atlasCatalog(maps,"","","").some(r=>r.cycle)&&<p className="text-xs text-muted-foreground">Some maps have a circular parent link. Find them in the catalog; existing links are unchanged.</p>}</div>}
        </div>
      )}

      {canEdit&&maps.length>0&&<div className="mt-5"><CrossMapJourneys projectId={projectId} maps={maps}/></div>}
      {canEdit&&maps.length>0&&<details className="mt-5 rounded-xl border bg-card p-3"><summary className="cursor-pointer font-medium">Map integrity report · {issues.length} checks to review</summary><p className="mt-2 text-xs text-muted-foreground">Read-only checks of saved parent links, calibration, coverage and artwork. Approximate maps may be intentional; no records are changed automatically.</p><div className="mt-3 space-y-2">{issues.map(i=><div key={i.mapId+":"+i.code} className="rounded border p-2 text-sm"><p className="font-medium break-words">{maps.find(m=>m.id===i.mapId)?.name}</p><p className="text-xs text-muted-foreground">{i.message}</p><Link to="/p/$projectId/atlas/import" params={{projectId}} search={{mapId:i.mapId}} className="text-xs text-primary hover:underline">Review map details &amp; calibration</Link></div>)}{!issues.length&&<p className="text-sm">No map metadata issues found.</p>}</div></details>}
      <details className="mt-8 rounded-xl border bg-card p-4">
        <summary className="cursor-pointer text-sm font-medium">Manage worlds &amp; planes · {realms.length}</summary>
        
        <ul className="mt-4 flex flex-wrap gap-2">{realms.map((r) => <li key={r.id} className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm"><Globe className="h-3.5 w-3.5 text-primary" />{r.name}<span className="text-xs text-muted-foreground">{r.kind}</span></li>)}</ul>
        {canEdit&&<form onSubmit={addRealm} className="mt-4 flex max-w-lg flex-wrap gap-2">
          <Input className="min-w-40 flex-1" aria-label="New world or plane" placeholder="New world or plane" value={realmName} onChange={(e) => setRealmName(e.target.value)} />
          <Select value={kind} onValueChange={setKind}><SelectTrigger aria-label="World kind" className="w-40"><SelectValue /></SelectTrigger><SelectContent>{REALM_KINDS.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent></Select>
          <Button aria-label="Add world or plane" type="submit" variant="secondary" disabled={!realmName.trim()}><Plus className="h-4 w-4" /></Button>
        </form>}
      </details>
    </div>
  );
}

function MapNode({ m, maps, projectId, depth, realmName }: { m: MapRow; maps: MapRow[]; projectId: string; depth: number; realmName?: string }) {
  const path=displayArtworkPath(m);
  const kids = childrenOf(maps, m.id);
  const [expanded, setExpanded] = useState(false);
  const calibration = m.calibration_status === "calibrated" ? "Calibrated" : m.calibration_status === "approximate" ? "Approximate position" : "Not calibrated";
  return (
    <div className={depth > 0 ? "ml-2 md:ml-4" : ""}>
      <Link to="/p/$projectId/atlas/$mapId" params={{ projectId, mapId: m.id }} search={isBlankWorld(m)?{flat:true}:undefined} className="group flex items-center gap-4 rounded-lg border bg-card p-3 transition hover:border-primary">
        <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-md bg-muted md:h-28 md:w-44">
          <PrivateThumbnail path={path} width={384} className="h-full w-full object-cover" fallback={<MapIcon className="h-6 w-6 text-muted-foreground" />}/>
        </div>
        <div className="min-w-0 flex-1">
          <div className="break-words font-display text-xl group-hover:text-primary">{m.name}</div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {isBlankWorld(m)?"Open drawing":m.scale === "world" ? "Open globe" : MAP_SCALES.find((s) => s.key === m.scale)?.label}{realmName && ` · ${realmName}`}
            {m.parent_map_id && <Badge variant="outline">{calibration}</Badge>}
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" />
      </Link>
      {kids.length > 0 && <>
        <Button variant="ghost" size="sm" className="my-1 text-muted-foreground" aria-expanded={expanded} aria-label={`${expanded ? "Hide" : "Show"} child maps of ${m.name}`} onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronDown /> : <ChevronRight />}{kids.length} nested map{kids.length === 1 ? "" : "s"}</Button>
        {expanded && <div className="space-y-2 border-l pl-1">{kids.map((k) => <MapNode key={k.id} m={k} maps={maps} projectId={projectId} depth={depth + 1} />)}</div>}
      </>}
    </div>
  );
}

function CatalogCard({projectId,row}:{projectId:string;row:{map:MapRow;items:MapRow[];cycle:boolean}}){
 const m=row.map,path=displayArtworkPath(m);
 return <Link to="/p/$projectId/atlas/$mapId" params={{projectId,mapId:m.id}} search={isBlankWorld(m)?{flat:true}:undefined} className="group min-w-0 overflow-hidden rounded-xl border bg-card hover:border-primary">
 <div className="relative aspect-[2/1] bg-muted overflow-hidden"><PrivateThumbnail path={path} width={768} className="h-full w-full object-cover" fallback={<MapIcon className="size-8 text-muted-foreground"/>}/><span className="absolute bottom-2 right-2 rounded bg-background/90 px-2 py-1 text-xs">{isBlankWorld(m)?"Open drawing":m.scale==="world"&&m.image_path?"Explore globe":m.image_path?"Open map":"Add artwork"}</span></div>
 <div className="p-3 space-y-1"><p className="text-xs text-muted-foreground break-words">{row.items.slice(0,-1).map(x=>x.name).join(" / ")||"Root map"}</p><h3 className="font-display text-xl break-words group-hover:text-primary">{m.name}</h3><p className="text-xs text-muted-foreground">{MAP_SCALES.find(s=>s.key===m.scale)?.label??m.scale}{m.parent_map_id?" · "+(m.calibration_status==="calibrated"?"Calibrated":m.calibration_status==="approximate"?"Approximate position":"Not calibrated"):""}</p>{row.cycle&&<p className="text-xs text-destructive">Circular hierarchy · review parent links</p>}</div></Link>;
}

function DrawWorld({projectId}:{projectId:string}){
  return <Button asChild className="min-h-11"><Link to="/p/$projectId/atlas/import" params={{projectId}} search={{blank:true}}><PencilLine className="size-4"/>Draw a world</Link></Button>;
}
