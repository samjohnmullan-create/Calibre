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
