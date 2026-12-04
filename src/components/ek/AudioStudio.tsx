import {SoundForge} from "./SoundForge";
import {supportsSoundForge} from "@/lib/ek/sound-forge";
import {requestedAudioTool,handoffSubject,audioSubjectCompatible,readSceneSeed} from "@/lib/ek/studio-handoff";
import {useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {Link} from "@tanstack/react-router";
import {AudioLines,BookOpen,Guitar,Mic,Music,Library,Plus,Users,Landmark} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {supabase} from "@/integrations/supabase/client";
import {createEntry,qk,type LoreEntry,type Property} from "@/lib/ek/api";
import {loreFact,loreProperties,setLoreFact} from "@/lib/ek/visual-lore";
import {INSTRUMENT_FIELDS,INSTRUMENT_FAMILIES,INSTRUMENT_GROUPS,instrumentLyriaPrompt} from "@/lib/ek/instrument-forge";
import {supportsMusicForge} from "@/lib/ek/music-forge";
import {InstrumentConcept,InstrumentVisualBrief} from "./InstrumentConcept";
import {InstrumentSoundDesigner} from "./InstrumentSoundDesigner";
import {InstrumentArtwork} from "./InstrumentArtwork";
import {CulturalMusicStudio} from "./CulturalMusicStudio";
import {InstrumentTuning} from "./InstrumentTuning";
import {MusicForge} from "./MusicForge";
import {CharacterVoice} from "./CharacterVoice";
import {WorldAudioLibrary} from "./WorldAudioLibrary";
import {NarrationStudio} from "./write/NarrationStudio";
import {cn} from "@/lib/utils";
const TOOLS=[{id:"instruments",label:"Instrument Designer",icon:Guitar},{id:"ensembles",label:"Ensembles",icon:Users},{id:"traditions",label:"Traditions",icon:Landmark},{id:"music",label:"Music & songs",icon:Music},{id:"sounds",label:"Soundscapes & effects",icon:AudioLines},{id:"voices",label:"Voice Forge",icon:Mic},{id:"narration",label:"Narration",icon:BookOpen},{id:"library",label:"Audio library",icon:Library}] as const;
type Tool=typeof TOOLS[number]["id"];
export function AudioStudio({projectId,entries,canEdit,subjectId,bookId,chapterId,audioTool}:{projectId:string;entries:LoreEntry[];canEdit:boolean;subjectId?:string;bookId?:string;chapterId?:string;audioTool?:"sounds"}){
 const subject=handoffSubject(entries,projectId,subjectId), initialTool=requestedAudioTool(subject?.type,audioTool);
 const [tool,setTool]=useState<Tool>(bookId?"narration":initialTool??"instruments"),[selected,setSelected]=useState(initialTool&&!bookId?subject?.id??"":""),[creating,setCreating]=useState(false),[query,setQuery]=useState(""),[showSubjects,setShowSubjects]=useState(!subject);
 const list=entries.filter(e=>e.project_id===projectId&&audioSubjectCompatible(e.type,tool)).sort((a,b)=>a.name.localeCompare(b.name));
 const entry=list.find(e=>e.id===selected);
 function switchTool(next:Tool){if(next===tool)return;const previous=handoffSubject(entries,projectId,selected);setTool(next);setCreating(false);setQuery("");setShowSubjects(!(previous&&audioSubjectCompatible(previous.type,next)));}
 return <div className="workspace-page space-y-5 min-w-0">
 <header><p className="eyebrow">Sound of worlds</p><div className="flex items-center gap-3"><AudioLines className="size-8 text-primary shrink-0"/><h1 className="font-display text-3xl sm:text-4xl">Audio Studio</h1></div><p className="mt-2 text-sm text-muted-foreground">Design fictional instruments, compose music, create soundscapes and effects, cast voices and narrate your stories. Everything stays connected to your existing lore.</p></header>
 <nav aria-label="Audio tools" className="flex gap-2 overflow-x-auto pb-1">{TOOLS.map(t=><Button key={t.id} variant="outline" aria-pressed={tool===t.id} className={cn("h-11 shrink-0 justify-start whitespace-nowrap text-left gap-2 px-3",tool===t.id&&"border-primary bg-accent text-primary")} onClick={()=>switchTool(t.id)}><t.icon className="size-4 shrink-0"/>{t.label}</Button>)}</nav>
 {(tool==="ensembles"||tool==="traditions")?<CulturalMusicStudio key={tool} projectId={projectId} entries={entries} kind={tool==="ensembles"?"ensemble":"tradition"} canEdit={canEdit} onMusic={id=>{setTool("music");setSelected(id);setCreating(false);setShowSubjects(false);}}/>:tool==="library"?<section className="rounded-xl border bg-card p-4"><h2 className="font-display text-xl">Private world audio library</h2><p className="text-sm text-muted-foreground">Saved recordings from this world. Collect temporary jobs in Spark Activity, then save your favourites here.</p><WorldAudioLibrary projectId={projectId}/></section>:tool==="narration"?<AudioNarration projectId={projectId} entries={entries} canEdit={canEdit} initialBook={bookId} initialChapter={chapterId}/>:<>
 <div className="grid gap-4 xl:grid-cols-[minmax(220px,280px)_minmax(0,1fr)]">
 <aside className="space-y-3 rounded-xl border bg-card p-3 min-w-0"><Button variant="outline" size="sm" className="xl:hidden w-full justify-between" aria-expanded={showSubjects} onClick={()=>setShowSubjects(v=>!v)}>{showSubjects?"Hide subject list":entry?.name??"Choose a subject"}<span>{showSubjects?"−":"+"}</span></Button><div className={cn("space-y-3",!showSubjects&&"hidden xl:block")}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-lg">{tool==="instruments"?"Instruments":tool==="voices"?"Cast":tool==="sounds"?"Sound subjects":"Music subjects"}</h2>{tool==="instruments"&&canEdit&&<Button size="sm" onClick={()=>{setSelected("");setCreating(true);setShowSubjects(false);}}><Plus/>New instrument</Button>}</div>
 <Input aria-label="Search audio subjects" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search your lore…"/>
 <div className="max-h-72 xl:max-h-[65dvh] overflow-y-auto space-y-1">{list.filter(e=>e.name.toLowerCase().includes(query.toLowerCase())).map(e=><button key={e.id} type="button" aria-pressed={selected===e.id} onClick={()=>{setSelected(e.id);setCreating(false);setShowSubjects(false);}} className={cn("w-full min-h-12 text-left rounded-md border px-3 py-2 text-sm break-words",selected===e.id?"border-primary bg-accent":"hover:bg-accent/50")}><span className="block font-medium">{e.name}</span><span className="block text-xs text-muted-foreground">{e.type==="instrument"?loreFact(e.properties,"Instrument family")||"Musical instrument":e.type.replace(/_/g," ")}</span></button>)}</div>
 {!list.length&&<p className="text-sm text-muted-foreground">{tool==="instruments"?"Create your first fictional instrument.":"No matching lore entries in this world."}</p>}</div></aside>
 <section className="min-w-0 space-y-3 rounded-xl border bg-card p-4">
 {tool==="instruments"&&(creating||entry)?<InstrumentDesigner key={entry?.id??"new"} projectId={projectId} entry={entry} entries={entries} canEdit={canEdit} onCreated={id=>{setSelected(id);setCreating(false);}} onMusic={id=>{setTool("music");setSelected(id);setCreating(false);}}/>:entry?<AudioSubject key={tool+":"+entry.id} projectId={projectId} entry={entry} entries={entries} tool={tool} canEdit={canEdit}/>:<div className="py-5 space-y-2"><h2 className="font-display text-xl">{tool==="instruments"?"Design an instrument":tool==="music"?"Compose from your world":tool==="sounds"?"Create the sound of your world":"Design a character voice"}</h2><p className="text-sm text-muted-foreground">{tool==="instruments"?"Create a new instrument or choose one from your existing lore. Define its construction, playing style, sound and cultural history.":"Choose an existing lore entry to open its audio tools without leaving this workspace."}</p>{tool==="instruments"&&canEdit&&<Button onClick={()=>setCreating(true)}>Start designing</Button>}</div>}
 </section></div></>}
 </div>;
}
function InstrumentDesigner({projectId,entry,entries,canEdit,onCreated,onMusic}:{projectId:string;entry?:LoreEntry;entries:LoreEntry[];canEdit:boolean;onCreated:(id:string)=>void;onMusic:(id:string)=>void}){
 const qc=useQueryClient(),[name,setName]=useState(entry?.name??""),[summary,setSummary]=useState(entry?.summary??""),[properties,setProperties]=useState<Property[]>(()=>loreProperties(entry?.properties)),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const baseline=useRef(entry?.updated_at??null),running=useRef(false),[saved,setSaved]=useState(JSON.stringify([name,summary,properties]));
 const dirty=saved!==JSON.stringify([name,summary,properties]),locked=!canEdit||busy;
 async function save(){
  if(locked||running.current||!name.trim())return;running.current=true;setBusy(true);setNotice("");
  const snapshot=JSON.stringify([name,summary,properties]);
  try{
   if(!entry){const row=await createEntry({project_id:projectId,name:name.trim(),type:"instrument",summary:summary.trim()||null,properties});qc.setQueryData(qk.entry(row.id),row);await qc.invalidateQueries({queryKey:qk.lore(projectId)});onCreated(row.id);return;}
   const result=await supabase.from("lore_entries").update({name:name.trim(),summary:summary.trim()||null,properties:properties as never}).eq("project_id",projectId).eq("id",entry.id).eq("type","instrument").eq("updated_at",baseline.current??entry.updated_at).select("*").maybeSingle();
   if(result.error||!result.data)throw new Error("Instrument changed elsewhere or could not be saved. Your draft is retained; reopen the instrument to load the latest version.");
   baseline.current=result.data.updated_at;qc.setQueryData(qk.entry(entry.id),result.data);await qc.invalidateQueries({queryKey:qk.lore(projectId)});setSaved(snapshot);setNotice("Instrument saved to lore.");
  }catch(e){setNotice(e instanceof Error?e.message:"Instrument could not be saved.");}finally{running.current=false;setBusy(false);}
 }
 return <div className="space-y-4">
 <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="eyebrow">Instrument designer</p><h2 className="font-display text-2xl">{entry?entry.name:"New fictional instrument"}</h2></div>{entry&&<Button variant="outline" size="sm" asChild><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:entry.id}}>Open full lore</Link></Button>}</div>
 <label className="block text-sm">Instrument name<Input value={name} maxLength={120} readOnly={locked} onChange={e=>setName(e.target.value)} placeholder="E.g. The moonbone lyre"/></label>
 <label className="block text-sm">Description<Textarea value={summary} maxLength={4000} rows={3} readOnly={locked} onChange={e=>setSummary(e.target.value)} placeholder="What makes this instrument unique?"/></label>
 {canEdit&&<InstrumentConcept projectId={projectId} entryId={entry?.id} name={name} summary={summary} properties={properties} entries={entries} disabled={locked} onApply={next=>{setName(next.name);setSummary(next.summary);setProperties(next.properties);}}/>}
 {INSTRUMENT_GROUPS.map((group,i)=><details key={group.name} open={i===0} className="rounded-lg border p-3"><summary className="font-medium cursor-pointer">{group.name}</summary><div className="mt-3 space-y-3">{group.keys.map(key=>{const field=INSTRUMENT_FIELDS.find(f=>f.key===key)!;const value=loreFact(properties,key);return <label key={key} className="block text-sm">{key}<span className="block text-xs text-muted-foreground">{field.hint}</span>{key==="Instrument family"?<><select className="w-full min-h-11 rounded-md border bg-background p-2 mt-1" disabled={locked} value={INSTRUMENT_FAMILIES.some(f=>f===value)?value:""} onChange={e=>setProperties(p=>setLoreFact(p,key,e.target.value))}><option value="">Choose a family or enter your own</option>{INSTRUMENT_FAMILIES.map(f=><option key={f}>{f}</option>)}</select><Input aria-label="Custom instrument family" className="mt-1" value={value} readOnly={locked} onChange={e=>setProperties(p=>setLoreFact(p,key,e.target.value))}/></>:<Textarea rows={3} maxLength={2500} className="mt-1" value={value} readOnly={locked} onChange={e=>setProperties(p=>setLoreFact(p,key,e.target.value))}/>}</label>;})}</div></details>)}
 <InstrumentTuning family={loreFact(properties,"Instrument family")} disabled={locked} onUse={value=>{if(loreFact(properties,"Tuning & range")&&!window.confirm("Replace existing tuning notes?"))return;setProperties(p=>setLoreFact(p,"Tuning & range",value));}}/>
 <InstrumentSoundDesigner projectId={projectId} name={name} properties={properties} disabled={locked} onChange={setProperties}/>
 {entry?<InstrumentArtwork projectId={projectId} entry={entry} name={name} summary={summary} properties={properties} disabled={locked} dirty={dirty} onChange={setProperties}/>:<InstrumentVisualBrief name={name} summary={summary} properties={properties}/>}
 <details className="rounded border p-3"><summary className="text-sm font-medium">Lyria sound audition prompt</summary><p className="mt-2 text-xs text-muted-foreground whitespace-pre-wrap break-words">{instrumentLyriaPrompt(properties,name||"Unnamed instrument")}</p><p className="mt-2 text-xs text-muted-foreground">Lyria interprets your instrument as music; it does not produce an exact sampled synthesizer or isolated effects model.</p></details>
 {canEdit&&<div className="flex flex-wrap gap-2"><Button disabled={busy||!name.trim()||(!!entry&&!dirty)} onClick={save}>{busy?"Saving…":entry?"Save instrument":"Create instrument"}</Button>{entry&&<Button variant="outline" disabled={busy||dirty} onClick={()=>onMusic(entry.id)}>Compose & audition</Button>}</div>}
 {dirty&&<p className="text-xs text-muted-foreground">Unsaved design changes. Save before switching tools.</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
 </div>;
}
function AudioSubject({projectId,entry,entries,tool,canEdit}:{projectId:string;entry:LoreEntry;entries:LoreEntry[];tool:Tool;canEdit:boolean}){
 const qc=useQueryClient(),[properties,setProperties]=useState(()=>loreProperties(entry.properties)),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const baseline=useRef(entry.updated_at),running=useRef(false),[saved,setSaved]=useState(JSON.stringify(properties));
 async function save(){if(!canEdit||running.current)return;running.current=true;setBusy(true);setNotice("");try{
  const result=await supabase.from("lore_entries").update({properties:properties as never}).eq("id",entry.id).eq("project_id",projectId).eq("updated_at",baseline.current).select("*").maybeSingle();
  if(result.error||!result.data)throw new Error("The lore entry has changed elsewhere. Your unsaved audio settings are retained.");
  baseline.current=result.data.updated_at;qc.setQueryData(qk.entry(entry.id),result.data);await qc.invalidateQueries({queryKey:qk.lore(projectId)});setSaved(JSON.stringify(properties));setNotice("Audio settings saved to lore.");
 }catch(e){setNotice(e instanceof Error?e.message:"Unable to save audio settings.");}finally{running.current=false;setBusy(false);}}
 const dirty=saved!==JSON.stringify(properties),source=readSceneSeed(entry.properties),isScene=["story","event"].includes(entry.type);
 return <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-2xl break-words">{entry.name}</h2><Button variant="outline" size="sm" asChild><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:entry.id}}>Open lore</Link></Button></div>
 {isScene&&<div className="flex flex-wrap gap-2"><Button asChild variant="outline" size="sm"><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:entry.id}} hash="scene-studio">Return to scene</Link></Button>{source.bookId&&source.chapterId&&<Button asChild variant="outline" size="sm"><Link to="/p/$projectId/write" params={{projectId}} search={{book:source.bookId,chapter:source.chapterId}}>Return to source chapter</Link></Button>}</div>}
 {tool==="voices"?<CharacterVoice projectId={projectId} entryId={entry.id} properties={properties} readOnly={!canEdit||busy} onChange={setProperties}/>:tool==="sounds"?<SoundForge projectId={projectId} entryId={entry.id} name={entry.name} type={entry.type} summary={entry.summary} properties={properties} entries={entries} readOnly={!canEdit||busy} onChange={setProperties}/>:<MusicForge projectId={projectId} entryId={entry.id} name={entry.name} summary={entry.summary} properties={properties} entries={entries} readOnly={!canEdit||busy} onChange={setProperties} instrument={entry.type==="instrument"}/>}
 {canEdit&&<div className="sticky bottom-0 border-t bg-card py-3 space-y-1"><Button disabled={!dirty||busy} onClick={save}>{busy?"Saving…":"Save audio settings to lore"}</Button>{dirty&&<p className="text-xs text-muted-foreground">Review and save these settings before leaving the tool.</p>}{notice&&<p role="status" className="text-xs">{notice}</p>}</div>}</div>;
}
function AudioNarration({projectId,entries,canEdit,initialBook,initialChapter}:{projectId:string;entries:LoreEntry[];canEdit:boolean;initialBook?:string;initialChapter?:string}){
 const [bookId,setBook]=useState(initialBook??""),[chapterId,setChapter]=useState(initialBook?initialChapter??"":"");
 const books=useQuery({queryKey:["audio-books",projectId],queryFn:async()=>{const r=await supabase.from("manuscripts").select("id,title").eq("project_id",projectId).order("sort_order");if(r.error)throw r.error;return r.data;}});
 const chapters=useQuery({queryKey:["audio-chapters",projectId,bookId],enabled:!!bookId,queryFn:async()=>{const r=await supabase.from("chapters").select("id,title").eq("project_id",projectId).eq("manuscript_id",bookId).order("sort_order");if(r.error)throw r.error;return r.data;}});
 const chapter=(chapters.data??[]).find(c=>c.id===chapterId);
 const validBook=(books.data??[]).some(b=>b.id===bookId);
 return <section className="rounded-xl border bg-card p-4 space-y-3"><h2 className="font-display text-2xl">Narration Studio</h2><p className="text-sm text-muted-foreground">Choose a saved chapter to narrate. Edit the manuscript in Writing Studio; this workspace never changes your text.</p>{books.isError||chapters.isError?<p role="alert" className="text-sm text-destructive">Unable to load manuscripts.</p>:null}
 <label className="block text-sm">Book<select className="min-h-11 w-full rounded border bg-background p-2" value={bookId} onChange={e=>{setBook(e.target.value);setChapter("");}}><option value="">Choose a book</option>{(books.data??[]).map(b=><option key={b.id} value={b.id}>{b.title}</option>)}</select></label>
 <label className="block text-sm">Chapter<select className="min-h-11 w-full rounded border bg-background p-2" value={chapterId} disabled={!bookId||chapters.isPending} onChange={e=>setChapter(e.target.value)}><option value="">Choose a chapter</option>{(chapters.data??[]).map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
 <Button variant="outline" asChild><Link to="/p/$projectId/write" params={{projectId}} search={{book:validBook?bookId:undefined,chapter:validBook?chapter?.id:undefined}}>Open Writing Studio</Link></Button>
 {validBook&&chapter&&canEdit&&<NarrationStudio key={chapter.id} projectId={projectId} chapterId={chapter.id} lore={entries} selection={()=>""} openRequest={0} beforeGenerate={async()=>true}/>}
 {!canEdit&&<p className="text-xs text-muted-foreground">Only world editors can generate recordings.</p>}</section>;
}
