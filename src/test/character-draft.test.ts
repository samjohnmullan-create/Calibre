import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import {
  applyCharacterSuggestions, characterDraftTargets, characterStoryText, cleanCharacterSuggestions,
  type CharacterDraftMode, type CharacterDraftSubject,
} from "@/lib/ek/character-draft";
import { setVisualDNALock } from "@/lib/ek/visual-dna";
import { loreFact } from "@/lib/ek/visual-lore";

const subject: CharacterDraftSubject = {
  name: "Iria", type: "character", summary: "A harbour pilot.", body: null,
  properties: setVisualDNALock([
    { key: "Occupation", value: "Pilot" },
    { key: "Eye colour", value: "Grey" },
    { key: "Token image", value: "world/token.webp" },
  ], "Eye colour", "Grey"),
};

function draft(mode: CharacterDraftMode, suggestions: Array<{ id: string; value: string }>, current = subject) {
  return cleanCharacterSuggestions({ suggestions }, characterDraftTargets(current, mode, null, ["Hometown ritual"]));
}

describe("guided character drafts", () => {
  it("fills authored blanks and world template fields without replacing canon, locked traits or files", () => {
    const suggestions = draft("fill", [
      { id: "name", value: "Different name" },
      { id: "summary", value: "Different summary" },
      { id: "field:Occupation", value: "Smuggler" },
      { id: "field:Eye colour", value: "Green" },
      { id: "field:Token image", value: "anything" },
      { id: "field:Home", value: "South Quay" },
      { id: "field:Hometown ritual", value: "Rings the low tide bell" },
      { id: "story", value: "Iria kept sailing.\n\nShe never went back." },
    ]);
    expect(suggestions.map(({ id }) => id)).toEqual(["story", "field:Home", "field:Hometown ritual"]);
    const result = applyCharacterSuggestions(subject, "fill", suggestions, null, ["Hometown ritual"]);
    expect(result.name).toBe("Iria");
    expect(result.summary).toBe("A harbour pilot.");
    expect(loreFact(result.properties, "Occupation")).toBe("Pilot");
    expect(loreFact(result.properties, "Home")).toBe("South Quay");
    expect(result.body?.content).toHaveLength(2);
  });

  it("supplies a new name, summary and appearance from scratch and rejects unrelated internal fields", () => {
    const blank = { ...subject, name: "", summary: null, properties: [] };
    const suggestions = draft("create", [
      { id: "name", value: "Maren Tide" },
      { id: "summary", value: "The keeper of an abandoned lighthouse." },
      { id: "field:_identity_features", value: "Copper curls and crooked front teeth" },
      { id: "field:_identity_face", value: "world/made-up.webp" },
    ], blank);
    const result = applyCharacterSuggestions(blank, "create", suggestions);
    expect(result.name).toBe("Maren Tide");
    expect(result.summary).toBe("The keeper of an abandoned lighthouse.");
    expect(loreFact(result.properties, "_identity_features")).toBe("Copper curls and crooked front teeth");
    expect(loreFact(result.properties, "_identity_face")).toBe("");
  });

  it("revises only reviewed fields and plain story paragraphs, preserving mentions and private blocks", () => {
    const plain: JSONContent = { type: "paragraph", content: [{ type: "text", text: "Iria walked home." }] };
    const linked: JSONContent = { type: "paragraph", content: [{ type: "mention", attrs: { id: "other", label: "South Quay" } }] };
    const privateBlock: JSONContent = { type: "secret", content: [{ type: "paragraph", content: [{ type: "text", text: "Hidden identity" }] }] };
    const current = { ...subject, body: { type: "doc", content: [plain, linked, privateBlock] } };
    const suggestions = draft("revise", [
      { id: "paragraph:0", value: "Iria took the long way home." },
      { id: "paragraph:1", value: "Delete the mention" },
      { id: "paragraph:2", value: "Expose the secret" },
      { id: "field:Occupation", value: "Smuggler" },
      { id: "field:Eye colour", value: "Green" },
    ], current);
    expect(characterStoryText(current.body)).not.toContain("Hidden identity");
    expect(suggestions.map(({ id, before }) => [id, before])).toEqual([["paragraph:0", "Iria walked home."], ["field:Occupation", "Pilot"]]);
    const result = applyCharacterSuggestions(current, "revise", suggestions.slice(0, 1));
    expect(result.body?.content?.slice(1)).toEqual([linked, privateBlock]);
    expect(loreFact(result.properties, "Occupation")).toBe("Pilot");
    expect(() => applyCharacterSuggestions({ ...current, properties: [] }, "revise", suggestions)).toThrow("changed");
  });
});
