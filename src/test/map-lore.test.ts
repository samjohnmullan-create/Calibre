import { describe, expect, it } from "vitest";
import { mapIdentityFromLore } from "@/lib/ek/map-lore";

describe("map creation from existing lore", () => {
  it("reuses the chosen world identity rather than creating duplicate lore", () => {
    expect(mapIdentityFromLore({ id: "existing-world", name: "Asterra", summary: "Twin moons", realm_id: "realm", type: "world" })).toEqual({ loreId: "existing-world", name: "Asterra", description: "Twin moons", realmId: "realm", createLore: false, scale: "world" });
  });
});