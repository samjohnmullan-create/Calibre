import { useId, type ReactNode } from "react";
import { cloudArtworkModels, getCloudArtworkModel, TENCENT_ASPECT_RATIOS, type TencentAspectRatio } from "@/lib/ek/ai/cloud-artwork-models";

export function SparkSelect({label,value,onChange,children,disabled=false,id,hint}:{label:string;value:string;onChange:(value:string)=>void;children:ReactNode;disabled?:boolean;id?:string;hint?:string}){
 const generated=useId();const fieldId=id??generated;
 return <div className="min-w-0 space-y-1"><label htmlFor={fieldId} className="block text-sm font-medium">{label}</label><select id={fieldId} value={value} onChange={e=>onChange(e.target.value)} disabled={disabled} aria-describedby={hint?fieldId+"-hint":undefined} className="min-h-11 w-full rounded-md border bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">{children}</select>{hint&&<p id={fieldId+"-hint"} className="text-xs text-muted-foreground">{hint}</p>}</div>;
}
export function SparkCloudModelPicker({value,onChange,disabled=false}:{value:string;onChange:(value:string)=>void;disabled?:boolean}){
 const model=getCloudArtworkModel(value);
 return <SparkSelect id="art-cloud-model" label="Generation engine" value={value} onChange={onChange} disabled={disabled} hint={model?model.description+" "+model.price+". Foreground generation; keep this window open.":"Existing engine; available options depend on artwork type."}>
 <option value="">Existing engine · Runpod / automatic</option><optgroup label="OpenRouter">{cloudArtworkModels.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</optgroup></SparkSelect>;
}
export function SparkAspectRatioPicker({value,onChange,disabled=false}:{value:TencentAspectRatio|"";onChange:(value:TencentAspectRatio|"")=>void;disabled?:boolean}){
 return <SparkSelect label="Aspect ratio" value={value} onChange={v=>{if(v===""||TENCENT_ASPECT_RATIOS.some(r=>r===v))onChange(v as TencentAspectRatio|"");}} disabled={disabled} hint="Native Tencent output format."><option value="">Use the artwork format</option>{TENCENT_ASPECT_RATIOS.map(r=><option key={r} value={r}>{r}</option>)}</SparkSelect>;
}
