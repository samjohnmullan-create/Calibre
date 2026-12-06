import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
import { SparkButton } from "@/components/ek/SparkButton";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Pin, PinOff, Copy, Loader2 } from "lucide-react";
import { useEntry, useSignedUrl, type LoreEntry, type Property } from "@/lib/ek/api";
import { typeDef } from "@/lib/ek/lore-types";
import { bannerPath } from "@/lib/ek/banner";
import { FIGURE_KEY } from "@/lib/ek/culture";
import { wardrobeOf, WARDROBE_SLOTS } from "@/lib/ek/wardrobe";
import { EntryPicker } from "@/components/ek/EntryPicker";
import { SparkIcon } from "@/components/ek/SparkIcon";
import { Button } from "@/components/ui/button";
import { sparkChapter } from "@/lib/ek/ai/writing.functions";
import { toast } from "sonner";

const props = (e: { properties?: unknown }) => (Array.isArray(e.properties) ? (e.properties as Property[]) : []);

function LoreCard({ projectId, id, role, onUnpin }: { projectId: string; id: string; role?: string; onUnpin?: () => void }) {
  const { data: e } = useEntry(id);
  const p = e ? props(e) : [];
  const art = e ? (p.find((x) => x.key === FIGURE_KEY)?.value || e.cover_path || bannerPath(e.properties)) : null;
  const { data: url } = useSignedUrl(art);
  if (!e) return <div className="rounded-lg border p-3 text-xs text-muted-foreground">Loading…</div>;
  const T = typeDef(e.type);
  const facts = p.filter((x) => x.value && x.value.length < 120 && !x.value.startsWith("{") && !x.value.includes("/")).slice(0, 6);
  const outfit = WARDROBE_SLOTS.map((s) => [s.label, wardrobeOf(p).slots[s.id]] as const).filter(([, v]) => v && v !== "None").slice(0, 4);
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-start gap-3">
        {url && <img src={url} alt="" className="h-16 w-12 shrink-0 rounded object-contain" />}
        <div className="min-w-0 flex-1">
          {role && <p className="eyebrow">{role}</p>}
          <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: e.id }} className="block truncate font-display text-lg hover:text-primary">{e.name}</Link>
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><LoreEntryIcon type={e.type} properties={e.properties} className="size-5"/>{T.label}{e.start_year != null && ` · ${e.start_year}${e.end_year != null ? `–${e.end_year}` : ""}`}</p>
        </div>
        {onUnpin && <button aria-label={`Unpin ${e.name}`} onClick={onUnpin} className="text-muted-foreground hover:text-foreground"><PinOff className="h-4 w-4" /></button>}
      </div>
      {e.summary && <p className="mt-2 text-sm text-muted-foreground">{e.summary}</p>}
      {facts.length > 0 && <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">{facts.map((f) => <div key={f.key} className="contents"><dt className="text-muted-foreground">{f.key}</dt><dd>{f.value}</dd></div>)}</dl>}
      {outfit.length > 0 && <p className="mt-2 text-xs"><span className="text-muted-foreground">Wears: </span>{outfit.map(([k, v]) => `${k.toLowerCase()} — ${v}`).join("; ")}</p>}
    </div>
  );
}

export function LoreDocket({ projectId, chapterId, povId, locationId, lore, featuredIds = [], showSpark = true }: {
  projectId: string; chapterId: string; povId: string | null; locationId: string | null; lore: LoreEntry[];
  featuredIds?: string[]; showSpark?: boolean;
}) {
  const storeKey = `ek-pins-${projectId}`;
  const [pins, setPins] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(storeKey) ?? "[]"); } catch { return []; } });
  const [picking, setPicking] = useState(false);
  const [spark, setSpark] = useState<{ mode: string; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const run = useServerFn(sparkChapter);
  const savePins = (p: string[]) => { setPins(p); localStorage.setItem(storeKey, JSON.stringify(p)); };
  async function ask(mode: "atmosphere" | "voice" | "continuity") {
    setBusy(mode);
    try { const r = await run({ data: { chapterId, mode } }); if (r.ok) setSpark({ mode, text: r.text }); else toast.error(r.error); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }
  const existing = new Set(lore.map((l) => l.id));
  return (
    <aside className="space-y-6" aria-label="Lore docket">
      <section className="space-y-2">
        <p className="eyebrow">This chapter</p>
        {povId ? <LoreCard projectId={projectId} id={povId} role="Point of view" /> : <p className="text-sm text-muted-foreground">Choose a point-of-view character above to keep them at hand.</p>}
        {locationId && <LoreCard projectId={projectId} id={locationId} role="Setting" />}
        {featuredIds.filter(id => id !== povId).map(id => <LoreCard key={id} projectId={projectId} id={id} role="Featured character" />)}
      </section>
      <section className="space-y-2">
        <div className="flex items-center justify-between"><p className="eyebrow">Pinned lore</p>
          <Button size="sm" variant="ghost" onClick={() => setPicking(!picking)}><Pin className="h-4 w-4" />{picking ? "Done" : "Pin"}</Button></div>
        {picking && <EntryPicker autoFocus entries={lore} exclude={pins} onPick={(e) => { savePins([e.id, ...pins]); setPicking(false); }} />}
        {pins.filter((id) => existing.has(id)).map((id) => <LoreCard key={id} projectId={projectId} id={id} onUnpin={() => savePins(pins.filter((x) => x !== id))} />)}
        {!pins.length && !picking && <p className="text-sm text-muted-foreground">Pin any entry to consult while you write.</p>}
      </section>
      {showSpark && <section className="space-y-2">
        <p className="eyebrow inline-flex items-center gap-1"><SparkIcon className="h-3.5 w-3.5" />Spark</p>
        <div className="flex flex-wrap gap-1.5">
          {([["atmosphere", "Set the scene"], ["voice", "Character voice"], ["continuity", "Check continuity"]] as const).map(([m, l]) =>
            <SparkButton actions={["write"]} key={m} size="sm" variant="outline" disabled={!!busy} onClick={() => ask(m)}>{busy === m ? <Loader2 className="h-4 w-4 animate-spin" /> : <SparkIcon className="h-4 w-4" />}{l}</SparkButton>)}
        </div>
        {spark && <div className="rounded-lg border bg-card p-3">
          <p className="whitespace-pre-wrap text-sm">{spark.text}</p>
          <div className="mt-2 flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => { void navigator.clipboard.writeText(spark.text); toast.success("Copied — paste it where you like"); }}><Copy className="h-4 w-4" />Copy</Button>
            <Button size="sm" variant="ghost" onClick={() => setSpark(null)}>Dismiss</Button>
          </div>
        </div>}
        <p className="text-xs text-muted-foreground">Spark only suggests; nothing is added to your chapter or lore unless you paste it.</p>
      </section>}
    </aside>
  );
}
