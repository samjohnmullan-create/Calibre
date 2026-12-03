import { describe, expect, it } from "vitest";
import { ALL_COIN_ACTIONS, effortFor, imageQuality, modelFor, resolveAction, SPARK_ACTIONS, TASK_MODELS, type SparkBase } from "@/lib/ek/spark-modes";

// Live prices (coin_prices) after Lite/Thinking launch.
const PRICES: Record<string, number> = {
  // Proposed full-song price; production rollout remains gated until actual costs are verified.
  music_pro: 12,
  quick: 2, quick_thinking: 4, assist: 5, assist_thinking: 10, text: 10, text_thinking: 18, write: 5,
  token: 4, token_thinking: 8, image_lite: 6, image: 8, map_lite: 8, map: 12, map_hd_lite: 12, map_hd: 20,
};
// Worst case: cheapest coin sold (Hoard + 10% plan bonus, 935 coins for $25) after card fees, and credits at the Pro top-up price.
const DOLLARS_PER_COIN = (25 * (1 - 0.029) - 0.3) / 935;
const DOLLARS_PER_CREDIT = 0.3;
const CREDITS_PER_COIN = DOLLARS_PER_COIN / DOLLARS_PER_CREDIT;
const HOSTING_CREDITS_PER_JOB = 0.05; // ~9 credits/month hosting spread over generations, rounded up.
// Highest measured AI Gateway cost per call (credits, last 7 days) for each priced job; unmeasured Lite image jobs use their high-quality maximum.
const WORST_CREDITS: Record<string, number> = {
  // Conservative unmeasured music budget: 0.60 credits ($0.18 in the existing cost model).
  // This is a planning allowance, not a measured provider cost.
  music_pro: 0.60,
  quick: 0.01, quick_thinking: 0.01, assist: 0.12, assist_thinking: 0.6, text: 0.12, text_thinking: 1.14, write: 0.12,
  token: 0.17, token_thinking: 0.47, image_lite: 0.3, image: 0.47, map_lite: 0.47, map: 0.6, map_hd_lite: 0.6, map_hd: 1.0,
};

describe("Spark modes", () => {
  it("prices every job in both modes", () => {
    for (const a of ALL_COIN_ACTIONS) expect(PRICES[a], a).toBeGreaterThan(0);
  });
  it("never makes Thinking cheaper than Lite", () => {
    for (const b of Object.keys(SPARK_ACTIONS) as SparkBase[]) expect(PRICES[resolveAction(b, "thinking")]!).toBeGreaterThanOrEqual(PRICES[resolveAction(b, "lite")]!);
  });
  it("keeps covers and portraits on one price in both modes", () => expect(resolveAction("cover", "lite")).toBe(resolveAction("cover", "thinking")));
  it("covers worst-case AI cost +30% plus hosting at the lowest coin value", () => {
    for (const a of ALL_COIN_ACTIONS) {
      const needed = ((WORST_CREDITS[a]! * 1.3) + HOSTING_CREDITS_PER_JOB) / CREDITS_PER_COIN;
      expect(PRICES[a]!, a).toBeGreaterThanOrEqual(needed);
    }
  });
  it("keeps full songs on a fixed price", () => {
    expect(resolveAction("music_pro", "lite")).toBe("music_pro");
    expect(resolveAction("music_pro", "thinking")).toBe("music_pro");
    expect(PRICES.music_pro).toBe(12);
  });
  it("changes only model and depth between modes, never the task", () => {
    for (const t of Object.keys(TASK_MODELS) as (keyof typeof TASK_MODELS)[]) expect(modelFor(t, "lite")).not.toBe("");
    expect(effortFor("lite")).toBe("low");
    expect(effortFor("thinking")).toBe("medium");
    expect(imageQuality("lite")).toBe("medium");
    expect(imageQuality("thinking")).toBe("high");
  });
});
