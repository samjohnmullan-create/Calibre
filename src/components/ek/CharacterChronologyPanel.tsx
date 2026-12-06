import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Link} from "@tanstack/react-router";
import {supabase} from "@/integrations/supabase/client";
import {useRealms,type LoreEntry,type Property} from "@/lib/ek/api";
import {formatYear,parseCalendarYear} from "@/lib/ek/calendar";
import {calendarForRealm} from "@/lib/ek/chronology";
import {readLivingChronology,writeLivingChronology,livingChronologySchema,livingPerspective,journeySchedule,type LivingChronology,type Journey} from "@/lib/ek/living-chronology";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";

const selectClass="mt-1 min-h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
const decimal=(v:string)=>v.trim()?Number(v):NaN;
const display=(n:number)=>Number(n.toFixed(4)).toLocaleString("en");
type CheckpointFields={realmId:string;year:string;age:string;experienceRate:string;ageRate:string};
type JourneyFields={id:string;title:string;fromRealmId:string;departureYear:string;toRealmId:string;arrivalYear:string;experiencedYears:string;biologicalYears:string;experienceRate:string;ageRate:string;eventId:string;notes:string};
const checkpointFields=(c:LivingChronology["checkpoint"]):CheckpointFields=>({realmId:c.realmId,year:String(c.year),age:String(c.age),experienceRate:String(c.experienceRate),ageRate:String(c.ageRate)});
const journeyFields=(j:Journey):JourneyFields=>({id:j.id,title:j.title,fromRealmId:j.fromRealmId,departureYear:String(j.departureYear),toRealmId:j.toRealmId,arrivalYear:String(j.arrivalYear),experiencedYears:String(j.experiencedYears),biologicalYears:String(j.biologicalYears),experienceRate:String(j.destinationRates.experienceRate),ageRate:String(j.destinationRates.ageRate),eventId:j.eventId??"",notes:j.notes});
const blankJourney=(fromRealmId:string):JourneyFields=>({id:"",title:"",fromRealmId,departureYear:"",toRealmId:"",arrivalYear:"",experiencedYears:"",biologicalYears:"",experienceRate:"1",ageRate:"1",eventId:"",notes:""});
export function CharacterChronologyPanel({projectId,homeRealmId,properties,entries,onChange}:{projectId:string;homeRealmId?:string|null;properties:Property[];entries:LoreEntry[];onChange?:(p:Property[])=>void}){
 const {data:realms=[],isLoading:realmLoading,isError:realmError}=useRealms(projectId);
 const chronology=useQuery({queryKey:["chronology",projectId],queryFn:async()=>{
  const [a,s]=await Promise.all([supabase.from("chronology_anchors").select("*").eq("project_id",projectId),supabase.from("chronology_shared_events").select("*").eq("project_id",projectId)]);
  if(a.error)throw a.error;if(s.error)throw s.error;return {anchors:a.data,shares:s.data};
 }});
 const calendars=useQuery({queryKey:["character-chronology-calendars",projectId],queryFn:async()=>{
  const r=await supabase.from("calendars").select("*").eq("project_id",projectId).order("created_at");if(r.error)throw r.error;return r.data;
 }});
 const value=readLivingChronology(properties);
 const [cp,setCp]=useState<CheckpointFields>(()=>value?checkpointFields(value.checkpoint):{realmId:homeRealmId??"",year:"",age:"",experienceRate:"1",ageRate:"1"});
 const [journey,setJourney]=useState<JourneyFields|null>(null),[viewRealm,setViewRealm]=useState(homeRealmId??value?.checkpoint.realmId??""),[viewYear,setViewYear]=useState(""),[error,setError]=useState("");
 if(realmLoading||chronology.isLoading||calendars.isLoading)return <p className="text-xs text-muted-foreground">Loading living chronology…</p>;
 if(realmError||chronology.isError||calendars.isError)return <p role="alert" className="text-xs text-destructive">Calendar or realm information could not be loaded.</p>;
 if(!realms.length)return <p className="text-xs text-muted-foreground">Register a world in Timeline before creating a living chronology.</p>;
 const ids=realms.map(r=>r.id),anchors=chronology.data?.anchors??[],cal=(id:string)=>calendarForRealm(calendars.data??[],id),name=(id:string)=>realms.find(r=>r.id===id)?.name??"Unavailable world";
 const known=(id:string)=>ids.includes(id);
 const realmOptions=(selected:string)=><>{!selected&&<option value="">Choose world</option>}{selected&&!known(selected)&&<option value={selected}>Unavailable world</option>}{realms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</>;
 const date=(id:string,n:number)=>formatYear(n,cal(id));
 const effectiveView=known(viewRealm)?viewRealm:known(value?.checkpoint.realmId??"")?value!.checkpoint.realmId:ids[0]!;
 const parsedView=viewYear.trim()?parseCalendarYear(viewYear,cal(effectiveView)):null;
 const preview=value&&parsedView!==null?livingPerspective(value,effectiveView,parsedView,ids,anchors):null;
 const schedule=value?journeySchedule(value,ids,anchors):null;
 const save=(next:LivingChronology)=>{if(!onChange)return false;const parsed=livingChronologySchema.safeParse(next);if(!parsed.success){setError(parsed.error.issues[0]?.message??"Check the chronology fields.");return false;}onChange(writeLivingChronology(properties,parsed.data));setError("");return true;};
 const saveCheckpoint=()=>{
  if(!known(cp.realmId)){setError("Choose an available checkpoint world.");return;}
  const year=parseCalendarYear(cp.year,cal(cp.realmId));
  if(year===null||!cp.age.trim()||!cp.experienceRate.trim()||!cp.ageRate.trim()){setError("Enter a valid checkpoint year, known age and both rates.");return;}
  save({checkpoint:{realmId:cp.realmId,year,age:decimal(cp.age),experienceRate:decimal(cp.experienceRate),ageRate:decimal(cp.ageRate)},journeys:value?.journeys??[]});
 };
 const saveJourney=()=>{
  if(!value||!journey||!known(journey.fromRealmId)||!known(journey.toRealmId)){setError("Save an age checkpoint and choose both journey worlds.");return;}
  const departureYear=parseCalendarYear(journey.departureYear,cal(journey.fromRealmId)),arrivalYear=parseCalendarYear(journey.arrivalYear,cal(journey.toRealmId));
  if(departureYear===null||arrivalYear===null){setError("Enter both valid local dates.");return;}
  const j:Journey={id:journey.id||crypto.randomUUID(),title:journey.title,fromRealmId:journey.fromRealmId,toRealmId:journey.toRealmId,departureYear,arrivalYear,experiencedYears:decimal(journey.experiencedYears),biologicalYears:decimal(journey.biologicalYears),destinationRates:{experienceRate:decimal(journey.experienceRate),ageRate:decimal(journey.ageRate)},...(journey.eventId?{eventId:journey.eventId}:{}),notes:journey.notes};
  const next=value.journeys.some(x=>x.id===j.id)?value.journeys.map(x=>x.id===j.id?j:x):[...value.journeys,j];
  if(save({...value,journeys:next}))setJourney(null);
 };
 const numberInput=(label:string,v:string,onValue:(v:string)=>void)=><label className="min-w-0 text-xs">{label}<Input className="mt-1 h-11" type="number" min="0" step="any" value={v} onChange={e=>onValue(e.target.value)}/></label>;
 return <section className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
  <h3 className="font-medium">Living chronology</h3>
  <p className="text-xs text-muted-foreground">Record a known age and journeys in their local calendars. Experienced time and biological ageing are independent; nothing is inferred from the active period.</p>
  {onChange?<details open={!value?true:undefined} className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Age checkpoint{value?" · "+date(value.checkpoint.realmId,value.checkpoint.year):""}</summary>
   <div className="mt-3 grid grid-cols-2 gap-2">
    <label className="min-w-0 text-xs">World<select className={selectClass} value={cp.realmId} onChange={e=>setCp({...cp,realmId:e.target.value})}>{realmOptions(cp.realmId)}</select></label>
    <label className="min-w-0 text-xs">Local year<Input className="mt-1 h-11" value={cp.year} onChange={e=>setCp({...cp,year:e.target.value})} placeholder="Year / BC or AD"/></label>
    {numberInput("Known biological age",cp.age,v=>setCp({...cp,age:v}))}
    {numberInput("Experienced years per local year",cp.experienceRate,v=>setCp({...cp,experienceRate:v}))}
    {numberInput("Biological years per local year",cp.ageRate,v=>setCp({...cp,ageRate:v}))}
   </div><p className="mt-2 text-xs text-muted-foreground">Rate 1 means one year per local calendar year. Rate 0 means no time experienced or no biological ageing. Check these assumptions for unusual worlds and species. A signed integer is a stored local coordinate; Gregorian BC/AD labels are accepted.</p>
   <Button className="mt-3" type="button" size="sm" onClick={saveCheckpoint}>Save age checkpoint</Button>
  </details>:value?<p className="text-sm">{name(value.checkpoint.realmId)} · {date(value.checkpoint.realmId,value.checkpoint.year)} · biological age {display(value.checkpoint.age)}</p>:null}
  {value&&<>
   <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-medium">Journeys in recorded order</h4>{onChange&&<Button type="button" size="sm" variant="outline" onClick={()=>{setJourney(blankJourney(value.journeys.at(-1)?.toRealmId??value.checkpoint.realmId));setError("");}}>Add journey</Button>}</div>
   {!value.journeys.length&&<p className="text-xs text-muted-foreground">No journeys recorded. Preview ages in the checkpoint world or an aligned calendar.</p>}
   {value.journeys.map((j,i)=><article key={j.id} className="space-y-1 rounded-lg border p-3"><p className="break-words text-sm font-medium">{i+1}. {j.title}</p><div className="grid grid-cols-2 gap-2 text-xs"><p><span className="text-muted-foreground">Depart · {name(j.fromRealmId)}</span><br/>{date(j.fromRealmId,j.departureYear)}</p><p><span className="text-muted-foreground">Arrive · {name(j.toRealmId)}</span><br/>{date(j.toRealmId,j.arrivalYear)}</p></div><p className="text-xs">Experienced {display(j.experiencedYears)} yr · aged {display(j.biologicalYears)} yr</p>
    {j.notes&&<p className="break-words text-xs text-muted-foreground">{j.notes}</p>}{j.eventId&&entries.some(e=>e.id===j.eventId&&e.project_id===projectId&&!e.is_secret)&&<Link className="text-xs text-primary hover:underline" to="/p/$projectId/lore/$entryId" params={{projectId,entryId:j.eventId}}>Linked event</Link>}
    {onChange&&<div className="flex flex-wrap gap-1.5"><Button type="button" size="sm" variant="outline" onClick={()=>{setJourney(journeyFields(j));setError("");}}>Edit</Button>{i>0&&<Button type="button" size="sm" variant="ghost" onClick={()=>{const next=[...value.journeys];[next[i-1],next[i]]=[next[i]!,next[i-1]!];save({...value,journeys:next});}}>Move earlier</Button>}<Button type="button" size="sm" variant="ghost" onClick={()=>{if(save({...value,journeys:value.journeys.filter(x=>x.id!==j.id)}))setJourney(null);}}>Remove record</Button></div>}
   </article>)}
   {journey&&onChange&&<div className="space-y-3 rounded-lg border p-3">
    <h4 className="text-sm font-medium">{journey.id?"Edit journey":"New journey"}</h4>
    <label className="block text-xs">Title<Input className="mt-1 h-11" value={journey.title} onChange={e=>setJourney({...journey,title:e.target.value})}/></label>
    <div className="grid grid-cols-2 gap-2">
     <label className="min-w-0 text-xs">Departure world<select className={selectClass} value={journey.fromRealmId} onChange={e=>setJourney({...journey,fromRealmId:e.target.value})}>{realmOptions(journey.fromRealmId)}</select></label>
     <label className="min-w-0 text-xs">Departure year<Input className="mt-1 h-11" value={journey.departureYear} onChange={e=>setJourney({...journey,departureYear:e.target.value})}/></label>
     <label className="min-w-0 text-xs">Arrival world<select className={selectClass} value={journey.toRealmId} onChange={e=>setJourney({...journey,toRealmId:e.target.value})}>{realmOptions(journey.toRealmId)}</select></label>
     <label className="min-w-0 text-xs">Arrival year<Input className="mt-1 h-11" value={journey.arrivalYear} onChange={e=>setJourney({...journey,arrivalYear:e.target.value})}/></label>
     {numberInput("Personal years in transit",journey.experiencedYears,v=>setJourney({...journey,experiencedYears:v}))}
     {numberInput("Biological years in transit",journey.biologicalYears,v=>setJourney({...journey,biologicalYears:v}))}
     {numberInput("Destination experience rate",journey.experienceRate,v=>setJourney({...journey,experienceRate:v}))}
     {numberInput("Destination ageing rate",journey.ageRate,v=>setJourney({...journey,ageRate:v}))}
    </div>
    <label className="block text-xs">Linked event (optional)<select className={selectClass} value={journey.eventId} onChange={e=>setJourney({...journey,eventId:e.target.value})}><option value="">None</option>{entries.filter(e=>e.project_id===projectId&&e.type==="event"&&!e.is_secret).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
    <label className="block text-xs">Notes<Input className="mt-1 h-11" maxLength={600} value={journey.notes} onChange={e=>setJourney({...journey,notes:e.target.value})}/></label>
    <div className="flex gap-2"><Button type="button" size="sm" onClick={saveJourney}>Save journey</Button><Button type="button" variant="outline" size="sm" onClick={()=>{setJourney(null);setError("");}}>Cancel</Button></div>
   </div>}
   {schedule?.errors.map((message,i)=><p key={i} role="alert" className="text-xs text-destructive">{message} Ages remain unknown until resolved.</p>)}
   <div className="space-y-2 rounded-lg border p-3"><h4 className="text-sm font-medium">Age and location preview</h4>
    <div className="grid grid-cols-2 gap-2"><label className="text-xs">Reference world<select className={selectClass} value={effectiveView} onChange={e=>setViewRealm(e.target.value)}>{realmOptions(effectiveView)}</select></label><label className="text-xs">Reference year<Input className="mt-1 h-11" value={viewYear} onChange={e=>setViewYear(e.target.value)} placeholder="Local year"/></label></div>
    {viewYear.trim()&&parsedView===null&&<p className="text-xs text-destructive">Enter a valid whole local year.</p>}
    {preview?.status==="resident"&&<div className="grid grid-cols-2 gap-2 text-xs"><div className="rounded border p-2"><p className="text-muted-foreground">Recorded location estimate</p><p className="font-medium">{name(preview.realmId)}</p><p>{date(preview.realmId,preview.localYear)}</p></div><div className="rounded border p-2"><p className="text-muted-foreground">Estimated biological age</p><p className="text-lg font-medium">{display(preview.biologicalAge)} yr</p><p>Experienced {display(preview.experiencedSinceCheckpoint)} yr since checkpoint</p></div></div>}
    {preview?.status==="in-transit"&&<p className="text-sm">In transit · {preview.title}. Age within the crossing is unspecified.</p>}
    {preview?.status==="unknown"&&<p className="text-xs text-muted-foreground">{preview.reason}</p>}
    <p className="text-xs text-muted-foreground">A model of your recorded journeys and rates, not an inferred birth, death or exact age. Estimates outside recorded travel intervals assume the last explicitly saved residence rate continues.</p>
   </div>
  </>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </section>;
}
