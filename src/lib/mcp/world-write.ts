import { z } from "zod";
import { fail, type Db } from "./common";
import type { Database } from "@/integrations/supabase/types";
export function calendarJson(c: Pick<Database["public"]["Tables"]["calendars"]["Row"], "id" | "name" | "year_suffix" | "months" | "weekdays" | "is_default" | "updated_at">) {
  return { id: c.id, name: c.name, year_suffix: c.year_suffix, is_default: c.is_default, updated_at: c.updated_at,
    months: Array.isArray(c.months) ? c.months.flatMap(m => m && typeof m === "object" && !Array.isArray(m) && typeof m.name === "string" && typeof m.days === "number" ? [{ name: m.name, days: m.days }] : []) : [],
    weekdays: Array.isArray(c.weekdays) ? c.weekdays.filter((d): d is string => typeof d === "string") : [] };
}
export const recordId = z.string().uuid();
export const expectedVersion = z.string().datetime({ offset: true });
export const title = z.string().trim().min(1).max(200);
export const year = z.number().int().min(-1000000000).max(1000000000);
export const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
export const EDIT = { ...WRITE, idempotentHint: false, destructiveHint: true } as const;
export async function requireReference(db: Db, projectId: string, table: "lore_entries" | "manuscripts", id: string) {
  const { data, error } = await db.from(table).select("id").eq("project_id", projectId).eq("id", id).maybeSingle();
  if (error || !data) fail("Linked record must exist in this world.");
}
export function checkYears(start: number | null | undefined, end: number | null | undefined) {
  if (start != null && end != null && end < start) fail("End year cannot be before start year.");
}
export function checkVersion(actual: string, expected: string) {
  if (Date.parse(actual) !== Date.parse(expected)) fail("This record changed. Read it again before updating.");
}
export function nonempty(patch: object) {
  if (!Object.values(patch).some(v => v !== undefined)) fail("Provide at least one field to update.");
}
