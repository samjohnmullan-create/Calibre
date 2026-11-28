import { describe, expect, it } from "vitest";
import { publicText } from "@/components/ek/atlas/FeaturePanel";

describe("secret sections", () => {
  it("popover text drops secret sections", () => {
    const doc = { type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: "The keep stands." }] },
      { type: "secret", content: [{ type: "paragraph", content: [{ type: "text", text: "The king is dead." }] }] },
    ] };
    const t = publicText(doc);
    expect(t).toContain("The keep stands.");
    expect(t).not.toContain("king is dead");
  });
});
