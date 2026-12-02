import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import {
  applyCharacterSuggestions, characterDraftTargets, characterMemorySuggestions, characterRemainingFields, characterRetryTargets, characterStoryText, cleanCharacterSuggestions,
  type CharacterDraftMode, type CharacterDraftSubject,
} from "@/lib/ek/character-draft";
import { readMemories, selectedMemoryContext } from "@/lib/ek/character-memories";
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

  it("offers the Diet & sustenance fields with the checkbox groups and preserves filled attributes", () => {
    const current = { ...subject, properties: [...subject.properties, { key: "Diet", value: "Omnivore" }] };
    const targets = characterDraftTargets(current, "fill");
    expect(targets.find(({ id }) => id === "field:Diet")).toBeUndefined();
    expect(targets.find(({ id }) => id === "field:Staples")?.field).toMatchObject({ section: "Diet & sustenance", multi: true });
    expect(targets.find(({ id }) => id === "field:Food customs")?.field).toMatchObject({ section: "Diet & sustenance", multi: true });
    const offered = cleanCharacterSuggestions({ suggestions: [
      { id: "field:staples", value: "grains, Dairy" },
      { id: "field:Food customs", value: "Ritual fasting" },
    ] }, targets);
    const result = applyCharacterSuggestions(current, "fill", offered);
    expect(loreFact(result.properties, "Staples")).toBe("Grains, Dairy");
    expect(loreFact(result.properties, "Food customs")).toBe("Ritual fasting");
    expect(loreFact(result.properties, "Diet")).toBe("Omnivore");
  });

  it("makes approved public draft memories available to Scene Studio and leaves other candidates unsaved", () => {
    const memory = { title: "The broken lighthouse", kind: "Past event" as const, year: 125, age: null,
      eventId: null, account: "She guided rescuers in the dark.", emotion: "Fear", effect: "She keeps a spare lantern." };
    const suggestions = characterMemorySuggestions([memory, { ...memory, title: "Her real name", kind: "Secret knowledge" }], subject, new Set());
    expect(suggestions).toHaveLength(2);
    const result = applyCharacterSuggestions(subject, "fill", suggestions.slice(0, 1));
    const saved = readMemories(result.properties);
    expect(saved).toHaveLength(1);
    expect(selectedMemoryContext(result.properties, [saved[0].id], { year: 126 }, [], "world")).toContain("spare lantern");
    expect(suggestions[1].memory?.private).toBe(true);
  });

  it("retries only selected missing fields and validates edited suggestions on apply", () => {
    const targets = characterDraftTargets(subject, "fill");
    const earlier = cleanCharacterSuggestions({ suggestions: [{ id: "field:Diet", value: "Omnivore" }] }, targets);
    expect(characterRemainingFields(targets, earlier)).toContainEqual({
      id: "field:Staples", label: "Staples", section: "Diet & sustenance",
    });
    expect(characterRetryTargets(targets, earlier, ["field:Diet"])).toEqual([]);
    const scoped = characterRetryTargets(targets, earlier, ["field:Staples"]);
    expect(scoped.map(({ id }) => id)).toEqual(["field:Staples"]);
    const [suggestion] = cleanCharacterSuggestions({ suggestions: [{ id: "field:Staples", value: "Dairy" }] }, scoped);
    const updated = applyCharacterSuggestions(subject, "fill", [{ ...suggestion, value: "  grains, dairy  " }]);
    expect(loreFact(updated.properties, "Staples")).toBe("Grains, Dairy");
    expect(() => applyCharacterSuggestions(subject, "fill", [{ ...suggestion, value: " " }])).toThrow("Staples");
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
