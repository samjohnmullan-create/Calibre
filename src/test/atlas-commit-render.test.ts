import { afterEach, expect, it, vi } from "vitest";
import type { LoreEntry, MapRow } from "@/lib/ek/api";
import { renderLoreCommit } from "@/lib/ek/ai/atlas-commit-render";

const { generateMap, loadImage, sign } = vi.hoisted(() => ({
  generateMap: vi.fn(),
  loadImage: vi.fn(),
  sign: vi.fn(),
}));
vi.mock("@/lib/ek/ai/map-gen-client", () => ({ generateMap, loadImage }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ createSignedUrl: sign }) } },
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("uses the active revision and masks a single Spark crop to the two sites before compositing", async () => {
  const mapId = "00000000-0000-4000-8000-000000000001";
  const id = "00000000-0000-4000-8000-000000000002";
  const revision = "00000000-0000-4000-8000-000000000003";
  const path = "project/maps/" + mapId + "/visual-" + revision + ".png";
  const map = {
    id: mapId,
    project_id: "project",
    scale: "region",
    updated_at: "now",
    width: 2048,
    height: 2048,
    image_path: "original.png",
    visual_artwork: {
      version: 1,
      basis: "original.png",
      active: revision,
      revisions: [
        {
          id: revision,
          path,
          createdAt: "2030-01-01T00:00:00.000Z",
          kind: "regenerated",
          width: 2048,
          height: 2048,
          children: [],
        },
      ],
    },
  } as unknown as MapRow;
  const site = {
    id,
    project_id: "project",
    is_secret: false,
    type: "landmark",
    updated_at: "now",
  } as LoreEntry;
  sign.mockResolvedValue({ data: { signedUrl: "base" } });
  loadImage
    .mockResolvedValueOnce({ naturalWidth: 2048, naturalHeight: 2048 })
    .mockResolvedValueOnce({ naturalWidth: 1536, naturalHeight: 1024 });
  generateMap.mockImplementation(async (form, frame) => frame("candidate", true));
  const contexts = Array.from({ length: 4 }, () => ({
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    strokeText: vi.fn(),
    fillText: vi.fn(),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    globalCompositeOperation: "",
    canvas: {
      toBlob: (done: BlobCallback) => done(new Blob(["image"])),
      toDataURL: (mime: string) => mime,
    },
  }));
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
  for (const context of contexts)
    getContext.mockReturnValueOnce(context as unknown as CanvasRenderingContext2D);
  const result = await renderLoreCommit(
    map,
    [{ entryId: id, before: [0.3, 0.5], after: [0.7, 0.5] }],
    [site],
  );
  expect(sign).toHaveBeenCalledWith(path, 120);
  expect(generateMap).toHaveBeenCalledOnce();
  expect(generateMap.mock.calls[0][0].get("kind")).toBe("lore-commit");
  const [base, reference, mask, layer] = contexts;
  expect(reference.fillText.mock.calls.map((c) => c[0])).toEqual(["R1", "A1"]);
  expect(mask.createRadialGradient).toHaveBeenCalledTimes(2);
  expect(layer.globalCompositeOperation).toBe("destination-in");
  expect(layer.drawImage.mock.calls[1][0]).toBe(mask.canvas);
  expect(base.drawImage.mock.calls[1][0]).toBe(layer.canvas);
  expect(result.updated).toBe("image/png");
});
