import { describe, expect, it, vi } from "vitest";
import {
  blankAssetPath,
  blankDimensions,
  drawingWorlds,
  isBlankWorld,
  missingDrawingLayers,
  paintDrawingPaper,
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
  it("draws a globe-ready base without labels or automatic landmasses", () => {
    const gradient = { addColorStop: vi.fn() };
    const ctx = {
      fillRect: vi.fn(),
      createRadialGradient: () => gradient,
      createLinearGradient: () => gradient,
      createImageData: () => ({ data: new Uint8ClampedArray(384 * 384 * 4) }),
      putImageData: vi.fn(),
      createPattern: vi.fn(),
    };
    const mock = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    try {
      const paper = paintDrawingPaper(document.createElement("canvas"));
      expect(paper.width).toEqual(3840);
      expect(paper.height).toEqual(1920);
      expect(ctx.fillRect).toHaveBeenCalledWith(
        0,
        0,
        blankDimensions.width,
        blankDimensions.height,
      );
      expect(ctx.createPattern).toHaveBeenCalledOnce();
    } finally {
      mock.mockRestore();
    }
  });
});
