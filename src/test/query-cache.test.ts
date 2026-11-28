import { describe, expect, it, vi } from "vitest";
import { getRouter } from "@/router";

describe("workspace query cache", () => {
  it("reuses a recent read and refreshes it after explicit invalidation", async () => {
    const client = getRouter().options.context.queryClient;
    const queryFn = vi.fn().mockResolvedValueOnce("original").mockResolvedValueOnce("updated");
    const query = { queryKey: ["lore", "test-project"], queryFn };
    expect(await client.fetchQuery(query)).toBe("original");
    expect(await client.fetchQuery(query)).toBe("original");
    expect(queryFn).toHaveBeenCalledTimes(1);
    await client.invalidateQueries({ queryKey: query.queryKey });
    expect(await client.fetchQuery(query)).toBe("updated");
    expect(queryFn).toHaveBeenCalledTimes(2);
    client.clear();
  });

  it("does not share cached data across router instances", () => {
    const first = getRouter().options.context.queryClient;
    const second = getRouter().options.context.queryClient;
    first.setQueryData(["entry", "private-entry"], { name: "Private lore" });
    expect(second.getQueryData(["entry", "private-entry"])).toBeUndefined();
    first.clear();
    second.clear();
  });
});