// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { SPECIES_DRAFT_MODELS } from "@/lib/ek/species-draft";
import { handleSpeciesDraftRequest } from "@/lib/ek/ai/species-draft-request.server";

const { caller, charged, generate } = vi.hoisted(() => ({
  caller: vi.fn(), charged: vi.fn(), generate: vi.fn(),
}));
vi.mock("@/lib/ek/ai/user-client.server", () => ({ clientFromRequest: caller }));
vi.mock("@/lib/ek/ai/coins.server", () => ({ charged }));
vi.mock("@/lib/ek/ai/species-draft.server", () => ({ generateSpeciesDraft: generate }));

const post = () => new Request("https://calibreco.com.au/api/draft-species", {
  method: "POST",
  body: JSON.stringify({ projectId: "e07ef4a9-ead7-431f-8a79-ba28cef2a3e6", brief: "Cliff people", model: SPECIES_DRAFT_MODELS[0].id, groupCount: 2 }),
});

afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

describe("Species draft request", () => {
  it("requires a signed-in project editor before running or charging", async () => {
    caller.mockResolvedValueOnce(null).mockResolvedValueOnce({ supabase: { rpc: async () => ({data: false}) } });
    expect((await handleSpeciesDraftRequest(post())).status).toBe(401);
    expect((await handleSpeciesDraftRequest(post())).status).toBe(403);
    expect(charged).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it("starts responding before the model finishes and sends the returned error", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "mock");
    caller.mockResolvedValue({ userId: "owner", supabase: { rpc: async () => ({data: true}) } });
    charged.mockImplementation(async (_user, _action, run) => run());
    let fail!: (error: Error) => void;
    generate.mockImplementation(() => new Promise((_resolve, reject) => { fail = reject; }));
    const response = await handleSpeciesDraftRequest(post());
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    expect(response.headers.get("Content-Type")).toContain("application/x-ndjson");
    expect((await reader.read()).value).toContain('"type":"progress"');
    fail(new Error("OpenRouter credits are unavailable."));
    expect((await reader.read()).value).toContain("OpenRouter credits are unavailable.");
    expect((await reader.read()).done).toBe(true);
  });
});
