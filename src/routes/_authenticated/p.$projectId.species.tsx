import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ChevronRight, CornerDownRight, GitBranchPlus, Plus } from "lucide-react";
import { EntryArtwork } from "@/components/ek/EntryArtwork";
import { SpeciesDraftDialog } from "@/components/ek/SpeciesDraftDialog";
import { NewEntryDialog } from "@/components/ek/NewEntryDialog";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { entryQuery, loreIndexQuery, relationshipsQuery, useMyRole, useRelationships, type LoreEntry } from "@/lib/ek/api";
import { buildSpeciesTree, countVariants, filterSpeciesTree, speciesParents, variantKindLabel, type SpeciesNode } from "@/lib/ek/species-tree";
import { cn } from "@/lib/utils";
import { EntryEditor } from "./p.$projectId.lore.$entryId";

export const Route = createFileRoute("/_authenticated/p/$projectId/species")({
  staticData: { sitemap: false },
  validateSearch: (search: Record<string, unknown>): { entry?: string } => (
    typeof search.entry === "string" && search.entry ? { entry: search.entry } : {}
  ),
  loaderDeps: ({ search }) => ({ entry: search.entry }),
  loader: async ({ context, params, deps }) => {
    void context.queryClient.prefetchQuery(relationshipsQuery(params.projectId));
    if (!deps.entry) {
      await context.queryClient.ensureQueryData(loreIndexQuery(params.projectId));
      return;
    }
    const entry = await context.queryClient.ensureQueryData(entryQuery(deps.entry));
    if (entry.type !== "species" || entry.project_id !== params.projectId) throw notFound();
  },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  head: () => ({ meta: [{ title: "Species — Forge & Ink" }] }),
  component: SpeciesPage,
});

function SpeciesPage() {
  const { projectId } = Route.useParams();
  const { entry } = Route.useSearch();
  return entry ? <SpeciesDossier projectId={projectId} entryId={entry} /> : <SpeciesLibrary projectId={projectId} />;
}

function SpeciesDossier({ projectId, entryId }: { projectId: string; entryId: string }) {
  const { data: entry } = useSuspenseQuery(entryQuery(entryId));
  return <EntryEditor key={entry.id} projectId={projectId} entry={entry} />;
}

function SpeciesLibrary({ projectId }: { projectId: string }) {
  const { data: entries } = useSuspenseQuery(loreIndexQuery(projectId));
  const { data: rels = [] } = useRelationships(projectId);
  const { data: role } = useMyRole(projectId);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [variantOf, setVariantOf] = useState<{ id: string; name: string } | null>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const canEdit = role === "owner" || role === "editor";
  const species = useMemo(() => entries.filter((entry) => entry.type === "species" && entry.project_id === projectId), [entries, projectId]);
  const parents = useMemo(() => speciesParents(rels, new Set(species.map((s) => s.id))), [rels, species]);
  const tree = useMemo(() => buildSpeciesTree(species, parents), [species, parents]);
  const found = useMemo(() => filterSpeciesTree(tree, search), [tree, search]);
  const searching = search.trim().length > 0;
  const isOpen = (id: string) => (searching ? found.expand.has(id) : false) || open.has(id);
  const toggle = (id: string) => setOpen((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const addVariant = canEdit ? (entry: LoreEntry) => setVariantOf({ id: entry.id, name: entry.name }) : undefined;
  const variants = parents.size;

  return (
    <div className="workspace-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Species</h1>
          {species.length > 0 && <p className="mt-1 text-sm text-muted-foreground">{tree.length} species{variants ? ` · ${variants} ${variants === 1 ? "variant" : "variants"}` : ""}</p>}
        </div>
        {canEdit && <div className="flex flex-wrap gap-2">
          <Button variant="spark" onClick={() => setDrafting(true)}>Draft with Spark</Button>
          <Button variant="outline" onClick={() => setCreating(true)}><Plus aria-hidden />New species</Button>
        </div>}
      </div>
      {species.length > 0 && <Input className="mt-5 min-h-11" aria-label="Search species" placeholder="Search species and variants…" value={search} onChange={(event) => setSearch(event.target.value)} />}
      {found.tree.length ? (
        <div className="mt-5 grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {found.tree.map((node) => (
            <div key={node.entry.id} className={cn("min-w-0 rounded-lg border bg-card transition hover:border-primary/60", found.matches.has(node.entry.id) && "border-primary/60")}>
              <Link to="/p/$projectId/species" params={{ projectId }} search={{ entry: node.entry.id }} className="group block min-w-0 space-y-3 p-4">
                <EntryArtwork entry={node.entry} />
                <div className="break-words font-display text-2xl group-hover:text-primary">{node.entry.name}</div>
                {node.entry.summary && <p className="line-clamp-3 text-sm text-muted-foreground">{node.entry.summary}</p>}
              </Link>
              {(node.children.length > 0 || addVariant) && <div className="flex flex-wrap items-center gap-1 border-t px-2 py-1.5">
                {node.children.length > 0 && <Button variant="ghost" size="sm" className="min-h-9" aria-expanded={isOpen(node.entry.id)} aria-controls={`variants-${node.entry.id}`} onClick={() => toggle(node.entry.id)}>
                  <ChevronRight className={cn("h-4 w-4 transition-transform", isOpen(node.entry.id) && "rotate-90")} aria-hidden />
                  {countVariants(node)} {countVariants(node) === 1 ? "variant" : "variants"}
                </Button>}
                {addVariant && <Button variant="ghost" size="sm" className="ml-auto min-h-9 text-muted-foreground" onClick={() => addVariant(node.entry)} aria-label={`Add a variant of ${node.entry.name}`}><GitBranchPlus className="h-4 w-4" aria-hidden />Add variant</Button>}
              </div>}
              {node.children.length > 0 && isOpen(node.entry.id) && <VariantList id={`variants-${node.entry.id}`} projectId={projectId} nodes={node.children} isOpen={isOpen} toggle={toggle} matches={found.matches} addVariant={addVariant} />}
            </div>
          ))}
        </div>
      ) : <p className="mt-5 text-sm text-muted-foreground">{species.length ? "No species or variants match your search." : "This project has no species yet."}</p>}
      {canEdit && <SpeciesDraftDialog projectId={projectId} speciesNames={species.map(entry => entry.name)} open={drafting} onOpenChange={setDrafting} />}
      <NewEntryDialog projectId={projectId} open={creating} onOpenChange={setCreating} speciesOnly />
      <NewEntryDialog projectId={projectId} open={variantOf !== null} onOpenChange={(o) => { if (!o) setVariantOf(null); }} speciesOnly parent={variantOf} />
    </div>
  );
}

/** Nested variants under a species card: each row links to the variant and can open its own variants. */
function VariantList({ id, projectId, nodes, isOpen, toggle, matches, addVariant }: {
  id: string; projectId: string; nodes: SpeciesNode<LoreEntry>[]; isOpen: (id: string) => boolean; toggle: (id: string) => void;
  matches: ReadonlySet<string>; addVariant?: (entry: LoreEntry) => void;
}) {
  return (
    <ul id={id} className="space-y-1 border-t px-2 py-2" role="group">
      {nodes.map((node) => (
        <li key={node.entry.id} className="min-w-0">
          <div className={cn("flex min-w-0 items-start gap-1 rounded-md", matches.has(node.entry.id) && "bg-primary/10")}>
            {node.children.length > 0
              ? <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-expanded={isOpen(node.entry.id)} aria-controls={`variants-${node.entry.id}`} aria-label={`${isOpen(node.entry.id) ? "Hide" : "Show"} variants of ${node.entry.name}`} onClick={() => toggle(node.entry.id)}>
                <ChevronRight className={cn("h-4 w-4 transition-transform", isOpen(node.entry.id) && "rotate-90")} aria-hidden />
              </Button>
              : <span className="grid h-9 w-9 shrink-0 place-items-center text-muted-foreground" aria-hidden><CornerDownRight className="h-3.5 w-3.5" /></span>}
            <Link to="/p/$projectId/species" params={{ projectId }} search={{ entry: node.entry.id }} className="group min-w-0 flex-1 py-1.5">
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span className="break-words font-medium group-hover:text-primary">{node.entry.name}</span>
                <span className="text-xs text-muted-foreground">{variantKindLabel(node.entry.properties)}{node.children.length ? ` · ${countVariants(node)} below` : ""}</span>
              </span>
              {node.entry.summary && <span className="line-clamp-2 text-xs text-muted-foreground">{node.entry.summary}</span>}
            </Link>
            {addVariant && <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground" aria-label={`Add a variant of ${node.entry.name}`} title={`Add a variant of ${node.entry.name}`} onClick={() => addVariant(node.entry)}><GitBranchPlus className="h-4 w-4" aria-hidden /></Button>}
          </div>
          {node.children.length > 0 && isOpen(node.entry.id) && <div className="ml-4 border-l pl-1"><VariantList id={`variants-${node.entry.id}`} projectId={projectId} nodes={node.children} isOpen={isOpen} toggle={toggle} matches={matches} addVariant={addVariant} /></div>}
        </li>
      ))}
    </ul>
  );
}
