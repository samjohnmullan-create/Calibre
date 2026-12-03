import { z } from "zod";
import type { Property } from "./api";
import { loreFact, setLoreFact } from "./visual-lore";

export const KNOWLEDGE_KEY = "_character_knowledge";
export const KNOWLEDGE_STATES = ["Knows", "Believes", "Suspects", "Heard a rumour", "Misunderstands", "Disbelieves"] as const;
export const knowledgeSchema = z.object({
  id: z.string().uuid(),
  statement: z.string().trim().min(1).max(1000),
  state: z.enum(KNOWLEDGE_STATES),
  learnedYear: z.number().int().min(-1000000000).max(1000000000).optional(),
  source: z.string().trim().max(400).default(""),
}).strict();
export type CharacterKnowledge = z.infer<typeof knowledgeSchema>;

export function readKnowledge(properties: unknown): CharacterKnowledge[] {
  try {
    const raw = JSON.parse(loreFact(properties, KNOWLEDGE_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    return raw.flatMap(value => {
      const parsed = knowledgeSchema.safeParse(value);
      if (!parsed.success || seen.has(parsed.data.id)) return [];
      seen.add(parsed.data.id);
      return [parsed.data];
    }).slice(0, 60);
  } catch { return []; }
}
export function writeKnowledge(properties: Property[], records: CharacterKnowledge[]): Property[] {
  if (records.length > 60 || new Set(records.map(r => r.id)).size !== records.length) throw new Error("Use up to 60 distinct knowledge records.");
  return setLoreFact(properties, KNOWLEDGE_KEY, records.length ? JSON.stringify(records.map(r => knowledgeSchema.parse(r))) : "");
}
// Undated knowledge is omitted at a specified historical year. Personal claims are
// never converted into objective world facts, even when the character claims to know.
export function knowledgeAtYear(records: readonly CharacterKnowledge[], year?: number) {
  if (year !== undefined && !Number.isInteger(year)) throw new Error("Invalid world year");
  return records.filter(r => year === undefined || (r.learnedYear !== undefined && r.learnedYear <= year));
}
