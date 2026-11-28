export interface Month { name: string; days: number }
export interface CalendarDef { name: string; year_suffix: string | null; months: Month[]; weekdays: string[] }
export interface EraDef { id: string; name: string; start_year: number; end_year: number | null; color: string }

export const DEFAULT_MONTHS: Month[] = Array.from({ length: 12 }, (_, i) => ({ name: `Month ${i + 1}`, days: 30 }));

/** Total days in a year for a calendar; 0 when no months are defined. */
export function daysInYear(cal: Pick<CalendarDef, "months">): number {
  return cal.months.reduce((s, m) => s + Math.max(0, Math.floor(m.days || 0)), 0);
}

/** "412 AR", or "Year 412" style plain number when no suffix. Negative years show as "12 before AR". */
export function formatYear(year: number, cal?: Pick<CalendarDef, "year_suffix"> | null): string {
  const s = cal?.year_suffix?.trim();
  if (!s) return String(year);
  return year < 0 ? `${Math.abs(year)} before ${s}` : `${year} ${s}`;
}

export function formatSpan(start: number, end: number | null, cal?: Pick<CalendarDef, "year_suffix"> | null): string {
  if (end === null || end === start) return formatYear(start, cal);
  return `${formatYear(start, cal)} – ${formatYear(end, cal)}`;
}

/** The era containing a year (latest-starting wins on overlap); open-ended eras run forever. */
export function eraFor<E extends EraDef>(year: number, eras: E[]): E | null {
  let best: E | null = null;
  for (const e of eras) {
    if (year >= e.start_year && (e.end_year === null || year <= e.end_year)) {
      if (!best || e.start_year > best.start_year) best = e;
    }
  }
  return best;
}

/** Validation for an era form; returns an error message or null. */
export function validateEra(name: string, start: number | null, end: number | null): string | null {
  if (!name.trim()) return "Give the era a name.";
  if (start === null || !Number.isFinite(start)) return "An era needs a start year.";
  if (end !== null && end < start) return "An era cannot end before it starts.";
  return null;
}

/** Range covering events and eras, padded slightly, for the overview strip. */
export function timelineRange(years: number[], eras: EraDef[]): [number, number] | null {
  const all = [...years, ...eras.flatMap((e) => (e.end_year === null ? [e.start_year] : [e.start_year, e.end_year]))];
  if (all.length === 0) return null;
  let lo = Math.min(...all), hi = Math.max(...all);
  if (lo === hi) { lo -= 10; hi += 10; }
  const pad = Math.max(1, Math.round((hi - lo) * 0.04));
  return [lo - pad, hi + pad];
}

export function toPct(year: number, [lo, hi]: [number, number]): number {
  return ((year - lo) / (hi - lo)) * 100;
}
