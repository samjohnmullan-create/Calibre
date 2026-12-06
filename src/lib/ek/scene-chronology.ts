import {convertRealmYear,type StoredAnchor} from "./chronology";
export type SceneClock={realmIds:readonly string[];anchors:readonly StoredAnchor[];sceneRealmId:string|null;year:number|undefined};
/** Explicit calendar selection wins. An old single-world scene remains compatible;
 * in a multi-world project an unknown location is not a licence to invent a date. */
export function sceneDateRealm(realmIds:readonly string[],explicit?:string|null,location?:string|null,host?:string|null):string|null{
 if(explicit)return realmIds.includes(explicit)?explicit:null;
 for(const id of [location,host])if(id&&realmIds.includes(id))return id;
 return realmIds.length===1?realmIds[0]!:null;
}
export function sceneCharacterYear(clock:SceneClock,characterRealmId:string|null|undefined):number|null|undefined{
 if(clock.year===undefined)return undefined;
 if(!Number.isSafeInteger(clock.year))return null;
 if(clock.realmIds.length<=1&&(!clock.sceneRealmId||!characterRealmId))return clock.year;
 return convertRealmYear(clock.year,clock.sceneRealmId,characterRealmId??null,clock.realmIds,clock.anchors);
}
export function memoryEventsInCharacterCalendar<T extends {realm_id?:string|null;start_year?:number|null;end_year?:number|null}>(events:readonly T[],characterRealmId:string|null|undefined,realmIds:readonly string[],anchors:readonly StoredAnchor[]):T[]{
 return events.flatMap(e=>{
  if(realmIds.length<=1&&(!e.realm_id||!characterRealmId))return [e];
  if(e.start_year==null&&e.end_year==null)return [e];
  const start=e.start_year==null?null:convertRealmYear(e.start_year,e.realm_id??null,characterRealmId??null,realmIds,anchors);
  const end=e.end_year==null?null:convertRealmYear(e.end_year,e.realm_id??null,characterRealmId??null,realmIds,anchors);
  if(e.start_year!=null&&start===null||e.end_year!=null&&end===null)return [];
  return [{...e,start_year:start,end_year:end}];
 });
}
