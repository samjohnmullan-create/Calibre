import { useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Loader2, Plus, X } from "lucide-react";
import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Flame } from "@/components/ek/SparkIcon";
import { useLoreIndex } from "@/lib/ek/api";
import { addTag, hasTag, normaliseTag, suggestedTags, tagCompletions, worldTagCounts } from "@/lib/ek/tags";
import type { EntryShape } from "@/lib/ek/archetypes";
import { suggestTags } from "@/lib/ek/ai/tags.functions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** Tags with world autocomplete, type-aware one-tap suggestions and optional Spark ideas (reviewed, never auto-applied). */
export function TagEditor({ projectId, entryId, entry, label, tags, onChange, readOnly, onBeforeSpark }: {
  projectId: string; entryId: string; entry: EntryShape; label: string; tags: string[]; onChange: (tags: string[]) => void; readOnly?: boolean; onBeforeSpark?: () => Promise<void>;
}) {
  const { data: lore = [] } = useLoreIndex(projectId);
  const world = useMemo(() => worldTagCounts(lore.filter((e) => e.id !== entryId)), [lore, entryId]);
  const counts = useMemo(() => new Map(world.map((w) => [w.tag.toLowerCase(), w.count])), [world]);
  const [input, setInput] = useState("");
  const [active, setActive] = useState(0);
  const [spark, setSpark] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const completions = tagCompletions(input, world, tags);
  const suggestions = suggestedTags(entry, tags, world, 8);
  const sparkLeft = spark.filter((t) => !hasTag(tags, t) && !suggestions.some((x) => x === t));

  function add(raw: string) { const next = addTag(tags, raw); if (next !== tags) onChange(next); setInput(""); setActive(0); }
  async function askSpark() {
    setBusy(true);
    try {
      await onBeforeSpark?.();
      const r = await suggestTags({ data: { entryId, have: tags, offered: suggestions } });
      if (!r.ok) throw new Error(r.error);
      setSpark(r.tags);
      if (!r.tags.length) toast.message("Spark had no new tags to add.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  const chip = (t: string) => <span key={t} className="inline-flex items-center gap-0.5 rounded-full border bg-card text-xs">
    <Link to="/p/$projectId/lore" params={{ projectId }} search={{ tag: t }} className="py-0.5 pl-2.5 pr-1 hover:text-primary" title={`Every entry tagged #${t}`}>#{t}{counts.get(t.toLowerCase()) ? <span className="ml-1 text-muted-foreground">{(counts.get(t.toLowerCase()) ?? 0) + 1}</span> : null}</Link>
    {!readOnly && <button type="button" aria-label={`Remove tag ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))} className="rounded-full p-1 text-muted-foreground hover:text-foreground"><X className="h-3 w-3" /></button>}
  </span>;

  return (
    <section aria-label="Tags">
      <p className="eyebrow">Tags</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {tags.map(chip)}
        {tags.length === 0 && <p className="text-xs text-muted-foreground">{readOnly ? "No tags yet." : `No tags yet — tap a suggestion or type your own.`}</p>}
      </div>
      {!readOnly && <>
        <form className="relative mt-2" onSubmit={(e) => { e.preventDefault(); const pick = completions[active]; add(pick && input ? pick.tag : input); }}>
          <Input ref={inputRef} value={input} placeholder="Add a tag…" aria-label="Add a tag" aria-autocomplete="list" aria-expanded={completions.length > 0}
            onChange={(e) => { setInput(e.target.value); setActive(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" && completions.length) { e.preventDefault(); setActive((a) => (a + 1) % completions.length); }
              if (e.key === "ArrowUp" && completions.length) { e.preventDefault(); setActive((a) => (a - 1 + completions.length) % completions.length); }
              if (e.key === "Escape") setInput("");
            }} />
          {input && normaliseTag(input) && <p className="mt-1 text-xs text-muted-foreground">Press Enter to add <span className="font-medium text-foreground">#{completions[active]?.tag ?? normaliseTag(input)}</span></p>}
          {completions.length > 0 && <ul role="listbox" aria-label="Tags used in this world" className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border bg-popover p-1 shadow-md">
            {completions.map((c, i) => <li key={c.tag} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { add(c.tag); inputRef.current?.focus(); }}
                className={cn("flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-sm", i === active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60")}>
                <span>#{c.tag}</span><span className="text-xs text-muted-foreground">{c.count} {c.count === 1 ? "entry" : "entries"}</span>
              </button></li>)}
          </ul>}
        </form>
        {suggestions.length > 0 && <div className="mt-3">
          <p className="text-xs text-muted-foreground">Suggested for this {label.toLowerCase()}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">{suggestions.map((t) => <button key={t} type="button" onClick={() => add(t)} className="inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-0.5 text-xs text-muted-foreground transition hover:border-primary hover:text-foreground"><Plus className="h-3 w-3" />{t}</button>)}</div>
        </div>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <SparkButton actions={["quick"]} variant="outline" size="sm" onClick={askSpark} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flame className="h-4 w-4" />}Suggest tags</SparkButton>
        </div>
        {sparkLeft.length > 0 && <div className="mt-2 rounded-md border bg-card/60 p-2">
          <p className="text-xs text-muted-foreground">Spark suggests — tap to add</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {sparkLeft.map((t) => <button key={t} type="button" onClick={() => add(t)} className="inline-flex items-center gap-1 rounded-full border border-primary/50 px-2.5 py-0.5 text-xs hover:bg-primary/10"><Plus className="h-3 w-3" />{t}</button>)}
            <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => { onChange(sparkLeft.reduce(addTag, tags)); setSpark([]); }}>Add all</Button>
            <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs text-muted-foreground" onClick={() => setSpark([])}>Dismiss</Button>
          </div>
        </div>}
      </>}
    </section>
  );
}
