import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {calendarForRealm,convertRealmYear} from "@/lib/ek/chronology";
import {sceneDateRealm} from "@/lib/ek/scene-chronology";
import {parseCalendarYear,formatYear} from "@/lib/ek/calendar";
import type {ProjectChronology} from "@/lib/ek/project-chronology";
export function ChapterDateField({year,realmId,locationRealm,chronology,onChange}:{year:number|null;realmId:string|null;locationRealm?:string|null;chronology:ProjectChronology;onChange:(year:number|null,realmId:string|null)=>void}){
 const ids=chronology.realms.map(r=>r.id),initial=sceneDateRealm(ids,realmId,locationRealm);
 const [selected,setSelected]=useState(realmId??"");
 const [text,setText]=useState(year===null?"":String(year)),[error,setError]=useState("");
 const effective=sceneDateRealm(ids,selected||null,locationRealm),cal=calendarForRealm(chronology.calendars,effective);
 const parsed=text.trim()?parseCalendarYear(text,cal):null;
 function save(){
  if(text.trim()&&parsed===null){setError("Enter a valid local year, e.g. 1983 AD.");return;}
  if(parsed!==null&&ids.length>1&&!effective){setError("Choose the chapter's date calendar.");return;}
  onChange(parsed,parsed===null?selected||null:effective);setError("");
 }
 function convert(){
  if(year===null||!initial||!effective){setError("No confirmed calendar conversion is available.");return;}
  const n=convertRealmYear(year,initial,effective,ids,chronology.anchors);
  if(n===null||!Number.isInteger(n)){setError("No consistent whole-year conversion. Enter the local year manually.");return;}
  setText(String(n));setError("");
 }
 return <div className="space-y-1">
  <div className="grid grid-cols-2 gap-2">
   <label className="min-w-0 text-xs text-muted-foreground">Date calendar<select className="mt-1 min-h-10 w-full rounded-md border bg-background px-2 text-sm" value={selected} onChange={e=>{setSelected(e.target.value);setError("");}}><option value="">Use setting / single world</option>{selected&&!ids.includes(selected)&&<option value={selected}>Unavailable calendar</option>}{chronology.realms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
   <label className="min-w-0 text-xs text-muted-foreground">Local year<Input className="mt-1" placeholder={cal?.year_format==="gregorian"?"1983 AD":"Optional year"} value={text} onChange={e=>setText(e.target.value)}/></label>
  </div>
  <p className="text-xs text-muted-foreground">{chronology.realms.find(r=>r.id===effective)?.name??"Calendar unspecified"}{parsed!==null?" · "+formatYear(parsed,cal):""}. Select and apply a calendar to preserve it independently of later setting changes.</p>
  <div className="flex flex-wrap gap-1">{year!==null&&initial&&effective&&initial!==effective&&<Button type="button" size="sm" variant="outline" onClick={convert}>Convert saved year</Button>}<Button type="button" size="sm" variant="outline" onClick={save}>Apply date</Button></div>
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </div>;
}
