import {useMemo,useState} from "react";
import {Button} from "@/components/ui/button";
import {SparkButton} from "@/components/ek/SparkButton";
import {useLoreIndex,useRelationships} from "@/lib/ek/api";
import {namedCatalog,eligibleNamedTarget,missingNamedContinents,missingNamedRegions,validNamedContinentAnchor} from "@/lib/ek/atlas-named-geography";
import {bbox,type Pt} from "@/lib/ek/geometry";
import {polygonArea} from "@/lib/ek/landmass";
import type {GuidedDraft,GuidedChange} from "@/lib/ek/atlas-guided-draft";
const points=(p:Pt[])=>p.map(([x,y])=>x*1000+","+y*500).join(" ");
const field="w-full min-w-0 rounded border bg-background p-2 text-sm";
export function AtlasNamedGeographyPanel({draft,projectId,blocked,onChange,onPlan}:{draft:GuidedDraft;projectId:string;blocked:boolean;onChange:(action:GuidedChange)=>void;onPlan:(kind:"continents"|"regions"|"authored",ids:string[])=>void}){
 const lore=useLoreIndex(projectId),relationships=useRelationships(projectId),coast=draft.request.approvedCoastlines;
 const catalog=useMemo(()=>namedCatalog(lore.data??[],relationships.data??[],draft.request.focusEntryId,coast),[lore.data,relationships.data,draft.request.focusEntryId,coast]);
 const [anchor,setAnchor]=useState(0),[continent,setContinent]=useState(""),[selected,setSelected]=useState(""),[group,setGroup]=useState(""),[smallerBatch,setSmallerBatch]=useState(true);
 const g=draft.namedGeography,editable=!draft.physical&&!g?.approved;
 const names=new Map(catalog?.continents.map(c=>[c.id,c.name])??[]);
 const order=useMemo(()=>coast.rings.map((p,index)=>({p,index,area:polygonArea(p)})).sort((a,b)=>b.area-a.area),[coast.rings]);
 const assignments=g?.assignments??[],areas=g?.areas??[],selectedRegion=areas.find(a=>a.entryId===selected);
 if(!draft.request.focusEntryId)return null;
 if(!lore.data||!relationships.data||lore.isError||relationships.isError)return <p className="rounded border p-3 text-xs">Loading named geographic lore and relationships. Refresh if they cannot be read.</p>;
 if(!catalog||!catalog.continents.length)return null;
 const missingContinents=g?missingNamedContinents(g,catalog):catalog.continents,missingRegions=g?missingNamedRegions(g,catalog):catalog.regions;
 const targetGroups=[...new Set(catalog.regions.flatMap(r=>r.group?[r.group]:[]))],activeGroup=targetGroups.includes(group)?group:targetGroups[0]??"";
 const groupTargets=catalog.regions.filter(t=>t.group===activeGroup),eligible=g?groupTargets.filter(t=>eligibleNamedTarget(g,t,coast)):[];
 const unplaced=eligible.filter(t=>!areas.some(a=>a.entryId===t.entry.id)),batch=unplaced.slice(0,smallerBatch?8:30);
 function setIdentity(entryId:string|null){
  if(!catalog?.world.realm_id||!coast.rings[anchor])return;
  const next=assignments.filter(a=>a.anchor!==anchor);if(entryId)next.push({entryId,anchor});
  onChange({kind:"setNamedContinents",realmId:catalog.world.realm_id,assignments:next});
 }
 return <section className="space-y-3 rounded-lg border p-3" aria-label="Named geography from lore">
  <h4 className="font-medium">Named geography · {g?.approved?"Approved":g?.continentsApproved?"Review regions":"Identify continents first"}</h4>
  <p className="text-xs text-muted-foreground">{catalog.continents.length} land-based continent / island records · {catalog.regions.length} named regions in {catalog.world.name}. Match the existing lore to this exact silhouette. Spark keeps all saved identities fixed and only suggests missing matches. Anonymous colours cannot replace these names.</p>
  <div className="relative overflow-hidden rounded border bg-[#dae9f2]" style={{aspectRatio:"2 / 1"}}>
   <svg viewBox="0 0 1000 500" className="block h-full w-full" role="img" aria-label="Numbered coastline and named geography">
    {order.map(({p,index,area})=>{const a=assignments.find(a=>a.anchor===index),b=bbox(p),highlight=!g?.continentsApproved&&anchor===index;return <g key={index}><polygon points={points(p)} fill={highlight?"#c28d39":a?"#8c9b72":"#3c4850"} stroke={highlight?"#fff":"#25313b"} strokeWidth={highlight?2:.7} onClick={()=>{setAnchor(index);setContinent(a?.entryId??"");}} className="cursor-pointer"/>{(area>.001||highlight)&&<text x={(b.x0+b.x1)*500} y={(b.y0+b.y1)*250} textAnchor="middle" fontSize="15" stroke="#243039" strokeWidth="2.5" paintOrder="stroke" fill="white" className="pointer-events-none">{index+1}</text>}</g>;})}
    {g?.continentsApproved&&areas.map(a=><polygon key={a.entryId} points={points(a.geometry)} fill={a.kind==="marine"?"#248acb22":a.kind==="subsurface"?"#a56be31a":"#e9c46a15"} stroke={a.kind==="marine"?"#197ab9":a.kind==="subsurface"?"#7b3eb1":"#eee1a7"} strokeDasharray={a.kind==="subsurface"?"4 3":undefined} strokeWidth="1.5" opacity={selected&&selected!==a.entryId?0.30:1} onClick={()=>setSelected(a.entryId)} className="cursor-pointer"/>)}
    {selectedRegion&&<polygon points={points(selectedRegion.geometry)} fill="#f5ca6955" stroke="#ffefaf" strokeWidth="3" className="pointer-events-none"/>}
   </svg>
  </div>
  {!g&&editable&&draft.regionStage!=="open"&&<Button type="button" className="w-full" disabled={blocked} onClick={()=>onChange({kind:"setNamedContinents",realmId:catalog.world.realm_id!,assignments:[]})}>Start named geography on this coastline</Button>}
  {!g?.continentsApproved&&editable&&draft.regionStage==="open"&&<>
   <SparkButton type="button" actions={["write"]} className="w-full h-auto min-h-11 whitespace-normal" disabled={blocked||!missingContinents.length} onClick={()=>{if(window.confirm("Suggest missing continent identities from the existing lore and numbered coastlines? Existing saved identities are locked. One Spark write charge may apply. Review the matches before approval."))onPlan("continents",[]);}}>Spark · {assignments.length?"match remaining continents":"match existing continents"}</SparkButton>
   <label className="block text-xs">Landmass outline<select className={field} value={anchor} disabled={blocked} onChange={e=>{const n=Number(e.target.value);setAnchor(n);setContinent(assignments.find(a=>a.anchor===n)?.entryId??"");}}>{order.map(({index,area})=><option key={index} value={index}>#{index+1} · {(area*100).toFixed(2)}% map area{assignments.find(a=>a.anchor===index)?" · "+names.get(assignments.find(a=>a.anchor===index)!.entryId):""}</option>)}</select></label>
   <label className="block text-xs">Continent identity<select className={field} value={continent} disabled={blocked} onChange={e=>setContinent(e.target.value)}><option value="">Unassigned</option>{catalog.continents.filter(c=>validNamedContinentAnchor(c,anchor,coast)).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={blocked||!catalog.continents.some(c=>c.id===continent&&validNamedContinentAnchor(c,anchor,coast))} onClick={()=>setIdentity(continent)}>Save identity</Button><Button type="button" size="sm" variant="outline" disabled={blocked||!assignments.some(a=>a.anchor===anchor)} onClick={()=>{setContinent("");setIdentity(null);}}>Unassign outline</Button></div>
   <div className="space-y-1 text-xs max-h-52 overflow-auto">{catalog.continents.map(c=><div key={c.id} className="flex items-start justify-between gap-2 border-b pb-1"><span className="break-words">{c.name}</span><span>{assignments.filter(a=>a.entryId===c.id).map(a=>"#"+(a.anchor+1)).join(", ")||"Unmatched"}</span></div>)}</div>
   <Button type="button" className="w-full min-h-11 whitespace-normal h-auto" disabled={blocked||!assignments.length} onClick={()=>{if(!missingContinents.length||window.confirm(missingContinents.length+" continent identities remain unmatched: "+missingContinents.map(c=>c.name).join(", ")+". Continue with the reviewed assignments only?"))onChange({kind:"approveNamedContinents",allowMissing:!!missingContinents.length});}}>Approve continent identities · {catalog.continents.length-missingContinents.length}/{catalog.continents.length}</Button>
  </>}
  {g?.continentsApproved&&<>
   <p className="text-xs text-muted-foreground">Approved continent identities: {assignments.length} outline(s). {missingContinents.length?missingContinents.length+" lore identities remain unmatched.":""} Named regions are separate, overlapping geographic outlines; the sea and subsurface layers remain distinct.</p>
   {editable&&<Button type="button" size="sm" variant="outline" disabled={blocked} onClick={()=>{if(window.confirm("Reopen continent identities? Current named region proposals will be cleared in the active revision; saved history and the coastline are retained."))onChange({kind:"reopenNamedContinents"});}}>Reopen continent identities</Button>}
   {editable&&<div className="space-y-2 rounded border p-2"><p className="text-xs font-medium">Start with existing lore coordinates</p><p className="text-xs text-muted-foreground">Explicit continental coordinate ranges become reviewable, coast-fitted outlines for free. Existing placements are retained. Use Spark for descriptions without usable coordinates.</p><Button type="button" variant="outline" className="w-full min-h-11 h-auto whitespace-normal" disabled={blocked||!missingRegions.length} onClick={()=>onPlan("authored",[])}>Place known coordinates · free</Button></div>}
   <label className="block text-xs">Region group<select className={field} value={activeGroup} onChange={e=>setGroup(e.target.value)}>{targetGroups.map(id=><option key={id} value={id}>{id==="marine"?"Seas, straits & coastal waters":names.get(id)??"Parent continent"} · {catalog.regions.filter(r=>r.group===id).length}</option>)}</select></label>
   {editable&&<><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={smallerBatch} onChange={e=>setSmallerBatch(e.target.checked)}/> Smaller batches (up to 8 per request)</label><SparkButton type="button" actions={["write"]} className="w-full h-auto min-h-11 whitespace-normal" disabled={blocked||!batch.length} onClick={()=>{if(window.confirm("Propose "+batch.length+" missing named region outlines in this group? One Spark write charge applies; review the results before approval."))onPlan("regions",batch.map(t=>t.entry.id));}}>Spark · place {batch.length} remaining region(s)</SparkButton></>}
   <div className="space-y-1 max-h-72 overflow-auto">{groupTargets.map(t=>{const area=areas.find(a=>a.entryId===t.entry.id),issue=g.issues.find(i=>i.entryId===t.entry.id);return <div key={t.entry.id} className={"flex gap-2 items-start justify-between rounded border p-2 text-xs "+(selected===t.entry.id?"border-primary":"")}><button type="button" className="text-left min-w-0 flex-1" onClick={()=>setSelected(t.entry.id)}><strong className="break-words">{t.entry.name}</strong><span className="block text-muted-foreground">{t.kind==="marine"?"Marine":t.kind==="subsurface"?"Subsurface":"Land"} · {area?(area.note.startsWith("Authored body-text extent")?"From authored coordinates":"Proposed"):!eligibleNamedTarget(g,t,coast)?"Parent not mapped":"Not placed"}{issue?" · "+issue.reason:""}</span>{selected===t.entry.id&&area&&<span className="block pt-1">{area.note}</span>}</button>{editable&&area&&<Button type="button" size="sm" variant="ghost" disabled={blocked} onClick={()=>onChange({kind:"removeNamedRegion",entryId:t.entry.id})}>Remove</Button>}</div>;})}</div>
   {catalog.regions.some(r=>!r.group)&&<details className="text-xs"><summary>{catalog.regions.filter(r=>!r.group).length} regions need parent-lore review</summary>{catalog.regions.filter(r=>!r.group).map(r=><p key={r.entry.id}>{r.entry.name} · no unique eligible parent continent</p>)}</details>}
   <p className="text-xs">{catalog.regions.length-missingRegions.length}/{catalog.regions.length} named region records placed. {missingRegions.length?"Unplaced regions are not invented or assigned elsewhere.":""}</p>
   {missingRegions.length>0&&<details className="text-xs"><summary>Unplaced named regions ({missingRegions.length})</summary>{missingRegions.map(t=><p key={t.entry.id}>{t.entry.name}</p>)}</details>}
   {editable&&<Button type="button" className="w-full min-h-11 h-auto whitespace-normal" disabled={blocked||(!areas.length&&catalog.regions.length>0)} onClick={()=>{if(window.confirm(missingRegions.length?"Approve the reviewed outlines and continue without "+missingRegions.length+" unplaced named region(s)? Missing regions remain in lore.":"Approve all reviewed named regions and continue to terrain?"))onChange({kind:"approveNamedRegions",allowMissing:!!missingRegions.length});}}>Approve named geography · continue to terrain</Button>}
   {g.approved&&!draft.physical&&<Button type="button" variant="outline" size="sm" disabled={blocked} onClick={()=>onChange({kind:"reopenNamedRegions"})}>Reopen named regions</Button>}
  </>}
 </section>;
}
