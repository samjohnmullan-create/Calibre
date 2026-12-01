import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {useSignedUrl,type LoreEntry} from "@/lib/ek/api";
import {supabase} from "@/integrations/supabase/client";
import {approvedShotImages,continuityChanges,storyboardHtml,type ScenePlan,type StoryboardShot,type SceneGalleryItem} from "@/lib/ek/scene-studio";
function Preview({path}:{path:string}){const {data:url}=useSignedUrl(path);return url?<img src={url} alt="Approved storyboard illustration" loading="lazy" className="max-h-64 w-full rounded border object-contain"/>:<p className="text-xs text-muted-foreground">Artwork unavailable or loading</p>;}
export function SceneContinuity({plan,shots,gallery,activeShot,onChange,disabled}:{plan:ScenePlan;shots:StoryboardShot[];gallery:SceneGalleryItem[];activeShot:string;onChange:(p:ScenePlan)=>void;disabled:boolean}){
 const activeIndex=shots.findIndex(s=>s.id===activeShot);
 const sources=shots.filter((s,i)=>s.id!==activeShot&&(activeIndex<0||i<activeIndex)&&approvedShotImages(gallery,s.id).length);
 const source=shots.find(s=>s.id===plan.continuity?.shotId);
 const images=source?approvedShotImages(gallery,source.id):[];
 const image=images.find(g=>g.id===plan.continuity?.imageId);
 return <details className="space-y-2 rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Scene continuity {plan.continuity?"· active":""}</summary>
 <p className="text-xs text-muted-foreground">Choose an approved image from an earlier storyboard shot. It uses one extra reference slot. Current shot settings and canonical identities always take priority.</p>
 <label className="block text-xs">Previous approved shot<select className="mt-1 w-full rounded border bg-background p-2" value={plan.continuity?.shotId??""} disabled={disabled} onChange={e=>{const id=e.target.value,first=approvedShotImages(gallery,id)[0];onChange({...plan,continuity:first?{shotId:id,imageId:first.id,mode:"next shot",notes:""}:undefined});}}><option value="">No previous scene reference</option>{sources.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}{source&&!sources.some(s=>s.id===source.id)&&<option value={source.id}>Current source: {source.name} (review order)</option>}</select></label>
 {!sources.length&&!plan.continuity&&<p className="text-xs text-muted-foreground">Save and generate an earlier storyboard shot, then approve its image first.</p>}
 {plan.continuity&&<>{!source||!image?<p role="alert" className="text-xs text-destructive">Previous source unavailable; choose another or remove continuity.</p>:<><label className="block text-xs">Approved version<select className="mt-1 w-full rounded border bg-background p-2" disabled={disabled} value={image.id} onChange={e=>onChange({...plan,continuity:{...plan.continuity!,imageId:e.target.value}})}>{images.map((g,i)=><option key={g.id} value={g.id}>{i===0?"Newest · ":"Version · "}{new Date(g.created_at).toLocaleString()}</option>)}</select></label><Preview path={image.storage_path}/><p className="text-xs font-medium">Changes between saved plans</p><p className="text-xs text-muted-foreground">{continuityChanges(source.plan,plan).join(" · ")||"No tracked changes"} — current source plan may have been edited since its image was generated.</p></>}
 <label className="block text-xs">Continuity mode<select className="mt-1 w-full rounded border bg-background p-2" disabled={disabled} value={plan.continuity.mode} onChange={e=>onChange({...plan,continuity:{...plan.continuity!,mode:e.target.value as "next shot"|"alternate angle"}})}><option value="next shot">Next moment</option><option value="alternate angle">Same moment, alternate camera angle</option></select></label>
 <label className="block text-xs">Preserve or change details<Textarea rows={2} maxLength={600} disabled={disabled} value={plan.continuity.notes} onChange={e=>onChange({...plan,continuity:{...plan.continuity!,notes:e.target.value}})} placeholder="Keep the lantern and stone arches; view from the opposite side…"/></label>
 <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={()=>onChange({...plan,continuity:undefined})}>Remove continuity reference</Button></>}
 </details>;
}
export function StoryboardReview({shots,gallery,entries,disabled}:{shots:StoryboardShot[];gallery:SceneGalleryItem[];entries:LoreEntry[];disabled:boolean}){
 const [exporting,setExporting]=useState(false),[error,setError]=useState("");
 async function exportBoard(){setExporting(true);setError("");try{
 const images:Record<string,string>={};let bytes=0;
 for(const shot of shots){const image=approvedShotImages(gallery,shot.id)[0];if(!image)continue;
 const {data,error}=await supabase.storage.from("project-files").download(image.storage_path);if(error||!data)throw new Error("Could not download illustration for "+shot.name);
 bytes+=data.size;if(bytes>45*1024*1024)throw new Error("Storyboard images exceed the 45 MB export limit.");
 const extension=image.storage_path.split(".").pop()?.toLowerCase();
 const type=extension==="webp"?"image/webp":extension==="jpg"||extension==="jpeg"?"image/jpeg":"image/png";
 images[shot.id]=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error("Image export failed."));reader.readAsDataURL(new Blob([data],{type}));});
 }
 const names=Object.fromEntries(entries.filter(e=>!e.is_secret).map(e=>[e.id,e.name]));
 const url=URL.createObjectURL(new Blob([storyboardHtml(shots,images,names)],{type:"text/html;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download="illustrated-storyboard.html";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }catch(e){setError((e as Error).message);}finally{setExporting(false);}}
 if(!shots.length)return null;
 return <details className="rounded border p-3 space-y-3"><summary className="cursor-pointer text-sm font-medium">Illustrated storyboard review</summary><p className="text-xs text-muted-foreground">Newest approved image per shot, in storyboard order. Export a self-contained HTML file that can also be printed to PDF. Missing artwork remains a placeholder.</p>
 {shots.map((s,i)=>{const images=approvedShotImages(gallery,s.id);return <article key={s.id} className="rounded border p-2 space-y-1"><h4 className="text-sm font-medium">{i+1}. {s.name}</h4>{images.length?<Preview path={images[0].storage_path}/>:<div className="grid h-24 place-items-center rounded bg-muted/20 text-xs text-muted-foreground">No approved image</div>}<p className="text-xs text-muted-foreground">{s.plan.camera} · {images.length} approved version{images.length===1?"":"s"}</p>{s.plan.direction&&<p className="text-xs whitespace-pre-wrap">{s.plan.direction}</p>}</article>;})}
 <Button type="button" variant="outline" size="sm" disabled={disabled||exporting} onClick={()=>void exportBoard()}>{exporting?"Preparing export…":"Export illustrated storyboard"}</Button>{error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </details>;
}
