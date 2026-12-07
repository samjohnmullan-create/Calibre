import {imagePromptBudget} from "@/lib/ek/ai/image-prompt-budget";
import {ART_STYLES,artStyleLabel,type ArtStyle,type ArtFormat} from "@/lib/ek/artwork-controls";
import type {ArtworkKind} from "@/lib/ek/archetypes";
import { useId, type ReactNode } from "react";
import { cloudArtworkModels, getCloudArtworkModel, TENCENT_ASPECT_RATIOS, type TencentAspectRatio } from "@/lib/ek/ai/cloud-artwork-models";

export function SparkSelect({label,value,onChange,children,disabled=false,id,hint}:{label:string;value:string;onChange:(value:string)=>void;children:ReactNode;disabled?:boolean;id?:string;hint?:string}){
 const generated=useId();const fieldId=id??generated;
 return <div className="min-w-0 space-y-1"><label htmlFor={fieldId} className="block text-sm font-medium">{label}</label><select id={fieldId} value={value} onChange={e=>onChange(e.target.value)} disabled={disabled} aria-describedby={hint?fieldId+"-hint":undefined} className="min-h-11 w-full rounded-md border bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">{children}</select>{hint&&<p id={fieldId+"-hint"} className="text-xs text-muted-foreground">{hint}</p>}</div>;
}
export function SparkCloudModelPicker({value,onChange,disabled=false,delivery,legacyLabel}:{value:string;onChange:(value:string)=>void;disabled?:boolean;delivery?:string;legacyLabel?:string}){
 const model=getCloudArtworkModel(value);
 return <SparkSelect id="art-cloud-model" label="Generation engine" value={value} onChange={onChange} disabled={disabled} hint={model?model.description+" "+model.price+". "+(delivery??"Foreground generation; keep this window open.")+(imagePromptBudget(model.id)?" · Automatically compacts long lore prompts.":" · Full-context prompt."):"Existing engine; available options depend on artwork type."}>
 <option value="">{legacyLabel??"Existing engine · Runpod / automatic"}</option><optgroup label="OpenRouter">{cloudArtworkModels.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</optgroup></SparkSelect>;
}
export function SparkAspectRatioPicker({value,onChange,disabled=false}:{value:TencentAspectRatio|"";onChange:(value:TencentAspectRatio|"")=>void;disabled?:boolean}){
 return <SparkSelect label="Aspect ratio" value={value} onChange={v=>{if(v===""||TENCENT_ASPECT_RATIOS.some(r=>r===v))onChange(v as TencentAspectRatio|"");}} disabled={disabled} hint="Native Tencent output format."><option value="">Use the artwork format</option>{TENCENT_ASPECT_RATIOS.map(r=><option key={r} value={r}>{r}</option>)}</SparkSelect>;
}

export function SparkArtStylePicker({kind,value,onChange,disabled=false}:{kind:ArtworkKind;value:ArtStyle;onChange:(v:ArtStyle)=>void;disabled?:boolean}){return <SparkSelect label="Art style" value={value} onChange={v=>{const style=ART_STYLES.find(s=>s.id===v);if(style)onChange(style.id);}} disabled={disabled} hint={"Applied style: "+artStyleLabel(value,kind)+". The medium is independent of the subject's lore."}>{ART_STYLES.map(s=><option key={s.id} value={s.id}>{s.id==="default"?"Automatic · "+artStyleLabel("default",kind):s.label}</option>)}</SparkSelect>;}
export function SparkArtworkFormatPicker({value,onChange,disabled=false}:{value:ArtFormat;onChange:(v:ArtFormat)=>void;disabled?:boolean}){return <SparkSelect label="Aspect ratio" value={value} onChange={v=>onChange(v as ArtFormat)} disabled={disabled} hint="The engine uses its supported native ratio for the selected orientation."><option value="default">Use the artwork format</option><option value="square">Square · 1:1</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option></SparkSelect>;}
