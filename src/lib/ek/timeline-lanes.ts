import {chronologyAxis,yearOnAxis,localYearOnAxis,type StoredAnchor} from "./chronology";
export type LaneSpec={id:string;title:string;realmId:string|null;kind:"world"|"lore"|"manuscript"};
export type LaneMoment={id:string;title:string;realmId:string|null;start:number;end:number|null;entryId?:string;chapterId?:string;bookId?:string;sharedKey?:string;detail?:string;kind:string};
export type ExplorerLane=LaneSpec&{moments:LaneMoment[]};
export type AxisMoment={moment:LaneMoment;start:number;end:number|null};
export type LaneGroup={id:string;reference:string|null;lanes:ExplorerLane[];axis:ReturnType<typeof chronologyAxis>|null;independent:boolean;conflict:boolean;unaligned:{laneId:string;moment:LaneMoment}[];items:Record<string,AxisMoment[]>};
export const MAX_LANES=8;
export function normaliseLaneIds(ids:unknown,available:readonly LaneSpec[]):string[]{
 if(!Array.isArray(ids))return [];
 const known=new Set(available.map(l=>l.id));
 return [...new Set(ids.filter((id):id is string=>typeof id==="string"&&known.has(id)))].slice(0,MAX_LANES);
}
/** Group only calendars linked by consistent anchors. A null/unconnected realm
 * has no common date axis. Multi-realm character or manuscript moments are
 * separately identified rather than squeezed onto an invented calendar. */
export function buildLaneGroups(lanes:readonly ExplorerLane[],realmIds:readonly string[],anchors:readonly StoredAnchor[]):LaneGroup[]{
 const remaining=[...lanes],groups:LaneGroup[]=[];
 while(remaining.length){
  const first=remaining.shift()!,ref=first.realmId;
  const axis=ref?chronologyAxis(realmIds,anchors,ref):null,conflict=!!axis?.conflicts.length;
  const comparable=(realm:string|null)=>!!ref&&!!realm&&(realm===ref||!!axis?.transforms.has(realm)&&!conflict);
  const groupLanes=[first];
  for(let i=remaining.length-1;i>=0;i--)if(comparable(remaining[i]!.realmId))groupLanes.splice(1,0,remaining.splice(i,1)[0]!);
  const unaligned:LaneGroup["unaligned"]=[],items:Record<string,AxisMoment[]>={};
  for(const lane of groupLanes){
   items[lane.id]=lane.moments.flatMap(moment=>{
    let start:number|null,end:number|null;
    if(moment.realmId===ref){start=moment.start;end=moment.end;}
    else if(axis&&moment.realmId&&comparable(moment.realmId)){start=yearOnAxis(axis,moment.realmId,moment.start);end=moment.end===null?null:yearOnAxis(axis,moment.realmId,moment.end);}
    else{start=null;end=null;}
    if(start===null||!Number.isFinite(start)||moment.end!==null&&(end===null||!Number.isFinite(end))){unaligned.push({laneId:lane.id,moment});return [];}
    return [{moment,start,end}];
   }).sort((a,b)=>a.start-b.start||a.moment.title.localeCompare(b.moment.title)||a.moment.id.localeCompare(b.moment.id));
  }
  groups.push({id:first.id,reference:ref,axis,lanes:groupLanes,independent:groupLanes.length===1,conflict,unaligned,items});
 }
 return groups;
}
export type LaneRow={year:number;cells:Record<string,{starts:AxisMoment[];ends:AxisMoment[];ongoing:AxisMoment[]}>};
export function laneRows(group:LaneGroup,from?:number|null,to?:number|null):LaneRow[]{
 const records=Object.values(group.items).flat(),dates=new Set<number>();
 const inside=(v:number)=>(from==null||v>=from)&&(to==null||v<=to);
 for(const m of records){if(inside(m.start))dates.add(m.start);if(m.end!==null&&m.end>m.start&&inside(m.end))dates.add(m.end);}
 if(from!=null&&records.some(m=>m.start<from&&m.end!==null&&m.end>=from)&&inside(from))dates.add(from);
 if(to!=null&&records.some(m=>m.start<=to&&m.end!==null&&m.end>to)&&inside(to))dates.add(to);
 return [...dates].sort((a,b)=>a-b).map(year=>{
  const cells:LaneRow["cells"]={};for(const lane of group.lanes){const items=group.items[lane.id]??[];cells[lane.id]={starts:items.filter(m=>m.start===year),ends:items.filter(m=>m.end===year&&m.start<year),ongoing:items.filter(m=>m.start<year&&m.end!==null&&m.end>year)};}
  return {year,cells};
 });
}
export function localLaneYear(group:LaneGroup,realmId:string|null,year:number):number|null{
 if(realmId===group.reference)return year;
 return group.axis&&realmId?localYearOnAxis(group.axis,realmId,year):null;
}
export function sharedLaneKeys(row:LaneRow){
 const counts=new Map<string,number>();for(const cell of Object.values(row.cells)){for(const key of new Set(cell.starts.map(m=>m.moment.sharedKey).filter((x):x is string=>!!x)))counts.set(key,(counts.get(key)??0)+1);}
 return [...counts.entries()].filter(([,n])=>n>1).map(([id])=>id);
}
