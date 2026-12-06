import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Map as MapIcon, Star, Clock, Lightbulb, ArrowRight, Plus, ScrollText, Users, BookOpen, Orbit, Globe2 } from "lucide-react";
import { createEntry, useInvalidateLore, loreIndexQuery, mapsQuery, projectQuery, realmsQuery, useSignedUrl, useMyRole } from "@/lib/ek/api";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { typeDef } from "@/lib/ek/lore-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NewEntryDialog } from "@/components/ek/NewEntryDialog";
import { WorldChecklist } from "@/components/ek/WorldChecklist";
import { toast } from "sonner";
import {usePrefs} from "@/lib/ek/prefs";
import {workspaceNavigation,WORKSPACE_GROUPS} from "@/lib/ek/workspace-navigation";
import {WorkspaceTile} from "@/components/ek/WorkspaceDestination";
import {canonState} from "@/lib/ek/canon-status";

export const Route = createFileRoute("/_authenticated/p/$projectId/")({
  staticData: { sitemap: false },
  loader: async ({ context, params: { projectId } }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(projectQuery(projectId)),
      context.queryClient.ensureQueryData(loreIndexQuery(projectId)),
      context.queryClient.ensureQueryData(mapsQuery(projectId)),
      context.queryClient.ensureQueryData(realmsQuery(projectId)),
    ]);
  },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  head: () => ({ meta: [{"title": "Home — Forge & Ink"}, {"name": "description", "content": "Your world’s maps, recent lore and quick capture workspace."}, {"property": "og:title", "content": "Home — Forge & Ink"}, {"property": "og:description", "content": "Your world’s maps, recent lore and quick capture workspace."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: Dashboard,
});

function Dashboard() {
  const { projectId } = Route.useParams();
  const { data: project } = useSuspenseQuery(projectQuery(projectId));
  const { data: lore } = useSuspenseQuery(loreIndexQuery(projectId));
  const { data: maps } = useSuspenseQuery(mapsQuery(projectId));
  const { data: realms } = useSuspenseQuery(realmsQuery(projectId));
  const invalidate = useInvalidateLore(projectId);
  const [idea, setIdea] = useState("");
  const [capturing,setCapturing]=useState(false);
  const {data:role}=useMyRole(projectId),{data:prefs}=usePrefs();
  const canEdit=role==="owner"||role==="editor",nav=workspaceNavigation(prefs?.features).visible;
  const { data: mapUrl } = useSignedUrl(maps.find((m) => !m.parent_map_id)?.image_path);
  const [newOpen, setNewOpen] = useState(false);
  const favs = lore.filter((e) => e.is_favorite);
  const events = lore.filter((e) => e.type === "event" && e.start_year !== null && canonState(e.properties)==="canon").sort((a, b) => (a.start_year ?? 0) - (b.start_year ?? 0)).slice(0, 5);
  const topMap = maps.find((m) => !m.parent_map_id);

  async function capture(e: React.FormEvent) {
    e.preventDefault(); const text = idea.trim(); if (!text||capturing||!canEdit) return;setCapturing(true);
    try {
      await createEntry({ project_id: projectId, type: "idea", name: text.length > 60 ? text.slice(0, 57) + "…" : text, summary: text });
      setIdea(""); invalidate(); toast.success("Idea saved — sort it later from Lore");
    } catch (err) { toast.error((err as Error).message); } finally{setCapturing(false);}
  }

  return (
    <div className="workspace-page">
      <p className="eyebrow">{realms.map((r) => r.name).join(" · ") || "Project"}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
        <h1 className="min-w-0 break-words text-4xl md:text-5xl">{project?.name ?? "Your world"}</h1>
        {canEdit&&<Button onClick={() => setNewOpen(true)} className="h-11"><Plus />New entry</Button>}
      </div>
      <div className="mt-6 grid grid-cols-3 divide-x border-y py-4">
        <Link to="/p/$projectId/lore" params={{ projectId }} className="flex flex-wrap items-center gap-2 pr-3 text-sm"><ScrollText className="h-4 w-4 text-primary" /><span className="font-semibold">{lore.length}</span><span className="text-muted-foreground">Lore entries</span></Link>
        <Link to="/p/$projectId/relationships" params={{ projectId }} className="flex flex-wrap items-center gap-2 px-3 text-sm"><Users className="h-4 w-4 text-ember" /><span className="font-semibold">{lore.filter(e => typeDef(e.type).category === "People").length}</span><span className="text-muted-foreground">People</span></Link>
        <Link to="/p/$projectId/atlas" params={{ projectId }} className="flex flex-wrap items-center gap-2 pl-3 text-sm"><MapIcon className="h-4 w-4 text-primary" /><span className="font-semibold">{maps.length}</span><span className="text-muted-foreground">Maps</span></Link>
      </div>

      {canEdit&&<form onSubmit={capture} className="mt-6 flex gap-2">
        <div className="relative flex-1">
          <Lightbulb className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
          <Input value={idea} onChange={(e) => setIdea(e.target.value)} aria-label="Capture an idea" placeholder="Capture an idea…" className="h-12 pl-9 text-base" />
        </div>
        <Button variant="secondary" type="submit" className="h-12" disabled={!idea.trim()||capturing}>{capturing?"Saving…":"Save"}</Button>
      </form>}

      <section className="mt-6 space-y-3"><div className="flex items-center justify-between gap-2"><h2 className="font-display text-2xl">Continue creating</h2><span className="text-xs text-muted-foreground">{role==="viewer"?"Reader access":"Your creative workspaces"}</span></div>{WORKSPACE_GROUPS.filter(g=>g!=="Overview").map(group=>{const items=nav.filter(n=>n.group===group);return items.length?<div key={group} className="space-y-2"><p className="eyebrow">{group}</p><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{items.map(n=><WorkspaceTile key={n.id} item={n} projectId={projectId}/>)}</div></div>:null;})}</section>
      {canEdit&&<details className="mt-6 rounded-xl border bg-card p-3"><summary className="cursor-pointer text-sm font-medium">Worldbuilding checklist</summary><WorldChecklist projectId={projectId} onNewEntry={() => setNewOpen(true)} /></details>}

      <div className="mt-10 grid gap-10 md:grid-cols-[1.35fr_1fr]">
        <section>
          <div className="flex items-center justify-between"><h2 className="text-2xl">Recently edited</h2>{canEdit&&<Button size="sm" variant="ghost" onClick={() => setNewOpen(true)}>New entry</Button>}</div>
          <ul className="mt-3 divide-y rounded-lg border bg-card">
            {lore.length === 0 && <li className="p-4 text-sm text-muted-foreground">Nothing yet.</li>}
            {lore.slice(0, 8).map((e) => { const T = typeDef(e.type); return (
              <li key={e.id}><Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: e.id }} className="flex items-center gap-3 px-4 py-3 hover:bg-accent/40">
                <LoreEntryIcon type={e.type} properties={e.properties} className="size-6"/><span className="min-w-0 flex-1 truncate">{e.name}</span><span className="text-xs text-muted-foreground">{T.label}</span>
              </Link></li>); })}
          </ul>
        </section>
        <section className="space-y-8">
          <div>
            <div className="flex items-center justify-between"><h2 className="text-2xl">Atlas</h2><Link to="/p/$projectId/atlas" params={{ projectId }} className="text-sm text-primary">All maps</Link></div>
            {topMap ? (
              <Link to="/p/$projectId/atlas/$mapId" params={{ projectId, mapId: topMap.id }} className="mt-3 flex items-center gap-3 rounded-lg border bg-card p-4 hover:border-primary/60">
                {mapUrl ? <img src={mapUrl} alt="" className="h-20 w-24 shrink-0 rounded-md object-cover" /> : <MapIcon className="h-5 w-5 text-primary" />}<div className="min-w-0 flex-1"><div className="break-words font-display text-xl">{topMap.name}</div><div className="text-xs text-muted-foreground">{maps.length} map{maps.length === 1 ? "" : "s"}</div></div><ArrowRight className="h-4 w-4" />
              </Link>
            ) : <Link to="/p/$projectId/atlas/import" params={{ projectId }} className="mt-3 block rounded-lg border border-dashed p-4 text-sm text-muted-foreground hover:border-primary/60">Import your first map →</Link>}
          </div>
          <div className="border-t pt-6"><h2 className="text-2xl">Your story</h2><div className="mt-3 grid gap-2">
            <Link to="/p/$projectId/timeline" params={{ projectId }} className="flex items-center justify-between rounded-md py-2 text-sm hover:text-primary"><span className="flex items-center gap-3"><Clock className="h-4 w-4 text-ember" />History & moments</span><ArrowRight className="h-4 w-4" /></Link>
            <Link to="/p/$projectId/relationships" params={{ projectId }} className="flex items-center justify-between rounded-md py-2 text-sm hover:text-primary"><span className="flex items-center gap-3"><Users className="h-4 w-4 text-primary" />People & connections</span><ArrowRight className="h-4 w-4" /></Link>
          </div></div>
          {favs.length > 0 && <div><h2 className="flex items-center gap-2 text-2xl"><Star className="h-4 w-4 text-primary" />Favourites</h2>
            <ul className="mt-3 space-y-1">{favs.map((e) => <li key={e.id}><Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: e.id }} className="text-sm hover:text-primary">{e.name}</Link></li>)}</ul></div>}
          {events.length > 0 && <div><h2 className="text-2xl">Timeline highlights</h2>
            <ul className="mt-3 space-y-2">{events.map((e) => <li key={e.id} className="flex gap-3 text-sm"><span className="w-14 shrink-0 font-display text-primary">{e.start_year}</span><Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: e.id }} className="hover:text-primary">{e.name}</Link></li>)}</ul></div>}
        </section>
      </div>
      {canEdit&&newOpen&&<NewEntryDialog projectId={projectId} open={newOpen} onOpenChange={setNewOpen} />}
    </div>
  );
}
