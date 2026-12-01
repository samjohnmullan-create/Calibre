import {useEffect,useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {SparkButton} from "@/components/ek/SparkButton";
import {supabase} from "@/integrations/supabase/client";
import {useSignedUrl,type LoreEntry,type Property} from "@/lib/ek/api";
import {galleryKey} from "@/lib/ek/lore-gallery";
import {streamImage} from "@/lib/ek/ai/stream-image";
import {lifeStages} from "@/lib/ek/character-evolution";
import {wardrobeLibrary,wardrobeAssetKind} from "@/lib/ek/smart-wardrobe";
import {getCloudArtworkModel} from "@/lib/ek/ai/cloud-artwork-models";
import {identityValue} from "@/lib/ek/character-identity";
import {POSE_FIELDS,type PosePlan} from "@/lib/ek/pose-studio";
import {readScene,saveScene,sceneSchema,newSceneMember,sceneReferenceError,sceneReferenceCount,SCENE_MODELS,SCENE_LOCATIONS,SCENE_POSITIONS,type ScenePlan,type SceneMember} from "@/lib/ek/scene-studio";
function Thumb({path}:{path?:string|null}){const {data:url}=useSignedUrl(path??null);return url?<img src={url} alt="" loading="lazy" className="h-16 w-12 rounded border object-contain"/>:null;}
export function SceneStudio({projectId,entryId,properties,entries,readOnly,onChange,onBeforeGenerate}:{projectId:string;entryId:string;properties:Property[];entries:LoreEntry[];readOnly:boolean;onChange:(p:Property[])=>void;onBeforeGenerate:()=>Promise<void>}){
 const [plan,setPlan]=useState(()=>readScene(properties)),[year,setYear]=useState(()=>String(readScene(properties).year??""));
 const [pick,setPick]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[preview,setPreview]=useState(""),[saving,setSaving]=useState(false);
 const [approvedPlan,setApprovedPlan]=useState("");
 const qc=useQueryClient();
 const people=entries.filter(e=>e.project_id===projectId&&!e.is_secret&&["character","ruler"].includes(e.type)).sort((a,b)=>a.name.localeCompare(b.name));
 const places=entries.filter(e=>e.project_id===projectId&&!e.is_secret&&(SCENE_LOCATIONS as readonly string[]).includes(e.type)).sort((a,b)=>a.name.localeCompare(b.name));
 const outfits=wardrobeLibrary(entries,projectId).filter(e=>wardrobeAssetKind(e.properties)==="outfit");
 const referenceError=sceneReferenceError(plan);
 const disabled=readOnly||busy||saving;
 const currentPlan=()=>sceneSchema.parse({...plan,year:year.trim()?Number(year):undefined});
 const saved=JSON.stringify(readScene(properties))===JSON.stringify({...plan,year:year.trim()?Number(year):undefined});
 function edit(p:ScenePlan){setPlan(p);setError("");setPreview("");setApprovedPlan("");}
 function member(index:number,patch:Partial<SceneMember>){edit({...plan,cast:plan.cast.map((m,i)=>i===index?{...m,...patch}:m)});}
 function save(){try{const next=currentPlan();onChange(saveScene(properties,next));setError("");}catch(e){setError("Check the cast, year and scene details before saving.");}}
 async function generate(){setBusy(true);setError("");setPreview("");try{
 const next=currentPlan();if(!saved)throw new Error("Save the scene plan first.");if(referenceError)throw new Error(referenceError);
 await onBeforeGenerate();
 const {data}=await supabase.auth.getSession();if(!data.session)throw new Error("Sign in again.");
 let final="";
 await streamImage("/api/generate-artwork",{project_id:projectId,entry_id:entryId,sceneStudio:true},(image,done)=>{if(done)final=image;},undefined,{Authorization:"Bearer "+data.session.access_token});
 if(!final)throw new Error("Spark returned no scene.");
 setPreview(final);setApprovedPlan(JSON.stringify(next));
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function saveImage(){if(!preview||!approvedPlan)return;setSaving(true);setError("");let path="";try{
 const blob=await (await fetch(preview)).blob();
 const ext=blob.type==="image/webp"?"webp":blob.type==="image/jpeg"?"jpg":"png";
 path=projectId+"/gallery/"+entryId+"/scene-"+crypto.randomUUID()+"."+ext;
 const up=await supabase.storage.from("project-files").upload(path,blob,{contentType:blob.type});if(up.error)throw up.error;
 const {error}=await supabase.from("lore_gallery_images").insert({project_id:projectId,lore_entry_id:entryId,storage_path:path,caption:"Scene Studio · "+plan.medium+" · "+plan.cast.length+" cast members"});if(error)throw error;
 await qc.invalidateQueries({queryKey:galleryKey(entryId)});setPreview("");setApprovedPlan("");
 }catch(e){if(path)await supabase.storage.from("project-files").remove([path]);setError((e as Error).message);}finally{setSaving(false);}}
 const selectClass="mt-1 w-full min-h-10 rounded border bg-background p-2 text-sm";
 return <section className="space-y-3">
 <p className="text-xs text-muted-foreground">Compose a scene with up to four established characters. Save the plan first, then generate and review artwork. Only the story or event gallery receives the approved image; individual character dossiers stay unchanged.</p>
 <fieldset disabled={disabled} className="space-y-3">
 <label className="block text-sm">Generation engine<select className={selectClass} value={plan.model} onChange={e=>edit({...plan,model:e.target.value as ScenePlan["model"]})}>{SCENE_MODELS.map(id=><option key={id} value={id}>{getCloudArtworkModel(id)?.label}</option>)}</select></label>
 <p className="text-xs text-muted-foreground">Reference slots: {sceneReferenceCount(plan)} / {getCloudArtworkModel(plan.model)?.maxReferences} · foreground generation</p>
 <div className="rounded border p-2"><p className="text-xs font-medium mb-2">Cast placement (viewer perspective)</p><div className="grid grid-cols-3 gap-1">{SCENE_POSITIONS.slice().reverse().reverse().map(position=><div key={position} className="min-h-16 rounded border bg-muted/20 p-1 text-xs"><p className="text-[10px] text-muted-foreground">{position}</p>{plan.cast.filter(m=>m.position===position).map(m=><p key={m.entryId} className="break-words font-medium">{people.find(p=>p.id===m.entryId)?.name??"Unavailable"}</p>)}</div>)}</div></div>
 <div className="flex gap-2"><select className={selectClass} value={pick} onChange={e=>setPick(e.target.value)}><option value="">Add a cast member</option>{people.filter(p=>!plan.cast.some(m=>m.entryId===p.id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><Button type="button" disabled={!pick||plan.cast.length>=4} onClick={()=>{edit({...plan,cast:[...plan.cast,newSceneMember(pick,plan.cast.length)]});setPick("");}}>Add</Button></div>
 {plan.cast.map((m,i)=>{const person=people.find(p=>p.id===m.entryId);const stages=lifeStages(person?.properties);return <details key={m.entryId} className="space-y-2 rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Cast {i+1} · {person?.name??"Unavailable character"}</summary><div className="flex items-center gap-2"><Thumb path={identityValue(person?.properties,"_identity_face")||person?.cover_path}/><label className="flex gap-2 text-xs"><input type="checkbox" checked={m.useIdentity} onChange={e=>member(i,{useIdentity:e.target.checked})}/>Use primary face or cover</label></div>
 <label className="block text-xs">Position<select className={selectClass} value={m.position} onChange={e=>member(i,{position:e.target.value as SceneMember["position"]})}>{SCENE_POSITIONS.map(v=><option key={v}>{v}</option>)}</select></label>
 <label className="block text-xs">Life stage<select className={selectClass} value={m.lifeStageId??""} onChange={e=>member(i,{lifeStageId:e.target.value||undefined})}><option value="">Current appearance</option>{stages.map(s=><option key={s.id} value={s.id}>{s.name} · age {s.age}</option>)}</select></label>
 <label className="block text-xs">Wardrobe<select className={selectClass} value={m.outfitId??""} onChange={e=>member(i,{outfitId:e.target.value||undefined})}><option value="">Current recorded clothing</option>{outfits.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
 <label className="block text-xs">Action / interaction<Textarea rows={2} maxLength={400} value={m.action} onChange={e=>member(i,{action:e.target.value})} placeholder="Talking to cast 2, holding a lantern…"/></label>
 <details className="rounded border p-2"><summary className="text-xs cursor-pointer">Individual pose and expression</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">{POSE_FIELDS.filter(f=>f.key!=="framing"&&f.key!=="camera").map(f=><label key={f.key} className="block text-xs">{f.label}<select className={selectClass} value={m.pose[f.key]} onChange={e=>member(i,{pose:{...m.pose,[f.key]:e.target.value} as PosePlan})}>{f.values.map(v=><option key={v}>{v}</option>)}</select></label>)}</div></details>
 <Button type="button" size="sm" variant="ghost" onClick={()=>edit({...plan,cast:plan.cast.filter(p=>p.entryId!==m.entryId)})}>Remove cast member</Button>
 </details>;})}
 <label className="block text-sm">Location<select className={selectClass} value={plan.locationId??""} onChange={e=>edit({...plan,locationId:e.target.value||undefined,locationReference:false})}><option value="">Use written scene direction</option>{places.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 {plan.locationId&&<label className="flex gap-2 text-xs"><input type="checkbox" checked={plan.locationReference} disabled={!places.find(p=>p.id===plan.locationId)?.cover_path} onChange={e=>edit({...plan,locationReference:e.target.checked})}/>Use location cover as an additional reference</label>}
 <label className="block text-xs">World year (optional)<Input type="number" step={1} value={year} onChange={e=>{setYear(e.target.value);setPreview("");setApprovedPlan("");}}/></label>
 <div className="grid gap-2 sm:grid-cols-2">{([{key:"medium",values:["Cinematic illustration","Photorealistic","Oil painting","Watercolour","Graphic novel","Concept art"]},{key:"camera",values:["Wide establishing shot","Full-body group shot","Medium group shot","Over-the-shoulder","Low-angle wide shot","High-angle wide shot"]},{key:"lighting",values:["Automatic","Daylight","Golden hour","Moonlight","Candlelight","Overcast","Dramatic directional light"]},{key:"format",values:["landscape","portrait","square"]}] as const).map(f=><label key={f.key} className="block text-xs capitalize">{f.key}<select className={selectClass} value={plan[f.key]} onChange={e=>edit({...plan,[f.key]:e.target.value} as ScenePlan)}>{f.values.map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
 <label className="block text-sm">Scene direction<Textarea rows={4} maxLength={1800} value={plan.direction} onChange={e=>edit({...plan,direction:e.target.value})} placeholder="Describe the encounter, environment, mood and interactions…"/></label>
 </fieldset>
 {referenceError&&<p role="alert" className="text-xs text-destructive">{referenceError}</p>}
 {!readOnly&&<div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={disabled||saved||!plan.cast.length} onClick={save}>Save scene plan</Button><SparkButton actions={["cover"]} variant="spark" disabled={disabled||!saved||!plan.cast.length||!!referenceError} onClick={()=>void generate()}>{busy?"Generating scene…":"Generate scene"}</SparkButton></div>}
 {preview&&<div className="space-y-2"><img src={preview} alt="Generated scene for review" className="max-h-96 w-full rounded border object-contain"/><Button type="button" disabled={saving||busy||readOnly} onClick={()=>void saveImage()}>{saving?"Saving…":"Approve & save to scene gallery"}</Button></div>}
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </section>;
}
