export interface Month { name: string; days: number }
export interface YearFormat { year_suffix: string | null; year_format?: string; before_year_label?: string | null; year_zero_label?: string | null }
export interface CalendarDef extends YearFormat { name: string; months: Month[]; weekdays: string[] }
export interface EraDef { id: string; name: string; start_year: number; end_year: number | null; color: string }

export const DEFAULT_MONTHS: Month[] = Array.from({ length: 12 }, (_, i) => ({ name: `Month ${i + 1}`, days: 30 }));

/** Total days in a year for a calendar; 0 when no months are defined. */
export function daysInYear(cal: Pick<CalendarDef, "months">): number {
  return cal.months.reduce((s, m) => s + Math.max(0, Math.floor(m.days || 0)), 0);
}

/** Gregorian coordinates use astronomical years: 1 BC is 0, 2 BC is -1. No stored years are rewritten by formatting. */
export function formatYear(year: number, cal?: YearFormat | null): string {
  if (!Number.isFinite(year)) return "Unknown year";
  const approximate = !Number.isInteger(year);
  const y = approximate && cal?.year_format === "gregorian" ? Math.floor(year) : approximate ? Number(year.toPrecision(12)) : year;
  const prefix = approximate ? "≈ " : "";
  if (cal?.year_format === "gregorian") return prefix + (y <= 0 ? `${1-y} BC` : `${y} AD`);
  if (cal?.year_format === "era") {
    if (y === 0) return prefix + (cal.year_zero_label?.trim() || "Year 0");
    const label = y < 0 ? cal.before_year_label?.trim() : cal.year_suffix?.trim();
    return prefix + (label ? `${Math.abs(y)} ${label}` : String(y));
  }
  const s = cal?.year_suffix?.trim();
  if (!s) return prefix + String(y);
  return prefix + (y < 0 ? `${Math.abs(y)} before ${s}` : `${y} ${s}`);
}

export function formatSpan(start: number, end: number | null, cal?: YearFormat | null): string {
  if (end === null || end === start) return formatYear(start, cal);
  return `${formatYear(start, cal)} – ${formatYear(end, cal)}`;
}

/** Explicit era labels are accepted for Gregorian inputs; bare signed integers are storage coordinates. */
export function parseCalendarYear(input: string, cal?: YearFormat | null): number | null {
  const text = input.trim();
  const match = cal?.year_format === "gregorian" ? /^(\d+)\s*(BC|BCE|AD|CE)$/i.exec(text) : null;
  const n = match ? (/^BC/i.test(match[2]!) ? 1-Number(match[1]) : Number(match[1])) : /^[-+]?\d+$/.test(text) ? Number(text) : NaN;
  if (match && Number(match[1]) === 0) return null;
  return Number.isInteger(n) && n >= -2147483648 && n <= 2147483647 ? n : null;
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
