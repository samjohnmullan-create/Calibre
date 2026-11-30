import { describe, expect, it } from "vitest";
import { FIGURE_KEY } from "@/lib/ek/culture";
import { outfitPath, saveOutfit, savedOutfits, rememberOutfit, forgetOutfit } from "@/lib/ek/clothing";
import { mergeWardrobe, saveWardrobe, wardrobeOf } from "@/lib/ek/wardrobe";

describe("separate clothing layer", () => {
  const properties = [{ key: FIGURE_KEY, value: "world/figures/base.webp" }, { key: "Skin tone", value: "Blue" }];
  it("saving clothing preserves the original figure and skin details", () => {
    const saved = saveOutfit(properties, "world/clothing/outfit.webp", "world/figures/base.webp", "Ritual robes");
    expect(saved.find(p => p.key === FIGURE_KEY)?.value).toBe("world/figures/base.webp");
    expect(saved.find(p => p.key === "Skin tone")?.value).toBe("Blue");
    expect(outfitPath(saved)).toBe("world/clothing/outfit.webp");
  });
  it("clothing for an old figure is never displayed on a replacement", () => {
    const saved = saveOutfit(properties, "world/clothing/outfit.webp", "world/figures/base.webp", "");
    expect(outfitPath(saved.map(p => p.key === FIGURE_KEY ? { ...p, value: "world/figures/new.webp" } : p))).toBeNull();
  });
  it("a draft cannot be saved against a different base figure", () => {
    expect(() => saveOutfit(properties, "world/clothing/outfit.webp", "world/figures/other.webp", "")).toThrow("The base figure changed");
  });
  it("keeps a race's torso and legs designs in its own canonical properties", () => {
    const saved = saveWardrobe(properties, { slots: { torso: "Embroidered wool tunic", legs: "Green trousers", fingers: "None" }, occasion: "Everyday", material: "Culture-led", brief: "Mountain clan" });
    expect(wardrobeOf(saved).slots).toEqual({ torso: "Embroidered wool tunic", legs: "Green trousers", fingers: "None" });
    expect(saved.find(p => p.key === FIGURE_KEY)?.value).toBe("world/figures/base.webp");
    expect(wardrobeOf([]).slots).toEqual({});
  });
  it("Spark fills empty slots without changing authored garments or None", () => {
    const merged = mergeWardrobe({ slots: { legs: "Green trousers", fingers: "None" }, occasion: "Everyday", material: "Culture-led", brief: "" }, { legs: "Red skirt", fingers: "Gold rings", feet: "Leather boots" });
    expect(merged.slots).toEqual({ legs: "Green trousers", fingers: "None", feet: "Leather boots" });
  });
});
it("remembers multiple named outfits without changing canonical figure",()=>{const design={slots:{},occasion:"Everyday",material:"Culture-led",brief:""};const p=[{key:FIGURE_KEY,value:"base"}];const a=rememberOutfit(p,{name:"Travel",path:"a",source:"base",design});const b=rememberOutfit(a,{name:"Court",path:"b",source:"base",design});expect(savedOutfits(b).map(x=>x.name)).toEqual(["Travel","Court"]);expect(savedOutfits(forgetOutfit(b,"a")).map(x=>x.path)).toEqual(["b"]);expect(b[0]).toEqual(p[0]);});
