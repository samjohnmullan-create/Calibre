// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { artworkSources, isWorldArtworkPath, referenceDirection, selectArtworkSources } from "@/lib/ek/artwork-reference";
import { generateArtwork, generateBanner, generateFigure, generateToken } from "@/lib/ek/ai/banner-gateway.server";
import { generateClothing } from "@/lib/ek/ai/clothing-gateway.server";
import { remapBackup } from "@/lib/ek/transfer";

afterEach(() => vi.unstubAllGlobals());
const image = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
const references = [{ path: "world/covers/imported.png", label: "Cover", image }, { path: "world/gallery/1.png", label: "Moon fox", image }];

describe("automatic same-entry image references", () => {
  it("uses both imported/generated canonical artwork and all gallery art without duplicate bytes", () => {
    const entry = { cover_path: "world/cover.png", properties: [{ key: "Figure image", value: "world/figure.webp" }, { key: "Banner image", value: "world/banner.webp" }, { key: "Token image", value: "world/token.webp" }, { key: "Clothing image", value: "world/clothes.webp" }, { key: "Habitat", value: "world/not-an-image" }] };
    expect(artworkSources(entry, [{ storage_path: "world/cover.png" }, { storage_path: "world/import.png" }]).map(s => s.path)).toEqual(["world/cover.png", "world/figure.webp", "world/clothes.webp", "world/banner.webp", "world/token.webp", "world/import.png"]);
    expect(artworkSources(entry, [{ storage_path: "world/cover.png" }, { storage_path: "world/import.png" }]).map(s => s.label)).toEqual(["Cover", "Figure", "Clothing", "Banner", "Token", "Gallery artwork"]);

  });
  it("rejects other worlds, external URLs and traversal", () => {
    expect(isWorldArtworkPath("world", "world/gallery/art.png")).toBe(true);
    for (const path of ["other/art.png", "https://example.com/art.png", "world/../secret.png", "world/\\secret.png", "world/a.png?x=1"]) expect(isWorldArtworkPath("world", path)).toBe(false);
  });
  it("does not invent references for an entry without images", () => {
    expect(artworkSources({ properties: null })).toEqual([]);
    expect(referenceDirection([])).toBe("");
  });
  it.each([
    ["cover", (r: typeof references) => generateArtwork("test-key", "Creature cover", "1536x1024", false, true, r), "1536x1024", "opaque", "high"],
    ["token", (r: typeof references) => generateToken("test-key", "Transparent map stamp", true, r), "1024x1024", "transparent", "medium"],
    ["banner", (r: typeof references) => generateBanner("test-key", "Swallowtail banner", true, r), "1024x1024", "opaque", "high"],
    ["figure", (r: typeof references) => generateFigure("test-key", "Neutral figure", true, r), "1024x1536", "transparent", "high"],
  ] as const)("%s sends every selected image in order while preserving its format", async (_name, generate, size, background, quality) => {
    const fetcher = vi.fn().mockResolvedValue(new Response("ok")); vi.stubGlobal("fetch", fetcher);
    await generate(references);
    const [url, init] = fetcher.mock.calls[0]; const form = init.body as FormData;
    expect(url).toBe("https://ai.gateway.lovable.dev/v1/images/edits");
    expect(form.getAll("image[]")).toHaveLength(2);
    expect(await (form.getAll("image[]")[0] as File).arrayBuffer()).toEqual(await image.arrayBuffer());
    expect(form.get("prompt")).toContain('Reference 1: "Cover"'); expect(form.get("prompt")).toContain('Reference 2: "Moon fox"');
    expect(form.get("size")).toBe(size); expect(form.get("background")).toBe(background); expect(form.get("quality")).toBe(quality);
    expect(form.get("stream")).toBe("true"); expect(form.get("partial_images")).toBe("1");
    expect(init.headers["Content-Type"]).toBeUndefined();
  });
  it("keeps ordinary generation when no existing art is attached", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("ok")); vi.stubGlobal("fetch", fetcher);
    await generateToken("test-key", "Token", true);
    expect(fetcher.mock.calls[0][0]).toBe("https://ai.gateway.lovable.dev/v1/images/generations");
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({ prompt: "Token", background: "transparent", quality: "medium" });
  });
  it("preserves reference inputs when making the buffered fallback request", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("ok")); vi.stubGlobal("fetch", fetcher);
    await generateToken("test-key", "Token", false, references);
    const form = fetcher.mock.calls[0][1].body as FormData;
    expect(form.getAll("image[]")).toHaveLength(2); expect(form.has("stream")).toBe(false); expect(form.has("partial_images")).toBe(false);
  });
  it("clothing sends only the original base figure to the transparent OpenRouter overlay model", async () => {
    const png=Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:png}]})));vi.stubGlobal("fetch",fetcher);
    await generateClothing("test-key",image,"Overlay aligned with base","1024x1536",undefined,"medium");
    expect(fetcher.mock.calls[0][0]).toBe("https://openrouter.ai/api/v1/images");
    const body=JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body).toMatchObject({model:"openai/gpt-image-2.6-flare",aspect_ratio:"2:3",background:"transparent",output_format:"png"});
    expect(body.input_references).toHaveLength(1);
    expect(body.input_references[0].image_url.url).toBe("data:image/png;base64,"+Buffer.from(await image.arrayBuffer()).toString("base64"));
    expect(body.prompt).toContain("preserve exact pose");
  });
  it("does not restore gallery references to unreadable source-world files in a new world", () => {
    const out = remapBackup({ schema: "forgeandink.project", schema_version: 2, lore_gallery_images: [{ id: "g", lore_entry_id: "e", project_id: "old", storage_path: "old/gallery/e/1.png" }] }, "new");
    expect(out.lore_gallery_images).toEqual([]);
  });
});

describe("manual portrait references", () => {
  const sources = [{path:"world/a.png",label:"Cover"},{path:"world/b.png",label:"Gallery"},{path:"world/c.png",label:"Figure"}];
  it("preserves selected primary and secondary order", () => expect(selectArtworkSources(sources, ["world/c.png","world/a.png"], 2)).toEqual([sources[2], sources[0]]));
  it("caps automatic selection before downloading", () => expect(selectArtworkSources(sources, undefined, 2)).toEqual(sources.slice(0,2)));
  it("rejects stale paths, other entries, empty, duplicated or oversized selection", () => {
    for (const paths of [[], ["world/other.png"], ["world/a.png","world/a.png"], ["world/a.png","world/b.png","world/c.png"]]) expect(() => selectArtworkSources(sources,paths,2)).toThrow();
  });
});
