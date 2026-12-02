import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import { listProjectImageJobs } from "@/lib/ek/ai/image-jobs.server";

function makeJob(id: string, entry: string, owner = "sam", project = "world") {
  return {
    id, user_id: owner, project_id: project, entry_id: entry, model: "sdxl", status: "completed",
    created_at: "2026-12-02T00:00:00.000Z", result_path: "private.png", callback_hash: "private",
    provider_job_id: "private", error_message: null,
  };
}

const { from, sign } = vi.hoisted(() => ({ from: vi.fn(), sign: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from, storage: { from: () => ({ createSignedUrl: sign }) } },
}));

it("returns only this account's visible world jobs and leaves image files private", async () => {
  const jobs = [
    makeJob("mine", "visible"),
    makeJob("no-entry-access", "hidden"),
    makeJob("other-owner", "visible", "other-person"),
    makeJob("other-world", "visible", "sam", "other-world"),
  ];
  from.mockImplementation(() => {
    let rows = jobs;
    const query = {
      select: () => query,
      eq: (key: keyof typeof jobs[number], value: string) => {
        rows = rows.filter((row) => row[key] === value);
        return query;
      },
      in: (key: keyof typeof jobs[number], values: string[]) => {
        rows = rows.filter((row) => values.includes(row[key] ?? ""));
        return query;
      },
      order: () => query,
      limit: async () => ({ data: rows, error: null }),
    };
    return query;
  });
  const visible = vi.fn(async () => ({ data: [{ id: "visible", name: "Visible lore" }], error: null }));
  const scopedEntry = vi.fn(() => ({ in: visible }));
  const caller = { from: () => ({ select: () => ({ eq: scopedEntry }) }) } as unknown as SupabaseClient<Database>;

  expect(await listProjectImageJobs("sam", "world", caller)).toEqual([{
    id: "mine", entryId: "visible", name: "Visible lore", model: "sdxl", status: "completed",
    createdAt: Date.parse("2026-12-02T00:00:00.000Z"), error: null,
  }]);
  expect(scopedEntry).toHaveBeenCalledWith("project_id", "world");
  expect(visible).toHaveBeenCalledWith("id", ["visible", "hidden"]);
  expect(sign).not.toHaveBeenCalled();
});
