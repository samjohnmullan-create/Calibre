import { describe, it, expect } from "vitest";
import { wordCount, readingMinutes, goalProgress, moveItem } from "@/lib/ek/writing";

describe("writing stats", () => {
  it("counts words including names with apostrophes", () => expect(wordCount("Lady Seris' blade — drawn at dawn.")).toBe(6));
  it("empty text has no words or reading time", () => { expect(wordCount("  ")).toBe(0); expect(readingMinutes(0)).toBe(0); });
  it("reads 460 words in 2 minutes", () => expect(readingMinutes(460)).toBe(2));
  it("caps goal progress at 100%", () => { expect(goalProgress(50000, 80000)).toBeCloseTo(0.625); expect(goalProgress(90000, 80000)).toBe(1); expect(goalProgress(10, null)).toBeNull(); });
  it("moves a chapter up and ignores moves past the edge", () => {
    const l = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(moveItem(l, "b", -1).map((x) => x.id)).toEqual(["b", "a", "c"]);
    expect(moveItem(l, "a", -1)).toBe(l);
  });
});
