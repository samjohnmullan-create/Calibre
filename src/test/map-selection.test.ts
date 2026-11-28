import { describe, expect, it } from "vitest";
import { hitTestAll } from "@/components/ek/atlas/features";
import type { Feature } from "@/lib/ek/api";

describe("map selection baseline", () => {
  it("prioritises a marker over its enclosing territory across zoom levels", () => {
    const marker = { id: "marker", kind: "marker", geometry: [[0.5, 0.5]] } as Feature;
    const territory = { id: "territory", kind: "area", geometry: [[0, 0], [1, 0], [1, 1], [0, 1]] } as Feature;
    for (const zoom of [0.5, 1, 3]) expect(hitTestAll([territory, marker], [0.5, 0.5], 1000, 600, zoom).map((f) => f.id)).toEqual(["marker", "territory"]);
  });
});