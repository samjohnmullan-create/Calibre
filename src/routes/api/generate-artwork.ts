import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
export const Route = createFileRoute("/api/generate-artwork")({
  staticData: { sitemap: false },
  server: { handlers: { GET: async ({ request }) => {
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Sign in again.", { status: 401 });
    const q = new URL(request.url).searchParams;
    const parsed = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid(), result: z.string().uuid().optional(), job_id: z.string().uuid().optional(), kind: z.literal("reference-sheet").optional() }).safeParse({project_id:q.get("project_id"),entry_id:q.get("entry_id"),result:q.get("result") ?? undefined,job_id:q.get("job_id") ?? undefined,kind:q.get("kind") ?? undefined});
    if (!parsed.success) return new Response("Invalid entry.", {status:400});
    const {project_id,entry_id} = parsed.data;
    const {data:allowed,error} = await caller.supabase.rpc("can_edit_project",{_project:project_id});
    if (error || !allowed) return new Response("Access denied.",{status:403});
    const { data: entry, error: entryError } = await caller.supabase.from("lore_entries").select("id")
      .eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (entryError || !entry) return new Response("Entry unavailable.", { status: 404 });
    if (parsed.data.result) {
      if (process.env.CALIBRE_DURABLE_TENCENT === "1") {
        const {durableTencentPreviewUrl}=await import("@/lib/ek/ai/durable-tencent-jobs.server");
        const url=await durableTencentPreviewUrl({id:parsed.data.result,userId:caller.userId,projectId:project_id,entryId:entry_id});
        return url ? new Response(null,{status:303,headers:{Location:url,"Cache-Control":"private, no-store"}})
          : new Response("Artwork preview unavailable.",{status:404});
      }
      const { tencentJobs } = await import("@/lib/ek/ai/tencent-jobs.server");
      const image = tencentJobs().result({ id: parsed.data.result, userId: caller.userId, projectId: project_id, entryId: entry_id });
      if (!image) return new Response("Artwork preview unavailable.", { status: 404 });
      return new Response(new Uint8Array(image.result), {
        headers: { "Content-Type": image.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
      });
    }
    if (parsed.data.kind === "reference-sheet") {
      const { listTencentImageJobs } = await import("@/lib/ek/ai/image-jobs.server");
      const jobs = (await listTencentImageJobs(caller.userId, project_id, entry_id)).filter((job) => job.sheet);
      return Response.json({ jobs }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const {listImageJobs} = await import("@/lib/ek/ai/image-jobs.server");
    return listImageJobs(caller.userId,project_id,entry_id,parsed.data.job_id);
  }, POST: async ({request}) => (await import("@/lib/ek/ai/artwork-request.server")).handleArtworkRequest(request) } },
});
