import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { ManuscriptPlanner } from "@/components/ek/write/ManuscriptPlanner";

const insert = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ insert }) } }));
vi.mock("@/lib/ek/studio-data", () => ({
  ideasQuery: () => ({ queryKey: ["storyIdeas", "book"], queryFn: async () => [
    { id: "idea", text: "The lighthouse goes dark.", chapter_id: null, sort_order: 0 },
  ] }),
}));

it("keeps a book idea intact while the author reviews it and adds an outline chapter", async () => {
  render(<QueryClientProvider client={new QueryClient()}>
    <ManuscriptPlanner mode="dump" bookId="book" projectId="world" chapters={[]}
      moveChapter={async () => {}} openChapter={() => {}} />
  </QueryClientProvider>);
  fireEvent.click(await screen.findByText("Plan a chapter from this"));
  expect(insert).not.toHaveBeenCalled();
  expect(screen.getByLabelText("What happens in this chapter?")).toHaveValue("The lighthouse goes dark.");
  fireEvent.change(screen.getByLabelText("Chapter title"), {target: {value: "Blackout"}});
  fireEvent.click(screen.getByText("Add to outline"));
  expect(insert).toHaveBeenCalledWith({project_id: "world", manuscript_id: "book",
    title: "Blackout", summary: "The lighthouse goes dark.", status: "outline", sort_order: 0});
});
