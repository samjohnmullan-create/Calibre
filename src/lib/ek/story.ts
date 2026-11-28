import { z } from "zod";
import { wordCount } from "./writing";
export const STORY_ACTIONS = ["draft", "continue", "outline", "beats", "rewrite", "sensory", "dialogue", "show", "atmosphere", "voice", "continuity", "recap"] as const;
export type StoryAction = typeof STORY_ACTIONS[number];
export const storyInput = z.object({
  chapterId: z.string().uuid(), action: z.enum(STORY_ACTIONS),
  expectedMode: z.enum(["lite", "thinking"]).optional(),
  direction: z.string().max(4000).default(""), selection: z.string().max(6000).default(""),
  words: z.number().int().min(100).max(4000).default(800), freedom: z.number().min(0).max(100).default(50),
  context: z.object({ cast: z.boolean(), setting: z.boolean(), lore: z.boolean(), events: z.boolean(), beats: z.boolean(), ideas: z.boolean(), previous: z.boolean() }).default({ cast: true, setting: true, lore: true, events: true, beats: true, ideas: true, previous: true }),
});
export type StoryInput = z.infer<typeof storyInput>;
export const isLongStory = (action: StoryAction) => action === "draft" || action === "continue";
export const sceneLengths = (words: number): number[] => {
  const count = Math.max(1, Math.ceil(words / 1200));
  return Array.from({ length: count }, (_, i) => Math.floor(words / count) + (i < words % count ? 1 : 0));
};
export const proseDocument = (text: string) => ({ type: "doc", content: text.split(/\n\s*\n/).filter(Boolean).map(p => ({ type: "paragraph", content: [{ type: "text", text: p.trim() }] })) });
export const suggestedNames = (text: string, existing: string[]) => [...new Set(text.match(/\b[\p{Lu}][\p{L}’'-]+(?:\s+[\p{Lu}][\p{L}’'-]+){0,2}\b/gu) ?? [])].filter(n => !existing.includes(n) && wordCount(n) <= 3).slice(0, 12);