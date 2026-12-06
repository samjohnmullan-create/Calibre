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
