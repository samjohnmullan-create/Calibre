import { describe, it, expect } from "vitest";
import { projectIntoParent, rectToAffine } from "@/lib/ek/geometry";

describe("projectIntoParent", () => {
  const tf = rectToAffine({ x0: 0.5, y0: 0.5, x1: 1, y1: 1 }); // child covers parent's bottom-right quarter
  it("places a town in the child's centre at the parent's matching spot", () => {
    const [t] = projectIntoParent(tf, [{ kind: "marker", geometry: [[0.5, 0.5]] }]);
    expect(t.parentPt[0]).toBeCloseTo(0.75); expect(t.parentPt[1]).toBeCloseTo(0.75);
  });
  it("scales a child-wide area down to the quarter it covers on the parent", () => {
    const [a] = projectIntoParent(tf, [{ kind: "area", geometry: [[0, 0], [1, 0], [1, 1]] }]);
    expect(a.parentGeom[1][0]).toBeCloseTo(1); expect(a.parentGeom[0][0]).toBeCloseTo(0.5);
  });
  it("drops routes too small to see at the parent's scale but keeps towns", () => {
    const out = projectIntoParent(tf, [{ kind: "line", geometry: [[0.5, 0.5], [0.501, 0.501]] }, { kind: "marker", geometry: [[0.5, 0.5]] }]);
    expect(out.map((x) => x.kind)).toEqual(["marker"]);
  });
});
