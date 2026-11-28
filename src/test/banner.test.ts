import { describe, expect, it } from "vitest";
import { bannerPath, bannerProperties, DEFAULT_BANNER, readBannerDesign, BANNER_GROUPS } from "@/lib/ek/banner";
import { BANNER_FRAME } from "@/lib/ek/banner-ai";
describe("canonical group banners", () => {
  it("uses one fixed swallowtail frame for every generated banner", () => {
    expect(BANNER_FRAME.width).toBe(512); expect(BANNER_FRAME.height).toBe(512);
    expect(BANNER_FRAME.path).toBe("M64 32H448V480L256 392L64 480Z");
  });
  it("assigns one image to a group without changing its lore", () => {
    const p = bannerProperties([{ key: "Leader", value: "Seris" }], "project/heraldry/group.webp", DEFAULT_BANNER);
    expect(bannerPath(p)).toBe("project/heraldry/group.webp");
    expect(p[0]).toEqual({ key: "Leader", value: "Seris" });
    expect(readBannerDesign(p)).toEqual(DEFAULT_BANNER);
  });
  it("replaces rather than duplicates the group's banner", () => {
    const p = bannerProperties(bannerProperties([], "old.webp", DEFAULT_BANNER), "new.webp", DEFAULT_BANNER);
    expect(p.filter((x) => x.key === "Banner image")).toHaveLength(1);
    expect(bannerPath(p)).toBe("new.webp");
  });
  it("removing a banner retains other group facts", () => {
    expect(bannerProperties(bannerProperties([{ key: "Capital", value: "Halewick" }], "image.webp", DEFAULT_BANNER))).toEqual([{ key: "Capital", value: "Halewick" }]);
  });
  it("supports kingdom and faction group assignments", () => { expect(BANNER_GROUPS).toContain("kingdom"); expect(BANNER_GROUPS).toContain("faction"); });
});