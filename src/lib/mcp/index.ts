// Temporary compatibility adapter for /mcp and /mcp-direct only.
// The native endpoint imports catalogue.ts, never this module.
import { auth, defineMcp, defineTool, ToolError as LegacyToolError } from "@lovable.dev/mcp-js";
import { catalogue } from "./catalogue";
import { ToolError, type AppContext, type ToolContext } from "./tool-contract";

const legacyDefineTool = defineTool.withAppContext<AppContext>();
const projectRef = import.meta.env.VITE_SUPABASE_PROJECT_ID ?? "project-ref-unset";

export default defineMcp<AppContext>({
  ...catalogue,
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
    requireOAuthClientClaim: true,
  }),
  tools: catalogue.tools.map(tool => legacyDefineTool({
    ...tool,
    handler: async (args, ctx) => {
      try {
        return await tool.handler(args as never, ctx as unknown as ToolContext);
      } catch (error) {
        if (error instanceof ToolError) throw new LegacyToolError(error.message);
        throw error;
      }
    },
  } as Parameters<typeof legacyDefineTool>[0])),
});
