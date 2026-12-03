// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createPostgresReviewStore } from "@/lib/ek/ai/postgres-review-jobs.server";

const row = { id: "job", project_id: "world", entry_id: "", name: "Draft", snapshot: "snapshot",
  started_at: "1001", status: "ready", result: { summary: "draft" }, error: null };
describe("shared Spark review store contract", () => {
  it("keeps account, world and queue kind explicit and returns existing draft shape", async () => {
    const rpc = vi.fn(async () => [row]);
    const store = createPostgresReviewStore<{ summary: string }>("character", rpc);
    expect(await store.list("owner", "world")).toEqual([{ id: "job", projectId: "world", entryId: "",
      name: "Draft", snapshot: "snapshot", startedAt: 1001, status: "ready", review: { summary: "draft" }, error: null }]);
    expect(rpc).toHaveBeenCalledWith("list", "character", { owner: "owner", projectId: "world" });
  });
  it("preserves duplicate rejection, attempt fencing and refund identifiers", async () => {
    const rpc = vi.fn(async (operation: string) => operation === "start" ? { ok: false, error: "already running" } : true);
    const store = createPostgresReviewStore("lore", rpc);
    expect(await store.start("owner", { projectId: "world", entryId: "entry", name: "Entry", snapshot: "old" })).toEqual({ ok: false, error: "already running" });
    expect(await store.rememberCharge("job", "ledger", 1001)).toBe(true);
    await store.finish("job", { ok: false, error: "provider failed" }, 1001);
    await store.settleRefund("job", "ledger");
    expect(rpc).toHaveBeenCalledWith("charge", "lore", { id: "job", ledger: "ledger", attemptAt: 1001 });
    expect(rpc).toHaveBeenCalledWith("finish", "lore", { id: "job", ok: false, error: "provider failed", attemptAt: 1001 });
    expect(rpc).toHaveBeenCalledWith("settle", "lore", { id: "job", ledger: "ledger" });
  });
  it("propagates an unavailable database instead of pretending there are no drafts", async () => {
    const store = createPostgresReviewStore("lore", async () => { throw new Error("storage unavailable"); });
    await expect(store.list("owner", "world")).rejects.toThrow("storage unavailable");
  });
});
