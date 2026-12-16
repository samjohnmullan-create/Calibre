import { describe, expect, it, vi } from "vitest";
import type { Feature, LoreEntry } from "@/lib/ek/api";
import {
  clipDetailOutline, clippedDetailFeatures, detailContext, detailContextPrompt,
  localGeography, type DetailPhysical,
} from "@/lib/ek/atlas-detail-context";
import { drawRegionCrop } from "@/lib/ek/ai/map-gen-client";
import { rectToAffine, type Pt } from "@/lib/ek/geometry";
import type { WorldPlan } from "@/lib/ek/world-plan";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const crop = { x0: .25, y0: .25, x1: .75, y1: .75 };
const frame = rectToAffine(crop);
const land: Pt[] = [[.24, .1], [.9, .1], [.9, .9], [.24, .9]];
const physical: DetailPhysical = {
  plan: { landmasses: [land] } as WorldPlan,
  water: {
    rivers: [{name: "Outside river", pts: [[.249, .3], [.249, .7]]}],
    lakes: [{name: "Outside lake", pts: [[.242, .4], [.248, .5], [.242, .6]]}],
  },
  elevation: null, latitudes: null, spanKm: 100, aspect: 1, world: false,
};

describe("registered crop isolation", () => {
  it("discards nearby water outside the crop without creating artificial in-frame coasts", () => {
    const point: Pt = [.251, .5];
    expect(localGeography(point, physical).setting).toBe("coastal");
    expect(localGeography(point, physical, crop)).toMatchObject({
      setting: "inland", coastKm: null, riverKm: null, lakeKm: null,
    });
    expect(clipDetailOutline(land, true, frame)).toEqual([]);
  });

  it("retains a river that crosses both edges and measures it at parent scale", () => {
    const river: Pt[] = [[0, .5], [1, .5]];
    expect(clipDetailOutline(river, false, frame)).toEqual([[[0, .5], [1, .5]]]);
    const water = { rivers: [{ name: "Crossing", pts: river }], lakes: [] };
    expect(localGeography([.5, .52], { ...physical, water }, crop)).toMatchObject({
      setting: "river", riverKm: 2, coastKm: null,
    });
  });

  it("drops an off-crop selection and its facts even when a new pin reuses its guide code", () => {
    const place = (name: string) => ({ id: name, name, type: "landmark", properties: [] } as unknown as LoreEntry);
    const pin = (id: string, x: number) => ({ id, kind: "marker", lore_entry_id: id, geometry: [[x, .5]] } as Feature);
    const old = place("Lost observatory"), here = place("Hilltop fort");
    const features = clippedDetailFeatures([pin(old.id, .249), pin(here.id, .5)], frame);
    const geo = localGeography([.5, .5], physical, crop);
    const {context} = detailContext(features, [old, here], old, geo, true);
    expect(context.focus).toBeUndefined();
    expect(context.subject).toEqual([]);
    const stale = detailContextPrompt({
      ...context, focus: {name: old.name, type: old.type, code: "A1", artwork: true},
      subject: [{key: "Exterior", value: "Violet domes"}],
    });
    expect(stale).toContain(here.name);
    expect(stale).not.toContain(old.name);
    expect(stale).not.toContain("Violet domes");
    const focused = detailContext(features, [old, here], here, geo, true);
    expect(detailContextPrompt(focused.context)).toContain('Primary subject: "Hilltop fort"');
  });

  it("isolates interior pixels before interpolating a fractional image crop", () => {
    const source = { naturalWidth: 8, naturalHeight: 8 } as HTMLImageElement;
    const native = { drawImage: vi.fn(), imageSmoothingEnabled: true };
    const cut = { getContext: () => native };
    const target = { drawImage: vi.fn() };
    vi.stubGlobal("document", { createElement: () => cut });
    try {
      drawRegionCrop(source, { x0: .34375, y0: .25, x1: .78125, y1: .75 },
        target as unknown as CanvasRenderingContext2D, 320, 200);
      expect(native.imageSmoothingEnabled).toBe(false);
      expect(native.drawImage.mock.calls.filter(([image]) => image === source))
        .toEqual([[source, 3, 2, 3, 4, 1, 1, 3, 4]]);
      expect(target.drawImage).toHaveBeenCalledWith(cut, .75, 1, 3.5, 4, 0, 0, 320, 200);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
