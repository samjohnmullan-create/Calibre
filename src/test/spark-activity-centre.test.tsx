import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { SparkActivityCentre } from "@/components/ek/SparkActivityCentre";
import { parseSparkActivity, sparkActivityImagesKey } from "@/lib/ek/spark-activity";

const { list, notifyReady, notifyFailed, jobs,checkAudio } = vi.hoisted(() => {
  const jobs = [
    { id: "00000000-0000-4000-8000-000000000004", entryId: "entry-a", name: "Ashkeep", model: "FLUX", status: "completed", createdAt: 3000, error: null },
    { id: "00000000-0000-4000-8000-000000000001", entryId: "entry-sheet", name: "Sablekin", model: "Tencent", status: "completed", createdAt: 2500, error: null, referenceSheet: true },
    { id: "image-b", entryId: "entry-b", name: "Beckon", model: "SDXL", status: "unknown", createdAt: 2000, error: "Confirmation pending" },
    { id: "image-c", entryId: "entry-c", name: "Cinder", model: "SDXL", status: "failed", createdAt: 1000, error: "Worker timed out" },
  ];
  return { jobs,checkAudio:vi.fn(async()=>({enabled:false})), list: vi.fn(async ({data}: {data:{projectId:string;provider?:string}}) => jobs.filter(job => data.provider === "tencent" ? job.model === "Tencent" : job.model !== "Tencent")), notifyReady: vi.fn(), notifyFailed: vi.fn() };
});
vi.mock("sonner", () => ({ toast: { success: notifyReady, error: notifyFailed } }));
beforeEach(() => {
  vi.clearAllMocks();checkAudio.mockResolvedValue({enabled:false});
  list.mockImplementation(async ({data}) => jobs.filter(job => data.provider === "tencent" ? job.model === "Tencent" : job.model !== "Tencent"));
});
vi.mock("@/components/ek/CharacterDraftDialog", () => ({ CharacterDraftDialog: () => null }));
vi.mock("@/lib/ek/ai/character-draft-queue.functions", () => ({
  listCharacterDraftJobs: async () => [
    { id: "00000000-0000-4000-8000-000000000002", entryId: "entry-character", name: "Fortescue", status: "ready", startedAt: 2200 },
    { id: "00000000-0000-4000-8000-000000000003", entryId: null, name: "New character", status: "ready", startedAt: 2100 },
  ],
  discardCharacterDraftJob: vi.fn(),
}));
vi.mock("@/tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/ek/ai/narration.functions",()=>({backgroundAudioAvailable:checkAudio,listBackgroundAudio:async()=>[],getBackgroundAudio:vi.fn()}));
vi.mock("@/lib/ek/ai/spark-activity.functions", () => ({ listSparkImageActivity: list }));
vi.mock("@/lib/ek/ai/atlas-map-queue.functions",()=>({listAtlasMapJobs:async()=>({enabled:false,jobs:[]}),discardAtlasMapJobs:vi.fn()}));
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

function renderActivity() {
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, staticData: { sitemap: false }, path: "/", component: () => <SparkActivityCentre projectId="world" /> });
  const loreEntry = createRoute({ getParentRoute: () => root, staticData: { sitemap: false }, path: "/p/$projectId/lore/$entryId", validateSearch: parseSparkActivity });
  const router = createRouter({ routeTree: root.addChildren([home, loreEntry]), history: createMemoryHistory() });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return client;
}

it("loads provider summaries before opening and groups them with the current world\'s lore reviews", async () => {
  renderActivity();
  const trigger = await screen.findByRole("button", { name: /Spark activity/i });
  await waitFor(() => expect(trigger).toHaveTextContent("1 active"));
  expect(list).toHaveBeenCalledWith({ data: { projectId: "world", provider: "runpod" } });
  expect(list).toHaveBeenCalledWith({ data: { projectId: "world", provider: "tencent" } });
  fireEvent.click(trigger);
  expect(await screen.findByText("Ashkeep")).toBeVisible();
  expect(screen.getByText("Duskfall")).toBeVisible();
  expect(screen.queryByText("Elsewhere")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Review result" })).toHaveAttribute("href", "/p/world/lore/entry-d?spark=review");

  fireEvent.click(screen.getByRole("button", { name: /1 Active/ }));
  expect(screen.getByText("Beckon")).toBeVisible();
  expect(screen.getByText(/Awaiting confirmation/)).toBeVisible();
  expect(screen.queryByText("Ashkeep")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /5 Ready/ }));
  expect(screen.getByRole("link", { name: "View artwork" })).toHaveAttribute("href", "/p/world/lore/entry-a?spark=artwork&sparkJob=00000000-0000-4000-8000-000000000004");
  expect(screen.getByText("Duskfall")).toBeVisible();
  expect(screen.getByRole("link", { name: "View sheet" })).toHaveAttribute(
    "href", "/p/world/lore/entry-sheet?spark=reference-sheet&sparkJob=00000000-0000-4000-8000-000000000001",
  );

  expect(await screen.findByRole("link", { name: "Open character draft" })).toHaveAttribute(
    "href", "/p/world/lore/entry-character?spark=character-draft&sparkJob=00000000-0000-4000-8000-000000000002",
  );
  expect(screen.getByRole("button", { name: "Open character draft" })).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: /1 Failed/ }));
  expect(screen.getByText("Worker timed out")).toBeVisible();
  expect(screen.queryByText("Duskfall")).not.toBeInTheDocument();
});

it("accepts only supported Spark activity links", () => {
  expect(parseSparkActivity({ spark: "review" })).toEqual({ spark: "review" });
  expect(parseSparkActivity({ spark: "artwork" })).toEqual({ spark: "artwork" });
  expect(parseSparkActivity({ spark: "token" })).toEqual({ spark: "token" });
  expect(parseSparkActivity({ spark: "approve" })).toEqual({});
});

it("keeps the healthy provider visible when the other fails", async () => {
  list.mockImplementation(async ({data}) => {
    if (data.provider === "tencent") throw new Error("Provider unavailable");
    return jobs.filter(job => job.model !== "Tencent");
  });
  renderActivity();
  fireEvent.click(await screen.findByRole("button", { name: /Spark activity/i }));
  expect(await screen.findByText("Some activity could not be refreshed")).toBeVisible();
  expect(screen.getByText("Ashkeep")).toBeVisible();
  expect(screen.queryByText("Sablekin")).not.toBeInTheDocument();
});

it("announces an observed completion once while the window is closed", async () => {
  const client = renderActivity();
  const trigger = await screen.findByRole("button", { name: /Spark activity/i });
  await waitFor(() => expect(trigger).toHaveTextContent("1 active"));
  expect(notifyReady).not.toHaveBeenCalled();
  const key=[...sparkActivityImagesKey("sam","world"),"runpod"];
  await act(async () => {
    client.setQueryData(key,jobs.filter(job => job.model !== "Tencent").map(job => job.id==="image-b"?{...job,status:"completed",error:null}:job));
  });
  await waitFor(() => expect(notifyReady).toHaveBeenCalledTimes(1));
  expect(notifyReady).toHaveBeenCalledWith("Spark result ready",expect.objectContaining({action:expect.objectContaining({label:"View activity"})}));
});

it("shows a failed audio availability check instead of silently hiding it, and refreshes it",async()=>{checkAudio.mockRejectedValueOnce(new Error("Unavailable"));renderActivity();const trigger=await screen.findByRole("button",{name:/Spark activity/i});fireEvent.click(trigger);expect(await screen.findByText(/Audio availability/)).toBeVisible();await waitFor(()=>expect(screen.getByRole("button",{name:"Refresh activity"})).not.toBeDisabled());fireEvent.click(screen.getByRole("button",{name:"Refresh activity"}));await waitFor(()=>expect(checkAudio.mock.calls.length).toBeGreaterThanOrEqual(2));});
