import {useEffect,useMemo,useRef,useState} from "react";
import {getRouteApi,Link} from "@tanstack/react-router";
import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {useRelationships,useMyRole,type LoreEntry,type Realm} from "@/lib/ek/api";
import {readAllPages} from "@/lib/ek/pagination";
import {calendarForRealm,convertRealmYear,type StoredAnchor,type SharedEvent} from "@/lib/ek/chronology";
import {formatSpan,formatYear,parseCalendarYear,eraFor,type YearFormat,type EraDef} from "@/lib/ek/calendar";
import {characterLifeTimeline} from "@/lib/ek/character-life-timeline";
import {readLivingChronology} from "@/lib/ek/living-chronology";
import {sceneDateRealm} from "@/lib/ek/scene-chronology";
import {typeDef,relLabel} from "@/lib/ek/lore-types";
import {buildLaneGroups,laneRows,localLaneYear,sharedLaneKeys,normaliseLaneIds,MAX_LANES,type ExplorerLane,type LaneSpec,type LaneGroup,type LaneMoment,type AxisMoment} from "@/lib/ek/timeline-lanes";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
import {ExplorerDateLinks} from "@/components/ek/ExplorerDateLinks";
import {ArrowLeft,ArrowRight,Plus,X,Maximize,Minimize} from "lucide-react";
type Cal=YearFormat&{id:string;name:string;realm_id:string|null;is_default:boolean};
type Era=EraDef&{calendar_id:string|null};
type SavedView={name:string;ids:string[]};
const colours=["#608dc9","#c5a15a","#9d86c9","#61a28e","#c67e85","#739ab0","#b48d65","#87966a"];
function validSaved(raw:unknown):SavedView[]{
 if(!Array.isArray(raw))return [];
 return raw.flatMap(v=>v&&typeof v.name==="string"&&v.name.trim()&&Array.isArray(v.ids)?[{name:v.name.slice(0,60),ids:v.ids.filter((id:unknown):id is string=>typeof id==="string").slice(0,MAX_LANES)}]:[]).slice(0,12);
}
export function MultiTimeline({projectId,realms,lore,calendars,anchors,shares,eras,initialRealm,initialYear,initialFocus}:{projectId:string;realms:Realm[];lore:LoreEntry[];calendars:Cal[];anchors:StoredAnchor[];shares:SharedEvent[];eras:Era[];initialRealm?:string;initialYear?:number;initialFocus?:string}){
 const {user}=getRouteApi("/_authenticated").useRouteContext(),{data:role}=useMyRole(projectId);
 const canEdit=role==="owner"||role==="editor";
 const {data:edges=[],isError:edgeError}=useRelationships(projectId);
 const chapters=useQuery({queryKey:["timeline-chapters",projectId],queryFn:async()=>{
  const [books,chapters]=await Promise.all([readAllPages(async(offset,size)=>{const r=await supabase.from("manuscripts").select("id,title").eq("project_id",projectId).order("id").range(offset,offset+size-1);if(r.error)throw r.error;return r.data;}),readAllPages(async(offset,size)=>{const r=await supabase.from("chapters").select("id,manuscript_id,title,year,year_realm_id,location_id,sort_order").eq("project_id",projectId).order("id").range(offset,offset+size-1);if(r.error)throw r.error;return r.data;})]);return {books,chapters};
 }});
 const visible=useMemo(()=>lore.filter(e=>e.project_id===projectId&&(canEdit||!e.is_secret)),[lore,projectId,canEdit]);
 const byId=useMemo(()=>new Map(visible.map(e=>[e.id,e])),[visible]),realmIds=useMemo(()=>realms.map(r=>r.id),[realms]);
 const chaptersByBook=useMemo(()=>{const m=new Map<string,NonNullable<typeof chapters.data>["chapters"]>();for(const c of chapters.data?.chapters??[]){const rows=m.get(c.manuscript_id)??[];rows.push(c);m.set(c.manuscript_id,rows);}return m;},[chapters.data]);
 const specs=useMemo<LaneSpec[]>(()=>[
  ...realms.map(r=>({id:"world:"+r.id,title:r.name,realmId:r.id,kind:"world" as const})),
  ...visible.map(e=>({id:"lore:"+e.id,title:e.name,realmId:e.realm_id,kind:"lore" as const})),
  ...(chapters.data?.books??[]).map(b=>{const cs=chaptersByBook.get(b.id)??[];const ref=cs.filter(c=>c.year!==null).sort((a,b)=>a.sort_order-b.sort_order).map(c=>sceneDateRealm(realmIds,c.year_realm_id,byId.get(c.location_id??"")?.realm_id)).find(Boolean)??null;return {id:"book:"+b.id,title:b.title,realmId:ref,kind:"manuscript" as const};}),
 ],[realms,visible,chapters.data,chaptersByBook,realmIds,byId]);
 const defaults=()=>[...new Set([...(initialRealm&&realmIds.includes(initialRealm)?["world:"+initialRealm]:[]),...(initialFocus&&byId.has(initialFocus)?["lore:"+initialFocus]:[]),...realms.slice(0,2).map(r=>"world:"+r.id)])].slice(0,Math.max(2,initialFocus?3:2));
 const [selection,setSelection]=useState<string[]>(defaults),[saved,setSaved]=useState<SavedView[]>([]),[saveName,setSaveName]=useState(""),[query,setQuery]=useState(""),[adding,setAdding]=useState(false),[compact,setCompact]=useState(true),[expanded,setExpanded]=useState(false),[filter,setFilter]=useState("");
 const storageKey="fi-timelines-v1:"+user.id+":"+projectId;
 useEffect(()=>{try{const raw=JSON.parse(localStorage.getItem(storageKey)??"null");setSaved(validSaved(raw?.views));if(!initialRealm&&!initialFocus&&Array.isArray(raw?.selection))setSelection(raw.selection.filter((id:unknown):id is string=>typeof id==="string").slice(0,MAX_LANES));}catch{}},[storageKey]);
 useEffect(()=>{if(!expanded)return;const handle=(e:KeyboardEvent)=>{if(e.key==="Escape")setExpanded(false);};window.addEventListener("keydown",handle);return()=>window.removeEventListener("keydown",handle);},[expanded]);
 const selected=normaliseLaneIds(selection,specs);
 const selectedSpecs=selected.map(id=>specs.find(s=>s.id===id)!);
 const remember=(next:string[],views=saved)=>{setSelection(next);setSaved(views);try{localStorage.setItem(storageKey,JSON.stringify({selection:next,views}));}catch{/* local storage is optional */}};
 function move(id:string,delta:number){const ids=[...selected],i=ids.indexOf(id),j=i+delta;if(i<0||j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j]!,ids[i]!];remember(ids);}
 const choices=specs.filter(s=>!selected.includes(s.id)&&(!query.trim()||s.title.toLowerCase().includes(query.trim().toLowerCase()))).sort((a,b)=>Number(b.kind==="world")-Number(a.kind==="world")||a.title.localeCompare(b.title));
 const lanes=useMemo<ExplorerLane[]>(()=>selectedSpecs.map(spec=>{
  const moments:LaneMoment[]=[];
  const addEntry=(e:LoreEntry,kind=typeDef(e.type).label,asRealm=e.realm_id,start=e.start_year,end=e.end_year)=>{
   if(start===null||!Number.isFinite(start))return;
   const id="entry:"+e.id+":"+String(asRealm);
   if(moments.some(m=>m.id===id))return;
   moments.push({id,title:e.name,realmId:asRealm,start,end,entryId:e.id,sharedKey:e.id,detail:e.summary??undefined,kind});
  };
  if(spec.kind==="world"){
   for(const e of visible)if(e.realm_id===spec.realmId)addEntry(e);
   for(const share of shares){if(share.project_id!==projectId||share.realm_id!==spec.realmId)continue;const e=byId.get(share.entry_id);if(!e||e.start_year===null||!e.realm_id||e.realm_id===spec.realmId)continue;
    const start=convertRealmYear(e.start_year,e.realm_id,spec.realmId,realmIds,anchors),end=e.end_year===null?null:convertRealmYear(e.end_year,e.realm_id,spec.realmId,realmIds,anchors);
    if(start!==null&&(e.end_year===null||end!==null))addEntry(e,"Shared event",spec.realmId,start,end);
   }
  }else if(spec.kind==="lore"){
   const entry=byId.get(spec.id.slice(5));if(entry){
    addEntry(entry,"Recorded active period");
    for(const edge of edges){if(edge.project_id!==projectId||edge.source_id!==entry.id&&edge.target_id!==entry.id)continue;
     const other=byId.get(edge.source_id===entry.id?edge.target_id:edge.source_id);if(!other)continue;
     if(other.type==="event")addEntry(other,relLabel(edge.rel_type,edge.target_id===entry.id));
     if(edge.valid_from!==null||edge.valid_to!==null){const source=byId.get(edge.source_id);if(!source)continue;const start=edge.valid_from??edge.valid_to;if(start===null)continue;moments.push({id:"edge:"+edge.id,title:relLabel(edge.rel_type,edge.target_id===entry.id)+" · "+other.name,realmId:source.realm_id,start,end:edge.valid_from!==null?edge.valid_to:null,entryId:other.id,kind:"Relationship period"});}
    }
    if(canEdit&&["character","ruler"].includes(entry.type)){
     for(const m of characterLifeTimeline(entry,visible,projectId))if(m.year!==undefined&&!m.excluded&&m.kind!=="Active period"){moments.push({id:"life:"+m.id,title:m.title,realmId:entry.realm_id,start:m.year,end:null,entryId:entry.id,detail:m.detail,kind:m.kind});}
     const living=readLivingChronology(entry.properties);
     if(living){moments.push({id:"checkpoint",title:"Recorded age checkpoint",realmId:living.checkpoint.realmId,start:living.checkpoint.year,end:null,entryId:entry.id,kind:"Age "+living.checkpoint.age});for(const j of living.journeys){moments.push({id:"depart:"+j.id,title:j.title+" · departure",realmId:j.fromRealmId,start:j.departureYear,end:null,entryId:entry.id,kind:"Journey"},{id:"arrive:"+j.id,title:j.title+" · arrival",realmId:j.toRealmId,start:j.arrivalYear,end:null,entryId:entry.id,kind:"Journey"});}}
    }
   }
  }else{for(const c of chaptersByBook.get(spec.id.slice(5))??[]){if(c.year===null)continue;const realm=sceneDateRealm(realmIds,c.year_realm_id,byId.get(c.location_id??"")?.realm_id);moments.push({id:"chapter:"+c.id,title:c.title,realmId:realm,start:c.year,end:null,chapterId:c.id,bookId:c.manuscript_id,kind:"Chapter"});}}
  const term=filter.trim().toLowerCase();return {...spec,moments:term?moments.filter(m=>(m.title+" "+m.kind+" "+(m.detail??"")).toLowerCase().includes(term)):moments};
 }),[selected.join("|"),specs,visible,shares,anchors,byId,edges,projectId,realmIds,chaptersByBook,canEdit,filter]);
 const groups=useMemo(()=>buildLaneGroups(lanes,realmIds,anchors),[lanes,realmIds,anchors]);
 const initialRef=initialRealm&&realmIds.includes(initialRealm)?initialRealm:null;
 return <section className={expanded?"fixed inset-0 z-[100] overflow-auto bg-background p-3 sm:p-5":"mt-5 min-w-0 space-y-4"}>
  <div className="space-y-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-display text-xl">Parallel timelines</h2><p className="text-xs text-muted-foreground">Compare up to {MAX_LANES} worlds, lore histories or manuscripts. Matching dates share a row only when their calendars agree.</p></div><Button type="button" variant="outline" size="sm" onClick={()=>setExpanded(v=>!v)}>{expanded?<Minimize className="size-4"/>:<Maximize className="size-4"/>}{expanded?"Exit fullscreen":"Fullscreen"}</Button></div>
   <div className="flex flex-wrap gap-1.5">{selectedSpecs.map((s,i)=><div key={s.id} className="flex min-w-0 items-center gap-1 rounded-lg border bg-card p-1.5" style={{borderLeft:"3px solid "+colours[i%colours.length]}}><span className="max-w-36 truncate text-xs font-medium" title={s.title}>{s.title}</span><Button type="button" size="icon" variant="ghost" className="size-7" disabled={i===0} aria-label={"Move "+s.title+" left"} onClick={()=>move(s.id,-1)}><ArrowLeft className="size-3"/></Button><Button type="button" size="icon" variant="ghost" className="size-7" disabled={i===selected.length-1} aria-label={"Move "+s.title+" right"} onClick={()=>move(s.id,1)}><ArrowRight className="size-3"/></Button><Button type="button" size="icon" variant="ghost" className="size-7" aria-label={"Remove "+s.title} onClick={()=>remember(selected.filter(id=>id!==s.id))}><X className="size-3"/></Button></div>)}<Button type="button" size="sm" variant="outline" disabled={selected.length>=MAX_LANES} onClick={()=>setAdding(v=>!v)}><Plus className="size-4"/>Add timeline</Button></div>
   {adding&&<div className="space-y-2 rounded-lg border p-3"><Input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search worlds, characters, factions, books…"/><div className="max-h-60 overflow-y-auto">{choices.slice(0,60).map(s=><button type="button" key={s.id} className="block w-full border-b p-2 text-left text-sm hover:bg-accent" onClick={()=>{remember([...selected,s.id]);setQuery("");setAdding(false);}}>{s.title}<span className="ml-2 text-xs text-muted-foreground">{s.kind==="lore"?typeDef(byId.get(s.id.slice(5))?.type??"").label:s.kind}</span></button>)}{!choices.length&&<p className="text-sm text-muted-foreground">No matching timelines.</p>}</div>{choices.length>60&&<p className="text-xs text-muted-foreground">Search to find additional entries.</p>}</div>}
   <div className="flex flex-wrap gap-2"><Input className="min-w-0 flex-1" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Filter events across lanes"/><Button type="button" variant="outline" size="sm" onClick={()=>setCompact(v=>!v)}>{compact?"Detailed":"Compact"} view</Button></div>
   <details className="rounded-lg border p-2"><summary className="cursor-pointer text-sm">Saved timeline combinations</summary><div className="mt-2 flex gap-2"><Input value={saveName} onChange={e=>setSaveName(e.target.value)} maxLength={60} placeholder="View name"/><Button type="button" size="sm" disabled={!saveName.trim()||!selected.length} onClick={()=>{remember(selected,[{name:saveName.trim(),ids:selected},...saved.filter(s=>s.name!==saveName.trim())].slice(0,12));setSaveName("");}}>Save view</Button></div>{saved.map(s=><div key={s.name} className="mt-2 flex items-center gap-2"><Button type="button" variant="ghost" size="sm" className="min-w-0 flex-1 justify-start truncate" onClick={()=>remember(normaliseLaneIds(s.ids,specs))}>{s.name}</Button><Button type="button" variant="ghost" size="sm" onClick={()=>remember(selected,saved.filter(x=>x.name!==s.name))}>Remove</Button></div>)}<p className="mt-2 text-xs text-muted-foreground">Saved for this account on this device; no lore is modified.</p></details>
   {(edgeError||chapters.isError)&&<p className="text-xs text-destructive">Some linked relationships or manuscripts could not be loaded. Available timelines are still shown.</p>}
  </div>
  {!groups.length&&<p className="mt-4 rounded border p-4 text-sm text-muted-foreground">Add a world, lore entry or manuscript to start comparing.</p>}
  {groups.map((group,i)=><TimelineGroup key={group.id+":"+group.lanes.map(l=>l.id).join("|")} projectId={projectId} group={group} calendars={calendars} realms={realms} lore={visible} anchors={anchors} eras={eras} compact={compact} separate={groups.length>1} initialYear={i===0&&initialYear!==undefined&&initialRef?group.reference===initialRef?initialYear:convertRealmYear(initialYear,initialRef,group.reference,realmIds,anchors)??undefined:undefined}/>)}
 </section>;
}
function TimelineGroup({projectId,group,calendars,realms,lore,anchors,eras,compact,separate,initialYear}:{projectId:string;group:LaneGroup;calendars:Cal[];realms:Realm[];lore:LoreEntry[];anchors:StoredAnchor[];eras:Era[];compact:boolean;separate:boolean;initialYear?:number}){
 const cal=(realm:string|null)=>calendarForRealm(calendars,realm),refCal=cal(group.reference);
 const [from,setFrom]=useState(""),[to,setTo]=useState(""),[range,setRange]=useState<[number|null,number|null]>([null,null]),[error,setError]=useState(""),[selectedYear,setSelectedYear]=useState<number|null>(initialYear??null),[limit,setLimit]=useState(120),[closed,setClosed]=useState<string[]>([]);
 const rows=useMemo(()=>laneRows(group,...range),[group,range]);
 const scroll=useRef<HTMLDivElement>(null);
 const target=useRef<number|null>(initialYear??null);
 const [jumpYear,setJumpYear]=useState<number|null>(initialYear??null);
 function jumpTo(year:number){const candidates=rows.map((r,i)=>({year:r.year,i}));if(!candidates.length)return;const nearest=candidates.reduce((a,b)=>Math.abs(a.year-year)<=Math.abs(b.year-year)?a:b);setLimit(v=>Math.max(v,nearest.i+1));setClosed([]);setJumpYear(nearest.year);target.current=nearest.year;}
 useEffect(()=>{if(initialYear!==undefined)jumpTo(initialYear);},[initialYear]);
 useEffect(()=>{if(target.current===null||!scroll.current)return;const row=Array.from(scroll.current.querySelectorAll<HTMLElement>("[data-timeline-year]")).find(el=>Number(el.dataset.timelineYear)===target.current);if(row){const box=scroll.current;box.scrollTop+=row.getBoundingClientRect().top-box.getBoundingClientRect().top-58;target.current=null;}},[jumpYear,limit,closed,rows]);
 const refEras=eras.filter(e=>refCal&&e.calendar_id===refCal.id);
 const grouped:{id:string;name:string;rows:typeof rows}[]=[];
 for(const r of rows.slice(0,limit)){const er=eraFor(r.year,refEras),name=er?.name??"Other dates",last=grouped.at(-1);if(last?.name===name)last.rows.push(r);else grouped.push({id:(er?.id??"other")+":"+r.year,name,rows:[r]});}
 const grid={gridTemplateColumns:"repeat("+group.lanes.length+",minmax("+(compact?148:235)+"px,1fr))",minWidth:group.lanes.length*(compact?148:235)};
 const refName=realms.find(r=>r.id===group.reference)?.name??"Unassigned local dates";
 function apply(){const a=from.trim()?parseCalendarYear(from,refCal):null,b=to.trim()?parseCalendarYear(to,refCal):null;if(from.trim()&&a===null||to.trim()&&b===null||a!==null&&b!==null&&a>b){setError("Enter a valid date range.");return;}setRange([a,b]);setLimit(120);setError("");}
 const card=(m:AxisMoment,lane:ExplorerLane,colour:string)=>{const e=m.moment.entryId?lore.find(x=>x.id===m.moment.entryId):undefined;return <article key={m.moment.id} className="min-w-0 rounded-md border bg-card p-2" style={{borderLeft:"3px solid "+colour}}>
  <p className="text-[11px] text-muted-foreground">{m.moment.kind} · {formatSpan(m.moment.start,m.moment.end,cal(m.moment.realmId))}</p>
  {m.moment.chapterId&&m.moment.bookId?<Link className="break-words text-sm font-medium hover:text-primary" to="/p/$projectId/write" params={{projectId}} search={{book:m.moment.bookId,chapter:m.moment.chapterId}}>{m.moment.title}</Link>:e?<Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:e.id}} className="flex items-start gap-1.5 text-sm font-medium hover:text-primary"><LoreEntryIcon type={e.type} properties={e.properties} className="size-5 shrink-0"/><span className="min-w-0 break-words">{m.moment.title}</span></Link>:<p className="break-words text-sm font-medium">{m.moment.title}</p>}
  {m.end!==null&&m.end>m.start&&<div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground"><span className="h-1.5 w-8 rounded-full" style={{background:colour}}/>Recorded duration</div>}
  {!compact&&m.moment.detail&&<details className="mt-1 text-xs"><summary className="cursor-pointer text-muted-foreground">Details</summary><p className="mt-1 whitespace-pre-wrap break-words">{m.moment.detail}</p></details>}
 </article>};
 return <div className="mt-4 min-w-0 space-y-2 rounded-xl border p-2 sm:p-3">
  <div className="flex flex-wrap items-baseline gap-2"><h3 className="font-medium">{refName} reference</h3><span className="text-xs text-muted-foreground">{group.lanes.length} lane{group.lanes.length===1?"":"s"} · {rows.length} date rows</span></div>
  {group.conflict?<p className="text-xs text-destructive">Saved temporal anchors conflict. This calendar is shown independently.</p>:separate&&group.independent?<p className="text-xs text-muted-foreground">Independent chronology; no simultaneous alignment with the other group is implied.</p>:null}
  <details className="rounded border p-2"><summary className="cursor-pointer text-xs">Date range / zoom to period</summary><div className="mt-2 flex flex-wrap gap-1"><Input className="min-w-24 flex-1" value={from} onChange={e=>setFrom(e.target.value)} placeholder="From"/><Input className="min-w-24 flex-1" value={to} onChange={e=>setTo(e.target.value)} placeholder="Until"/><Button type="button" size="sm" onClick={apply}>Apply</Button><Button type="button" size="sm" variant="ghost" onClick={()=>{setFrom("");setTo("");setRange([null,null]);setError("");setLimit(120);}}>All dates</Button></div>{error&&<p className="text-xs text-destructive">{error}</p>}</details>
  {selectedYear!==null&&<div className="rounded-lg border bg-accent/30 p-2 text-xs"><p className="mb-1 font-medium">Selected date: {formatYear(selectedYear,refCal)}</p><Button type="button" size="sm" variant="ghost" disabled={!rows.length} onClick={()=>jumpTo(selectedYear)}>Jump to nearest event</Button><ExplorerDateLinks projectId={projectId} realmId={group.reference} year={selectedYear} lore={lore} realms={realms} anchors={anchors} from="timeline"/></div>}
  <div ref={scroll} className="max-h-[65dvh] min-h-36 overflow-auto rounded-lg border" aria-label="Parallel timeline columns">
   <div style={{minWidth:grid.minWidth}} className="w-full">
    <div className="sticky top-0 z-20 grid border-b bg-background shadow-sm" style={grid}>{group.lanes.map((l,i)=><div key={l.id} className="min-w-0 border-r p-2" style={{borderTop:"3px solid "+colours[i%colours.length]}}><p className="truncate text-sm font-semibold" title={l.title}>{l.title}</p><p className="truncate text-xs text-muted-foreground">{cal(l.realmId)?.name??"Local dates"}</p></div>)}</div>
    {grouped.map(section=><div key={section.id}><button type="button" aria-expanded={!closed.includes(section.id)} className="sticky left-0 flex w-full gap-2 border-b bg-muted px-3 py-2 text-left text-xs font-medium" onClick={()=>setClosed(v=>v.includes(section.id)?v.filter(x=>x!==section.id):[...v,section.id])}>{closed.includes(section.id)?"▸":"▾"} {section.name} · {section.rows.length} date rows</button>
     {!closed.includes(section.id)&&section.rows.map(row=>{const shared=sharedLaneKeys(row);return <div key={row.year} data-timeline-year={row.year} className={"grid border-b "+(selectedYear===row.year||jumpYear===row.year?"bg-primary/10":shared.length?"bg-primary/5":"")} style={grid}>{group.lanes.map((lane,i)=>{const cell=row.cells[lane.id]!,colour=colours[i%colours.length],year=localLaneYear(group,lane.realmId,row.year);return <div key={lane.id} className="min-w-0 space-y-1.5 border-r p-2" style={{borderTop:shared.length?"1px dashed "+colour:undefined}}>
       <button type="button" onClick={()=>{setSelectedYear(row.year);setJumpYear(null);}} className="flex w-full items-center justify-between gap-1 text-left text-xs font-medium text-muted-foreground hover:text-primary"><span>{year===null?"—":formatYear(year,cal(lane.realmId))}</span>{shared.length>0&&cell.starts.some(m=>m.moment.sharedKey&&shared.includes(m.moment.sharedKey))&&<span className="text-[10px] text-primary">Linked</span>}</button>
       {cell.starts.map(m=>card(m,lane,colour))}
       {cell.ongoing.map(m=><div key={"ongoing:"+m.moment.id} className="truncate border-l-2 pl-2 text-[11px] text-muted-foreground" style={{borderColor:colour}} title={m.moment.title}>{m.moment.title} · ongoing</div>)}
       {cell.ends.map(m=><div key={"end:"+m.moment.id} className="truncate border-l-2 pl-2 text-[11px] text-muted-foreground" style={{borderColor:colour}} title={m.moment.title}>{m.moment.title} · ends</div>)}
       {!cell.starts.length&&!cell.ongoing.length&&!cell.ends.length&&<div className="h-3 text-xs text-muted-foreground/50">—</div>}
      </div>})}</div>})}
    </div>)}
    {!rows.length&&<p className="p-4 text-sm text-muted-foreground">No dated records in this range.</p>}
   </div>
  </div>
  {rows.length>limit&&<Button type="button" size="sm" variant="outline" onClick={()=>setLimit(n=>n+120)}>Show more dates ({rows.length-limit})</Button>}
  {group.unaligned.length>0&&<details className="rounded-lg border p-2"><summary className="cursor-pointer text-sm">{group.unaligned.length} records without a confirmed conversion</summary><div className="mt-2 space-y-1">{group.unaligned.map(({laneId,moment})=><p key={laneId+moment.id} className="text-xs">{group.lanes.find(l=>l.id===laneId)?.title} · {moment.title} · {formatSpan(moment.start,moment.end,cal(moment.realmId))} ({realms.find(r=>r.id===moment.realmId)?.name??"Unassigned calendar"})</p>)}</div></details>}
  <p className="text-xs text-muted-foreground">Scroll horizontally on smaller screens. Rows align event dates; vertical spacing is compressed, not a proportional time scale.</p>
 </div>;
}
