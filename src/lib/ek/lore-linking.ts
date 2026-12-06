export type LinkEntry = { id: string; name: string; type: string; properties?: unknown };
export type LinkChoice = { kind: "entry"; entry: LinkEntry } | { kind: "create"; name: string };

export function normalizedLoreName(name: string) {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

export function duplicateLoreNames(entries: LinkEntry[], name: string) {
  const normalized = normalizedLoreName(name);
  return normalized ? entries.filter((entry) => normalizedLoreName(entry.name) === normalized) : [];
}

export function loreLinkChoices(entries: LinkEntry[], query: string): LinkChoice[] {
  const normalized = normalizedLoreName(query);
  const matches = entries.filter((entry) => normalizedLoreName(entry.name).includes(normalized));
  matches.sort((a, b) => Number(normalizedLoreName(b.name) === normalized) - Number(normalizedLoreName(a.name) === normalized));
  const choices: LinkChoice[] = matches.slice(0, 8).map((entry) => ({ kind: "entry", entry }));
  if (normalized) choices.push({ kind: "create", name: query.trim() });
  return choices;
}