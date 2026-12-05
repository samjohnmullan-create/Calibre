// Calibre-owned alternative MCP connection. The installed MCP SDK runs locally on Vercel;
// existing OAuth verification and every tool permission remain in the shared server.
import { createFileRoute } from "@tanstack/react-router";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import { DIRECT_MCP_PATH, DIRECT_MCP_METADATA_PATH } from "../lib/mcp/direct-connection";

const loadMcp = () => import("../lib/mcp/index");

export const Route = createFileRoute("/mcp-direct")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      ANY: createTanStackMcpHandler(loadMcp, {
        resourcePath: DIRECT_MCP_PATH,
        metadataPath: DIRECT_MCP_METADATA_PATH,
        trustForwardedHost: false,
        trustForwardedProto: false,
      }),
    },
  },
});
