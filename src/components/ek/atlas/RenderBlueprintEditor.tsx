import {useRef,useState,type PointerEvent} from "react";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {useQueryClient} from "@tanstack/react-query";
import {toast} from "sonner";
import type {Feature,LoreEntry,MapRow} from "@/lib/ek/api";
import type {Pt,Rect} from "@/lib/ek/geometry";
import {blueprintKey,saveBlueprint,useBlueprint} from "@/lib/ek/atlas-blueprint-store";
import {blueprintSchema,blueprintIssues,changedZone,resolveZone,settlementZone,shapeRing,zoneLabels,zoneRole,ZONE_KINDS,type RenderBlueprint,type RenderZone} from "@/lib/ek/atlas-render-blueprint";
import {zoneContextFrame} from "@/lib/ek/atlas-render-hierarchy";

type Shape="rectangle"|"ellipse"|"polygon"|"freehand";
export function BlueprintOutlines({zones,W,H,selected}:{zones:readonly RenderZone[];W:number;H:number;selected?:string}){
 return <g pointerEvents="none">{zones.map(z=><polygon key={z.id} points={z.geometry.map(([x,y])=>`${x*W},${y*H}`).join(" ")} fill={z.locked||z.kind==="protected"?"#fbbf24":"#c084fc"} fillOpacity={z.id===selected?0.23:0.09} stroke={z.locked||z.kind==="protected"?"#fbbf24":"#e9b9ff"} strokeDasharray="5 3" strokeWidth={z.id===selected?2.5:1.4} vectorEffect="non-scaling-stroke"/>)}</g>;
}
export function RenderBlueprintEditor({map,url,features,lore,span,land,onRender,onClose}:{map:MapRow;url:string;features:Feature[];lore:LoreEntry[];span?:number|null;land?:Pt[][];onRender:(rect:Rect,zoneId:string)=>void;onClose:()=>void}){
 const query=useBlueprint(map),qc=useQueryClient();
 if(query.isPending)return <p role="status">Reading saved instructions…</p>;
 if(query.isError||!query.data)return <div role="alert" className="space-y-2"><p>{query.error?.message??"Could not read instructions."}</p><Button onClick={()=>void query.refetch()}>Retry</Button><Button variant="outline" onClick={onClose}>Close</Button></div>;
 return <BlueprintForm key={map.id} map={map} url={url} features={features} lore={lore} span={span} land={land} initial={query.data} onRender={onRender} onClose={onClose} onSaved={b=>qc.setQueryData(blueprintKey(map),b)}/>;
}
function BlueprintForm({map,url,features,lore,span,land,initial,onRender,onClose,onSaved}:{map:MapRow;url:string;features:Feature[];lore:LoreEntry[];span?:number|null;land?:Pt[][];initial:RenderBlueprint;onRender:(rect:Rect,zoneId:string)=>void;onClose:()=>void;onSaved:(b:RenderBlueprint)=>void}){
 const [basis,setBasis]=useState(initial),[doc,setDoc]=useState(initial),[selected,setSelected]=useState<string|null>(null),[shape,setShape]=useState<Shape>("rectangle"),[kind,setKind]=useState<RenderZone["kind"]>("trees"),[loreId,setLoreId]=useState(""),[points,setPoints]=useState<Pt[]>([]),[drawing,setDrawing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const start=useRef<Pt|null>(null),live=useRef<Pt[]>([]),svg=useRef<SVGSVGElement>(null);const w=map.width??1,h=map.height??1;
 const dirty=JSON.stringify(basis)!==JSON.stringify(doc);
 const selectedZone=doc.zones.find(z=>z.id===selected);
 const activeZones=doc.zones.map(z=>resolveZone(z,features,lore,map,span)).filter((z):z is RenderZone=>!!z);
 const towns=lore.filter(e=>e.type==="settlement"&&features.some(f=>f.kind==="marker"&&f.lore_entry_id===e.id&&!f.is_secret&&f.valid_from==null&&f.valid_to==null));
 const pin=features.find(f=>f.kind==="marker"&&f.lore_entry_id===loreId&&!f.is_secret&&f.valid_from==null&&f.valid_to==null);
 const town=lore.find(e=>e.id===loreId),suggestion=town&&pin?settlementZone(town.properties,pin.geometry[0],span,w,h):null;
 const review=blueprintIssues(doc,features,lore,map,span,land);
 const pending=doc.zones.filter(z=>changedZone(activeZones.find(a=>a.id===z.id)??z)).length;
 function patch(p:Partial<RenderZone>){if(!selectedZone)return;setDoc(d=>({...d,zones:d.zones.map(z=>z.id===selected?{...z,...p}:z)}));}
 function add(geometry:Pt[]){setError("");if(doc.zones.length>=40){setError("This map supports up to 40 instruction zones. Use a child map for additional detail.");return;}
 const z:RenderZone={id:crypto.randomUUID(),geometry,kind,brief:"",density:60,feather:15,locked:kind==="protected",promote:false,...(kind==="settlement"?{loreId}: {})};
 const next={...doc,zones:[...doc.zones,z]};if(!blueprintSchema.safeParse(next).success){setError("Draw a valid area, or link a sized settlement.");return;}
 setDoc(next);setSelected(z.id);setPoints([]);live.current=[];setDrawing(false);}
 function at(e:PointerEvent<SVGSVGElement>):Pt{
 const rect=e.currentTarget.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)),Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height))];
 }
 function down(e:PointerEvent<SVGSVGElement>){if(busy||kind==="settlement"||e.button!==0)return;const p=at(e);if(shape==="polygon"){setPoints(v=>v.length<128?[...v,p]:v);return;}e.currentTarget.setPointerCapture(e.pointerId);start.current=p;live.current=[p];setPoints([p]);setDrawing(true);}
 function move(e:PointerEvent<SVGSVGElement>){if(!start.current)return;const p=at(e);if(shape==="freehand"){const a=live.current.at(-1)!;if(live.current.length<128&&Math.hypot(p[0]-a[0],p[1]-a[1])>.003){live.current=[...live.current,p];setPoints(live.current);}}else setPoints(shapeRing(shape==="ellipse"?"ellipse":"rectangle",start.current,p));}
 function up(e:PointerEvent<SVGSVGElement>){const a=start.current;if(!a)return;start.current=null;setDrawing(false);const p=at(e);add(shape==="freehand"?live.current:shapeRing(shape==="ellipse"?"ellipse":"rectangle",a,p));}
 async function save():Promise<boolean>{if(busy)return false;setBusy(true);setError("");try{const b=await saveBlueprint(map,doc,basis);setBasis(b);onSaved(b);toast.success("Render instructions saved.");return true;}catch(e){setError((e as Error).message);return false;}finally{setBusy(false);}}
 async function renderZone(z:RenderZone){const current=resolveZone(z,features,lore,map,span),rect=current&&zoneContextFrame(current.geometry,w,h);if(!rect||z.locked||z.kind==="protected"){setError("This zone cannot be rendered. Check the linked placement and bounds.");return;}if(dirty&&!await save())return;onRender(rect,z.id);}
 return <div className="space-y-3">
 <label className="block text-sm font-medium">Map render instructions<Textarea value={doc.brief} maxLength={12000} rows={3} disabled={busy} onChange={e=>setDoc(d=>({...d,brief:e.target.value}))} placeholder="Describe this map's terrain, style, materials and atmosphere."/></label>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={doc.inherit} disabled={busy} onChange={e=>setDoc(d=>({...d,inherit:e.target.checked}))}/>Pass general instructions to newly rendered child maps</label>
 <section className="space-y-2 rounded border p-2">
 <div className="flex flex-wrap items-center gap-2"><label className="text-sm font-medium">New zone <select className="rounded border bg-background p-2" value={kind} disabled={busy||drawing} onChange={e=>{setKind(e.target.value as RenderZone["kind"]);setPoints([]);setLoreId("");}}>{ZONE_KINDS.map(k=><option key={k} value={k}>{zoneLabels[k]}</option>)}</select></label></div>
 <p className="text-xs text-muted-foreground">{zoneRole(kind,map.scale,span)}. Zones are render guides; they do not change canonical physical terrain.</p>
 {kind==="settlement"?<><label className="block text-xs">Placed town from lore<select className="block w-full rounded border bg-background p-2" value={loreId} onChange={e=>setLoreId(e.target.value)}><option value="">Choose a saved town pin</option>{towns.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><p className="text-xs">{suggestion?suggestion.diameterKm+" km across · "+suggestion.source+(suggestion.inside?"":" · outside this map"):"Use Place lore first to add an unplaced town. Set the real map width and population or dimensions for a suggested footprint."}</p><Button size="sm" disabled={!suggestion?.inside||doc.zones.some(z=>z.loreId===loreId)||busy} onClick={()=>suggestion&&add(suggestion.geometry)}>Add suggested footprint</Button></>:<div className="flex flex-wrap gap-1">{(["rectangle","ellipse","polygon","freehand"] as Shape[]).map(s=><Button key={s} size="sm" variant={s===shape?"secondary":"outline"} disabled={drawing||busy} onClick={()=>{setShape(s);setPoints([]);}}>{s==="ellipse"?"Circle / ellipse":s}</Button>)}{shape==="polygon"&&<Button size="sm" disabled={points.length<3||busy} onClick={()=>add(points)}>Finish polygon</Button>}<Button size="sm" variant="ghost" disabled={drawing||busy||!points.length} onClick={()=>setPoints([])}>Clear draft</Button></div>}
 <svg ref={svg} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Draw a render instruction zone on the map" className="w-full rounded border bg-slate-900 cursor-crosshair" style={{aspectRatio:w/h,touchAction:"none"}} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={()=>{start.current=null;setDrawing(false);setPoints([]);}}>
 <image href={url} width={w} height={h} preserveAspectRatio="none"/><BlueprintOutlines zones={activeZones} W={w} H={h} selected={selected??undefined}/>
 {kind==="settlement"&&suggestion?.inside&&<polygon points={suggestion.geometry.map(([x,y])=>`${x*w},${y*h}`).join(" ")} fill="#fbcfe8" fillOpacity=".25" stroke="#fbcfe8" vectorEffect="non-scaling-stroke" strokeWidth="2"/>}
 {points.length>0&&<polyline points={[...points,...(shape!=="polygon"&&points.length>2?[points[0]]:[])].map(([x,y])=>`${x*w},${y*h}`).join(" ")} fill="#fbcfe8" fillOpacity=".18" stroke="#fff" strokeWidth="2" vectorEffect="non-scaling-stroke"/>}</svg>
 <p className="text-xs text-muted-foreground">{shape==="polygon"?"Tap vertices, then Finish polygon.":"Drag on the map to define an approximate extent."}</p>
 </section>
 <div className="space-y-1"><h3 className="font-medium text-sm">Saved and draft zones · {pending} awaiting render</h3>{activeZones.some(z=>changedZone(z)&&!z.locked&&z.kind!=="protected")&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>{const next=activeZones.find(z=>changedZone(z)&&!z.locked&&z.kind!=="protected");if(next)void renderZone(next);}}>Review next changed zone</Button>}{doc.zones.map((z,i)=><button key={z.id} type="button" onClick={()=>setSelected(z.id)} className={"block w-full text-left p-2 rounded border text-sm "+(selected===z.id?"border-primary bg-primary/10":"")}><b>{i+1}. {lore.find(e=>e.id===z.loreId)?.name??zoneLabels[z.kind]}</b> · {z.locked?"Protected":changedZone(activeZones.find(a=>a.id===z.id)??z)?"Changed":"Rendered"}{!activeZones.some(a=>a.id===z.id)?" · Needs review":""}</button>)}</div>
 {selectedZone&&<section className="space-y-2 rounded border p-2"><h3 className="text-sm font-medium">{zoneLabels[selectedZone.kind]}</h3><Textarea aria-label="Zone instructions" placeholder="Instructions specific to this area" value={selectedZone.brief} maxLength={600} onChange={e=>patch({brief:e.target.value})}/><label className="block text-xs">Density {selectedZone.density}%<input type="range" className="w-full" min={0} max={100} value={selectedZone.density} onChange={e=>patch({density:Number(e.target.value)})}/></label><label className="block text-xs">Feather edges {selectedZone.feather}%<input type="range" className="w-full" min={0} max={50} value={selectedZone.feather} onChange={e=>patch({feather:Number(e.target.value)})}/></label><label className="flex gap-2 text-sm"><input type="checkbox" checked={selectedZone.locked||selectedZone.kind==="protected"} disabled={selectedZone.kind==="protected"} onChange={e=>patch({locked:e.target.checked})}/>Protect existing artwork inside this zone</label><label className="flex gap-2 text-sm"><input type="checkbox" checked={selectedZone.promote} disabled={selectedZone.locked} onChange={e=>patch({promote:e.target.checked})}/>Offer this instruction when updating the parent</label><div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy||selectedZone.locked||selectedZone.kind==="protected"} onClick={()=>void renderZone(selectedZone)}>Render selected zone</Button><Button variant="outline" size="sm" disabled={busy} onClick={()=>{if(window.confirm("Remove this render guide? Existing artwork and lore are retained.")){setDoc(d=>({...d,zones:d.zones.filter(z=>z.id!==selected)}));setSelected(null);}}}>Remove guide</Button></div></section>}
 {review.length>0&&<section className="rounded border p-2 text-xs text-amber-700 dark:text-amber-300"><b>Blueprint audit</b>{review.map(r=><p key={r}>{r}</p>)}</section>}
 {error&&<p role="alert" className="text-destructive text-sm">{error}</p>}
 <div className="flex flex-wrap gap-2"><Button disabled={!dirty||busy} onClick={()=>void save()}>{busy?"Saving…":"Save instructions"}</Button><Button variant="outline" disabled={busy} onClick={()=>{if(!dirty||window.confirm("Discard unsaved instructions?"))onClose();}}>Close</Button></div>
 </div>;
}
