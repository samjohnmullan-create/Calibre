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
/** Existing storage key; the older free-text injury notes now live with markings. */
export const LEGACY_SCAR_NOTES_KEY = "Deep dive · vitals · scars";
export const supplementalAppearanceFields = identityFields.filter(f=>f.key!=="_identity_marks");
export function markingEditorOwnsDeepField(type:string,pack:string,field:string):boolean {
  return (type==="character"||type==="ruler")&&"Deep dive · "+pack+" · "+field===LEGACY_SCAR_NOTES_KEY;
}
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
  return paths.length ? pinned : sources.filter(source => !source.path.includes("/reference-sheet-") && !source.label.startsWith("Reference sheet · ") && !source.path.includes("/evolution-") && !source.label.startsWith("Life stage · "));
}


export type IdentitySlot = typeof identitySlots[number]["key"];
/** One view per paid request, with an explicit source and a single subject. */
export function identityViewDirection(slot: IdentitySlot): { brief: string; framing: "headshot" | "full body"; pose: "facing forward" | "side profile" | "automatic" } {
  const common = "Canonical character reference photograph. One subject, neutral plain studio background, even lighting, consistent age and physical appearance from the selected image and lore. No collage, labels or props. Keep existing canonical attire where described; otherwise simple neutral attire.";
  switch (slot) {
    case "_identity_face": return { brief: common + " Straight-on headshot, entire head visible, neutral expression, clear facial features.", framing:"headshot", pose:"facing forward" };
    case "_identity_body": return { brief: common + " Front-facing full-length view, relaxed standing posture appropriate to the character's anatomy. Entire silhouette visible from head to feet, including feet and shoes, with generous margin.", framing:"full body", pose:"facing forward" };
    case "_identity_profile": return { brief: common + " Exact 90-degree side profile, entire silhouette visible, no three-quarter turn. Leave generous margin around the head and feet.", framing:"full body", pose:"side profile" };
    case "_identity_back": return { brief: common + " Full-length rear view, facing completely away from the camera, back of head and back of body visible, no turning to look at the viewer. Entire silhouette including feet in frame.", framing:"full body", pose:"automatic" };
  }
}
