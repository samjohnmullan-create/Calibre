import type { Property } from "./api";
import { authoredContextFacts } from "./world-context";

type Field = { key: string; hint?: string; also?: string[] };
const field = (key: string, hint?: string, ...also: string[]): Field => ({ key, hint, also });
const appearance = field(
  "Appearance",
  "Distinctive shape, colours and surface details",
  "Description of appearance",
);
const materials = field(
  "Built from",
  "Slate, timber, red sandstone…",
  "Building materials",
  "Materials",
);
const design = field(
  "Architectural style",
  "Stepped terraces, steep roofs, open courtyards…",
  "Architecture",
  "Architecture & materials",
  "Architecture style",
  "Building style",
  "Style",
);
const fields: Record<string, Field[]> = {
  settlement: [
    field("Population", "8,400 or 12k"),
    design,
    field("Settlement tier", "Hamlet, village, market town, city…", "Settlement type"),
    field(
      "Settlement width (km)",
      "Optional built-up width, e.g. 1.5",
      "Diameter (km)",
      "Width (km)",
      "Settlement diameter (km)",
      "Settlement width",
    ),
    field(
      "Population density (people/km²)",
      "Optional. Default estimate 2,500",
      "Population density",
      "Density (people/km²)",
    ),
    materials,
    field("Defences", "Walls, gates, towers…", "Defenses"),
    field("Strategic position", "River ford, harbour, mountain pass…", "Setting"),
    field("Districts", "Market square, docks, gardens…"),
    field("Current status", "Thriving, abandoned, ruined…", "Condition"),
  ],
  landmark: [
    field("Site type", "Ruins, waterfall, grove…"),
    field("Condition"),
    field("Setting"),
    appearance,
    materials,
    field("Visibility"),
  ],
  road: [
    field("Route kind"),
    field("Surface & condition"),
    field("Tolls & checkpoints"),
    field("Waystations & inns"),
  ],
  biome: [field("Biome kind"), appearance, field("Vegetation"), field("Climate")],
  flora: [appearance, field("Habitat"), field("Size")],
  fauna: [appearance, field("Habitat"), field("Size"), field("Lair & territory")],
  artefact: [field("Form & materials"), appearance, field("Size"), field("Condition")],
  instrument: [field("Instrument type"), appearance, field("Materials"), field("Size")],
};
const norm = (v: string) => v.trim().toLowerCase();
export type PinField = Field & { stored: string; value: string; blocked: boolean };
export function pinFields(type: string, properties: unknown): PinField[] {
  if (!Object.hasOwn(fields, type)) return [];
  const safe = authoredContextFacts(properties);
  const props: Property[] = Array.isArray(properties)
    ? properties.filter((p) => typeof p?.key === "string")
    : [];
  return fields[type].map((f) => {
    const matches = [f.key, ...(f.also ?? [])].map((key) =>
      props.filter((p) => norm(p.key) === norm(key)),
    );
    // Retain the original spelling of a previously saved fact. Never merge two
    // competing versions or overwrite an unrecognised/private value.
    const existing =
      matches.find((group) => group.some((p) => p.value)) ?? matches.find((group) => group.length);
    const old = existing?.[0];
    const blocked =
      (existing?.length ?? 0) > 1 ||
      (!!old && old.value !== "" && !safe.some((p) => p.key === old.key && p.value === old.value));
    return { ...f, stored: old?.key ?? f.key, value: blocked ? "" : (old?.value ?? ""), blocked };
  });
}

export function editedPinProperties(
  original: unknown,
  type: string,
  edits: Readonly<Record<string, string>>,
): Property[] {
  if (original != null && !Array.isArray(original))
    throw Error("Check these fields in the lore editor first.");
  const props: Property[] = [...((original ?? []) as Property[])];
  for (const f of pinFields(type, original)) {
    if (f.blocked || !Object.hasOwn(edits, f.key) || edits[f.key] === f.value) continue;
    const value = edits[f.key].trim();
    if (value && !authoredContextFacts([{ key: f.stored, value }]).length)
      throw Error("Use plain text for " + f.key + ".");
    if (
      value &&
      f.key === "Settlement width (km)" &&
      !/^(?:\d+\.?\d*|\.\d+)\s*(?:km)?$/i.test(value)
    )
      throw Error("Enter the built-up width in kilometres.");
    if (
      value &&
      f.key === "Settlement width (km)" &&
      !(parseFloat(value) > 0 && Number.isFinite(parseFloat(value)))
    )
      throw Error("Enter a positive settlement width.");
    const index = props.findIndex((p) => p?.key === f.stored);
    if (index < 0) {
      if (value) props.push({ key: f.stored, value });
    } else if (value) props[index] = { ...props[index], value };
    else props.splice(index, 1);
  }
  return props;
}

// Compact image prompts must prefer the same facts the marker shows, even
// when a long record has dozens of other fields before its architecture.
export function mapArtworkFacts(type: string, properties: unknown) {
  const safe = authoredContextFacts(properties);
  const priority = pinFields(type, properties)
    .filter((f) => f.value)
    .map((f) => f.stored);
  const rank = (p: Property) => {
    const i = priority.indexOf(p.key);
    if (i >= 0) return i;
    return /population|tier|type|material|built from|appearance|architecture|style|size|condition|defen[cs]e|colour|habitat/i.test(
      p.key,
    )
      ? 100
      : 101;
  };
  return safe.sort((a, b) => rank(a) - rank(b));
}
