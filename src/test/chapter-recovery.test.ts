import { describe, expect, it } from "vitest";
import { chapterRecoveryKey, clearRecovery, readRecovery, writeRecovery, CHAPTER_RECOVERY_LIMIT } from "@/lib/ek/chapter-recovery";

const valid = (v: unknown): v is string => typeof v === "string";
const copy = (id: string, draft: string) => ({ version: 1 as const, id, savedAt: 1, draft });
function memory() {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); }, removeItem: (key: string) => { map.delete(key); } };
}

describe("chapter recovery", () => {
  it("isolates copies by user, world and chapter", () => {
    const s = memory();
    const key = chapterRecoveryKey("author", "world", "chapter");
    expect(writeRecovery(s, key, copy("1", "unfinished"))).toBe(true);
    expect(readRecovery(s, key, valid)?.draft).toBe("unfinished");
    expect(readRecovery(s, chapterRecoveryKey("other", "world", "chapter"), valid)).toBeNull();
    expect(readRecovery(s, chapterRecoveryKey("author", "other", "chapter"), valid)).toBeNull();
    expect(readRecovery(s, chapterRecoveryKey("author", "world", "other"), valid)).toBeNull();
  });

  it("keeps a newer copy when an older save finishes", () => {
    const s = memory();
    writeRecovery(s, "chapter", copy("old", "one"));
    writeRecovery(s, "chapter", copy("new", "two"));
    expect(clearRecovery(s, "chapter", "old")).toBe(false);
    expect(readRecovery(s, "chapter", valid)?.draft).toBe("two");
    expect(clearRecovery(s, "chapter", "new")).toBe(true);
    expect(readRecovery(s, "chapter", valid)).toBeNull();
  });

  it("rejects malformed records without deleting them", () => {
    const s = memory();
    s.setItem("chapter", "broken");
    expect(readRecovery(s, "chapter", valid)).toBeNull();
    expect(s.getItem("chapter")).toBe("broken");
    s.setItem("chapter", JSON.stringify({ version: 1, id: "one", savedAt: 1, draft: 42 }));
    expect(readRecovery(s, "chapter", valid)).toBeNull();
  });

  it("preserves the previous copy if storage is full or the draft is oversized", () => {
    const s = memory();
    writeRecovery(s, "chapter", copy("old", "one"));
    expect(writeRecovery(s, "chapter", copy("new", "x".repeat(CHAPTER_RECOVERY_LIMIT)))).toBe(false);
    expect(readRecovery(s, "chapter", valid)?.draft).toBe("one");
    const blocked = { ...s, setItem: () => { throw new Error("quota"); } };
    expect(writeRecovery(blocked, "chapter", copy("new", "two"))).toBe(false);
    expect(readRecovery(s, "chapter", valid)?.draft).toBe("one");
  });
});
