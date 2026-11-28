import { describe, it, expect } from "vitest";
import { activeIn, containmentTree, familyLayout, forceLayout } from "@/lib/ek/graph";

describe("relationship graph", () => {
  it("filters by year", () => {
    expect(activeIn({ source_id: "a", target_id: "b", rel_type: "x", valid_from: 10, valid_to: 20 }, 25)).toBe(false);
    expect(activeIn({ source_id: "a", target_id: "b", rel_type: "x", valid_from: 10, valid_to: 20 }, 15)).toBe(true);
  });
  it("lays out every node inside the box", () => {
    const pos = forceLayout(["a", "b", "c"], [{ source_id: "a", target_id: "b", rel_type: "x" }], 400, 300);
    for (const p of Object.values(pos)) { expect(p.x).toBeGreaterThanOrEqual(30); expect(p.x).toBeLessThanOrEqual(370); }
  });
});

describe("family tree", () => {
  const edges = [
    { source_id: "king", target_id: "prince", rel_type: "parent_of" },
    { source_id: "king", target_id: "queen", rel_type: "married_to" },
    { source_id: "prince", target_id: "heir", rel_type: "parent_of" },
  ];
  it("places parents above children and spouses on the same row", () => {
    const { nodes } = familyLayout("prince", edges);
    const g = Object.fromEntries(nodes.map((n) => [n.id, n.generation]));
    expect(g).toEqual({ prince: 0, king: -1, queen: -1, heir: 1 });
  });
});

describe("containment tree", () => {
  it("nests places inside each other and breaks cycles", () => {
    const t = containmentTree(["city", "kingdom", "x", "y"], [
      { source_id: "city", target_id: "kingdom", rel_type: "located_within" },
      { source_id: "x", target_id: "y", rel_type: "located_within" }, { source_id: "y", target_id: "x", rel_type: "located_within" },
    ]);
    expect(t.find((n) => n.id === "kingdom")?.children.map((c) => c.id)).toEqual(["city"]);
    expect(t.find((n) => n.id === "city")).toBeUndefined();
    const all: string[] = []; const walk = (n: { id: string; children: any[] }) => { all.push(n.id); n.children.forEach(walk); }; t.forEach(walk);
    expect(all.sort()).toEqual(["city", "kingdom", "x", "y"]);
  });
});

import { familyLayout as _fl } from "@/lib/ek/graph";
describe("family siblings", () => {
  it("places explicit siblings in the same generation and links them", () => {
    const t = _fl("a", [{ source_id: "a", target_id: "b", rel_type: "sibling_of" } as never]);
    expect(t.nodes.find((n) => n.id === "b")?.generation).toBe(0);
    expect(t.siblings).toEqual([["a", "b"]]);
  });
});
