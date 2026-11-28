import { Link, getRouteApi } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ArrowRight, Map as MapIcon, ScrollText, PenLine, Clock, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { deleteProject, qk, useSignedUrl } from "@/lib/ek/api";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { SparkIcon } from "@/components/ek/SparkIcon";
import starlit from "@/assets/starlit-world.webp";
import { readAllPages } from "@/lib/ek/pagination";
import knightImg from "@/assets/burning_knight.webp";
const knightAsset = { url: knightImg };

type Project = { id: string; name: string; template: string | null; updated_at: string; owner_id: string };
type Recent = { kind: "lore" | "map" | "chapter"; id: string; name: string; projectId: string; updated: string };

function useOverview(ids: string[]) {
  return useQuery({
    queryKey: ["worlds-overview", ids.join(",")],
    enabled: ids.length > 0,
    queryFn: async () => {
      const [maps, lore, chapters, counts] = await Promise.all([
        readAllPages(async (offset, size) => {
          const { data, error } = await supabase.from("maps").select("id,name,project_id,image_path,parent_map_id,updated_at").in("project_id", ids).order("created_at").order("id").range(offset, offset + size - 1);
          if (error) throw new Error(error.message);
          return data ?? [];
        }),
        supabase.from("lore_entries").select("id,name,project_id,updated_at").in("project_id", ids).order("updated_at", { ascending: false }).limit(6),
        supabase.from("chapters").select("id,title,project_id,manuscript_id,updated_at").in("project_id", ids).order("updated_at", { ascending: false }).limit(6),
        supabase.rpc("world_overview_counts", { project_ids: ids }),
      ]);
      for (const result of [lore, chapters, counts]) {
        if (result.error) throw new Error(result.error.message);
      }
      const allMaps = maps;
      const recent: Recent[] = [
        ...(lore.data ?? []).map((e) => ({ kind: "lore" as const, id: e.id, name: e.name, projectId: e.project_id, updated: e.updated_at })),
        ...(chapters.data ?? []).map((c) => ({ kind: "chapter" as const, id: c.manuscript_id + ":" + c.id, name: c.title, projectId: c.project_id, updated: c.updated_at })),
        ...[...allMaps].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6).map((m) => ({ kind: "map" as const, id: m.id, name: m.name, projectId: m.project_id, updated: m.updated_at })),
      ].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 6);
      return { maps: allMaps, counts: Object.fromEntries((counts.data ?? []).map((c) => [c.project_id, { lore: c.lore_count, chapters: c.chapter_count }])), recent };
    },
  });
}

export function WorldsHero({ projects, onNewProject }: { projects: Project[]; onNewProject: () => void }) {
  const { data, error, refetch } = useOverview(projects.map((p) => p.id));
  const [greeting, setGreeting] = useState("Welcome back");
  useEffect(() => {
    const h = new Date().getHours();
    setGreeting(h < 5 ? "Burning the midnight oil" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");
  }, []);
  const lore = data ? Object.values(data.counts).reduce((a, c) => a + c.lore, 0) : null;
  const chapters = data ? Object.values(data.counts).reduce((a, c) => a + c.chapters, 0) : null;
  const maps = data?.maps.length ?? null;
  return (
    <section className="relative mt-6 overflow-hidden rounded-2xl border shadow-panel">
      <img src={knightAsset.url} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover object-[center_25%]" />
      <div className="absolute inset-0 bg-gradient-to-r from-background via-background/85 to-background/15" />
      <div className="relative flex flex-col gap-5 p-6 sm:p-8">
        <div>
          <p className="eyebrow">{greeting}</p>
          <h1 className="mt-1 font-display text-3xl md:text-4xl">The forge is lit.</h1>
          <p className="mt-2 min-h-10 max-w-md text-sm text-muted-foreground">
            {data
              ? `${lore} lore entries · ${maps} maps · ${chapters} chapters across ${projects.length} ${projects.length === 1 ? "world" : "worlds"}`
              : error ? "World totals could not be loaded." : "Gathering your worlds…"}
          </p>
          {error && <Button variant="link" size="sm" onClick={() => void refetch()}>Try again</Button>}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button onClick={onNewProject}>New project</Button>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <SparkIcon className="h-3.5 w-3.5 text-primary" />
            Tip: ask Spark to review a lore entry — it finds missing links and suggests new entries.
          </p>
        </div>
      </div>
    </section>
  );
}

function Cover({ path, name }: { path: string | null | undefined; name: string }) {
  const { data: url } = useSignedUrl(path);
  return <img src={url ?? starlit} alt={path ? `${name} map` : ""} loading="lazy" decoding="async" width={480} height={270} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />;
}

export function WorldCards({ projects, templateLabel }: { projects: Project[]; templateLabel: (k: string | null) => string | undefined }) {
  const { data } = useOverview(projects.map((p) => p.id));
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const qc = useQueryClient();
  const names = Object.fromEntries(projects.map((p) => [p.id, p.name]));
  const icon = { lore: ScrollText, map: MapIcon, chapter: PenLine };

  async function remove(p: Project) {
    try {
      await deleteProject(p.id);
      qc.invalidateQueries({ queryKey: qk.projects });
      toast.success(`Deleted ${p.name}`);
    } catch (e) { toast.error((e as Error).message); }
  }
  return (
    <>
      {(!data || data.recent.length > 0) && (
        <section className="mt-8">
          <p className="eyebrow flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" />Pick up where you left off</p>
          <div className="-mx-5 mt-3 flex gap-3 overflow-x-auto px-5 pb-1">
            {!data && [0, 1, 2].map((i) => <div key={i} aria-hidden="true" className="h-[66px] w-56 shrink-0 animate-pulse rounded-lg bg-muted/40" />)}
            {data?.recent.map((r) => { const I = icon[r.kind]; const inner = (<><I className="h-4 w-4 shrink-0 text-primary" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{r.name}</span><span className="block truncate text-xs text-muted-foreground">{names[r.projectId]}</span></span></>);
              const cls = "flex w-56 shrink-0 items-center gap-3 rounded-lg border bg-card px-4 py-3 hover:border-primary/60";
              if (r.kind === "lore") return <Link key={r.kind + r.id} to="/p/$projectId/lore/$entryId" params={{ projectId: r.projectId, entryId: r.id }} className={cls}>{inner}</Link>;
              if (r.kind === "map") return <Link key={r.kind + r.id} to="/p/$projectId/atlas/$mapId" params={{ projectId: r.projectId, mapId: r.id }} search={{ focus: undefined }} className={cls}>{inner}</Link>;
              const [book, chapter] = r.id.split(":");
              return <Link key={r.kind + r.id} to="/p/$projectId/write" params={{ projectId: r.projectId }} search={{ book, chapter }} className={cls}>{inner}</Link>; })}
          </div>
        </section>
      )}
      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {projects.map((p) => {
          const maps = data?.maps.filter((m) => m.project_id === p.id) ?? [];
          const top = maps.find((m) => !m.parent_map_id && m.image_path) ?? maps.find((m) => m.image_path);
          const c = data?.counts[p.id];
          return (
            <div key={p.id} className="group relative overflow-hidden rounded-xl border bg-card transition hover:border-primary/60 hover:shadow-panel">
              <Link to="/p/$projectId" params={{ projectId: p.id }}>
                <div className="aspect-[16/9] overflow-hidden bg-canvas"><Cover path={top?.image_path} name={p.name} /></div>
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2"><h2 className="truncate font-display text-2xl">{p.name}</h2><ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-1 group-hover:text-primary" /></div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{templateLabel(p.template)} · updated {new Date(p.updated_at).toLocaleDateString()}</p>
                  <div className="mt-3 flex gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><ScrollText className="h-3.5 w-3.5 text-primary" />{c?.lore ?? "…"} lore</span>
                    <span className="flex items-center gap-1"><MapIcon className="h-3.5 w-3.5 text-primary" />{data ? maps.length : "…"} maps</span>
                    <span className="flex items-center gap-1"><PenLine className="h-3.5 w-3.5 text-primary" />{c?.chapters ?? "…"} chapters</span>
                  </div>
                </div>
              </Link>
              {user?.id === p.owner_id && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="secondary" size="icon" aria-label={`Delete ${p.name}`} className="absolute right-2 top-2 z-10 h-8 w-8 bg-background/80 text-destructive backdrop-blur transition sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete {p.name}?</AlertDialogTitle>
                      <AlertDialogDescription>All lore, maps, chapters and artwork in this world are permanently removed. This cannot be undone.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => remove(p)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete world</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
