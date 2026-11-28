import { describe, it, expect } from "vitest";
import { chapterForPath, checklistStateOf, isGuideShortcut, parseChecklist, questProgress, questSteps, withChecklistState, type QuestFacts } from "@/lib/ek/guide";
import { searchGuide, visibleChapters } from "@/lib/ek/field-guide";
import { parsePrefs, prefsForIntent } from "@/lib/ek/theme";

const empty: QuestFacts = { maps: 0, entryTypes: [], links: 0, datedEntries: 0, chapters: 0, usedSpark: false };
const all = { atlas: true, timeline: true, relationships: true, write: true, explore: true, spark: true };

describe("getting-started checklist", () => {
  it("shows six steps when every section is on, none done in a new world", () => {
    const steps = questSteps(all, empty);
    expect(steps.map((s) => s.id)).toEqual(["map", "entry", "link", "history", "chapter", "spark"]);
    expect(questProgress(steps)).toMatchObject({ done: 0, total: 6, finished: false });
  });
  it("leaves out steps for sections that are switched off", () => {
    const ids = questSteps({ ...all, atlas: false, write: false, spark: false }, empty).map((s) => s.id);
    expect(ids).toEqual(["entry", "link", "history"]);
  });
  it("a quick-capture idea alone doesn't count as a first entry", () => {
    expect(questSteps(all, { ...empty, entryTypes: ["idea"] }).find((s) => s.id === "entry")?.complete).toBe(false);
    expect(questSteps(all, { ...empty, entryTypes: ["idea", "character"] }).find((s) => s.id === "entry")?.complete).toBe(true);
  });
  it("ticks steps off from saved data and finishes when all are done", () => {
    const done = questSteps(all, { maps: 1, entryTypes: ["region"], links: 2, datedEntries: 1, chapters: 1, usedSpark: true });
    expect(questProgress(done)).toMatchObject({ done: 6, total: 6, finished: true, pct: 100 });
  });
});

describe("checklist visibility per world", () => {
  it("is open by default and remembers collapsed or hidden for one world only", () => {
    expect(checklistStateOf(undefined, "w1")).toBe("open");
    const hidden = withChecklistState(undefined, "w1", "hidden");
    expect(checklistStateOf(hidden, "w1")).toBe("hidden");
    expect(checklistStateOf(hidden, "w2")).toBe("open");
    expect(checklistStateOf(withChecklistState(hidden, "w1", "open"), "w1")).toBe("open");
  });
  it("survives saving and loading preferences, ignoring junk values", () => {
    const p = { ...prefsForIntent("world"), checklist: { w1: "hidden" as const, w2: "collapsed" as const } };
    expect(parsePrefs(JSON.stringify(p)).checklist).toEqual({ w1: "hidden", w2: "collapsed" });
    expect(parseChecklist({ w1: "exploded", w2: 3 })).toBeUndefined();
  });
});

describe("field guide", () => {
  it("opens on the chapter for the current page", () => {
    expect(chapterForPath("/p/abc/atlas/xyz")).toBe("atlas");
    expect(chapterForPath("/p/abc/lore/123")).toBe("lore");
    expect(chapterForPath("/p/abc/timeline")).toBe("timeline");
    expect(chapterForPath("/p/abc/settings")).toBe("share");
    expect(chapterForPath("/p/abc")).toBe("start");
  });
  it("hides chapters for switched-off sections", () => {
    const ids = visibleChapters({ ...all, atlas: false, spark: false }).map((c) => c.id);
    expect(ids).not.toContain("atlas");
    expect(ids).not.toContain("spark");
    expect(ids).toContain("lore");
  });
  it("search finds calibration in the atlas guide", () => {
    expect(searchGuide(visibleChapters(all), "calibrate").map((h) => h.chapter.id)).toContain("atlas");
  });
  it("? opens the guide, but not while typing", () => {
    expect(isGuideShortcut({ key: "?" }, { tagName: "DIV" })).toBe(true);
    expect(isGuideShortcut({ key: "?" }, { tagName: "INPUT" })).toBe(false);
    expect(isGuideShortcut({ key: "?" }, { tagName: "DIV", isContentEditable: true })).toBe(false);
  });
});
