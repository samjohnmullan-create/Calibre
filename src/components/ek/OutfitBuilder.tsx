import {useState} from "react";
import {ArrowUp,ArrowDown,Shirt,UserRound,X} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {useSignedUrl,type LoreEntry,type Property} from "@/lib/ek/api";
import {isWorldArtworkPath} from "@/lib/ek/artwork-reference";
import {loreFact,selectedSpeciesId} from "@/lib/ek/visual-lore";
import {WARDROBE_SLOTS,wardrobeOf,type WardrobeSlot} from "@/lib/ek/wardrobe";
import {garmentSlot,wardrobeLibrary,wardrobeAssetKind} from "@/lib/ek/smart-wardrobe";
import {readOutfitPlan,appendLayer,garmentLayer,compatibilityNote,moveLayer,slotText,commitOutfitPlan,type OutfitPlan} from "@/lib/ek/outfit-plan";

function Art({path,projectId,portrait=false}:{path?:string|null;projectId:string;portrait?:boolean}){
 const {data:url}=useSignedUrl(path&&isWorldArtworkPath(projectId,path)?path:null);
 return <div className={portrait?"grid aspect-[3/4] w-full place-items-center overflow-hidden rounded-lg border bg-muted/20":"grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded border bg-muted/20"}>{url?<img src={url} loading="lazy" alt={portrait?"Current character artwork":"Garment artwork"} className="h-full w-full object-contain"/>:portrait?<UserRound className="h-12 w-12 text-muted-foreground"/>:<Shirt className="h-6 w-6 text-muted-foreground"/>}</div>;
}
export function OutfitBuilder({projectId,entryId,entries,properties,onChange}:{projectId:string;entryId:string;entries:LoreEntry[];properties:Property[];onChange:(p:Property[])=>void}){
 const [open,setOpen]=useState(false),[plan,setPlan]=useState<OutfitPlan>({}),[slot,setSlot]=useState<WardrobeSlot>("torso");
 const [initial,setInitial]=useState(""),[search,setSearch]=useState(""),[error,setError]=useState(""),[custom,setCustom]=useState(""),[review,setReview]=useState(false);
 const person=entries.find(e=>e.id===entryId);
 const species=entries.find(e=>e.id===selectedSpeciesId(properties)&&e.type==="species"&&e.project_id===projectId)?.name??loreFact(properties,"Species");
 const garments=wardrobeLibrary(entries,projectId).filter(e=>wardrobeAssetKind(e.properties)==="garment");
 const matches=garments.filter(e=>garmentSlot(e.properties)===slot&&e.name.toLowerCase().includes(search.toLowerCase()));
 const layers=plan[slot]??[];
 const notes=WARDROBE_SLOTS.flatMap(s=>(plan[s.id]??[]).flatMap(layer=>{const item=garments.find(e=>e.id===layer.assetId);const note=item?compatibilityNote(item,species):layer.assetId?"A source garment is no longer available; check the copied description.":"";return note?[{key:s.id+layer.text,text:note}]:[];}));
 const changed=JSON.stringify(readOutfitPlan(properties))!==JSON.stringify(plan);
 function start(){setInitial(JSON.stringify(wardrobeOf(properties)));setPlan(readOutfitPlan(properties));setSlot("torso");setSearch("");setCustom("");setError("");setReview(false);setOpen(true);}
 function update(next:OutfitPlan){setPlan(next);setError("");setReview(false);}
 function add(id:string,target:WardrobeSlot){
  const item=garments.find(e=>e.id===id);if(!item){setError("Garment unavailable.");return;}
  try{update(appendLayer(plan,target,garmentLayer(item,projectId,target)));setSlot(target);}catch(e){setError((e as Error).message);}
 }
 function addCustom(){if(!custom.trim())return;try{update(appendLayer(plan,slot,{text:custom.trim()}));setCustom("");}catch(e){setError((e as Error).message);}}
 function apply(){try{
  if(JSON.stringify(wardrobeOf(properties))!==initial)throw new Error("The wardrobe changed while this builder was open. Reopen it to avoid overwriting newer edits.");
  if(notes.length&&!review)throw new Error("Review the compatibility notes first.");
  onChange(commitOutfitPlan(properties,plan));setOpen(false);
 }catch(e){setError((e as Error).message);}}
 return <><Button type="button" onClick={start} className="w-full sm:w-auto"><Shirt className="h-4 w-4"/>Open outfit builder</Button>
 <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[92dvh] w-[calc(100%-1rem)] max-w-4xl overflow-y-auto p-3 sm:p-6">
 <DialogHeader><DialogTitle>Outfit builder</DialogTitle><DialogDescription>Choose a body slot, tap or drag a garment into it, and arrange layers from inner to outer. This is a design preview, not a rendered try-on.</DialogDescription></DialogHeader>
 <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
 <div className="space-y-2">
 <div className="grid grid-cols-[1fr_1.3fr_1fr] items-center gap-1">
 <div className="space-y-1">{WARDROBE_SLOTS.slice(0,5).map(s=><button key={s.id} type="button" aria-pressed={slot===s.id} onClick={()=>{setSlot(s.id);setSearch("");setCustom("");}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.getData("text/plain"),s.id);}} className={"w-full min-h-12 rounded border p-1 text-xs "+(slot===s.id?"border-primary bg-primary/15":"bg-card")}><span className="block font-medium">{s.label}</span><span className="text-muted-foreground">{plan[s.id]?.length??0} layers</span></button>)}</div>
 <div><Art path={person?.cover_path} projectId={projectId} portrait/><p className="mt-1 text-center text-[10px] text-muted-foreground">Current artwork</p></div>
 <div className="space-y-1">{WARDROBE_SLOTS.slice(5).map(s=><button key={s.id} type="button" aria-pressed={slot===s.id} onClick={()=>{setSlot(s.id);setSearch("");setCustom("");}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.getData("text/plain"),s.id);}} className={"w-full min-h-11 rounded border p-1 text-xs "+(slot===s.id?"border-primary bg-primary/15":"bg-card")}><span className="block font-medium">{s.label}</span><span className="text-muted-foreground">{plan[s.id]?.length??0} layers</span></button>)}</div>
 </div>
 <div className="rounded border p-2 space-y-2"><h3 className="text-sm font-medium">{WARDROBE_SLOTS.find(s=>s.id===slot)?.label} · inner → outer</h3>
 {!layers.length&&<p className="text-xs text-muted-foreground">No clothing specified for this slot.</p>}
 {layers.map((l,i)=><div key={i} className="rounded border p-2 space-y-1"><div className="flex items-center justify-between gap-1"><span className="text-xs font-medium">Layer {i+1}</span><div className="flex gap-1"><Button type="button" size="icon" variant="ghost" aria-label="Move layer inward" disabled={i===0} onClick={()=>update(moveLayer(plan,slot,i,-1))}><ArrowUp className="h-4 w-4"/></Button><Button type="button" size="icon" variant="ghost" aria-label="Move layer outward" disabled={i===layers.length-1} onClick={()=>update(moveLayer(plan,slot,i,1))}><ArrowDown className="h-4 w-4"/></Button><Button type="button" size="icon" variant="ghost" aria-label="Remove layer" onClick={()=>update({...plan,[slot]:layers.filter((_,j)=>j!==i)})}><X className="h-4 w-4"/></Button></div></div><Textarea aria-label={"Layer "+(i+1)+" description"} rows={2} maxLength={500} value={l.text} onChange={e=>update({...plan,[slot]:layers.map((old,j)=>j===i?{...old,text:e.target.value}:old)})}/></div>)}
 <p className={"text-xs "+(slotText(layers).length>500?"text-destructive":"text-muted-foreground")}>{slotText(layers).length}/500 characters · up to 5 layers</p>
 <div className="flex gap-2"><Input aria-label="Custom garment description" placeholder="Custom garment" value={custom} maxLength={500} onChange={e=>setCustom(e.target.value)}/><Button type="button" variant="outline" disabled={!custom.trim()} onClick={addCustom}>Add</Button></div>
 <Button type="button" size="sm" variant="ghost" onClick={()=>update({...plan,[slot]:[{text:"None"}]})}>Set slot to none</Button>
 </div></div>
 <div className="space-y-2"><h3 className="text-sm font-medium">Garment library</h3><Input placeholder="Search this slot" value={search} onChange={e=>setSearch(e.target.value)}/>
 {!matches.length&&<p className="text-xs text-muted-foreground">No matching garments. Create garments in Smart wardrobe or add a custom layer.</p>}
 <div className="max-h-80 overflow-y-auto space-y-2">{matches.map(e=><button key={e.id} type="button" draggable onDragStart={event=>event.dataTransfer.setData("text/plain",e.id)} onClick={()=>add(e.id,slot)} className="flex w-full items-center gap-2 rounded border p-2 text-left hover:bg-accent"><Art path={entries.find(item=>item.id===e.id)?.cover_path} projectId={projectId}/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{e.name}</span><span className="block text-xs text-muted-foreground">Add as outer layer</span>{compatibilityNote(e,species)&&<span className="block text-xs text-amber-600 dark:text-amber-400">{compatibilityNote(e,species)}</span>}</span></button>)}</div>
 <details className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Full outfit preview</summary>{WARDROBE_SLOTS.filter(s=>plan[s.id]?.length).map(s=><div key={s.id} className="mt-2 text-xs"><strong>{s.label}</strong>{(plan[s.id]??[]).map((l,i)=><div key={i} className="mt-1 flex gap-2 items-center"><Art path={entries.find(e=>e.id===l.assetId&&!e.is_secret&&e.project_id===projectId)?.cover_path} projectId={projectId}/><span className="break-words">{i+1}. {l.text}</span></div>)}</div>)}</details>
 {!!notes.length&&<div className="rounded border p-2 space-y-2"><p className="text-xs font-medium">Compatibility review</p>{notes.map(n=><p key={n.key} className="text-xs">{n.text}</p>)}<label className="flex gap-2 text-xs"><input type="checkbox" checked={review} onChange={e=>setReview(e.target.checked)}/>I have reviewed these fitting notes.</label></div>}
 </div></div>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={()=>setOpen(false)}>Cancel</Button><Button type="button" disabled={!changed||(notes.length>0&&!review)} onClick={apply}>Apply outfit design</Button></div>
 <p className="text-xs text-muted-foreground">Apply updates the design only. Generate a new fitted outfit in Wardrobe Studio; previous fitted images remain in your library.</p>
 </DialogContent></Dialog></>;
}
