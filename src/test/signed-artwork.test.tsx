import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const { createSignedUrl } = vi.hoisted(() => ({ createSignedUrl: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ createSignedUrl }) } },
}));

import { signedUrl, useSignedUrl } from "@/lib/ek/api";

afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe("private artwork lifetime", () => {
  it("renews cached access before a 20-second URL expires", async () => {
    vi.useFakeTimers();
    createSignedUrl.mockResolvedValueOnce({ data: { signedUrl: "first" }, error: null })
      .mockResolvedValueOnce({ data: { signedUrl: "renewed" }, error: null });
    expect(await signedUrl("test/renew.webp")).toBe("first");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await signedUrl("test/renew.webp")).toBe("first");
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await signedUrl("test/renew.webp")).toBe("renewed");
    expect(createSignedUrl).toHaveBeenCalledTimes(2);
    expect(createSignedUrl).toHaveBeenLastCalledWith("test/renew.webp", 20);
  });

  it("refreshes mounted artwork during editing without clearing the current image", async () => {
    vi.useFakeTimers();
    createSignedUrl.mockResolvedValueOnce({ data: { signedUrl: "visible" }, error: null })
      .mockResolvedValueOnce({ data: { signedUrl: "fresh" }, error: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result, unmount } = renderHook(() => useSignedUrl("test/mounted.webp"), { wrapper });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(result.current.data).toBe("visible");
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(result.current.data).toBe("fresh");
    expect(createSignedUrl).toHaveBeenCalledTimes(2);
    unmount(); client.clear();
  });
});