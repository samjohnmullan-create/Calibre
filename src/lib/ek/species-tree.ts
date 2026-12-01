/**
 * Species hierarchy: a variant (race, subspecies, breed…) is its own species entry linked to its
 * parent by one canonical `variant_of` relationship (source = variant, target = parent).
 * Nothing is copied: variants read empty traits live from their ancestors and anything they
 * record themselves overrides. Pure helpers, tested in src/test/species-tree.test.ts.
 */
import type { Property } from "./api";
import { DEEP_PREFIX } from "./deep-dive";

export const VARIANT_REL = "variant_of";
/** Optional label for what kind of branch a variant is. Internal key, so it never shows as a loose fact. */
export const VARIANT_KIND_KEY = "_species_variant_kind";
export const VARIANT_KINDS = [
  { value: "variant", label: "Variant" },
  { value: "race", label: "Race" },
  { value: "subspecies", label: "Subspecies" },
  { value: "breed", label: "Breed" },
  { value: "strain", label: "Strain" },
  { value: "lineage", label: "Lineage" },
] as const;
export type VariantKind = (typeof VARIANT_KINDS)[number]["value"];

export interface SpeciesLike {
  id: string;
  name: string;
  type?: string;
  summary?: string | null;
  properties?: unknown;
}
export interface RelLike {
  source_id: string;
  target_id: string;
  rel_type: string;
  created_at?: string | null;
}
export interface SpeciesNode<T extends SpeciesLike> {
  entry: T;
  children: SpeciesNode<T>[];
  depth: number;
}

const norm = (s: string) => s.trim().toLowerCase();
function props(value: unknown): Property[] {
  return Array.isArray(value)
    ? value.filter(
        (p): p is Property => p != null && typeof p.key === "string" && typeof p.value === "string",
      )
    : [];
}
const fact = (value: unknown, key: string) =>
  props(value).find((p) => norm(p.key) === norm(key))?.value ?? "";

export function variantKind(properties: unknown): VariantKind | undefined {
  const raw = norm(fact(properties, VARIANT_KIND_KEY));
  return VARIANT_KINDS.find((k) => k.value === raw)?.value;
}
export function variantKindLabel(properties: unknown): string {
  const kind = variantKind(properties);
  return VARIANT_KINDS.find((k) => k.value === kind)?.label ?? "Variant";
}

/**
 * child id → parent id, from `variant_of` links between species in `ids`. A species has at most one
 * parent (the earliest link wins) and any link that would close a cycle is ignored, so the result is
 * always a forest.
 */
export function speciesParents(
  rels: readonly RelLike[],
  ids: ReadonlySet<string>,
): Map<string, string> {
  const parents = new Map<string, string>();
  const links = rels
    .filter(
      (r) =>
        r.rel_type === VARIANT_REL &&
        r.source_id !== r.target_id &&
        ids.has(r.source_id) &&
        ids.has(r.target_id),
    )
    .sort(
      (a, b) =>
        (a.created_at ?? "").localeCompare(b.created_at ?? "") ||
        a.source_id.localeCompare(b.source_id) ||
        a.target_id.localeCompare(b.target_id),
    );
  for (const link of links) {
    if (parents.has(link.source_id)) continue;
    // Walking up from the proposed parent must never reach the child.
    let cursor: string | undefined = link.target_id,
      cycle = false;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      if (cursor === link.source_id) {
        cycle = true;
        break;
      }
      seen.add(cursor);
      cursor = parents.get(cursor);
    }
    if (!cycle) parents.set(link.source_id, link.target_id);
  }
  return parents;
}

/** Ancestors nearest first (parent, grandparent…). Cycle-safe. */
export function ancestorIds(id: string, parents: ReadonlyMap<string, string>): string[] {
  const out: string[] = [];
  const seen = new Set([id]);
  let cursor = parents.get(id);
  while (cursor && !seen.has(cursor)) {
    out.push(cursor);
    seen.add(cursor);
    cursor = parents.get(cursor);
  }
  return out;
}
export function ancestors<T extends SpeciesLike>(
  id: string,
  parents: ReadonlyMap<string, string>,
  entries: readonly T[],
): T[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  return ancestorIds(id, parents).flatMap((a) => (byId.has(a) ? [byId.get(a)!] : []));
}
/** Every variant below `id`, at any depth. */
export function descendantIds(id: string, parents: ReadonlyMap<string, string>): Set<string> {
  const out = new Set<string>();
  for (const child of parents.keys()) if (ancestorIds(child, parents).includes(id)) out.add(child);
  return out;
}
/** Species that may become this one's parent: not itself and not one of its own variants. */
export function parentOptions<T extends SpeciesLike>(
  id: string,
  species: readonly T[],
  parents: ReadonlyMap<string, string>,
): T[] {
  const below = descendantIds(id, parents);
  return species
    .filter((s) => s.id !== id && !below.has(s.id))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Roots (no parent, or a parent the caller cannot see) first, variants nested; alphabetical at every level. */
export function buildSpeciesTree<T extends SpeciesLike>(
  species: readonly T[],
  parents: ReadonlyMap<string, string>,
): SpeciesNode<T>[] {
  const ids = new Set(species.map((s) => s.id));
  const kids = new Map<string, T[]>();
  for (const s of species) {
    const p = parents.get(s.id);
    if (p && ids.has(p)) kids.set(p, [...(kids.get(p) ?? []), s]);
  }
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  const grow = (entry: T, depth: number, seen: Set<string>): SpeciesNode<T> => {
    const next = new Set(seen).add(entry.id);
    const children = (kids.get(entry.id) ?? [])
      .filter((c) => !next.has(c.id))
      .sort(byName)
      .map((c) => grow(c, depth + 1, next));
    return { entry, children, depth };
  };
  return species
    .filter((s) => {
      const p = parents.get(s.id);
      return !p || !ids.has(p);
    })
    .sort(byName)
    .map((s) => grow(s, 0, new Set()));
}

export function countVariants<T extends SpeciesLike>(node: SpeciesNode<T>): number {
  return node.children.reduce((n, c) => n + 1 + countVariants(c), 0);
}

/**
 * Search keeps a node when it or any variant below it matches, so a matching variant is always shown
 * under its parents. `expand` holds the ids that must be open to reveal every match.
 */
export function filterSpeciesTree<T extends SpeciesLike>(
  tree: SpeciesNode<T>[],
  query: string,
): { tree: SpeciesNode<T>[]; matches: Set<string>; expand: Set<string> } {
  const q = norm(query);
  const matches = new Set<string>(),
    expand = new Set<string>();
  if (!q) return { tree, matches, expand };
  const hit = (e: T) =>
    [e.name, e.summary ?? "", variantKind(e.properties) ? variantKindLabel(e.properties) : ""].some(
      (t) => t.toLowerCase().includes(q),
    );
  const walk = (node: SpeciesNode<T>): SpeciesNode<T> | null => {
    const children = node.children.map(walk).filter((c): c is SpeciesNode<T> => c !== null);
    const self = hit(node.entry);
    if (self) matches.add(node.entry.id);
    if (children.length) expand.add(node.entry.id);
    // A matching parent keeps all of its variants visible so the branch still reads as a family.
    return self
      ? {
          ...node,
          children: children.length ? mergeChildren(node.children, children) : node.children,
        }
      : children.length
        ? { ...node, children }
        : null;
  };
  return { tree: tree.map(walk).filter((n): n is SpeciesNode<T> => n !== null), matches, expand };
}
function mergeChildren<T extends SpeciesLike>(
  all: SpeciesNode<T>[],
  filtered: SpeciesNode<T>[],
): SpeciesNode<T>[] {
  const byId = new Map(filtered.map((c) => [c.entry.id, c]));
  return all.map((c) => byId.get(c.entry.id) ?? c);
}

/** Internal bookkeeping and artwork never pass down; neither do deep-dive boxes, which inherit through deep-dive.ts. */
const NOT_INHERITED = new Set(
  [
    "figure image",
    "clothing image",
    "clothing base figure",
    "banner image",
    "banner design",
    "token image",
    "token style",
    "exports",
    "race",
  ].map(norm),
);
const EXCLUSIONS = "_species_trait_exclusions";
function exclusions(properties: unknown): Set<string> {
  try {
    const v = JSON.parse(fact(properties, EXCLUSIONS) || "[]");
    return new Set(
      Array.isArray(v) ? v.filter((s): s is string => typeof s === "string").map(norm) : [],
    );
  } catch {
    return new Set();
  }
}
function inheritable(p: Property): boolean {
  const key = p.key.trim(),
    value = p.value.trim();
  if (
    !key ||
    !value ||
    key.startsWith("_") ||
    key.startsWith(DEEP_PREFIX) ||
    NOT_INHERITED.has(norm(key))
  )
    return false;
  return (
    !/^(?:https?:\/\/|data:image\/)/i.test(value) &&
    !/^[\w/.-]+\.(?:png|webp|jpe?g|gif|svg)$/i.test(value)
  );
}

export interface InheritedTrait extends Property {
  source: string;
  sourceId: string;
}
/**
 * Traits a variant reads from its ancestors (nearest ancestor wins). Anything the variant records
 * itself, or has explicitly cleared via the shared species-trait exclusion list, is not inherited.
 */
export function inheritedVariantTraits(
  own: unknown,
  chain: readonly SpeciesLike[],
): InheritedTrait[] {
  const mine = new Set(
    props(own)
      .filter((p) => p.value.trim())
      .map((p) => norm(p.key)),
  );
  const cleared = exclusions(own);
  const out = new Map<string, InheritedTrait>();
  for (const ancestor of chain) {
    for (const p of props(ancestor.properties)) {
      const k = norm(p.key);
      if (!inheritable(p) || mine.has(k) || cleared.has(k) || out.has(k)) continue;
      out.set(k, { key: p.key, value: p.value, source: ancestor.name, sourceId: ancestor.id });
    }
  }
  return [...out.values()];
}

/** A species as its variants and linked characters see it: own facts plus everything inherited from ancestors. */
export function effectiveSpecies<T extends SpeciesLike>(
  entry: T,
  chain: readonly SpeciesLike[],
): T {
  if (!chain.length) return entry;
  const inherited = inheritedVariantTraits(entry.properties, chain).map(({ key, value }) => ({
    key,
    value,
  }));
  return inherited.length
    ? { ...entry, properties: [...props(entry.properties), ...inherited] }
    : entry;
}
