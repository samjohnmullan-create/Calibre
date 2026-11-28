import type { LoreEntry } from "./api";

export function mapIdentityFromLore(entry: Pick<LoreEntry, "id" | "name" | "summary" | "realm_id" | "type">) {
  return { loreId: entry.id, name: entry.name, description: entry.summary ?? "", realmId: entry.realm_id ?? "", createLore: false, scale: entry.type === "world" ? "world" : entry.type };
}