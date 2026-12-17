import { afterEach, describe, expect, it, vi } from "vitest";
import {aspectInsideSelection} from "@/lib/ek/geometry";
import type { MapRow } from "@/lib/ek/api";
import { appendVisual } from "@/lib/ek/atlas-visual-revisions";
import { regionArtworkIssue, regionPixelBounds, saveRegionArtwork } from "@/lib/ek/atlas-repaint";

const f = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/ek/ai/map-gen-client", () => ({ loadImage: f.load }));
vi.mock("@/lib/ek/atlas-visual-storage", () => ({ saveVisualArtwork: f.save }));

const map = {
  id: "map", project_id: "project", image_path: "project/maps/map/base.webp",
  width: 400, height: 200, visual_artwork: null,
} as MapRow;
const crop = { x0: 0.125, x1: 0.375, y0: 0.25, y1: 0.75 };
const id = "00000000-0000-4000-8000-000000000001";
const child = "00000000-0000-4000-8000-000000000002";
const island = "00000000-0000-4000-8000-000000000003";
const mainland = "00000000-0000-4000-8000-000000000004";
const history = appendVisual(map, {
  id, createdAt: "2026-12-10T00:00:00.000Z", kind: "blend", children: [child],
  terrain: { [island]: "old", [mainland]: "untouched" },
  path: "project/maps/map/visual-" + id + ".png", width: 800, height: 400,
});
const parent = { ...map, visual_artwork: history } as MapRow;
afterEach(() => { vi.restoreAllMocks(); vi.resetAllMocks(); });

describe("re-render a region on the current map", () => {
  it("uses only pixel centres inside the original crop, including fractional edges", () => {
    const area = { x0: 0.163, y0: 0.125, x1: 0.85, y1: 0.896 };
    const box = regionPixelBounds(area, 10, 12);
    for (let y = 0; y < 12; y++) for (let x = 0; x < 10; x++) {
      const u = (x + 0.5) / 10, v = (y + 0.5) / 12;
      const written = x >= box.left && x < box.left + box.width && y >= box.top && y < box.top + box.height;
      expect(written).toBe(u >= area.x0 && u < area.x1 && v >= area.y0 && v < area.y1);
    }
  });

  it("clips a multi-stroke repaint to the union of registered pieces, leaving the gaps outside the patch",async()=>{
    const base={naturalWidth:800,naturalHeight:400},patch={naturalWidth:1024,naturalHeight:1024};
    f.load.mockResolvedValueOnce(base).mockResolvedValueOnce(patch);
    const ctx={drawImage:vi.fn(),beginPath:vi.fn(),rect:vi.fn(),clip:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),closePath:vi.fn()};
    vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue(ctx as never);
    vi.spyOn(HTMLCanvasElement.prototype,"toBlob").mockImplementation(callback=>callback(new Blob(["revision"],{type:"image/png"})));
    await saveRegionArtwork(parent,"active","patch",crop,undefined,[[.15,.3],[.2,.3],[.2,.4],[.15,.4]],[],[[[.25,.3],[.3,.3],[.3,.4],[.25,.4]]]);
    expect(ctx.moveTo.mock.calls).toEqual([[120,120],[200,120]]);
    expect(ctx.beginPath).toHaveBeenCalledTimes(2);
    expect(ctx.closePath).toHaveBeenCalledTimes(2);
    expect(ctx.clip).toHaveBeenCalledTimes(2);
    expect(ctx.clip.mock.invocationCallOrder[1]).toBeLessThan(ctx.drawImage.mock.invocationCallOrder[1]);
  });

  it("rejects empty, out-of-frame or corrupt inputs before generation", () => {
    expect(regionArtworkIssue(parent, crop)).toBeNull();
    expect(regionArtworkIssue(parent, { ...crop, x1: crop.x0 + 0.00001 })).toMatch(/larger/);
    expect(regionArtworkIssue(parent, { ...crop, x0: -0.2 })).toMatch(/valid/);
    expect(regionArtworkIssue(parent, { ...crop, y1: NaN })).toMatch(/valid/);
    expect(regionArtworkIssue({ ...map, visual_artwork: {} })).toMatch(/history/);
  });

  it("paints at active resolution inside an integer clip and appends one lossless terrain revision", async () => {
    const base = { naturalWidth: 800, naturalHeight: 400 };
    const patch = { naturalWidth: 1024, naturalHeight: 1024 };
    f.load.mockResolvedValueOnce(base).mockResolvedValueOnce(patch);
    const ctx = { drawImage: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn() };
    const png = new Blob(["revision"], { type: "image/png" });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback, type) => {
      expect(type).toBe("image/png");
      callback(png);
    });
    await saveRegionArtwork(parent, "active.png", "reviewed.png", crop, { [island]: "new" });
    expect(f.load.mock.calls).toEqual([["active.png"], ["reviewed.png"]]);
    expect(ctx.drawImage.mock.calls).toEqual([[base, 0, 0], [patch, 100, 100, 200, 200]]);
    expect(ctx.rect).toHaveBeenCalledWith(100, 100, 200, 200);
    expect(ctx.clip.mock.invocationCallOrder[0]).toBeLessThan(ctx.drawImage.mock.invocationCallOrder[1]);
    expect(f.save).toHaveBeenCalledTimes(1);
    expect(f.save).toHaveBeenCalledWith(parent, [], png, "terrain", [child], undefined, {
      [island]: "new", [mainland]: "untouched",
    });
  });

  it("restores protected artwork from the original after drawing the selected patch", async () => {
    const base={naturalWidth:800,naturalHeight:400},patch={naturalWidth:1024,naturalHeight:1024};
    f.load.mockResolvedValueOnce(base).mockResolvedValueOnce(patch);
    const ctx={drawImage:vi.fn(),beginPath:vi.fn(),rect:vi.fn(),clip:vi.fn(),save:vi.fn(),restore:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),closePath:vi.fn()};
    vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue(ctx as never);
    vi.spyOn(HTMLCanvasElement.prototype,"toBlob").mockImplementation(cb=>cb(new Blob(["revision"],{type:"image/png"})));
    await saveRegionArtwork(parent,"active","patch",crop,undefined,[[.15,.3],[.35,.3],[.35,.7],[.15,.7]],[[[.2,.4],[.25,.4],[.25,.5],[.2,.5]]]);
    expect(ctx.drawImage.mock.calls).toEqual([[base,0,0],[patch,100,100,200,200],[base,0,0]]);
    expect(ctx.clip).toHaveBeenCalledTimes(3);
    expect(ctx.save).toHaveBeenCalledTimes(1);
    expect(ctx.restore).toHaveBeenCalledTimes(1);
  });

  it("never saves if active dimensions changed or the patch has the wrong aspect", async () => {
    f.load.mockResolvedValueOnce({ naturalWidth: 400, naturalHeight: 200 })
      .mockResolvedValueOnce({ naturalWidth: 1024, naturalHeight: 1024 });
    await expect(saveRegionArtwork(parent, "stale", "new", crop)).rejects.toThrow(/changed/);
    f.load.mockResolvedValueOnce({ naturalWidth: 800, naturalHeight: 400 })
      .mockResolvedValueOnce({ naturalWidth: 1536, naturalHeight: 1024 });
    await expect(saveRegionArtwork(parent, "active", "new", crop)).rejects.toThrow(/fit/);
    expect(f.save).not.toHaveBeenCalled();
  });
});

it("fits the supported output entirely inside two selected corners",()=>{
  const raw={x0:.12,y0:.25,x1:.93,y1:.65};
  for(const aspect of [1,1.5,2/3]){
    const frame=aspectInsideSelection(raw,aspect,3840,1920);
    expect(frame.x0).toBeGreaterThanOrEqual(raw.x0);
    expect(frame.y0).toBeGreaterThanOrEqual(raw.y0);
    expect(frame.x1).toBeLessThanOrEqual(raw.x1);
    expect(frame.y1).toBeLessThanOrEqual(raw.y1);
    expect(2*(frame.x1-frame.x0)/(frame.y1-frame.y0)).toBeCloseTo(aspect);
  }
});
