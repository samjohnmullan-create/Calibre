// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { coverModel, FILL_ACTION, seedreamCost } from "@/lib/ek/artwork-generation";
import { actionCost } from "@/lib/ek/coins";
import { coverStream, generateCover } from "@/lib/ek/ai/seedream.server";
import { streamImage } from "@/lib/ek/ai/stream-image";

afterEach(() => vi.unstubAllGlobals());
describe("Seedream cover trial and fill prices", () => {
  it("quotes empty slot filling at the same 5 coins billed by the server", () => {
    expect(actionCost([{ action: "text", coins: 10 }, { action: "assist", coins: 5 }], [FILL_ACTION])).toBe(5);
  });
  it("switches opaque portraits/covers but preserves transparent artwork", () => {
    expect(coverModel(false)).toBe("bytedance/seedream-5-pro");
    expect(coverModel(true)).toBe("openai/gpt-image-2.5-sunburst");
  });
  it("accounts for the per-reference Seedream credit charge", () => {
    expect(seedreamCost(0)).toBe(0.18);
    expect(seedreamCost(2)).toBe(0.42);
    expect(seedreamCost(10)).toBe(1.38);
  });
  it("uses the native streamed request and includes private reference bytes in order", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("ok")); vi.stubGlobal("fetch", fetcher);
    await generateCover("test", "Portrait", "1024x1536", [{ path: "world/a", label: "Cover", image: new Blob(["abc"], { type: "image/jpeg" }) }]);
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://ai.gateway.lovable.dev/v1/images/generations");
    const body = JSON.parse(init.body);
    expect(Object.keys(body).sort()).toEqual(["input", "model", "stream"]);
    expect(body).toMatchObject({ model: "bytedance/seedream-5-pro", stream: true, input: { size: "1024x1536", image: ["data:image/jpeg;base64,YWJj"] } });
  });
  it("rejects too many references without silently dropping art or sending a paid request", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    await expect(generateCover("test", "Portrait", "1024x1536", Array.from({ length: 11 }, (_, i) => ({ path: `world/${i}`, label: "Art", image: new Blob() })))).rejects.toThrow("up to 10");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("refunds an error stream once and prevents a second paid generation", async () => {
    const refund = vi.fn().mockResolvedValue(undefined);
    const response = coverStream(new Response('event: error\ndata: {"type":"error","error":{"message":"Failed"}}\n\n'), refund);
    expect(response.headers.get("X-Image-Replay")).toBe("disabled");
    await response.text();
    expect(refund).toHaveBeenCalledTimes(1);
  });
  it("relays final JPEG without refund", async () => {
    const refund = vi.fn();
    const payload = 'event: image_generation.completed\ndata: {"b64_json":"YWJj"}\n\n';
    const response = coverStream(new Response(payload), refund);
    expect(response.headers.get("X-Image-Format")).toBe("jpeg");
    expect(await response.text()).toBe(payload);
    expect(refund).not.toHaveBeenCalled();
  });
  it("does not replay a Seedream stream that ends without an image", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(": keepalive\n\n", { headers: { "X-Image-Replay": "disabled" } }));
    vi.stubGlobal("fetch", fetcher);
    await expect(streamImage("/api/generate-artwork", {}, vi.fn())).rejects.toThrow("did not finish");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("never replays a map request if the completed stream is missing", async ()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(": keepalive\n\n"));
    vi.stubGlobal("fetch",fetcher);
    await expect(streamImage("/api/generate-map",new FormData(),vi.fn())).rejects.toThrow("No automatic retry");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("decodes the final Seedream frame as JPEG", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('event: image_generation.completed\ndata: {"b64_json":"YWJj"}\n\n', { headers: { "X-Image-Format": "jpeg", "X-Image-Replay": "disabled" } })));
    const frame = vi.fn(); await streamImage("/api/generate-artwork", {}, frame);
    expect(frame).toHaveBeenCalledWith("data:image/jpeg;base64,YWJj", true);
  });
  it("receives the exact Atlas render receipt without replacing the image event",async()=>{
    const receipt={model:"tencent/test",prompt:"Registered mask guidance",references:[{path:"world-paint",label:"placement diagram"}],visibleMasks:3,writtenMaskRecords:2};
    const events='event: atlas.render_receipt\ndata: '+JSON.stringify(receipt)+'\n\nevent: image_generation.completed\ndata: {"b64_json":"YWJj"}\n\n';
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(events,{headers:{"X-Image-Replay":"disabled"}})));
    const frame=vi.fn(),received=vi.fn();await streamImage("/api/generate-map",{},frame,undefined,undefined,received);
    expect(received).toHaveBeenCalledWith(receipt);expect(frame).toHaveBeenCalledWith("data:image/png;base64,YWJj",true);
  });
});