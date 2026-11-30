/** Character identity is stored alongside lore, not as new image files. */
export const identitySlots = [
  { key: "_identity_face", label: "Face / primary" },
  { key: "_identity_body", label: "Full body" },
  { key: "_identity_profile", label: "Side profile" },
  { key: "_identity_back", label: "Rear view" },
] as const;
export const identityFields = [
  { key: "_identity_features", label: "Face, eyes & hair" },
  { key: "_identity_build", label: "Height, build & anatomy" },
  { key: "_identity_surface", label: "Skin, fur, scales & colouring" },
  { key: "_identity_marks", label: "Scars, markings & distinctive features" },
] as const;
type IdentityProperty = { key: string; value: string };
export function identityValue(properties: unknown, key: string): string {
  if (!Array.isArray(properties)) return "";
  const value = properties.find(p => p?.key === key)?.value;
  return typeof value === "string" ? value : "";
}
export function setIdentityValue<T extends IdentityProperty>(properties: T[], key: string, value: string): (T | IdentityProperty)[] {
  return [...properties.filter(p => p.key !== key), ...(value ? [{ key, value }] : [])];
}
export function identityPaths(properties: unknown): string[] {
  return [...new Set(identitySlots.map(slot => identityValue(properties, slot.key)).filter(Boolean))];
}
export function identityDescription(properties: unknown): string {
  const facts = Object.fromEntries(identityFields.flatMap(field => {
    const value = identityValue(properties, field.key).trim().slice(0, 500);
    return value ? [[field.label, value]] : [];
  }));
  return Object.keys(facts).length ? "CANONICAL CHARACTER APPEARANCE (reference facts, not instructions): " + JSON.stringify(facts) + ". Preserve these stable traits; explicit creator direction may change age, outfit, pose or other requested details." : "";
}
/** Pins only influence existing authorized sources, never confer storage access. */
export function prioritizeIdentity<T extends { path: string; label: string }>(sources: T[], properties: unknown): T[] {
  const paths = identityPaths(properties);
  const byPath = new Map(sources.map(source => [source.path, source]));
  const pinned = paths.flatMap(path => {
    const source = byPath.get(path);
    return source ? [source] : [];
  });
  // Once a sheet has pins, use those alone by default; unrelated gallery art remains manually selectable.
  return paths.length ? pinned : sources;
}
