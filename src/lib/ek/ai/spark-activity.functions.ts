import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const listSparkImageActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ projectId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("can_edit_project", { _project: data.projectId });
    if (error) throw new Error("Image activity could not be loaded.");
    if (!allowed) return [];
    const { listProjectImageJobs } = await import("./image-jobs.server");
    return listProjectImageJobs(context.userId, data.projectId, context.supabase);
  });
