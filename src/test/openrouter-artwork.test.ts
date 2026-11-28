// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateOpenRouterArtwork, checkArtworkReferences } from "@/lib/ek/ai/openrouter-artwork.server";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Independent Spark artwork adapter", () => {
  it("uses the documented endpoint and returns a single non-replayable final frame", async () => {
    vi.stubEnv("OPENROUTER_IMAGE_MODEL", "openai/gpt-image-2.6-flare");
    const image = Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:image}]})));
    vi.stubGlobal("fetch", fetcher);
    const result = await generateOpenRouterArtwork("test-key", "Watercolor of a castle", "1024x1536", false, []);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe("https://openrouter.ai/api/v1/images");
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({model:"openai/gpt-image-2.6-flare",aspect_ratio:"2:3",n:1,stream:false,quality:"medium"});
    expect(result.headers.get("X-Image-Replay")).toBe("disabled");
    expect(result.headers.get("X-Image-Format")).toBe("png");
    expect(await result.text()).toContain(image);
  });
  it("uses private reference bytes as documented data URL objects", async () => {
    vi.stubEnv("OPENROUTER_IMAGE_MODEL", "openai/gpt-image-2.6-flare");
    const image = Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:image}]})));
    vi.stubGlobal("fetch", fetcher);
    await generateOpenRouterArtwork("test-key","Castle", "1024x1024", true, [{path:"world/a",label:"Cover",image:new Blob(["abc"],{type:"image/png"})}]);
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({background:"transparent",input_references:[{type:"image_url",image_url:{url:"data:image/png;base64,YWJj"}}]});
  });
  it("reports provider refusal without retrying or disclosing raw errors", async () => {
    vi.stubEnv("OPENROUTER_IMAGE_MODEL", "openai/gpt-image-2.6-flare");
    const fetcher=vi.fn().mockResolvedValue(new Response("private upstream message",{status:403}));
    vi.stubGlobal("fetch",fetcher);
    await expect(generateOpenRouterArtwork("test-key","Castle","1024x1024",false,[])).rejects.toMatchObject({status:403,message:expect.not.stringContaining("private upstream")});
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("rejects oversized reference lists", () => {
    expect(()=>checkArtworkReferences(Array.from({length:5},(_,i)=>({path:String(i),label:"Art",image:new Blob()})))).toThrow("up to four");
  });
  it("rejects a response that contains no image", async () => {
    vi.stubEnv("OPENROUTER_IMAGE_MODEL", "openai/gpt-image-2.6-flare");
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response('{"data":[]}')));
    await expect(generateOpenRouterArtwork("test-key","Castle","1024x1024",false,[])).rejects.toThrow("no usable inline image");
  });
});
