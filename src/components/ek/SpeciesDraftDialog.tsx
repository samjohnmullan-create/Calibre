import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SparkButton } from "@/components/ek/SparkButton";
import { createEntry, useInvalidateLore } from "@/lib/ek/api";
import { suggestSpeciesDraft } from "@/lib/ek/ai/species-draft.functions";
import { draftSpeciesProperties, SPECIES_BRIEF_LIMIT, SPECIES_DRAFT_MODELS, type SpeciesDraftModel, type ValidatedSpeciesDraft } from "@/lib/ek/species-draft";
import { SPECIES_QUESTIONNAIRE } from "@/lib/ek/species-questionnaire";

type Result = { model: SpeciesDraftModel } & (
  | { ok: true; draft: ValidatedSpeciesDraft; elapsedMs: number }
  | { ok: false; error: string }
);
const compareActions = SPECIES_DRAFT_MODELS.map(() => "write" as const);

export function SpeciesDraftDialog({ projectId, speciesNames, open, onOpenChange }: {
  projectId: string;
  speciesNames: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [brief, setBrief] = useState("");
  const [model, setModel] = useState<SpeciesDraftModel>(SPECIES_DRAFT_MODELS[0].id);
  const [groupCount, setGroupCount] = useState(3);
  const [compare, setCompare] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [selected, setSelected] = useState<SpeciesDraftModel>();
  const [name, setName] = useState("");
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const run = useServerFn(suggestSpeciesDraft);
  const navigate = useNavigate();
  const invalidate = useInvalidateLore(projectId);
  const busy = generating || saving;
  const result = results.find(row => row.model === selected);
  const draft = result?.ok ? result.draft : undefined;
  const traits = new Map(draft?.traits.map(trait => [trait.key, trait.value]));

  function select(row: Result) {
    setSelected(row.model);
    setName(row.ok ? row.draft.name : "");
    setError("");
  }

  async function generate(models: readonly SpeciesDraftModel[]) {
    if (busy || !brief.trim()) return;
    setGenerating(true);
    setError("");
    setResults([]);
    setSelected(undefined);
    try {
      const drafts = await Promise.all(models.map(async (model): Promise<Result> => {
        try {
          const result = await run({ data: { projectId, brief, model, groupCount } });
          return { ...result, model };
        } catch {
          return { ok: false, model, error: "The model request failed. Check your connection and try again." };
        }
      }));
      setResults(drafts);
      select(drafts.find(row => row.ok) ?? drafts[0]);
    } finally {
      setGenerating(false);
    }
  }

  async function save() {
    if (!draft || busy || !name.trim()) return;
    const savedName = name.trim();
    if (speciesNames.some(value => value.trim().toLowerCase() === savedName.toLowerCase())) {
      setError("A species with that name already exists. Give this draft a different name.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const row = await createEntry({
        project_id: projectId, type: "species", name: savedName, summary: draft.summary,
        properties: draftSpeciesProperties(draft, () => crypto.randomUUID()),
        body: { type: "doc", content: draft.lore.map(text => ({ type: "paragraph", content: [{ type: "text", text }] })) },
        body_text: draft.lore.join("\n\n"),
      });
      invalidate();
      setResults([]);
      setSelected(undefined);
      setName("");
      onOpenChange(false);
      void navigate({ to: "/p/$projectId/species", params: { projectId }, search: { entry: row.id } });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save the species.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={next => { if (!busy) onOpenChange(next); }}>
      <DialogContent className="max-h-[88dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Draft a species with Spark</DialogTitle>
          <DialogDescription>Start with a sentence or paste detailed lore. Review the species and its groups before saving.</DialogDescription>
        </DialogHeader>
        <label className="space-y-1 text-sm">Species brief
          <Textarea value={brief} onChange={event => setBrief(event.target.value)} disabled={busy} maxLength={SPECIES_BRIEF_LIMIT}
            rows={5} placeholder="A coastal people who evolved from flightless birds. They nest on sea cliffs and have three distinct lineages…" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">OpenRouter model
            <select className="mt-1 min-h-10 w-full rounded border bg-background px-2" value={model}
              disabled={busy || compare} onChange={event => setModel(event.target.value as SpeciesDraftModel)}>
              {SPECIES_DRAFT_MODELS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
          <label className="text-sm">Races, subspecies or lineages
            <select className="mt-1 min-h-10 w-full rounded border bg-background px-2" value={groupCount} disabled={busy}
              onChange={event => setGroupCount(Number(event.target.value))}>
              {[0, 1, 2, 3, 4, 5].map(count => <option key={count} value={count}>{count === 0 ? "None" : count}</option>)}
            </select>
          </label>
        </div>
        <div className="space-y-2">
          <label className="flex min-h-9 items-center gap-2 text-sm">
            <input type="checkbox" checked={compare} disabled={busy} onChange={event => setCompare(event.target.checked)} />
            Compare all 4 models on this brief
          </label>
          <SparkButton actions={compare ? compareActions : ["write"]} type="button" disabled={busy || !brief.trim()}
            onClick={() => void generate(compare ? SPECIES_DRAFT_MODELS.map(option => option.id) : [model])}>
            {compare ? "Compare models" : "Generate draft"}
          </SparkButton>
        </div>
        {generating && <p role="status" className="text-sm text-muted-foreground">Generating drafts. This can take a minute or two.</p>}
        {results.length > 0 && <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Model results">
          {results.map(row => <Button key={row.model} type="button" variant={row.model === selected ? "secondary" : "outline"}
            aria-pressed={row.model === selected} disabled={busy} className="h-auto min-h-11 flex-col items-start gap-0.5 whitespace-normal py-2 text-left"
            onClick={() => select(row)}>
            <span>{SPECIES_DRAFT_MODELS.find(option => option.id === row.model)?.label}</span>
            <span className="text-xs font-normal text-muted-foreground">{row.ok ? `${row.draft.traits.length} traits · ${row.draft.groups.length} groups · ${Math.round(row.elapsedMs / 1000)}s` : "Draft unavailable"}</span>
          </Button>)}
        </div>}
        {result && !result.ok && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
        {draft && <section className="space-y-4 rounded-lg border p-3">
          <label className="block text-sm font-medium">Species name<Input className="mt-1" value={name} maxLength={120}
            disabled={busy} onChange={event => setName(event.target.value)} /></label>
          <p className="text-sm">{draft.summary}</p>
          <details className="rounded border p-2">
            <summary className="cursor-pointer text-sm font-medium">Lore overview</summary>
            <div className="mt-2 space-y-2 text-sm">{draft.lore.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
          </details>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Species traits</h3>
            {SPECIES_QUESTIONNAIRE.map(section => {
              const values = section.questions.filter(question => traits.has(question.key));
              if (!values.length) return null;
              return <details key={section.id} className="rounded border p-2">
                <summary className="cursor-pointer text-sm font-medium">{section.title} · {values.length}</summary>
                <dl className="mt-2 space-y-1 text-sm">{values.map(question => <div key={question.key}>
                  <dt className="inline font-medium">{question.key} </dt>
                  <dd className="inline text-muted-foreground">· {traits.get(question.key)}</dd>
                </div>)}</dl>
              </details>;
            })}
            {draft.bodyForm && <p className="text-sm">Artwork body form · {draft.bodyForm}</p>}
            {!!draft.variations.length && <details className="rounded border p-2">
              <summary className="cursor-pointer text-sm font-medium">Individual variations · {draft.variations.length}</summary>
              <ul className="mt-2 space-y-1 text-sm">{draft.variations.map(variation =>
                <li key={variation.key}>{variation.key} · {variation.choices.join(", ")}{variation.defaultValue && ` (default ${variation.defaultValue})`}</li>
              )}</ul>
            </details>}
          </div>
          {!!draft.groups.length && <div className="space-y-2">
            <h3 className="text-sm font-semibold">Races, subspecies and lineages</h3>
            {draft.groups.map(group => <details key={group.name} className="rounded border p-2">
              <summary className="cursor-pointer text-sm font-medium">{group.name} · {group.kind} · {group.traits.length} differences</summary>
              <p className="mt-2 text-sm">{group.description}</p>
              <ul className="mt-2 space-y-1 text-sm">{group.traits.map(trait => <li key={trait.key}>{trait.key} · {trait.value}</li>)}</ul>
            </details>)}
          </div>}
          {!!(draft.warnings.length || draft.assumptions.length) && <details open className="rounded border p-2">
            <summary className="cursor-pointer text-sm font-medium">Review notes</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {[...draft.warnings, ...draft.assumptions].map((note, index) => <li key={index}>{note}</li>)}
            </ul>
          </details>}
          <Button type="button" disabled={busy || !name.trim()} onClick={() => void save()}>{saving ? "Saving…" : "Save this species"}</Button>
        </section>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
