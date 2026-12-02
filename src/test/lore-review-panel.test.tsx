import { webcrypto } from "node:crypto";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReviewQueueProvider } from "@/components/ek/ReviewQueue";
import { LoreReviewPanel } from "@/components/ek/LoreReviewPanel";

const { jobs, list, start, discard } = vi.hoisted(() => {
  const jobs: import("@/lib/ek/review-queue").ReviewJob[] = [];
  return {
    jobs,
    list: vi.fn(async () => [...jobs]),
    start: vi.fn(async ({ data }) => {
      const job = { id: "review", ...data, startedAt: 0, status: "ready" as const, review: {
        summary: "A world", sections: [{ heading: "Geography", text: "A large world" }],
        facts: [{ key: "Climate", value: "Temperate", evidence: "Mild summers" }],
        mentions: [], entries: [], relationships: [], warnings: [],
      } };
      jobs.push(job);
      return { ok: true, job };
    }),
    discard: vi.fn(),
  };
});
vi.mock("@/lib/ek/ai/lore-review.functions", () => ({ reviewLore: start, listLoreReviews: list, discardLoreReview: discard }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
    callback("INITIAL_SESSION", { user: { id: "sam" } });
    return { data: { subscription: { unsubscribe() {} } } };
  } } },
}));
vi.mock("@/components/ek/LoreEditor", () => ({ extractText: () => "A large world", extractMentions: () => [] }));
vi.mock("@/lib/ek/prefs", () => ({ useSparkMode: () => ["lite", () => {}] }));
// The panel is rendered outside the signed-in route, so the account lookup is stubbed as an ordinary paying member.
vi.mock("@/lib/ek/beta", async (original) => ({ ...(await original<typeof import("@/lib/ek/beta")>()), useCoinAccess: () => ({ data: false }) }));

afterEach(() => {
  jobs.length = 0;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("Spark review selection", () => {
  it("keeps the focused choice mounted when selecting and deselecting suggestions", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const client = new QueryClient();
    client.setQueryData(["coins", "prices"], [{ action: "write", label: "Text", coins: 5 }]);
    render(<QueryClientProvider client={client}><ReviewQueueProvider projectId="project"><LoreReviewPanel projectId="project" entryId="entry" realmId={null} subject={{ name: "World", type: "world", summary: "A world", body: {}, properties: [] }} lore={[]} onApply={vi.fn()} /></ReviewQueueProvider></QueryClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: /Review with Spark/ }));
    fireEvent.click(screen.getByRole("button", {name:/Start review/}));
    const choice = await screen.findByRole("checkbox", { name: /Climate: Temperate/ });
    choice.focus();
    fireEvent.click(choice);
    expect(screen.getByRole("checkbox", { name: /Climate: Temperate/ })).toBe(choice);
    expect(choice).toHaveFocus();
    expect(choice).toHaveAttribute("aria-checked", "true");
    fireEvent.click(choice);
    expect(choice).toHaveFocus();
    expect(choice).toHaveAttribute("aria-checked", "false");
    fireEvent.click(screen.getByRole("button",{name:"Select all"}));
    expect(choice).toHaveAttribute("aria-checked","true");
    expect(screen.getByRole("button",{name:"Apply selected"})).toBeEnabled();
    fireEvent.click(screen.getByRole("button",{name:"Deselect all"}));
    expect(choice).toHaveAttribute("aria-checked","false");
    expect(screen.getByRole("button",{name:"Apply selected"})).toBeDisabled();
  });
  it("recovers a finished review with a fresh page and query cache", async () => {
    const view = () => {
      const client = new QueryClient();
      client.setQueryData(["coins", "prices"], [{ action: "write", label: "Text", coins: 5 }]);
      return render(<QueryClientProvider client={client}><ReviewQueueProvider projectId="project">
        <LoreReviewPanel projectId="project" entryId="entry" realmId={null}
          subject={{ name: "World", type: "world", summary: "A world", body: {}, properties: [] }} lore={[]} onApply={vi.fn()} />
      </ReviewQueueProvider></QueryClientProvider>);
    };
    vi.stubGlobal("crypto", webcrypto);
    const initial = view();
    fireEvent.click(screen.getByRole("button", { name: /Review with Spark/ }));
    fireEvent.click(screen.getByRole("button", { name: /Start review/ }));
    await screen.findByRole("checkbox", { name: /Climate: Temperate/ });
    initial.unmount();

    view();
    fireEvent.click(await screen.findByRole("button", { name: /Review ready/ }));
    expect(await screen.findByRole("checkbox", { name: /Climate: Temperate/ })).toBeInTheDocument();
    expect(start).toHaveBeenCalledTimes(1);
  });

});