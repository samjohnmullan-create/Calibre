import { describe, expect, it } from "vitest";
import { placementBatch, placementBlockReason, canAcceptPlacement } from "@/lib/ek/atlas-placement-review";
import type { Pt } from "@/lib/ek/geometry";

describe("Atlas Spark placement reliability", () => {
  it("limits large lore libraries before server validation, after filtering and deduplication", () => {
    const ids = Array.from({length: 250}, (_, i) => String(i));
    const batch = placementBatch([ids[1]!, ...ids], new Set([ids[0]!]));
    expect(batch.ids).toEqual(ids.slice(1, 41));
    expect(batch.remaining).toBe(209);
  });
  it("does not let a failed region boundary turn into a marker", () => {
    const draft = {type:"region",entryId:"region"};
    expect(placementBlockReason(draft)).toBeTruthy();
    expect(canAcceptPlacement(draft, false)).toBe(false);
    expect(canAcceptPlacement({...draft,geometry:[[0,0],[1,1],[0,1],[1,0]]}, false)).toBe(false);
    const geometry: Pt[] = [[0,0],[.5,0],[.5,.5],[0,.5]];
    expect(canAcceptPlacement({...draft,geometry}, false)).toBe(true);
    expect(canAcceptPlacement({type:"continent",entryId:"c",areaId:"existing"}, false)).toBe(true);
    expect(canAcceptPlacement({type:"settlement",entryId:"s"}, false)).toBe(true);
  });
  it("does not permit accepting partial results while Spark is still generating", () => {
    expect(canAcceptPlacement({type:"settlement"}, true)).toBe(false);
    expect(canAcceptPlacement({type:"settlement"}, true, true)).toBe(false);
    expect(canAcceptPlacement({type:"settlement",warning:"Review me"}, false, true)).toBe(false);
    expect(canAcceptPlacement({type:"settlement",warning:"Review me"}, false)).toBe(true);
  });
});
