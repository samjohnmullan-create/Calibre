import { supportsMusicForge } from "./music-forge";
export type AudioHandoff = { subject?: string; audioTool?: "narration"; book?: string; chapter?: string };
export function handoffId(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value) ? value : undefined;
}
export function parseAudioHandoff(s: Record<string, unknown>): AudioHandoff {
  if (s.studio !== "audio") return {};
  if (s.audioTool === "narration") {
    const book = handoffId(s.book);
    return { audioTool: "narration", book, chapter: book ? handoffId(s.chapter) : undefined };
  }
  return { subject: handoffId(s.subject) };
}
export function subjectAudioTool(type: string) {
  return type === "instrument" ? "instruments" : ["character", "ruler"].includes(type) ? "voices" : supportsMusicForge(type) ? "music" : undefined;
}
export function resolveAudioSubject<T extends { id: string; project_id: string; type: string }>(entries: readonly T[], projectId: string, subject?: string) {
  const entry = entries.find(e => e.id === subject && e.project_id === projectId);
  const tool = entry && subjectAudioTool(entry.type);
  return entry && tool ? { entry, tool } : undefined;
}
