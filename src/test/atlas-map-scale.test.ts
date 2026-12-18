import { describe, it, expect } from "vitest";
import type { Feature, LoreEntry } from "@/lib/ek/api";
import { editedPinProperties, mapArtworkFacts } from "@/lib/ek/atlas-pin-fields";
import {
  cropSpanKm,
  kmPerPixel,
  mapDetailLevel,
  mapScalePrompt,
  orbitalTerrainPrompt,
  settlementFootprint,
} from "@/lib/ek/atlas-map-scale";
import {
  clippedDetailFeatures,
  detailContext,
  detailContextPrompt,
  detailContextSchema,
} from "@/lib/ek/atlas-detail-context";
import { builtinStyle, rulesToPrompt } from "@/lib/ek/map-styles";
import { plannedWorldArtworkPrompt } from "@/lib/ek/world-artwork-prompt";
import type {WorldPlan} from "@/lib/ek/world-plan";

const geo = {
  setting: "inland",
  elevationM: null,
  latitude: null,
  meanTemperatureC: null,
  coastKm: null,
  riverKm: null,
  lakeKm: null,
} as const;
const town = {
  id: "city",
  name: "Slate Falls",
  type: "settlement",
  properties: [{ key: "Population", value: "10,000" }],
  is_secret: false,
} as unknown as LoreEntry;
const placement = {
  id: "mark",
  lore_entry_id: town.id,
  kind: "marker",
  geometry: [[0.42, 0.38]],
  is_secret: false,
} as Feature;
const size = (key: string, value: string) => ({ key, value });
describe("Map scale from saved lore", () => {
  it("prefers physical measurements over density, population or tier", () => {
    const props = [
      size("Settlement tier", "metropolis"),
      size("Population", "2.5k"),
      size("Population density", "100 people/km²"),
      size("Area (km²)", "9"),
      size("Settlement width (km)", "1.2"),
    ];
    expect(settlementFootprint(props, 60, 1000)).toMatchObject({
      diameterKm: 1.2,
      pixels: 20,
      fraction: 0.02,
    });
    expect(settlementFootprint(props.slice(0, 4))?.diameterKm).toBeCloseTo(
      2 * Math.sqrt(9 / Math.PI),
      2,
    );
    expect(settlementFootprint(props.slice(0, 3))?.diameterKm).toBeCloseTo(
      2 * Math.sqrt(25 / Math.PI),
      2,
    );
    expect(settlementFootprint(props.slice(0, 2))?.diameterKm).toBeCloseTo(
      2 * Math.sqrt(1 / Math.PI),
      2,
    );
    expect(settlementFootprint(props.slice(0, 1))?.source).toBe("settlement tier");
    expect(settlementFootprint([])).toBeNull();
  });
  it("never directs a population-only or named subject to appear without a marker", () => {
    for (const placements of [
      [],
      [{ ...placement, is_secret: true }],
      [{ ...placement, kind: "area" } as Feature],
    ]) {
      const { context } = detailContext(
        placements,
        [town],
        town,
        geo,
        false,
        "settlement",
        5,
        1024,
      );
      expect(context.focus?.artwork).toBe(false);
      const prompt = detailContextPrompt(context, 1024);
      expect(prompt).toContain("No eligible settlement placements");
      expect(prompt).not.toContain(town.name);
    }
  });
  it("keeps subpixel settlements as pins on a continent and registers the same lore in a smaller crop", () => {
    const wide = detailContext(
      [placement],
      [town],
      undefined,
      geo,
      false,
      "continent",
      12000,
      1024,
    ).context;
    expect(wide.anchors[0].artwork).toBe(false);
    expect(detailContextPrompt(wide, 1024)).not.toMatch(
      /Slate Falls|clusters of buildings|streets and approaches/,
    );
    const close = detailContext(
      clippedDetailFeatures([placement], [0.1, 0, 0.4, 0, 0.1, 0.3]),
      [town],
      town,
      geo,
      false,
      "settlement",
      5,
      1024,
    );
    const parsed = detailContextSchema.parse(close.context);
    expect(parsed.anchors[0]).toMatchObject({ artwork: true, placementId: placement.id });
    expect(detailContextPrompt(parsed, 1024)).toContain("20% across, 80% down");
    expect(detailContextPrompt(parsed, 1024)).toContain("2.257 km across");
    expect(detailContextPrompt(parsed, 1024)).not.toContain("placementId");
    expect(mapDetailLevel("settlement", 12000)).toBe("wide");
  });
  it("uses the edited style and population ahead of unrelated fields without duplicating aliases", () => {
    const props = [
      ...Array.from({ length: 16 }, (_, i) => size("Historical fact " + i, "Earlier age")),
      size("Architecture", "Old towers"),
      size("Secret", "private"),
      size("Population", "8200"),
    ];
    const edited = editedPinProperties(props, "settlement", {
      "Architectural style": "Low slate roofs",
      Population: "20000",
    });
    expect(edited).toHaveLength(props.length);
    expect(edited.at(-3)).toEqual(size("Architecture", "Low slate roofs"));
    expect(edited.at(-2)).toEqual(size("Secret", "private"));
    expect(mapArtworkFacts("settlement", edited).slice(0, 2)).toEqual([
      size("Population", "20000"),
      size("Architecture", "Low slate roofs"),
    ]);
    const record = { ...town, properties: edited };
    const prompt = detailContextPrompt(
      detailContext([placement], [record], record, geo, false, "district", 8, 1600).context,
      1600,
    );
    expect(prompt).toContain("Low slate roofs");
    expect(prompt).not.toMatch(/Old towers|private/);
  });
  it("leaves satellites with full-frame ocean instead of a black matte", () => {
    const style = rulesToPrompt(builtinStyle("builtin:satellite")!.rules);
    expect(style).not.toContain("paper/background #000000");
    expect(style).toContain("Ocean fills all open water");
  });
});

describe("High-orbit world artwork scale",()=>{
  it("keeps world insets and continental waters at orbital scale, including in compact prompts", () => {
    for (const prompt of [
      mapScalePrompt("world", 4, 2048, true),
      mapScalePrompt("continent", 4000, 2048),
      orbitalTerrainPrompt("world", 40000, 2048, {compact:true}),
    ]) {
      expect(prompt).toMatch(/satellite.*only.*(?:environmental guidance|natural water tones)/i);
      expect(prompt).toContain("deep navy");
      expect(prompt).toContain("No surf");
      expect(prompt).toMatch(/clouds.*glints/);
      expect(prompt).not.toContain("wet sand");
    }
  });
  it("resolves breaking waves only where both the physical view and pixel sampling allow it", () => {
    for (const prompt of [
      mapScalePrompt("region", 150, 2048),
      mapScalePrompt("region", 40, 8192),
      mapScalePrompt("district", 10, 1999),
      mapScalePrompt("settlement", 3),
    ]) {
      expect(prompt).toContain("mapped river mouths");
      expect(prompt).toContain("No individual waves");
      expect(prompt).not.toContain("wet sand");
    }
    const beach = mapScalePrompt("region", 10, 2000);
    expect(beach).toContain("wet sand on mapped beaches");
    expect(beach).toContain("exposed shores only");
    expect(beach).toContain("Keep sheltered bays calm");
  });
  it("preserves the scale bar's physical span across display zoom and output resolution", () => {
    const span = 40030;
    const selected = cropSpanKm(span, 0.2);
    expect(selected).toBe(8006);
    expect(kmPerPixel(span, 2000)! * 400).toBeCloseTo(selected!);
    expect(kmPerPixel(span, 4000)! * 800).toBeCloseTo(selected!);
    expect(kmPerPixel(selected, 1024)).toBe(8006 / 1024);
    expect(orbitalTerrainPrompt("world", selected, 1024, { inset: true })).toContain(
      "Registered map width 8006 km. At the requested raster width, 7.818 km per pixel",
    );
    expect(mapScalePrompt("continent", selected, 2048)).toContain("3.909 km per pixel");
  });
  it("never presents a nominal inset width as measured", () => {
    const prompt = orbitalTerrainPrompt("world", cropSpanKm(40000, 0.25), 2000, {
      inset: true,
      approximate: true,
    });
    expect(prompt).toContain("Approximate map width 10000 km");
    expect(prompt).toContain("5 km per pixel");
    expect(prompt).not.toContain("Registered map width");
    expect(cropSpanKm(null, 0.25)).toBeNull();
    expect(cropSpanKm(40000, 1.1)).toBeNull();
    for (const invalid of [0, -1, NaN, Infinity]) {
      expect(cropSpanKm(40000, invalid)).toBeNull();
      expect(kmPerPixel(40000, invalid)).toBeNull();
      expect(kmPerPixel(invalid, 1024)).toBeNull();
    }
  });
 it("converts known world extent into ground sampling and keeps small features tiny",()=>{
  const prompt=mapScalePrompt("world",40000,4000);
  expect(prompt).toContain("whole planet at once");
  expect(prompt).toContain("10 km per pixel");
  expect(prompt).toContain("a 1 km feature spans 0.1 px");
  expect(prompt).toContain("100 km spans 10 px");
  expect(prompt).toContain("broad terrain zone, never one giant object");
  expect(prompt).toContain("many fine ridges");
  expect(prompt).toContain("No individual trees");
  expect(prompt).toContain("never a closer camera");
  expect(prompt).toContain("preserve registered coastlines and waterways");
  const double=mapScalePrompt("world",40000,8000);
  expect(double).toContain("Registered map width 40000 km");
  expect(double).toContain("5 km per pixel");
 });
 it("labels an uncalibrated world estimate and uses the supplied sampling for an inset",()=>{
  expect(orbitalTerrainPrompt("world",null,2048)).toContain("Approximate map width 40000 km");
  expect(orbitalTerrainPrompt("world",40000,4000,{inset:true})).toContain("inset for the distant whole-world view");
  expect(orbitalTerrainPrompt("world",40000,4000,{inset:true})).toContain("10 km per pixel");
 });
 it("lets deeper maps reveal local detail rather than imposing the whole-planet viewing scale",()=>{
  expect(mapScalePrompt("continent",4000,4000)).toContain("distant continental terrain");
  expect(mapScalePrompt("continent",4000,4000)).toContain("1 km per pixel");
  expect(mapScalePrompt("region",150,1500)).toContain("Regional view");
  expect(mapScalePrompt("region",150,1500)).not.toContain("ORBITAL SCALE");
  expect(mapScalePrompt("settlement",3,1500)).toContain("Local view");
  expect(mapScalePrompt("settlement",3,1500)).not.toContain("whole planet");
 });
 it("includes orbital scale in the planned-world image edit without relaxing the coastline",()=>{
  const plan={spanKm:24000,landmasses:[[[.2,.2],[.8,.2],[.8,.8],[.2,.8]]],rivers:[],lakes:[]} as WorldPlan;
  const prompt=plannedWorldArtworkPrompt({project:{name:"Annwn",description:null},rules:builtinStyle("builtin:satellite")!.rules,styleRef:"builtin:satellite",plan,brief:"Dramatic terrain",context:"",globeMap:true,pixels:4000});
  expect(prompt).toContain("6 km per pixel");
  expect(prompt).toContain("whole planet at once");
  expect(prompt).toContain("never one giant object");
  expect(prompt).toContain("Preserve the exact location, size and silhouette of every continent");
  expect(prompt).toContain("Dramatic terrain");
 });
});

describe("Vegetation uses physical raster sampling",()=>{
  it("corrects oversize palms in the 126 km state render and other coarse maps",()=>{
    for(const [km,px] of [[126,2048],[126,3072],[10,2048],[4000,4096]]){
      const prompt=mapScalePrompt("region",km,px);
      expect(prompt).toContain("fine mottled canopy coverage");
      expect(prompt).toContain("palm fronds");
      expect(prompt).toContain("same planted footprint");
      expect(prompt).toContain("Do not copy the size of reference icons");
    }
  });
  it("only resolves a typical crown when several pixels represent it",()=>{
    expect(mapScalePrompt("district",2,2048)).toContain("a 10 m crown occupies 10.24 pixels");
    expect(mapScalePrompt("district",2)).toContain("fine mottled canopy coverage");
  });
});
