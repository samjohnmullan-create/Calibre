import { describe, expect, it } from "vitest";
import { linkReviewNames, mergeReviewFacts, reviewDocument } from "@/lib/ek/lore-review";

describe("reviewed lore changes", () => {
  it("never overwrites authored facts", () => {
    expect(mergeReviewFacts([{ key: "Capital", value: "Halewick" }, { key: "Population", value: "" }], [{ key: "capital", value: "Other" }, { key: "Population", value: "3000" }])).toEqual([{ key: "Capital", value: "Halewick" }, { key: "Population", value: "3000" }]);
  });
  it("links canonical IDs without matching partial names", () => {
    const doc = reviewDocument([{ heading: "History", text: "Ann lives in Annwn. Ann built it." }]);
    const linked = linkReviewNames(doc, [{ id: "ann-id", name: "Ann" }]);
    expect(linked?.content?.[1]?.content?.filter((n) => n.type === "mention").map((n) => n.attrs?.id)).toEqual(["ann-id", "ann-id"]);
    expect(linked?.content?.[1]?.content?.some((n) => n.text?.includes("Annwn"))).toBe(true);
  });
  it("preserves existing mentions when adding reviewed links", () => {
    const existing = { type: "mention", attrs: { id: "old", label: "Asterra" } };
    const linked = linkReviewNames({ type: "doc", content: [{ type: "paragraph", content: [existing, { type: "text", text: " contains Halewick." }] }] }, [{ id: "town", name: "Halewick" }]);
    expect(linked?.content?.[0]?.content?.[0]).toEqual(existing);
    expect(linked?.content?.[0]?.content?.find((n) => n.attrs?.id === "town")?.attrs?.label).toBe("Halewick");
  });
});