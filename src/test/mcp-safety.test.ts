import { describe, expect, it } from "vitest";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { safeLoreText } from "@/lib/mcp/lore-text";
describe("assistant connection safety", () => {
  it("preserves consent authorization query and fragment", () => {
    expect(oauthReturnPath("/.lovable/oauth/consent?authorization_id=abc#review")).toBe("/.lovable/oauth/consent?authorization_id=abc#review");
  });
  it("rejects external and malformed return paths", () => {
    for (const value of ["//outside.invalid", "/\\outside.invalid", "https://outside.invalid", "/auth\n", null]) expect(oauthReturnPath(value)).toBe("/");
  });
  it("never returns hidden lore sections", () => {
    expect(safeLoreText({ content: [{ text: "Visible" }, { type: "secret", content: [{ text: "Hidden" }] }, { content: [{ type: "secret", text: "Nested hidden" }, { text: "More" }] }] })).toBe("Visible\nMore");
  });
});

import { safeProps, shape } from "@/lib/mcp/common";
describe("assistant structured output", () => {
  it("drops artwork and storage references from lore properties", () => {
    expect(safeProps({ title: "Knight", banner_path: "a/b.webp", portrait: "x", cover: "11111111-1111-1111-1111-111111111111/c.png", nested: { figure_url: "https://x", motto: "Hold" } })).toEqual({ title: "Knight", nested: { motto: "Hold" } });
  });
  it("filters semantic private property keys in the canonical key/value array",()=>{
    expect(safeProps([{key:"Motto",value:"Hold fast"},{key:"_character_memories",value:'[{"private":true,"account":"Hidden"}]'},{key:"Figure image",value:"asset-reference"},{key:"Private notes",value:"Hidden"},{key:"Colour",value:"Green"}])).toEqual([{key:"Motto",value:"Hold fast"},{key:"Colour",value:"Green"}]);
  });
  it("summarises placements as bounded normalised positions", () => {
    expect(shape("point", [[0.25, 0.5]])).toMatchObject({ vertex_count: 1, position: { x: 0.25, y: 0.5 } });
    expect(shape("polygon", [[0, 0], [1, 0], [1, 1]])).toMatchObject({ vertex_count: 3, bounds: { min_x: 0, max_x: 1 } });
  });
});
