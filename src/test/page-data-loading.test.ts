import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));
import { entryQuery, loreIndexQuery, mapsQuery } from "@/lib/ek/api";

describe("page data loading", () => {
  it("keeps delayed lore unknown until the real entries arrive, then reuses the loaded data", async () => {
    let finish: ((value: { data: { id: string; name: string }[]; error: null }) => void) | undefined;
    const response = new Promise((resolve) => { finish = resolve; });
    const chain = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn(), abortSignal: vi.fn() };
    for (const method of Object.values(chain)) method.mockReturnValue(chain);
    chain.abortSignal.mockReturnValue(response);
    mocks.from.mockReturnValue(chain);
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
    const query = loreIndexQuery("world-a");
    const loading = client.ensureQueryData(query);
    expect(client.getQueryData(query.queryKey)).toBeUndefined();
    finish?.({ data: [{ id: "entry-a", name: "Australia" }], error: null });
    expect(await loading).toEqual([{ id: "entry-a", name: "Australia" }]);
    expect(await client.ensureQueryData(query)).toHaveLength(1);
    expect(mocks.from).toHaveBeenCalledTimes(1);
    client.clear();
  });

  it("propagates failed entry and map reads instead of returning empty data", async () => {
    const chain = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), single: vi.fn(), abortSignal: vi.fn() };
    for (const method of Object.values(chain)) method.mockReturnValue(chain);
    chain.single.mockResolvedValue({ data: null, error: { message: "Entry unavailable" } });
    mocks.from.mockReturnValue(chain);
    const client = new QueryClient();
    await expect(client.fetchQuery({ ...entryQuery("entry-a"), retry: false })).rejects.toThrow("Entry unavailable");
    chain.abortSignal.mockResolvedValue({ data: null, error: { message: "Maps unavailable" } });
    await expect(client.fetchQuery({ ...mapsQuery("world-a"), retry: false })).rejects.toThrow("Maps unavailable");
    expect(client.getQueryData(["maps", "world-a"])).toBeUndefined();
    client.clear();
  });
});