import {useMemo,useState} from "react";
import {Link} from "@tanstack/react-router";
import {Button} from "@/components/ui/button";
import type {Pt} from "@/lib/ek/geometry";
import type {LivingGeography,LivingKind} from "@/lib/ek/atlas-living-geography";
import {relLabel} from "@/lib/ek/lore-types";
import {formatYear,type YearFormat} from "@/lib/ek/calendar";
const points=(r:Pt[])=>r.map(([x,y])=>x*1000+","+y*500).join(" ");
export function LivingGeographyView({projectId,report,coasts,year=null,calendar,onFocus}:{projectId:string;report:LivingGeography;coasts:Pt[][];year?:number|null;calendar?:YearFormat|null;onFocus?:(id:string)=>void}){
 const [kind,setKind]=useState<LivingKind|"all">("all"),[search,setSearch]=useState(""),[choice,setChoice]=useState("");
 const candidates=report.subjects.filter(s=>(kind==="all"||kind===s.kind)&&s.name.toLowerCase().includes(search.trim().toLowerCase()));
 const selected=candidates.find(s=>s.entryId===choice)??candidates[0];
 const ids=new Set(selected?.associations.flatMap(a=>a.anchorIds)??[]);
 const shapes=report.anchors.filter(a=>ids.has(a.id)),byId=useMemo(()=>new Map(report.anchors.map(a=>[a.id,a])),[report.anchors]);
 const count=report.subjects.reduce((n,s)=>n+s.associations.filter(a=>a.status==="mapped").length,0);
 const period=(a:{from:number|null;to:number|null})=>a.from===null&&a.to===null?"Undated":(a.from===null?"Open":formatYear(a.from,calendar))+" – "+(a.to===null?"Open":formatYear(a.to,calendar));
 if(!report.worldReady)return <p className="text-xs text-muted-foreground">Link this world map to a canonical world and its calendar to inspect living geography.</p>;
 return <section className="space-y-3 min-w-0" aria-label="Live habitats and cultural associations">
  <div><h4 className="text-sm font-medium">Living geography</h4><p className="text-xs text-muted-foreground">Live recorded habitats, cultural homes and explicit migration routes. Outlines reference existing localities; they are not exclusive territory, measured range limits or guaranteed occupancy.</p></div>
  <p className="text-xs"><b>{report.subjects.length}</b> lore subjects · {count} mapped associations{year===null?" · all recorded periods, not simultaneous occupancy":""}{report.unassigned?" · "+report.unassigned+" locally associated entries need an explicit world/calendar":""}</p>
  <div className="flex flex-wrap gap-1">{(["all","habitat","culture"] as const).map(v=><Button key={v} type="button" variant={kind===v?"secondary":"outline"} size="sm" onClick={()=>{setKind(v);setChoice("");}}>{v==="all"?"All":v==="habitat"?"Habitats":"Culture"}</Button>)}</div>
  <input aria-label="Search living geography lore" placeholder="Find a species or culture…" value={search} onChange={e=>{setSearch(e.target.value);setChoice("");}} className="min-h-10 w-full rounded border bg-background p-2 text-sm"/>
  <select aria-label="Living geography subject" className="min-h-11 w-full rounded border bg-background p-2 text-sm" value={selected?.entryId??""} onChange={e=>setChoice(e.target.value)}>{!selected&&<option value="">No matching lore</option>}{candidates.map(s=><option key={s.entryId} value={s.entryId}>{s.name}</option>)}</select>
  {selected&&<><div className="rounded border bg-[#dce9ee] overflow-hidden"><svg viewBox="0 0 1000 500" preserveAspectRatio="none" className="block aspect-[2/1] w-full" aria-label="Mapped locality references">
   {coasts.map((r,i)=><polygon key={i} points={points(r)} fill="#b4bc99" stroke="#818a6c" strokeWidth=".75"/>)}
   {shapes.map(a=>{const colour=a.environment==="marine"?"#1769a0":a.environment==="subsurface"?"#8250a5":selected.kind==="culture"?"#a96a3d":"#357950";return a.kind==="area"?<polygon key={a.id} points={points(a.geometry)} fill={colour} fillOpacity=".16" stroke={colour} strokeWidth="2" strokeDasharray="5 3" vectorEffect="non-scaling-stroke"/>:a.kind==="line"?<polyline key={a.id} points={points(a.geometry)} fill="none" stroke={colour} strokeWidth="2.5" strokeDasharray="5 3" vectorEffect="non-scaling-stroke"/>:<circle key={a.id} cx={a.geometry[0][0]*1000} cy={a.geometry[0][1]*500} r="5" fill={colour} stroke="white" strokeWidth="1.5"/>;})}
  </svg></div><p className="text-xs"><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:selected.entryId}} className="font-medium underline">{selected.name}</Link> · {selected.associations.filter(a=>a.status==="mapped").length} mapped of {selected.associations.length} recorded locality associations</p>
  <div className="space-y-1 max-h-64 overflow-auto">{selected.associations.map((a,i)=><article key={a.targetId+":"+i} className="rounded border p-2 text-xs"><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:a.targetId}} className="font-medium underline">{a.name}</Link><p>{a.relations.map(r=>relLabel(r,false)).join(" / ")} · {period(a)}</p><p className="text-muted-foreground">{a.status==="mapped"?"Mapped reference":a.status==="world"?"World-level":a.status==="review"?"Needs review":"Unmapped / not visible"} · {a.reason}</p>{onFocus&&a.anchorIds.map(id=>byId.get(id)).filter(x=>!!x?.featureId).slice(0,6).map(x=><Button key={x!.id} type="button" size="sm" variant="ghost" onClick={()=>onFocus(x!.featureId!)}>Show on map</Button>)}</article>)}{!selected.associations.length&&<p className="text-xs text-muted-foreground">No eligible same-world locality relationship. Add a recorded habitat, residence or cultural home in lore. No position will be invented.</p>}</div>
  <p className="text-xs text-muted-foreground">Marine, underground and surface references retain their different geographic meaning. A migration line is shown only for an explicit migrates-along relationship to a mapped route. This view does not save duplicate map shapes.</p></>}
 </section>;
}
