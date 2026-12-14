// @vitest-environment node
import {describe, it, expect} from "vitest";
import {atlasBuilderProgress, builderStageForInspector} from "@/lib/ek/atlas-builder-stages";
import {guidedDraftSchema, guidedRequestSchema, type GuidedDraft} from "@/lib/ek/atlas-guided-draft";
import {makeWorldPlan} from "@/lib/ek/world-plan";

const uid = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const request = guidedRequestSchema.parse({
  projectId: uid(1), size: "2048x1024", styleRef: "builtin:painted", label: "New world",
  brief: "Original world", context: "", regionDensity: "moderate", north: 90, south: -90,
  spanKm: 40000, continentCount: 1, focusEntryId: null, requestedBiomes: [],
  coastlineDetail: "exact", landBalance: "balanced", islandDensity: "sparse", reliefDetail: "natural",
  approvedCoastlines: {version: 1, proceduralSeed: 42, poles: {north: "ocean", south: "ocean"}, rings: [[
    [.12, .2], [.82, .2], [.82, .7], [.12, .7],
  ]]},
});
const physical = {
  ...makeWorldPlan({lowlandM: 90, peaks: [], ridges: [], plateaus: [], rivers: [], lakes: [], biomes: [], notes: ""}, {north: 90, south: -90}, 40000),
  landmasses: request.approvedCoastlines.rings, polarSettings: request.approvedCoastlines.poles,
  coastlineSource: "procedural" as const, coastlineSeed: 42,
};
const layers = ["elevation", "hydrology", "climate", "biomes"] as const;
const draft = (changes: Partial<GuidedDraft> = {}) => guidedDraftSchema.parse({
  version: 1, request, coastlineLocked: false, physical: null, approved: [], planning: null, error: null, ...changes,
});
const terrain = (changes: Partial<GuidedDraft> = {}) => draft({
  coastlineLocked: true, regionStage: "skipped", physical, generated: [...layers], approved: [...layers], ...changes,
});
const named = () => terrain({
  request: {...request, focusEntryId: uid(2)},
  namedGeography: {worldEntryId: uid(2), realmId: uid(3), assignments: [{entryId: uid(4), anchor: 0}], continentsApproved: true, areas: [], issues: [], approved: true},
});

describe("Atlas builder navigation", () => {
  it("opens only pages supported by saved approvals, without mutating the draft", () => {
    const start = draft(), snapshot = JSON.stringify(start);
    expect(atlasBuilderProgress(start).current).toBe("coastlines");
    expect(atlasBuilderProgress(start).stages.filter(s => s.available).map(s => s.id)).toEqual(["coastlines"]);
    expect(JSON.stringify(start)).toBe(snapshot);
    const coast = draft({coastlineLocked: true, regionStage: "open"});
    expect(atlasBuilderProgress(coast).current).toBe("geography");
    expect(atlasBuilderProgress(coast).stages.find(s => s.id === "terrain")).toMatchObject({available: false, lockedReason: expect.any(String)});
    expect(atlasBuilderProgress(terrain({approved: ["elevation", "hydrology"]})).current).toBe("terrain");
  });

  it("requires anonymous natural regions when the existing rendering gate requires them", () => {
    expect(atlasBuilderProgress(terrain())).toMatchObject({current: "places", regionsRequired: true, geographyReady: false});
    const approved = terrain({regions: [{label: "Mainland", note: "Reviewed", geometry: request.approvedCoastlines.rings[0]}], regionsApproved: true});
    expect(atlasBuilderProgress(approved)).toMatchObject({current: "artwork", regionsRequired: false, geographyReady: true});
    expect(atlasBuilderProgress(approved).stages.every(s => s.available)).toBe(true);
  });

  it("keeps unused optional detail tools optional for named worlds and legacy drafts", () => {
    const namedWorld = atlasBuilderProgress(named());
    expect(namedWorld.current).toBe("artwork");
    expect(namedWorld.stages.find(s => s.id === "places")).toMatchObject({available: true, optional: true});
    expect(atlasBuilderProgress(terrain({generated: undefined})).current).toBe("artwork");
    expect(atlasBuilderProgress(terrain({request: {...request, regionDensity: "off"}})).current).toBe("artwork");
  });

  it("returns started unfinished water, site and route reviews to Places", () => {
    const world = named();
    const pending = guidedDraftSchema.parse({...world,
      namedWater: {realmId: uid(3), items: [], approved: false},
      namedSites: {realmId: uid(3), items: [], approved: false},
      namedRoutes: {realmId: uid(3), items: [], approved: false},
    });
    expect(atlasBuilderProgress(pending)).toMatchObject({current: "places", regionsRequired: false, pendingReviews: [
      {stage: "water", label: "Named water"}, {stage: "sites", label: "Named places"}, {stage: "routes", label: "Named routes"},
    ]});
    const ready = guidedDraftSchema.parse({...pending,
      namedWater: {...pending.namedWater, approved: true},
      namedSites: {...pending.namedSites, approved: true},
      namedRoutes: {...pending.namedRoutes, approved: true},
    });
    expect(atlasBuilderProgress(ready)).toMatchObject({current: "artwork", pendingReviews: []});
  });

  it("keeps final-artwork planning on Artwork and reopens only the required earlier page", () => {
    const world = named();
    expect(atlasBuilderProgress(guidedDraftSchema.parse({...world, planning: {id: uid(5), startedAt: 100, stage: "finalArtwork"}})).current).toBe("artwork");
    expect(atlasBuilderProgress(terrain({approved: ["elevation"]})).current).toBe("terrain");
    expect(atlasBuilderProgress(draft()).current).toBe("coastlines");
  });

  it("maps inspector jumps to the page that contains their review", () => {
    expect(builderStageForInspector("geography")).toBe("geography");
    expect(builderStageForInspector("terrain")).toBe("terrain");
    for (const stage of ["water", "sites", "routes", "bindings", "living"]) expect(builderStageForInspector(stage)).toBe("places");
    expect(builderStageForInspector("lore")).toBeNull();
  });
});
