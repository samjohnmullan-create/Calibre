// Bounded, content-free diagnostic metadata for troubleshooting MCP discovery.
// Never log the raw request, response, arguments, tokens, cookies or user data.
const REQUEST_LIMIT = 16 * 1024;
const DISCOVERY_LIMIT = 2 * 1024 * 1024;
const METHODS = new Set(["initialize", "notifications/initialized", "tools/list", "tools/call", "server/discover", "ping", "resources/list", "prompts/list", "resources/templates/list"]);
const DISCOVERY = new Set(["initialize", "tools/list", "server/discover"]);
type JsonObject = Record<string, unknown>;
function object(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
}
function version(value: unknown) {
  return typeof value === "string" && /^20\d{2}-\d{2}-\d{2}$/.test(value) ? value : undefined;
}
async function boundedJson(message: Request | Response, limit: number): Promise<{ value?: unknown; bytes?: number }> {
  const length = message.headers.get("content-length");
  if (length && Number(length) > limit) return {};
  if (!message.body || !message.headers.get("content-type")?.toLowerCase().includes("application/json")) return {};
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    reader = message.clone().body?.getReader();
    if (!reader) return {};
    let bytes = 0;
    let raw = "";
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) return {};
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    return { value: JSON.parse(raw), bytes };
  } catch {
    return {};
  } finally {
    // On a tee, cancellation can wait for the original stream, so do not await it.
    if (reader) void reader.cancel().catch(() => {});
  }
}
export async function inspectMcpRequest(request: Request) {
  const info = request.method === "POST" ? await boundedJson(request, REQUEST_LIMIT) : {};
  const value = object(info.value);
  const rpcMethod = typeof value.method === "string" && METHODS.has(value.method) ? value.method : undefined;
  return {
    httpMethod: request.method === "POST" ? "POST" : request.method === "GET" ? "GET" : request.method === "DELETE" ? "DELETE" : "other",
    rpcMethod: rpcMethod ?? "unknown",
    protocolVersion: version(request.headers.get("MCP-Protocol-Version")) ?? version(object(value.params).protocolVersion),
    bearerPresent: request.headers.get("Authorization")?.startsWith("Bearer ") ?? false,
  };
}
export async function inspectMcpResponse(request: Awaited<ReturnType<typeof inspectMcpRequest>>, response: Response) {
  const mediaType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const result = {
    httpStatus: response.status,
    responseType: mediaType === "application/json" ? "json" : mediaType === "text/event-stream" ? "sse" : "other",
    sessionHeaderPresent: response.headers.has("Mcp-Session-Id"),
  };
  if (!DISCOVERY.has(request.rpcMethod)) return result;
  const parsed = await boundedJson(response, DISCOVERY_LIMIT);
  const envelope = object(parsed.value);
  const data = object(envelope.result);
  const tools = Array.isArray(data.tools) ? data.tools : Array.isArray(envelope.tools) ? envelope.tools : undefined;
  const code = object(envelope.error).code;
  return {
    ...result,
    discoveryBytes: parsed.bytes,
    negotiatedVersion: version(data.protocolVersion),
    toolCount: tools?.length,
    rpcErrorCode: typeof code === "number" && Number.isSafeInteger(code) ? code : undefined,
    invalidToolDescriptors: tools?.filter(tool => {
      const descriptor = object(tool);
      const schema = object(descriptor.inputSchema);
      return typeof descriptor.name !== "string" || schema.type !== "object";
    }).length,
  };
}
