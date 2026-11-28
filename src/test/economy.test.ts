import { describe, it, expect } from "vitest";
import { resourcesOf, toggleResource } from "@/lib/ek/economy";

describe("economy from lore", () => {
  it("reads resources from Exports in plain words", () => {
    expect(resourcesOf([{ key: "Exports", value: "Timber, iron ore and fine wine" }])).toEqual(["timber", "ore", "vineyard"]);
  });
  it("ignores unrelated properties", () => {
    expect(resourcesOf([{ key: "Population", value: "fish 200" }])).toEqual([]);
  });
  it("toggling adds then removes a resource", () => {
    const a = toggleResource([], "grain");
    expect(a).toEqual([{ key: "Exports", value: "Grain" }]);
    expect(resourcesOf(toggleResource(a, "grain"))).toEqual([]);
  });
});
