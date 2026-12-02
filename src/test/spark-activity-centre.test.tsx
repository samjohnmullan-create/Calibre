import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { SparkActivityCentre } from "@/components/ek/SparkActivityCentre";
import { parseSparkActivity } from "@/lib/ek/spark-activity";

const { list } = vi.hoisted(() => ({
  list: vi.fn(async () => [
    { id: "image-a", entryId: "entry-a", name: "Ashkeep", model: "FLUX", status: "completed", createdAt: 3000, error: null },
    { id: "00000000-0000-4000-8000-000000000001", entryId: "entry-sheet", name: "Sablekin", model: "Tencent", status: "completed", createdAt: 2500, error: null, referenceSheet: true },
    { id: "image-b", entryId: "entry-b", name: "Beckon", model: "SDXL", status: "unknown", createdAt: 2000, error: "Confirmation pending" },
    { id: "image-c", entryId: "entry-c", name: "Cinder", model: "SDXL", status: "failed", createdAt: 1000, error: "Worker timed out" },
  ]),
}));
vi.mock("@/components/ek/CharacterDraftDialog", () => ({ CharacterDraftDialog: () => null }));
vi.mock("@/lib/ek/ai/character-draft-queue.functions", () => ({
  listCharacterDraftJobs: async () => [
    { id: "00000000-0000-4000-8000-000000000002", entryId: "entry-character", name: "Fortescue", status: "ready", startedAt: 2200 },
    { id: "00000000-0000-4000-8000-000000000003", entryId: null, name: "New character", status: "ready", startedAt: 2100 },
  ],
  discardCharacterDraftJob: vi.fn(),
}));
vi.mock("@/tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/ek/ai/spark-activity.functions", () => ({ listSparkImageActivity: list }));
vi.mock("@/components/ek/ReviewQueue", () => ({
  useReviewQueue: () => ({
    owner: "sam",
    jobs: [
      { id: "review-a", projectId: "world", entryId: "entry-d", name: "Duskfall", status: "ready", startedAt: 4000 },
      { id: "review-b", projectId: "other", entryId: "entry-e", name: "Elsewhere", status: "running", startedAt: 5000 },
    ],
    loading: false, fetching: false, error: false, reload: vi.fn(), clear: vi.fn(),
  }),
}));

it("loads image jobs on demand and groups them with the current world's lore reviews", async () => {
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, staticData: { sitemap: false }, path: "/", component: () => <SparkActivityCentre projectId="world" /> });
  const loreEntry = createRoute({ getParentRoute: () => root, staticData: { sitemap: false }, path: "/p/$projectId/lore/$entryId", validateSearch: parseSparkActivity });
  const router = createRouter({ routeTree: root.addChildren([home, loreEntry]), history: createMemoryHistory() });
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
  const trigger = await screen.findByRole("button", { name: /Spark activity/i });
  expect(list).not.toHaveBeenCalled();
  fireEvent.click(trigger);
  expect(await screen.findByText("Ashkeep")).toBeVisible();
  expect(list).toHaveBeenCalledWith({ data: { projectId: "world" } });
  expect(screen.getByText("Duskfall")).toBeVisible();
  expect(screen.queryByText("Elsewhere")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open review" })).toHaveAttribute("href", "/p/world/lore/entry-d?spark=review");

  fireEvent.click(screen.getByRole("button", { name: "Active" }));
  expect(screen.getByText("Beckon")).toBeVisible();
  expect(screen.getByText(/Awaiting confirmation/)).toBeVisible();
  expect(screen.queryByText("Ashkeep")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Ready" }));
  expect(screen.getByRole("link", { name: "Open image queue" })).toHaveAttribute("href", "/p/world/lore/entry-a?spark=artwork");
  expect(screen.getByText("Duskfall")).toBeVisible();
  expect(screen.getByRole("link", { name: "Open reference sheet" })).toHaveAttribute(
    "href", "/p/world/lore/entry-sheet?spark=reference-sheet&sparkJob=00000000-0000-4000-8000-000000000001",
  );

  expect(await screen.findByRole("link", { name: "Open character draft" })).toHaveAttribute(
    "href", "/p/world/lore/entry-character?spark=character-draft&sparkJob=00000000-0000-4000-8000-000000000002",
  );
  expect(screen.getByRole("button", { name: "Open character draft" })).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Failed" }));
  expect(screen.getByText("Worker timed out")).toBeVisible();
  expect(screen.queryByText("Duskfall")).not.toBeInTheDocument();
});

it("accepts only supported Spark activity links", () => {
  expect(parseSparkActivity({ spark: "review" })).toEqual({ spark: "review" });
  expect(parseSparkActivity({ spark: "artwork" })).toEqual({ spark: "artwork" });
  expect(parseSparkActivity({ spark: "token" })).toEqual({ spark: "token" });
  expect(parseSparkActivity({ spark: "approve" })).toEqual({});
});
