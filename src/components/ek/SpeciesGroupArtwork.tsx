import {useEffect,useRef,useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {ImagePlus,Loader2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {SparkButton} from "./SparkButton";
import {SparkSelect,SparkArtStylePicker,SparkAspectRatioPicker,SparkArtworkFormatPicker} from "./SparkGenerationControls";
import {TencentResolutionPicker} from "./TencentResolutionPicker";
import {PortraitInputReview} from "./PortraitInputReview";
import {useSparkPreferences} from "./useSparkPreferences";
import {sparkPreferenceKey} from "@/lib/ek/spark-preferences";
import {useSignedUrl,type Property} from "@/lib/ek/api";
import {galleryKey,useLoreGallery} from "@/lib/ek/lore-gallery";
import {artworkSources,normalizeReferenceSelection,type ArtworkSource} from "@/lib/ek/artwork-reference";
import {GROUP_ART_LAYOUTS,GROUP_ART_LABELS,groupArtworkEntry,groupArtworkSpec,groupArtworkPath,populationGallery,speciesArtworkSources,type GroupArtLayout} from "@/lib/ek/species-group-artwork";
import {readSpeciesVisuals,VISUAL_CATEGORIES,type SpeciesVisual} from "@/lib/ek/species-visual-library";
import {readRaces,type RaceProfile} from "@/lib/ek/species-races";
import {artworkOutputRatio,artworkOutputSize,type ArtStyle} from "@/lib/ek/artwork-controls";
import {cloudArtworkModels,getCloudArtworkModel,TENCENT_IMAGE_MODEL} from "@/lib/ek/ai/cloud-artwork-models";
import {streamImage,imageResponseError} from "@/lib/ek/ai/stream-image";
import type {PortraitInputReview as Review} from "@/lib/ek/portrait-input-review";
import {supabase} from "@/integrations/supabase/client";
import {toast} from "sonner";

export type PopulationArtworkContext={projectId:string;entryId:string;speciesName:string;summary?:string|null;coverPath:string|null;beforeGenerate:()=>Promise<void>;onApprove:(groupId:string,path:string,metadata:Pick<SpeciesVisual,"category"|"sex"|"lifeStage"|"notes">|null)=>Promise<void>};
function ArtworkThumbnail({source,onClick,selected=false}:{source:ArtworkSource;onClick:()=>void;selected?:boolean}){
 const {data:url}=useSignedUrl(source.path);
 return <button type="button" aria-pressed={selected} onClick={onClick} className={"min-w-0 rounded-lg border p-1 text-left "+(selected?"ring-2 ring-primary":"")}>
  <div className="aspect-[4/5] overflow-hidden rounded bg-muted">{url&&<img src={url} alt={source.label} loading="lazy" className="h-full w-full object-contain"/>}</div><p className="mt-1 truncate px-1 text-xs">{source.label}</p>
 </button>;
}
export function SpeciesGroupArtwork({context,properties,group,readOnly}:{context:PopulationArtworkContext;properties:Property[];group:RaceProfile;readOnly:boolean}){
 const qc=useQueryClient(),gallery=useLoreGallery(context.projectId,context.entryId);
 const sources=artworkSources({cover_path:context.coverPath,properties},gallery.data??[]);
 const own=populationGallery(sources,properties,group.id),refs=speciesArtworkSources(sources,properties,group.id,true);
 const approvals=readSpeciesVisuals(properties),pref=useSparkPreferences(sparkPreferenceKey(context.projectId,"population-artwork"));
 const model=getCloudArtworkModel(pref.value.model)?.id??TENCENT_IMAGE_MODEL;
 const provider=getCloudArtworkModel(model)!,tencent=model===TENCENT_IMAGE_MODEL;
 const style:ArtStyle=pref.value.artStyle&&pref.value.artStyle!=="default"?pref.value.artStyle:"painted";
 const [layout,setLayout]=useState<GroupArtLayout>("representative");
 const spec=groupArtworkSpec(groupArtworkEntry({name:context.speciesName,type:"species",summary:context.summary,properties},group),layout);
 const [open,setOpen]=useState(false),[brief,setBrief]=useState(""),[selected,setSelected]=useState<string[]>([]);
 const [view,setView]=useState<string>(),[draft,setDraft]=useState<string>(),[draftSettings,setDraftSettings]=useState("");
 const [working,setWorking]=useState<"review"|"generate"|"save"|"approve">(),[error,setError]=useState("");
 const [review,setReview]=useState<{data:Review;key:string}>();
 const [visible,setVisible]=useState(12),[refVisible,setRefVisible]=useState(8);
 const [category,setCategory]=useState<SpeciesVisual["category"]>("General appearance");
 const [sex,setSex]=useState(""),[stage,setStage]=useState(""),[notes,setNotes]=useState("");
 const activeRef=useRef<AbortController|null>(null);
 useEffect(()=>()=>activeRef.current?.abort(),[]);
 const validSelection=normalizeReferenceSelection(refs,selected,provider.maxReferences);
 const outputSize=artworkOutputSize(spec,tencent?"default":pref.value.artFormat);
 const ratio=artworkOutputRatio(outputSize,model,tencent?pref.value.ratio||undefined:undefined);
 function payload(){return {project_id:context.projectId,entry_id:context.entryId,lineageArtwork:{lineageId:group.id,layout},cloudModel:model,artStyle:style,artFormat:tencent?"default":pref.value.artFormat??"default",brief,cloudReferencePaths:validSelection,...(tencent?{cloudResolution:pref.value.resolution,tencent:{aspectRatio:pref.value.ratio||undefined,referenceMode:validSelection.length?"shared":undefined}}:{})};}
 const settingsKey=()=>JSON.stringify([payload(),context.speciesName,context.summary,properties]);
 const draftStale=!!draft&&draftSettings!==settingsKey();
 async function session(){const {data}=await supabase.auth.getSession();if(!data.session)throw Error("Please sign in again.");return data.session.access_token;}
 function reset(){setDraft(undefined);setDraftSettings("");setReview(undefined);setError("");}
 async function run(check:boolean){
  if(working||draft||readOnly)return;
  if(selected.length!==validSelection.length){setError("A reference is missing or exceeds this model's limit. Clear or reselect references.");return;}
  setWorking(check?"review":"generate");setError("");const key=settingsKey(),controller=new AbortController();activeRef.current=controller;
  try{
   await context.beforeGenerate();
   const auth={Authorization:"Bearer "+await session()};
   if(check){
    const response=await fetch("/api/generate-artwork",{method:"POST",headers:{...auth,"Content-Type":"application/json"},body:JSON.stringify({...payload(),reviewInputs:true}),signal:controller.signal});
    if(!response.ok)throw Error(await imageResponseError(response));setReview({data:await response.json(),key});
   }else{
    let result:string|undefined;
    await streamImage("/api/generate-artwork",payload(),(url,final)=>{if(final)result=url;},controller.signal,auth);
    if(!result)throw Error("No finished population artwork was returned.");
    setDraft(result);setDraftSettings(key);
   }
  }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Population artwork failed.");}finally{if(activeRef.current===controller)activeRef.current=null;setWorking(undefined);}
 }
 async function save(){
  if(!draft||draftStale||working||readOnly)return;
  setWorking("save");setError("");let path:string|undefined,inserted=false;
  try{
   await context.beforeGenerate();
   const {data:current,error:readError}=await supabase.from("lore_entries").select("type,properties").eq("project_id",context.projectId).eq("id",context.entryId).single();
   if(readError||current?.type!=="species"||!readRaces(current.properties).some(r=>r.id===group.id))throw Error("This population is no longer available.");
   const blob=await (await fetch(draft)).blob();
   const extensions={"image/png":"png","image/jpeg":"jpg","image/webp":"webp"} as const;
   const extension=extensions[blob.type as keyof typeof extensions];
   if(!extension||!blob.size||blob.size>25*1024*1024)throw Error("Unsupported image format or size.");
   path=groupArtworkPath(context.projectId,context.entryId,group.id,crypto.randomUUID(),extension);
   const upload=await supabase.storage.from("project-files").upload(path,blob,{contentType:blob.type});if(upload.error)throw upload.error;
   const row=await supabase.from("lore_gallery_images").insert({project_id:context.projectId,lore_entry_id:context.entryId,storage_path:path,caption:(group.name+" · "+GROUP_ART_LABELS[layout]).slice(0,160)});
   if(row.error)throw row.error;inserted=true;
   await qc.invalidateQueries({queryKey:galleryKey(context.entryId)});
   setOpen(false);reset();selectArtwork(path);toast.success("Population artwork saved to its gallery");
  }catch(e){if(path&&!inserted)await supabase.storage.from("project-files").remove([path]).catch(()=>{});setError(e instanceof Error?e.message:"Could not save artwork.");}finally{setWorking(undefined);}
 }
 function selectArtwork(path:string){
  const existing=approvals.find(v=>v.path===path);setView(path);setCategory(existing?.category??"General appearance");setSex(existing?.sex??"");setStage(existing?.lifeStage??"");setNotes(existing?.notes??"");setError("");
 }
 async function approve(remove=false){
  if(!view||working||readOnly||!own.some(s=>s.path===view))return;
  setWorking("approve");setError("");
  try{await context.onApprove(group.id,view,remove?null:{category,sex:sex.trim(),lifeStage:stage.trim(),notes:notes.trim()});toast.success(remove?"Biological reference removed":"Population reference approved");}catch(e){setError(e instanceof Error?e.message:"Reference could not be updated.");}finally{setWorking(undefined);}
 }
 const selectedImage=own.find(s=>s.path===view),approved=approvals.find(v=>v.path===view);
 const {data:preview}=useSignedUrl(selectedImage?.path??null);
 return <section className="min-w-0 space-y-3 rounded-xl border bg-background p-3" aria-label="Population artwork">
  <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-display text-xl break-words">{group.name} · artwork</h3><p className="text-xs text-muted-foreground">Illustrate this population using its resolved species traits and permitted variation. Artwork is separate from the species cover.</p></div>
  {!readOnly&&<Button type="button" variant="spark" disabled={!!working} onClick={()=>{reset();setOpen(true);}}><ImagePlus className="size-4"/> Generate artwork</Button>}</div>
  {gallery.isError?<p role="alert" className="text-xs text-destructive">Population gallery could not be loaded.</p>:gallery.isPending?<p className="text-xs text-muted-foreground">Loading artwork…</p>:!own.length?<p className="text-sm text-muted-foreground">No population artwork yet.</p>:<div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{own.slice(0,visible).map(s=><ArtworkThumbnail key={s.path} source={s} selected={s.path===view} onClick={()=>selectArtwork(s.path)}/>)}</div>}
  {own.length>visible&&<Button size="sm" variant="outline" onClick={()=>setVisible(n=>n+12)}>Show more artwork</Button>}
  {selectedImage&&<article className="space-y-3 rounded-lg border p-3">
   {preview&&<img src={preview} alt={selectedImage.label} className="max-h-96 w-full rounded object-contain"/>}
   <p className="text-xs break-words">{selectedImage.label} · {approved?"Approved biological reference":"Gallery artwork only"}</p>
   {!readOnly&&<details className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Biological reference approval</summary><p className="mt-2 text-xs text-muted-foreground">Approve only traits consistent with the lore. Matching characters may use this reference for shared biology, never as a compulsory face or outfit.</p>
    <fieldset disabled={!!working} className="mt-2 space-y-2">
     <SparkSelect label="Reference category" value={category} onChange={v=>setCategory(v as SpeciesVisual["category"])}>{VISUAL_CATEGORIES.map(c=><option key={c}>{c}</option>)}</SparkSelect>
     <label className="block text-xs">Biological sex (optional)<Input maxLength={80} value={sex} onChange={e=>setSex(e.target.value)} placeholder="Any"/></label>
     <label className="block text-xs">Life stage (optional)<Input maxLength={80} value={stage} onChange={e=>setStage(e.target.value)} placeholder="Any"/></label>
     <label className="block text-xs">Relevant biological notes<Textarea rows={2} maxLength={300} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
     <div className="flex flex-wrap gap-2"><Button size="sm" onClick={()=>void approve()}>{approved?"Update approval":"Approve reference"}</Button>{approved&&<Button size="sm" variant="outline" onClick={()=>void approve(true)}>Unapprove</Button>}</div>
    </fieldset></details>}
  </article>}
  {!open&&error&&<p role="alert" className="text-xs text-destructive break-words">{error}</p>}
  <Dialog open={open} onOpenChange={v=>{if(working)return;if(!v)reset();setOpen(v);}}>
   <DialogContent className="max-h-[94dvh] w-[calc(100%-1rem)] max-w-2xl overflow-y-auto p-3 sm:p-6">
    <DialogHeader><DialogTitle>Population artwork · {group.name}</DialogTitle><DialogDescription>{context.speciesName} · Saved biology and this group's differences. Drafts do not change the species or its characters.</DialogDescription></DialogHeader>
    <fieldset disabled={!!working||!!draft} className="space-y-3">
     <SparkSelect label="Generation engine" value={model} onChange={v=>{pref.update({model:v});setSelected(old=>old.slice(0,getCloudArtworkModel(v)?.maxReferences??0));}} hint={provider.description+" "+provider.price+". Foreground generation; keep this window open."}>{cloudArtworkModels.map(m=><option value={m.id} key={m.id}>{m.label}</option>)}</SparkSelect>
     <SparkArtStylePicker kind={spec.kind} value={style} onChange={artStyle=>pref.update({artStyle:artStyle==="default"?"painted":artStyle})}/>
     <SparkSelect label="Composition" value={layout} onChange={v=>setLayout(v as GroupArtLayout)}>{GROUP_ART_LAYOUTS.map(l=><option key={l} value={l}>{GROUP_ART_LABELS[l]}</option>)}</SparkSelect>
     <div className="grid min-w-0 gap-3 sm:grid-cols-2">{tencent?<><TencentResolutionPicker value={pref.value.resolution} onChange={resolution=>pref.update({resolution})}/><SparkAspectRatioPicker value={pref.value.ratio} onChange={ratio=>pref.update({ratio})}/></>:<SparkArtworkFormatPicker value={pref.value.artFormat??"default"} onChange={artFormat=>pref.update({artFormat})}/>}</div>
     <div className="space-y-2 rounded border p-2"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">Shared biology references · {validSelection.length}/{provider.maxReferences}</p><Button size="sm" variant="ghost" onClick={()=>setSelected([])}>Lore only / clear</Button></div>
      <p className="text-xs text-muted-foreground">Choose this population's images or explicitly approved species references. Other populations are excluded. No image is required.</p>
      {refs.length>0?<div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{[...refs.filter(s=>validSelection.includes(s.path)),...refs.filter(s=>!validSelection.includes(s.path)).slice(0,refVisible)].map(s=><ArtworkThumbnail key={s.path} source={s} selected={validSelection.includes(s.path)} onClick={()=>setSelected(old=>old.includes(s.path)?old.filter(p=>p!==s.path):old.length<provider.maxReferences?[...old,s.path]:old)}/>)}</div>:<p className="text-xs text-muted-foreground">No eligible references. Generate from the recorded lore.</p>}
      {refs.length>refVisible&&<Button variant="ghost" size="sm" onClick={()=>setRefVisible(n=>n+8)}>More references</Button>}
      {validSelection.length!==selected.length&&<p className="text-xs text-destructive">A reference changed. Clear and choose again.</p>}
     </div>
     <label className="block text-sm font-medium">Extra direction (optional)<Textarea className="mt-1" maxLength={2000} rows={3} value={brief} onChange={e=>setBrief(e.target.value)} placeholder="Regional variation, natural colours, clothing, habitat…"/></label>
    </fieldset>
    <p className="text-xs text-muted-foreground">Output: {tencent?pref.value.resolution+" · ":""}{ratio} · opaque image. Each generation uses Spark credits.</p>
    <PortraitInputReview review={review?.data} stale={!!review&&review.key!==settingsKey()} loading={working==="review"} error="" disabled={!!working||!!draft} onReview={()=>void run(true)}/>
    {draft&&<figure className="space-y-2 rounded border p-2"><figcaption className="text-sm font-medium">Draft · {group.name}</figcaption><img src={draft} alt="Generated population artwork" className="max-h-[55dvh] w-full rounded object-contain"/>{draftStale&&<p role="alert" className="text-xs text-destructive">The population or settings changed during generation. Discard the draft and generate again.</p>}</figure>}
    {error&&<p role="alert" className="text-sm text-destructive break-words">{error}</p>}
    <div className="sticky bottom-0 flex flex-wrap gap-2 border-t bg-background py-2">{draft?<><Button disabled={!!working||draftStale} onClick={()=>void save()}>{working==="save"&&<Loader2 className="size-4 animate-spin"/>} Save to population gallery</Button><Button variant="outline" disabled={!!working} onClick={()=>{setDraft(undefined);setDraftSettings("");}}>Discard draft</Button></>:<SparkButton actions={["cover"]} variant="spark" disabled={!!working} onClick={()=>void run(false)}>{working==="generate"?"Generating…":"Generate with Spark"}</SparkButton>}</div>
   </DialogContent>
  </Dialog>
 </section>;
}
