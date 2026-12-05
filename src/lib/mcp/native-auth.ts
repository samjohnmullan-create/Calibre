import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, type JWTPayload } from "jose";
import type { AuthContext } from "./tool-contract";

export const NATIVE_MCP_PATH = "/mcp-native";
export const NATIVE_MCP_METADATA_PATH = "/.well-known/oauth-protected-resource/mcp-native";
export const NATIVE_FULL_PATH = "/mcp-native-full";
export const NATIVE_FULL_METADATA_PATH = "/.well-known/oauth-protected-resource/mcp-native-full";
const PRODUCTION_ORIGIN = "https://calibreco.com.au";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keysets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export function nativeIssuer(projectRef = process.env.SUPABASE_PROJECT_ID ?? import.meta.env.VITE_SUPABASE_PROJECT_ID): string {
  if (!projectRef || !/^[a-z0-9-]+$/.test(projectRef)) throw new Error("MCP issuer configuration unavailable");
  return `https://${projectRef}.supabase.co/auth/v1`;
}
export function nativeOrigin(request: Request, deployment = process.env.VERCEL_ENV): string {
  return deployment === "production" ? PRODUCTION_ORIGIN : new URL(request.url).origin;
}
export function verifiedCaller(payload: JWTPayload, token: string): AuthContext | null {
  // These claims must already have been cryptographically verified by jwtVerify.
  if (typeof payload.sub !== "string" || !UUID.test(payload.sub)
    || typeof payload.client_id !== "string" || !UUID.test(payload.client_id)
    || payload.role !== "authenticated" || payload.is_anonymous === true) return null;
  const id = payload.sub;
  return { getToken: () => token, getUserId: () => id };
}
export async function authenticateNative(request: Request, issuer: string, testKeys?: JWTVerifyGetKey): Promise<AuthContext | null> {
  const bearer = request.headers.get("Authorization")?.match(/^Bearer ([^\s,]+)$/i);
  if (!bearer || bearer[1].length > 16384) return null;
  const token = bearer[1];
  try {
    let keys = testKeys ?? keysets.get(issuer);
    if (!keys) {
      keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks.json"), { timeoutDuration: 5000 });
      keysets.set(issuer, keys as ReturnType<typeof createRemoteJWKSet>);
    }
    const { payload } = await jwtVerify(token, keys, {
      issuer, audience: "authenticated", algorithms: ["ES256", "RS256"],
      requiredClaims: ["sub", "exp", "iat", "client_id", "role"],
      clockTolerance: 5,
    });
    return verifiedCaller(payload, token);
  } catch {
    // Never log tokens, payloads, or untrusted claims.
    return null;
  }
}
export function nativeMetadata(request: Request, issuer: string, deployment?: string): Response {
  const headers = {
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  };
  if (request.method === "OPTIONS") return new Response(null, {status:204, headers});
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, {status:405,headers:{...headers,Allow:"GET, HEAD, OPTIONS"}});
  }
  return new Response(request.method === "HEAD" ? null : JSON.stringify({
    resource: nativeOrigin(request, deployment) + (new URL(request.url).pathname === NATIVE_FULL_METADATA_PATH ? NATIVE_FULL_PATH : NATIVE_MCP_PATH),
    resource_name: new URL(request.url).pathname === NATIVE_FULL_METADATA_PATH ? "Calibre Native Full" : "Calibre Native",
    authorization_servers: [issuer],
    bearer_methods_supported: ["header"],
  }), {status:200,headers});
}
export function nativeUnauthorized(request: Request, deployment?: string): Response {
  return Response.json({error:"unauthorized"}, {status:401,headers:{
    "WWW-Authenticate": `Bearer realm="calibre", resource_metadata="${nativeOrigin(request, deployment) + (new URL(request.url).pathname === NATIVE_FULL_PATH ? NATIVE_FULL_METADATA_PATH : NATIVE_MCP_METADATA_PATH)}"`,
    "Cache-Control": "no-store",
  }});
}
