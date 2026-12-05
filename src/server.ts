import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { NATIVE_MCP_PATH, NATIVE_MCP_METADATA_PATH, NATIVE_FULL_PATH, NATIVE_FULL_METADATA_PATH, nativeIssuer, nativeMetadata } from "./lib/mcp/native-auth";
import { DIRECT_MCP_PATH, DIRECT_MCP_METADATA_PATH, directMcpMetadata, directMcpChallenge, directMcpFailure } from "./lib/mcp/direct-connection";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const pathname = new URL(request.url).pathname;
    try {
      if (pathname === NATIVE_MCP_METADATA_PATH || pathname === NATIVE_FULL_METADATA_PATH) return nativeMetadata(request, nativeIssuer());
      if (pathname === NATIVE_MCP_PATH || pathname === NATIVE_FULL_PATH) {
        const { handleNativeMcp } = await import("./lib/mcp/native-http");
        return handleNativeMcp(request);
      }
      if (pathname === DIRECT_MCP_METADATA_PATH) {
        return directMcpMetadata(request, import.meta.env.VITE_SUPABASE_PROJECT_ID);
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      if (pathname === DIRECT_MCP_PATH) {
        return directMcpChallenge(request, response);
      }
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      if (pathname === DIRECT_MCP_PATH || pathname === DIRECT_MCP_METADATA_PATH || pathname === NATIVE_MCP_PATH || pathname === NATIVE_MCP_METADATA_PATH || pathname === NATIVE_FULL_PATH || pathname === NATIVE_FULL_METADATA_PATH) return directMcpFailure();
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
