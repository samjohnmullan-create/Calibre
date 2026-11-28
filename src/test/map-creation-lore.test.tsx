import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MapRow } from "@/lib/ek/api";
import { usePlaceSuggestions, type MapDraftContext } from "@/components/ek/ai/PlaceSuggestions";
import type { Pt } from "@/lib/ek/geometry";
const { place, match, annotate } = vi.hoisted(() => ({ place: vi.fn(), match: vi.fn(), annotate: vi.fn() }));
vi.mock("@/lib/ek/ai/maps-ai.functions", () => ({ placeExistingLore: place, matchContinents: match, suggestPlaces: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/ek/ai/map-gen-client", () => ({ downscale: async () => "data:image/png;base64,test", annotateMap: annotate }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
const map = { id: "map", width: 1000, height: 1000 } as MapRow;
const grid = { cols: 13, rows: 13 };
const sq = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const west = { id: "west", geometry: sq(0.05, 0.1, 0.4), lore_entry_id: null as string | null, text: "", layer: "landmass" };
const east = { id: "east", geometry: sq(0.6, 0.3, 0.2), lore_entry_id: null as string | null, text: "", layer: "landmass" };
const veyrath = { id: "veyrath", name: "Veyrath", type: "continent", properties: [] };
const ostmere = { id: "ostmere", name: "Ostmere", type: "continent", properties: [] };
const graymarch = { id: "state", name: "Graymarch", type: "kingdom", properties: [] };
const context = (over: Partial<MapDraftContext> = {}): MapDraftContext => ({ areas: [west, east], entries: [veyrath, ostmere, graymarch], placed: new Set(), anchors: [], outline: vi.fn(), ...over });

describe("new-map existing lore drafts", () => {
  beforeEach(() => { place.mockReset(); match.mockReset(); annotate.mockReset(); annotate.mockResolvedValue("data:image/jpeg;base64,grid"); });

  it("asks Spark which landmass is which instead of pairing by size", async () => {
    // Lore's first continent is the SMALLER landmass: size order would have swapped them.
    match.mockResolvedValue({ ok: true, matches: [{ n: 1, continents: [{ entryId: "ostmere", x: 0.2, y: 0.3 }] }, { n: 2, continents: [{ entryId: "veyrath", x: 0.7, y: 0.4 }] }] });
    place.mockResolvedValue({ ok: true, places: [] });
    const { result } = renderHook(() => usePlaceSuggestions(map, "image", [], ["veyrath", "ostmere", "state"]));
    await act(async () => { await result.current.seedAll(context()); });
    expect(match).toHaveBeenCalledTimes(1);
    const sent = match.mock.calls[0]![0].data;
    expect(sent).toMatchObject({ mapId: "map", grid, wantNames: true, entryIds: ["veyrath", "ostmere"], marks: [{ n: 1, cells: "A2–F7" }, { n: 2, cells: "H4–K7" }] });
    // The image Spark reads carries the grid and the numbered landmass outlines.
    expect(annotate.mock.calls[0]![2]).toMatchObject({ grid, marks: [{ label: "L1", geometry: west.geometry }, { label: "L2", geometry: east.geometry }] });
    expect(result.current.drafts).toMatchObject([{ entryId: "ostmere", areaId: "west" }, { entryId: "veyrath", areaId: "east" }]);
  });

  it("includes a state boundary and each continent once, without saving anything", async () => {
    match.mockResolvedValue({ ok: true, matches: [{ n: 1, continents: [{ entryId: "veyrath", x: 0.2, y: 0.3 }] }] });
    const geometry = sq(0.1, 0.15, 0.2);
    place.mockResolvedValue({ ok: true, places: [{ entryId: "state", name: "Graymarch", type: "kingdom", x: 0.2, y: 0.25, geometry, summary: "Proposed boundary inside Veyrath" }] });
    const outline = vi.fn();
    const { result } = renderHook(() => usePlaceSuggestions(map, "image", [], ["veyrath", "state"]));
    await act(async () => { await result.current.seedAll(context({ areas: [west], entries: [veyrath, graymarch], outline })); });
    const sent = place.mock.calls[0]![0].data;
    expect(sent.entryIds).toEqual(["state"]);
    // The proposed continent guides Spark but is marked unconfirmed, so it cannot lock the state in.
    expect(sent.parents).toEqual([{ entryId: "veyrath", geometry: west.geometry, confirmed: false }]);
    expect(sent.land).toEqual([west.geometry]);
    expect(annotate.mock.calls[1]![2].tags).toMatchObject([{ text: "Veyrath", dashed: true }]);
    expect(result.current.drafts.map((d) => d.entryId)).toEqual(["veyrath", "state"]);
    expect(result.current.drafts[1]?.geometry).toEqual(geometry);
    expect(outline).not.toHaveBeenCalled();
    expect(west.lore_entry_id).toBeNull();
  });

  it("treats outlines already on the map as confirmed parents", async () => {
    place.mockResolvedValue({ ok: true, places: [] });
    const linked = { ...west, lore_entry_id: "veyrath" };
    const { result } = renderHook(() => usePlaceSuggestions(map, "image", [], ["state"]));
    await act(async () => { await result.current.placeLore(context({ areas: [linked], entries: [veyrath, graymarch], placed: new Set(["veyrath"]), anchors: [{ name: "Veyrath", type: "continent", cells: "A2–F6" }] })); });
    const sent = place.mock.calls[0]![0].data;
    expect(sent.parents).toEqual([{ entryId: "veyrath", geometry: west.geometry, confirmed: true }]);
    expect(sent.placed).toEqual([{ name: "Veyrath", type: "continent", cells: "A2–F6" }]);
    expect(match).not.toHaveBeenCalled();
  });

  it("keeps Spark's warning on a draft that contradicts its parent", async () => {
    match.mockResolvedValue({ ok: true, matches: [] });
    place.mockResolvedValue({ ok: true, places: [{ entryId: "state", name: "Graymarch", type: "kingdom", x: 0.9, y: 0.9, summary: "Proposed location only", warning: "Outside the proposed outline of Veyrath — review both before accepting." }] });
    const { result } = renderHook(() => usePlaceSuggestions(map, "image", [], ["state"]));
    await act(async () => { await result.current.seedAll(context({ areas: [west], entries: [graymarch] })); });
    expect(result.current.drafts[0]?.warning).toContain("Outside the proposed outline");
  });

  it("still offers the author's lore when the continent reading fails", async () => {
    match.mockResolvedValue({ ok: false, error: "Spark is resting" });
    place.mockResolvedValue({ ok: true, places: [{ entryId: "state", name: "Graymarch", type: "kingdom", x: 0.2, y: 0.2, summary: "Proposed location" }] });
    const { result } = renderHook(() => usePlaceSuggestions(map, "image", [], ["veyrath", "state"]));
    await act(async () => { await result.current.seedAll(context({ areas: [west], entries: [veyrath, graymarch] })); });
    expect(result.current.drafts.map((d) => d.entryId)).toEqual(["state"]);
    expect(place.mock.calls[0]![0].data.entryIds).toEqual(["veyrath", "state"]);
  });

  it("retains continent review drafts if the later placement request fails", async () => {
    match.mockResolvedValue({ ok: true, matches: [{ n: 1, continents: [{ entryId: "veyrath", x: 0.2, y: 0.3 }] }] });
    place.mockRejectedValue(new Error("Offline"));
    const { result } = renderHook(() => usePlaceSuggestions(map, "image", [], ["veyrath", "state"]));
    await act(async () => { await result.current.seedAll(context({ areas: [west], entries: [veyrath, graymarch] })); });
    expect(result.current.drafts).toMatchObject([{ entryId: "veyrath", areaId: "west" }]);
    expect(result.current.busy).toBe(false);
  });

  it("re-checks wrong links and proposes only the correction", async () => {
    const wrongWest = { ...west, lore_entry_id: "veyrath" }, wrongEast = { ...east, lore_entry_id: "ostmere" };
    match.mockResolvedValue({ ok: true, matches: [{ n: 1, continents: [{ entryId: "ostmere", x: 0.2, y: 0.3 }] }, { n: 2, continents: [{ entryId: "veyrath", x: 0.7, y: 0.4 }] }] });
    const { result } = renderHook(() => usePlaceSuggestions(map, "image", [], []));
    await act(async () => { await result.current.findContinents(context({ areas: [wrongWest, wrongEast], placed: new Set(["veyrath", "ostmere"]) }), true); });
    expect(match.mock.calls[0]![0].data).toMatchObject({ wantNames: false, entryIds: ["veyrath", "ostmere"] });
    expect(result.current.drafts).toMatchObject([{ entryId: "ostmere", areaId: "west", relink: true }, { entryId: "veyrath", areaId: "east", relink: true }]);
    expect(place).not.toHaveBeenCalled();
  });
});
