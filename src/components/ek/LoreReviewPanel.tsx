import { useReviewQueue } from "./ReviewQueue";
import { reviewSnapshot } from "@/lib/ek/review-queue";
import {readableReviewValue,speciesSectionReviewArea,type ReviewArea} from "@/lib/ek/review-extras";
import { SPECIES_QUESTIONNAIRE } from "@/lib/ek/species-questionnaire";
import { SparkButton } from "@/components/ek/SparkButton";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createEntry, createRelationship, qk, type LoreEntry } from "@/lib/ek/api";
import { linkReviewNames, mergeReviewFacts, reviewDocument, reviewChoiceIds, LORE_REVIEW_MODELS, type LoreReviewModel, type ReviewSubject } from "@/lib/ek/lore-review";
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

export function LoreReviewPanel({ launchRequest = 0, speciesReviewRequest, projectId, entryId, realmId, subject, lore, beforeReview, onApply }: { launchRequest?: number; speciesReviewRequest?: {sequence:number;area:ReviewArea;scope:"facts"|"revise"}; projectId: string; entryId: string; realmId: string | null; subject: ReviewSubject; lore: LoreEntry[]; beforeReview?:()=>Promise<void>; onApply: (patch: Partial<ReviewSubject>,checked?:{updatedAt:string;snapshot:string}) => Promise<void> }) {
  const qc = useQueryClient();
  const { start, clear, jobs } = useReviewQueue();
  const [submitting, setSubmitting] = useState(false);
  const job=jobs.find(j=>j.projectId===projectId&&j.entryId===entryId);
  const busy=job?.status==="running"; const review=job?.review??null;
  const [open, setOpen] = useState(false); const [applying, setApplying] = useState(false);
  useEffect(() => { if (launchRequest > 0) setOpen(true); }, [launchRequest]);
  const [localError, setError] = useState<string | null>(null); const error=localError??job?.error??null;
  const [selected, setSelected] = useState<string[]>([]);
  const [model,setModel]=useState<LoreReviewModel>("auto");
  const [scope,setScope]=useState<"facts"|"full"|"revise">("revise");
  const [suggestMissing,setSuggestMissing]=useState(true);
  const [area,setArea]=useState<ReviewArea>("all");
  useEffect(()=>{if(speciesReviewRequest&&subject.type==="species"){setArea(speciesReviewRequest.area);setScope(speciesReviewRequest.scope);setSuggestMissing(true);setOpen(true);}},[speciesReviewRequest,subject.type]);
  const [elapsed,setElapsed]=useState(0);
  useEffect(()=>{if(!busy||!job)return;const tick=()=>setElapsed(Math.floor((Date.now()-job.startedAt)/1000));tick();const timer=window.setInterval(tick,1000);return ()=>window.clearInterval(timer);},[busy,job?.id]);
  const created = useRef(new Map<string, { id: string; name: string }>());
  useEffect(()=>{setSelected([]);created.current.clear();setError(null);},[job?.id]);
  function showReview(){setError(null);setOpen(true);}
  async function analyse() {
    setError(null);
    setSelected([]);
    setElapsed(0);
    setSubmitting(true);
    try {
      await beforeReview?.();
      const snapshot = await reviewSnapshot(subject);
      const result = await start({ data: {
        projectId, entryId, name: subject.name, type: subject.type, summary: subject.summary ?? "",
        text:"", properties:[], model, scope:area==="all"?scope:scope==="full"?"facts":scope, suggestMissing, snapshot,reviewAll:true,reviewArea:area,
      } });
      if (!result.ok) setError(result.error);
    } catch(e) {
      setError(e instanceof Error?e.message:"Spark could not confirm the review. Check the tray before retrying.");
    } finally {
      setSubmitting(false);
    }
  }
  async function discard(id: string) {
    try { await clear(id); }
    catch { setError("Could not discard the Spark review."); }
  }
  const picked = (key: string) => selected.includes(key);
  const toggle = (key: string, on: boolean) => setSelected((keys) => on ? [...keys.filter((k) => k !== key), key] : keys.filter((k) => k !== key));
  async function apply() {
    if (!review||!job) return;
    setApplying(true); setError(null);
    try {
      if (job.snapshot !== await reviewSnapshot(subject)) {
        setError("This entry changed after review. Start a new review before applying.");
        return;
      }
      const checkedChanges=(review.changes??[]).filter((_,i)=>picked("change:"+i));
      let validated:{properties:ReviewSubject["properties"];tags:string[];updatedAt:string}|undefined;
      if(review.contextSnapshot){
        const {validateReviewedChanges}=await import("@/lib/ek/ai/lore-review.functions");
        const result=await validateReviewedChanges({data:{projectId,entryId,jobId:job.id,selected:checkedChanges.map(c=>c.id)}});
        if(!result.ok)throw Error(result.error);
        validated=result;
      }else if(checkedChanges.length)throw Error("The original specialist review must be regenerated.");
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
      if(validated&&checkedChanges.length){if(checkedChanges.some(c=>!c.id.startsWith("tag:")))patch.properties=validated.properties;if(checkedChanges.some(c=>c.id.startsWith("tag:")))patch.tags=validated.tags;}
      else if (facts.length) patch.properties = mergeReviewFacts(subject.properties, facts);
      for (const [i, r] of review.relationships.entries()) {
        if (!picked(`rel:${i}`)) continue;
        const source = targets.get(r.source)?.id; const target = targets.get(r.target)?.id;
        if (!source || !target) throw new Error("Select the new entries needed by this relationship.");
        await createRelationship({ project_id: projectId, source_id: source, target_id: target, rel_type: r.type });
      }
      await onApply(patch,validated?{updatedAt:validated.updatedAt,snapshot:job.snapshot}:undefined);
      await Promise.all([qc.invalidateQueries({ queryKey: qk.lore(projectId) }), qc.invalidateQueries({ queryKey: qk.rels(projectId) })]);
      toast.success("Selected lore suggestions saved");
      setOpen(false);
      await clear(job.id).catch(() => toast.error("The saved review could not be removed from the tray."));
    } catch (e) { setError(`Some changes may already be saved. ${(e as Error).message}`); }
    finally { setApplying(false); }
  }
  const name = (ref: string) => lore.find((e) => e.id === ref)?.name ?? review?.entries.find((e) => e.key === ref)?.name ?? subject.name;
  const missingDependency = review?.relationships.some((r, i) => picked(`rel:${i}`) && [r.source, r.target].some((ref) => ref.startsWith("new:") && !picked(ref)));
  return <>
    {job?<Button variant="outline" size="sm" onClick={showReview}><SparkIcon className="mr-1.5 h-4 w-4"/>{busy?"Review running":review?"Review ready":"Review failed"}</Button>:<SparkButton actions={["write"]} variant="spark" size="sm" onClick={showReview} disabled={ !subject.name.trim() || !(extractText(subject.body).trim() || subject.summary?.trim() || subject.properties.some((p) => p.value.trim()))}><SparkIcon className="mr-1.5 h-4 w-4" />Review with Spark</SparkButton>}
    <Dialog open={open} onOpenChange={(value) => { if (!applying) setOpen(value); }}><DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle>Spark lore review</DialogTitle><DialogDescription>Check proposed additions and corrections, then Apply selected. Spark will write approved values into their original specialist fields; unchecked changes are untouched.</DialogDescription></DialogHeader>
      {!review&&!busy&&<div className="space-y-3 rounded border p-3"><label className="block text-sm">AI model<select aria-label="Lore review model" className="mt-1 w-full rounded border bg-background p-2" value={model} disabled={busy} onChange={e=>setModel(e.target.value as LoreReviewModel)}><option value="auto">Automatic (Lite: DeepSeek / Thinking: MiniMax)</option>{LORE_REVIEW_MODELS.map(m=><option key={m.id} value={m.id}>{m.label}{m.id==="moonshotai/kimi-k3.1-pro"?" · deep review, slower":""}</option>)}</select></label><label className="block text-sm">Review area<select aria-label="Review area" className="mt-1 w-full rounded border bg-background p-2" value={area} disabled={busy} onChange={e=>{const next=e.target.value as ReviewArea;setArea(next);if(next!=="all"&&scope==="full")setScope("facts");}}><option value="all">All applicable areas</option><option value="details">Details / Blueprint only</option><option value="tags">Tags only</option><option value="custom">Your own fields only</option>{subject.type==="species"&&<><option value="inheritance">Species inheritance only</option><option value="species-biology">Species biology</option><option value="species-deep-dive">Species deep dive</option><option value="species-lineages">Existing races &amp; subspecies</option><option value="species-body-plan">Body plan</option>{SPECIES_QUESTIONNAIRE.map(s=><option key={s.id} value={speciesSectionReviewArea(s.id)}>{s.title}</option>)}</>}</select></label><label className="block text-sm">Review scope<select aria-label="Review scope" className="mt-1 w-full rounded border bg-background p-2" value={scope} disabled={busy} onChange={e=>setScope(e.target.value as "facts"|"full"|"revise")}><option value="revise">Review & correct all applicable fields</option><option value="facts">Fill blanks & connections (keep existing facts)</option>{area==="all"&&<option value="full">Fill blanks and organise writing</option>}</select></label><label className="flex items-start gap-2 text-sm"><Checkbox checked={suggestMissing} disabled={busy} onCheckedChange={v=>setSuggestMissing(v===true)}/><span>Suggest values for applicable blank fields<small className="block text-muted-foreground">Inferred values are labeled as suggestions for approval.</small></span></label><p className="text-xs text-muted-foreground">Reads saved specialist sections, Details, custom fields, tags, species and lineage inheritance, related lore, calendars and connections. Choose a focused area for a second pass without rewriting other sections. Corrections require source evidence. Protected fields, private/excluded records and actual media may need a specialist editor. No changes are saved until approved.</p></div>}
      {busy && <div role="status" className="rounded border p-3 space-y-2 text-sm"><div className="flex justify-between gap-2"><span className="font-medium">Reviewing lore…</span><span className="tabular-nums">{Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,"0")}</span></div><div aria-hidden="true" className="h-1.5 overflow-hidden rounded bg-muted"><div className="h-full w-1/3 animate-pulse rounded bg-primary"/></div><p className="text-xs text-muted-foreground">{elapsed>=45?"The provider is still processing this request. Large questionnaires and deep reviews can take longer.":"Waiting for the model to finish its structured response."} You can leave this page or close the tab. Find the result in the Spark review tray when you return.</p></div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {review && <fieldset disabled={applying} className="min-w-0 space-y-5">
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded border bg-background p-2"><Button type="button" size="sm" variant="outline" disabled={selected.length===reviewChoiceIds(review).length} onClick={()=>setSelected(reviewChoiceIds(review))}>Select all</Button><Button type="button" size="sm" variant="outline" disabled={!selected.length} onClick={()=>setSelected([])}>Deselect all</Button><span aria-live="polite" className="text-xs text-muted-foreground">{selected.length} / {reviewChoiceIds(review).length} selected</span></div>
        <section>{review.sections.length>0&&<><Choice picked={picked} toggle={toggle} id="organise" label="Use organised notes" /><div className="space-y-3 text-sm">{review.sections.map((s, i) => <div key={i}><h3 className="font-semibold">{s.heading}</h3><p className="whitespace-pre-wrap break-words text-muted-foreground">{s.text}</p></div>)}</div></>}{review.summary.trim()&&<Choice picked={picked} toggle={toggle} id="summary" label="Use proposed summary" detail={review.summary} />}</section>
        {review.coverage&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Review coverage · {review.coverage.considered} ordinary eligible fields supplied</summary><p className="mt-2 text-xs text-muted-foreground">{(review.changes??[]).length} actionable proposals; {review.coverage.unresolved} ordinary eligible fields had no accepted change. No suggestion does not mean verified correct.</p><div className="mt-2 grid grid-cols-2 gap-2">{review.coverage.areas.map(a=><div key={a.name} className="rounded border p-2 text-xs break-words">{a.name}<span className="ml-1 text-muted-foreground">{a.targets}</span></div>)}</div>{review.coverage.notes.map((n,i)=><p key={i} className="mt-2 text-xs text-muted-foreground">{n}</p>)}</details>}
        {!!review.changes?.length&&<section className="space-y-2"><h3 className="font-display text-xl">Specialist changes ({review.changes.length})</h3><p className="text-xs text-muted-foreground">Current and proposed values are shown separately. Review all changes before approving, especially shared species traits.</p>{[...new Set(review.changes.map(c=>c.area))].map(area=>{const items=review.changes!.map((c,i)=>({c,i})).filter(x=>x.c.area===area),ids=items.map(x=>"change:"+x.i);return <details key={area} className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium break-words">{area} · {items.filter(x=>picked("change:"+x.i)).length}/{items.length} selected</summary><div className="mt-2 flex gap-2"><Button size="sm" variant="outline" type="button" onClick={()=>setSelected(old=>[...new Set([...old,...ids])])}>Select section</Button><Button size="sm" variant="ghost" type="button" onClick={()=>setSelected(old=>old.filter(id=>!ids.includes(id)))}>Clear section</Button></div>{items.map(({c,i})=><div key={c.id} className="border-b last:border-0"><Choice picked={picked} toggle={toggle} id={"change:"+i} label={c.label} detail={c.evidence}/><div className="grid gap-2 pb-3 text-xs sm:grid-cols-2"><div className="rounded border p-2"><p className="font-medium text-muted-foreground">Current</p><p className="mt-1 whitespace-pre-wrap break-words">{readableReviewValue(c,c.before)||"Blank"}</p></div><div className="rounded border p-2"><p className="font-medium text-primary">Proposed</p><p className="mt-1 whitespace-pre-wrap break-words">{readableReviewValue(c,c.value)}</p></div></div></div>)}</details>})}</section>}
        {!!review.facts.length && <section><h3 className="font-display text-xl">Fill entry fields ({review.facts.length})</h3><p className="text-xs text-muted-foreground">Approved values populate the corresponding questionnaire, appearance or details fields. Existing values remain unchanged.</p>{review.facts.map((f, i) => <Choice picked={picked} toggle={toggle} key={i} id={`fact:${i}`} label={`${f.key}: ${f.value}`} detail={f.evidence} />)}</section>}
        {!!review.mentions.length && <section><h3 className="font-display text-xl">Existing @links</h3>{review.mentions.map((m) => <Choice picked={picked} toggle={toggle} key={m.entryId} id={`mention:${m.entryId}`} label={`@${m.name}`} detail={m.evidence} />)}</section>}
        {!!review.entries.length && <section><h3 className="font-display text-xl">New lore entries</h3>{review.entries.map((e) => <Choice picked={picked} toggle={toggle} key={e.key} id={e.key} label={`${e.name} · ${e.type}`} detail={`${e.summary}\n${e.text}\nSource: ${e.evidence}`} />)}</section>}
        {!!review.relationships.length && <section><h3 className="font-display text-xl">Connections</h3>{review.relationships.map((r, i) => <Choice picked={picked} toggle={toggle} key={i} id={`rel:${i}`} label={`${name(r.source)} ${r.type.replaceAll("_", " ")} ${name(r.target)}`} detail={r.evidence} />)}</section>}
        {!!review.warnings.length && <section><h3 className="font-display text-xl">Needs attention</h3><ul className="mt-2 space-y-2 text-sm text-muted-foreground">{review.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></section>}
      </fieldset>}
      {missingDependency && <p className="text-sm text-destructive">Select the new entries needed by your chosen connections.</p>}
      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-background pt-3"><Button variant="outline" disabled={applying} onClick={() => setOpen(false)}>{busy?"Continue in background":"Close"}</Button>{!review&&!busy&&<SparkButton actions={["write"]} variant="spark" disabled={busy||applying||submitting} onClick={()=>void analyse()}>{submitting?"Starting…":error?"Retry review":"Start review"}</SparkButton>}{review&&job&&<Button variant="ghost" disabled={applying} onClick={()=>{if(window.confirm("Discard this review and start a new one?"))void discard(job.id);}}>New review</Button>}{review && <Button disabled={applying || !selected.length || !!missingDependency} onClick={apply}>{applying ? "Saving…" : "Apply selected"}</Button>}</div>
    </DialogContent></Dialog>
  </>;
}