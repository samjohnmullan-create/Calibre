import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
export const Route = createFileRoute("/api/generate-artwork")({
  staticData: { sitemap: false },
  server: { handlers: { GET: async ({ request }) => {
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Sign in again.", { status: 401 });
    const q = new URL(request.url).searchParams;
    const parsed = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid() }).safeParse({project_id:q.get("project_id"),entry_id:q.get("entry_id")});
    if (!parsed.success) return new Response("Invalid entry.", {status:400});
    const {project_id,entry_id} = parsed.data;
    const {data:allowed,error} = await caller.supabase.rpc("can_edit_project",{_project:project_id});
    if (error || !allowed) return new Response("Access denied.",{status:403});
    const {listImageJobs} = await import("@/lib/ek/ai/image-jobs.server");
    return listImageJobs(caller.userId,project_id,entry_id);
  }, POST: async ({request}) => (await import("@/lib/ek/ai/artwork-request.server")).handleArtworkRequest(request) } },
});
