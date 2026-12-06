import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {calendarForRealm,convertRealmYear,type StoredAnchor} from "@/lib/ek/chronology";
import {formatSpan,formatYear,parseCalendarYear,type YearFormat} from "@/lib/ek/calendar";

type LocalCalendar=YearFormat&{realm_id:string|null;is_default:boolean;name:string};
type Dates={realm_id:string|null;start_year:number|null;end_year:number|null};
type Props={dates:Dates;realms:{id:string;name:string}[];calendars:LocalCalendar[];anchors:StoredAnchor[];onChange:(dates:Dates)=>void;readOnly?:boolean};
export function LoreDateEditor({dates,realms,calendars,anchors,onChange,readOnly}:Props){
 const [realm,setRealm]=useState(dates.realm_id??"");
 const originalCal=calendarForRealm(calendars,dates.realm_id);
 const [from,setFrom]=useState(dates.start_year===null?"":formatYear(dates.start_year,originalCal?.year_format==="gregorian"?originalCal:null));
 const [to,setTo]=useState(dates.end_year===null?"":formatYear(dates.end_year,originalCal?.year_format==="gregorian"?originalCal:null));
 const [error,setError]=useState("");
 const selectedCal=calendarForRealm(calendars,realm||null);
 const changedRealm=(realm||null)!==dates.realm_id;
 const canConvert=changedRealm&&!!realm&&!!dates.realm_id;
 const toInput=(n:number|null,cal:YearFormat|null)=>n===null?"":cal?.year_format==="gregorian"?formatYear(n,cal):String(n);
 function changeRealm(id:string){
  // The input represents the stored integer, not a previously formatted BC/AD label.
  // Changing the calendar must be an explicit author decision.
  const start=from.trim()?parseCalendarYear(from,selectedCal):null,end=to.trim()?parseCalendarYear(to,selectedCal):null;
  const next=calendarForRealm(calendars,id||null);
  if(start!==null)setFrom(toInput(start,next));if(end!==null)setTo(toInput(end,next));
  setRealm(id);setError("");
 }
 function convert(){
  if(!dates.realm_id||!realm)return;
  const ids=realms.map(r=>r.id);
  const a=dates.start_year===null?null:convertRealmYear(dates.start_year,dates.realm_id,realm,ids,anchors);
  const b=dates.end_year===null?null:convertRealmYear(dates.end_year,dates.realm_id,realm,ids,anchors);
  if((dates.start_year!==null&&(a===null||!Number.isInteger(a)))||(dates.end_year!==null&&(b===null||!Number.isInteger(b)))){setError("There is no consistent whole-year conversion for these saved dates. Enter the correct local dates manually.");return;}
  setFrom(toInput(a,selectedCal));setTo(toInput(b,selectedCal));setError("");
 }
 function save(){
  if(realm&&!realms.some(r=>r.id===realm)){setError("Choose a world in this project.");return;}
  const start=from.trim()?parseCalendarYear(from,selectedCal):null,end=to.trim()?parseCalendarYear(to,selectedCal):null;
  if((from.trim()&&start===null)||(to.trim()&&end===null)){setError("Enter valid whole local years.");return;}
  if(start!==null&&end!==null&&end<start){setError("The end year cannot precede the start year.");return;}
  if(changedRealm&&realm&&dates.realm_id&&!window.confirm("Apply the chosen world and displayed dates? Existing memories, life stages and other historical records are not automatically converted."))return;
  onChange({realm_id:realm||null,start_year:start,end_year:end});setError("");
 }
 const initialFrom=toInput(dates.start_year,originalCal),initialTo=toInput(dates.end_year,originalCal);
 const dirty=changedRealm||from!==initialFrom||to!==initialTo;
 return <div className="space-y-2">
  <label className="block text-xs">World / record calendar<select className="mt-1 min-h-11 w-full rounded-md border bg-background px-2 text-sm" disabled={readOnly} value={realm} onChange={e=>changeRealm(e.target.value)}><option value="">Unassigned</option>{realm&&!realms.some(r=>r.id===realm)&&<option value={realm}>Unavailable world</option>}{realms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
  <p className="text-xs text-muted-foreground">{selectedCal?.name??"Local year coordinates"} · Active period does not automatically establish birth or death.</p>
  <div className="grid grid-cols-2 gap-2"><label className="min-w-0 text-xs">From<Input className="mt-1 h-11" disabled={readOnly} value={from} placeholder={selectedCal?.year_format==="gregorian"?"1200 BC":"Local year"} onChange={e=>setFrom(e.target.value)}/></label><label className="min-w-0 text-xs">Until<Input className="mt-1 h-11" disabled={readOnly} value={to} placeholder="Optional" onChange={e=>setTo(e.target.value)}/></label></div>
  {dates.start_year!==null&&<p className="text-xs text-muted-foreground">Saved dates: {formatSpan(dates.start_year,dates.end_year,originalCal)}</p>}
  {changedRealm&&<p className="text-xs text-muted-foreground">Changing worlds changes the date's meaning. Review the years or convert the saved dates using the temporal anchor. Personal history records will not be rewritten.</p>}
  {!readOnly&&<div className="flex flex-wrap gap-2">{canConvert&&<Button type="button" size="sm" variant="outline" onClick={convert}>Convert saved dates</Button>}<Button type="button" size="sm" disabled={!dirty} onClick={save}>Apply dates</Button></div>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </div>;
}
