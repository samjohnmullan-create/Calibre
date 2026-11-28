export const WRITING_STATUSES = [
  { id: "outline", label: "Outline" }, { id: "drafting", label: "Draft" },
  { id: "revising", label: "Revising" }, { id: "complete", label: "Final" },
] as const;
export type WritingStatus = typeof WRITING_STATUSES[number]["id"];
export const statusLabel = (s: string) => WRITING_STATUSES.find((x) => x.id === s)?.label ?? s;

export function wordCount(text: string): number {
  const m = text.trim().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return m ? m.length : 0;
}
/** Minutes to read at 230 words per minute, at least 1 once there is any text. */
export function readingMinutes(words: number): number {
  return words <= 0 ? 0 : Math.max(1, Math.round(words / 230));
}
/** 0..1 progress toward a word goal; null when no goal is set. */
export function goalProgress(words: number, target: number | null | undefined): number | null {
  if (!target || target <= 0) return null;
  return Math.min(1, words / target);
}
/** Swap an item with its neighbour and renumber sort orders 0..n-1. */
export function moveItem<T extends { id: string }>(items: T[], id: string, dir: -1 | 1): T[] {
  const i = items.findIndex((x) => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= items.length) return items;
  const out = [...items]; [out[i], out[j]] = [out[j], out[i]];
  return out;
}
