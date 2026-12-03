import {useState} from "react";
import {useReviewQueue} from "./ReviewQueue";
import {ArtworkCreator} from "./ArtworkCreator";
import {EntryArtwork} from "./EntryArtwork";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {instrumentVisualPrompt} from "@/lib/ek/instrument-design";
import type {LoreEntry,Property} from "@/lib/ek/api";
const VIEWS={concept:"Hero concept art",front:"Front orthographic view",rear:"Rear orthographic view",side:"Side orthographic view",detail:"Material and mechanism close-up",exploded:"Exploded construction view",diagram:"Labelled technical sheet"} as const;
export function InstrumentArtwork({projectId,entry,name,summary,properties,disabled,dirty,onChange}:{projectId:string;entry:LoreEntry;name:string;summary:string;properties:Property[];disabled:boolean;dirty:boolean;onChange:(p:Property[])=>void}){
 const {owner}=useReviewQueue(),[view,setView]=useState<keyof typeof VIEWS>("concept"),[extra,setExtra]=useState("");
 const prompt=(instrumentVisualPrompt(name,summary,properties,view==="diagram"||view==="exploded"?"diagram":"concept")+"\nRequested view: "+VIEWS[view]+". Preserve construction and materials from approved saved references. "+extra).slice(0,2000);
 return <details className="rounded border p-3"><summary className="font-medium">Direct instrument artwork</summary><div className="mt-3 space-y-2"><EntryArtwork entry={entry}/><p className="text-xs text-muted-foreground">Save the instrument before generating. Use existing reference-image controls for consistent alternate views. Results save to its gallery without replacing the main cover. AI diagrams are illustrations, not engineering plans.</p>
 <label className="block text-xs">View<select className="w-full min-h-11 rounded border bg-background p-2" value={view} onChange={e=>setView(e.target.value as keyof typeof VIEWS)}>{Object.entries(VIEWS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><Textarea aria-label="Extra visual direction" rows={2} maxLength={500} value={extra} onChange={e=>setExtra(e.target.value)}/><Textarea aria-label="Reviewed instrument artwork prompt" rows={4} value={prompt} readOnly/>
 {!disabled&&<Button variant="outline" onClick={()=>onChange([...properties.filter(p=>p.key!=="_instrument_art_"+view),{key:"_instrument_art_"+view,value:prompt}])}>Save view brief to design</Button>}
 {!disabled&&!dirty&&<ArtworkCreator key={view+":"+prompt} queueOwner={owner} projectId={projectId} entryId={entry.id} entry={{name,type:entry.type,summary,properties}} initialBrief={prompt} galleryCaption={VIEWS[view]} onBeforeGenerate={async()=>{if(dirty)throw Error("Save instrument first.");}} onSaved={()=>{}}/>}
 {dirty&&<p className="text-xs">Save changes to open image generation.</p>}</div></details>;
}
