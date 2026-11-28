import { supabase } from "@/integrations/supabase/client";
import { BACKUP_TABLES, remapBackup, type Backup } from "./transfer";

/** Inserts a remapped backup into a world, table by table in dependency order. */
export async function restoreBackup(projectId: string, backup: Backup) {
  const { data: types } = await supabase.from("lore_types").select("key").eq("project_id", projectId);
  const rows = remapBackup(backup, projectId, { existingTypeKeys: (types ?? []).map((t) => t.key) });
  let count = 0;
  for (const t of BACKUP_TABLES) {
    const list = rows[t];
    for (let i = 0; i < list.length; i += 200) {
      const { error } = await supabase.from(t).insert(list.slice(i, i + 200) as never);
      if (error) throw new Error(`${t.replace(/_/g, " ")}: ${error.message}`);
    }
    count += list.length;
  }
  return count;
}

export async function insertNotes(projectId: string, notes: { name: string; type: string; summary: string; text: string; properties: { key: string; value: string }[] }[]) {
  if (!notes.length) return [] as { id: string; name: string }[];
  const { data, error } = await supabase.from("lore_entries").insert(notes.map((n) => ({ project_id: projectId, name: n.name.slice(0, 300), type: n.type, summary: n.summary || null, body_text: n.text, body: n.text ? { type: "doc", content: n.text.split(/\n{2,}/).map((p) => ({ type: "paragraph", content: [{ type: "text", text: p }] })) } : null, properties: n.properties as never }))).select("id,name");
  if (error) throw error;
  return data;
}
