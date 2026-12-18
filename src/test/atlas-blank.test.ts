import { describe, expect, it, vi } from "vitest";
import { landMask } from "@/lib/ek/landmass";
import {
  blankAssetPath,
  blankDimensions,
  canDrawContinents,
  drawingWorlds,
  isBlankWorld,
  missingDrawingLayers,
  fillOceanDepth,
  paintDrawingOcean,
} from "@/lib/ek/atlas-blank";

describe("blank world drawing", () => {
  const world = {
    project_id: "p",
    id: "a",
    scale: "world",
    parent_map_id: null,
    image_path: "p/maps/a/blank-v1.webp",
  };
  it("only recognizes the original drawing surface for the correct root world", () => {
    expect(isBlankWorld(world)).toBe(true);
    expect(isBlankWorld({ ...world, image_path: blankAssetPath("p", "a", "image/png") })).toBe(
      true,
    );
    expect(isBlankWorld({ ...world, id: "b" })).toBe(false);
    expect(isBlankWorld({ ...world, parent_map_id: "b" })).toBe(false);
    expect(isBlankWorld({ ...world, image_path: "p/maps/a/v2.webp" })).toBe(false);
  });
  it("keeps the continent editor available on a rendered or imported 2:1 root world",()=>{
    expect(canDrawContinents({...world,...blankDimensions})).toBe(true);
    expect(canDrawContinents({...world,image_path:"p/maps/a/v1.webp",width:4096,height:2048})).toBe(true);
    expect(canDrawContinents({...world,image_path:"p/maps/a/v1.webp",width:2048,height:1024})).toBe(true);
    expect(canDrawContinents({...world,...blankDimensions,parent_map_id:"parent"})).toBe(false);
    expect(canDrawContinents({...world,width:1000,height:1000})).toBe(false);
  });
  it("does not bypass existing locked or hidden layers by creating duplicates", () => {
    const existing = [
      { category: "landmass", locked: true },
      { category: "settlements", visible: false },
    ];
    expect(missingDrawingLayers(existing)).toEqual(["political", "infrastructure", "natural"]);
  });
  it("links only canonical world identities from the chosen project", () => {
    const entry = {
      project_id: "p",
      id: "w",
      type: "world",
      name: "Annwn",
      is_secret: false,
      properties: [],
      realm_id: "r",
    };
    const realm = { id: "r", name: "World", project_id: "p" };
    const choices = drawingWorlds(
      "p",
      [
        entry,
        { ...entry, type: "continent" },
        { ...entry, project_id: "q" },
        { ...entry, is_secret: true },
        { ...entry, realm_id: "q" },
        { ...entry, properties: [{ key: "_canon_status", value: "draft" }] },
      ],
      [realm],
    );
    expect(choices.map((e) => [e.entryId, e.realmId])).toEqual([
      ["w", "r"],
      [null, "r"],
    ]);
    expect(drawingWorlds("p", [], [])).toEqual([]);
  });
  it("wraps the ocean continuously and converges at both poles without false land", () => {
    const width = 192,
      height = 96;
    const data = new Uint8ClampedArray(width * height * 4);
    fillOceanDepth({ width, height, data } as ImageData);
    const rgb = (x: number, y: number) => data.slice((y * width + x) * 4, (y * width + x) * 4 + 3);
    for (let y = 0; y < height; y++) expect(rgb(0, y)).toEqual(rgb(width - 1, y));
    for (let x = 0; x < width; x++) {
      expect(rgb(x, 0)).toEqual(rgb(0, 0));
      expect(rgb(x, height - 1)).toEqual(rgb(0, height - 1));
    }
    expect(landMask(data, width, height).some(Boolean)).toBe(false);
    const blues = data.filter((_, i) => i % 4 === 2);
    expect(Math.max(...blues) - Math.min(...blues)).toBeGreaterThan(25);
  });

  it("renders the full ocean from a small continuous field without stamped wave marks", () => {
    const ctx = {
      createImageData: vi.fn((width: number, height: number) => ({
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4),
      })),
      putImageData: vi.fn<CanvasRenderingContext2D["putImageData"]>(),
      drawImage: vi.fn(),
      stroke: vi.fn(),
    };
    const mock = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    try {
      const map = paintDrawingOcean(document.createElement("canvas"));
      expect(map.width).toEqual(3840);
      expect(map.height).toEqual(1920);
      expect(ctx.createImageData).toHaveBeenCalledWith(960, 480);
      expect(ctx.drawImage).toHaveBeenCalledWith(
        expect.any(HTMLCanvasElement),
        0,
        0,
        blankDimensions.width,
        blankDimensions.height,
      );
      const [{ data, width, height }] = ctx.putImageData.mock.calls[0];
      expect(landMask(data, width, height).some(Boolean)).toBe(false);
      expect(ctx.stroke).not.toHaveBeenCalled();
    } finally {
      mock.mockRestore();
    }
  });
});
