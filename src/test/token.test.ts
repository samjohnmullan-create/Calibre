import { describe, expect, it } from "vitest";
import { enclosingAreas, placementVerb, tokenPath, tokenPrompt, tokenProperties } from "@/lib/ek/token";
import { BUILTIN_STYLES } from "@/lib/ek/map-styles";

const rules = BUILTIN_STYLES[0]!.rules;

describe("lore tokens", () => {
  it("stores the token path in lore properties and removes it cleanly", () => {
    const withToken = tokenProperties([{ key: "Habitat", value: "Hills" }], "p/tokens/e/1.webp", "builtin:parchment");
    expect(tokenPath(withToken)).toBe("p/tokens/e/1.webp");
    expect(tokenProperties(withToken)).toEqual([{ key: "Habitat", value: "Hills" }]);
  });
  it("names the smallest enclosing area where a stamp is placed", () => {
    const big = { kind: "area", geometry: [[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][], name: "Kingdom" };
    const small = { kind: "area", geometry: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]] as [number, number][], name: "Vale" };
    expect(enclosingAreas([0.5, 0.5], [big, small]).map((a) => a.name)).toEqual(["Vale", "Kingdom"]);
    expect(enclosingAreas([0.1, 0.1], [big, small]).map((a) => a.name)).toEqual(["Kingdom"]);
  });
  it("says flora is grown and fauna is found", () => {
    expect(placementVerb("flora")).toBe("Grown in");
    expect(placementVerb("fauna")).toBe("Found in");
  });
  it("feeds visual traits into the token prompt but not behaviour-only facts", () => {
    const entry = { name: "Moon fox", type: "fauna", summary: "A shy fox", properties: [
      { key: "Size", value: "Small" }, { key: "Covering", value: "Fur" }, { key: "Biology", value: "Bioluminescent" },
      { key: "Temperament", value: "Skittish" }, { key: "Habitat", value: "Forest" }, { key: "Token image", value: "p/t.webp" },
    ] };
    const prompt = tokenPrompt(entry, rules, "");
    expect(prompt).toContain('"Size":"Small"');
    expect(prompt).toContain('"Covering":"Fur"');
    expect(prompt).toContain('"Biology":"Bioluminescent"');
    expect(prompt).not.toContain("Skittish");
    expect(prompt).not.toContain("p/t.webp");
  });
  it("omits the traits line when no visual traits are set", () => {
    expect(tokenPrompt({ name: "Deer", type: "fauna", summary: null, properties: [] }, rules, "")).not.toContain("Appearance traits");
  });
});

it("generates general-purpose reusable token artwork without forcing a map setting",()=>{const p=tokenPrompt({name:"Archivist",type:"character",summary:null},rules,"");expect(p).toContain("website entry icon");expect(p).toContain("head-and-shoulders portrait");expect(p).not.toContain("same cartographer");expect(p).toContain("fully transparent background");});
