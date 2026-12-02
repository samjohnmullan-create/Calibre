import type { LinkEntry } from "./lore-linking";

const token = /@\[([^\]\n]+)\]\(([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})\)/gi;

export function writingLinks(text: string) {
  return Array.from(text.matchAll(token), (m) => ({
    label: m[1],
    id: m[2],
    start: m.index!,
    end: m.index! + m[0].length,
  }));
}

export function writingToken(entry: Pick<LinkEntry, "name" | "id">) {
  return `@[${entry.name.replace(/[\]\n]/g, " ")}](${entry.id})`;
}

export function readableWriting(text: string) {
  return text.replace(token, (_match, label: string) => label);
}

export function namedInPassage(name: string, passage: string) {
  if (!name.trim()) return false;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, "iu").test(passage);
}
