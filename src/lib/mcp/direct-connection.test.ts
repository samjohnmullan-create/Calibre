import { describe, expect, it } from "vitest";
import { DIRECT_MCP_METADATA_PATH, directMcpMetadata, directMcpChallenge, directMcpOrigin } from "./direct-connection";

describe("Calibre direct MCP discovery", () => {
  it("advertises the direct resource and unchanged Supabase issuer", async () => {
    const request = new Request("https://calibreco.com.au" + DIRECT_MCP_METADATA_PATH);
    const response = directMcpMetadata(request, "projectref", "production");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      resource: "https://calibreco.com.au/mcp-direct",
      authorization_servers: ["https://projectref.supabase.co/auth/v1"],
      bearer_methods_supported: ["header"],
    });
  });

  it("does not trust forwarded origin headers or deployment host in production", () => {
    const request = new Request("https://deployment.example/mcp-direct", {
      headers: { "X-Forwarded-Host": "spoof.example", "X-Forwarded-Proto": "http" },
    });
    expect(directMcpOrigin(request, "production")).toBe("https://calibreco.com.au");
    expect(directMcpOrigin(request, "preview")).toBe("https://deployment.example");
  });

  it("rewrites only unauthorised discovery challenges, retaining token errors", () => {
    const request = new Request("https://calibreco.com.au/mcp-direct");
    const response = directMcpChallenge(request, new Response("unauthorised", {
      status: 401,
      headers: { "WWW-Authenticate": 'Bearer error="invalid_token", resource_metadata="https://old.example/.well-known/oauth-protected-resource"' },
    }), "production");
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
    expect(response.headers.get("WWW-Authenticate")).toContain('resource_metadata="https://calibreco.com.au' + DIRECT_MCP_METADATA_PATH + '"');
    const success = new Response("ok");
    expect(directMcpChallenge(request, success, "production")).toBe(success);
  });

  it("fails closed when OAuth configuration is missing or malformed", () => {
    const request = new Request("https://calibreco.com.au" + DIRECT_MCP_METADATA_PATH);
    expect(directMcpMetadata(request, undefined, "production").status).toBe(503);
    expect(directMcpMetadata(request, "bad/ref", "production").status).toBe(503);
  });

  it("allows only read and preflight requests for the discovery document", () => {
    const url = "https://calibreco.com.au" + DIRECT_MCP_METADATA_PATH;
    expect(directMcpMetadata(new Request(url, { method: "POST" }), "projectref").status).toBe(405);
    expect(directMcpMetadata(new Request(url, { method: "OPTIONS" }), "projectref").status).toBe(204);
  });
});
