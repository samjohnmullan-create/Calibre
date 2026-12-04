import {Link} from "@tanstack/react-router";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {linkedChoiceKey,linkedFactYears,type LinkedFact} from "@/lib/ek/linked-lore-fields";

export function LinkedLoreFields({projectId,facts,readOnly,loading,error,onLink,onNote}:{
 projectId:string;facts:LinkedFact[];readOnly:boolean;loading:boolean;error:boolean;
 onLink:(choiceKey:string,targetTypes?:readonly string[])=>void;onNote:(key:string,value:string)=>void;
}){
 const shown=readOnly?facts.filter(f=>f.links.length||f.note.trim()):facts;
 return <div className="min-w-0 space-y-3">
  <p className="text-xs text-muted-foreground">Link existing lore once. Names and relationship dates are read live from the same connections used by the world graph. All recorded periods are shown.</p>
  {loading&&<p role="status" className="text-xs text-muted-foreground">Loading linked lore…</p>}
  {error&&<p role="alert" className="text-xs text-destructive">Linked lore could not be loaded. Existing notes have not been changed.</p>}
  {!shown.length&&!loading&&!error&&<p className="text-xs text-muted-foreground">No recorded linked facts.</p>}
  <div className="grid gap-3 lg:grid-cols-2">{shown.map(({field,note,links})=><section key={field.key} className="min-w-0 rounded-md border p-3 space-y-2">
   <h3 className="font-medium text-sm">{field.label}</h3>
   <p className="text-xs text-muted-foreground">{field.description}</p>
   {links.map(({entry,edge,label})=><div key={edge.id} className="rounded border p-2 text-sm"><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:entry.id}} className="break-words font-medium text-primary underline">{entry.name}</Link><p className="text-xs text-muted-foreground">{label}{linkedFactYears(edge)?" · "+linkedFactYears(edge):""}</p></div>)}
   {!links.length&&!loading&&!error&&<p className="text-xs text-muted-foreground">No link recorded.</p>}
   {!readOnly&&<div className="flex flex-wrap gap-1">{field.rules.map(rule=><Button key={linkedChoiceKey(rule)} type="button" variant="outline" size="sm" disabled={loading||error} onClick={()=>onLink(linkedChoiceKey(rule),rule.targetTypes)}>{rule.actionLabel??("Link: "+(rule.incoming?rule.type==="owns"?"owner":rule.type==="rules"?"ruler":rule.type==="controls"?"controller":rule.type==="claims"?"claimant":rule.type==="connects"?"route":rule.type:rule.type.replace(/_/g," ")))}</Button>)}</div>}
   {(note.trim()||(!readOnly&&field.note))&&<details className="rounded border p-2" open={readOnly?true:undefined}><summary className="cursor-pointer text-xs font-medium">{note.trim()?(links.length?"Saved supplementary / older note":"Saved unlinked note"):"Optional unlinked note"}</summary>
    <p className="mt-2 text-xs text-muted-foreground">Preserve details that are not captured by the relationship. Existing text is not automatically converted or overwritten.</p>
    {readOnly?<p className="mt-1 whitespace-pre-wrap break-words text-sm">{note}</p>:<Textarea aria-label={field.label+" note"} className="mt-2" rows={2} value={note} onChange={e=>onNote(field.key,e.target.value)}/>}
   </details>}
  </section>)}</div>
  {!readOnly&&<p className="text-xs"><a href="#connections" className="text-primary underline">Manage existing connections and active years</a></p>}
 </div>;
}
