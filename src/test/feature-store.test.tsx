import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
const { insert, persist } = vi.hoisted(() => ({ insert: vi.fn(), persist: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ insert: (...args: unknown[]) => { insert(...args); return { select: () => ({ single: persist }) }; }, update: () => ({ eq: () => ({ eq: () => ({ select: () => ({ single: persist }) }) }) }), delete: () => ({ eq: () => ({ eq: () => ({ select: persist }) }) }) }) } }));
import { useFeatureStore, defaultTypeFor } from "@/components/ek/atlas/features";
import { libraryMarker } from "@/lib/ek/marker-library";
import { qk } from "@/lib/ek/api";
describe("failed marker persistence", () => {
  it.each(["fauna", "flora"])("new lore on the %s marker layer defaults to its matching type", (category) => {
    expect(defaultTypeFor("marker", category)).toBe(category);
  });
  it.each(["response", "network"])("removes phantom markers after %s failure while retaining existing markers", async (kind) => {
    const client = new QueryClient();
    const f = libraryMarker({ id: "wolf", project_id: "world", name: "Wolf", type: "fauna", summary: null, tags: [], properties: [] }, "world", "map", "nature", [0.2, 0.3], 0);
    const existing = { ...f, id: "existing" }; client.setQueryData(qk.features("map"), [existing]);
    if (kind === "network") persist.mockRejectedValueOnce(new Error("Offline")); else persist.mockResolvedValueOnce({ error: new Error("Denied") });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result, unmount } = renderHook(() => useFeatureStore("map"), { wrapper });
    await act(async () => { await expect(result.current.apply({ t: "create", f })).rejects.toThrow(); });
    expect(client.getQueryData(qk.features("map"))).toEqual([existing]);
    unmount(); client.clear();
  });
  it.each(['update', 'delete'] as const)('restores confirmed state after a failed %s', async kind => {
    const client = new QueryClient();
    const f = libraryMarker({ id: 'wolf', project_id: 'world', name: 'Wolf', type: 'fauna', summary: null, tags: [], properties: [] }, 'world', 'map', 'nature', [0.2, 0.3], 0);
    client.setQueryData(qk.features('map'), [f]); persist.mockResolvedValueOnce({ error: new Error('Denied') });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result, unmount } = renderHook(() => useFeatureStore('map'), { wrapper });
    await act(async () => { await expect(result.current.apply(kind === 'delete' ? { t: 'delete', f } : { t: 'update', id: f.id, before: { geometry: f.geometry }, after: { geometry: [[0.8, 0.9]] } })).rejects.toThrow('Denied'); });
    expect(client.getQueryData(qk.features('map'))).toEqual([f]); unmount(); client.clear();
  });
  it('rejects deletion when the server confirms no affected row', async () => {
    const client = new QueryClient();
    const f = libraryMarker({ id: 'wolf', project_id: 'world', name: 'Wolf', type: 'fauna', summary: null, tags: [], properties: [] }, 'world', 'map', 'nature', [0.2, 0.3], 0);
    client.setQueryData(qk.features('map'), [f]); persist.mockResolvedValueOnce({ error: null, data: [] });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result, unmount } = renderHook(() => useFeatureStore('map'), { wrapper });
    await act(async () => { await expect(result.current.apply({ t: 'delete', f })).rejects.toThrow('not permitted'); });
    expect(client.getQueryData(qk.features('map'))).toEqual([f]); unmount(); client.clear();
  });
});