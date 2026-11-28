// Sovereign colours: a territory linked to a realm (kingdom/faction/house) takes that realm's colour,
// read from a "Colour"/"Color" property on its lore, else a stable colour derived from the realm id.
export const REALM_TYPES = ["kingdom", "faction", "house"] as const;
const PALETTE = ["#b8452f", "#2f6fb8", "#3d8f4f", "#c99a2e", "#7a4fa0", "#2f9a9a", "#a0582f", "#8a8f2f", "#b83f7a", "#4f5fa0"];
type P = { key?: string; label?: string; value?: unknown };
export function isRealm(type: string | undefined | null) { return !!type && (REALM_TYPES as readonly string[]).includes(type); }
export function realmColor(e: { id: string; properties?: unknown }): string {
  const props = Array.isArray(e.properties) ? (e.properties as P[]) : [];
  const c = props.find((p) => /^colou?r$/i.test(String(p.label ?? p.key ?? "")))?.value;
  if (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c.trim())) return c.trim();
  let h = 0; for (const ch of e.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
