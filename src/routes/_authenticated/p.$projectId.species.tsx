import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
import { parseSparkActivity, type SparkActivitySearch } from "@/lib/ek/spark-activity";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Plus } from "lucide-react";
import { EntryArtwork } from "@/components/ek/EntryArtwork";
import { SpeciesDraftDialog } from "@/components/ek/SpeciesDraftDialog";
import { NewEntryDialog } from "@/components/ek/NewEntryDialog";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { entryQuery, loreIndexQuery, useMyRole } from "@/lib/ek/api";
import { EntryEditor } from "./p.$projectId.lore.$entryId";

export const Route = createFileRoute("/_authenticated/p/$projectId/species")({
  staticData: { sitemap: false },
  validateSearch: (search: Record<string, unknown>): { entry?: string } & SparkActivitySearch => ({
    entry: typeof search.entry === "string" && search.entry ? search.entry : undefined,
    ...parseSparkActivity(search),
  }),
  loaderDeps: ({ search }) => ({ entry: search.entry }),
  loader: async ({ context, params, deps }) => {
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
  const { spark, sparkJob } = Route.useSearch();
  return <EntryEditor key={entry.id} projectId={projectId} entry={entry} activity={spark} activityJob={sparkJob} />;
}

function SpeciesLibrary({ projectId }: { projectId: string }) {
  const { data: entries } = useSuspenseQuery(loreIndexQuery(projectId));
  const { data: role } = useMyRole(projectId);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const canEdit = role === "owner" || role === "editor";
  const query = search.trim().toLowerCase();
  const species = entries.filter((entry) => entry.type === "species" && entry.project_id === projectId);
  const matching = species.filter((entry) => [entry.name, entry.summary ?? ""].some((text) => text.toLowerCase().includes(query)))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="workspace-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl">Species</h1>
        {canEdit && <div className="flex flex-wrap gap-2">
          <Button variant="spark" onClick={() => setDrafting(true)}>Draft with Spark</Button>
          <Button variant="outline" onClick={() => setCreating(true)}><Plus aria-hidden />New species</Button>
        </div>}
      </div>
      {species.length > 0 && <Input className="mt-5 min-h-11" aria-label="Search species" placeholder="Search species…" value={search} onChange={(event) => setSearch(event.target.value)} />}
      {matching.length ? (
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {matching.map((entry) => (
            <Link key={entry.id} to="/p/$projectId/species" params={{ projectId }} search={{ entry: entry.id }}
              className="group min-w-0 space-y-3 rounded-lg border bg-card p-4 transition hover:border-primary/60">
              <EntryArtwork entry={entry} />
              <div className="flex items-center gap-2 break-words font-display text-2xl group-hover:text-primary"><LoreEntryIcon type={entry.type} properties={entry.properties} className="size-8"/><span className="min-w-0 break-words">{entry.name}</span></div>
              {entry.summary && <p className="line-clamp-3 text-sm text-muted-foreground">{entry.summary}</p>}
            </Link>
          ))}
        </div>
      ) : <p className="mt-5 text-sm text-muted-foreground">{species.length ? "No species match your search." : "This project has no species yet."}</p>}
      {canEdit && <SpeciesDraftDialog projectId={projectId} speciesNames={species.map(entry => entry.name)} open={drafting} onOpenChange={setDrafting} />}
      <NewEntryDialog projectId={projectId} open={creating} onOpenChange={setCreating} speciesOnly />
    </div>
  );
}
