import { describe, expect, it } from "vitest";
import { routeStroke } from "@/lib/ek/routes";

describe("route strokes", () => {
  it("busy traffic widens a road by 1.4x", () => expect(routeStroke({ route: "road", traffic: "busy" }, "#000").width).toBeCloseTo(3.5));
  it("major artery widens a highway by 1.9x", () => expect(routeStroke({ route: "highway", traffic: "major" }, "#000").width).toBeCloseTo(7.6));
  it("shipping lanes are dashed with no casing", () => { const s = routeStroke({ route: "shipping" }, "#000"); expect(s.dash).toBe("10 7"); expect(s.casing).toBe(false); });
  it("an explicit colour overrides the type colour", () => expect(routeStroke({ route: "road", color: "#123456" }, "#000").color).toBe("#123456"));
  it("untyped lines keep the layer colour", () => expect(routeStroke({}, "#abcdef").color).toBe("#abcdef"));
});

import { routeStops as stopsAlong } from "@/lib/ek/routes";
describe("routeStops", () => {
  it("orders towns on the road and ignores ones far away", () => {
    const line: [number, number][] = [[0, 0.5], [1, 0.5]];
    const m = (id: string, x: number, y: number) => ({ id, geometry: [[x, y]] as [number, number][] });
    const r = stopsAlong(line, [m("b", 0.8, 0.5), m("a", 0.1, 0.505), m("far", 0.5, 0.9)]);
    expect(r.map((s) => s.f.id)).toEqual(["a", "b"]);
    expect(r[1].along - r[0].along).toBeCloseTo(0.7, 2);
  });
});
