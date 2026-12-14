// @vitest-environment node
import { describe, expect, it } from "vitest";
import { adjacentLoreWorkspacePages, lorePageForSection, loreWorkspacePages, resolveLoreWorkspacePage } from "@/lib/ek/lore-workspace";

const pageIds = (sections: readonly string[]) => loreWorkspacePages(sections).map(page => page.id);

describe("shared lore workspace pages", () => {
  it("gives a geographic entry a useful order without adding character-only workspaces", () => {
    expect(pageIds(["cover-artwork", "story", "attributes", "resources", "ecology-forge", "linked-lore", "connections", "atlas-facts", "active-period", "appears", "gallery", "entry-tags", "revisions"]))
      .toEqual(["overview", "details", "connections", "history", "artwork"]);
  });

  it("combines character biology with details and keeps mind and wardrobe work reachable", () => {
    const sections = ["story", "species-lineage", "physical-attributes", "visual-dna", "character-personality", "character-memories", "character-knowledge", "character-voice", "character-conversation", "family-lineage", "character-life-timeline", "figure-wardrobe", "wardrobe-design", "smart-wardrobe", "identity", "gallery"];
    expect(pageIds(sections)).toEqual(["overview", "details", "mind", "connections", "history", "wardrobe", "artwork"]);
    expect(lorePageForSection("appearance-notes")).toBe("details");
    expect(lorePageForSection("anatomical-markings")).toBe("details");
    expect(lorePageForSection("deep-dive")).toBe("details");
  });

  it("derives available pages from the rendered sections when read mode removes tools", () => {
    expect(pageIds(["story", "connections", "appears", "gallery"]))
      .toEqual(["overview", "connections", "history", "artwork"]);
    expect(pageIds(["story", "reader-artwork"]))
      .toEqual(["overview", "artwork"]);
    expect(pageIds([])).toEqual(["overview"]);
  });

  it("retains specialist tools and formerly unnamed sections in the shared order", () => {
    for (const section of ["species-editor", "species-inheritance", "wardrobe-asset", "resources", "herbalist", "creature-materials", "specimen-catalogue", "alchemist", "language-forge", "faith-forge", "artisan-forge", "commerce-forge"])
      expect(lorePageForSection(section), section).toBe("details");
    for (const section of ["cultural-dossier", "ecology-forge", "atlas-facts", "linked-lore"])
      expect(lorePageForSection(section), section).toBe("connections");
    expect(lorePageForSection("scene-studio")).toBe("artwork");
  });

  it("routes Spark nested anchors to the same page as their parent", () => {
    expect(lorePageForSection("generation-profile")).toBe(lorePageForSection("generation-intelligence"));
    expect(lorePageForSection("create-offspring")).toBe(lorePageForSection("family-lineage"));
    expect(lorePageForSection("not-an-entry-section")).toBeNull();
    expect(lorePageForSection("toString")).toBeNull();
  });

  it("falls back safely after changing type or mode without changing the available sections", () => {
    const sections = Object.freeze(["story", "details", "connections", "gallery"]);
    const pages = loreWorkspacePages(sections);
    const snapshot = JSON.stringify(pages);
    expect(resolveLoreWorkspacePage("wardrobe", pages).id).toBe("overview");
    expect(adjacentLoreWorkspacePages("wardrobe", pages)).toMatchObject({ current: { id: "overview" }, previous: null, next: { id: "details" } });
    expect(JSON.stringify(pages)).toBe(snapshot);
    expect(sections).toEqual(["story", "details", "connections", "gallery"]);
  });

  it("moves between available pages without inventing missing steps or wrapping", () => {
    const pages = loreWorkspacePages(["story", "connections", "gallery", "gallery"]);
    expect(pages).toHaveLength(3);
    expect(adjacentLoreWorkspacePages("overview", pages)).toMatchObject({ previous: null, next: { id: "connections" } });
    expect(adjacentLoreWorkspacePages("connections", pages)).toMatchObject({ previous: { id: "overview" }, next: { id: "artwork" } });
    expect(adjacentLoreWorkspacePages("artwork", pages)).toMatchObject({ previous: { id: "connections" }, next: null });
    expect(adjacentLoreWorkspacePages("details", [])).toMatchObject({ current: { id: "overview" }, previous: null, next: null });
  });
});
