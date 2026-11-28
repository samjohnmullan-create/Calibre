import { Link, getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { BookOpen, Check, ChevronDown, ChevronUp, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLoreIndex, useMaps, useMyRole } from "@/lib/ek/api";
import { usePrefs, useSavePrefs } from "@/lib/ek/prefs";
import type { FeatureId } from "@/lib/ek/theme";
import { checklistStateOf, questProgress, questSteps, withChecklistState, type ChecklistState, type QuestStep } from "@/lib/ek/guide";
import { Button } from "@/components/ui/button";
import { SparkIcon } from "@/components/ek/SparkIcon";
import { useFieldGuide } from "@/components/ek/FieldGuide";
import { cn } from "@/lib/utils";

/** Counts the checklist needs that aren't already cached by the dashboard. Cheap head counts only. */
function useQuestExtras(projectId: string, opts: { enabled: boolean; write: boolean; spark: boolean }) {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  return useQuery({
    queryKey: ["quest", projectId, opts.write, opts.spark],
    enabled: opts.enabled,
    staleTime: 0,
    queryFn: async () => {
      const head = { count: "exact" as const, head: true };
      const [rels, mentions, chapters, spend] = await Promise.all([
        supabase.from("entity_relationships").select("id", head).eq("project_id", projectId),
        supabase.from("lore_entries").select("id", head).eq("project_id", projectId).not("mentions", "eq", "{}"),
        opts.write ? supabase.from("chapters").select("id", head).eq("project_id", projectId) : Promise.resolve({ count: 0, error: null }),
        opts.spark ? supabase.from("coin_ledger").select("id").eq("user_id", user.id).eq("kind", "spend").eq("refunded", false).limit(1) : Promise.resolve({ data: [], error: null }),
      ]);
      const err = rels.error ?? mentions.error ?? chapters.error ?? spend.error;
      if (err) throw new Error(err.message);
      return { links: (rels.count ?? 0) + (mentions.count ?? 0), chapters: chapters.count ?? 0, usedSpark: (spend.data?.length ?? 0) > 0 };
    },
  });
}

/** Getting-started checklist on a world's Home. Steps tick themselves off from saved data. */
export function WorldChecklist({ projectId, onNewEntry }: { projectId: string; onNewEntry: () => void }) {
  const { data: prefs } = usePrefs();
  const save = useSavePrefs();
  const { data: role } = useMyRole(projectId);
  const guide = useFieldGuide();
  const state = checklistStateOf(prefs?.checklist, projectId);
  const canEdit = role === "owner" || role === "editor";
  const features: Partial<Record<FeatureId, boolean>> = prefs?.features ?? {};
  const { data: maps = [], isSuccess: mapsReady } = useMaps(projectId);
  const { data: lore = [], isSuccess: loreReady } = useLoreIndex(projectId);
  const extras = useQuestExtras(projectId, { enabled: !!prefs && canEdit && state !== "hidden", write: features.write !== false, spark: features.spark !== false });
  const firstEntry = useMemo(() => lore.find((e) => e.type !== "idea") ?? null, [lore]);
  const steps = useMemo(() => questSteps(features, {
    maps: maps.length, entryTypes: lore.map((e) => e.type), datedEntries: lore.filter((e) => e.start_year !== null).length,
    links: extras.data?.links ?? 0, chapters: extras.data?.chapters ?? 0, usedSpark: extras.data?.usedSpark ?? false,
  }), [features, maps.length, lore, extras.data]);
  const progress = questProgress(steps);

  if (!prefs || !canEdit || state === "hidden" || !mapsReady || !loreReady || !(extras.isSuccess || extras.isError) || !steps.length) return null;

  const setState = (s: ChecklistState) => save.mutate({ ...prefs, checklist: withChecklistState(prefs.checklist, projectId, s) }, {
    onSuccess: () => { if (s === "hidden") toast.success("Checklist hidden — bring it back any time from the Field Guide"); },
    onError: () => toast.error("Couldn't save that choice"),
  });
  const bar = <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Getting started progress" aria-valuenow={progress.done} aria-valuemin={0} aria-valuemax={progress.total}><div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${progress.pct}%` }} /></div>;

  if (state === "collapsed") return (
    <section aria-label="Getting started" className="mt-6 flex items-center gap-3 rounded-lg border bg-card/70 px-4 py-3">
      <SparkIcon className="h-5 w-5 shrink-0 text-ember" />
      <div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2 text-sm"><span className="font-medium">Getting started</span><span className="text-xs text-muted-foreground">{progress.done} of {progress.total}</span></div><div className="mt-1.5">{bar}</div></div>
      <Button variant="ghost" size="icon" aria-label="Show the getting-started checklist" disabled={save.isPending} onClick={() => setState("open")}><ChevronDown /></Button>
      <Button variant="ghost" size="icon" aria-label="Hide the getting-started checklist" disabled={save.isPending} onClick={() => setState("hidden")}><X /></Button>
    </section>
  );

  if (progress.finished) return (
    <section aria-label="Getting started" className="mt-6 flex flex-wrap items-center gap-4 rounded-xl border border-primary/50 bg-card/70 p-5">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary/15 text-ember"><SparkIcon className="h-6 w-6" /></span>
      <div className="min-w-0 flex-1"><p className="eyebrow">Getting started · all {progress.total} done</p><h2 className="mt-1 text-2xl">Your forge is lit</h2><p className="mt-1 text-sm text-muted-foreground">You've tried every part of your world. The Field Guide has deeper tips whenever you need them.</p></div>
      <div className="flex gap-2"><Button variant="outline" onClick={() => guide.open()}><BookOpen />Field Guide</Button><Button disabled={save.isPending} onClick={() => setState("hidden")}>Done</Button></div>
    </section>
  );

  return (
    <section aria-labelledby="quest-title" className="mt-6 rounded-xl border bg-card/70 p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/15 text-ember"><SparkIcon className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Getting started · {progress.done} of {progress.total}</p>
          <h2 id="quest-title" className="mt-1 text-2xl">Light the forge</h2>
          <p className="mt-1 text-sm text-muted-foreground">A few first steps. Each one ticks itself off as you work.</p>
        </div>
        <div className="flex shrink-0">
          <Button variant="ghost" size="icon" aria-label="Collapse the getting-started checklist" disabled={save.isPending} onClick={() => setState("collapsed")}><ChevronUp /></Button>
          <Button variant="ghost" size="icon" aria-label="Hide the getting-started checklist" disabled={save.isPending} onClick={() => setState("hidden")}><X /></Button>
        </div>
      </div>
      <div className="mt-4">{bar}</div>
      <ol className="mt-4 divide-y">
        {steps.map((s) => <StepRow key={s.id} step={s} projectId={projectId} firstEntry={firstEntry} onNewEntry={onNewEntry} onGuide={() => guide.open(s.chapter)} />)}
      </ol>
    </section>
  );
}

function StepRow({ step, projectId, firstEntry, onNewEntry, onGuide }: {
  step: QuestStep; projectId: string; firstEntry: { id: string; name: string } | null; onNewEntry: () => void; onGuide: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 sm:flex-nowrap">
      <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border", step.complete ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>{step.complete && <Check className="h-3.5 w-3.5" />}</span>
      <div className="min-w-0 flex-1 basis-48">
        <div className={cn("font-medium", step.complete && "text-muted-foreground line-through decoration-primary/60")}>{step.title}<span className="sr-only">{step.complete ? " — done" : " — to do"}</span></div>
        {!step.complete && <p className="text-sm text-muted-foreground">{step.detail}</p>}
      </div>
      <div className="ml-9 flex shrink-0 gap-1.5 sm:ml-0">
        {!step.complete && <StepAction step={step} projectId={projectId} firstEntry={firstEntry} onNewEntry={onNewEntry} onGuide={onGuide} />}
        <Button variant="ghost" size="sm" onClick={onGuide} aria-label={`How to: ${step.title}`}><BookOpen />How</Button>
      </div>
    </li>
  );
}

function StepAction({ step, projectId, firstEntry, onNewEntry, onGuide }: {
  step: QuestStep; projectId: string; firstEntry: { id: string; name: string } | null; onNewEntry: () => void; onGuide: () => void;
}) {
  const entryLink = (label: string) => firstEntry
    ? <Button size="sm" variant="outline" asChild><Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: firstEntry.id }}>{label}</Link></Button>
    : null;
  switch (step.id) {
    case "map": return <Button size="sm" variant="outline" asChild><Link to="/p/$projectId/atlas/import" params={{ projectId }}>Add a map</Link></Button>;
    case "entry": return <Button size="sm" variant="outline" onClick={onNewEntry}>New entry</Button>;
    case "link": return entryLink("Open an entry") ?? <Button size="sm" variant="outline" onClick={onNewEntry}>New entry</Button>;
    case "history": return <Button size="sm" variant="outline" asChild><Link to="/p/$projectId/timeline" params={{ projectId }}>Open timeline</Link></Button>;
    case "chapter": return <Button size="sm" variant="outline" asChild><Link to="/p/$projectId/write" params={{ projectId }}>Start writing</Link></Button>;
    case "spark": return entryLink("Review an entry") ?? <Button size="sm" variant="spark" onClick={onGuide}><SparkIcon />Ways to use Spark</Button>;
  }
}
