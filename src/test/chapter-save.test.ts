import { describe, expect, it } from "vitest";
import { serializeChapterWrite, waitForChapterWrites } from "@/lib/ek/chapter-save";

function deferred() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}

describe("chapter save ordering", () => {
  it("cannot let an older full snapshot overwrite a newer one", async () => {
    const gate = deferred();
    const writes: string[] = [];
    const first = serializeChapterWrite("same", async () => {
      await gate.promise;
      writes.push("older");
    });
    const second = serializeChapterWrite("same", async () => { writes.push("newer"); });
    await Promise.resolve();
    expect(writes).toEqual([]);
    gate.release();
    await Promise.all([first, second]);
    expect(writes).toEqual(["older", "newer"]);
  });

  it("does not block saves to a different chapter", async () => {
    const gate = deferred();
    const first = serializeChapterWrite("a", () => gate.promise);
    expect(await serializeChapterWrite("b", async () => "done")).toBe("done");
    gate.release();
    await first;
  });

  it("allows retry after a rejected write", async () => {
    const bad = serializeChapterWrite("retry", async () => { throw new Error("offline"); });
    const retry = serializeChapterWrite("retry", async () => true);
    await expect(bad).rejects.toThrow("offline");
    await expect(retry).resolves.toBe(true);
  });

  it("waits for pending saves before reopening a chapter", async () => {
    const gate = deferred();
    const write = serializeChapterWrite("reopen", () => gate.promise);
    let loaded = false;
    const reopen = waitForChapterWrites("reopen").then(() => { loaded = true; });
    await Promise.resolve();
    expect(loaded).toBe(false);
    gate.release();
    await Promise.all([write, reopen]);
    expect(loaded).toBe(true);
  });
});
