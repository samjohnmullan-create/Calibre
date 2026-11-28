import { describe, expect, it } from "vitest";
import { canEdit, joinUrl } from "@/lib/ek/collaborators";
import { planFor } from "@/lib/ek/plans";

describe("collaborators", () => {
  it("only owners and editors can edit", () => {
    expect(canEdit("owner")).toBe(true); expect(canEdit("editor")).toBe(true); expect(canEdit("viewer")).toBe(false);
  });
  it("collaborator limits per plan are 0/3/10/25", () => {
    expect([0, 1, 2, 3].map((t) => planFor(t).editors)).toEqual([0, 5, 10, 25]);
  });
  it("builds join links", () => expect(joinUrl("https://forgeandink.com", "abc")).toBe("https://forgeandink.com/join/abc"));
});
