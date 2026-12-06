import {SparkContextInspector} from "@/components/ek/SparkContextInspector";
import {Link,useNavigate} from "@tanstack/react-router";
import {initialScenePlan,readSceneSeed} from "@/lib/ek/studio-handoff";
import { SparkSelect } from "./SparkGenerationControls";
import {SceneContinuity,StoryboardReview} from "./SceneContinuity";
import {SceneMemoryPicker} from "./SceneMemoryPicker";
import {SceneStage} from "./SceneStage";
import {useEffect,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {sceneDateRealm,sceneCharacterYear,memoryEventsInCharacterCalendar} from "@/lib/ek/scene-chronology";
import {calendarForRealm} from "@/lib/ek/chronology";
import {formatYear,parseCalendarYear} from "@/lib/ek/calendar";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {SparkButton} from "@/components/ek/SparkButton";
import {supabase} from "@/integrations/supabase/client";
import {useSignedUrl,useRealms,type LoreEntry,type Property} from "@/lib/ek/api";
import {galleryKey,useLoreGallery} from "@/lib/ek/lore-gallery";
import {streamImage} from "@/lib/ek/ai/stream-image";
import {readMemories} from "@/lib/ek/character-memories";
import {lifeStages,recordedStageAtYear} from "@/lib/ek/character-evolution";
import {wardrobeLibrary,wardrobeAssetKind} from "@/lib/ek/smart-wardrobe";
import {getCloudArtworkModel} from "@/lib/ek/ai/cloud-artwork-models";
import {identityValue} from "@/lib/ek/character-identity";
import {POSE_FIELDS,type PosePlan} from "@/lib/ek/pose-studio";
import {readScene,saveScene,sceneSchema,newSceneMember,sceneReferenceError,sceneReferenceCount,SCENE_MODELS,SCENE_LOCATIONS,SCENE_POSITIONS,SCENE_WEATHER,SCENE_TIMES,SCENE_ATMOSPHERES,readStoryboard,writeStoryboard,sceneFingerprint,type ScenePlan,type SceneMember,type StoryboardShot} from "@/lib/ek/scene-studio";
function Thumb({path}:{path?:string|null}){const {data:url}=useSignedUrl(path??null);return url?<img src={url} alt="" loading="lazy" className="h-16 w-12 rounded border object-contain"/>:null;}
export function SceneStudio({projectId,entryId,properties,entries,readOnly,onChange,onBeforeGenerate}:{projectId:string;entryId:string;properties:Property[];entries:LoreEntry[];readOnly:boolean;onChange:(p:Property[])=>void;onBeforeGenerate:()=>Promise<void>}){
 const [plan,setPlan]=useState(()=>initialScenePlan(properties,entries,projectId)),[year,setYear]=useState(()=>String(initialScenePlan(properties,entries,projectId).year??""));
 const source=readSceneSeed(properties),navigate=useNavigate();
 const [handoffBusy,setHandoffBusy]=useState(false);
 const [pick,setPick]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[preview,setPreview]=useState(""),[saving,setSaving]=useState(false);
 const [approvedPlan,setApprovedPlan]=useState("");
 const [propPick,setPropPick]=useState(""),[shotName,setShotName]=useState(""),[activeShot,setActiveShot]=useState("");
 const shots=readStoryboard(properties);
 const {data:gallery=[],isPending:galleryLoading,error:galleryError}=useLoreGallery(projectId,entryId);
 const artefacts=entries.filter(e=>e.project_id===projectId&&!e.is_secret&&e.type==="artefact").sort((a,b)=>a.name.localeCompare(b.name));
 const qc=useQueryClient();
 const people=entries.filter(e=>e.project_id===projectId&&!e.is_secret&&["character","ruler"].includes(e.type)).sort((a,b)=>a.name.localeCompare(b.name));
 const places=entries.filter(e=>e.project_id===projectId&&!e.is_secret&&(SCENE_LOCATIONS as readonly string[]).includes(e.type)).sort((a,b)=>a.name.localeCompare(b.name));
 const outfits=wardrobeLibrary(entries,projectId).filter(e=>wardrobeAssetKind(e.properties)==="outfit");
 const {data:realms=[],isLoading:realmLoading,isError:realmError}=useRealms(projectId);
 const clockData=useQuery({queryKey:["scene-chronology",projectId],queryFn:async()=>{
  const [a,c]=await Promise.all([supabase.from("chronology_anchors").select("*").eq("project_id",projectId),supabase.from("calendars").select("*").eq("project_id",projectId).order("created_at")]);
  if(a.error)throw a.error;if(c.error)throw c.error;return {anchors:a.data,calendars:c.data};
 }});
 const realmIds=realms.map(r=>r.id),anchors=clockData.data?.anchors??[];
 const yearRealm=sceneDateRealm(realmIds,plan.yearRealmId,places.find(p=>p.id===plan.locationId)?.realm_id,entries.find(e=>e.id===entryId)?.realm_id);
 const yearCal=calendarForRealm(clockData.data?.calendars??[],yearRealm);
 const parsedYear=year.trim()?parseCalendarYear(year,yearCal):undefined;
 const clockReady=!realmLoading&&!realmError&&!clockData.isLoading&&!clockData.isError;
 const clock={realmIds,anchors,sceneRealmId:yearRealm,year:parsedYear===null?undefined:parsedYear};
 const referenceError=sceneReferenceError(plan);
 const disabled=readOnly||busy||saving||handoffBusy;
 const currentPlan=()=>{if(parsedYear===null)throw new Error("Enter a valid local year.");if(year.trim()&&(!clockReady||realmIds.length>1&&!yearRealm||plan.yearRealmId&&!yearRealm))throw new Error("Choose an available scene calendar.");return sceneSchema.parse({...plan,year:parsedYear,yearRealmId:year.trim()?(yearRealm??undefined):undefined});};
 const candidate=sceneSchema.safeParse({...plan,year:parsedYear===null?NaN:parsedYear,yearRealmId:year.trim()?(yearRealm??undefined):undefined});
 const saved=candidate.success&&JSON.stringify(readScene(properties))===JSON.stringify(candidate.data);
 function edit(p:ScenePlan){setPlan(p);setError("");setPreview("");setApprovedPlan("");}
 function member(index:number,patch:Partial<SceneMember>){edit({...plan,cast:plan.cast.map((m,i)=>i===index?{...m,...patch}:m)});}
 function save(){try{const next=currentPlan();onChange(saveScene(properties,next));setPlan(next);setError("");}catch(e){setError("Check the cast, year and scene details before saving.");}}
 function saveShot(replace=false){try{const next=currentPlan(),name=shotName.trim();if(!name)throw new Error("Name this storyboard shot.");const id=replace&&activeShot?activeShot:crypto.randomUUID();const shot={id,name,plan:next};const updated=replace?shots.map(s=>s.id===id?shot:s):[...shots,shot];onChange(writeStoryboard(properties,updated));setActiveShot(id);setError("");}catch(e){setError((e as Error).message);}}
 function loadShot(s:StoryboardShot){edit(s.plan);setYear(String(s.plan.year??""));setActiveShot(s.id);setShotName(s.name);}
 function moveShot(id:string,delta:number){const next=[...shots],i=next.findIndex(s=>s.id===id),j=i+delta;if(i<0||j<0||j>=next.length)return;[next[i],next[j]]=[next[j],next[i]];onChange(writeStoryboard(properties,next));}
 async function generate(){setBusy(true);setError("");setPreview("");try{
 const next=currentPlan();if(!saved)throw new Error("Save the scene plan first.");if(referenceError)throw new Error(referenceError);
 await onBeforeGenerate();
 const {data}=await supabase.auth.getSession();if(!data.session)throw new Error("Sign in again.");
 let final="";
 await streamImage("/api/generate-artwork",{project_id:projectId,entry_id:entryId,sceneStudio:true},(image,done)=>{if(done)final=image;},undefined,{Authorization:"Bearer "+data.session.access_token});
 if(!final)throw new Error("Spark returned no scene.");
 setPreview(final);setApprovedPlan(JSON.stringify({plan:next,shot:shots.find(s=>s.id===activeShot&&sceneFingerprint(s.plan)===sceneFingerprint(next))?.id??null}));
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function saveImage(){if(!preview||!approvedPlan)return;setSaving(true);setError("");let path="";try{
 const blob=await (await fetch(preview)).blob();
 const ext=blob.type==="image/webp"?"webp":blob.type==="image/jpeg"?"jpg":"png";
 path=projectId+"/gallery/"+entryId+"/scene-"+crypto.randomUUID()+"."+ext;
 const up=await supabase.storage.from("project-files").upload(path,blob,{contentType:blob.type});if(up.error)throw up.error;
 const {error}=await supabase.from("lore_gallery_images").insert({project_id:projectId,lore_entry_id:entryId,storage_path:path,caption:(()=>{const approved=JSON.parse(approvedPlan) as {plan:ScenePlan;shot:string|null};return "Scene Studio · "+approved.plan.medium+" · "+approved.plan.cast.length+" cast members"+(approved.shot?" · Shot "+approved.shot:"");})()});if(error)throw error;
 await qc.invalidateQueries({queryKey:galleryKey(entryId)});setPreview("");setApprovedPlan("");
 }catch(e){if(path)await supabase.storage.from("project-files").remove([path]);setError((e as Error).message);}finally{setSaving(false);}}
 const selectClass="mt-1 w-full min-h-10 rounded border bg-background p-2 text-sm";
 return <section className="space-y-3">
 <p className="text-xs text-muted-foreground">Compose a scene with up to four established characters. Save the plan first, then generate and review artwork. Only the story or event gallery receives the approved image; individual character dossiers stay unchanged.</p>
 <SparkContextInspector open scope="selected" description="Spark resolves current lore and validates reference images on the server at generation time. This is not the final compiled prompt." rows={[{label:"Engine",value:getCloudArtworkModel(plan.model)?.label??plan.model},{label:"Provider estimate",value:getCloudArtworkModel(plan.model)?.price??"See generation button"},{label:"Reference slots",value:sceneReferenceCount(plan)+" / "+(getCloudArtworkModel(plan.model)?.maxReferences??0)},{label:"Destination",value:"Scene gallery after approval"}]}><div className="space-y-2 text-xs"><p>Scene date: {yearRealm?realms.find(r=>r.id===yearRealm)?.name+" · ":""}{parsedYear!=null?formatYear(parsedYear,yearCal):year||"Unspecified"}</p><p>Location: {places.find(p=>p.id===plan.locationId)?.name??"Written direction"}{plan.locationReference?" · cover requested":""}</p>{plan.cast.map(m=>{const person=people.find(p=>p.id===m.entryId);return <p key={m.entryId}>{person?.name??"Unavailable cast member"} · {m.useIdentity?"identity image requested":"lore only"} · {m.lifeStageId?"historical life stage":"current appearance"} · {m.memoryIds.length} memories</p>;})}<p>Props: {plan.props.map(p=>artefacts.find(e=>e.id===p.entryId)?.name??"Unavailable").join(", ")||"None"}</p>{plan.continuity&&<p>Previous storyboard image requested.</p>}{source.bookId&&source.chapterId&&<Button asChild variant="outline" size="sm"><Link to="/p/$projectId/write" params={{projectId}} search={{book:source.bookId,chapter:source.chapterId}}>Return to source chapter</Link></Button>}</div></SparkContextInspector>
 <fieldset disabled={disabled} className="space-y-3">
 <SparkSelect label="Generation engine" value={plan.model} disabled={disabled} onChange={value=>edit({...plan,model:value as ScenePlan["model"]})} hint={getCloudArtworkModel(plan.model)?.price}>{SCENE_MODELS.map(id=><option key={id} value={id}>{getCloudArtworkModel(id)?.label}</option>)}</SparkSelect>
 <p className="text-xs text-muted-foreground">Reference slots: {sceneReferenceCount(plan)} / {getCloudArtworkModel(plan.model)?.maxReferences} · foreground generation</p>
 <SceneStage plan={plan} entries={entries.filter(e=>e.project_id===projectId&&!e.is_secret)} onChange={edit} disabled={disabled}/>
 <div className="flex gap-2"><select className={selectClass} value={pick} onChange={e=>setPick(e.target.value)}><option value="">Add a cast member</option>{people.filter(p=>!plan.cast.some(m=>m.entryId===p.id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><Button type="button" disabled={!pick||plan.cast.length>=4} onClick={()=>{edit({...plan,cast:[...plan.cast,newSceneMember(pick,plan.cast.length)]});setPick("");}}>Add</Button></div>
 {plan.cast.map((m,i)=>{const person=people.find(p=>p.id===m.entryId);const stages=lifeStages(person?.properties);const life=stages.find(s=>s.id===m.lifeStageId);const localYear=clockReady?sceneCharacterYear(clock,person?.realm_id):null;const recorded=localYear!==null&&localYear!==undefined?recordedStageAtYear(person?.properties,Math.floor(localYear)):undefined;const localEvents=memoryEventsInCharacterCalendar(entries,person?.realm_id,realmIds,anchors);return <details key={m.entryId} className="space-y-2 rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Cast {i+1} · {person?.name??"Unavailable character"}</summary><div className="flex items-center gap-2"><Thumb path={identityValue(person?.properties,"_identity_face")||person?.cover_path}/><label className="flex gap-2 text-xs"><input type="checkbox" checked={m.useIdentity} onChange={e=>member(i,{useIdentity:e.target.checked})}/>Use primary face or cover</label></div>
 <label className="block text-xs">Position<select className={selectClass} value={m.position} onChange={e=>member(i,{position:e.target.value as SceneMember["position"],placement:undefined})}>{SCENE_POSITIONS.map(v=><option key={v}>{v}</option>)}</select></label>
 <label className="block text-xs">Life stage<select className={selectClass} value={m.lifeStageId??""} onChange={e=>member(i,{lifeStageId:e.target.value||undefined,memoryIds:[]})}><option value="">Current appearance</option>{stages.map(s=><option key={s.id} value={s.id}>{s.name} · age {s.age}{s.year===undefined?"":" · Year "+s.year}</option>)}</select></label>{recorded&&recorded.id!==m.lifeStageId&&<Button type="button" size="sm" variant="outline" onClick={()=>member(i,{lifeStageId:recorded.id,memoryIds:[]})}>Use recorded appearance: {recorded.name}</Button>}{localYear===null&&year.trim()&&<p role="alert" className="text-xs text-destructive">The character has no confirmed calendar conversion for this scene. Review their world assignment or anchors.</p>}{localYear!==null&&localYear!==undefined&&life?.year!==undefined&&life.year>localYear&&<p role="alert" className="text-xs text-destructive">Selected life stage occurs after the scene.</p>}
 <SceneMemoryPicker memories={readMemories(person?.properties)} when={{year:localYear===null?undefined:localYear??life?.year,age:life?.age,historical:!!life||!!year.trim()}}
   events={localYear===null?[]:localEvents} projectId={projectId} scene={{entryId,locationId:plan.locationId,location:places.find(p=>p.id===plan.locationId)?.name,direction:plan.direction,action:m.action}}
   selected={m.memoryIds} onChange={memoryIds=>member(i,{memoryIds})}/>
 <label className="block text-xs">Wardrobe<select className={selectClass} value={m.outfitId??""} onChange={e=>member(i,{outfitId:e.target.value||undefined})}><option value="">Current recorded clothing</option>{outfits.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
 <label className="block text-xs">Action / interaction<Textarea rows={2} maxLength={400} value={m.action} onChange={e=>member(i,{action:e.target.value})} placeholder="Talking to cast 2, holding a lantern…"/></label>
 <details className="rounded border p-2"><summary className="text-xs cursor-pointer">Individual pose and expression</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">{POSE_FIELDS.filter(f=>f.key!=="framing"&&f.key!=="camera").map(f=><label key={f.key} className="block text-xs">{f.label}<select className={selectClass} value={m.pose[f.key]} onChange={e=>member(i,{pose:{...m.pose,[f.key]:e.target.value} as PosePlan})}>{f.values.map(v=><option key={v}>{v}</option>)}</select></label>)}</div></details>
 <Button type="button" size="sm" variant="ghost" onClick={()=>edit({...plan,cast:plan.cast.filter(p=>p.entryId!==m.entryId)})}>Remove cast member</Button>
 </details>;})}
 <details className="space-y-2 rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Lore-linked props · {plan.props.length}/8</summary><p className="text-xs text-muted-foreground">Add existing artefacts to the scene. Their lore and stage positions guide Spark; prop artwork does not consume an image reference slot.</p><div className="flex gap-2"><select className={selectClass} value={propPick} onChange={e=>setPropPick(e.target.value)}><option value="">Choose artefact</option>{artefacts.filter(e=>!plan.props.some(p=>p.entryId===e.id)).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select><Button type="button" disabled={!propPick||plan.props.length>=8} onClick={()=>{edit({...plan,props:[...plan.props,{entryId:propPick,placement:{x:50,y:70,scale:100},notes:""}]});setPropPick("");}}>Add</Button></div>{plan.props.map(p=><div key={p.entryId} className="rounded border p-2 space-y-1"><p className="text-sm font-medium">{artefacts.find(e=>e.id===p.entryId)?.name??"Unavailable artefact"}</p><Textarea rows={2} maxLength={300} value={p.notes} placeholder="Held by cast 1, placed on a table…" onChange={e=>edit({...plan,props:plan.props.map(x=>x.entryId===p.entryId?{...x,notes:e.target.value}:x)})}/><Button type="button" size="sm" variant="ghost" onClick={()=>edit({...plan,props:plan.props.filter(x=>x.entryId!==p.entryId)})}>Remove prop</Button></div>)}</details>
 <label className="block text-sm">Location<select className={selectClass} value={plan.locationId??""} onChange={e=>edit({...plan,locationId:e.target.value||undefined,locationReference:false})}><option value="">Use written scene direction</option>{places.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 {plan.locationId&&<label className="flex gap-2 text-xs"><input type="checkbox" checked={plan.locationReference} disabled={!places.find(p=>p.id===plan.locationId)?.cover_path} onChange={e=>edit({...plan,locationReference:e.target.checked})}/>Use location cover as an additional reference</label>}
 <div className="grid grid-cols-2 gap-2"><label className="min-w-0 text-xs">Date calendar<select className={selectClass} value={plan.yearRealmId??""} onChange={e=>edit({...plan,yearRealmId:e.target.value||undefined})}><option value="">Use scene location / lore realm</option>{plan.yearRealmId&&!realmIds.includes(plan.yearRealmId)&&<option value={plan.yearRealmId}>Unavailable world</option>}{realms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label className="min-w-0 text-xs">Local year (optional)<Input value={year} onChange={e=>{setYear(e.target.value);setPreview("");setApprovedPlan("");}} placeholder={yearCal?.year_format==="gregorian"?"1983 AD":"Year"}/></label></div>
 <p className="text-xs text-muted-foreground">{yearRealm?realms.find(r=>r.id===yearRealm)?.name:"Calendar not selected"}{parsedYear!=null?" · "+formatYear(parsedYear,yearCal):""}. Dated character records are compared in their own calendar using saved anchors.</p>{year.trim()&&(!clockReady||realmIds.length>1&&!yearRealm)&&<p className="text-xs text-destructive">Choose a known calendar before generating this dated scene.</p>}
 <div className="grid gap-2 sm:grid-cols-2">{([{key:"medium",values:["Cinematic illustration","Photorealistic","Oil painting","Watercolour","Graphic novel","Concept art"]},{key:"camera",values:["Wide establishing shot","Full-body group shot","Medium group shot","Over-the-shoulder","Low-angle wide shot","High-angle wide shot"]},{key:"lighting",values:["Automatic","Daylight","Golden hour","Moonlight","Candlelight","Overcast","Dramatic directional light"]},{key:"format",values:["landscape","portrait","square"]},{key:"weather",values:SCENE_WEATHER},{key:"timeOfDay",values:SCENE_TIMES},{key:"atmosphere",values:SCENE_ATMOSPHERES}] as const).map(f=><label key={f.key} className="block text-xs capitalize">{f.key}<select className={selectClass} value={plan[f.key]} onChange={e=>edit({...plan,[f.key]:e.target.value} as ScenePlan)}>{f.values.map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
 <SceneContinuity plan={plan} shots={shots} gallery={gallery} activeShot={activeShot} onChange={edit} disabled={disabled||galleryLoading||!!galleryError}/>
 {galleryError&&<p className="text-xs text-destructive">Scene gallery could not be loaded.</p>}
 <label className="block text-sm">Scene direction<Textarea rows={4} maxLength={1800} value={plan.direction} onChange={e=>edit({...plan,direction:e.target.value})} placeholder="Describe the encounter, environment, mood and interactions…"/></label>
 <details className="space-y-2 rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Storyboard & reusable shots · {shots.length}/20</summary><p className="text-xs text-muted-foreground">Save complete compositions as ordered shots. Load a shot, save its current plan, then generate individually. Existing character references and wardrobe selections are reused, not re-generated.</p>{shots.map((s,i)=><div key={s.id} className="flex flex-wrap gap-1 rounded border p-2 items-center"><Button type="button" size="sm" variant={activeShot===s.id?"default":"outline"} className="flex-1 min-w-0 truncate" onClick={()=>loadShot(s)}>{i+1}. {s.name}</Button><Button type="button" size="sm" variant="ghost" aria-label="Move shot earlier" disabled={i===0} onClick={()=>moveShot(s.id,-1)}>↑</Button><Button type="button" size="sm" variant="ghost" aria-label="Move shot later" disabled={i===shots.length-1} onClick={()=>moveShot(s.id,1)}>↓</Button><Button type="button" size="sm" variant="ghost" onClick={()=>{if(window.confirm("Remove this saved shot? Existing gallery images remain.")){onChange(writeStoryboard(properties,shots.filter(x=>x.id!==s.id)));if(activeShot===s.id){setActiveShot("");setShotName("");}}}}>Remove</Button></div>)}<Input value={shotName} maxLength={80} placeholder="Shot name, e.g. Arrival at the castle" onChange={e=>setShotName(e.target.value)}/><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={!shotName.trim()||!plan.cast.length||shots.length>=20} onClick={()=>saveShot()}>Save as new shot</Button>{activeShot&&<Button type="button" size="sm" variant="outline" disabled={!shotName.trim()||!plan.cast.length} onClick={()=>saveShot(true)}>Update selected shot</Button>}</div></details>
 </fieldset>
 <StoryboardReview shots={shots} gallery={gallery} entries={entries.filter(e=>e.project_id===projectId&&!e.is_secret)} disabled={busy||saving||galleryLoading||!!galleryError}/>
 {referenceError&&<p role="alert" className="text-xs text-destructive">{referenceError}</p>}
 {!readOnly&&<div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={disabled||saved||!plan.cast.length} onClick={save}>Save scene plan</Button><SparkButton actions={["cover"]} variant="spark" disabled={disabled||!saved||!plan.cast.length||!!referenceError} onClick={()=>void generate()}>{busy?"Generating scene…":"Generate scene"}</SparkButton></div>}
 {!readOnly&&<Button type="button" variant="outline" size="sm" disabled={disabled||!saved} onClick={()=>{setHandoffBusy(true);void onBeforeGenerate().then(()=>navigate({to:"/p/$projectId/lore",params:{projectId},search:{studio:"audio",subject:entryId}})).catch(()=>setError("Save the scene before opening audio.")).finally(()=>setHandoffBusy(false));}}>Compose scene soundtrack</Button>}
 {preview&&<div className="space-y-2"><img src={preview} alt="Generated scene for review" className="max-h-96 w-full rounded border object-contain"/><Button type="button" disabled={saving||busy||readOnly} onClick={()=>void saveImage()}>{saving?"Saving…":"Approve & save to scene gallery"}</Button></div>}
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </section>;
}
