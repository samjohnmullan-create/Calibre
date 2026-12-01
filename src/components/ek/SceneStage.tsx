import {useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {useSignedUrl,type LoreEntry} from "@/lib/ek/api";
import {identityValue} from "@/lib/ek/character-identity";
import {stagePlacement,positionForPlacement,updatePlacement,type StagePlacement,type ScenePlan} from "@/lib/ek/scene-studio";
type Selected={kind:"cast"|"prop";id:string};
function Marker({path,name,selected,placement,kind,onPointerDown,onClick,disabled}:{path?:string|null;name:string;selected:boolean;placement:StagePlacement;kind:"cast"|"prop";onPointerDown:(e:React.PointerEvent<HTMLButtonElement>)=>void;onClick:()=>void;disabled:boolean}){
 const {data:url}=useSignedUrl(path??null);
 return <button type="button" disabled={disabled} aria-label={"Select "+name} aria-pressed={selected} onPointerDown={onPointerDown} onClick={onClick} className={"absolute flex flex-col items-center justify-center rounded border shadow-md touch-none "+(selected?"border-primary ring-2 ring-primary":"border-white/70")+" "+(kind==="cast"?"bg-slate-700":"bg-amber-900")} style={{left:placement.x+"%",top:placement.y+"%",width:(kind==="cast"?12:9)*placement.scale/100+"%",height:(kind==="cast"?25:16)*placement.scale/100+"%",transform:"translate(-50%,-50%)",zIndex:selected?50:Math.round(placement.y/3)}}>
 {url?<img src={url} draggable={false} alt="" className="min-h-0 w-full flex-1 object-contain pointer-events-none"/>:<span className="text-white text-xs">{kind==="cast"?"Person":"Prop"}</span>}<span className="max-w-full truncate bg-black/65 px-1 text-[9px] text-white">{name}</span></button>;
}
export function SceneStage({plan,entries,onChange,disabled}:{plan:ScenePlan;entries:LoreEntry[];onChange:(p:ScenePlan)=>void;disabled:boolean}){
 const stage=useRef<HTMLDivElement>(null),drag=useRef<Selected|null>(null),latest=useRef(plan);
 latest.current=plan;
 const [selection,setSelection]=useState<Selected|null>(null);
 const chosen=selection?.kind==="cast"?plan.cast.find(p=>p.entryId===selection.id):plan.props.find(p=>selection?.kind==="prop"&&p.entryId===selection.id);
 const value=chosen?("position" in chosen?stagePlacement(chosen):chosen.placement):undefined;
 const place=entries.find(e=>e.id===plan.locationId&&!e.is_secret);
 const {data:background}=useSignedUrl(place?.cover_path??null);
 function move(target:Selected,patch:Partial<StagePlacement>){
 const p=latest.current;
 if(target.kind==="cast")onChange({...p,cast:p.cast.map(m=>{if(m.entryId!==target.id)return m;const placement=updatePlacement(stagePlacement(m),patch);return {...m,placement,position:positionForPlacement(placement)};})});
 else onChange({...p,props:p.props.map(m=>m.entryId===target.id?{...m,placement:updatePlacement(m.placement,patch)}:m)});
 }
 function start(target:Selected,e:React.PointerEvent<HTMLButtonElement>){if(disabled)return;setSelection(target);drag.current=target;stage.current?.setPointerCapture(e.pointerId);}
 function onMove(e:React.PointerEvent<HTMLDivElement>){if(!drag.current||!stage.current||disabled)return;const r=stage.current.getBoundingClientRect();move(drag.current,{x:(e.clientX-r.left)/r.width*100,y:(e.clientY-r.top)/r.height*100});}
 const entry=(id:string)=>entries.find(e=>e.id===id&&!e.is_secret);
 return <section className="rounded border p-2 space-y-2">
 <div className="flex justify-between items-center"><p className="text-sm font-medium">Interactive stage</p><span className="text-xs text-muted-foreground">Composition preview</span></div>
 <p className="text-xs text-muted-foreground">Drag characters or props, then adjust their relative scale. Tap an object to select it. Depth is approximated from screen position; this is not a 3D renderer.</p>
 <div ref={stage} onPointerMove={onMove} onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null} onLostPointerCapture={()=>drag.current=null} className="relative overflow-hidden rounded border bg-slate-900 touch-none" style={{aspectRatio:plan.format==="portrait"?"2/3":plan.format==="square"?"1/1":"3/2"}}>
 {background&&<img src={background} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40 pointer-events-none"/>}
 <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full"><path d="M33.33 0 V100 M66.67 0 V100 M0 33.33 H100 M0 66.67 H100" stroke="white" strokeOpacity=".35" strokeWidth=".3" strokeDasharray="2 2"/><text x="3" y="7" fill="white" fontSize="3">Background</text><text x="3" y="40" fill="white" fontSize="3">Midground</text><text x="3" y="73" fill="white" fontSize="3">Foreground</text></svg>
 {plan.cast.map(m=>{const e=entry(m.entryId),target:Selected={kind:"cast",id:m.entryId};return <Marker key={m.entryId} name={e?.name??"Unavailable character"} path={identityValue(e?.properties,"_identity_face")||e?.cover_path} kind="cast" placement={stagePlacement(m)} selected={selection?.kind==="cast"&&selection.id===m.entryId} disabled={disabled} onPointerDown={event=>start(target,event)} onClick={()=>setSelection(target)}/>;})}
 {plan.props.map(m=>{const e=entry(m.entryId),target:Selected={kind:"prop",id:m.entryId};return <Marker key={m.entryId} name={e?.name??"Unavailable prop"} path={e?.cover_path} kind="prop" placement={m.placement} selected={selection?.kind==="prop"&&selection.id===m.entryId} disabled={disabled} onPointerDown={event=>start(target,event)} onClick={()=>setSelection(target)}/>;})}
 </div>
 <label className="block text-xs">Selected object<select className="mt-1 w-full rounded border bg-background p-2" value={selection?selection.kind+":"+selection.id:""} disabled={disabled} onChange={e=>{const [kind,id]=e.target.value.split(":");setSelection(id?{kind:kind as Selected["kind"],id}:null);}}><option value="">Select object</option>{plan.cast.map(m=><option key={m.entryId} value={"cast:"+m.entryId}>{entry(m.entryId)?.name??"Unavailable character"}</option>)}{plan.props.map(m=><option key={m.entryId} value={"prop:"+m.entryId}>{entry(m.entryId)?.name??"Unavailable prop"}</option>)}</select></label>
 {selection&&value&&<div className="grid gap-2 sm:grid-cols-3">{([{key:"x",label:"Horizontal",min:5,max:95},{key:"y",label:"Vertical",min:5,max:95},{key:"scale",label:"Scale",min:40,max:180}] as const).map(f=><label key={f.key} className="block text-xs">{f.label} · {value[f.key]}%<input type="range" className="block w-full" min={f.min} max={f.max} disabled={disabled} value={value[f.key]} onChange={e=>move(selection,{[f.key]:Number(e.target.value)})}/></label>)}</div>}
 </section>;
}
