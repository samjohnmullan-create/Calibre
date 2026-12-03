import {useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQueryClient} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {SpokenReply} from "./SpokenReply";
import {readVoiceProfile} from "@/lib/ek/character-voice";
import {ConversationDiscoveryReview} from "./ConversationDiscoveryReview";
import type {ConversationDiscovery} from "@/lib/ek/conversation-discoveries";
import {SparkButton} from "./SparkButton";
import {speakWithCharacter} from "@/lib/ek/ai/character-conversation.functions";
import {CONVERSATION_MODES,INTERVIEW_PROMPTS,conversationArchive,loadConversationArchive,conversationInput,type ConversationInput,type ConversationTurn} from "@/lib/ek/character-conversation";

export function CharacterConversation({projectId,entryId,name,properties,onBeforeSend,onApproveDiscovery}:{projectId:string;entryId:string;name:string;properties:unknown;onBeforeSend:()=>Promise<void>;onApproveDiscovery:(draft:ConversationDiscovery)=>void}) {
 const [mode,setMode]=useState<ConversationInput["mode"]>("conversation"),[year,setYear]=useState(""),[message,setMessage]=useState(""),[history,setHistory]=useState<ConversationTurn[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [review,setReview]=useState<{reply:string;index:number}|null>(null),[notice,setNotice]=useState("");
 const voice=readVoiceProfile(properties);
 const fileRef=useRef<HTMLInputElement>(null);
 const running=useRef(false),send=useServerFn(speakWithCharacter),qc=useQueryClient();
 function saveTranscript(){
  const result=conversationArchive.safeParse({version:1,projectId,entryId,mode,year:year.trim()?Number(year):undefined,history});
  if(!result.success){setError("No valid conversation to export.");return;}
  const url=URL.createObjectURL(new Blob([JSON.stringify(result.data,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="character-conversation-"+entryId+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function restoreTranscript(file:File){
  if(running.current)return;
  if(history.length&&!window.confirm("Replace this session with the saved conversation?"))return;
  try{
   if(file.size>600000)throw new Error("Conversation file is too large.");
   const saved=loadConversationArchive(await file.text(),projectId,entryId);
   if(running.current)return;
   setReview(null);setNotice("");setMode(saved.mode);setYear(saved.year===undefined?"":String(saved.year));setHistory(saved.history);setMessage("");setError("");
  }catch(e){setError(e instanceof Error?e.message:"Cannot read conversation.");}
 }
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
 <p className="text-xs text-muted-foreground">Talk with {name||"this character"} using their personal knowledge and memories. Responses are experimental and never change canon. This session stays on this page unless you export it. Only the last five exchanges are sent with each reply.</p>
 {!voice&&<p className="text-xs text-muted-foreground">Save a character voice in Voice Forge (Profile tab) to enable spoken replies.</p>}
 <div className="grid gap-2 sm:grid-cols-2">
 <label className="block text-xs">Mode<select className="min-h-10 w-full rounded border bg-background p-2 text-sm" value={mode} disabled={busy||history.length>0} onChange={e=>setMode(e.target.value as ConversationInput["mode"])}>{CONVERSATION_MODES.map(m=><option key={m} value={m}>{m[0].toUpperCase()+m.slice(1)}</option>)}</select></label>
 <label className="block text-xs">World year<Input type="number" step={1} placeholder="Current character" value={year} disabled={busy||history.length>0} onChange={e=>setYear(e.target.value)}/></label></div>
 {year.trim()&&<p className="text-xs text-muted-foreground">Historical mode omits undated personality and knowledge. Unknown details may remain unknown.</p>}
 <div aria-live="polite" className="max-h-96 space-y-2 overflow-y-auto rounded border p-2">{history.length?history.map((turn,i)=><div key={i} className={"rounded p-3 break-words "+(turn.role==="user"?"bg-muted":"border bg-card")}><p className="text-xs font-medium text-muted-foreground">{turn.role==="user"?"You":name}</p><p className="whitespace-pre-wrap text-sm">{turn.text}</p>{turn.role==="assistant"&&<><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={()=>{setReview({reply:turn.text,index:i});setNotice("");}}>Review as memory or belief</Button>{voice&&<SpokenReply key={i+":"+turn.text+":"+JSON.stringify(voice)} projectId={projectId} entryId={entryId} text={turn.text} profile={voice} onBeforeSend={onBeforeSend}/>}</>}</div>):<p className="p-2 text-sm text-muted-foreground">Try asking about their hopes, fears or a memory.</p>}{busy&&<p role="status" className="p-2 text-xs">Waiting for a reply…</p>}</div>
 {review&&<ConversationDiscoveryReview key={review.index+":"+review.reply} reply={review.reply} onCancel={()=>setReview(null)} onApprove={draft=>{onApproveDiscovery(draft);setReview(null);setNotice("Added to the character editor. Check the page save status.");}}/>}
 {notice&&<p role="status" className="text-xs text-muted-foreground">{notice}</p>}
 <div className="space-y-1"><p className="text-xs font-medium">Suggested questions</p><div className="flex flex-wrap gap-1">{INTERVIEW_PROMPTS[mode].map(q=><Button key={q} type="button" variant="outline" size="sm" className="h-auto min-h-9 max-w-full whitespace-normal text-left" disabled={busy} onClick={()=>setMessage(q)}>{q}</Button>)}</div></div>
 <Textarea aria-label="Message to character" rows={3} maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)} disabled={busy} placeholder="What would you like to ask?"/>
 <div className="flex flex-wrap items-center gap-2"><SparkButton type="button" actions={["write"]} disabled={busy||!message.trim()} onClick={ask}>Send message</SparkButton><Button type="button" variant="ghost" disabled={busy||!history.length} onClick={()=>{if(window.confirm("Clear this experimental conversation?")){setHistory([]);setReview(null);setNotice("");setError("");}}}>New conversation</Button></div>
 <div className="flex flex-wrap items-center gap-2"><Button type="button" size="sm" variant="outline" disabled={busy||!history.length} onClick={saveTranscript}>Save transcript</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>fileRef.current?.click()}>Load transcript</Button><input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label="Load saved character conversation" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void restoreTranscript(f);}}/></div>
 <p className="text-xs text-muted-foreground">Saved transcripts are files on your device, not cloud backups. They can contain private fictional lore; share them only when intended.</p>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </div>;
}
