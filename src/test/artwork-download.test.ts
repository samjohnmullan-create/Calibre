import { afterEach, describe, expect, it, vi } from "vitest";
import { deliverArtwork } from "@/lib/ek/artwork-download";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("artwork downloads", () => {
  it("starts a desktop download synchronously with a connected anchor and delays cleanup", async () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:artwork"), revokeObjectURL: revoke });
    let connected = false;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { connected = this.isConnected; });
    const done = deliverArtwork(new Blob(["artwork"], { type: "image/webp" }), "figure.webp");
    expect(click).toHaveBeenCalledOnce();
    expect(connected).toBe(true);
    await done;
    vi.advanceTimersByTime(1000);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(29000);
    expect(revoke).toHaveBeenCalledWith("blob:artwork");
  });

  it("hands a prepared WebP to mobile sharing during the original click", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { canShare: () => true, share });
    const done = deliverArtwork(new Blob(["artwork"], { type: "image/webp" }), "figure.webp");
    expect(share).toHaveBeenCalledOnce();
    const file = share.mock.calls[0][0].files[0];
    expect(file.name).toBe("figure.webp");
    expect(file.type).toBe("image/webp");
    await done;
  });
});