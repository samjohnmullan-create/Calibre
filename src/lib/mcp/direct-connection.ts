// Calibre-owned discovery metadata; does not depend on Lovable's generated routes.
export const DIRECT_MCP_PATH = "/mcp-direct";
export const DIRECT_MCP_METADATA_PATH = "/.well-known/oauth-protected-resource/mcp-direct";
export const DIRECT_MCP_PRODUCTION_ORIGIN = "https://calibreco.com.au";

export function directMcpOrigin(request: Request, deployment = process.env.VERCEL_ENV): string {
  // The production resource identifier is stable even if a proxy forwards another host.
  return deployment === "production" ? DIRECT_MCP_PRODUCTION_ORIGIN : new URL(request.url).origin;
}

export function directMcpMetadata(request: Request, projectRef: string | undefined, deployment?: string): Response {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { ...headers, Allow: "GET, HEAD, OPTIONS" } });
  }
  if (!projectRef || !/^[a-z0-9-]+$/.test(projectRef)) return directMcpFailure();
  const origin = directMcpOrigin(request, deployment);
  return new Response(request.method === "HEAD" ? null : JSON.stringify({
    resource: origin + DIRECT_MCP_PATH,
    resource_name: "Calibre Direct",
    authorization_servers: [`https://${projectRef}.supabase.co/auth/v1`],
    bearer_methods_supported: ["header"],
    scopes_supported: ["openid", "email", "profile", "phone"],
  }), { status: 200, headers });
}

export function directMcpChallenge(request: Request, response: Response, deployment?: string): Response {
  if (response.status !== 401) return response;
  const headers = new Headers(response.headers);
  const metadata = directMcpOrigin(request, deployment) + DIRECT_MCP_METADATA_PATH;
  // Retain the SDK's Bearer error details, but pin discovery to this connection's own metadata.
  const current = headers.get("WWW-Authenticate");
  const bearer = current && /^Bearer(?:\s|$)/i.test(current) ? current.trim() : 'Bearer realm="mcp"';
  const challenge = /resource_metadata\s*=\s*"[^"]*"/i.test(bearer)
    ? bearer.replace(/resource_metadata\s*=\s*"[^"]*"/i, `resource_metadata="${metadata}"`)
    : `${bearer === "Bearer" ? 'Bearer realm="mcp"' : bearer}, resource_metadata="${metadata}"`;
  headers.set("WWW-Authenticate", challenge);
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export function directMcpFailure(): Response {
  return new Response(JSON.stringify({ error: "MCP connection temporarily unavailable" }), {
    status: 503,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
