import { authenticateNative, nativeIssuer, nativeOrigin, nativeUnauthorized, NATIVE_FULL_PATH } from "./native-auth";
import { handleNativeProtocol } from "./native-server";

export async function handleNativeMcp(request: Request, issuer = nativeIssuer()): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (origin && origin !== nativeOrigin(request)) {
    return Response.json({error:"origin_not_allowed"},{status:403,headers:{"Cache-Control":"no-store"}});
  }
  const caller = await authenticateNative(request, issuer);
  if (!caller) return nativeUnauthorized(request);
  // Server-to-client notification streams are optional. All supported tools use POST.
  if (request.method !== "POST") {
    return new Response(null, {status:405,headers:{Allow:"POST","Cache-Control":"no-store"}});
  }
  try {
    const started = Date.now();
    const response = await handleNativeProtocol(request, caller, undefined, new URL(request.url).pathname === NATIVE_FULL_PATH ? "full" : "compact");
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "no-store");
    console.info("[calibre-native] request", { status: response.status, durationMs: Date.now()-started });
    return new Response(response.body, {status:response.status,statusText:response.statusText,headers});
  } catch {
    console.warn("[calibre-native] protocol failed");
    return Response.json({error:"MCP connection temporarily unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
