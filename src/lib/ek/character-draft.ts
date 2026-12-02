import { z } from "zod";
import type { JSONContent } from "@tiptap/react";
import type { ReviewSubject } from "./lore-review";
import { reviewDocument } from "./lore-review";
import { MEMORY_KINDS, memorySchema, readMemories, writeMemories, type CharacterMemory } from "./character-memories";
import { identityFields } from "./character-identity";
import { normaliseReviewValue, reviewFields, type ReviewField } from "./review-fields";
import { loreFact, selectedSpeciesId, setLoreFact, type VisualLoreEntry } from "./visual-lore";

export const CHARACTER_DRAFT_IMAGE_LIMIT = 3;
export const CHARACTER_DRAFT_BRIEF_LIMIT = 4000;
export const characterDraftModes = ["create", "fill", "revise"] as const;
export type CharacterDraftMode = typeof characterDraftModes[number];
export type CharacterSuggestion = { id: string; label: string; before: string; value: string; memory?: CharacterMemory };
type Target = Omit<CharacterSuggestion, "value"> & { field?: ReviewField; index?: number; hint?: string };
export type CharacterDraftSubject = ReviewSubject;

export const characterDraftSchema = z.object({
  suggestions: z.array(z.object({ id: z.string().max(240), value: z.string().max(4000) })).max(160),
  memories: z.array(z.object({
    title: z.string().max(100),
    kind: z.enum(MEMORY_KINDS),
    year: z.number().int().nullable(),
    age: z.number().nullable(),
    eventId: z.string().nullable(),
    account: z.string().max(1600),
    emotion: z.string().max(300),
    effect: z.string().max(500),
  })).max(4),
});
export type CharacterDraftOutput = z.infer<typeof characterDraftSchema>;

export function characterStoryText(node: JSONContent | null | undefined): string {
  if (!node || node.type === "secret") return "";
  if (node.type === "mention") return String(node.attrs?.label ?? "");
  const childText = node.content?.map(characterStoryText).join("") ?? "";
  return (node.text ?? "") + childText + (["paragraph", "heading"].includes(node.type ?? "") ? "\n" : "");
}

function plainParagraph(node: JSONContent): string {
  if (node.type !== "paragraph" || !node.content?.every((child) => child.type === "text" && !child.marks?.length)) return "";
  return node.content.map((child) => child.text ?? "").join("").trim();
}

const norm = (key: string) => key.trim().toLowerCase();
const RESERVED_KEYS = new Set([
  "race", "body form", "name", "summary", "story", "exports", "figure image",
  "clothing image", "clothing base figure", "banner image", "banner design", "token image", "token style",
]);

export function characterDraftTargets(subject: CharacterDraftSubject, mode: CharacterDraftMode, species?: VisualLoreEntry | null, template: string[] = []): Target[] {
  const targets: Target[] = [];
  if ((mode === "create" && !subject.name.trim()) || mode === "revise") targets.push({ id: "name", label: "Name", before: subject.name });
  if (mode !== "fill" || !subject.summary?.trim()) targets.push({ id: "summary", label: "Summary", before: subject.summary ?? "" });
  const story = characterStoryText(subject.body).trim();
  if (mode !== "fill" || !story) targets.push({ id: "story", label: story ? "Add to backstory" : "Backstory", before: "", hint: story ? "New prose to append to the existing story" : "Two or three paragraphs of backstory" });
  if (mode === "revise") subject.body?.content?.forEach((node, index) => {
    const before = plainParagraph(node);
    if (before && before.length <= 2000 && targets.length < 25) targets.push({ id: "paragraph:" + index, label: "Story paragraph " + (index + 1), before, index });
  });

  const extra: ReviewField[] = identityFields.map(({ key, label }) => ({ key, hint: label }));
  for (const key of [...template, ...subject.properties.map((property) => property.key)]) {
    const id = norm(key);
    if (!id || id.length > 200 || id.startsWith("_") || id.startsWith("trait:") || RESERVED_KEYS.has(id) ||
      /(?:image|storage path|asset path)$/i.test(id)) continue;
    extra.push({ key: key.trim(), hint: key.trim() });
  }
  extra.push({ key: "Species", hint: "Species name when no existing species entry is linked" });
  const linkedSpeciesId = selectedSpeciesId(subject.properties);
  for (const field of reviewFields(subject, species, mode !== "fill", extra)) {
    const id = norm(field.key);
    if (RESERVED_KEYS.has(id) || (id === "species" && linkedSpeciesId)) continue;
    const before = loreFact(subject.properties, field.key);
    targets.push({ id: "field:" + field.key, label: identityFields.find((f) => f.key === field.key)?.label ?? field.key, before, field, hint: field.hint });
  }
  return targets;
}

function characterTargetValue(target: Target, input: string): string {
  const value = input.trim();
  if (target.field) return normaliseReviewValue(target.field, value);
  const maxLength = target.id === "name" ? 150 : target.id === "summary" ? 600 : target.id === "story" ? 4000 : 2000;
  return value.slice(0, maxLength);
}

export function cleanCharacterSuggestions(output: Pick<CharacterDraftOutput, "suggestions">, targets: Target[]): CharacterSuggestion[] {
  const suggestions = new Map<string, string>();
  for (const { id, value } of output.suggestions) if (!suggestions.has(norm(id))) suggestions.set(norm(id), value);
  return targets.flatMap((target) => {
    const { id, label, before } = target;
    const value = characterTargetValue(target, suggestions.get(norm(id)) ?? "");
    return value && value !== before.trim() ? [{ id, label, before, value }] : [];
  });
}

export function characterRemainingFields(targets: Target[], suggestions: readonly CharacterSuggestion[]) {
  const offered = new Set(suggestions.map(({ id }) => id));
  return targets.filter(({ id, field }) => field && !offered.has(id))
    .map(({ id, label, field }) => ({ id, label, section: field?.section }));
}

export function characterRetryTargets(targets: Target[], suggestions: readonly CharacterSuggestion[], ids: readonly string[]) {
  const available = characterRemainingFields(targets, suggestions);
  const selected = new Set(ids);
  const matches = available.filter(({ id, label }) => selected.has(id) ||
    (selected.has("legacy:" + label) && available.filter((field) => field.label === label).length === 1));
  if (matches.length !== selected.size) return [];
  const keys = new Set(matches.map(({ id }) => id));
  return targets.filter(({ id }) => keys.has(id));
}

export function characterMemorySuggestions(
  proposed: CharacterDraftOutput["memories"], subject: CharacterDraftSubject, eventIds: ReadonlySet<string>,
): CharacterSuggestion[] {
  const current = readMemories(subject.properties);
  const seen = new Set(current.map(({ title }) => norm(title)));
  const suggestions: CharacterSuggestion[] = [];
  for (const memory of proposed) {
    const title = norm(memory.title);
    if (!title || seen.has(title) || !memory.account.trim() || current.length + suggestions.length >= 60) continue;
    const parsed = memorySchema.safeParse({
      ...memory, id: crypto.randomUUID(), private: memory.kind === "Secret knowledge",
      year: memory.year ?? undefined, age: memory.age ?? undefined,
      eventId: memory.eventId && eventIds.has(memory.eventId) ? memory.eventId : undefined,
    });
    if (!parsed.success) continue;
    seen.add(title);
    const detail = [memory.account, memory.emotion && "Emotion · " + memory.emotion, memory.effect && "Lasting effect · " + memory.effect].filter(Boolean);
    suggestions.push({
      id: "memory:" + parsed.data.id, label: memory.kind + " · " + memory.title,
      before: "", value: detail.join("\n"), memory: parsed.data,
    });
  }
  return suggestions;
}

export function applyCharacterSuggestions(
  subject: CharacterDraftSubject, mode: CharacterDraftMode, suggestions: readonly CharacterSuggestion[],
  species?: VisualLoreEntry | null, template: string[] = [],
): CharacterDraftSubject {
  const targets = new Map(characterDraftTargets(subject, mode, species, template).map((target) => [target.id, target]));
  const conflicts = suggestions.filter((suggestion) => !suggestion.memory && targets.get(suggestion.id)?.before !== suggestion.before);
  if (conflicts.length) throw new Error("These fields changed while Spark was working. Deselect them or regenerate: " + conflicts.map((s) => s.label).join(", "));
  const next = { ...subject };
  const paragraphs = [...(subject.body?.content ?? [])];
  let storyChanged = false;
  const memories = readMemories(subject.properties);
  let memoriesChanged = false;
  for (const suggestion of suggestions) {
    if (suggestion.memory) {
      const memory = memorySchema.parse(suggestion.memory);
      if (!memories.some((value) => value.id === memory.id || norm(value.title) === norm(memory.title))) {
        memories.push(memory);
        memoriesChanged = true;
      }
      continue;
    }
    const target = targets.get(suggestion.id)!;
    const value = characterTargetValue(target, suggestion.value);
    if (!value) throw new Error("Check the value or deselect this suggestion: " + target.label);
    if (target.field) next.properties = setLoreFact(next.properties, target.field.key, value);
    else if (target.id === "name") next.name = value;
    else if (target.id === "summary") next.summary = value;
    else {
      storyChanged = true;
      if (target.index !== undefined) {
        paragraphs[target.index] = { ...paragraphs[target.index], content: [{ type: "text", text: value }] };
      } else {
        const drafted = reviewDocument([{ heading: "", text: value }]).content ?? [];
        const hasContent = paragraphs.some((node) => node.type !== "paragraph" || node.content?.length);
        if (!hasContent) paragraphs.length = 0;
        paragraphs.push(...drafted);
      }
    }
  }
  if (memoriesChanged) next.properties = writeMemories(next.properties, memories);
  if (storyChanged) next.body = { ...subject.body, type: "doc", content: paragraphs };
  return next;
}
