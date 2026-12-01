import { SparkButton } from "@/components/ek/SparkButton";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { reviewLore } from "@/lib/ek/ai/lore-review.functions";
import { createEntry, createRelationship, qk, type LoreEntry } from "@/lib/ek/api";
import { linkReviewNames, mergeReviewFacts, reviewDocument, reviewChoiceIds, LORE_REVIEW_MODELS, reviewProperties, type LoreReviewModel, type LoreReview, type ReviewSubject } from "@/lib/ek/lore-review";
import { extractMentions, extractText } from "./LoreEditor";
import { SparkIcon } from "./SparkIcon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

function Choice({ id, label, detail, picked, toggle }: { id: string; label: string; detail?: string; picked: (key: string) => boolean; toggle: (key: string, on: boolean) => void }) {
  return <div className="flex items-start gap-3 border-b py-3"><Checkbox id={`review-${id}`} className="mt-1" checked={picked(id)} onCheckedChange={(v) => toggle(id, v === true)} /><Label htmlFor={`review-${id}`} className="min-w-0 flex-1 cursor-pointer leading-5"><span className="block font-medium break-words">{label}</span>{detail && <span className="mt-1 block text-xs font-normal text-muted-foreground break-words">{detail}</span>}</Label></div>;
}

export function LoreReviewPanel({ projectId, entryId, realmId, subject, lore, onApply }: { projectId: string; entryId: string; realmId: string | null; subject: ReviewSubject; lore: LoreEntry[]; onApply: (patch: Partial<ReviewSubject>) => Promise<void> }) {
  const fn = useServerFn(reviewLore); const qc = useQueryClient();
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null); const [review, setReview] = useState<LoreReview | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [model,setModel]=useState<LoreReviewModel>("auto");
  const [scope,setScope]=useState<"facts"|"full">("facts");
  const [suggestMissing,setSuggestMissing]=useState(true);
  const [elapsed,setElapsed]=useState(0);
  useEffect(()=>{if(!busy)return;const started=Date.now();const timer=window.setInterval(()=>setElapsed(Math.floor((Date.now()-started)/1000)),1000);return ()=>window.clearInterval(timer);},[busy]);
  const snapshot = useRef(""); const created = useRef(new Map<string, { id: string; name: string }>());
  function showReview(){setError(null);setReview(null);setSelected([]);setOpen(true);}
  async function analyse() {
    setElapsed(0); setOpen(true); setBusy(true); setError(null); setReview(null); setSelected([]); created.current.clear();
    snapshot.current = JSON.stringify(subject);
    try {
      const result = await fn({ data: { projectId, entryId, name: subject.name, type: subject.type, summary: subject.summary ?? "", text: extractText(subject.body), properties: reviewProperties(subject.properties),model,scope,suggestMissing } });
      if (!result.ok) throw new Error(result.error);
      setReview(result.review);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const picked = (key: string) => selected.includes(key);
  const toggle = (key: string, on: boolean) => setSelected((keys) => on ? [...keys.filter((k) => k !== key), key] : keys.filter((k) => k !== key));
  async function apply() {
    if (!review) return;
    if (snapshot.current !== JSON.stringify(subject)) { setError("This entry changed after review. Close this review and ask Spark again before applying."); return; }
    setApplying(true); setError(null);
    try {
      const targets = new Map<string, { id: string; name: string }>(lore.map((e) => [e.id, { id: e.id, name: e.name }]));
      for (const e of review.entries.filter((e) => picked(e.key))) {
        let target = created.current.get(e.key);
        if (!target) {
          const existing = await import("@/integrations/supabase/client").then(({ supabase }) => supabase.from("lore_entries").select("id,name").eq("project_id", projectId).ilike("name", e.name.trim()));
          if (existing.error) throw existing.error;
          target = existing.data?.find((row) => row.name.trim().toLowerCase() === e.name.trim().toLowerCase());
          if (!target) {
            const row = await createEntry({ project_id: projectId, realm_id: realmId, name: e.name, type: e.type, summary: e.summary });
            target = { id: row.id, name: row.name }; created.current.set(e.key, target);
            const { supabase } = await import("@/integrations/supabase/client");
            const saved = await supabase.from("lore_entries").update({ body: reviewDocument([{ heading: "", text: e.text }]) as never, body_text: e.text }).eq("id", row.id).eq("project_id", projectId);
            if (saved.error) throw saved.error;
          }
          created.current.set(e.key, target);
        }
        targets.set(e.key, target);
      }
      const mentions = [...review.mentions.filter((m) => picked(`mention:${m.entryId}`)).flatMap((m) => targets.get(m.entryId) ?? []), ...extractMentions(subject.body).flatMap((id) => targets.get(id) ?? [])];
      const newTargets = review.entries.filter((e) => picked(e.key)).flatMap((e) => targets.get(e.key) ?? []);
      const body = picked("organise")&&review.sections.length ? reviewDocument(review.sections) : subject.body;
      const patch: Partial<ReviewSubject> = {};
      if ((picked("organise")&&review.sections.length) || mentions.length || newTargets.length) patch.body = linkReviewNames(body, [...mentions, ...newTargets]);
      if (picked("summary")) patch.summary = review.summary;
      const facts = review.facts.filter((_, i) => picked(`fact:${i}`));
      if (facts.length) patch.properties = mergeReviewFacts(subject.properties, facts);
      for (const [i, r] of review.relationships.entries()) {
        if (!picked(`rel:${i}`)) continue;
        const source = targets.get(r.source)?.id; const target = targets.get(r.target)?.id;
        if (!source || !target) throw new Error("Select the new entries needed by this relationship.");
        await createRelationship({ project_id: projectId, source_id: source, target_id: target, rel_type: r.type });
      }
      await onApply(patch);
      await Promise.all([qc.invalidateQueries({ queryKey: qk.lore(projectId) }), qc.invalidateQueries({ queryKey: qk.rels(projectId) })]);
      toast.success("Selected lore suggestions saved"); setOpen(false);
    } catch (e) { setError(`Some changes may already be saved. ${(e as Error).message}`); }
    finally { setApplying(false); }
  }
  const name = (ref: string) => lore.find((e) => e.id === ref)?.name ?? review?.entries.find((e) => e.key === ref)?.name ?? subject.name;
  const missingDependency = review?.relationships.some((r, i) => picked(`rel:${i}`) && [r.source, r.target].some((ref) => ref.startsWith("new:") && !picked(ref)));
  return <>
    <SparkButton actions={["write"]} variant="spark" size="sm" onClick={showReview} disabled={busy || !subject.name.trim() || !(extractText(subject.body).trim() || subject.summary?.trim() || subject.properties.some((p) => p.value.trim()))}><SparkIcon className="mr-1.5 h-4 w-4" />Review with Spark</SparkButton>
    <Dialog open={open} onOpenChange={(value) => { if (!busy && !applying) setOpen(value); }}><DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle>Spark lore review</DialogTitle><DialogDescription>Select the changes to keep. Existing facts stay intact; new entries and links are saved only when approved.</DialogDescription></DialogHeader>
      {!review&&<div className="space-y-3 rounded border p-3"><label className="block text-sm">AI model<select aria-label="Lore review model" className="mt-1 w-full rounded border bg-background p-2" value={model} disabled={busy} onChange={e=>setModel(e.target.value as LoreReviewModel)}><option value="auto">Automatic (Lite: DeepSeek / Thinking: MiniMax)</option>{LORE_REVIEW_MODELS.map(m=><option key={m.id} value={m.id}>{m.label}{m.id==="moonshotai/kimi-k3.1-pro"?" · deep review, slower":""}</option>)}</select></label><label className="block text-sm">Review scope<select aria-label="Review scope" className="mt-1 w-full rounded border bg-background p-2" value={scope} disabled={busy} onChange={e=>setScope(e.target.value as "facts"|"full")}><option value="facts">Facts & connections (keep original writing)</option><option value="full">Full review including organised writing</option></select></label><label className="flex items-start gap-2 text-sm"><Checkbox checked={suggestMissing} disabled={busy} onCheckedChange={v=>setSuggestMissing(v===true)}/><span>Suggest values for applicable blank fields<small className="block text-muted-foreground">Inferred values are labeled as suggestions for approval.</small></span></label><p className="text-xs text-muted-foreground">Facts & connections reads the supplied lore without repeating the whole entry. Choose a different model or scope to retry a failed review. Existing facts and writing remain untouched unless approved.</p></div>}
      {busy && <div role="status" className="rounded border p-3 space-y-2 text-sm"><div className="flex justify-between gap-2"><span className="font-medium">Reviewing lore…</span><span className="tabular-nums">{Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,"0")}</span></div><div aria-hidden="true" className="h-1.5 overflow-hidden rounded bg-muted"><div className="h-full w-1/3 animate-pulse rounded bg-primary"/></div><p className="text-xs text-muted-foreground">{elapsed>=45?"The provider is still processing this request. Large questionnaires and deep reviews can take longer.":"Waiting for the model to finish its structured response."} This is elapsed time, not a completion estimate. Your original lore is unchanged.</p></div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {review && <fieldset disabled={applying} className="min-w-0 space-y-5">
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded border bg-background p-2"><Button type="button" size="sm" variant="outline" disabled={selected.length===reviewChoiceIds(review).length} onClick={()=>setSelected(reviewChoiceIds(review))}>Select all</Button><Button type="button" size="sm" variant="outline" disabled={!selected.length} onClick={()=>setSelected([])}>Deselect all</Button><span aria-live="polite" className="text-xs text-muted-foreground">{selected.length} / {reviewChoiceIds(review).length} selected</span></div>
        <section>{review.sections.length>0&&<><Choice picked={picked} toggle={toggle} id="organise" label="Use organised notes" /><div className="space-y-3 text-sm">{review.sections.map((s, i) => <div key={i}><h3 className="font-semibold">{s.heading}</h3><p className="whitespace-pre-wrap break-words text-muted-foreground">{s.text}</p></div>)}</div></>}<Choice picked={picked} toggle={toggle} id="summary" label="Use proposed summary" detail={review.summary} /></section>
        {!!review.facts.length && <section><h3 className="font-display text-xl">Fill entry fields ({review.facts.length})</h3><p className="text-xs text-muted-foreground">Approved values populate the corresponding questionnaire, appearance or details fields. Existing values remain unchanged.</p>{review.facts.map((f, i) => <Choice picked={picked} toggle={toggle} key={i} id={`fact:${i}`} label={`${f.key}: ${f.value}`} detail={f.evidence} />)}</section>}
        {!!review.mentions.length && <section><h3 className="font-display text-xl">Existing @links</h3>{review.mentions.map((m) => <Choice picked={picked} toggle={toggle} key={m.entryId} id={`mention:${m.entryId}`} label={`@${m.name}`} detail={m.evidence} />)}</section>}
        {!!review.entries.length && <section><h3 className="font-display text-xl">New lore entries</h3>{review.entries.map((e) => <Choice picked={picked} toggle={toggle} key={e.key} id={e.key} label={`${e.name} · ${e.type}`} detail={`${e.summary}\n${e.text}\nSource: ${e.evidence}`} />)}</section>}
        {!!review.relationships.length && <section><h3 className="font-display text-xl">Connections</h3>{review.relationships.map((r, i) => <Choice picked={picked} toggle={toggle} key={i} id={`rel:${i}`} label={`${name(r.source)} ${r.type.replaceAll("_", " ")} ${name(r.target)}`} detail={r.evidence} />)}</section>}
        {!!review.warnings.length && <section><h3 className="font-display text-xl">Needs attention</h3><ul className="mt-2 space-y-2 text-sm text-muted-foreground">{review.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></section>}
      </fieldset>}
      {missingDependency && <p className="text-sm text-destructive">Select the new entries needed by your chosen connections.</p>}
      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background pt-3"><Button variant="outline" disabled={busy || applying} onClick={() => setOpen(false)}>Cancel</Button>{!review&&<SparkButton actions={["write"]} variant="spark" disabled={busy||applying} onClick={()=>void analyse()}>{busy?"Reviewing…":error?"Retry review":"Start review"}</SparkButton>}{review && <Button disabled={applying || !selected.length || !!missingDependency} onClick={apply}>{applying ? "Saving…" : "Apply selected"}</Button>}</div>
    </DialogContent></Dialog>
  </>;
}