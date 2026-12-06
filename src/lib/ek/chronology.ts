/** Year-level comparison. These functions never change a stored lore date. */
export type DatedRealmEntry = { id: string; name: string; realm_id: string | null; start_year: number | null; end_year: number | null };
export type TemporalAnchor = { leftYear: number; rightYear: number; rightYearsPerLeftYear: number };
export function entriesForRealm<T extends { realm_id: string | null }>(entries: readonly T[], realmId: string | null): T[] {
  return entries.filter(e => e.realm_id === realmId);
}
export function datedEntries<T extends DatedRealmEntry>(entries: readonly T[]): (T & { start_year: number })[] {
  return entries.filter((e): e is T & { start_year: number } => e.start_year !== null && Number.isFinite(e.start_year))
    .sort((a,b) => a.start_year - b.start_year || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
export function parseYear(input: string): number | null {
  if (!/^[+-]?\d+$/.test(input.trim())) return null;
  const n = Number(input);
  return Number.isInteger(n) && n >= -2147483648 && n <= 2147483647 ? n : null;
}
export function parseTemporalAnchor(left: string, right: string, rate: string): TemporalAnchor | null {
  const leftYear = parseYear(left), rightYear = parseYear(right), rightYearsPerLeftYear = Number(rate);
  if (leftYear === null || rightYear === null || !rate.trim() || !Number.isFinite(rightYearsPerLeftYear) || rightYearsPerLeftYear < 0.000001 || rightYearsPerLeftYear > 1000000) return null;
  return { leftYear, rightYear, rightYearsPerLeftYear };
}
export function toLeftYear(rightYear: number, anchor: TemporalAnchor): number {
  return anchor.leftYear + (rightYear - anchor.rightYear) / anchor.rightYearsPerLeftYear;
}
export function toRightYear(leftYear: number, anchor: TemporalAnchor): number {
  return anchor.rightYear + (leftYear - anchor.leftYear) * anchor.rightYearsPerLeftYear;
}
/** Rows are ordered on a shared left-world year axis. Equal start times share one row; durations remain local. */
export function parallelRows<T extends DatedRealmEntry>(left: readonly T[], right: readonly T[], anchor: TemporalAnchor) {
  type Item = T & { start_year: number };
  type Row = { leftYear: number; rightYear: number; left: Item[]; right: Item[] };
  const rows = new Map<number, Row>();
  const get = (year: number) => {
    // Compensate for floating point representation near a whole-year boundary without rounding fractional years.
    const rounded = Math.round(year);
    const key = Math.abs(year - rounded) <= 1e-8 ? rounded : year;
    let row = rows.get(key);
    if (!row) { row = { leftYear: key, rightYear: toRightYear(key, anchor), left: [], right: [] }; rows.set(key, row); }
    return row;
  };
  for (const e of datedEntries(left)) get(e.start_year).left.push(e);
  for (const e of datedEntries(right)) get(toLeftYear(e.start_year, anchor)).right.push(e);
  return [...rows.values()].sort((a,b) => a.leftYear - b.leftYear);
}
export function comparisonYear(year: number): string {
  if (Math.abs(year - Math.round(year)) <= 1e-8) return String(Math.round(year));
  return "≈ " + Number(year.toPrecision(12)).toString();
}

export type StoredAnchor = { project_id:string; left_realm_id:string; right_realm_id:string; left_year:number; right_year:number; right_years_per_left_year:number };
export type SharedEvent = { project_id:string; entry_id:string; realm_id:string };
export function orientAnchor(row: StoredAnchor, left: string, right: string): TemporalAnchor | null {
  if (row.left_realm_id === left && row.right_realm_id === right) return {leftYear:row.left_year,rightYear:row.right_year,rightYearsPerLeftYear:Number(row.right_years_per_left_year)};
  if (row.left_realm_id === right && row.right_realm_id === left) return {leftYear:row.right_year,rightYear:row.left_year,rightYearsPerLeftYear:1/Number(row.right_years_per_left_year)};
  return null;
}
export function findAnchor(anchors: readonly StoredAnchor[], left: string, right: string): TemporalAnchor | null {
  for (const row of anchors) { const a=orientAnchor(row,left,right); if(a) return a; }
  return null;
}
export function storedAnchor(projectId:string,left:string,right:string,anchor:TemporalAnchor): StoredAnchor {
  if (left === right) throw new Error("Choose two different worlds.");
  return left < right ? {project_id:projectId,left_realm_id:left,right_realm_id:right,left_year:anchor.leftYear,right_year:anchor.rightYear,right_years_per_left_year:anchor.rightYearsPerLeftYear} : {project_id:projectId,left_realm_id:right,right_realm_id:left,left_year:anchor.rightYear,right_year:anchor.leftYear,right_years_per_left_year:1/anchor.rightYearsPerLeftYear};
}
export type ChronologyEntry<T extends DatedRealmEntry> = T & { chronology_source_realm?: string };
/** A shared occurrence is a view of an existing readable lore entry, never a new lore record. */
export function projectSharedEntries<T extends DatedRealmEntry>(entries: readonly T[], shares: readonly SharedEvent[], anchors: readonly StoredAnchor[]): ChronologyEntry<T>[] {
  const sources = new Map(entries.map(e=>[e.id,e]));
  const result: ChronologyEntry<T>[] = [...entries];
  const seen = new Set<string>();
  for (const share of shares) {
    const e=sources.get(share.entry_id);
    if (!e || !e.realm_id || e.realm_id === share.realm_id || e.start_year === null) continue;
    const key=e.id+":"+share.realm_id;
    if(seen.has(key)) continue;
    const a=findAnchor(anchors,e.realm_id,share.realm_id);
    if(!a) continue;
    seen.add(key);
    result.push({...e,realm_id:share.realm_id,start_year:toRightYear(e.start_year,a),end_year:e.end_year===null?null:toRightYear(e.end_year,a),chronology_source_realm:e.realm_id});
  }
  return result;
}
export function calendarForRealm<T extends {realm_id:string|null;is_default:boolean}>(calendars:readonly T[],realmId:string|null):T|null {
  const matches=calendars.filter(c=>c.realm_id===realmId);
  return matches.find(c=>c.is_default) ?? matches[0] ?? null;
}

/** Positive affine transforms: local = reference * scale + offset.
 * Conflicting paths disable cross-world conversion for their connected component. */
export type RealmTransform={scale:number;offset:number};
export type ChronologyAxis={reference:string;transforms:Map<string,RealmTransform>;conflicts:StoredAnchor[]};
const near=(a:number,b:number,absolute:number)=>Math.abs(a-b)<=Math.max(absolute,Number.EPSILON*32*Math.max(Math.abs(a),Math.abs(b)));
export function chronologyAxis(realmIds:readonly string[],anchors:readonly StoredAnchor[],reference:string):ChronologyAxis {
  const known=new Set(realmIds),transforms=new Map<string,RealmTransform>(),conflicts=new Set<StoredAnchor>();
  if(!known.has(reference))return {reference,transforms,conflicts:[]};
  const edges=new Map<string,{target:string;anchor:TemporalAnchor;row:StoredAnchor}[]>();
  for(const row of anchors){
    if(!known.has(row.left_realm_id)||!known.has(row.right_realm_id)||row.left_realm_id===row.right_realm_id)continue;
    const rate=Number(row.right_years_per_left_year);
    if(!Number.isFinite(rate)||rate<=0||!Number.isFinite(row.left_year)||!Number.isFinite(row.right_year))continue;
    for(const [from,to] of [[row.left_realm_id,row.right_realm_id],[row.right_realm_id,row.left_realm_id]] as const){
      const list=edges.get(from)??[];list.push({target:to,anchor:orientAnchor(row,from,to)!,row});edges.set(from,list);
    }
  }
  transforms.set(reference,{scale:1,offset:0});
  const queue=[reference];
  for(let i=0;i<queue.length;i++){
    const source=queue[i]!,t=transforms.get(source)!;
    for(const {target,anchor:a,row} of edges.get(source)??[]){
      const next={scale:t.scale*a.rightYearsPerLeftYear,offset:toRightYear(t.offset,a)};
      if(!Number.isFinite(next.scale)||next.scale<=0||!Number.isFinite(next.offset)){conflicts.add(row);continue;}
      const prev=transforms.get(target);
      if(prev){if(!near(prev.scale,next.scale,Number.MIN_VALUE)||!near(prev.offset,next.offset,1e-6))conflicts.add(row);}
      else {transforms.set(target,next);queue.push(target);}
    }
  }
  return {reference,transforms,conflicts:[...conflicts]};
}
function snapYear(year:number){const round=Math.round(year);return Math.abs(year-round)<=1e-8?round:year;}
export function yearOnAxis(axis:ChronologyAxis,realmId:string,year:number):number|null{
  if(!Number.isFinite(year))return null;
  if(realmId===axis.reference&&axis.transforms.has(realmId))return year;
  const t=axis.transforms.get(realmId);
  if(!t||axis.conflicts.length)return null;
  const value=(year-t.offset)/t.scale;
  return Number.isFinite(value)?snapYear(value):null;
}
export function localYearOnAxis(axis:ChronologyAxis,realmId:string,year:number):number|null{
  if(!Number.isFinite(year))return null;
  if(realmId===axis.reference&&axis.transforms.has(realmId))return year;
  const t=axis.transforms.get(realmId);
  if(!t||axis.conflicts.length)return null;
  const value=t.scale*year+t.offset;
  return Number.isFinite(value)?snapYear(value):null;
}
export function convertRealmYear(year:number,from:string|null,to:string|null,realmIds:readonly string[],anchors:readonly StoredAnchor[]):number|null{
  if(!Number.isFinite(year)||!from||!to||!realmIds.includes(from)||!realmIds.includes(to))return null;
  if(from===to)return year;
  return yearOnAxis(chronologyAxis(realmIds,anchors,to),from,year);
}
export function masterTimeline<T extends DatedRealmEntry>(entries:readonly T[],axis:ChronologyAxis){
  const aligned:{entry:T&{start_year:number};start:number;end:number|null}[]=[],unaligned:(T&{start_year:number})[]=[];
  // Pass only authoritative source records. Shared occurrences are represented on their source row.
  for(const entry of datedEntries(entries)){
    const start=entry.realm_id?yearOnAxis(axis,entry.realm_id,entry.start_year):null;
    const end=entry.end_year===null?null:entry.realm_id?yearOnAxis(axis,entry.realm_id,entry.end_year):null;
    if(start===null||(entry.end_year!==null&&end===null))unaligned.push(entry);
    else aligned.push({entry,start,end});
  }
  aligned.sort((a,b)=>a.start-b.start||a.entry.name.localeCompare(b.entry.name)||a.entry.id.localeCompare(b.entry.id));
  return {aligned,unaligned};
}
