import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {POSE_FIELDS,posePresets,emptyPose,hasPosePlan,poseDirection,readSavedPoses,type PosePlan,type SavedPose} from "@/lib/ek/pose-studio";
export function PoseStudio({projectId,value,onChange,disabled}:{projectId:string;value:PosePlan;onChange:(p:PosePlan)=>void;disabled:boolean}){
 const [saved,setSaved]=useState<SavedPose[]>([]),[name,setName]=useState(""),[error,setError]=useState("");
 const storageKey="calibre:pose-presets:"+projectId;
 useEffect(()=>{try{setSaved(readSavedPoses(JSON.parse(localStorage.getItem(storageKey)??"[]")));}catch{setSaved([]);}setName("");setError("");},[storageKey]);
 function persist(next:SavedPose[]){try{localStorage.setItem(storageKey,JSON.stringify(next));setSaved(next);setError("");}catch{setError("Could not save presets in this browser.");}}
 function save(){const title=name.trim();if(!title||!hasPosePlan(value))return;const next=readSavedPoses([...saved.filter(p=>p.name.toLowerCase()!==title.toLowerCase()),{name:title,plan:value}]);if(!next.some(p=>p.name===title)){setError("Use up to 30 saved poses.");return;}persist(next);setName("");}
 const active=hasPosePlan(value);
 return <details className="rounded border p-3 space-y-3"><summary className="cursor-pointer font-medium text-sm">Pose & expression studio {active?"· active":""}</summary>
 <p className="text-xs text-muted-foreground">Choose a preset or combine pose controls. Non-automatic values override matching portrait controls for this image only. This uses structured prompt direction, not skeletal pose control.</p>
 <div className="flex flex-wrap gap-1">{posePresets.map(p=><Button key={p.name} type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>onChange({...p.plan})}>{p.name}</Button>)}</div>
 <div className="grid gap-2 sm:grid-cols-2">{POSE_FIELDS.map(field=><label key={field.key} className="block text-xs font-medium">{field.label}<select className="mt-1 min-h-10 w-full rounded border bg-background p-2 text-sm" value={value[field.key]} disabled={disabled} onChange={e=>onChange({...value,[field.key]:e.target.value})}>{field.values.map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
 <label className="block text-xs">Additional pose and prop details<Textarea rows={2} maxLength={600} disabled={disabled} value={value.notes} onChange={e=>onChange({...value,notes:e.target.value})} placeholder="Right hand holding a lantern, left hand resting on a table…"/></label>
 {active&&<details className="rounded border p-2"><summary className="cursor-pointer text-xs font-medium">Compiled pose direction</summary><p className="mt-1 whitespace-pre-wrap break-words text-xs">{poseDirection(value)}</p></details>}
 <div className="space-y-2 rounded border p-2"><p className="text-xs font-medium">My reusable poses · this browser</p>
 {!!saved.length&&<div className="space-y-1">{saved.map(p=><div key={p.name} className="flex items-center gap-2"><Button type="button" size="sm" variant="outline" className="flex-1" disabled={disabled} onClick={()=>onChange({...p.plan})}>{p.name}</Button><Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={()=>persist(saved.filter(x=>x.name!==p.name))}>Remove</Button></div>)}</div>}
 <div className="flex gap-2"><Input value={name} maxLength={60} disabled={disabled} onChange={e=>setName(e.target.value)} placeholder="Name current pose"/><Button type="button" size="sm" disabled={disabled||!name.trim()||!active} onClick={save}>Save</Button></div><p className="text-xs text-muted-foreground">Saved presets stay on this device and can be reused across characters in this world.</p></div>
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 <Button type="button" variant="ghost" size="sm" disabled={disabled||!active} onClick={()=>onChange(emptyPose())}>Reset to automatic</Button>
 </details>;
}
