import type { CharacterDraftMode, CharacterSuggestion } from "./character-draft";

export type CharacterDraftResult = {
  suggestions: CharacterSuggestion[];
  updatedAt: string | null;
  unfilled: string[];
  remaining?: { id: string; label: string; section?: string }[];
};
export type CharacterDraftDetails = {
  mode: CharacterDraftMode;
  name: string;
  speciesId?: string;
};
export type CharacterDraftJob = {
  id: string;
  entryId: string | null;
  name: string;
  startedAt: number;
  status: "running" | "ready" | "failed";
  error?: string | null;
};
export const characterDraftJobsKey = (projectId: string, owner: string | null) =>
  ["character-draft-jobs", projectId, owner] as const;
