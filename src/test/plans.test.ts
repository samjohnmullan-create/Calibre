import { describe, expect, it } from "vitest";
import { nextPlanBalance, packCoins, planFor, tierForPrice } from "@/lib/ek/plans";

describe("plans", () => {
  it("maps price ids to tiers", () => {
    expect(tierForPrice("smith_yearly")).toBe(1);
    expect(tierForPrice("master_smith_monthly")).toBe(2);
    expect(tierForPrice("guildhall_yearly")).toBe(3);
    expect(tierForPrice("coins_small_once")).toBe(0);
  });
  it("monthly coins match the agreed allowances", () => {
    expect([1, 2, 3].map((t) => planFor(t).coins)).toEqual([120, 250, 600]);
  });
  it("free plan limits", () => {
    const f = planFor(0);
    expect([f.worlds, f.mapsPerWorld, f.words, f.editors]).toEqual([2, 3, 15000, 0]);
  });
  it("plan coins roll over up to two months", () => {
    expect(nextPlanBalance(0, 150)).toBe(150);
    expect(nextPlanBalance(150, 150)).toBe(300);
    expect(nextPlanBalance(290, 150)).toBe(300);
  });
  it("master smith and guildhall get 10% bonus pack coins", () => {
    expect(packCoins(350, 1)).toBe(350);
    expect(packCoins(350, 2)).toBe(385);
    expect(packCoins(1000, 3)).toBe(1100);
  });
});
