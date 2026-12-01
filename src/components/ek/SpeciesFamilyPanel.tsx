import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { GitBranchPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createRelationship, useInvalidateLore, type Property } from "@/lib/ek/api";
import { propValue, setProp } from "@/lib/ek/blueprints";
import {
  ancestors,
  parentOptions,
  VARIANT_KIND_KEY,
  VARIANT_KINDS,
  VARIANT_REL,
  variantKind,
  type SpeciesLike,
} from "@/lib/ek/species-tree";
import { Button } from "@/components/ui/button";
import { NewEntryDialog } from "@/components/ek/NewEntryDialog";

/**
 * Where a species sits in its family: its parent (one canonical variant_of link), what kind of branch
 * it is, and its own variants. Changing the parent rewrites only that link; no traits are copied.
 */
export function SpeciesFamilyPanel({
  projectId,
  entryId,
  name,
  properties,
  species,
  parents,
  readOnly,
  onChange,
}: {
  projectId: string;
  entryId: string;
  name: string;
  properties: Property[];
  species: SpeciesLike[];
  parents: ReadonlyMap<string, string>;
  readOnly: boolean;
  onChange: (properties: Property[]) => void;
}) {
  const invalidate = useInvalidateLore(projectId);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const parentId = parents.get(entryId) ?? "";
  const chain = ancestors(entryId, parents, species);
  const options = parentOptions(entryId, species, parents);
  const children = species
    .filter((s) => parents.get(s.id) === entryId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const kind = variantKind(properties) ?? "variant";

  async function setParent(next: string) {
    if (next === parentId || busy) return;
    setBusy(true);
    // Label the branch before any await so the edit is based on the current draft.
    if (next && !propValue(properties, VARIANT_KIND_KEY))
      onChange(setProp(properties, VARIANT_KIND_KEY, "variant"));
    try {
      const { error } = await supabase
        .from("entity_relationships")
        .delete()
        .eq("project_id", projectId)
        .eq("source_id", entryId)
        .eq("rel_type", VARIANT_REL);
      if (error) throw error;
      if (next)
        await createRelationship({
          project_id: projectId,
          source_id: entryId,
          target_id: next,
          rel_type: VARIANT_REL,
        });
      const target = species.find((s) => s.id === next);
      toast.success(
        target
          ? `${name || "This species"} is now a variant of ${target.name}`
          : `${name || "This species"} is now a root species`,
      );
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      invalidate();
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block min-w-0 text-sm font-medium">
          Parent species
          <span className="mt-1 flex items-center gap-2">
            <select
              aria-label="Parent species"
              className="min-h-11 w-full min-w-0 rounded-md border bg-background px-3 text-sm"
              disabled={readOnly || busy}
              value={parentId}
              onChange={(e) => void setParent(e.target.value)}
            >
              <option value="">None (root species)</option>
              {parentId && !options.some((o) => o.id === parentId) && (
                <option value={parentId} disabled>
                  Unavailable species
                </option>
              )}
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            {busy && (
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-muted-foreground"
                aria-label="Saving"
              />
            )}
          </span>
        </label>
        {parentId && (
          <label className="block min-w-0 text-sm font-medium">
            Kind of branch
            <select
              aria-label="Kind of branch"
              className="mt-1 min-h-11 w-full rounded-md border bg-background px-3 text-sm"
              disabled={readOnly}
              value={kind}
              onChange={(e) => onChange(setProp(properties, VARIANT_KIND_KEY, e.target.value))}
            >
              {VARIANT_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {chain.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Inherits from{" "}
          {chain.map((a, i) => (
            <span key={a.id}>
              {i > 0 && " → "}
              <Link
                to="/p/$projectId/species"
                params={{ projectId }}
                search={{ entry: a.id }}
                className="font-medium text-foreground underline-offset-2 hover:underline"
              >
                {a.name}
              </Link>
            </span>
          ))}
          . Empty traits and deep-dive boxes show the inherited value; anything recorded here
          overrides it for this variant, its own variants and characters of it.
        </p>
      )}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">
            Variants{children.length ? ` (${children.length})` : ""}
          </p>
          {!readOnly && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              <GitBranchPlus className="h-4 w-4" aria-hidden />
              Add variant
            </Button>
          )}
        </div>
        {children.length ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {children.map((c) => (
              <li key={c.id}>
                <Link
                  to="/p/$projectId/species"
                  params={{ projectId }}
                  search={{ entry: c.id }}
                  className="inline-flex min-h-9 items-center rounded-md border px-3 text-sm hover:border-primary/60 hover:text-primary"
                >
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">
            No races, subspecies or other variants yet.
          </p>
        )}
      </div>
      {!readOnly && (
        <NewEntryDialog
          projectId={projectId}
          open={adding}
          onOpenChange={setAdding}
          speciesOnly
          parent={{ id: entryId, name: name || "this species" }}
        />
      )}
    </div>
  );
}
