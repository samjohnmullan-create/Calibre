import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { BookWorkshop } from "@/components/ek/write/BookWorkshop";
const { plan, upsert } = vi.hoisted(() => ({
  plan: vi.fn(),
  upsert: vi.fn().mockResolvedValue({ error: null }),
}));
vi.mock("@/lib/ek/ai/manuscript.functions", () => ({ planManuscript: plan }));
vi.mock("@/components/ek/SparkButton", () => ({
  SparkButton: ({ actions, variant, ...p }: any) => <button {...p} />,
}));
vi.mock("@/lib/ek/api", () => ({ useLoreIndex: () => ({ data: [] }) }));
vi.mock("@/lib/ek/studio-data", () => ({
  ideasQuery: () => ({
    queryKey: ["notes"],
    queryFn: async () => [{ chapter_id: null, used: false, text: "Claire hears ticking." }],
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "chapters") return { upsert };
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: null, error: null }),
      };
      return q;
    },
  },
}));
it("uses a few unsaved words, saved notes and the author's reply, adding chapters only after review", async () => {
  plan
    .mockResolvedValueOnce({
      ok: true,
      chapters: [{ title: "Borrowed time", summary: "What if she can hear tomorrow?" }],
      text: "",
    })
    .mockResolvedValueOnce({
      ok: true,
      chapters: [{ title: "The warning", summary: "Claire chooses to intervene." }],
      text: "",
    });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BookWorkshop bookId="book" projectId="world" chapters={[]} mindDumpSeed="a broken watch" />
    </QueryClientProvider>,
  );
  await screen.findByText("Include saved mind dump ideas");
  fireEvent.click(await screen.findByText("Suggest story directions"));
  fireEvent.click(await screen.findByText("Explore this direction"));
  fireEvent.change(screen.getByLabelText("Your reply or twist"), {
    target: { value: "Make it her father's watch." },
  });
  fireEvent.click(screen.getByText("Draft a book outline"));
  await screen.findByDisplayValue("The warning");
  const material = JSON.parse(plan.mock.calls[1][0].data.material);
  expect(material).toMatchObject({
    seed: "a broken watch",
    ideas: ["Claire hears ticking."],
    authorReply: "Make it her father's watch.",
  });
  expect(material.chosenDirection).toContain("Borrowed time");
  expect(upsert).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Add selected chapters"));
  expect(upsert).toHaveBeenCalledTimes(1);
});
