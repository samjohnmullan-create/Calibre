import {useEffect,useState} from "react";
import {Link} from "@tanstack/react-router";
import type {PopulationGrounding} from "@/lib/ek/species-group-context";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {Checkbox} from "@/components/ui/checkbox";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {SparkButton} from "@/components/ek/SparkButton";
import {LORE_REVIEW_MODELS,type LoreReviewModel} from "@/lib/ek/lore-review";
import {applyGroupPlan,applyOpenPopulation,populationCandidates,populationRuleText,groupDraftBasis,type GroupPlan} from "@/lib/ek/species-group-draft";
import {suggestSpeciesGroups} from "@/lib/ek/ai/species-group-draft.functions";
import type {Property} from "@/lib/ek/api";
import {toast} from "sonner";

export function PopulationVariationPanel({properties,onChange,readOnly=false}:{properties:Property[];onChange:(p:Property[])=>void;readOnly?:boolean}){
 const targets=populationCandidates(properties),[selected,setSelected]=useState<string[]>([]),[error,setError]=useState("");
 const valid=selected.filter(k=>targets.some(t=>t.key===k));
 return <details className="rounded-lg border p-3 space-y-2"><summary className="cursor-pointer text-sm font-medium">Population appearance &amp; diversity{targets.length>0?" · "+targets.length+" inherited defaults":""}</summary>
 <p className="text-xs text-muted-foreground">Species describes a range of possible individuals. Shared anatomy remains fixed. Appearance can be open, a choice list or a range without an automatic default. Existing characters' authored traits are not changed.</p>
 {targets.length?<>
 <p className="text-xs">These recorded traits currently supply a default. Check only the ones that should vary.</p>
 {!readOnly&&<Button type="button" size="sm" variant="outline" onClick={()=>setSelected(valid.length===targets.length?[]:targets.map(t=>t.key))}>{valid.length===targets.length?"Clear selection":"Select all appearance defaults"}</Button>}
 <div className="max-h-80 overflow-y-auto space-y-2">{targets.map(t=><div className="rounded border p-2 text-xs" key={t.key}><label className="flex items-start gap-2">{!readOnly&&<Checkbox checked={valid.includes(t.key)} onCheckedChange={v=>setSelected(old=>v===true?[...old.filter(k=>k!==t.key),t.key]:old.filter(k=>k!==t.key))}/>}<span className="min-w-0 break-words"><strong>{t.key}</strong><span className="block text-muted-foreground">{t.value||t.before}</span><span className="block">Proposed: {populationRuleText(t.rule)}</span></span></label></div>)}</div>
 {!readOnly&&<Button type="button" size="sm" disabled={!valid.length} onClick={()=>{try{onChange(applyOpenPopulation(properties,valid));setSelected([]);setError("");toast.success("Selected population traits made variable");}catch(e){setError((e as Error).message);}}}>Make {valid.length} selected variable</Button>}
 </>:<p className="text-xs text-muted-foreground">No recorded appearance defaults to convert. Use each trait's variation settings to define choices or ranges.</p>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </details>;
}
type Review={plan:GroupPlan;grounding:PopulationGrounding;basis:string;updatedAt:string};
export function SpeciesGroupSpark({projectId,entryId,properties,beforeReview,onApply}:{projectId:string;entryId:string;properties:Property[];beforeReview:()=>Promise<void>;onApply:(properties:Property[],checked:{basis:string;updatedAt:string})=>Promise<void>}){
 const suggest=useServerFn(suggestSpeciesGroups);
 const [open,setOpen]=useState(false),[count,setCount]=useState(3),[kind,setKind]=useState<"mixed"|"race"|"subspecies"|"lineage">("mixed"),[brief,setBrief]=useState(""),[model,setModel]=useState<LoreReviewModel>("auto");
 const [result,setResult]=useState<Review|null>(null),[parents,setParents]=useState<string[]>([]),[groups,setGroups]=useState<string[]>([]),[running,setRunning]=useState(false),[applying,setApplying]=useState(false),[error,setError]=useState("");
 const [stale,setStale]=useState(false);
 useEffect(()=>{let active=true;if(result)void groupDraftBasis(properties).then(b=>{if(active)setStale(b!==result.basis);});return()=>{active=false;};},[properties,result]);
 const busy=running||applying,plan=result?.plan;
 const missing=plan?.groups.filter(g=>groups.includes(g.id)).flatMap(g=>g.traits.filter(t=>t.requiresParent&&!parents.includes(t.requiresParent)).map(t=>g.name+" · "+t.key))??[];
 function toggle(id:string,list:string[],set:(v:string[])=>void){set(list.includes(id)?list.filter(x=>x!==id):[...list,id]);}
 async function generate(){
  if(busy)return;setRunning(true);setError("");setResult(null);setStale(false);
  try{
   await beforeReview();
   const basis=await groupDraftBasis(properties);
   const r=await suggest({data:{projectId,entryId,count,kind,brief,model,basis}});
   if(!r.ok)throw Error(r.error);
   setResult(r);setGroups(r.plan.groups.map(g=>g.id));setParents([]);
  }catch(e){setError(e instanceof Error?e.message:"Group suggestions failed.");}finally{setRunning(false);}
 }
 async function apply(){
  if(!result||stale||missing.length||busy)return;
  setApplying(true);setError("");
  try{
   if(await groupDraftBasis(properties)!==result.basis)throw Error("The species changed. Generate a fresh plan.");
   const next=applyGroupPlan(properties,result.plan,parents,groups,()=>crypto.randomUUID());
   await onApply(next,{basis:result.basis,updatedAt:result.updatedAt});
   toast.success("Selected groups and population variations saved");setResult(null);setOpen(false);
  }catch(e){setError(e instanceof Error?e.message:"Could not save groups.");}finally{setApplying(false);}
 }
 return <>
 <SparkButton actions={["write"]} type="button" variant="spark" onClick={()=>setOpen(true)}>Suggest races &amp; subspecies</SparkButton>
 <Dialog open={open} onOpenChange={v=>{if(!busy)setOpen(v);}}><DialogContent className="max-h-[91dvh] w-[calc(100%-1rem)] max-w-3xl overflow-y-auto p-3 sm:p-6">
  <DialogHeader><DialogTitle>Suggest populations with Spark</DialogTitle><DialogDescription>Discover populations that fit the species, regional lore, history and recorded members. Review source evidence, creative assumptions and permitted traits before saving.</DialogDescription></DialogHeader>
  <div className="grid gap-2 sm:grid-cols-2">
   <label className="text-sm">Group type<select className="mt-1 min-h-11 w-full rounded border bg-background p-2" value={kind} disabled={busy} onChange={e=>setKind(e.target.value as typeof kind)}><option value="mixed">Let Spark suggest</option><option value="race">Race / regional population</option><option value="subspecies">Subspecies</option><option value="lineage">Lineage</option></select></label>
   <label className="text-sm">Number of groups<select className="mt-1 min-h-11 w-full rounded border bg-background p-2" value={count} disabled={busy} onChange={e=>setCount(Number(e.target.value))}>{Array.from({length:8},(_,i)=>i+1).map(n=><option key={n}>{n}</option>)}</select></label>
   <label className="text-sm sm:col-span-2">Review model<select className="mt-1 min-h-11 w-full rounded border bg-background p-2" value={model} disabled={busy} onChange={e=>setModel(e.target.value as LoreReviewModel)}><option value="auto">Automatic</option>{LORE_REVIEW_MODELS.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
  </div>
  <label className="text-sm">Extra direction (optional)<Textarea rows={3} maxLength={8000} value={brief} disabled={busy} onChange={e=>setBrief(e.target.value)} placeholder="Regional adaptations, shared ancestry, migration, physical variation…"/></label>
  <SparkButton actions={["write"]} type="button" disabled={busy} onClick={()=>void generate()}>{running?"Reviewing species…":plan?"Generate another plan":"Suggest groups"}</SparkButton>
  {running&&<p role="status" className="text-xs text-muted-foreground">Reading species biology, written lore, recorded populations and members, and their related historical and geographical context. Keep this dialog open during this request.</p>}
  {stale&&<p role="alert" className="text-sm text-destructive">Species changed. Generate a fresh plan.</p>}
  {plan&&result&&<div className="space-y-3">
   <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Lore used · {result.grounding.sources.length} entries</summary><p className="mt-2 text-xs text-muted-foreground">{result.grounding.matched} related candidates matched; {result.grounding.omitted} not included. This is the supplied source snapshot, not a guarantee every detail was understood.</p>{result.grounding.notes.map((n,i)=><p key={i} className="mt-1 text-xs text-muted-foreground">{n}</p>)}<div className="mt-2 max-h-60 space-y-2 overflow-auto">{result.grounding.sources.map(s=><div key={s.id} className="rounded border p-2 text-xs break-words"><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:s.id}} className="font-medium text-primary underline">{s.name}</Link> · {s.type}<p className="text-muted-foreground">{s.reasons.join(" · ")}{s.partial?" · Partial source ("+s.omittedFacts+" omitted facts; prose may be omitted)":""}</p></div>)}</div></details>
   {!!plan.parentVariations.length&&<section className="rounded border p-3 space-y-2"><h3 className="font-medium">Optional parent variation changes</h3><p className="text-xs text-muted-foreground">These preserve the parent description and remove a single inherited appearance default or enable an undefined variable trait. They affect unoverridden inherited appearances; no existing authored character values are changed.</p><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>setParents(parents.length===plan.parentVariations.length?[]:plan.parentVariations.map(p=>p.key))}>{parents.length===plan.parentVariations.length?"Clear parent selections":"Select all parent changes"}</Button>{plan.parentVariations.map(p=><label className="flex items-start gap-2 border-t pt-2 text-xs" key={p.key}><Checkbox checked={parents.includes(p.key)} disabled={busy} onCheckedChange={()=>toggle(p.key,parents,setParents)}/><span className="min-w-0 break-words"><strong>{p.key}</strong><span className="block text-muted-foreground">Current: {p.before}</span><span className="block">Proposed: {populationRuleText(p.rule)}</span><span className="block text-muted-foreground">{p.reason}</span></span></label>)}</section>}
   <section className="space-y-2"><div className="flex flex-wrap items-center gap-2"><h3 className="font-medium">Suggested groups</h3><Button variant="outline" size="sm" type="button" disabled={busy} onClick={()=>setGroups(groups.length===plan.groups.length?[]:plan.groups.map(g=>g.id))}>{groups.length===plan.groups.length?"Deselect all":"Select all"}</Button></div>{plan.groups.map(g=>{const grounding=result.grounding.groups.find(x=>x.id===g.id);return <article key={g.id} className="space-y-2 rounded-lg border p-3"><label className="flex items-start gap-2"><Checkbox checked={groups.includes(g.id)} disabled={busy} onCheckedChange={()=>toggle(g.id,groups,setGroups)}/><span className="min-w-0 break-words"><strong>{g.name}</strong><span className="ml-2 text-xs text-muted-foreground">{g.kind}</span></span></label><p className="text-sm whitespace-pre-wrap break-words">{g.description}</p>
    {grounding&&<div className="space-y-2 rounded-md border bg-muted/20 p-2 text-xs break-words"><p className="font-medium">Why this population fits</p><p>{grounding.rationale||"No rationale supplied."}</p>
     {grounding.evidence.length?<div className="space-y-2"><p className="font-medium">Verified source quotations</p>{grounding.evidence.map((e,i)=><div key={i} className="border-l-2 pl-2"><Link className="font-medium text-primary underline" to="/p/$projectId/lore/$entryId" params={{projectId,entryId:e.sourceId}}>{e.name}</Link><p className="italic">“{e.quote}”</p></div>)}<p className="text-muted-foreground">Quotations match saved source text; the suggested population is still a proposal.</p></div>:<p className="text-muted-foreground">No verified supporting quotation. Treat this as a speculative suggestion.</p>}
     {!!grounding.creativeAssumptions.length&&<div><p className="font-medium">New creative assumptions</p>{grounding.creativeAssumptions.map((a,i)=><p className="mt-1 text-muted-foreground" key={i}>{a}</p>)}</div>}
    </div>}
    <details open={g.traits.some(t=>t.requiresParent&&!parents.includes(t.requiresParent))||undefined}><summary className="cursor-pointer text-xs font-medium">{g.traits.length} proposed differences</summary><div className="mt-2 space-y-2">{g.traits.map(t=><div key={t.key} className="rounded border p-2 text-xs break-words"><strong>{t.key}</strong><p>{t.value}</p>{t.rule&&<p className="text-muted-foreground">{populationRuleText(t.rule)}</p>}<p className="text-muted-foreground">{t.reason}</p>{t.requiresParent&&!parents.includes(t.requiresParent)&&<p className="text-destructive">Requires the parent variation above.</p>}</div>)}</div></details></article>})}</section>
   {!!plan.assumptions.length&&<details><summary className="text-sm cursor-pointer">Creative assumptions</summary>{plan.assumptions.map((a,i)=><p key={i} className="text-xs mt-1">{a}</p>)}</details>}
   {!!plan.warnings.length&&<details><summary className="text-sm cursor-pointer">Skipped or protected differences ({plan.warnings.length})</summary>{plan.warnings.map((a,i)=><p key={i} className="text-xs mt-1">{a}</p>)}</details>}
   {!!missing.length&&<p className="text-xs text-destructive">Approve the required parent variations or deselect those groups: {missing.join(", ")}.</p>}
   <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t bg-background py-2"><span className="mr-auto text-xs">{groups.length} groups · {parents.length} parent changes</span><Button type="button" disabled={busy||stale||!!missing.length||!groups.length&&!parents.length} onClick={()=>void apply()}>{applying?"Saving…":"Apply selected"}</Button></div>
  </div>}
  {error&&<p role="alert" className="text-sm text-destructive break-words">{error}</p>}
 </DialogContent></Dialog>
 </>;
}
