import {useState} from "react";
import {useProjectChronology} from "@/lib/ek/use-project-chronology";
import {referenceClock,historicalRecords} from "@/lib/ek/chronology-context";
import {calendarForRealm} from "@/lib/ek/chronology";
import {formatYear,parseCalendarYear} from "@/lib/ek/calendar";
import {Link} from "@tanstack/react-router";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import type {LoreEntry,Property} from "@/lib/ek/api";
import {CharacterChronologyPanel} from "@/components/ek/CharacterChronologyPanel";
import {characterLifeTimeline,lifePerspectiveAt,type TimelineKind} from "@/lib/ek/character-life-timeline";
const filters=["All","Life stage","Memory","Knowledge","Personality","Attitude","Active period"] as const;
export function CharacterLifeTimeline({projectId,entry,properties,entries,onOpenSection,onInterview,onPortrait,onChange}:{projectId:string;entry:Pick<LoreEntry,"id"|"project_id"|"type"|"name"|"is_secret"|"start_year"|"end_year"|"realm_id">;properties:Property[];entries:LoreEntry[];onOpenSection:(id:string)=>void;onInterview?:(year:number)=>void;onPortrait?:(stageId:string)=>void;onChange?:(p:Property[])=>void}){
 const [filter,setFilter]=useState<typeof filters[number]>("All"),[year,setYear]=useState(""),[limit,setLimit]=useState(24);
 const subject={...entry,properties},items=characterLifeTimeline(subject,entries,projectId);
 const filtered=items.filter(i=>filter==="All"||i.kind===filter);
 const chronology=useProjectChronology(projectId),cal=calendarForRealm(chronology.data?.calendars??[],entry.realm_id);
 const parsed=year.trim()?parseCalendarYear(year,cal):null;
 const valid=!year.trim()||(parsed!==null&&Number.isSafeInteger(parsed)&&Math.abs(parsed)<=1000000000);
 const clock=referenceClock(chronology.data?.realms.map(r=>r.id)??[],chronology.data?.anchors??[],parsed,entry.realm_id);
 const records=parsed===null?entries:chronology.data?historicalRecords(entries,clock):entries.filter(e=>e.realm_id===entry.realm_id);
 const perspective=valid?lifePerspectiveAt(subject,records,projectId,parsed??undefined):null;
 return <div className="min-w-0 space-y-4">
 <p className="text-xs text-muted-foreground">A live index of this character's existing records. No new history is created here. Active period is not assumed to mean birth or death. Undated and age-only records appear separately from dated world history.</p>
 <CharacterChronologyPanel key={entry.id} projectId={projectId} homeRealmId={entry.realm_id} properties={properties} entries={entries} onChange={onChange}/>
 <section className="space-y-2 rounded-lg border p-3"><h3 className="font-medium text-sm">Perspective at a point in time</h3><label className="block text-xs">Character record calendar year<Input value={year} onChange={e=>setYear(e.target.value)} placeholder="Current / unspecified"/></label>
 {!valid?<p role="alert" className="text-xs text-destructive">Enter a valid whole-number year.</p>:!perspective?<p className="text-xs text-muted-foreground">No canonical perspective is available for this character in the selected year.</p>:<><div className="grid grid-cols-2 gap-2 text-xs">{[["Eligible memories",perspective.memories.length],["Knowledge & beliefs",perspective.knowledge.length],["Attitude records",perspective.attitudes.length],["Personality traits",perspective.personality.length]].map(([label,n])=><div key={label} className="rounded border p-2"><span className="text-muted-foreground">{label}</span><p className="text-lg font-medium">{n}</p></div>)}</div>
 <p className="text-xs">{perspective.stage?"Most recent recorded appearance: "+perspective.stage.name+" · age "+perspective.stage.age+" at year "+perspective.stage.year:"No dated appearance selected."}</p>
 <p className="text-xs text-muted-foreground">Historical previews use dated personality and omit future or unavailable memories. The recorded appearance is a reference, not an inferred age. Generation tools still use their own request-specific context limits.</p>{year.trim()&&<div className="flex flex-wrap gap-2">{onInterview&&<Button type="button" size="sm" variant="outline" onClick={()=>onInterview(parsed!)}>Interview in this year</Button>}{onPortrait&&perspective.stage&&<Button type="button" size="sm" variant="outline" onClick={()=>onPortrait(perspective.stage!.id)}>Open recorded stage portrait</Button>}</div>}</>}
 </section>
 <nav aria-label="Life timeline filters" className="flex flex-wrap gap-1.5">{filters.map(k=><Button key={k} type="button" size="sm" variant={filter===k?"default":"outline"} aria-pressed={filter===k} onClick={()=>{setFilter(k);setLimit(24);}}>{k}</Button>)}</nav>
 <p className="text-xs text-muted-foreground">{filtered.length} records · chronological, then age-only and undated</p>
 {!filtered.length&&<p className="rounded border p-3 text-sm text-muted-foreground">No matching records yet. Add memories, knowledge, life stages or attitudes in the original character tools.</p>}
 <ol className="space-y-2 border-l pl-3">{filtered.slice(0,limit).map(i=><li key={i.id} className="min-w-0 rounded border bg-card p-2.5"><p className="text-xs text-muted-foreground">{i.year===undefined?"Undated": formatYear(i.year,cal)}{i.age!==undefined?" · age "+i.age:""} · {i.kind}{i.excluded?" · Excluded from Spark":""}</p><details><summary className="cursor-pointer break-words font-medium text-sm">{i.title}</summary>{i.detail&&<p className="mt-2 whitespace-pre-wrap break-words text-sm">{i.detail}</p>}<div className="mt-2 flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" onClick={()=>onOpenSection(i.section)}>Open original records</Button>{i.eventId&&<Button asChild size="sm" variant="outline"><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:i.eventId}}>Open linked event</Link></Button>}{i.year!==undefined&&<Button type="button" size="sm" variant="ghost" onClick={()=>setYear(cal?.year_format==="gregorian"?formatYear(i.year!,cal):String(i.year))}>Preview this year</Button>}</div></details></li>)}</ol>
 {filtered.length>limit&&<Button type="button" variant="outline" size="sm" onClick={()=>setLimit(v=>v+24)}>Show more ({filtered.length-limit})</Button>}
 </div>;
}
