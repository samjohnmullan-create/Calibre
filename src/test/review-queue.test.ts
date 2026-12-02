// @vitest-environment node

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openLoreReviewJobs } from "@/lib/ek/ai/lore-review-jobs.server";
import { reviewSnapshot } from "@/lib/ek/review-queue";
import type { LoreReview } from "@/lib/ek/lore-review";

const review: LoreReview = {
  summary: "Reviewed", sections: [], facts: [], mentions: [], entries: [], relationships: [], warnings: [],
};
const input = { projectId: "world", entryId: "entry", name: "World", snapshot: "original" };

describe("persistent review queue", () => {
  let dir: string;
  let dbPath: string;
  let time: number;
  let store: ReturnType<typeof openLoreReviewJobs>;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "calibre-review-"));
    dbPath = join(dir, "reviews.sqlite");
    time = 1000;
    store = openLoreReviewJobs(dbPath, () => time);
  });

  afterEach(() => {
    store.close();
    rmSync(dir, { force: true, recursive: true });
  });

  it("restores the result after reconnecting and isolates it by account and world", () => {
    const started = store.start("sam", input);
    if (!started.ok) throw new Error(started.error);
    expect(store.clear("sam", "world", started.job.id)).toBe(false);
    expect(store.rememberCharge(started.job.id, "charge")).toBe(true);
    store.finish(started.job.id, { ok: true, review });
    store.close();
    store = openLoreReviewJobs(dbPath, () => time);

    expect(store.list("sam", "world")).toMatchObject([{
      id: started.job.id, status: "ready", review, snapshot: "original",
    }]);
    expect(store.list("another-user", "world")).toEqual([]);
    expect(store.list("sam", "another-world")).toEqual([]);
    expect(store.clear("another-user", "world", started.job.id)).toBe(false);
    expect(store.clear("sam", "another-world", started.job.id)).toBe(false);
    expect(store.refunds("sam")).toEqual([]);
    expect(store.start("sam", input)).toMatchObject({ ok: false, error: expect.stringContaining("completed") });
    expect(store.clear("sam", "world", started.job.id)).toBe(true);
    expect(store.list("sam", "world")).toEqual([]);
  });

  it("rejects duplicate starts across connections and records interrupted charges for refund", () => {
    const started = store.start("sam", input);
    if (!started.ok) throw new Error(started.error);
    expect(store.rememberCharge(started.job.id, "charge")).toBe(true);

    const second = openLoreReviewJobs(dbPath, () => time);
    try {
      expect(second.start("sam", input)).toMatchObject({ ok: false, error: expect.stringContaining("already running") });
      time += 6 * 60 * 1000;
      expect(second.list("sam", "world")).toMatchObject([{ status: "failed", error: expect.stringContaining("interrupted") }]);
      expect(second.refunds("sam")).toEqual([{ id: started.job.id, ledger: "charge" }]);
      expect(second.start("sam", input)).toMatchObject({ ok: false, error: expect.stringContaining("refunded") });
      second.settleRefund(started.job.id, "charge");
      expect(second.start("sam", input)).toMatchObject({ ok: true });
      store.finish(started.job.id, { ok: true, review });
      expect(second.list("sam", "world")).toMatchObject([{ status: "running" }]);
    } finally {
      second.close();
    }
  });

  it("detects edits with a digest that is stable across object key ordering", async () => {
    const entry = { name: "World", type: "world", summary: "Summary", properties: [], body: { type: "doc", content: [] } };
    const snapshot = await reviewSnapshot(entry);
    expect(snapshot).toMatch(/^[0-9a-f]{64}$/);
    expect(snapshot).toBe(await reviewSnapshot({ ...entry, body: { content: [], type: "doc" } }));
    expect(snapshot).not.toBe(await reviewSnapshot({ ...entry, summary: "Changed" }));
  });
});
