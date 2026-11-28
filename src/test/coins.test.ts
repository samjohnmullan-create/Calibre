import { describe, expect, it } from "vitest";
import { actionCost, coinsFor, isHdSize, mapCoinActions } from "@/lib/ek/coins";
import { resolveAction, type SparkBase } from "@/lib/ek/spark-modes";

describe("coin pricing", () => {
  const prices = [{ action: "text", coins: 10 }, { action: "image", coins: 8 }, { action: "map", coins: 12 }, { action: "map_hd", coins: 20 }];
  it("quotes writing and analysis at 10 coins", () => expect(actionCost(prices, ["text"])).toBe(10));
  it("quotes image actions at 8 coins", () => expect(actionCost(prices, ["image"])).toBe(8));
  it("quotes standard maps at 12 coins", () => expect(actionCost(prices, ["map"])).toBe(12));
  it("quotes high-resolution maps at 20 coins", () => expect(actionCost(prices, ["map_hd"])).toBe(20));
  it("uses updated database prices rather than fixed client prices", () => {
    expect(actionCost([{ action: "image", coins: 7 }], ["image"])).toBe(7);
  });
  it("includes planning and the selected resolution in world-map costs", () => {
    const all = [...prices, { action: "write", coins: 5 }, { action: "map_lite", coins: 8 }, { action: "map_hd_lite", coins: 12 }, { action: "text_thinking", coins: 18 }];
    const quote = (size: string, plan: boolean, mode: "lite" | "thinking") => actionCost(all, mapCoinActions(size, plan).map((b) => resolveAction(b, mode)));
    expect(quote("1536x1024", true, "lite")).toBe(13);
    expect(quote("3072x2048", true, "thinking")).toBe(38);
    expect(quote("1536x1024", false, "thinking")).toBe(12);
  });
  it("does not quote an unknown price as free", () => {
    expect(actionCost([], ["text"])).toBeNull();
    expect(actionCost([{ action: "text", coins: 5 }], ["text", "map"])).toBeNull();
  });
  it("adds a 30% margin and rounds up", () => {
    expect(coinsFor(1, 0.1)).toBe(13);
    expect(coinsFor(0.7, 0.1)).toBe(10);
  });
  it("never prices an action below one coin", () => expect(coinsFor(0.001, 0.1)).toBe(1));
  it("bills 3072x2048 maps as high-res but not 1536x1024", () => {
    expect(isHdSize("3072x2048")).toBe(true);
    expect(isHdSize("1536x1024")).toBe(false);
  });
});

import { importActions, wordCount } from "@/lib/ek/coins";
describe("smart import pricing", () => {
  const prices = [{ action: "text", coins: 10 }];
  const thinking = (b: readonly SparkBase[]) => b.map((x) => resolveAction(x, "thinking"));
  const words = (n: number) => Array(n).fill("word").join(" ");
  it("charges one text action for up to 3,000 words", () => {
    expect(actionCost(prices, thinking(importActions(words(50))))).toBe(10);
    expect(actionCost(prices, thinking(importActions(words(3000))))).toBe(10);
  });
  it("adds one text action per extra 3,000 words", () => {
    expect(actionCost(prices, thinking(importActions(words(3001))))).toBe(20);
    expect(actionCost(prices, thinking(importActions(words(10000))))).toBe(40);
  });
  it("counts words, not characters", () => expect(wordCount("  The port   of\nSaltmere ")).toBe(4));
});

describe("cheaper Spark actions", () => {
  it("bills tags at 2, traits at 5 and tokens at 4 coins", () => {
    const prices = [{ action: "quick", coins: 2 }, { action: "assist", coins: 5 }, { action: "token", coins: 4 }];
    expect(actionCost(prices, ["quick"])).toBe(2);
    expect(actionCost(prices, ["assist"])).toBe(5);
    expect(actionCost(prices, ["token"])).toBe(4);
  });
});
