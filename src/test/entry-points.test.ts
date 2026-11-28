import { describe, expect, it } from "vitest";
import { chapterRoles, historyFor, mentionSnippet, publicMentionText } from "@/lib/ek/entry-points";
import { ancestry } from "@/lib/ek/graph";

describe("entry points", () => {
  it("shows the sentence around a mention", () => {
    expect(mentionSnippet("The siege ended when Vermithrax burned the gate.", ["Vermithrax"], 10)).toBe("…when Vermithrax burned…");
    expect(mentionSnippet("Nothing here", ["Vermithrax"])).toBeNull();
  });
  it("context includes @mention names but never secret sections", () => {
    const doc = { type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: "The siege ended when " }, { type: "mention", attrs: { id: "d", label: "Vermithrax" } }, { type: "text", text: " burned the gate." }] },
      { type: "secret", content: [{ type: "paragraph", content: [{ type: "text", text: "Vermithrax is the queen's sister." }] }] },
    ] };
    const text = publicMentionText(doc);
    expect(text).toBe("The siege ended when Vermithrax burned the gate.");
    expect(text).not.toContain("sister");
  });
  it("names every role in a chapter", () => {
    expect(chapterRoles({ pov_character_id: "a", location_id: null, mentions: ["a"] }, "a")).toEqual(["POV", "Mentioned"]);
  });
  it("lists linked events oldest first", () => {
    const lore = [{ id: "e1", type: "event", start_year: 300, end_year: null }, { id: "e2", type: "event", start_year: 120, end_year: null }, { id: "t", type: "settlement", start_year: null, end_year: null }];
    const rels = [{ source_id: "x", target_id: "e1", rel_type: "participated_in" }, { source_id: "e2", target_id: "x", rel_type: "occurred_at" }, { source_id: "x", target_id: "t", rel_type: "located_within" }];
    expect(historyFor("x", rels, lore).map((h) => h.event.id)).toEqual(["e2", "e1"]);
  });
  it("follows located-within upward without looping", () => {
    const rels = [{ source_id: "town", target_id: "region", rel_type: "located_within" }, { source_id: "region", target_id: "realm", rel_type: "located_within" }, { source_id: "realm", target_id: "town", rel_type: "located_within" }];
    expect(ancestry("town", rels)).toEqual(["region", "realm"]);
  });
});
