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

/** Resolve linked IDs first. A name shared by two entries is insufficient evidence
 * to add another reference, even when that entry was mentioned elsewhere. */
export function manuscriptSceneEntries<T extends { id: string; name: string }>(
  entries: T[], orderedIds: string[], passageIds: string[], defaults: (string | null)[], text: string,
): T[] {
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const counts = new Map<string, number>();
  const nameKey = (name: string) => name.trim().normalize("NFKC").toLowerCase();
  for (const entry of entries) {
    const key = nameKey(entry.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const explicit = new Set(passageIds);
  const explicitNames = new Set(entries.filter(e => explicit.has(e.id)).map(e => nameKey(e.name)));
  return orderedIds.flatMap(id => {
    const entry = byId.get(id);
    if (!entry) return [];
    if (explicit.has(id)) return [entry];
    const key = nameKey(entry.name);
    if (explicitNames.has(key)) return [];
    return defaults.includes(id) || (counts.get(key) === 1 && namedInPassage(entry.name, text)) ? [entry] : [];
  });
}
