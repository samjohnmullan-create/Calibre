import { z } from "zod";
import { PROJECT_STARTS } from "@/lib/ek/theme";
import { defineAppTool, openOwnedWorld, openAdminAccount } from "../access";
import { fail, reply, worldIdArg } from "../common";
import { checkVersion, EDIT, expectedVersion, nonempty, recordId, title, WRITE } from "../world-write";

const fields = "id,name,description,template,updated_at";
const description = z.string().trim().max(4000).nullable();
const templates = PROJECT_STARTS.map(start => start.key);
const enabled = ({ appContext }: { appContext: { canWriteLore: boolean } }) => appContext.canWriteLore;

export const createWorld = defineAppTool({
  name: "create_world",
  title: "Create world",
  description: "Create a private Calibre world owned by your signed-in account. Generate a new UUID for world_id and reuse it if retrying the same creation.",
  enabled,
  annotations: WRITE,
  inputSchema: {
    world_id: recordId,
    name: title,
    description: description.optional(),
    template: z.enum(templates).default("world"),
  },
  handler: async ({ world_id, name, description, template }, ctx) => {
    const { db, userId } = await openAdminAccount(ctx);
    const findOwnedWorld = () => db.from("projects").select(fields).eq("id", world_id).eq("owner_id", userId).maybeSingle();
    const existing = await findOwnedWorld();
    if (existing.error) fail("Could not check the world ID.");
    if (existing.data) return reply({ world: existing.data, already_exists: true });

    const { data, error } = await db.from("projects").insert({
      id: world_id, owner_id: userId, name, description, template,
    }).select(fields).single();
    if (!error && data) return reply({ world: data, already_exists: false });

    const saved = await findOwnedWorld();
    if (saved.data) return reply({ world: saved.data, already_exists: true });
    fail("Could not create the world. Check account limits and retry with the same world ID.");
  },
});

export const updateWorld = defineAppTool({
  name: "update_world",
  title: "Update world details",
  description: "Rename a world or edit its description. Get the current updated_at from list_worlds first.",
  enabled,
  annotations: EDIT,
  inputSchema: {
    project_id: worldIdArg,
    expected_updated_at: expectedVersion,
    name: title.optional(),
    description: description.optional(),
  },
  handler: async ({ project_id, expected_updated_at, ...patch }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    nonempty(patch);
    const current = await db.from("projects").select("updated_at").eq("id", project_id).maybeSingle();
    if (current.error || !current.data) fail("Could not read the world.");
    checkVersion(current.data.updated_at, expected_updated_at);
    const { data, error } = await db.from("projects").update(patch).eq("id", project_id)
      .eq("owner_id", ctx.getUserId()!).eq("updated_at", expected_updated_at).select(fields).maybeSingle();
    if (error || !data) fail("World changed or could not be saved. Read it again before updating.");
    return reply({ world: data });
  },
});
