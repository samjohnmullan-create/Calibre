import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileJson, FileText, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { SparkButton } from "@/components/ek/SparkButton";
import { documentNotes, isBackup } from "@/lib/ek/transfer";
import { DOC_ACCEPT, fileTitle, readDocuments } from "@/lib/ek/doc-import";
import { insertNotes, restoreBackup } from "@/lib/ek/transfer-client";
import { smartImport, type SmartImport } from "@/lib/ek/ai/import.functions";
import { BUILTIN_TYPES, REL_TYPES } from "@/lib/ek/lore-types";
import { importActions, wordCount, IMPORT_WORDS_PER_ACTION } from "@/lib/ek/coins";

const readFiles = readDocuments;

export function ImportPanel({ projectId }: { projectId: string }) {
  const qc = useQueryClient(); const run = useServerFn(smartImport);
  const [busy, setBusy] = useState<string>();
  const [notes, setNotes] = useState("");
  const [draft, setDraft] = useState<SmartImport>();
  const [keep, setKeep] = useState<Set<string>>(new Set());
  const done = (msg: string) => { qc.invalidateQueries(); toast.success(msg); };

  async function json(files: FileList | null) {
    setBusy("json");
    try {
      const [txt] = await readFiles(files); const data = JSON.parse(txt ?? "");
      if (!isBackup(data)) throw new Error("That isn't a Forge & Ink backup file.");
      done(`Imported ${await restoreBackup(projectId, data)} items`);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(undefined); }
  }
  async function md(files: FileList | null) {
    setBusy("md");
    try {
      const list = [...(files ?? [])];
      const parsed = (await readFiles(files)).flatMap((t, i) => documentNotes(t, fileTitle(list[i]?.name ?? ""))).map((n) => ({ ...n, type: BUILTIN_TYPES.some((t) => t.key === n.type) ? n.type : "concept" }));
      if (!parsed.length) throw new Error("No text found in those files.");
      done(`Created ${(await insertNotes(projectId, parsed)).length} lore entries`);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(undefined); }
  }
  async function spark() {
    setBusy("spark");
    try {
      const r = await run({ data: { projectId, text: notes } });
      if (!r.ok) throw new Error(r.error);
      setDraft(r.result); setKeep(new Set(r.result.entries.map((e) => e.key)));
      if (!r.result.entries.length) toast.info("Spark found no new entries in these notes.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(undefined); }
  }
  async function approve() {
    if (!draft) return; setBusy("save");
    try {
      const chosen = draft.entries.filter((e) => keep.has(e.key));
      const made = await insertNotes(projectId, chosen);
      const ids = new Map(chosen.map((e, i) => [e.key, made[i]?.id]));
      const ref = (k: string) => k.startsWith("new:") ? ids.get(k) : k;
      const rels = draft.relationships.map((r) => ({ project_id: projectId, source_id: ref(r.source)!, target_id: ref(r.target)!, rel_type: r.type, notes: r.evidence || null })).filter((r) => r.source_id && r.target_id);
      if (rels.length) { const { error } = await supabase.from("entity_relationships").insert(rels); if (error) throw error; }
      setDraft(undefined); setNotes(""); done(`Added ${made.length} entries and ${rels.length} relationships`);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(undefined); }
  }
  const label = (k: string) => draft?.entries.find((e) => e.key === k)?.name ?? "existing entry";
  const file = (accept: string, multiple: boolean, on: (f: FileList | null) => void, icon: React.ReactNode, text: string, key: string) => (
    <Button variant="secondary" asChild disabled={!!busy}><label className="cursor-pointer">{icon}{busy === key ? "Importing…" : text}<input type="file" hidden accept={accept} multiple={multiple} onChange={(e) => { on(e.target.files); e.target.value = ""; }} /></label></Button>);

  return (
    <section><h2 className="text-xl font-semibold">Import</h2>
      <p className="mt-1 text-sm text-muted-foreground">Add a Forge & Ink backup or Markdown notes (Obsidian-style) to this world. Imported items are added alongside what's already here.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {file(".json,application/json", false, json, <FileJson className="mr-1.5 h-4 w-4" />, "Import backup (JSON)", "json")}
        {file(DOC_ACCEPT, true, md, <FileText className="mr-1.5 h-4 w-4" />, "Import Markdown or Word notes", "md")}
      </div>
      <div className="mt-6 rounded-lg border bg-card/60 p-4">
        <h3 className="font-semibold">Smart import with Spark</h3>
        <p className="mt-1 text-sm text-muted-foreground">Paste rough notes, a campaign log or wiki text. Spark finds the people, places and things, fills their type-specific fields, and spots relationships. You review everything before it's saved. Priced by length: one Spark action per {IMPORT_WORDS_PER_ACTION.toLocaleString()} words.</p>
        <Textarea className="mt-3 min-h-40" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="The port of Saltmere sits at the mouth of the Grey River, ruled by Duchess Arvel…" />
        <div className="mt-2 flex flex-wrap gap-2">
          <span className="self-center text-xs text-muted-foreground">{wordCount(notes).toLocaleString()} words · {importActions(notes).length} Spark action{importActions(notes).length > 1 ? "s" : ""}</span>
          <SparkButton actions={importActions(notes)} onClick={spark} disabled={!!busy || notes.trim().length < 20}>{busy === "spark" ? "Spark is reading…" : "Read with Spark"}</SparkButton>
          {file(".md,.txt,.docx", false, async (f) => setNotes((await readFiles(f))[0] ?? ""), <Upload className="mr-1.5 h-4 w-4" />, "Load a text or Word file", "load")}
        </div>
        {draft && draft.entries.length > 0 && (
          <div className="mt-4 space-y-3">
            {draft.warnings.map((w) => <p key={w} className="text-sm text-destructive">⚠ {w}</p>)}
            <ul className="space-y-2">{draft.entries.map((e) => (
              <li key={e.key} className="flex gap-3 rounded-md border p-3"><Checkbox checked={keep.has(e.key)} onCheckedChange={(v) => setKeep((s) => { const n = new Set(s); v ? n.add(e.key) : n.delete(e.key); return n; })} aria-label={`Include ${e.name}`} className="mt-1" />
                <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-medium">{e.name}</span>
                  <select className="rounded border bg-background px-1.5 py-0.5 text-xs" value={e.type} onChange={(ev) => setDraft({ ...draft, entries: draft.entries.map((x) => x.key === e.key ? { ...x, type: ev.target.value } : x) })}>{BUILTIN_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></div>
                  <p className="text-sm text-muted-foreground">{e.summary}</p>
                  {e.properties.filter((p) => p.value).length > 0 && <p className="mt-1 text-xs text-muted-foreground">{e.properties.filter((p) => p.value).map((p) => `${p.key}: ${p.value}`).join(" · ")}</p>}</div></li>))}</ul>
            {draft.relationships.length > 0 && <div><p className="text-sm font-medium">Relationships</p><ul className="mt-1 text-sm text-muted-foreground">{draft.relationships.map((r, i) => <li key={i}>{label(r.source)} {REL_TYPES.find((t) => t.key === r.type)?.label ?? r.type} {label(r.target)}</li>)}</ul></div>}
            <div className="flex gap-2"><Button onClick={approve} disabled={!!busy || !keep.size}>{busy === "save" ? "Saving…" : `Add ${keep.size} entries`}</Button><Button variant="ghost" onClick={() => setDraft(undefined)}>Discard</Button></div>
          </div>)}
      </div>
    </section>);
}
