import { describe, expect, it, vi } from "vitest";
import { readAllPages, removeProjectFiles } from "@/lib/ek/pagination";

describe("complete workspace reads", () => {
  it("reads beyond the 1000-row API default without dropping entries", async () => {
    const entries = Array.from({ length: 1501 }, (_, id) => id);
    const read = vi.fn(async (offset: number, size: number) => entries.slice(offset, offset + size));
    expect(await readAllPages(read)).toEqual(entries);
    expect(read).toHaveBeenCalledTimes(4);
  });
  it("rejects a failed later page instead of returning a partial index", async () => {
    await expect(readAllPages(async (offset) => {
      if (offset > 0) throw new Error("read failed");
      return [1, 2];
    }, 2)).rejects.toThrow("read failed");
  });
});

describe("world file cleanup", () => {
  it("removes all paged files and nested folders before completing", async () => {
    const files = Array.from({ length: 1001 }, (_, id) => ({ name: `${id}.webp`, id: `${id}` }));
    const root = [{ name: "artwork", id: null }, { name: "map.webp", id: "map" }];
    const list = vi.fn(async (dir: string, offset: number, size: number) => (dir === "world" ? root : files).slice(offset, offset + size));
    const remove = vi.fn(async (_paths: string[]) => {});
    await removeProjectFiles("world", list, remove);
    const removed = remove.mock.calls.flatMap(([paths]) => paths);
    expect(removed).toHaveLength(1002);
    expect(new Set(removed).size).toBe(1002);
    expect(removed).toContain("world/artwork/1000.webp");
    expect(removed).toContain("world/map.webp");
  });
  it("does not remove files when enumeration fails", async () => {
    const remove = vi.fn();
    await expect(removeProjectFiles("world", async () => { throw new Error("list failed"); }, remove)).rejects.toThrow("list failed");
    expect(remove).not.toHaveBeenCalled();
  });
  it("does not report success after removal fails", async () => {
    await expect(removeProjectFiles("world", async () => [{ name: "map.webp", id: "1" }], async () => { throw new Error("remove failed"); })).rejects.toThrow("remove failed");
  });
});