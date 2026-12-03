import { AudioStudio } from "@/components/ek/AudioStudio";
import { SceneLibrary } from "@/components/ek/SceneLibrary";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ChevronRight, LayoutGrid, ListTree, Plus, ScrollText, Star, Upload } from "lucide-react";
import { loreIndexQuery, useMyRole, useRelationships, type LoreEntry } from "@/lib/ek/api";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { containmentTree, type TreeNode } from "@/lib/ek/graph";
import { LORE_CATEGORIES, typeDef } from "@/lib/ek/lore-types";
import { EmptyPrimer } from "@/components/ek/EmptyPrimer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EntryArtwork } from "@/components/ek/EntryArtwork";
import { NewEntryDialog } from "@/components/ek/NewEntryDialog";
import { cn } from "@/lib/utils";
import { worldTagCounts } from "@/lib/ek/tags";

export const Route = createFileRoute("/_authenticated/p/$projectId/lore/")({
  staticData: { sitemap: false },
  loader: async ({ context, params }) => { await context.queryClient.ensureQueryData(loreIndexQuery(params.projectId)); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  validateSearch: (s: Record<string, unknown>): { tag?: string; cat?: string; studio?: "scenes" | "audio" } => ({
    ...(s.studio==="scenes"||s.studio==="audio"?{studio:s.studio}:{}),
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
  const setCat = (c: string | null) => navigate({ search: (prev) => ({ ...prev, cat: c ?? undefined }), replace: true });
  const setTag = (t: string | null) => navigate({ search: (prev) => ({ ...prev, tag: t ?? undefined }), replace: true });
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"cards" | "tree">("cards");
  const { data: rels = [] } = useRelationships(projectId);
  const { data: role } = useMyRole(projectId);
  const canEdit = role === "owner" || role === "editor";
  const tags = useMemo(() => worldTagCounts(lore), [lore]);
  const [allTags, setAllTags] = useState(false);
  const list = lore.filter((e) =>
    (!cat || typeDef(e.type).category === cat) && (!tag || e.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) &&
    (!q || e.name.toLowerCase().includes(q.toLowerCase()) || (e.summary ?? "").toLowerCase().includes(q.toLowerCase())));
  const counts = (c: string) => lore.filter((e) => typeDef(e.type).category === c).length;
  if(search.studio==="audio")return <AudioStudio key={projectId} projectId={projectId} entries={lore} canEdit={canEdit}/>;
  if(search.studio==="scenes")return <SceneLibrary key={projectId} projectId={projectId} entries={lore} canEdit={canEdit}/>;

  return (
    <div className="workspace-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="eyebrow">Encyclopedia</p><h1 className="mt-1 text-4xl">Lore</h1></div>
        <div className="flex gap-2">
          <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Lore view">
            <Button size="sm" variant="ghost" aria-pressed={view === "cards"} onClick={() => setView("cards")} className={cn(view === "cards" && "bg-accent")}><LayoutGrid />Cards</Button>
            <Button size="sm" variant="ghost" aria-pressed={view === "tree"} onClick={() => setView("tree")} className={cn(view === "tree" && "bg-accent")}><ListTree />Tree</Button>
          </div>
          <Button variant="outline" asChild><Link to="/p/$projectId/lore" params={{projectId}} search={{studio:"scenes"}}>Scene Studio</Link></Button>
          <Button onClick={() => setOpen(true)}><Plus className="mr-1 h-4 w-4" />New entry</Button>
        </div>
      </div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter lore" placeholder="Filter by name or summary…" className="mt-6 h-11" />
      <div className="-mx-5 mt-4 flex gap-1.5 overflow-x-auto px-5 pb-1">
        <Chip on={!cat} onClick={() => setCat(null)}>All {lore.length}</Chip>
        {LORE_CATEGORIES.filter((c) => counts(c) > 0).map((c) => <Chip key={c} on={cat === c} onClick={() => setCat(c)}>{c} {counts(c)}</Chip>)}
      </div>
      {tags.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {(allTags ? tags : tags.slice(0, 18)).map((t) => { const on = tag?.toLowerCase() === t.tag.toLowerCase(); return <Chip key={t.tag} small on={on} onClick={() => setTag(on ? null : t.tag)}>#{t.tag} <span className="ml-1 text-muted-foreground">{t.count}</span></Chip>; })}
        {tags.length > 18 && <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setAllTags(!allTags)}>{allTags ? "Fewer tags" : `All ${tags.length} tags`}</Button>}
        {tag && !tags.some((t) => t.tag.toLowerCase() === tag.toLowerCase()) && <Chip small on onClick={() => setTag(null)}>#{tag}</Chip>}
      </div>}
      {lore.length === 0 && (
        <EmptyPrimer icon={ScrollText} chapter="lore" title="Start your encyclopedia"
          intro="Lore keeps one entry for every person, place, group, artefact and event — so a name changed here changes everywhere."
          points={["Choose New entry, pick a type and give it a name — that's enough to begin.", "Type @ in any entry's text to link another, or create it on the spot.", "Each type has its own details to fill in, plus relationships and where it's mentioned."]}>
          {canEdit && <>
            <Button onClick={() => setOpen(true)}><Plus />New entry</Button>
            <Button variant="outline" asChild><Link to="/p/$projectId/settings" params={{ projectId }}><Upload />Import notes</Link></Button>
          </>}
        </EmptyPrimer>
      )}
      {lore.length > 0 && view === "tree" && <LoreTree projectId={projectId} list={list} rels={rels} />}
      {lore.length > 0 && view === "cards" && <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.length === 0 && <p className="text-sm text-muted-foreground">No entries match.</p>}
        {list.map((e) => { const T = typeDef(e.type); return (
          <Link key={e.id} to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: e.id }} className="group min-w-0 rounded-lg border bg-card p-5 transition hover:border-primary/60">
            <EntryArtwork entry={e} /><div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><T.icon className="h-3.5 w-3.5" />{T.label}{e.is_favorite && <Star className="ml-auto h-3.5 w-3.5 fill-primary text-primary" />}</div>
            <div className="mt-2 break-words font-display text-2xl leading-snug group-hover:text-primary">{e.name}</div>
            {e.summary && <p className="mt-3 line-clamp-3 text-sm text-muted-foreground">{e.summary}</p>}
            {e.tags.length > 0 && <p className="mt-3 truncate text-xs text-muted-foreground">{e.tags.slice(0, 4).map((t) => `#${t}`).join("  ")}{e.tags.length > 4 ? `  +${e.tags.length - 4}` : ""}</p>}
          </Link>); })}
      </div>}
      <NewEntryDialog projectId={projectId} open={open} onOpenChange={setOpen} />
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
        <T.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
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
