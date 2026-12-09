import {effectiveAtlasLore} from "@/lib/ek/geographic-realm";
import {useState,useMemo,useRef,useEffect,type KeyboardEvent} from "react";
import {useServerFn} from "@tanstack/react-start";
import {SparkButton} from "@/components/ek/SparkButton";
import {suggestAtlasLoreAreas} from "@/lib/ek/ai/atlas-lore-area-suggestions.functions";
import {isSuggestibleArea} from "@/lib/ek/atlas-lore-area-suggestions";
import {useLoreIndex,useRealms,useRelationships} from "@/lib/ek/api";
import {useProjectChronology} from "@/lib/ek/use-project-chronology";
import {calendarForRealm} from "@/lib/ek/chronology";
import {formatYear,parseCalendarYear} from "@/lib/ek/calendar";
import {validFeatureYears} from "@/lib/ek/atlas-display";
import {bindingAnchors,bindableLore,bindingAtYear,materializeLoreBindings,validateLorePlacements,relatedBindingAnchors,loreOverlayKinds,loreOverlayDefinitions,type LoreOverlayKind,type LorePlacementSet} from "@/lib/ek/atlas-lore-bindings";
import type {GuidedDraft,GuidedChange} from "@/lib/ek/atlas-guided-draft";
import {Button} from "@/components/ui/button";
import {Label} from "@/components/ui/label";
import {Input} from "@/components/ui/input";
import type {Pt} from "@/lib/ek/geometry";
const points=(pts:Pt[])=>pts.map(([x,y])=>x*1000+","+y*500).join(" ");
const field="w-full min-w-0 rounded-md border bg-background px-2 py-2 text-sm";
export function AtlasLorePlacementPanel({draft,revision,projectId,disabled,onChange}:{draft:GuidedDraft;revision?:number;projectId:string;disabled:boolean;onChange:(action:GuidedChange)=>void}){
 const lore=useLoreIndex(projectId),realms=useRealms(projectId),relationships=useRelationships(projectId),chronology=useProjectChronology(projectId);
 const resolvedLore=useMemo(()=>effectiveAtlasLore(lore.data??[],relationships.data??[]),[lore.data,relationships.data]);
 const bindings=draft.loreBindings,realmId=bindings?.realmId??"";
 const calendar=calendarForRealm(chronology.data?.calendars??[],realmId||null);
 const [kind,setKind]=useState<LoreOverlayKind>("political"),[anchor,setAnchor]=useState(""),[entryId,setEntryId]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState(""),[yearText,setYearText]=useState("");
 const year=yearText.trim()?parseCalendarYear(yearText,calendar):null,yearInvalid=!!yearText.trim()&&(year===null||Math.abs(year)>1000000000);
 const entries=useMemo(()=>resolvedLore.filter(e=>bindableLore(e,realmId,kind)).sort((a,b)=>a.name.localeCompare(b.name)),[resolvedLore,realmId,kind]);
 const anchors=useMemo(()=>bindingAnchors(draft,kind),[draft,kind]);
 const selectedEntry=entries.find(e=>e.id===entryId);
 const selectedAnchor=anchors.find(a=>String(a.index)===anchor);
 const years=validFeatureYears(from,to,calendar);
 const suggest=useServerFn(suggestAtlasLoreAreas),[suggesting,setSuggesting]=useState(false),[suggestions,setSuggestions]=useState<{anchor:number;reason:string}[]>([]),[suggestionNote,setSuggestionNote]=useState("");
 const suggestionScope=JSON.stringify([projectId,revision,realmId,kind,entryId,from,to,yearText]),scopeRef=useRef(suggestionScope);scopeRef.current=suggestionScope;
 const suggestionBusy=useRef(false);
 useEffect(()=>{setSuggestions([]);setSuggestionNote("");},[suggestionScope]);
 async function askForAreas(){
  if(suggestionBusy.current||disabled||!revision||!years||!entryId||yearInvalid||!isSuggestibleArea(kind))return;
  suggestionBusy.current=true;setSuggesting(true);setSuggestions([]);setSuggestionNote("");
  try{const result=await suggest({data:{projectId,expected:revision,entryId,kind,from:years.valid_from,to:years.valid_to,year}});
   if(scopeRef.current!==suggestionScope)return;
   if(!result.ok)throw Error(result.error);
   setSuggestions(result.suggestions);setSuggestionNote(result.suggestions.length?"Review the proposed areas, select one, then save the placement.":"No eligible matching areas were suggested.");
  }catch(e){if(scopeRef.current===suggestionScope)setSuggestionNote(e instanceof Error?e.message:"Could not suggest areas.");}
  finally{suggestionBusy.current=false;setSuggesting(false);}
 }
 const ready=!!realmId&&!!chronology.data&&!chronology.isError&&!lore.isError&&!realms.isError&&!relationships.isError&&!!lore.data&&!!relationships.data;
 const editable=ready&&!disabled&&!bindings?.approved;
 const current=useMemo(()=>{try{return materializeLoreBindings(draft,true);}catch{return undefined;}},[draft]);
 const hint=useMemo(()=>{if(!entryId||yearInvalid||!ready||!relationships.data)return [];return relatedBindingAnchors(draft,entryId,kind,year,resolvedLore,relationships.data);},[draft,entryId,kind,year,yearInvalid,ready,resolvedLore,relationships.data]);
 const visible=(current?.items??[]).filter(item=>{const e=resolvedLore.find(e=>e.id===item.entryId&&bindableLore(e,realmId,item.kind));return !!e&&!yearInvalid&&bindingAtYear(item,e,year);});
 let issue="";let candidate:LorePlacementSet|undefined;
 if(editable&&selectedEntry&&selectedAnchor&&years&&bindings){
  try{candidate=validateLorePlacements({realmId,items:[...(current?.items??[]),{id:"00000000-0000-4000-8000-000000000000",kind,anchor:selectedAnchor.index,entryId,from:years.valid_from,to:years.valid_to,geometry:selectedAnchor.geometry}]},resolvedLore,draft.physical??undefined);}
  catch(e){issue=e instanceof Error?e.message:"Invalid placement.";}
 }
 function period(b:{from:number|null;to:number|null}){return (b.from===null?"Open start":formatYear(b.from,calendar))+" – "+(b.to===null?"Open end":formatYear(b.to,calendar));}
 return <details className="space-y-3 rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Optional · existing lore, borders &amp; history {bindings?.approved?"· Approved":""}</summary>
 <p className="text-xs text-muted-foreground">Attach existing canonical entries to approved geography. A kingdom can span several regions; language, religion and culture can overlap borders. Different eras can use the same region. These are reviewed map placements, not newly generated ownership relationships or lore.</p>
 <div className="space-y-1.5"><Label htmlFor="atlas-binding-realm">World calendar</Label><select id="atlas-binding-realm" className={field} value={realmId} disabled={disabled||!!bindings?.approved||!!bindings?.items.length||!realms.data} onChange={e=>{if(e.target.value){setEntryId("");setAnchor("");onChange({kind:"setBindingRealm",realmId:e.target.value});}}}><option value="">Choose an existing world</option>{(realms.data??[]).filter(r=>!draft.namedGeography?.approved||r.id===draft.namedGeography.realmId).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
 {realmId&&<><p className="text-xs text-muted-foreground">Only public, canonical entries with a resolved world are eligible. Named geography is already imported separately; do not duplicate its undated outlines. Unresolved, conflicting, secret and other-world lore is excluded. {calendar?"Using "+calendar.name+".":"Using whole local years."}</p>
 {!ready?<p role="status" className="text-xs">World lore or calendar is unavailable. Refresh before editing.</p>:<>
 <div className="space-y-1"><Label htmlFor="atlas-binding-view-year">Preview year (optional)</Label><Input id="atlas-binding-view-year" value={yearText} onChange={e=>setYearText(e.target.value)} placeholder="Blank = all eras"/>{yearInvalid&&<p className="text-xs text-destructive">Enter a valid whole local year.</p>}</div>
 <div className="overflow-hidden rounded border bg-[#31536c]" style={{aspectRatio:"2 / 1"}}>
  <svg viewBox="0 0 1000 500" className="h-full w-full" role="group" aria-label="Select approved geographic anchors and linked lore at selected year">
   {(draft.physical?.landmasses??[]).map((r,i)=><polygon key={i} points={points(r)} fill="#c6c2a6" stroke="#746f5c" strokeWidth=".7"/>)}
   {visible.map(b=>{const def=loreOverlayDefinitions[b.kind],p=b.geometry[0];return def.shape==="area"?<polygon key={b.id} points={points(b.geometry)} fill={def.color} fillOpacity=".35" stroke={def.color} strokeWidth="2" strokeDasharray={b.kind==="culture"?"5 3":undefined}/>:def.shape==="line"?<polyline key={b.id} points={points(b.geometry)} stroke={def.color} strokeWidth="3" fill="none"/>:<circle key={b.id} cx={p[0]*1000} cy={p[1]*500} r="5" fill={def.color} stroke="white"/>;})}
   {editable&&anchors.map(a=>{const shape=loreOverlayDefinitions[kind].shape,chosen=a.index===selectedAnchor?.index,stroke=chosen?"#ffdc82":"#f5f1df";const select=()=>setAnchor(String(a.index)),accessible={role:"button",tabIndex:0,"aria-label":"Select "+a.label,"aria-pressed":chosen,onClick:select,onKeyDown:(e:KeyboardEvent<SVGElement>)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select();}}};return shape==="area"?<polygon key={a.index} {...accessible} points={points(a.geometry)} fill={chosen?"#ffdc8244":"transparent"} stroke={stroke} strokeWidth={chosen?3:.9} className="cursor-pointer"/>:shape==="line"?<polyline key={a.index} {...accessible} points={points(a.geometry)} stroke={stroke} strokeWidth={chosen?4:1.5} fill="none" className="cursor-pointer"/>:<circle key={a.index} {...accessible} cx={a.geometry[0][0]*1000} cy={a.geometry[0][1]*500} r={chosen?7:4} fill={stroke} stroke="#292724" className="cursor-pointer"/>;})}
  </svg>
 </div>
 <p className="text-xs text-muted-foreground">{visible.length} visible of {bindings?.items.length??0} linked placements {year===null?"across all eras":"at "+formatYear(year,calendar)}. Highlighted outline = selected anchor.</p>
 {editable&&<div className="space-y-2 rounded border p-2">
  <Label htmlFor="atlas-binding-kind">Overlay type</Label><select id="atlas-binding-kind" className={field} value={kind} onChange={e=>{setKind(e.target.value as LoreOverlayKind);setAnchor("");setEntryId("");}}>{loreOverlayKinds.map(k=><option key={k} value={k}>{loreOverlayDefinitions[k].label}</option>)}</select>
  <Label htmlFor="atlas-binding-entry">Existing lore entry</Label><select id="atlas-binding-entry" className={field} value={entryId} onChange={e=>setEntryId(e.target.value)}><option value="">Choose lore</option>{entries.map(e=><option key={e.id} value={e.id}>{e.name} · {e.type}</option>)}</select>
  {!entries.length&&<p className="text-xs text-muted-foreground">No matching canonical entries in this world.</p>}
  <Label htmlFor="atlas-binding-anchor">Approved geographic anchor</Label><select id="atlas-binding-anchor" className={field} value={anchor} onChange={e=>setAnchor(e.target.value)}><option value="">Choose a location</option>{anchors.map(a=><option key={a.index} value={String(a.index)}>{a.label}{hint.includes(a.index)?" · related location":""}</option>)}</select>
  {revision&&isSuggestibleArea(kind)&&<div className="space-y-2 rounded border p-2"><SparkButton type="button" actions={["write"]} variant="outline" className="w-full" disabled={suggesting||disabled||!entryId||!anchors.length||!years||yearInvalid} onClick={()=>void askForAreas()}>{suggesting?"Spark is reading the map…":"Suggest areas from map & lore"}</SparkButton>{suggestionNote&&<p role="status" className="text-xs text-muted-foreground">{suggestionNote}</p>}{suggestions.map(s=><Button key={s.anchor} type="button" variant={anchor===String(s.anchor)?"secondary":"outline"} className="h-auto w-full whitespace-normal text-left justify-start" onClick={()=>setAnchor(String(s.anchor))}><span><b>{anchors.find(a=>a.index===s.anchor)?.label??"Area "+(s.anchor+1)}</b><br/><span className="font-normal text-xs">{s.reason}</span></span></Button>)}</div>}
  {hint.length>0&&<p className="text-xs text-muted-foreground">{hint.length} anchor(s) match a currently recorded location, capital or habitat relationship to an already linked area. Review rather than assuming the position is established canon.</p>}
  {!anchors.length&&<p className="text-xs text-muted-foreground">Generate and approve the matching natural regions or development sites first.</p>}
  {selectedEntry&&(selectedEntry.start_year!==null||selectedEntry.end_year!==null)&&<p className="text-xs text-muted-foreground">Lore lifetime: {period({from:selectedEntry.start_year,to:selectedEntry.end_year})}. Placement visibility also follows these dates.</p>}
  <div className="grid grid-cols-2 gap-2"><div><Label htmlFor="atlas-binding-from">Valid from</Label><Input id="atlas-binding-from" value={from} onChange={e=>setFrom(e.target.value)} placeholder="Open"/></div><div><Label htmlFor="atlas-binding-to">Valid to</Label><Input id="atlas-binding-to" value={to} onChange={e=>setTo(e.target.value)} placeholder="Open"/></div></div>
  {!years&&<p role="alert" className="text-xs text-destructive">Use valid whole years in chronological order.</p>}{issue&&<p role="alert" className="text-xs text-destructive">{issue}</p>}
  <Button type="button" className="w-full min-h-11 whitespace-normal" disabled={!candidate||!selectedAnchor||!years||!selectedEntry} onClick={()=>{if(candidate&&selectedAnchor&&years&&selectedEntry){onChange({kind:"addLoreBinding",binding:{id:crypto.randomUUID(),kind,anchor:selectedAnchor.index,entryId:selectedEntry.id,from:years.valid_from,to:years.valid_to}});}}}>Save linked placement</Button>
 </div>}
 <div className="space-y-1.5">{(bindings?.items??[]).map(b=>{const e=resolvedLore.find(e=>e.id===b.entryId&&bindableLore(e,realmId,b.kind));return <div key={b.id} className="flex flex-wrap items-start justify-between gap-2 rounded border p-2 text-xs"><div><b>{e?.name??"Unavailable or no longer eligible lore"}</b><p>{loreOverlayDefinitions[b.kind].label} · {bindingAnchors(draft,b.kind).find(a=>a.index===b.anchor)?.label??"Unavailable anchor"}</p><p className="text-muted-foreground">{period(b)}</p></div>{!bindings?.approved&&<Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={()=>onChange({kind:"removeLoreBinding",id:b.id})}>Remove</Button>}</div>;})}</div>
 {bindings?.approved?<Button type="button" variant="outline" disabled={disabled} onClick={()=>onChange({kind:"reopenLoreBindings"})}>Reopen lore placements</Button>:<Button type="button" disabled={disabled||!bindings?.items.length||!ready} onClick={()=>onChange({kind:"approveLoreBindings"})}>Approve lore placements</Button>}
 {bindings?.items.length&&!bindings.approved?<p className="text-xs text-muted-foreground">Open placements will not import until approved. The physical map can be rendered independently.</p>:null}
 </>}</>}
 </details>;
}
