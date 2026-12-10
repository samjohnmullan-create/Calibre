import {ChapterJourneyPlans} from "./ChapterJourneyPlans";
import {seasonalPhaseLabel} from "@/lib/ek/atlas-seasonal-climate";
import type {SpatialRecord} from "@/lib/ek/atlas-spatial-context";
import {SparkContextInspector} from "@/components/ek/SparkContextInspector";
import {useNavigate} from "@tanstack/react-router";
import {seedSceneFromContext} from "@/lib/ek/studio-handoff";
import {qk} from "@/lib/ek/api";
import { useState,useRef,useEffect,type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy,Plus,Square,ChevronDown,ChevronUp,ArrowRight,Trash2,Check,Loader2,Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ek/write/WritingFields";
import { Checkbox } from "@/components/ui/checkbox";
import { Select,SelectTrigger,SelectValue,SelectContent,SelectItem } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Sheet,SheetContent,SheetTitle,SheetDescription } from "@/components/ui/sheet";
import { Tabs,TabsList,TabsTrigger,TabsContent } from "@/components/ui/tabs";
import { SparkModeSwitch } from "@/components/ek/SparkModeSwitch";
import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon } from "@/components/ek/SparkIcon";
import { LoreDocket } from "./LoreDocket";
import { selectedPassage, type ScenePassage } from "./selected-passage";
import { NarrationStudio } from "./NarrationStudio";
import { ChapterScenes } from "./ChapterScenes";
import { StoryIdeas } from "./StoryNotes";
import { CreateLinkedLore } from "@/components/ek/CreateLinkedLore";
import { useStoryCast } from "@/lib/ek/studio-data";
import type { LoreEntry } from "@/lib/ek/api";
import { supabase } from "@/integrations/supabase/client";
import { useSparkMode } from "@/lib/ek/prefs";
import { useCoinAccess } from "@/lib/ek/beta";
import { writingQuote } from "@/lib/ek/writing-pricing";
import { type StoryAction,type StoryInput,isLongStory,proseDocument } from "@/lib/ek/story";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export function StoryWorkbench({passage,children,projectId,bookId,chapterId,povId,locationId,year,yearRealmId,lore,chapters,editor,beforeGenerate,dock,zen,director,setDirector}:{passage:ScenePassage|null;children:ReactNode;projectId:string;bookId:string;chapterId:string;povId:string|null;locationId:string|null;year?:number|null;yearRealmId?:string|null;lore:LoreEntry[];chapters:{id:string;title:string}[];editor:React.MutableRefObject<Editor|null>;beforeGenerate:()=>Promise<boolean>;dock:boolean;zen:boolean;director:boolean;setDirector:(v:boolean)=>void}){
 const qc=useQueryClient(),navigate=useNavigate(),[mode]=useSparkMode(),{data:unlimited}=useCoinAccess();
 const [creatingScene,setCreatingScene]=useState(false),sceneLock=useRef(false);
 const [tab,setTab]=useState("lore"),[mobile,setMobile]=useState(false),[words,setWords]=useState(800),[freedom,setFreedom]=useState(50),[direction,setDirection]=useState("");
 const [context,setContext]=useState<StoryInput["context"]>({cast:true,setting:true,lore:true,events:true,beats:true,ideas:true,previous:true,threads:true});
 const [busy,setBusy]=useState(false),[hold,setHold]=useState<string|null>(null),[stopping,setStopping]=useState(false),[error,setError]=useState<string|null>(null);
 const [result,setResult]=useState<{text:string;action:StoryAction;actual:number|null;refunded:number;stopped?:boolean;conservative?:boolean;names:string[]}|null>(null);
 const reviewRef=useRef<HTMLElement|null>(null);
 const [sceneRequest,setSceneRequest]=useState(0),[narrationRequest,setNarrationRequest]=useState(0);
 const [preview,setPreview]=useState<{sources:{id:string;name:string;reason:string}[];year:number|null;loreBytes:number;promptBytes?:number;omitted?:string[];atlasContext?:SpatialRecord[];journeyPlans?:{character:string;from:string;to:string;estimatedDays:number|null;possibleConflict:boolean;departureDay:number;arrivalDay:number}[];storyThreads?:{title:string;kind:string;currentPayoff:boolean}[];personalSources?:{id:string;name:string;role:string;personality:number;memories:number;knowledge:number;attitudes?:number}[]}|null>(null),[previewBusy,setPreviewBusy]=useState(false),[previewError,setPreviewError]=useState<string|null>(null);
 const [previewAction,setPreviewAction]=useState<StoryAction>("draft");
 const [exclusionState,setExclusionState]=useState<{chapterId:string;items:{id:string;name:string}[]}>({chapterId,items:[]});
 const exclusions=exclusionState.chapterId===chapterId?exclusionState.items:[];
 const excludedLoreIds=exclusions.map(s=>s.id);
 function changeExclusions(items:{id:string;name:string}[]){previewVersion.current++;setPreview(null);setPreviewError(null);setExclusionState({chapterId,items});}
 const previewVersion=useRef(0);
 useEffect(()=>{previewVersion.current++;setPreview(null);setPreviewError(null);},[chapterId,direction,context,previewAction,year,yearRealmId]);
 const [sources,setSources]=useState<{id:string;name:string}[]>([]),[accepted,setAccepted]=useState(false),[applying,setApplying]=useState(false),[createName,setCreateName]=useState<string|null>(null);
 const {data:cast=[]}=useStoryCast(projectId),quote=writingQuote(words,mode),running=useRef(false),controller=useRef<AbortController|null>(null),savedSelection=useRef<{from:number;to:number;text:string}|null>(null);
 useEffect(()=>()=>controller.current?.abort(),[]);
 async function createSceneFromPassage(){
  if(sceneLock.current)return;
  const selected=selectedPassage(editor.current)??passage;
  if(!selected?.text.trim()){toast.info("Highlight the passage you want to turn into a scene.");return;}
  sceneLock.current=true;setCreatingScene(true);
  try{
   const properties=seedSceneFromContext(lore,projectId,{passage:selected.text,castIds:[...(povId?[povId]:[]),...cast.filter(c=>c.chapter_id===chapterId).map(c=>c.lore_entry_id)],locationId,year,yearRealmId,bookId,chapterId});
   if(!await beforeGenerate())throw new Error("Save the chapter first.");
   const row=await supabase.from("lore_entries").insert({project_id:projectId,type:"story",name:("Scene from "+(chapters.find(c=>c.id===chapterId)?.title||"chapter")).slice(0,120),is_secret:true,properties:properties as never}).select("id").single();
   if(row.error||!row.data)throw new Error(row.error?.message??"Scene could not be created.");
   await qc.invalidateQueries({queryKey:qk.lore(projectId)});
   await navigate({to:"/p/$projectId/lore/$entryId",params:{projectId,entryId:row.data.id},hash:"scene-studio"});
  }catch(e){toast.error(e instanceof Error?e.message:"Scene could not be created.");}finally{sceneLock.current=false;setCreatingScene(false);}
 }
 useEffect(()=>{if(busy)reviewRef.current?.scrollIntoView?.({block:"start"});},[busy]);
 async function ask(action:StoryAction){
  if(running.current)return;
  const ed=editor.current;
  if(ed){const {from,to}=ed.state.selection;savedSelection.current={from,to,text:ed.state.doc.textBetween(from,to,"\n",n=>n.type.name==="mention"?String(n.attrs.label):"")};}
  if(["rewrite","show","sensory"].includes(action)&&!savedSelection.current?.text){toast.error("Select the passage you want to work on first.");return;}
  running.current=true;setBusy(true);setError(null);setAccepted(false);setHold(null);setSources([]);setResult({text:"",action,actual:null,refunded:0,names:[]});
  let partial="";
  try {
   if(!await beforeGenerate())throw new Error("Save the chapter before asking Spark. Your writing hasn't been changed.");
   const {data}=await supabase.auth.getSession();if(!data.session)throw new Error("Please sign in again.");
   const abort=new AbortController();controller.current=abort;
   const response=await fetch("/api/write-stream",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${data.session.access_token}`},body:JSON.stringify({chapterId,action,direction,words,freedom,context,excludedLoreIds,selection:savedSelection.current?.text??"",expectedMode:mode}),signal:abort.signal});
   if(!response.ok)throw new Error(await response.text());
   if(!response.body)throw new Error("Spark returned no writing stream.");
   const reader=response.body.getReader(),decoder=new TextDecoder();let buffer="",finished=false;
   const event=(line:string)=>{if(!line.trim())return;const e=JSON.parse(line);
    if(e.type==="start"){setHold(e.hold);setSources(e.sources??[]);}
    if(e.type==="delta"){partial+=e.text;setResult(r=>r?{...r,text:partial}:r);}
    if(e.type==="done"){finished=true;setResult({text:e.text,action,actual:e.actual,refunded:e.refunded,stopped:e.stopped,conservative:e.conservative,names:e.names??[]});}
    if(e.type==="error"){finished=true;setError(e.message);toast.error(e.message);}
   };
   while(true){const chunk=await reader.read();if(chunk.done)break;buffer+=decoder.decode(chunk.value,{stream:true});let nl;while((nl=buffer.indexOf("\n"))>=0){event(buffer.slice(0,nl));buffer=buffer.slice(nl+1);}}
   if(buffer.trim())event(buffer);
   if(!finished)throw new Error("The connection ended early. Your partial draft is preserved; its coin status is available when you reopen the studio.");
  }catch(e){if(!(e instanceof DOMException&&e.name==="AbortError")){setError((e as Error).message);toast.error((e as Error).message);}}
  finally{running.current=false;setBusy(false);setStopping(false);controller.current=null;void qc.invalidateQueries({queryKey:["wallet"]});}
 }
 async function inspectContext(){
  const version=++previewVersion.current;setPreviewBusy(true);setPreview(null);setPreviewError(null);
  try {
   if(!await beforeGenerate())throw new Error("Save the chapter before previewing context.");
   const {data}=await supabase.auth.getSession();if(!data.session)throw new Error("Please sign in again.");
   const ed=editor.current;
   const selection=ed?ed.state.doc.textBetween(ed.state.selection.from,ed.state.selection.to,"\n",n=>n.type.name==="mention"?String(n.attrs.label):""):"";
   const response=await fetch("/api/write-stream",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${data.session.access_token}`},body:JSON.stringify({preview:true,chapterId,action:previewAction,direction,words,freedom,context,excludedLoreIds,selection,expectedMode:mode})});
   if(!response.ok)throw new Error(await response.text());
   const result=await response.json();if(version===previewVersion.current)setPreview(result);
  }catch(e){if(version===previewVersion.current)setPreviewError((e as Error).message);}
  finally{setPreviewBusy(false);}
 }
 async function stop(){if(!hold){controller.current?.abort();return;}setStopping(true);try{const {data}=await supabase.auth.getSession();if(!data.session)throw new Error("Please sign in again.");const r=await fetch("/api/write-stream",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${data.session.access_token}`},body:JSON.stringify({stop:hold})});if(!r.ok)throw new Error(await r.text());}catch(e){toast.error((e as Error).message);setStopping(false);}}
 function stage(action:"draft"|"beats",text:string){setDirection(text);setTab("spark");setMobile(true);setDirector(true);}
 function insert(kind:"cursor"|"append"|"replace"){
  const ed=editor.current;if(!ed||!result)return;
  if(kind==="replace"){
   const range=savedSelection.current;
   if(!range?.text||ed.state.doc.textBetween(range.from,Math.min(range.to,ed.state.doc.content.size),"\n",n=>n.type.name==="mention"?String(n.attrs.label):"")!==range.text)return toast.error("That selection has changed. Insert at cursor instead.");
   ed.chain().focus().insertContentAt({from:range.from,to:range.to},proseDocument(result.text).content).run();
  }else if(kind==="append")ed.chain().focus().insertContentAt(ed.state.doc.content.size,proseDocument(result.text).content).run();
  else ed.chain().focus().insertContent(proseDocument(result.text).content).run();
  setAccepted(true);setMobile(false);
 }
 async function acceptStructure(){if(!result||applying||accepted)return;setApplying(true);
  try{const lines=result.text.split("\n").map(l=>l.replace(/^\s*(?:\d+[.)]|[-*])\s*/,"").trim()).filter(Boolean);
   if(result.action==="beats"){
    const {count,error:countError}=await supabase.from("chapter_beats").select("id",{count:"exact",head:true}).eq("chapter_id",chapterId);if(countError)throw countError;
    const {error}=await supabase.from("chapter_beats").insert(lines.map((text,i)=>({project_id:projectId,chapter_id:chapterId,text,sort_order:(count??0)+i})));if(error)throw error;void qc.invalidateQueries({queryKey:["storyBeats",chapterId]});
   }else{
    const {error}=await supabase.from("chapters").insert(lines.map((line,i)=>{const [title,...premise]=line.split("|");return{project_id:projectId,manuscript_id:bookId,title:title?.trim()||`Chapter ${chapters.length+i+1}`,summary:premise.join("|").trim(),sort_order:chapters.length+i};}));if(error)throw error;void qc.invalidateQueries({queryKey:["chapters",bookId]});
   }setAccepted(true);toast.success(result.action==="beats"?"Beats added":"Chapters added");
  }catch(e){toast.error((e as Error).message);}finally{setApplying(false);}
 }
 const contextList=Object.entries(context) as [keyof StoryInput["context"],boolean][];
 const labels={cast:"POV & featured cast",setting:"Setting, biome, culture & Atlas",lore:"World lore & mapped places",events:"Events in this year",beats:"Outline & beats",ideas:"Chapter & book ideas",previous:"Earlier chapters & recaps",threads:"Plot threads & foreshadowing"};
 const review=result&&(result.text||busy||error)?<section ref={reviewRef} className="mt-4 min-w-0 scroll-mt-4 border-t pt-4" aria-label="Spark draft review"><div className="flex items-center justify-between gap-2"><h3 className="font-display text-xl">{busy?"Spark is writing…":"Draft for review"}</h3>{busy&&<Button variant="outline" size="sm" onClick={stop} disabled={stopping}><Square className="size-3"/>{stopping?"Stopping…":"Stop"}</Button>}</div>{error&&<p role="alert" className="my-2 text-sm text-destructive">{error}</p>}<Textarea aria-label="Review draft" className="mt-3 min-h-64 font-serif text-base" value={result.text} onValueChange={value=>setResult({...result,text:value})} readOnly={busy}/>{!busy&&result.actual!==null&&<p className="mt-2 text-xs text-muted-foreground">{unlimited?"Included · unlimited coins":`Used ${result.actual} coins · ${result.refunded} returned`}{result.stopped?" · Stopped":""}{result.conservative?" · Stop settled at the bounded usage ceiling for the unfinished scene":""}</p>}<div className="mt-3 flex flex-wrap gap-2">{["outline","beats"].includes(result.action)?<Button variant="outline" disabled={busy||accepted||applying} onClick={acceptStructure}>{accepted?<Check/>:<Plus/>}{result.action==="beats"?"Add reviewed beats":"Add reviewed chapters"}</Button>:result.action==="recap"?<Button variant="outline" disabled={busy||accepted} onClick={async()=>{const {error}=await supabase.from("chapters").update({recap:result.text}).eq("id",chapterId);if(error)toast.error(error.message);else{setAccepted(true);toast.success("Recap saved");}}}><Check/>Save reviewed recap</Button>:<><Button variant="outline" disabled={busy} onClick={()=>insert("cursor")}><Plus/>Insert at cursor</Button><Button variant="outline" disabled={busy} onClick={()=>insert("append")}><ArrowRight/>Append</Button><Button variant="outline" disabled={busy||!savedSelection.current?.text} onClick={()=>insert("replace")}>Replace selection</Button></>}<Button variant="ghost" disabled={busy} onClick={()=>{void navigator.clipboard.writeText(result.text).then(()=>toast.success("Copied")).catch(()=>toast.error("Copy was unavailable."));}}><Copy/>Copy</Button><Button variant="ghost" disabled={busy} onClick={()=>setResult(null)}><Trash2/>Discard</Button></div>{!!result.names.length&&!busy&&<details className="mt-3"><summary className="text-xs text-muted-foreground">Possible new names · review before creating lore</summary><div className="mt-2 flex flex-wrap gap-2">{result.names.map(name=><Button key={name} size="sm" variant="outline" onClick={()=>setCreateName(name)}><Plus/>{name}</Button>)}</div></details>}</section>:null;
 const tools=<div className="space-y-4"><ChapterJourneyPlans key={chapterId} projectId={projectId} chapterId={chapterId} lore={lore} beforeSave={beforeGenerate} onChanged={()=>{previewVersion.current++;setPreview(null);}}/><Textarea aria-label="Story direction" placeholder="Your premise, a scene idea or what should happen next…" value={direction} onValueChange={setDirection} rows={3}/><div className="flex flex-wrap gap-2">{([["outline","Outline book"],["beats","Suggest beats"],["atmosphere","Set the scene"],["voice","Character voice"],["continuity","Check continuity"],["recap","Chapter recap"],["rewrite","Rewrite selection"],["show","Show, don't tell"],["sensory","Deepen senses"],["dialogue","Dialogue pass"]] as [StoryAction,string][]).map(([action,label])=><SparkButton key={action} variant="outline" size="sm" actions={[action==="beats"?"quick":"write"]} disabled={busy} onClick={()=>ask(action)}><SparkIcon className="size-3"/>{label}</SparkButton>)}</div><SparkContextInspector scope={preview?"resolved":"selected"} description="Choose which kinds of context to include. The free server preview shows records fitted into the initial request budget. Later draft segments may use a different subset." rows={[{label:"Spark mode",value:mode},{label:"Preview action",value:previewAction},{label:"World year",value:preview?.year??year??"Unspecified"},{label:"Draft / continue estimate",value:unlimited?"Unlimited":quote.estimate+" coins · max "+quote.maximum},{label:"Destination",value:"Review draft before inserting into chapter"}]}><div className="mt-3 space-y-2">{contextList.map(([key,value])=><label key={key} className="flex items-center gap-2 text-sm"><Checkbox checked={value} onCheckedChange={v=>setContext({...context,[key]:v===true})}/>{labels[key]}</label>)}</div><p className="mt-2 text-xs text-muted-foreground">Long worlds are supplied as a bounded excerpt with relevant entries prioritised. Unknown facts remain unknown.</p>{sources.length>0&&<p className="mt-2 text-xs">Last generation · selected lore: {sources.map(s=>s.name).join(", ")}</p>}<div className="mt-3 space-y-2 border-t pt-3"><label className="text-xs text-muted-foreground">Preview for</label><Select value={previewAction} onValueChange={v=>setPreviewAction(v as StoryAction)}><SelectTrigger aria-label="Context preview action"><SelectValue/></SelectTrigger><SelectContent>{(["draft","continue","outline","beats","atmosphere","voice","continuity","recap","rewrite","show","sensory","dialogue"] as StoryAction[]).map(a=><SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent></Select><Button variant="outline" size="sm" disabled={busy||previewBusy} onClick={inspectContext}>{previewBusy?"Inspecting…":"Preview world context · free"}</Button>{exclusions.length>0&&<div className="space-y-1"><p className="text-xs font-medium">Excluded for this chapter session ({exclusions.length})</p>{exclusions.map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-1 rounded border p-2 text-xs"><span className="break-words">{s.name}</span><Button variant="ghost" size="sm" disabled={busy||previewBusy} onClick={()=>changeExclusions(exclusions.filter(x=>x.id!==s.id))}>Restore</Button></div>)}<Button variant="outline" size="sm" disabled={busy||previewBusy} onClick={()=>changeExclusions([])}>Restore all</Button><p className="text-xs text-muted-foreground">Excludes structured lore records, not references already written in your prose or notes. Refresh the preview after changes.</p></div>}{previewError&&<p role="alert" className="text-xs text-destructive">{previewError}</p>}{preview&&<div className="space-y-2"><p className="text-xs text-muted-foreground">{preview.sources.length} selected lore records · {preview.loreBytes.toLocaleString()} bytes{preview.year!=null?` · Year ${preview.year}`:""}</p>{preview.sources.map(s=><div key={s.id} className="break-words rounded border p-2 text-xs"><p className="font-medium">{s.name}</p><p className="text-muted-foreground">{s.reason}</p><Button size="sm" variant="ghost" disabled={busy||previewBusy||exclusions.length>=100} onClick={()=>changeExclusions([...exclusions,{id:s.id,name:s.name}])}>Exclude lore</Button></div>)}{(context.setting||context.lore)&&<details className="space-y-2 border-t pt-2" open><summary className="cursor-pointer text-xs font-medium">Atlas · {preview.atlasContext?.length??0} spatial records</summary><p className="text-xs text-muted-foreground">Recorded locations and route calculations, not invented geography. Travel times are standard-pace estimates without stops or weather.</p>{!preview.atlasContext?.length&&<p className="text-xs text-muted-foreground">No mapped spatial facts fitted this preview. Reference two mapped places in the direction or chapter setting; missing route data and unknown scale remain unknown.</p>}{preview.atlasContext?.map((record,i)=><div key={i} className="space-y-1 rounded border p-2 text-xs break-words">{record.kind==="location"?<><p className="font-medium">{record.name} · {record.map}</p>{record.within.length>0&&<p>Within {record.within.join(" · ")}</p>}<p className="text-muted-foreground">{record.shape==="area"?"Representative point in area":"Map position"} {(record.point[0]*100).toFixed(2)}%, {(record.point[1]*100).toFixed(2)}%{record.calibration?" · "+record.calibration:""}</p>{(record.validFrom!=null||record.validTo!=null)&&<p>Recorded period: {record.validFrom??"open"}–{record.validTo??"open"} (chapter reference calendar)</p>}{record.geography&&<p>Modelled setting: {record.geography.setting} · {record.geography.elevationM??"unknown"} m · mean temperature {record.geography.meanTemperatureC??"unknown"}°C</p>}</>:<><p className="font-medium">{record.from} → {record.to}</p><p>Direct: {record.directKm===null?"unknown":record.directKm.toLocaleString()+" km"}</p><p>Recorded route: {record.routeKm===null?"distance unavailable":record.routeKm.toLocaleString()+" km"}</p>{record.routeNames.length>0&&<p>{record.routeNames.join(" → ")}</p>}{record.travelDays.map(t=><p key={t.method}>{t.method}: ~{t.days} days ({t.kmPerDay} km/day)</p>)}{record.terrain?.map(t=><p key={t.method+":"+(t.phase??"annual")}>Terrain proposal · {t.phase===undefined?"annual":seasonalPhaseLabel(t.phase)} · {t.method}: ~{t.km} km, {t.days} days, {t.climbM} m ascent (grid ~{t.cellKm} km)</p>)}<p className="text-muted-foreground">{record.basis}{record.terrain?.length?" Terrain proposals use accepted land, altitude and modelled annual or selected orbital climate. Snowfall and wet conditions can slow travel; river crossings, road closures, stops and live weather are not resolved.":""}</p></>}</div>)}</details>}{!!preview.journeyPlans?.length&&<div className="space-y-1 border-t pt-2"><p className="font-medium text-xs">Author journey plans</p>{preview.journeyPlans.map((p,i)=><p key={i} className="rounded border p-2 text-xs">{p.character}: {p.from} → {p.to}, day {p.departureDay}–{p.arrivalDay}.{p.estimatedDays!==null?" Map estimate ~"+p.estimatedDays+" days.":""}{p.possibleConflict?" Review possible travel-time conflict.":""}</p>)}</div>}{!!preview.storyThreads?.length&&<div className="space-y-1 border-t pt-2"><p className="text-xs font-medium">Story planning context</p>{preview.storyThreads.map((t,i)=><p key={i} className="rounded border p-2 text-xs break-words">{t.title} · {t.kind}{t.currentPayoff?" · Payoff in this chapter":""}</p>)}</div>}{preview.promptBytes!==undefined&&<p className="text-xs text-muted-foreground">Initial prompt data · {preview.promptBytes.toLocaleString()} bytes{preview.omitted?.length?" · Some context shortened or omitted: "+preview.omitted.join(", "):""}</p>}{!!preview.personalSources?.length&&<div className="space-y-1 border-t pt-2"><p className="font-medium text-xs">Character perspective context</p>{preview.personalSources.map(p=><div key={p.id} className="rounded border p-2 text-xs break-words"><strong>{p.name}</strong> · {p.role}<p className="text-muted-foreground">{p.personality} personality traits · {p.memories} memories · {p.knowledge} knowledge or belief records · {p.attitudes??0} attitudes</p></div>)}<p className="text-xs text-muted-foreground">Personal accounts are not objective canon. Historical and private memories are filtered; turn off cast context or exclude a character to remove their structured personal context.</p></div>}<p className="text-xs text-muted-foreground">Snapshot of the first request’s structured context. Refresh after changing chapter text or selection; later draft segments may fit fewer records.</p></div>}</div></SparkContextInspector></div>;
 const side=(includeDirector=false)=><Tabs value={tab} onValueChange={setTab}><TabsList className="h-auto w-full"><TabsTrigger className="min-h-10 flex-1" value="lore">Lore</TabsTrigger><TabsTrigger className="min-h-10 flex-1" value="ideas">Ideas</TabsTrigger><TabsTrigger className="min-h-10 flex-1" value="spark"><SparkIcon className="mr-1 size-3"/>Spark</TabsTrigger></TabsList><TabsContent value="lore"><LoreDocket projectId={projectId} chapterId={chapterId} povId={povId} locationId={locationId} lore={lore} featuredIds={cast.filter(c=>c.chapter_id===chapterId).map(c=>c.lore_entry_id)} showSpark={false}/></TabsContent><TabsContent value="ideas"><StoryIdeas projectId={projectId} bookId={bookId} chapterId={chapterId} chapters={chapters} onAsk={stage}/></TabsContent><TabsContent value="spark">{includeDirector&&directorPanel}{tools}</TabsContent></Tabs>;
 const directorPanel=<section className="mb-3 min-w-0 rounded-lg border bg-card/50 p-2 sm:p-3" aria-label="Director mode"><Button variant="ghost" size="sm" className="min-h-11" onClick={()=>setDirector(!director)} aria-expanded={director}><SparkIcon/>{director?"Director":"Open Director"}{director?<ChevronUp/>:<ChevronDown/>}</Button>{director&&<div className="mt-3 space-y-3"><Textarea aria-label="What happens next" placeholder="What happens next?" rows={3} value={direction} onValueChange={setDirection}/><div className="grid gap-3 sm:grid-cols-2"><Select value={String(words)} onValueChange={v=>setWords(Number(v))}><SelectTrigger aria-label="Draft length"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="800">Short scene · about 800 words</SelectItem><SelectItem value="1500">Scene · about 1,500 words</SelectItem><SelectItem value="2500">Chapter · about 2,500 words</SelectItem><SelectItem value="4000">Epic chapter · about 4,000 words</SelectItem></SelectContent></Select><div><div className="mb-2 flex justify-between text-xs text-muted-foreground"><span>Faithful</span><span>Creative freedom · {freedom}%</span><span>Free</span></div><Slider aria-label="Creative freedom" min={0} max={100} step={10} value={[freedom]} onValueChange={v=>setFreedom(v[0]??50)}/></div></div><div className="flex flex-wrap items-center gap-2"><SparkModeSwitch disabled={busy}/><Button variant="spark" disabled={busy} onClick={()=>ask("draft")}><SparkIcon/>Draft prose</Button><Button variant="outline" disabled={busy} onClick={()=>ask("continue")}><ArrowRight/>Continue writing</Button>{busy&&<Button variant="outline" onClick={stop} disabled={stopping}><Square/>Stop</Button>}</div><p className="flex items-center gap-1 text-xs text-muted-foreground"><Coins className="size-3"/>{unlimited?"Included · unlimited coins":`Estimate ≈ ${quote.estimate} coins · maximum hold ${quote.maximum}`}</p><p className="text-xs text-muted-foreground">Final coins reflect actual input and output length, including thinking, plus service costs. Unused coins return after completion. Stopping may use a conservative ceiling when usage is unavailable.</p></div>}</section>;
 return (
  <div className={cn("grid min-w-0 gap-0",dock&&!zen?"xl:grid-cols-[minmax(0,1fr)_300px]":"grid-cols-1")}>
    <div className="min-w-0 px-3 py-3 sm:px-5 sm:py-5 xl:px-8">
      <div className="mx-auto min-w-0 max-w-3xl">
        {!zen&&<nav aria-label="Chapter tools" className="mb-3 flex flex-wrap items-center gap-1.5">
          <div className={cn("flex flex-wrap gap-1.5",dock&&"xl:hidden")}>
            <Button variant="outline" size="sm" className="min-h-11" onClick={()=>{setTab("lore");setMobile(true);}}>Lore</Button>
            <Button variant="outline" size="sm" className="min-h-11" onClick={()=>{setTab("ideas");setMobile(true);}}>Ideas</Button>
            <Button variant="outline" size="sm" className="min-h-11" onClick={()=>{setTab("spark");setMobile(true);}}><SparkIcon/>Spark</Button>
          </div>
          <Button variant="outline" size="sm" className="min-h-11" onClick={()=>setSceneRequest(n=>n+1)}>Scenes</Button>
          <Button variant="outline" size="sm" className="min-h-11" disabled={creatingScene} onClick={()=>void createSceneFromPassage()}>{creatingScene?"Creating…":"Create private scene from selection"}</Button>
          <Button variant="outline" size="sm" className="min-h-11" onClick={()=>setNarrationRequest(n=>n+1)}>Narrate selection</Button>
          {result&&<Button variant="secondary" size="sm" className="min-h-11" onClick={()=>{setTab("spark");setMobile(true);}}>{busy?"Spark is writing…":"View draft"}</Button>}
        </nav>}
        {!zen&&!mobile&&directorPanel}
        {children}
        {(!zen||passage)&&<ChapterScenes projectId={projectId} bookId={bookId} chapterId={chapterId} stage={s=>stage("draft",s)} passage={passage} lore={lore} beforeGenerate={beforeGenerate} openRequest={sceneRequest} selection={()=>selectedPassage(editor.current)}/>}
        {!zen&&<NarrationStudio key={chapterId} projectId={projectId} chapterId={chapterId} lore={lore} openRequest={narrationRequest} beforeGenerate={beforeGenerate} selection={()=>{const ed=editor.current;return ed&&!ed.state.selection.empty?ed.state.doc.textBetween(ed.state.selection.from,ed.state.selection.to,"\n",n=>n.type.name==="mention"?String(n.attrs.label):""):"";}}/>}
        {!mobile&&review}
      </div>
    </div>
    {dock&&!zen&&<aside className="hidden min-w-0 border-l px-3 py-4 xl:block" aria-label="Writing side dock">{!mobile&&side()}</aside>}
    <Sheet open={mobile} onOpenChange={setMobile}>
      <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto overscroll-contain rounded-t-2xl px-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
        <SheetTitle className="pr-10">Chapter desk</SheetTitle>
        <SheetDescription className="sr-only">Lore, ideas and Spark writing tools</SheetDescription>
        {mobile&&tab==="spark"&&review}
        <div className="mt-4">{mobile&&side(true)}</div>
      </SheetContent>
    </Sheet>
    {createName&&<CreateLinkedLore projectId={projectId} initialName={createName} entries={lore} onCancel={()=>setCreateName(null)} onLink={()=>{setCreateName(null);toast.success("Lore entry created");}}/>}
  </div>
 );
}
