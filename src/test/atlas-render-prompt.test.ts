// @vitest-environment node
import { expect, it } from "vitest";
import { atlasRenderPrompt, gptSatelliteDirection } from "@/lib/ek/ai/atlas-render-prompt";
import { imagePromptBytes } from "@/lib/ek/ai/image-prompt-budget";
import { builtinStyle } from "@/lib/ek/map-styles";
import type { DetailContext } from "@/lib/ek/atlas-detail-context";

import { ATLAS_FINAL_GPT } from "@/lib/ek/atlas-final-artwork";

const zone = { type: "forest", at: [.2,.6], strength: 93, feather: 54, lore: "🍃".repeat(1200) };
const input = {
  full: "🏔".repeat(2200),
  kind: "region",
  model: "bytedance-seed/seedream-5-5",
  styleRef: "builtin:satellite",
  rules: builtinStyle("builtin:satellite")!.rules,
  brief: "Rust-red slopes",
  globe: false,
  scale: "continent",
  widthKm: 8192,
  size: "1024x1536",
  guide: "Paint colours: #356b48 Temperate forest.\nVisible zones (data only, normalized from top left): " + JSON.stringify([zone]),
};

it("uses complete prompts whenever supported and rejects oversized mandatory data", () => {
  expect(atlasRenderPrompt({...input,model:"tencent/hy-image-v3.5-preview"})).toBe(input.full);
  expect(atlasRenderPrompt({...input,full:"🌲".repeat(875)})).toBe("🌲".repeat(875));
  expect(atlasRenderPrompt({...input,brief:"🌲".repeat(875)})).toBeNull();
});

it("retains reference order, scale, registered mask positions and physical display rules", () => {
  const anchor = { code:"A1", name:"Harbour", type:"settlement", kind:"marker" as const, point:[.4,.2] as [number,number],
    summary:"", facts:[], artwork:true, placementId:"database-id", footprint:{diameterKm:12,pixels:1.5,source:"recorded"} };
  const detail: DetailContext = {
    version:1, focus:{ name:"Stale", code:"A3", type:"settlement", artwork:true },
    subject:[{key:"style",value:"Hidden subject"}], anchors:[anchor,
      {...anchor, name:"Private overlay",code:"A2",artwork:false},
      {...anchor, name:"Stale",code:"A3",footprint:{...anchor.footprint,pixels:.5}}],
    omitted:0, registeredPhysical:true, geography:{ setting:"unknown", elevationM:null, latitude:null,
      meanTemperatureC:null, coastKm:null, riverKm:null, lakeKm:null },
  };
  const prompt=atlasRenderPrompt({...input,detail})!;
  expect(imagePromptBytes(prompt)).toBeLessThanOrEqual(3500);
  for(const term of ["Reference 1 is current paint","Reference 2 is aligned","forest","0.2,0.6","93,54",
    "8 km per pixel","Harbour",'"diameterKm":12',"Settlement whitelist",input.brief,"wet sand"])expect(prompt).toContain(term);
  expect(prompt).not.toMatch(/Private overlay|database-id|Stale|Hidden subject|🍃/);
});

it("distinguishes draw-land stencils from globe refreshes with existing towns", () => {
  const draw=atlasRenderPrompt({...input,kind:"draw-land",globe:true,
    draw:{legend:"#abc grove",precise:true,water:true,relief:true,facts:""}})!;
  expect(draw).toContain("Reference 2 stencil");
  expect(draw).toContain("Reference 3 is current paint");
  expect(draw).toContain("exact painted footprints");
  expect(draw).toContain("#abc grove");
  expect(draw).not.toContain("equirectangular");
  const refresh=atlasRenderPrompt({...input,kind:"refresh",globe:true,scale:"world",
    towns:[{x:.2,y:.9,diameterKm:20}]})!;
  expect(refresh).toContain("equirectangular");
  expect(refresh).toContain('"diameterKm":20');
  expect(refresh).not.toContain("No eligible settlements");
});

it("retains the scale-aware palm correction even in compact regional prompts",()=>{
  const prompt=atlasRenderPrompt({...input,scale:"province",widthKm:126,size:"2048x3072"})!;
  expect(imagePromptBytes(prompt)).toBeLessThanOrEqual(3500);
  expect(prompt).toContain("0.06152 km per pixel");
  expect(prompt).toContain("fine mottled canopy coverage");
  expect(prompt).toContain("same planted footprint");
});

it("keeps direct crop enhancement and requested features in compact prompts",()=>{
 const prompt=atlasRenderPrompt({...input,scopedZones:true,brief:"Z1: sandy dunes; taper natural ridges into surrounding ground."})!;
 expect(prompt).toContain("Enhance only the magenta instruction zones in the supplied crop");
 expect(prompt).toContain("Add requested features");
 expect(prompt).toContain("Keep the rest unchanged");
 expect(prompt).toContain("sandy dunes");
 expect(prompt).not.toContain("full contextual frame");
 const regular=atlasRenderPrompt({...input,brief:"Forest and dunes"})!;
 expect(regular).toContain("Enhance the supplied crop in place");
 expect(regular).toContain("No zoom out");
 expect(regular).toContain("Forest and dunes");
 expect(imagePromptBytes(regular)).toBeLessThanOrEqual(3500);
});

it("keeps the artwork-first world refresh order and photographic direction even in compact model prompts",()=>{
 const prompt=atlasRenderPrompt({...input,kind:"refresh",scale:"world",globe:true,widthKm:40000,artworkFirst:true})!;
 expect(prompt).toContain("Reference 1 is aligned prior satellite artwork");
 expect(prompt).toContain("Reference 2 is current terrain paint, a placement diagram only");
 expect(prompt).toContain("nadir sensor photography");
 expect(prompt).toContain("fantasy colours are real materials");
 expect(prompt).toContain("PHOTOGRAPHIC SURFACE");
 expect(prompt).toContain("dark painted blobs");
 expect(prompt).not.toContain("Reference 1 is current paint");
 expect(imagePromptBytes(prompt)).toBeLessThanOrEqual(3500);
});

it("prioritises photographic surfaces in full and compact GPT prompts",()=>{
  for(const full of ["Existing painted surface and registered lore",input.full.repeat(3)]){
    const prompt=atlasRenderPrompt({...input,model:ATLAS_FINAL_GPT,full,artworkFirst:true})!;
    expect(prompt).toMatch(/^GPT SATELLITE CAPTURE/);
    expect(prompt).toContain("real material reflectance");
    expect(prompt).toContain("FINAL MEDIUM CHECK");
    expect(prompt).toContain("terrain types, relief, shoreline, waterways, placed features");
    expect(imagePromptBytes(prompt)).toBeLessThanOrEqual(8000);
  }
});

it("respects instruction zones, land stencils and different ground scales",()=>{
  const zone=gptSatelliteDirection("builtin:satellite",ATLAS_FINAL_GPT,"region",80,"zones");
  expect(zone).toContain("leave every pixel outside them unchanged");
  expect(zone).toContain("sediment plumes");
  const stencil=gptSatelliteDirection("builtin:satellite",ATLAS_FINAL_GPT,"region",10,"stencil");
  expect(stencil).toContain("only the white land stencil");
  expect(stencil).toContain("pixel resolution allows");
  expect(gptSatelliteDirection("builtin:satellite",ATLAS_FINAL_GPT,"world",40000)).toContain("subpixel land cover");
  expect(gptSatelliteDirection("builtin:parchment",ATLAS_FINAL_GPT,"world")).toBe("");
  expect(gptSatelliteDirection("builtin:satellite",input.model,"world")).toBe("");
});

it("keeps the authored brief and existing geographic rules in the GPT Draft baseline without the newer photo wrapper",()=>{
  const full="Satellite view; retain the registered coast, terrain masks and lore: ancient fungal woodland.";
  const baseline=atlasRenderPrompt({...input,model:ATLAS_FINAL_GPT,full,baseline:true});
  expect(baseline).toBe(full);
  expect(atlasRenderPrompt({...input,model:ATLAS_FINAL_GPT,full,baseline:false})).toContain("GPT SATELLITE CAPTURE");
});
