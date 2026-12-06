import {useMemo,useState} from "react";
import {Link} from "@tanstack/react-router";
import type {LoreEntry,Realm} from "@/lib/ek/api";
import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {formatSpan,type YearFormat} from "@/lib/ek/calendar";
import {calendarForRealm,chronologyAxis,localYearOnAxis,masterTimeline,type StoredAnchor,type SharedEvent} from "@/lib/ek/chronology";

type LocalCalendar=YearFormat&{realm_id:string|null;is_default:boolean;name:string};
export function MasterTimeline({projectId,realms,lore,calendars,anchors,shares}:{projectId:string;realms:Realm[];lore:LoreEntry[];calendars:LocalCalendar[];anchors:StoredAnchor[];shares:SharedEvent[]}){
  const [reference,setReference]=useState(realms[0]?.id??"");
  const [search,setSearch]=useState("");
  const [kind,setKind]=useState("all");
  const [shown,setShown]=useState(50);
  const ref=realms.find(r=>r.id===reference)??realms[0];
  const axis=useMemo(()=>chronologyAxis(realms.map(r=>r.id),anchors,ref?.id??""),[realms,anchors,ref?.id]);
  const filtered=lore.filter(e=>(kind==="all"||(kind==="people"?["character","ruler"].includes(e.type):e.type==="event"))&&(!search.trim()||(e.name+" "+(e.summary??"")).toLowerCase().includes(search.trim().toLowerCase())));
  const {aligned,unaligned}=masterTimeline(filtered,axis);
  const refCal=calendarForRealm(calendars,ref?.id??null);
  const label=(id:string|null)=>realms.find(r=>r.id===id)?.name??"Unassigned";
  const connected=realms.filter(r=>axis.transforms.has(r.id)&&(!axis.conflicts.length||r.id===axis.reference));
  const separate=new Map<string|null,typeof unaligned>();
  for(const e of unaligned){const list=separate.get(e.realm_id)??[];list.push(e);separate.set(e.realm_id,list);}
  return <section className="mt-5 space-y-5">
    <p className="text-sm text-muted-foreground">One row per original lore entry. Equivalent dates show when the moment occurs in other connected calendars; they do not mean the event took place in every world.</p>
    <div className="grid gap-2 sm:grid-cols-3">
      <label className="text-sm">Reference calendar<select className="mt-1 min-h-11 w-full rounded-md border bg-background px-2 text-sm" value={ref?.id??""} onChange={e=>{setReference(e.target.value);setShown(50);}}>{!realms.length&&<option value="">No registered worlds</option>}{realms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <label className="text-sm">Show<select className="mt-1 min-h-11 w-full rounded-md border bg-background px-2 text-sm" value={kind} onChange={e=>{setKind(e.target.value);setShown(50);}}><option value="all">All dated lore</option><option value="event">Events</option><option value="people">Characters &amp; rulers</option></select></label>
      <label className="text-sm">Search<Input className="mt-1 h-11" value={search} onChange={e=>{setSearch(e.target.value);setShown(50);}} placeholder="Find an event or person"/></label>
    </div>
    {axis.conflicts.length>0&&<p role="alert" className="rounded-lg border border-destructive/40 bg-card p-3 text-sm">The saved temporal anchors disagree. Cross-world conversion is disabled in this connected group until the anchors are reconciled in Compare worlds.</p>}
    <p className="text-xs text-muted-foreground">{aligned.length} aligned · {unaligned.length} separate / unassigned · {connected.length} connected calendar{connected.length===1?"":"s"}</p>
    {ref&&<div className="space-y-2"><h2 className="font-display text-lg">{ref.name} reference chronology</h2>
      {!aligned.length&&<p className="text-sm text-muted-foreground">No dated entries align with this reference.</p>}
      {aligned.slice(0,shown).map(({entry,start,end})=>{
        const sourceCal=calendarForRealm(calendars,entry.realm_id);
        const shared=new Set(shares.filter(s=>s.entry_id===entry.id).map(s=>s.realm_id));
        return <article key={entry.id} className="min-w-0 rounded-lg border bg-card p-3 sm:p-4">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><span className="text-sm font-medium text-primary">{formatSpan(start,end,refCal)}</span><span className="text-xs text-muted-foreground">Reference date</span></div>
          <Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:entry.id}} className="mt-1 flex min-w-0 items-start gap-2 font-medium hover:text-primary"><LoreEntryIcon type={entry.type} properties={entry.properties} className="size-5 shrink-0"/><span className="min-w-0 break-words">{entry.name}</span></Link>
          <p className="mt-1 text-xs text-muted-foreground">{label(entry.realm_id)} · {formatSpan(entry.start_year,entry.end_year,sourceCal)} · Original lore</p>
          {entry.summary&&<p className="mt-2 break-words text-sm text-muted-foreground">{entry.summary}</p>}
          <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3">{connected.filter(r=>r.id!==entry.realm_id).map(r=>{
            const localStart=localYearOnAxis(axis,r.id,start),localEnd=end===null?null:localYearOnAxis(axis,r.id,end);
            if(localStart===null||end!==null&&localEnd===null)return null;
            return <div key={r.id} className="min-w-0 rounded-md border p-2 text-xs"><p className="break-words font-medium">{r.name}</p><p className="break-words text-primary">{formatSpan(localStart,localEnd,calendarForRealm(calendars,r.id))}</p><p className="text-muted-foreground">{shared.has(r.id)?"Shared event":"Equivalent date"}</p></div>;
          })}</div>
        </article>;
      })}
      {shown<aligned.length&&<Button variant="outline" onClick={()=>setShown(n=>n+50)}>Show more aligned entries</Button>}
    </div>}
    {[...separate.entries()].map(([realmId,entries])=><details key={realmId??"unassigned"} className="rounded-xl border bg-card p-3" open={aligned.length===0?true:undefined}><summary className="cursor-pointer font-medium">{label(realmId)} · {entries.length} separate dated entries</summary><p className="mt-2 text-xs text-muted-foreground">No confirmed conversion to the reference calendar. Local order only.</p><ul className="mt-3 space-y-3">{entries.map(entry=><li key={entry.id}><p className="text-xs text-primary">{formatSpan(entry.start_year,entry.end_year,calendarForRealm(calendars,realmId))}</p><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:entry.id}} className="break-words text-sm hover:text-primary">{entry.name}</Link></li>)}</ul></details>)}
    {!aligned.length&&!unaligned.length&&<p className="text-sm text-muted-foreground">No matching dated lore.</p>}
  </section>;
}
