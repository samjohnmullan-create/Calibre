import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, ToolContext } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import { withMcpClient } from "@lovable.dev/mcp-js/testing/server";
import server from "@/lib/mcp";
import createLore from "@/lib/mcp/tools/create-lore-entry";
import updateLore from "@/lib/mcp/tools/update-lore-entry";
import { createWorld, updateWorld } from "@/lib/mcp/tools/worlds";
import { canWriteLore, openOwnedWorld } from "@/lib/mcp/access";
import { appendBody, mergeFacts, validateFacts } from "@/lib/mcp/lore-write";

const mock = vi.hoisted(() => ({ db: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock("@/lib/mcp/supabase", () => ({ supabaseForUser: vi.fn(async () => mock.db) }));
const user = "11111111-1111-4111-8111-111111111111";
const world = "22222222-2222-4222-8222-222222222222";
const entry = "33333333-3333-4333-8333-333333333333";
const principal = { sub: user, claims: { sub: user }, issuer: "https://auth.invalid", resource: "https://app.invalid/mcp", acceptedAudiences: ["authenticated"], scopes: [] };
const auth = new AuthContext({ type: "oauth", principal, bearer: { token: "test-only" } });
const ctx = new ToolContext({ type: "oauth", principal, bearer: { token: "test-only" } }, undefined, { canWriteLore: true });
const updateInput = { project_id: world, entry_id: entry, expected_updated_at: "2026-11-19T00:00:00Z", name: "Vale", summary: undefined, tags: undefined, properties: undefined, append_text: undefined };
function query(data: unknown) {
  const q = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(async () => ({ data, error: null })) };
  q.select.mockReturnValue(q); q.eq.mockReturnValue(q); return q;
}
beforeEach(() => { vi.clearAllMocks(); mock.db.rpc.mockResolvedValue({ data: true, error: null }); });

describe("admin-only assistant writing", () => {
  it("loads role using verified caller identity, not tool input", async () => {
    expect(await canWriteLore(auth)).toBe(true);
    expect(mock.db.rpc).toHaveBeenCalledWith("has_role", { _user_id: user, _role: "admin" });
  });
  it("rejects ordinary users even when a stale catalog context says writing is allowed", async () => {
    mock.db.rpc.mockResolvedValue({ data: false, error: null });
    await expect(createLore.handler({ project_id: world, entry_id: entry, type: "region", name: "Vale", summary: "", tags: [], properties: [], text: "" }, ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("rejects updates for ordinary users", async () => {
    mock.db.rpc.mockResolvedValue({ data: false, error: null });
    await expect(updateLore.handler(updateInput, ctx)).rejects.toThrow("administrators");
  });
  it("rejects other people's worlds even for administrators", async () => {
    const q = query(null); mock.db.from.mockReturnValue(q);
    await expect(openOwnedWorld(auth, world)).rejects.toThrow("worlds you own");
    expect(q.eq).toHaveBeenCalledWith("owner_id", user);
    expect(q.eq).toHaveBeenCalledWith("id", world);
  });
  it("fails closed if role lookup fails", async () => {
    mock.db.rpc.mockResolvedValue({ data: null, error: {} });
    await expect(canWriteLore(auth)).rejects.toThrow("Could not check");
  });
  it("prevents updates from overwriting newer saved lore", async () => {
    mock.db.from.mockReturnValueOnce(query({ id: world })).mockReturnValueOnce(query({ updated_at: "2026-11-19T01:00:00Z" }));
    await expect(updateLore.handler(updateInput, ctx)).rejects.toThrow("changed");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("creates worlds using the authenticated owner and handles a duplicate request", async () => {
    const saved = { id: world, name: "Vale", template: "world" };
    const insert = { ...query(null), insert: vi.fn(), single: vi.fn(async () => ({ data: null, error: { code: "23505" } })) };
    insert.select.mockReturnValue(insert); insert.insert.mockReturnValue(insert);
    const existing = query(saved);
    mock.db.from.mockReturnValueOnce(query(null)).mockReturnValueOnce(insert).mockReturnValueOnce(existing);
    const result = await createWorld.handler({ world_id: world, name: "Vale", template: "world", description: undefined }, ctx);
    expect(insert.insert).toHaveBeenCalledWith({ id: world, owner_id: user, name: "Vale", template: "world", description: undefined });
    expect(existing.eq).toHaveBeenCalledWith("owner_id", user);
    expect(result.structuredContent).toMatchObject({ world: saved, already_exists: true });
  });
  it("rejects world creation if admin rights were revoked after tool discovery", async () => {
    mock.db.rpc.mockResolvedValue({ data: false, error: null });
    await expect(createWorld.handler({ world_id: world, name: "Vale", template: "world", description: undefined }, ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("rejects a stale world update", async () => {
    mock.db.from.mockReturnValueOnce(query({ id: world })).mockReturnValueOnce(query({ updated_at: "2026-11-19T01:00:00Z" }));
    await expect(updateWorld.handler({ project_id: world, expected_updated_at: "2026-11-19T00:00:00Z", name: "Vale", description: undefined }, ctx)).rejects.toThrow("changed");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("preserves existing secret sections and mentions when appending text", () => {
    const body = { type: "doc", content: [{ type: "secret", content: [{ type: "text", text: "Hidden" }] }, { type: "mention", attrs: { id: entry } }] };
    expect(appendBody(body, "New lore")).toEqual({ type: "doc", content: [...body.content, { type: "paragraph", content: [{ type: "text", text: "New lore" }] }] });
  });
  it("merges authored facts without erasing artwork or other facts", () => {
    expect(mergeFacts([{ key: "Climate", value: "Cold" }, { key: "banner_path", value: "private.webp" }, { key: "Terrain", value: "Hills" }], [{ key: "Climate", value: "Warm" }])).toEqual([{ key: "banner_path", value: "private.webp" }, { key: "Terrain", value: "Hills" }, { key: "Climate", value: "Warm" }]);
    expect(() => validateFacts([{ key: "banner_path", value: "replace" }])).toThrow("system properties");
  });
});

describe("actual tools/list discovery", () => {
  afterEach(() => vi.unstubAllEnvs());
  for (const admin of [false, true]) it(`advertises ${admin ? 47 : 23} tools for ${admin ? "admin" : "ordinary"} callers`, async () => {
    vi.stubEnv("CALIBRE_MCP_PAID_GENERATION", "false");
    // Isolate catalog filtering from the unchanged OAuth verifier; no public route is created.
    const handler = createTanStackMcpHandler({ ...server, auth: undefined, createAppContext: async () => ({ canWriteLore: admin }) });
    const names = await withMcpClient({ endpoint: "https://app.invalid/mcp", handler: request => handler({ request }) }, async client => {
      const tools = (await client.listTools()).tools.map(t => t.name);
      if (!admin) {
        await expect(client.callTool({ name: "create_lore_entry", arguments: { project_id: world, entry_id: entry, type: "region", name: "Vale", summary: "", tags: [], properties: [] } })).rejects.toThrow("not found");
      }
      return tools;
    });
    expect(names).toHaveLength(admin ? 47 : 23);
    expect(names).toContain("get_lore_entry");
    for (const name of ["list_image_models","get_model_cost","get_system_health","list_gallery","get_generation_status"]) expect(names.includes(name)).toBe(admin);
    for (const name of ["generate_artwork","generate_transparent_asset","generate_reference_sheet","edit_image","generate_outfit"]) expect(names).not.toContain(name);
    expect(names.includes("create_lore_entry")).toBe(admin);
    expect(names.includes("update_lore_entry")).toBe(admin);
    for (const name of ["create_world", "update_world", "create_relationship", "update_relationship", "create_map", "update_map", "create_manuscript", "update_manuscript", "create_chapter", "update_chapter", "create_calendar", "update_calendar", "create_timeline_event", "update_timeline_event", "get_entry_image", "upload_entry_image", "upload_gallery_image"]) expect(names.includes(name)).toBe(admin);
  });
  it("advertises paid tools only for administrators when enabled", async () => {
    vi.stubEnv("CALIBRE_MCP_PAID_GENERATION","true");
    for(const admin of [false,true]) {
      const handler=createTanStackMcpHandler({...server,auth:undefined,createAppContext:async()=>({canWriteLore:admin})});
      const names=await withMcpClient({endpoint:"https://app.invalid/mcp",handler:request=>handler({request})},async client=>(await client.listTools()).tools.map(t=>t.name));
      expect(names).toHaveLength(admin?52:23);
      for(const name of ["generate_artwork","generate_transparent_asset","generate_reference_sheet","edit_image","generate_outfit"]) expect(names.includes(name)).toBe(admin);
    }
  });
});
