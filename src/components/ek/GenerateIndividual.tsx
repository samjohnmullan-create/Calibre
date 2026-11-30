import {useState} from "react";
import type {Property} from "@/lib/ek/api";
import {proposeIndividual,applyIndividual,type IndividualProposal} from "@/lib/ek/generate-individual";
import {inheritedSpeciesFacts,type VisualLoreEntry} from "@/lib/ek/visual-lore";
import {Button} from "@/components/ui/button";
import {Shuffle} from "lucide-react";

export function GenerateIndividual({properties,species,onChange}:{properties:Property[];species:VisualLoreEntry;onChange:(p:Property[])=>void}){
 const [reroll,setReroll]=useState(false);
 const [preview,setPreview]=useState<{basis:string;items:IndividualProposal[]}|null>(null);
 const [error,setError]=useState("");
 const basis=JSON.stringify([properties,species.name,species.properties,reroll]);
 const stale=!!preview&&preview.basis!==basis;
 const items=stale?[]:preview?.items??[];
 const inherited=items.length?inheritedSpeciesFacts(applyIndividual(properties,items),species):[];
 function generate(){setError("");try{setPreview({basis,items:proposeIndividual(properties,species,reroll)});}catch(e){setError(e instanceof Error?e.message:"Could not generate individual.");setPreview(null);}}
 return <details className="rounded-lg border p-3 space-y-2"><summary className="cursor-pointer text-sm font-medium">Generate individual · Free</summary>
 <p className="text-xs text-muted-foreground">Roll permitted choices and measurements for this species and race. Fixed and conditional traits remain inherited. No AI request is made.</p>
 <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={reroll} onChange={e=>{setReroll(e.target.checked);setPreview(null);}}/> Include existing variable traits in reroll</label>
 <Button type="button" variant="outline" size="sm" onClick={generate}><Shuffle className="mr-1 h-4 w-4"/>{preview?"Roll another candidate":"Generate candidate"}</Button>
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 {stale&&<p className="text-xs text-muted-foreground">The profile changed. Roll a fresh candidate before applying.</p>}
 {preview&&!stale&&!items.length&&<p className="text-xs text-muted-foreground">No eligible changes. Add variable or range rules to the species, or enable reroll for existing choices.</p>}
 {!!items.length&&<div className="rounded border p-2 space-y-2"><p className="text-xs font-medium">Proposed individual traits ({items.length})</p><dl className="space-y-1">{items.map(p=><div key={p.key} className="flex flex-wrap justify-between gap-1 text-xs"><dt>{p.key}</dt><dd>{p.previous&&<span className="line-through text-muted-foreground mr-1">{p.previous}</span>}{p.value}</dd></div>)}</dl>
 {!!inherited.length&&<details><summary className="cursor-pointer text-xs">Resolved inherited traits ({inherited.length})</summary><dl className="mt-1 space-y-1">{inherited.map((p,i)=><div key={i} className="flex justify-between gap-1 text-xs"><dt>{p.key}</dt><dd>{p.value}</dd></div>)}</dl></details>}
 <div className="flex gap-2"><Button type="button" size="sm" onClick={()=>{if(preview?.basis===basis){onChange(applyIndividual(properties,items));setPreview(null);}}}>Apply candidate</Button><Button type="button" size="sm" variant="ghost" onClick={()=>setPreview(null)}>Discard</Button></div></div>}
 </details>;
}
