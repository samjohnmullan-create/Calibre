import {useProjectChronology} from "@/lib/ek/use-project-chronology";
import {sceneDateRealm} from "@/lib/ek/scene-chronology";
import {calendarForRealm} from "@/lib/ek/chronology";
import {parseCalendarYear,formatYear} from "@/lib/ek/calendar";
import {useEffect,useRef,useState} from "react";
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
import {CHAT_MODELS,type ChatModel,CONVERSATION_MODES,INTERVIEW_PROMPTS,conversationArchive,loadConversationArchive,conversationInput,type ConversationInput,type ConversationTurn} from "@/lib/ek/character-conversation";

export function CharacterConversation({projectId,entryId,name,properties,homeRealmId,onBeforeSend,onApproveDiscovery,historicalLaunch}:{projectId:string;entryId:string;name:string;properties:unknown;homeRealmId?:string|null;onBeforeSend:()=>Promise<void>;onApproveDiscovery:(draft:ConversationDiscovery)=>void;historicalLaunch?:{year:number;sequence:number}}) {
 const [mode,setMode]=useState<ConversationInput["mode"]>("conversation"),[year,setYear]=useState(""),[message,setMessage]=useState(""),[history,setHistory]=useState<ConversationTurn[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [model,setModel]=useState<ChatModel>("auto"),[alternative,setAlternative]=useState<ConversationTurn|null>(null);
 const [review,setReview]=useState<{reply:string;index:number}|null>(null),[notice,setNotice]=useState("");
 const [yearRealmId,setYearRealmId]=useState("");
 const chronology=useProjectChronology(projectId),realmIds=chronology.data?.realms.map(r=>r.id)??[];
 const effectiveRealm=sceneDateRealm(realmIds,yearRealmId||null,null,homeRealmId);
 const cal=calendarForRealm(chronology.data?.calendars??[],effectiveRealm),parsedYear=year.trim()?parseCalendarYear(year,cal):undefined;
 const validDate=!year.trim()||!!chronology.data&&parsedYear!==null&&(!yearRealmId||!!effectiveRealm)&&(realmIds.length<=1||!!effectiveRealm);
 const voice=readVoiceProfile(properties);
 const fileRef=useRef<HTMLInputElement>(null);
 const running=useRef(false),send=useServerFn(speakWithCharacter),qc=useQueryClient();
 const lastLaunch=useRef<number|undefined>(undefined);
 useEffect(()=>{if(!historicalLaunch||lastLaunch.current===historicalLaunch.sequence)return;lastLaunch.current=historicalLaunch.sequence;if(running.current){setNotice("A reply is in progress. Open the historical interview again after it finishes.");return;}if(history.length&&!window.confirm("Start a new interview at this year? Save the current transcript first if you want to keep it."))return;setHistory([]);setAlternative(null);setReview(null);setMessage("");setError("");setNotice("");setYear(String(historicalLaunch.year));setYearRealmId(homeRealmId??"");setMode("interview");},[historicalLaunch]);
 function saveTranscript(){
  if(!validDate){setError("Choose a valid date calendar and local year.");return;}
  const result=conversationArchive.safeParse({version:1,projectId,entryId,model,mode,year:parsedYear??undefined,yearRealmId:year.trim()?effectiveRealm??undefined:undefined,history});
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
   setAlternative(null);setReview(null);setNotice("");setModel(saved.model??"auto");setMode(saved.mode);setYear(saved.year===undefined?"":String(saved.year));setYearRealmId(saved.yearRealmId??"");setHistory(saved.history);setMessage("");setError("");
  }catch(e){setError(e instanceof Error?e.message:"Cannot read conversation.");}
 }
 async function ask(compare=false){
  if(running.current)return;
  if(!validDate){setError("Choose a valid date calendar and local year.");return;}
  const prior=compare?history.slice(0,-2):history;
  const question=compare?history.at(-2)?.text??"":message;
  const parsed=conversationInput.safeParse({projectId,entryId,model,mode,year:parsedYear??undefined,yearRealmId:year.trim()?effectiveRealm??undefined:undefined,message:question,history:prior.slice(-10)});
  if(!parsed.success){setError("Enter a message and a valid whole-number world year.");return;}
  running.current=true;setBusy(true);setError("");
  try{
   await onBeforeSend();
   const result=await send({data:parsed.data});
   if(!result.ok){setError(result.error);return;}
   const answer:ConversationTurn={role:"assistant",text:result.reply,model:result.model,elapsedMs:result.elapsedMs};
   if(compare){setAlternative(answer);}else{setAlternative(null);setHistory(old=>[...old,{role:"user",text:parsed.data.message},answer].slice(-40) as ConversationTurn[]);setMessage("");}
  }catch{setError("Unable to complete the conversation. Check the connection and try again.");}
  finally{running.current=false;setBusy(false);void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}
 }
 return <div className="min-w-0 space-y-3">
 <p className="text-xs text-muted-foreground">Talk with {name||"this character"} using their personal knowledge and memories. Responses are experimental and never change canon. This session stays on this page unless you export it. Only the last five exchanges are sent with each reply.</p>
 {!voice&&<p className="text-xs text-muted-foreground">Save a character voice in Voice Forge (Profile tab) to enable spoken replies.</p>}
 <label className="block text-xs">Character chat model<select className="min-h-10 w-full rounded border bg-background p-2 text-sm" value={model} disabled={busy} onChange={e=>setModel(e.target.value as ChatModel)}>{CHAT_MODELS.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
 <p className="text-xs text-muted-foreground">Choose the model independently of Spark mode. Each request uses the displayed Spark write charge; premium models may cost more upstream.</p>
 <div className="grid gap-2 sm:grid-cols-2">
 <label className="block text-xs">Mode<select className="min-h-10 w-full rounded border bg-background p-2 text-sm" value={mode} disabled={busy||history.length>0} onChange={e=>setMode(e.target.value as ConversationInput["mode"])}>{CONVERSATION_MODES.map(m=><option key={m} value={m}>{m[0].toUpperCase()+m.slice(1)}</option>)}</select></label>
 <label className="block text-xs">Date calendar<select className="min-h-10 w-full rounded border bg-background p-2 text-sm" value={yearRealmId} disabled={busy||history.length>0} onChange={e=>setYearRealmId(e.target.value)}><option value="">Character record calendar</option>{yearRealmId&&!realmIds.includes(yearRealmId)&&<option value={yearRealmId}>Unavailable calendar</option>}{chronology.data?.realms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
 <label className="block text-xs">Local year<Input placeholder={cal?.year_format==="gregorian"?"1983 AD":"Current character"} value={year} disabled={busy||history.length>0} onChange={e=>setYear(e.target.value)}/></label></div>
 {!validDate&&<p role="alert" className="text-xs text-destructive">Choose an available calendar and valid local year before starting the interview.</p>}
 {year.trim()&&<p className="text-xs text-muted-foreground">{chronology.data?.realms.find(r=>r.id===effectiveRealm)?.name??"Calendar unspecified"}{parsedYear!=null?" · "+formatYear(parsedYear,cal):""}. Historical mode converts the date to the character’s record calendar before selecting memories, personality and knowledge.</p>}
 <div aria-live="polite" className="max-h-96 space-y-2 overflow-y-auto rounded border p-2">{history.length?history.map((turn,i)=><div key={i} className={"rounded p-3 break-words "+(turn.role==="user"?"bg-muted":"border bg-card")}><p className="text-xs font-medium text-muted-foreground">{turn.role==="user"?"You":name}</p><p className="whitespace-pre-wrap text-sm">{turn.text}</p>{turn.model&&<p className="text-xs text-muted-foreground break-all">{turn.model}{turn.elapsedMs!==undefined?" · "+(turn.elapsedMs/1000).toFixed(1)+"s":""}</p>}{turn.role==="assistant"&&<><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={()=>{setReview({reply:turn.text,index:i});setNotice("");}}>Review as memory or belief</Button>{voice&&<SpokenReply key={i+":"+turn.text+":"+JSON.stringify(voice)} projectId={projectId} entryId={entryId} text={turn.text} profile={voice} onBeforeSend={onBeforeSend}/>}</>}</div>):<p className="p-2 text-sm text-muted-foreground">Try asking about their hopes, fears or a memory.</p>}{busy&&<p role="status" className="p-2 text-xs">Waiting for a reply…</p>}</div>
 {history.length>=2&&<SparkButton type="button" variant="outline" actions={["write"]} disabled={busy} onClick={()=>ask(true)}>Compare last question with selected model</SparkButton>}
 {alternative&&<div className="space-y-2 rounded border p-3"><p className="text-sm font-medium">Alternative reply</p><p className="text-xs text-muted-foreground break-all">{alternative.model} · {((alternative.elapsedMs??0)/1000).toFixed(1)}s</p><p className="whitespace-pre-wrap break-words text-sm">{alternative.text}</p><div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>{setHistory(old=>[...old.slice(0,-1),alternative]);setAlternative(null);setReview(null);}}>Use this reply</Button><Button type="button" variant="ghost" onClick={()=>setAlternative(null)}>Dismiss</Button></div></div>}
 {review&&<ConversationDiscoveryReview key={review.index+":"+review.reply} reply={review.reply} onCancel={()=>setReview(null)} onApprove={draft=>{onApproveDiscovery(draft);setReview(null);setNotice("Added to the character editor. Check the page save status.");}}/>}
 {notice&&<p role="status" className="text-xs text-muted-foreground">{notice}</p>}
 <div className="space-y-1"><p className="text-xs font-medium">Suggested questions</p><div className="flex flex-wrap gap-1">{INTERVIEW_PROMPTS[mode].map(q=><Button key={q} type="button" variant="outline" size="sm" className="h-auto min-h-9 max-w-full whitespace-normal text-left" disabled={busy} onClick={()=>setMessage(q)}>{q}</Button>)}</div></div>
 <Textarea aria-label="Message to character" rows={3} maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)} disabled={busy} placeholder="What would you like to ask?"/>
 <div className="flex flex-wrap items-center gap-2"><SparkButton type="button" actions={["write"]} disabled={busy||!message.trim()} onClick={()=>ask()}>Send message</SparkButton><Button type="button" variant="ghost" disabled={busy||!history.length} onClick={()=>{if(window.confirm("Clear this experimental conversation?")){setHistory([]);setAlternative(null);setReview(null);setNotice("");setError("");}}}>New conversation</Button></div>
 <div className="flex flex-wrap items-center gap-2"><Button type="button" size="sm" variant="outline" disabled={busy||!history.length} onClick={saveTranscript}>Save transcript</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>fileRef.current?.click()}>Load transcript</Button><input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label="Load saved character conversation" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void restoreTranscript(f);}}/></div>
 <p className="text-xs text-muted-foreground">Saved transcripts are files on your device, not cloud backups. They can contain private fictional lore; share them only when intended.</p>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </div>;
}
