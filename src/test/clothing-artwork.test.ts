// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { exportClothingArtwork, loadClothingFigure, hasUsableAlpha } from "@/lib/ek/clothing-artwork";

afterEach(() => vi.restoreAllMocks());

describe("clothing preparation across private-link expiry", () => {
  it("decodes private bytes once and reuses the figure after a long generation", async () => {
    let time = 0;
    const decodedAt: number[] = [];
    const drawn: unknown[] = [];
    class TestImage {
      src = "";
      naturalWidth = 1024;
      naturalHeight = 1536;
      async decode() { decodedAt.push(time); }
    }
    vi.stubGlobal("Image", TestImage);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:private-figure");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.stubGlobal("document", { createElement: () => ({
      getContext: () => ({ drawImage: (image: unknown) => drawn.push(image) }),
      toBlob: (callback: (blob: Blob) => void) => callback(new Blob(["outfit"], { type: "image/webp" })),
    }) });
    const download = vi.fn().mockResolvedValue(new Blob(["private figure"]));
    try {
      const figure = await loadClothingFigure(download);
      time = 60_000; // Private links expire at 20 seconds; no link is fetched here.
      const blob = await exportClothingArtwork(figure, "data:image/png;base64,YQ==", true);
      expect(download).toHaveBeenCalledTimes(1);
      expect(decodedAt).toEqual([0, 60_000]); // Figure is not decoded/fetched again.
      expect(drawn[0]).toBe(figure);
      expect(blob.type).toBe("image/webp");
      expect(revoke).toHaveBeenCalledWith("blob:private-figure");
    } finally { vi.unstubAllGlobals(); }
  });

  it("rejects mismatched clothing dimensions rather than stretching it onto a figure", async () => {
    class TestImage {
      src = "";
      naturalWidth = 1536;
      naturalHeight = 1024;
      async decode() {}
    }
    vi.stubGlobal("Image", TestImage);
    try {
      const figure = { naturalWidth: 1024, naturalHeight: 1536 } as HTMLImageElement;
      await expect(exportClothingArtwork(figure, "data:image/png;base64,YQ==", false)).rejects.toThrow("doesn't match");
    } finally { vi.unstubAllGlobals(); }
  });
});
it("rejects opaque or blank output",()=>{expect(hasUsableAlpha([0,0,0,255,0,0,0,255])).toBe(false);expect(hasUsableAlpha([0,0,0,0,0,0,0,0])).toBe(false);expect(hasUsableAlpha([0,0,0,0,1,2,3,255])).toBe(true);});
