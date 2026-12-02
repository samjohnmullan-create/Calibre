// @vitest-environment node

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openLoreReviewJobs } from "@/lib/ek/ai/lore-review-jobs.server";
import { reviewSnapshot } from "@/lib/ek/review-queue";
import type { CharacterDraftResult } from "@/lib/ek/character-draft-queue";
import type { LoreReview } from "@/lib/ek/lore-review";

const review: LoreReview = {
  summary: "Reviewed", sections: [], facts: [], mentions: [], entries: [], relationships: [], warnings: [],
};
const input = { projectId: "world", entryId: "entry", name: "World", snapshot: "original" };

describe("persistent review queue", () => {
  let dir: string;
  let dbPath: string;
  let time: number;
  let store: ReturnType<typeof openLoreReviewJobs<LoreReview>>;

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

  it("restores a new character draft and its remaining fields without a lore entry", () => {
    const charPath = join(dir, "characters.sqlite");
    const draftStore = openLoreReviewJobs<CharacterDraftResult>(charPath, () => time, "character draft");
    const created = draftStore.start("sam", { ...input, entryId: "", snapshot: '{"mode":"create","name":""}' });
    if (!created.ok) throw new Error(created.error);
    expect(draftStore.start("sam", { ...input, entryId: "" }).ok).toBe(false);
    expect(draftStore.rememberCharge(created.job.id, "draft-charge")).toBe(true);
    const review: CharacterDraftResult = { suggestions: [{ id: "name", label: "Name", before: "", value: "Maren" }],
      updatedAt: null, unfilled: ["Food customs"] };
    draftStore.finish(created.job.id, { ok: true, review });
    draftStore.close();

    const reopened = openLoreReviewJobs<CharacterDraftResult>(charPath, () => time, "character draft");
    try {
      expect(reopened.list("sam", "world")).toMatchObject([{ id: created.job.id, entryId: "", status: "ready", review }]);
      expect(reopened.list("other", "world")).toEqual([]);
    } finally { reopened.close(); }
  });

  it("keeps earlier results through retry failures and fences out stale completions", () => {
    const started = store.start("sam", input);
    if (!started.ok) throw new Error(started.error);
    const { id, startedAt } = started.job;
    store.finish(id, { ok: true, review }, startedAt);
    expect(store.beginRetry("other", "world", id, startedAt).ok).toBe(false);
    const retry = store.beginRetry("sam", "world", id, startedAt);
    if (!retry.ok) throw new Error(retry.error);
    expect(store.beginRetry("sam", "world", id, startedAt).ok).toBe(false);
    expect(store.rememberCharge(id, "stale", startedAt)).toBe(false);
    expect(store.rememberCharge(id, "retry-charge", retry.job.startedAt)).toBe(true);
    store.finish(id, { ok: true, review: { ...review, summary: "Stale" } }, startedAt);
    expect(store.list("sam", "world")).toMatchObject([{ status: "running", review }]);
    store.finish(id, { ok: false, error: "Provider failed" }, retry.job.startedAt);
    expect(store.list("sam", "world")).toMatchObject([{ status: "ready", review, error: "Provider failed" }]);
    expect(store.refunds("sam")).toEqual([{ id, ledger: "retry-charge" }]);
    store.settleRefund(id, "retry-charge");
    expect(store.beginRetry("sam", "world", id, retry.job.startedAt).ok).toBe(true);
  });

  it("detects edits with a digest that is stable across object key ordering", async () => {
    const entry = { name: "World", type: "world", summary: "Summary", properties: [], body: { type: "doc", content: [] } };
    const snapshot = await reviewSnapshot(entry);
    expect(snapshot).toMatch(/^[0-9a-f]{64}$/);
    expect(snapshot).toBe(await reviewSnapshot({ ...entry, body: { content: [], type: "doc" } }));
    expect(snapshot).not.toBe(await reviewSnapshot({ ...entry, summary: "Changed" }));
  });
});
