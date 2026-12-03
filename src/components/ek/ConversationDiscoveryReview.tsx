import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {KNOWLEDGE_STATES,type CharacterKnowledge} from "@/lib/ek/character-knowledge";
import {MEMORY_KINDS,type CharacterMemory} from "@/lib/ek/character-memories";
import {discoverySchema,type ConversationDiscovery} from "@/lib/ek/conversation-discoveries";

export function ConversationDiscoveryReview({reply,onApprove,onCancel}:{reply:string;onApprove:(draft:ConversationDiscovery)=>void;onCancel:()=>void}){
 const [kind,setKind]=useState<ConversationDiscovery["kind"]>("memory");
 const [title,setTitle]=useState(""),[statement,setStatement]=useState(reply.slice(0,1600)),[year,setYear]=useState("");
 const [memoryKind,setMemoryKind]=useState<CharacterMemory["kind"]>("Personal memory"),[belief,setBelief]=useState<CharacterKnowledge["state"]>("Believes"),[source,setSource]=useState(""),[privateMemory,setPrivateMemory]=useState(true),[error,setError]=useState("");
 const limit=kind==="memory"?1600:1000;
 function approve(){
  try{
   const date=year.trim()?Number(year):undefined,id=crypto.randomUUID();
   const draft=discoverySchema.parse(kind==="memory"?{kind,record:{id,title,kind:memoryKind,year:date,account:statement,emotion:"",effect:"",private:privateMemory}}:{kind,record:{id,statement,state:belief,learnedYear:date,source}});
   onApprove(draft);
  }catch(e){setError(e instanceof Error?e.message:"Check the reviewed record.");}
 }
 return <section className="space-y-3 rounded border p-3 min-w-0" aria-label="Review conversation discovery">
 <h4 className="font-medium">Review a conversation discovery</h4>
 <p className="text-xs text-muted-foreground">AI dialogue is experimental. Rewrite this into a personal memory or belief before approving it. No world event or canon status is changed. The conversation year is not automatically the year of the event or discovery.</p>
 <details className="rounded border p-2 text-xs"><summary>Original reply</summary><p className="mt-2 whitespace-pre-wrap break-words">{reply}</p></details>
 <label className="block text-xs">Record type<select className="min-h-10 w-full rounded border bg-background p-2" value={kind} onChange={e=>{const next=e.target.value as ConversationDiscovery["kind"];setKind(next);setStatement(old=>old.slice(0,next==="memory"?1600:1000));setError("");}}><option value="memory">Personal memory</option><option value="knowledge">Knowledge or belief</option></select></label>
 {kind==="memory"?<>
 <label className="block text-xs">Memory title<Input value={title} maxLength={100} onChange={e=>setTitle(e.target.value)} placeholder="A name for this memory"/></label>
 <label className="block text-xs">Memory type<select className="w-full rounded border bg-background p-2" value={memoryKind} onChange={e=>setMemoryKind(e.target.value as CharacterMemory["kind"])}>{MEMORY_KINDS.map(k=><option key={k}>{k}</option>)}</select></label>
 </>:<label className="block text-xs">Knowledge state<select className="w-full rounded border bg-background p-2" value={belief} onChange={e=>setBelief(e.target.value as CharacterKnowledge["state"])}>{KNOWLEDGE_STATES.map(k=><option key={k}>{k}</option>)}</select></label>}
 <label className="block text-xs">Reviewed personal account<Textarea rows={4} maxLength={limit} value={statement} onChange={e=>setStatement(e.target.value)}/></label>
 <label className="block text-xs">{kind==="memory"?"Year experienced":"Year learned"}<Input type="number" step={1} value={year} onChange={e=>setYear(e.target.value)} placeholder="Unknown / undated"/></label>
 {kind==="knowledge"?<label className="block text-xs">In-world source<Input value={source} maxLength={400} onChange={e=>setSource(e.target.value)} placeholder="How did they learn this?"/></label>:<label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={privateMemory} onChange={e=>setPrivateMemory(e.target.checked)}/>Exclude this memory from Spark (not viewer privacy)</label>}
 <div className="flex flex-wrap gap-2"><Button type="button" disabled={!statement.trim()||(kind==="memory"&&!title.trim())} onClick={approve}>Approve and add to character</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button></div>
 {error&&<p role="alert" className="break-words text-xs text-destructive">{error}</p>}
 </section>;
}
