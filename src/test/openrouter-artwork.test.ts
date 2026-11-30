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


describe("explicit OpenRouter cloud models", () => {
  const png = Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
  const ref = {path:"world/a",label:"Cover",image:new Blob(["abc"],{type:"image/png"})};
  it.each([
    ["bytedance-seed/seedream-5-0-pro", "2:3"],
    ["tencent/hy-image-v3.5-preview", "2:3"],
    ["recraft/recraft-v4.1", "3:4"],
    ["recraft/recraft-v4", "3:4"],
  ])("routes %s with references and a supported portrait ratio", async (model, ratio) => {
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:png}]})));
    vi.stubGlobal("fetch",fetcher);
    await generateOpenRouterArtwork("test-key","A fictional archivist","1024x1536",false,[ref],undefined,model);
    const body=JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body).toMatchObject({model,aspect_ratio:ratio,n:1,stream:false,input_references:[{type:"image_url"}]});
    expect(body.quality).toBeUndefined();
    expect(body.background).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("rejects unknown models, excess references and unsupported transparent requests before calling provider", async () => {
    const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
    await expect(generateOpenRouterArtwork("key","Castle","1024x1024",false,[],undefined,"unknown")).rejects.toMatchObject({status:400});
    await expect(generateOpenRouterArtwork("key","Castle","1024x1024",false,[ref,ref],undefined,"recraft/recraft-v4")).rejects.toMatchObject({status:400});
    await expect(generateOpenRouterArtwork("key","Castle","1024x1024",true,[],undefined,"recraft/recraft-v4.1")).rejects.toMatchObject({status:400});
    expect(fetcher).not.toHaveBeenCalled();
  });
});

it("requests native transparent output for clothing regardless of configured default",async()=>{vi.stubEnv("OPENROUTER_IMAGE_MODEL","unknown");const png=Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:png}]})));vi.stubGlobal("fetch",fetcher);await generateOpenRouterArtwork("key","Garment overlay","1024x1536",true,[],undefined,undefined,{legacyModel:"openai/gpt-image-2.6-flare",quality:"high"});expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({model:"openai/gpt-image-2.6-flare",background:"transparent",output_format:"png",quality:"high",aspect_ratio:"2:3"});});


describe("Riverflow clothing trial",()=>{
  const webp=Buffer.from([82,73,70,70,22,0,0,0,87,69,66,80,86,80,56,88,10,0,0,0,16,0,0,0,0,0,0,0,0,0]);
  const model="sourceful/riverflow-v2.6-pro";
  it("requests native WebP and exact dimensions without unsupported GPT quality",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:webp.toString("base64")}]})));vi.stubGlobal("fetch",fetcher);
    const res=await generateOpenRouterArtwork("key","Garment","800x1200",true,[],undefined,undefined,{legacyModel:model});
    const body=JSON.parse(fetcher.mock.calls[0][1].body);expect(body).toMatchObject({model,size:"800x1200",background:"transparent",output_format:"webp"});expect(body.quality).toBeUndefined();expect(res.headers.get("X-Image-Format")).toBe("webp");
  });
  it("rejects WebP without alpha metadata",async()=>{
    const opaque=Buffer.from(webp);opaque[20]=0;vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:opaque.toString("base64")}]}))));
    await expect(generateOpenRouterArtwork("key","Garment","800x1200",true,[],undefined,undefined,{legacyModel:model})).rejects.toThrow("alpha channel");
  });
});


describe("Tencent native resolutions",()=>{
  it.each(["1K","1.5K","2K","4K"] as const)("forwards %s without changing aspect ratio",async(resolution)=>{
    const image=Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:image}]})));
    vi.stubGlobal("fetch",fetcher);
    await generateOpenRouterArtwork("key","A detailed reference sheet","1536x1024",false,[],undefined,"tencent/hy-image-v3.5-preview",{cloudResolution:resolution});
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({resolution,aspect_ratio:"3:2",model:"tencent/hy-image-v3.5-preview"});
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("rejects Tencent-only resolution on other models before calling provider",async()=>{
    const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
    await expect(generateOpenRouterArtwork("key","Castle","1024x1024",false,[],undefined,"recraft/recraft-v4",{cloudResolution:"4K"})).rejects.toMatchObject({status:400});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("retains original 1K default",async()=>{
    const image=Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:image}]})));
    vi.stubGlobal("fetch",fetcher);
    await generateOpenRouterArtwork("key","Castle","1024x1024",false,[],undefined,"tencent/hy-image-v3.5-preview");
    expect(JSON.parse(fetcher.mock.calls[0][1].body).resolution).toBe("1K");
  });
});
