import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { CreateLinkedLore } from "@/components/ek/CreateLinkedLore";
import { createEntry } from "@/lib/ek/api";

vi.mock("@/lib/ek/api", () => ({ qk: { lore: (id: string) => ["lore", id] }, createEntry: vi.fn() }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
const existing = { id: "town", name: "Halewick", type: "settlement" };
describe("create-and-link safeguards", () => {
  it("links an existing entity without creating another", () => {
    const onLink = vi.fn();
    render(<QueryClientProvider client={new QueryClient()}><CreateLinkedLore projectId="world" initialName=" halewick " entries={[existing]} onLink={onLink} onCancel={vi.fn()} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: /Link Halewick/ }));
    expect(onLink).toHaveBeenCalledWith(existing);
    expect(createEntry).not.toHaveBeenCalled();
  });
  it("requires explicit confirmation before creating a same-name entity", async () => {
    const onLink = vi.fn();
    vi.mocked(createEntry).mockResolvedValue({ id: "person", name: "Halewick", type: "character" } as Awaited<ReturnType<typeof createEntry>>);
    render(<QueryClientProvider client={new QueryClient()}><CreateLinkedLore projectId="world" initialName="Halewick" entries={[existing]} onLink={onLink} onCancel={vi.fn()} /></QueryClientProvider>);
    const submit = screen.getByRole("button", { name: "Create and link" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(submit);
    await waitFor(() => expect(onLink).toHaveBeenCalledWith({ id: "person", name: "Halewick", type: "character" }));
    expect(createEntry).toHaveBeenCalledWith(expect.objectContaining({ project_id: "world", name: "Halewick", type: "character" }));
  });
});