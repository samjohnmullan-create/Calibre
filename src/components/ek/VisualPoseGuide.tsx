import {useEffect,useState,useRef} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {POSE_GUIDE_MAX,JOINT_NAMES,JOINT_LINKS,neutralSkeleton,moveJoint,readVisualGuides,type VisualGuide,type SavedVisualGuide,type JointName} from "@/lib/ek/visual-guide";

function encode(canvas:HTMLCanvasElement):string{
 for(const quality of [.82,.65,.48,.3]){const data=canvas.toDataURL("image/jpeg",quality).split(",")[1];if(data&&data.length<=POSE_GUIDE_MAX)return data;}
 throw new Error("Guide is too detailed. Use a smaller or simpler image.");
}
async function prepare(file:File):Promise<string>{
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>15*1024*1024)throw new Error("Choose a PNG, JPEG or WebP under 15 MB.");
 const bitmap=await createImageBitmap(file);
 try{const factor=Math.min(1,1024/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement("canvas");canvas.width=Math.max(64,Math.round(bitmap.width*factor));canvas.height=Math.max(64,Math.round(bitmap.height*factor));const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Image processing unavailable.");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);return encode(canvas);}finally{bitmap.close();}
}
export function VisualPoseGuide({projectId,value,onChange,disabled,supported}:{projectId:string;value?:VisualGuide;onChange:(v?:VisualGuide)=>void;disabled:boolean;supported:boolean}){
 const [kind,setKind]=useState<VisualGuide["kind"]>("pose"),[saved,setSaved]=useState<SavedVisualGuide[]>([]),[name,setName]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [skeleton,setSkeleton]=useState(neutralSkeleton),[joint,setJoint]=useState<JointName>("left wrist");
 const active=useRef<JointName|null>(null),svg=useRef<SVGSVGElement>(null);
 const storageKey="calibre:visual-poses:"+projectId;
 useEffect(()=>{try{setSaved(readVisualGuides(JSON.parse(localStorage.getItem(storageKey)??"[]")));}catch{setSaved([]);}setName("");setError("");},[storageKey]);
 function persist(next:SavedVisualGuide[]){try{localStorage.setItem(storageKey,JSON.stringify(next));setSaved(next);setError("");}catch{setError("Browser storage is full or unavailable.");}}
 async function upload(file:File){setBusy(true);setError("");try{onChange({kind,jpeg:await prepare(file)});}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 function applySkeleton(){try{const canvas=document.createElement("canvas");canvas.width=512;canvas.height=768;const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Drawing unavailable.");ctx.fillStyle="#f7f7f7";ctx.fillRect(0,0,512,768);ctx.strokeStyle="#303c4c";ctx.lineWidth=12;ctx.lineCap="round";
 for(const [a,b] of JOINT_LINKS){ctx.beginPath();ctx.moveTo(skeleton[a].x*5.12,skeleton[a].y*7.68);ctx.lineTo(skeleton[b].x*5.12,skeleton[b].y*7.68);ctx.stroke();}
 for(const k of JOINT_NAMES){ctx.beginPath();ctx.fillStyle=k.startsWith("left")?"#d97706":k.startsWith("right")?"#2563eb":"#334155";ctx.arc(skeleton[k].x*5.12,skeleton[k].y*7.68,k==="head"?22:8,0,Math.PI*2);ctx.fill();}
 onChange({kind:"pose",jpeg:encode(canvas)});setKind("pose");setError("");
 }catch(e){setError((e as Error).message);}}
 function drag(e:React.PointerEvent<SVGSVGElement>){if(!active.current||!svg.current||disabled)return;const rect=svg.current.getBoundingClientRect();setSkeleton(s=>moveJoint(s,active.current!,(e.clientX-rect.left)/rect.width*100,(e.clientY-rect.top)/rect.height*100));}
 const blocked=disabled||busy||!supported;
 return <details className="space-y-3 rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Visual pose / expression guide {value?"· attached":""}</summary>
 <p className="text-xs text-muted-foreground">One separate image guides body pose or facial expression, never identity. Use an authorized image or build your own joint diagram. This is visual prompting, not precise ControlNet conditioning.</p>
 {!supported&&<p className="text-xs text-muted-foreground">Choose a multi-reference cloud engine (Tencent, Seedream, Grok or Muse). Disable family resemblance and close variation.</p>}
 <label className="block text-xs">Guide purpose<select className="mt-1 w-full rounded border bg-background p-2" value={kind} disabled={blocked} onChange={e=>setKind(e.target.value as VisualGuide["kind"])}><option value="pose">Body pose only</option><option value="expression">Facial expression and gaze only</option></select></label>
 <Input type="file" accept="image/png,image/jpeg,image/webp" disabled={blocked} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void upload(file);}}/>
 {value&&<div className="flex gap-2 items-center"><img src={"data:image/jpeg;base64,"+value.jpeg} alt="Attached composition guide" className="h-28 w-24 rounded border object-contain"/><div className="flex-1 space-y-1"><p className="text-sm">{value.kind==="pose"?"Pose guide":"Expression guide"}</p><p className="text-xs text-muted-foreground">Uses one model reference slot.</p><Button type="button" size="sm" variant="ghost" disabled={disabled||busy} onClick={()=>onChange(undefined)}>Remove guide</Button></div></div>}
 <details className="rounded border p-2 space-y-2"><summary className="cursor-pointer text-xs font-medium">Adjustable humanoid skeleton</summary><p className="text-xs text-muted-foreground">Drag the joints or select a joint and use the sliders. Orange = subject left, blue = subject right. The diagram is a two-dimensional guide.</p>
 <svg ref={svg} viewBox="0 0 100 100" preserveAspectRatio="none" className="mx-auto h-72 w-48 max-w-full touch-none rounded border bg-slate-50" onPointerMove={drag} onPointerUp={()=>active.current=null} onPointerCancel={()=>active.current=null} onLostPointerCapture={()=>active.current=null}>
 {JOINT_LINKS.map(([a,b])=><line key={a+b} x1={skeleton[a].x} y1={skeleton[a].y} x2={skeleton[b].x} y2={skeleton[b].y} stroke="#334155" strokeWidth="1.8" strokeLinecap="round"/>)}
 {JOINT_NAMES.map(k=><circle key={k} cx={skeleton[k].x} cy={skeleton[k].y} r={k==="head"?3.6:2.3} fill={k.startsWith("left")?"#d97706":k.startsWith("right")?"#2563eb":"#334155"} stroke={joint===k?"#ef4444":"white"} strokeWidth=".7" onPointerDown={e=>{if(blocked)return;e.preventDefault();active.current=k;setJoint(k);svg.current?.setPointerCapture(e.pointerId);}}><title>{k}</title></circle>)}
 </svg><label className="block text-xs">Selected joint<select value={joint} disabled={blocked} className="w-full rounded border bg-background p-2" onChange={e=>setJoint(e.target.value as JointName)}>{JOINT_NAMES.map(k=><option key={k}>{k}</option>)}</select></label>
 {(["x","y"] as const).map(axis=><label key={axis} className="block text-xs">{axis==="x"?"Horizontal":"Vertical"}<input className="block w-full" type="range" min={3} max={97} value={skeleton[joint][axis]} disabled={blocked} onChange={e=>setSkeleton(s=>moveJoint(s,joint,axis==="x"?Number(e.target.value):s[joint].x,axis==="y"?Number(e.target.value):s[joint].y))}/></label>)}
 <div className="flex gap-2 flex-wrap"><Button type="button" size="sm" variant="outline" disabled={blocked} onClick={()=>setSkeleton(neutralSkeleton())}>Reset</Button><Button type="button" size="sm" disabled={blocked} onClick={applySkeleton}>Use skeleton as pose guide</Button></div></details>
 <div className="space-y-2 rounded border p-2"><p className="text-xs font-medium">Visual guide library · this browser</p>
 <div className="grid grid-cols-2 gap-2">{saved.map(g=><div key={g.name} className="rounded border p-1"><button type="button" className="w-full text-left text-xs" disabled={blocked} onClick={()=>{onChange({kind:g.kind,jpeg:g.jpeg});setKind(g.kind);}}><img src={"data:image/jpeg;base64,"+g.jpeg} alt="" className="h-24 w-full object-contain"/>{g.name} · {g.kind}</button><button type="button" className="text-xs underline" disabled={disabled||busy} onClick={()=>persist(saved.filter(x=>x.name!==g.name))}>Remove</button></div>)}</div>
 <div className="flex gap-2"><Input value={name} maxLength={60} disabled={disabled||busy} placeholder="Name guide" onChange={e=>setName(e.target.value)}/><Button type="button" size="sm" disabled={blocked||!value||!name.trim()} onClick={()=>{if(!value)return;const title=name.trim();const next=readVisualGuides([...saved.filter(g=>g.name.toLowerCase()!==title.toLowerCase()),{...value,name:title}]);if(!next.some(g=>g.name===title)){setError("Use up to ten visual guides.");return;}persist(next);setName("");}}>Save</Button></div>
 <p className="text-xs text-muted-foreground">Up to ten reusable guides stored on this device. No world artwork or identity records are changed.</p></div>
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </details>;
}
