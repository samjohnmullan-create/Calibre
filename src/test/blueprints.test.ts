import { describe, it, expect } from "vitest";
import { setProp, templateFields } from "@/lib/ek/blueprints";

describe("blueprints", () => {
  it("merges built-in and saved fields without duplicates", () => {
    expect(templateFields("deity", ["Domain", "Weakness"])).toEqual(["Domain", "Symbol", "Aspect", "Commandments", "Rivals", "Weakness"]);
    expect(templateFields("monster", ["Danger rating"])).toEqual(["Danger rating"]);
  });
  it("only changes the one field", () => {
    const p = [{ key: "Owner", value: "Sam" }];
    expect(setProp(p, "Cost", "Blood")).toEqual([{ key: "Owner", value: "Sam" }, { key: "Cost", value: "Blood" }]);
    expect(setProp(p, "Owner", "")).toEqual([]);
  });
});

describe("type-specific blueprints", () => {
  it("regions and towns ask different questions", async () => {
    const { BLUEPRINTS } = await import("@/lib/ek/blueprints");
    const region = BLUEPRINTS.region.fields.map((f) => f.key), town = BLUEPRINTS.settlement.fields.map((f) => f.key);
    expect(region).toContain("Travel & passability");
    expect(town).toContain("Strategic position");
    expect(region.filter((k) => town.includes(k))).toEqual([]);
  });
  it("covers every major place, person, object and event type", async () => {
    const { BLUEPRINTS } = await import("@/lib/ek/blueprints");
    for (const t of ["region", "settlement", "kingdom", "landmark", "character", "ruler", "artefact", "event"]) expect(BLUEPRINTS[t]?.fields.length).toBeGreaterThan(4);
  });
});
