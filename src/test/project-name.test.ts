import { describe, expect, it } from "vitest";
import { checkProjectName, PROJECT_NAME_MAX } from "@/lib/ek/project-name";

describe("world rename validation", () => {
  it("trims and collapses whitespace, including pasted newlines", () => {
    expect(checkProjectName("  The   Shattered\n Isles\t")).toEqual({
      ok: true,
      name: "The Shattered Isles",
    });
  });
  it("rejects blank names", () => {
    for (const raw of ["", "   ", "\n\t"]) expect(checkProjectName(raw).ok).toBe(false);
  });
  it("rejects names over the limit and accepts the limit exactly", () => {
    expect(checkProjectName("a".repeat(PROJECT_NAME_MAX)).ok).toBe(true);
    const over = checkProjectName("a".repeat(PROJECT_NAME_MAX + 1));
    expect(over.ok).toBe(false);
    expect(!over.ok && over.error).toMatch(/120/);
  });
  it("treats a whitespace-only change as no change", () => {
    expect(checkProjectName(" Everkindle ", "Everkindle").ok).toBe(false);
    expect(checkProjectName("Everkindle Reborn", "Everkindle")).toEqual({
      ok: true,
      name: "Everkindle Reborn",
    });
  });
});
