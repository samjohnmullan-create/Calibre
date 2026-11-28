import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { relLabel } from "@/lib/ek/lore-types";
import { openWorld, worldIdArg, READ, reply, namesFor, ref, fail } from "../common";
export default defineTool({
  name: "get_lore_relationships", title: "Entry relationships",
  description: "List every relationship touching one lore entry in both directions (outgoing and incoming), plus entries it @mentions and entries that mention it.",
  inputSchema: { project_id: worldIdArg, entry_id: z.string().uuid().describe("Lore entry ID.") }, annotations: READ,
  handler: async ({ project_id, entry_id }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const { data: entry } = await db.from("lore_entries").select("id,name,type,mentions").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (!entry) fail("Entry not found in this world, or you do not have access to it.");
    const [{ data: rels }, { data: backlinks }] = await Promise.all([
      db.from("entity_relationships").select("id,source_id,target_id,rel_type,valid_from,valid_to,notes").eq("project_id", project_id).or(`source_id.eq.${entry_id},target_id.eq.${entry_id}`).limit(300),
      db.from("lore_entries").select("id,name,type").eq("project_id", project_id).contains("mentions", [entry_id]).limit(200),
    ]);
    const names = await namesFor(db, [...(rels ?? []).flatMap((r) => [r.source_id, r.target_id]), ...(entry.mentions ?? [])]);
    return reply({
      entry: { id: entry.id, name: entry.name, type: entry.type },
      relationships: (rels ?? []).map((r) => { const out = r.source_id === entry_id; return { id: r.id, rel_type: r.rel_type, direction: out ? "outgoing" : "incoming", label: relLabel(r.rel_type, !out), other: ref(names, out ? r.target_id : r.source_id), valid_from: r.valid_from, valid_to: r.valid_to, notes: r.notes }; }),
      mentions: (entry.mentions ?? []).slice(0, 200).map((id) => ref(names, id)),
      mentioned_by: (backlinks ?? []).map((b) => ({ id: b.id, name: b.name, type: b.type })),
    });
  },
});
