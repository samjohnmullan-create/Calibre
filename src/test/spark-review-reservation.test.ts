// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { startChargedReviewJob } from "@/lib/ek/ai/lore-review-runner.server";
import { createPostgresReviewStore } from "@/lib/ek/ai/postgres-review-jobs.server";

const { legacyReserve, refund } = vi.hoisted(() => ({
  legacyReserve: vi.fn(async () => "legacy-ledger"), refund: vi.fn(async () => true),
}));
vi.mock("@/lib/ek/ai/coins.server", () => ({
  sparkModeOf: async () => "thinking", reserveCoins: legacyReserve, refundCoins: refund,
}));
const input = { projectId: "world", entryId: "entry", name: "Entry", snapshot: "original" };
const row = { id: "job", project_id: "world", entry_id: "entry", name: "Entry", snapshot: "original",
  started_at: 1000, status: "running", result: null, error: null };

describe("atomic shared Spark reservation", () => {
  it("uses the database reservation and never the legacy charge path", async () => {
    legacyReserve.mockClear();
    const rpc = vi.fn(async (operation: string) => {
      if (operation === "start") return { ok: true, job: row };
      if (operation === "reserve") return { status: "reserved", ledger: "atomic-ledger" };
      if (operation === "refunds") return [];
      return null;
    });
    const store = createPostgresReviewStore<{ summary: string }>("lore", rpc);
    const provider = vi.fn(async () => ({ ok: true as const, review: { summary: "Reviewed" } }));
    expect((await startChargedReviewJob(store, "owner", input, provider)).ok).toBe(true);
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith("finish", "lore", { id: "job", ok: true, review: { summary: "Reviewed" }, attemptAt: 1000 }));
    expect(rpc).toHaveBeenCalledWith("reserve", "lore", { owner: "owner", id: "job", attemptAt: 1000, mode: "thinking" });
    expect(provider).toHaveBeenCalledTimes(1);
    expect(legacyReserve).not.toHaveBeenCalled();
  });
  it("does not call the provider on a stale claim", async () => {
    const rpc = vi.fn(async (operation: string) => {
      if (operation === "start") return { ok: true, job: row };
      if (operation === "reserve") return { status: "stale" };
      if (operation === "refunds") return [];
      return null;
    });
    const provider = vi.fn(async () => ({ ok: true as const, review: {} }));
    await startChargedReviewJob(createPostgresReviewStore("character", rpc), "owner", input, provider);
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith("refunds", "character", { owner: "owner" }));
    expect(provider).not.toHaveBeenCalled();
    expect(rpc.mock.calls.some(([op]) => op === "finish")).toBe(false);
  });
  it("reconciles a committed reservation when the response is lost", async () => {
    refund.mockClear();
    const rpc = vi.fn(async (operation: string) => {
      if (operation === "start") return { ok: true, job: row };
      if (operation === "reserve") throw new Error("response lost");
      if (operation === "refunds") return [{ id: "job", ledger: "atomic-ledger" }];
      return null;
    });
    const provider = vi.fn(async () => ({ ok: true as const, review: {} }));
    await startChargedReviewJob(createPostgresReviewStore("lore", rpc), "owner", input, provider);
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith("settle", "lore", { id: "job", ledger: "atomic-ledger" }));
    expect(refund).toHaveBeenCalledWith("atomic-ledger");
    expect(provider).not.toHaveBeenCalled();
  });
});
