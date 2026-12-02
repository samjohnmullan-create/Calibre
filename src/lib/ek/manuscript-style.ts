import { z } from "zod";

export const styleFields = {
  genre: "Primary genre",
  blend: "Secondary genre",
  conventions: "Genre preferences",
  viewpoint: "Viewpoint",
  tense: "Tense",
  distance: "Narrative distance",
  voice: "Prose style",
  preferences: "Writing preferences",
  secrets: "Reader knowledge and secrets",
} as const;
export const profileSchema = z.object({
  genre: z.string(),
  blend: z.string(),
  conventions: z.string(),
  viewpoint: z.string(),
  tense: z.string(),
  distance: z.string(),
  voice: z.string(),
  preferences: z.string(),
  secrets: z.string(),
  lore: z.array(z.string().uuid()).max(30),
});
export type Profile = z.infer<typeof profileSchema>;
export const blankProfile: Profile = {
  genre: "",
  blend: "",
  conventions: "",
  viewpoint: "",
  tense: "",
  distance: "",
  voice: "",
  preferences: "",
  secrets: "",
  lore: [],
};
export function readProfile(text?: string) {
  if (!text) return blankProfile;
  const result = profileSchema.safeParse(JSON.parse(text));
  if (!result.success) throw new Error("This voice profile could not be read.");
  return result.data;
}
