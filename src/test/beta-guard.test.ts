import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getUser: mocks.getUser }, from: mocks.from, rpc: mocks.rpc } }));

import { requireBeta, walletQuery } from "@/lib/ek/beta";

describe("open sign-up guard", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.from.mockReturnValue({ select: mocks.select });
    mocks.select.mockReturnValue({ eq: mocks.eq });
    mocks.eq.mockReturnValue({ maybeSingle: mocks.maybeSingle });
  });

  it("lets signed-in people in without an invite and claims welcome coins", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(requireBeta({ context: { user: { id: "u" } } })).resolves.toBeUndefined();
    expect(mocks.rpc).toHaveBeenCalledWith("claim_welcome");
    expect(mocks.from).not.toHaveBeenCalledWith("beta_members");
  });

  it("never blocks navigation if the welcome claim fails", async () => {
    mocks.rpc.mockRejectedValue(new Error("offline"));
    await expect(requireBeta({ context: { user: { id: "u" } } })).resolves.toBeUndefined();
  });

  it("refreshes the wallet for the verified user", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    mocks.maybeSingle.mockResolvedValue({ data: { balance: 629 }, error: null });
    const client = new (await import("@tanstack/react-query")).QueryClient();
    expect(await client.fetchQuery(walletQuery("verified-user"))).toBe(629);
    expect(mocks.eq).toHaveBeenCalledWith("user_id", "verified-user");
    client.clear();
  });

  it("does not wait for welcome allocation and deduplicates navigation by identity", async () => {
    let finish: ((value: { data: null; error: null }) => void) | undefined;
    mocks.rpc.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const client = new (await import("@tanstack/react-query")).QueryClient();
    const context = { user: { id: "member-a" }, queryClient: client };
    await requireBeta({ context });
    await requireBeta({ context });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(client.getQueryState(["welcome-coins", "member-a"])?.fetchStatus).toBe("fetching");
    finish?.({ data: null, error: null });
    await vi.waitFor(() => expect(client.getQueryData(["welcome-coins", "member-a"])).toBe(true));
    await requireBeta({ context });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await requireBeta({ context: { user: { id: "member-b" }, queryClient: client } });
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    await client.cancelQueries(); client.clear();
  });
});
