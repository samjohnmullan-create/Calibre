import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/write-stream")({ staticData: { sitemap: false }, server: { handlers: { POST: async ({request}) => { const {handleStoryStream}=await import("@/lib/ek/ai/story-stream.server");return handleStoryStream(request); } } } });
