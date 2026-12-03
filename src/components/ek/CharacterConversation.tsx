import {useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQueryClient} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {SparkButton} from "./SparkButton";
import {speakWithCharacter} from "@/lib/ek/ai/character-conversation.functions";
import {CONVERSATION_MODES,conversationInput,type ConversationInput,type ConversationTurn} from "@/lib/ek/character-conversation";

export function CharacterConversation({projectId,entryId,name,onBeforeSend}:{projectId:string;entryId:string;name:string;onBeforeSend:()=>Promise<void>}) {
 const [mode,setMode]=useState<ConversationInput["mode"]>("conversation"),[year,setYear]=useState(""),[message,setMessage]=useState(""),[history,setHistory]=useState<ConversationTurn[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const running=useRef(false),send=useServerFn(speakWithCharacter),qc=useQueryClient();
 async function ask(){
  if(running.current)return;
  const parsed=conversationInput.safeParse({projectId,entryId,mode,year:year.trim()?Number(year):undefined,message,history:history.slice(-10)});
  if(!parsed.success){setError("Enter a message and a valid whole-number world year.");return;}
  running.current=true;setBusy(true);setError("");
  try{
   await onBeforeSend();
   const result=await send({data:parsed.data});
   if(!result.ok){setError(result.error);return;}
   setHistory(old=>[...old,{role:"user",text:parsed.data.message},{role:"assistant",text:result.reply}].slice(-40) as ConversationTurn[]);
   setMessage("");
  }catch{setError("Unable to complete the conversation. Check the connection and try again.");}
  finally{running.current=false;setBusy(false);void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}
 }
 return <div className="min-w-0 space-y-3">
 <p className="text-xs text-muted-foreground">Talk with {name||"this character"} using their personal knowledge and memories. Responses are experimental and never change canon. This session stays on this page; only the last five exchanges are sent with each reply.</p>
 <div className="grid gap-2 sm:grid-cols-2">
 <label className="block text-xs">Mode<select className="min-h-10 w-full rounded border bg-background p-2 text-sm" value={mode} disabled={busy||history.length>0} onChange={e=>setMode(e.target.value as ConversationInput["mode"])}>{CONVERSATION_MODES.map(m=><option key={m} value={m}>{m[0].toUpperCase()+m.slice(1)}</option>)}</select></label>
 <label className="block text-xs">World year<Input type="number" step={1} placeholder="Current character" value={year} disabled={busy||history.length>0} onChange={e=>setYear(e.target.value)}/></label></div>
 {year.trim()&&<p className="text-xs text-muted-foreground">Historical mode omits undated personality and knowledge. Unknown details may remain unknown.</p>}
 <div aria-live="polite" className="max-h-96 space-y-2 overflow-y-auto rounded border p-2">{history.length?history.map((turn,i)=><div key={i} className={"rounded p-3 break-words "+(turn.role==="user"?"bg-muted":"border bg-card")}><p className="text-xs font-medium text-muted-foreground">{turn.role==="user"?"You":name}</p><p className="whitespace-pre-wrap text-sm">{turn.text}</p></div>):<p className="p-2 text-sm text-muted-foreground">Try asking about their hopes, fears or a memory.</p>}{busy&&<p role="status" className="p-2 text-xs">Waiting for a reply…</p>}</div>
 <Textarea aria-label="Message to character" rows={3} maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)} disabled={busy} placeholder="What would you like to ask?"/>
 <div className="flex flex-wrap items-center gap-2"><SparkButton type="button" actions={["write"]} disabled={busy||!message.trim()} onClick={ask}>Send message</SparkButton><Button type="button" variant="ghost" disabled={busy||!history.length} onClick={()=>{if(window.confirm("Clear this experimental conversation?")){setHistory([]);setError("");}}}>New conversation</Button></div>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </div>;
}
