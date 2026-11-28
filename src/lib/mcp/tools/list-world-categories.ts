import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { BUILTIN_TYPES } from "@/lib/ek/lore-types";
import { openWorld, worldIdArg, READ, reply } from "../common";
export default defineTool({
  name: "list_world_categories", title: "List lore categories",
  description: "List the lore types (categories) defined in a world, built-in and custom, with their group, field names and how many accessible entries use each.",
  inputSchema: { project_id: worldIdArg }, annotations: READ,
  handler: async ({ project_id }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const [{ data: types }, { data: rows }] = await Promise.all([
      db.from("lore_types").select("id,key,label,category,fields").eq("project_id", project_id).order("label").limit(500),
      db.from("lore_entries").select("type").eq("project_id", project_id).limit(5000),
    ]);
    const used = new Map<string, number>();
    for (const r of rows ?? []) used.set(r.type, (used.get(r.type) ?? 0) + 1);
    const custom = (types ?? []).map((t) => ({ id: t.id, world_id: project_id, object_type: "lore_category", key: t.key, name: t.label, group: t.category, source: "custom", fields: t.fields ?? [], entry_count: used.get(t.key) ?? 0 }));
    const customKeys = new Set(custom.map((c) => c.key));
    const builtin = BUILTIN_TYPES.filter((b) => !customKeys.has(b.key)).map((b) => ({ id: null, world_id: project_id, object_type: "lore_category", key: b.key, name: b.label, group: b.category, source: "built_in", fields: b.props ?? [], entry_count: used.get(b.key) ?? 0 }));
    const defined = [...custom, ...builtin];
    const known = new Set(defined.map((d) => d.key));
    const undefinedTypes = [...used.entries()].filter(([k]) => !known.has(k)).map(([key, n]) => ({ key, entry_count: n }));
    return reply({ categories: defined, types_in_use_without_definition: undefinedTypes });
  },
});
