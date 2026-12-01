import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { ReviewQueueProvider } from "@/components/ek/ReviewQueue";
import { LoreReviewPanel } from "@/components/ek/LoreReviewPanel";

vi.mock("@/lib/ek/ai/lore-review.functions", () => ({ reviewLore: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => async () => ({ ok: true, review: {
  summary: "A world", sections: [{ heading: "Geography", text: "A large world" }],
  facts: [{ key: "Climate", value: "Temperate", evidence: "Mild summers" }],
  mentions: [], entries: [], relationships: [], warnings: [],
} }) }));
vi.mock("@/components/ek/LoreEditor", () => ({ extractText: () => "A large world", extractMentions: () => [] }));
vi.mock("@/lib/ek/prefs", () => ({ useSparkMode: () => ["lite", () => {}] }));
// The panel is rendered outside the signed-in route, so the account lookup is stubbed as an ordinary paying member.
vi.mock("@/lib/ek/beta", async (original) => ({ ...(await original<typeof import("@/lib/ek/beta")>()), useCoinAccess: () => ({ data: false }) }));

describe("Spark review selection", () => {
  it("keeps the focused choice mounted when selecting and deselecting suggestions", async () => {
    const client = new QueryClient();
    client.setQueryData(["coins", "prices"], [{ action: "write", label: "Text", coins: 5 }]);
    render(<QueryClientProvider client={client}><ReviewQueueProvider watchAuth={false}><LoreReviewPanel projectId="project" entryId="entry" realmId={null} subject={{ name: "World", type: "world", summary: "A world", body: {}, properties: [] }} lore={[]} onApply={vi.fn()} /></ReviewQueueProvider></QueryClientProvider>);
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
});