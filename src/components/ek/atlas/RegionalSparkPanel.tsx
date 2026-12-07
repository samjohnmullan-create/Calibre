import {useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQueryClient} from "@tanstack/react-query";
import {SparkButton} from "@/components/ek/SparkButton";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {qk,type Feature,type MapRow} from "@/lib/ek/api";
import {suggestRegionalLore,saveRegionalLoreDraft} from "@/lib/ek/ai/regional-spark.functions";
import {REGIONAL_FOCUS,type RegionalDraft,type RegionStamp} from "@/lib/ek/regional-spark";
import {typeDef} from "@/lib/ek/lore-types";
import {RegionalSettlementPlacement} from "./RegionalSettlementPlacement";

type Focus=typeof REGIONAL_FOCUS[number];
type Item={id:string;draft:RegionalDraft;saved?:boolean;attempted?:boolean;error?:string};
export function RegionalSparkPanel({map,feature,year}:{map:MapRow;feature:Feature;year:number|null}){
 const ask=useServerFn(suggestRegionalLore),save=useServerFn(saveRegionalLoreDraft),qc=useQueryClient();
 const [open,setOpen]=useState(false),[focus,setFocus]=useState<Focus>("balanced"),[brief,setBrief]=useState(""),[busy,setBusy]=useState(false);
 const [items,setItems]=useState<Item[]>([]),[stamp,setStamp]=useState<RegionStamp|null>(null),[note,setNote]=useState(""),[error,setError]=useState("");
 const scope={mapId:map.id,featureId:feature.id,year};
 const linked=stamp?.linkedId??feature.lore_entry_id;
 async function generate(){
  if(busy)return;setBusy(true);setError("");setItems([]);setStamp(null);setNote("");
  try{
   const r=await ask({data:{...scope,focus,brief}});
   if(!r.ok){setError(r.error);return;}
   setStamp(r.stamp);setNote(r.physicalNote+" "+r.sourceCount+" lore entries in context.");
   const drafts=[...(!r.stamp.linkedId?[r.result.region]:[]),...r.result.ideas];
   setItems(drafts.map(draft=>({id:crypto.randomUUID(),draft})));
  }catch(e){setError(e instanceof Error?e.message:"Regional Spark failed.");}
  finally{setBusy(false);}
 }
 const change=(id:string,patch:Partial<RegionalDraft>)=>setItems(old=>old.map(i=>i.id===id?{...i,draft:{...i.draft,...patch},error:undefined}:i));
 async function accept(item:Item){
  if(!stamp||busy||item.saved)return;
  setBusy(true);
  setItems(old=>old.map(i=>i.id===item.id?{...i,attempted:true,error:undefined}:i));
  try{
   const r=await save({data:{...scope,stamp,draft:item.draft,draftId:item.id}});
   if(!r.ok){setItems(old=>old.map(i=>i.id===item.id?{...i,error:r.error,attempted:r.retrySame}:i));return;}
   setStamp(r.stamp);setItems(old=>old.map(i=>i.id===item.id?{...i,saved:true}:i));
  }catch(e){setItems(old=>old.map(i=>i.id===item.id?{...i,error:e instanceof Error?e.message:"Save failed; retry this item."}:i));}
  finally{
   setBusy(false);void qc.invalidateQueries({queryKey:qk.features(map.id)});void qc.invalidateQueries({queryKey:qk.lore(map.project_id)});void qc.invalidateQueries({queryKey:qk.rels(map.project_id)});
  }
 }
 return <section className="mb-3 space-y-3 rounded-lg border border-primary/30 p-3">
  <Button type="button" size="sm" variant="outline" className="min-h-10 w-full" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>Regional Spark</Button>
  {open&&<><p className="text-xs text-muted-foreground">Develop this region from its saved geography and connected lore. Every accepted entry is a draft, not established canon.</p>
   <label className="block text-xs font-medium">Focus<select className="mt-1 min-h-10 w-full rounded border bg-background px-2" value={focus} disabled={busy} onChange={e=>setFocus(e.target.value as Focus)}>{REGIONAL_FOCUS.map(f=><option key={f} value={f}>{f[0].toUpperCase()+f.slice(1)}</option>)}</select></label>
   <Textarea aria-label="Regional direction" rows={3} maxLength={1200} value={brief} disabled={busy} onChange={e=>setBrief(e.target.value)} placeholder="Optional direction, e.g. isolated river cultures and native medicinal plants"/>
   <SparkButton actions={["write"]} className="min-h-11 w-full" disabled={busy} onClick={()=>void generate()}>{busy&&!items.length?"Studying region…":items.length?"Generate new ideas":"Develop region"}</SparkButton>
   {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
   {note&&<p className="text-xs text-muted-foreground">{note}</p>}
   {stamp&&!items.length&&!busy&&<p className="text-xs">No new, distinct draft ideas were returned.</p>}
   {items.map(item=><div key={item.id} className="space-y-2 rounded border p-2">
    <p className="text-xs font-medium">{typeDef(item.draft.type).label}{item.saved?" · Saved as draft":""}</p>
    <Input aria-label="Draft name" value={item.draft.name} disabled={busy||item.saved||item.attempted} onChange={e=>change(item.id,{name:e.target.value})} maxLength={100}/>
    <Textarea aria-label="Draft summary" rows={4} value={item.draft.summary} disabled={busy||item.saved||item.attempted} onChange={e=>change(item.id,{summary:e.target.value})} maxLength={1500}/>
    {item.draft.properties.length>0&&<details><summary className="text-xs">Proposed fields</summary>{item.draft.properties.map((p,i)=><label key={p.key} className="mt-2 block text-xs">{p.key}<Textarea rows={2} value={p.value} maxLength={600} disabled={busy||item.saved||item.attempted} onChange={e=>change(item.id,{properties:item.draft.properties.map((v,j)=>j===i?{...v,value:e.target.value}:v)})}/></label>)}</details>}
    <p className="text-xs text-muted-foreground">{item.draft.reason}</p>
    {item.saved&&item.draft.type==="settlement"&&stamp&&<RegionalSettlementPlacement map={map} feature={feature} year={year} entryId={item.id} stamp={stamp}/>}
    {item.error&&<p role="alert" className="text-xs text-destructive">{item.error}</p>}
    {!item.saved&&<Button type="button" size="sm" variant="secondary" className="min-h-10 w-full" disabled={busy||!item.draft.name.trim()||!item.draft.summary.trim()||(item.draft.type!=="region"&&!linked)} onClick={()=>void accept(item)}>{item.attempted?"Retry save":item.draft.type==="region"?"Create & link region draft":"Save related draft"}</Button>}
   </div>)}
   {items.some(i=>i.draft.type!=="region"&&!i.saved)&&!linked&&<p className="text-xs text-muted-foreground">Accept the region draft first, or link existing region lore and regenerate the review.</p>}
  </>}
 </section>;
}
