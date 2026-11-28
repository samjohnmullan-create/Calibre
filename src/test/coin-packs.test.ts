import { describe, expect, it } from "vitest";
import { coinsForPrice } from "@/lib/ek/coin-packs";
describe("coin packs", () => {
  it("credits 120 / 300 / 850 coins for the $5 / $10 / $25 packs", () => {
    expect(coinsForPrice("coins_small_once")).toBe(120);
    expect(coinsForPrice("coins_medium_once")).toBe(300);
    expect(coinsForPrice("coins_large_once")).toBe(850);
  });
  it("credits nothing for unknown prices", () => expect(coinsForPrice("other")).toBe(0));
});
