import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { loreIndexQuery, relationshipsQuery } from "@/lib/ek/api";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useLoreIndex, useRelationships } from "@/lib/ek/api";
import { REL_TYPES, relLabel } from "@/lib/ek/lore-types";
import { cn } from "@/lib/utils";
import { RelationshipWeb } from "@/components/ek/graph/RelationshipWeb";
import { FamilyTree } from "@/components/ek/graph/FamilyTree";
import { activeIn } from "@/lib/ek/graph";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Network } from "lucide-react";
import { EmptyPrimer } from "@/components/ek/EmptyPrimer";

export const Route = createFileRoute("/_authenticated/p/$projectId/relationships")({
  // Start reads early (also on link hover/tap) without blocking the page.
  loader: ({ context, params }) => { void context.queryClient.prefetchQuery(relationshipsQuery(params.projectId)); void context.queryClient.prefetchQuery(loreIndexQuery(params.projectId)); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  staticData: { sitemap: false },
  head: () => ({ meta: [{"title": "Relationships — Forge & Ink"}, {"name": "description", "content": "Explore alliances, families, claims and connections in your world."}, {"property": "og:title", "content": "Relationships — Forge & Ink"}, {"property": "og:description", "content": "Explore alliances, families, claims and connections in your world."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: Relationships,
});

function Relationships() {
  const { projectId } = Route.useParams();
  const { data: rels = [], isSuccess: relsReady } = useRelationships(projectId);
  const { data: lore = [] } = useLoreIndex(projectId);
  const [type, setType] = useState<string | null>(null);
  const [view, setView] = useState<"web" | "family" | "list">("web");
  const [yearText, setYearText] = useState("");
  const year = yearText.trim() === "" || isNaN(Number(yearText)) ? null : Number(yearText);
  const name = (id: string) => lore.find((e) => e.id === id)?.name ?? "?";
  const used = REL_TYPES.filter((r) => rels.some((x) => x.rel_type === r.key));
  const list = rels.filter((r) => (!type || r.rel_type === type) && activeIn(r, year));
  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-10">
      <p className="eyebrow">Connections</p><h1 className="mt-1 text-3xl font-semibold">Relationships</h1>
      <p className="mt-1 text-sm text-muted-foreground">Every link between your lore — as a web, a family tree or a list.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border p-1" role="tablist">
          {([["web", "Web"], ["family", "Family tree"], ["list", "List"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} className={cn("rounded-md px-4 py-1.5 text-sm", view === k ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{l}</button>))}
        </div>
        <Input inputMode="numeric" value={yearText} onChange={(e) => setYearText(e.target.value)} placeholder="As of year…" aria-label="Show relationships as of year" className="h-9 w-36" />
      </div>
      <div className="mt-6 flex flex-wrap gap-1.5">
        <button onClick={() => setType(null)} className={cn("rounded-full border px-3 py-1 text-sm", !type && "border-primary bg-primary/15")}>All {rels.length}</button>
        {used.map((r) => <button key={r.key} onClick={() => setType(r.key)} className={cn("rounded-full border px-3 py-1 text-sm", type === r.key && "border-primary bg-primary/15")}>{r.label}</button>)}
      </div>
      {relsReady && rels.length === 0 && (
        <EmptyPrimer icon={Network} chapter="relationships" title="Connect your world"
          intro="Every alliance, rivalry, family tie and rule between your entries appears here — drawn from the entries themselves, so nothing is copied."
          points={["Open any entry and use its Relationships panel to link it to another.", "Give a link years so it begins and ends with your history.", "Explore links here as a web, a family tree or a list, and filter by type or year."]}>
          <Button asChild><Link to="/p/$projectId/lore" params={{ projectId }}>Choose an entry</Link></Button>
        </EmptyPrimer>
      )}
      {rels.length > 0 && view === "web" && <div className="mt-6"><RelationshipWeb projectId={projectId} lore={lore} edges={list} /></div>}
      {rels.length > 0 && view === "family" && <div className="mt-6"><FamilyTree projectId={projectId} lore={lore} edges={list} /></div>}
      {rels.length > 0 && view === "list" && <ul className="mt-6 divide-y rounded-xl border bg-card">
        {list.length === 0 && <li className="p-4 text-sm text-muted-foreground">No relationships yet — add them from any lore entry or map card.</li>}
        {list.map((r) => (
          <li key={r.id} className="flex flex-wrap items-baseline gap-x-2 px-4 py-3 text-sm">
            <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: r.source_id }} className="font-medium hover:text-primary">{name(r.source_id)}</Link>
            <span className="text-muted-foreground">{relLabel(r.rel_type, false)}</span>
            <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: r.target_id }} className="font-medium hover:text-primary">{name(r.target_id)}</Link>
            {(r.valid_from !== null || r.valid_to !== null) && <span className="text-xs text-muted-foreground">({r.valid_from ?? "…"}–{r.valid_to ?? "…"})</span>}
          </li>
        ))}
      </ul>}
    </div>
  );
}
