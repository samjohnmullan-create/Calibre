import { describe, it, expect } from "vitest";
import { fitTransform, applyAffine, activeInYear, invertAffine, type Affine } from "@/lib/ek/geometry";

describe("map calibration", () => {
  it("no coverage and no anchors stays uncalibrated", () => {
    expect(fitTransform({ anchors: [] }).status).toBe("uncalibrated");
  });
  it("coverage rect alone is approximate and maps corners", () => {
    const r = fitTransform({ anchors: [], coverage: { x0: 0.2, y0: 0.3, x1: 0.6, y1: 0.5 } });
    expect(r.status).toBe("approximate");
    expect(applyAffine(r.matrix!, [1, 1])).toEqual([0.6, 0.5]);
  });
  it("a single landmark never claims exact calibration", () => {
    const r = fitTransform({ anchors: [{ child: [0.5, 0.5], parent: [0.45, 0.42] }], coverage: { x0: 0.2, y0: 0.3, x1: 0.6, y1: 0.5 } });
    expect(r.status).toBe("approximate");
    const q = applyAffine(r.matrix!, [0.5, 0.5]);
    expect(q[0]).toBeCloseTo(0.45); expect(q[1]).toBeCloseTo(0.42);
  });
  it("a single landmark without coverage is uncalibrated", () => {
    expect(fitTransform({ anchors: [{ child: [0.5, 0.5], parent: [0.4, 0.4] }] }).status).toBe("uncalibrated");
  });
  it("two landmarks are matched exactly but remain approximate", () => {
    const r = fitTransform({ anchors: [{ child: [0, 0], parent: [0.1, 0.1] }, { child: [1, 1], parent: [0.3, 0.3] }], childSize: { w: 100, h: 100 }, parentSize: { w: 100, h: 100 } });
    expect(r.status).toBe("approximate");
    const q = applyAffine(r.matrix!, [1, 1]);
    expect(q[0]).toBeCloseTo(0.3); expect(q[1]).toBeCloseTo(0.3);
  });
  it("three consistent landmarks are calibrated", () => {
    const truth: Affine = [0.25, 0, 0.4, 0, 0.2, 0.3];
    const anchors = ([[0, 0], [1, 0], [0.3, 0.9]] as [number, number][]).map((c) => ({ child: c, parent: applyAffine(truth, c) }));
    const r = fitTransform({ anchors });
    expect(r.status).toBe("calibrated");
    expect(r.error!).toBeLessThan(1e-9);
  });
  it("inconsistent landmarks are only approximate", () => {
    const r = fitTransform({ anchors: [
      { child: [0, 0], parent: [0.1, 0.1] }, { child: [1, 0], parent: [0.5, 0.1] },
      { child: [0, 1], parent: [0.1, 0.5] }, { child: [1, 1], parent: [0.2, 0.2] },
    ] });
    expect(r.status).toBe("approximate");
  });
  it("inverse round-trips", () => {
    const m: Affine = [0.3, 0.05, 0.2, -0.02, 0.4, 0.1];
    const inv = invertAffine(m)!;
    const p = applyAffine(inv, applyAffine(m, [0.7, 0.2]));
    expect(p[0]).toBeCloseTo(0.7); expect(p[1]).toBeCloseTo(0.2);
  });
});

describe("era filter", () => {
  it("open-ended features are always visible", () => expect(activeInYear(500, null, null)).toBe(true));
  it("hides features before their start", () => expect(activeInYear(99, 100, null)).toBe(false));
  it("hides features after their end", () => expect(activeInYear(301, 100, 300)).toBe(false));
  it("shows features inside the range", () => expect(activeInYear(300, 100, 300)).toBe(true));
  it("no year selected shows everything", () => expect(activeInYear(null, 100, 200)).toBe(true));
});

import { toChildCoords, rectToAspect, rectToAffine } from "@/lib/ek/geometry";
describe("region carry-over coordinates", () => {
  it("maps a parent point inside the region into child coords", () => {
    const m = rectToAffine({ x0: 0.2, y0: 0.4, x1: 0.6, y1: 0.8 });
    const [p] = toChildCoords(m, [[0.4, 0.6]])!;
    expect(p[0]).toBeCloseTo(0.5); expect(p[1]).toBeCloseTo(0.5);
  });
  it("region corners become child corners", () => {
    const m = rectToAffine({ x0: 0.1, y0: 0.1, x1: 0.3, y1: 0.5 });
    const [a, b] = toChildCoords(m, [[0.1, 0.1], [0.3, 0.5]])!;
    expect(a[0]).toBeCloseTo(0); expect(b[0]).toBeCloseTo(1); expect(b[1]).toBeCloseTo(1);
  });
  it("rectToAspect produces the requested pixel aspect inside the image", () => {
    const r = rectToAspect({ x0: 0.4, y0: 0.4, x1: 0.5, y1: 0.6 }, 1.5, 2000, 1000);
    expect(((r.x1 - r.x0) * 2000) / ((r.y1 - r.y0) * 1000)).toBeCloseTo(1.5);
    expect(r.x0).toBeGreaterThanOrEqual(0); expect(r.y1).toBeLessThanOrEqual(1);
  });
});

import { projectIntoChild } from "@/lib/ek/geometry";
describe("projectIntoChild", () => {
  const m = [0.5, 0, 0.25, 0, 0.5, 0.25] as [number, number, number, number, number, number]; // child covers parent 0.25..0.75
  it("maps a parent point into child coords", () => {
    const r = projectIntoChild(m, [{ kind: "marker", geometry: [[0.5, 0.5]] }]);
    expect(r[0].childGeom[0][0]).toBeCloseTo(0.5);
  });
  it("drops things outside the child", () => expect(projectIntoChild(m, [{ kind: "marker", geometry: [[0.9, 0.9]] }])).toHaveLength(0));
  it("drops areas that swallow the whole child", () => expect(projectIntoChild(m, [{ kind: "area", geometry: [[0, 0], [1, 0], [1, 1], [0, 1]] }])).toHaveLength(0));
});
