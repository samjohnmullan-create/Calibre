import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, READ, reply } from "../common";
export default defineTool({
  name: "list_lore_tags", title: "List lore tags",
  description: "List every tag used on accessible lore in a world with usage counts (scans up to 5000 entries).",
  inputSchema: { project_id: worldIdArg }, annotations: READ,
  handler: async ({ project_id }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const { data } = await db.from("lore_entries").select("tags").eq("project_id", project_id).limit(5000);
    const counts = new Map<string, number>();
    for (const r of data ?? []) for (const t of r.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
    return reply({ tags: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 500).map(([tag, count]) => ({ tag, count })), entries_scanned: data?.length ?? 0 });
  },
});
