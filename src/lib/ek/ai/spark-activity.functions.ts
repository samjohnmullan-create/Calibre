import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const listSparkImageActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ projectId: z.string().uuid(), provider: z.enum(["runpod", "tencent"]).optional() }))
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("can_edit_project", { _project: data.projectId });
    if (error) throw new Error("Image activity could not be loaded.");
    if (!allowed) return [];
    const { listProjectImageJobs } = await import("./image-jobs.server");
    const { listTencentJobs } = await import("./tencent-jobs.server");
    // Each provider can be refreshed independently without hiding another provider on failure.
    const [runpod, tencent] = await Promise.all([
      data.provider === "tencent" ? Promise.resolve([]) : listProjectImageJobs(context.userId, data.projectId, context.supabase),
      data.provider === "runpod" ? Promise.resolve([]) : listTencentJobs(context.userId, data.projectId),
    ]);
    if (!tencent.length) return runpod;
    const visible = await context.supabase.from("lore_entries").select("id,name")
      .eq("project_id", data.projectId).in("id", [...new Set(tencent.map((job) => job.entryId))]);
    if (visible.error) throw new Error("Tencent activity could not be loaded.");
    const names = new Map(visible.data.map((entry) => [entry.id, entry.name]));
    return [...runpod, ...tencent.flatMap(({ sheet, ...job }) => {
      const name = names.get(job.entryId);
      return name === undefined ? [] : [{ ...job, name, createdAt: Date.parse(job.createdAt), referenceSheet: !!sheet }];
    })];
  });
