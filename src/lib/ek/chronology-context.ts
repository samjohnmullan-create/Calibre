import {chronologyAxis,yearOnAxis,localYearOnAxis,type StoredAnchor} from "./chronology";
import {sceneDateRealm} from "./scene-chronology";
export type ChronologyReference={realmIds:readonly string[];anchors:readonly StoredAnchor[];realmId:string|null;year?:number|null};
export type LocalPeriod={realm_id?:string|null;start_year?:number|null;end_year?:number|null};
/** One reference clock for writing, interviews and Atlas. Unknown cross-world dates are never treated as current. */
export function referenceClock(realmIds:readonly string[],anchors:readonly StoredAnchor[],year?:number|null,explicit?:string|null,location?:string|null,home?:string|null):ChronologyReference{
 return {realmIds,anchors,realmId:sceneDateRealm(realmIds,explicit,location,home),year};
}
export function recordYear(clock:ChronologyReference,realmId?:string|null):number|null|undefined{
 if(clock.year==null)return undefined;
 if(!Number.isFinite(clock.year))return null;
 if(clock.realmIds.length<=1&&(!clock.realmId||!realmId))return clock.year;
 if(!clock.realmId||!realmId||!clock.realmIds.includes(realmId))return null;
 return localYearOnAxis(chronologyAxis(clock.realmIds,clock.anchors,clock.realmId),realmId,clock.year);
}
export function recordYearForHistory(clock:ChronologyReference,realmId?:string|null):number|null|undefined{
 const y=recordYear(clock,realmId);return y==null?y:Math.floor(y);
}
export function periodAvailable(entry:LocalPeriod,clock:ChronologyReference,includeEnd=true){
 if(clock.year==null||entry.start_year==null&&entry.end_year==null)return true;
 const y=recordYear(clock,entry.realm_id);
 return y!=null&&(entry.start_year==null||entry.start_year<=y)&&(!includeEnd||entry.end_year==null||entry.end_year>=y);
}
/** Project a copy, never mutate original dates. If dates cannot be aligned, omit
 * dated entries from a historical view instead of treating them as undated. */
export function projectRecordsToClock<T extends LocalPeriod>(entries:readonly T[],clock:ChronologyReference):T[]{
 const axis=clock.realmId?chronologyAxis(clock.realmIds,clock.anchors,clock.realmId):null;
 return entries.flatMap(e=>{
  if(e.start_year==null&&e.end_year==null)return [e];
  if(clock.realmIds.length<=1&&(!clock.realmId||!e.realm_id))return [e];
  if(!axis||!e.realm_id)return [];
  const start=e.start_year==null?e.start_year:yearOnAxis(axis,e.realm_id,e.start_year);
  const end=e.end_year==null?e.end_year:yearOnAxis(axis,e.realm_id,e.end_year);
  if(e.start_year!=null&&start==null||e.end_year!=null&&end==null)return [];
  return [{...e,start_year:start,end_year:end}];
 });
}
export function historicalRecords<T extends LocalPeriod>(entries:readonly T[],clock:ChronologyReference):T[]{
 return clock.year==null?[...entries]:projectRecordsToClock(entries,clock);
}
/** Relationship dates have no separate calendar yet. They use the source entry's
 * record calendar; unresolved dates are omitted from automatic historical context. */
export function projectRelationshipDates<T extends {source_id:string;valid_from?:number|null;valid_to?:number|null}>(edges:readonly T[],entries:readonly (LocalPeriod&{id:string})[],clock:ChronologyReference):T[]{
 if(clock.year==null)return [...edges];
 const byId=new Map(entries.map(e=>[e.id,e]));
 return edges.flatMap(e=>{
  if(e.valid_from==null&&e.valid_to==null)return [e];
  const source=byId.get(e.source_id);
  if(!source)return [];
  const projected=projectRecordsToClock([{realm_id:source.realm_id,start_year:e.valid_from,end_year:e.valid_to}],clock)[0];
  return projected?[{...e,valid_from:projected.start_year,valid_to:projected.end_year}]:[];
 });
}
type MapRecord={id:string;realm_id:string|null;parent_map_id:string|null;lore_entry_id?:string|null};
export function atlasMapRealm(map:MapRecord,maps:readonly MapRecord[],entries:readonly (LocalPeriod&{id:string})[],realmIds:readonly string[]):string|null{
 const known=new Set(realmIds),byId=new Map(maps.map(m=>[m.id,m])),lore=new Map(entries.map(e=>[e.id,e])),seen=new Set<string>();
 let current:MapRecord|undefined=map;
 while(current&&!seen.has(current.id)){
  seen.add(current.id);
  if(current.realm_id)return known.has(current.realm_id)?current.realm_id:null;
  const linked=current.lore_entry_id?lore.get(current.lore_entry_id)?.realm_id:null;
  if(linked)return known.has(linked)?linked:null;
  current=current.parent_map_id?byId.get(current.parent_map_id):undefined;
 }
 return realmIds.length===1?realmIds[0]!:null;
}
export function atlasDestinationYear(clock:ChronologyReference,destinationRealmId:string|null):number|undefined{
 const value=recordYear(clock,destinationRealmId);
 return value!=null&&Number.isSafeInteger(value)&&Math.abs(value)<=1000000000?value:undefined;
}
