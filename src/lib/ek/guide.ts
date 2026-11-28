/** Getting-started checklist and Field Guide rules. Pure helpers, tested in src/test/guide.test.ts. */
import type { FeatureId } from "./theme";

export type QuestStepId = "map" | "entry" | "link" | "history" | "chapter" | "spark";
export type GuideChapterId = "start" | "lore" | "atlas" | "timeline" | "relationships" | "write" | "spark" | "share" | "import" | "shortcuts";

/** Live facts about one world, read from its saved data. */
export interface QuestFacts {
  maps: number;
  /** Entry types in the world; quick-capture ideas don't count as a first entry. */
  entryTypes: readonly string[];
  /** Relationships plus entries that @ mention another entry. */
  links: number;
  datedEntries: number;
  chapters: number;
  /** Whether this person has completed any paid Spark action (any world). */
  usedSpark: boolean;
}

export interface QuestStepDef {
  id: QuestStepId; title: string; detail: string; feature?: FeatureId; chapter: GuideChapterId;
  done: (f: QuestFacts) => boolean;
}

export const QUEST_STEPS: readonly QuestStepDef[] = [
  { id: "map", feature: "atlas", chapter: "atlas", title: "Chart your land", detail: "Import a map you've drawn, or let Spark create one from your lore.", done: (f) => f.maps > 0 },
  { id: "entry", chapter: "lore", title: "Forge your first entry", detail: "Add a character, place, faction or anything else — a name is enough to begin.", done: (f) => f.entryTypes.some((t) => t !== "idea") },
  { id: "link", chapter: "lore", title: "Weave a connection", detail: "Type @ inside an entry to link another, or add a relationship from its panel.", done: (f) => f.links > 0 },
  { id: "history", feature: "timeline", chapter: "timeline", title: "Mark a moment in history", detail: "Give an event or entry a year so it appears on your timeline.", done: (f) => f.datedEntries > 0 },
  { id: "chapter", feature: "write", chapter: "write", title: "Begin a chapter", detail: "Start a book in the Writing Studio, with your lore docked beside the page.", done: (f) => f.chapters > 0 },
  { id: "spark", feature: "spark", chapter: "spark", title: "Consult Spark", detail: "Review an entry, create a map or import notes with Spark. Done once you've used it in any world.", done: (f) => f.usedSpark },
];

export type QuestStep = QuestStepDef & { complete: boolean };

/** Steps for the sections this person has switched on, with live completion. */
export function questSteps(features: Partial<Record<FeatureId, boolean>>, facts: QuestFacts): QuestStep[] {
  return QUEST_STEPS.filter((s) => !s.feature || features[s.feature] !== false).map((s) => ({ ...s, complete: s.done(facts) }));
}
export function questProgress(steps: readonly QuestStep[]) {
  const done = steps.filter((s) => s.complete).length;
  return { done, total: steps.length, finished: steps.length > 0 && done === steps.length, pct: steps.length ? Math.round((done / steps.length) * 100) : 0 };
}

/** Per-world checklist display: shown by default, collapsible to a slim bar, or hidden until restored. */
export type ChecklistState = "open" | "collapsed" | "hidden";
export type ChecklistPrefs = Record<string, Exclude<ChecklistState, "open">>;
const MAX_REMEMBERED = 300;

export function checklistStateOf(map: ChecklistPrefs | undefined, projectId: string): ChecklistState {
  return map?.[projectId] ?? "open";
}
export function withChecklistState(map: ChecklistPrefs | undefined, projectId: string, state: ChecklistState): ChecklistPrefs {
  const next: ChecklistPrefs = { ...(map ?? {}) };
  delete next[projectId];
  if (state !== "open") next[projectId] = state;
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_REMEMBERED))) delete next[k];
  return next;
}
export function parseChecklist(raw: unknown): ChecklistPrefs | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: ChecklistPrefs = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (v === "collapsed" || v === "hidden") out[k] = v;
  const keys = Object.keys(out);
  if (!keys.length) return undefined;
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_REMEMBERED))) delete out[k];
  return out;
}

/** The Field Guide chapter that matches the page someone is on. */
export function chapterForPath(pathname: string): GuideChapterId {
  const p = pathname.replace(/\/+$/, "");
  if (/\/atlas(\/|$)/.test(p)) return "atlas";
  if (/\/lore(\/|$)/.test(p)) return "lore";
  if (/\/timeline$/.test(p)) return "timeline";
  if (/\/relationships$/.test(p)) return "relationships";
  if (/\/write$/.test(p)) return "write";
  if (/\/settings$/.test(p)) return "share";
  return "start";
}

/** True when a key press should open the guide: "?" outside any text field. */
export function isGuideShortcut(e: { key: string; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }, target: { tagName?: string; isContentEditable?: boolean } | null) {
  if (e.key !== "?" || e.metaKey || e.ctrlKey || e.altKey) return false;
  const tag = target?.tagName?.toLowerCase();
  return !(tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable);
}
