// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateOpenRouterArtwork, checkArtworkReferences } from "@/lib/ek/ai/openrouter-artwork.server";
import { applyArtworkFaceCrop } from "@/lib/ek/ai/artwork-reference.server";
import { generateClothing } from "@/lib/ek/ai/clothing-gateway.server";
import { clothingPrompt } from "@/lib/ek/clothing";
import { GROK_IMAGE_MODEL, MUSE_IMAGE_MODEL, TENCENT_IMAGE_MODEL } from "@/lib/ek/ai/cloud-artwork-models";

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

describe("Tencent portrait reference controls", () => {
  const model = TENCENT_IMAGE_MODEL;
  const png = Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
  const refs = [
    { path: "world/face", label: "Face", image: new Blob(["face"], { type: "image/jpeg" }) },
    { path: "world/body", label: "Body", image: new Blob(["body"], { type: "image/jpeg" }) },
  ];

  it("passes supported output settings and directs the model to create a new pose", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: png }] })));
    vi.stubGlobal("fetch", fetcher);
    await generateOpenRouterArtwork("test-key", "Fictional archivist", "1024x1536", false, refs, undefined, model, {
      cloudResolution: "2K", tencent: { referenceMode: "identity", seed: 42, aspectRatio: "4:5", bodyPose: "Standing in profile" },
    });
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body).toMatchObject({ model, seed: 42, aspect_ratio: "4:5", resolution: "2K" });
    expect(body.input_references).toHaveLength(2);
    expect(body.prompt).toContain("Reference 1 supplies facial identity");
    expect(body.prompt).toContain("Disregard their pose");
    expect(body.prompt).toContain("Current body pose: Standing in profile");
    expect(body).not.toHaveProperty("reference_strength");
  });

  it.each([["match", "Match its composition"], ["shared", "own faces"]] as const)(
    "applies the %s reference direction",
    async (referenceMode, expected) => {
      const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: png }] })));
      vi.stubGlobal("fetch", fetcher);
      await generateOpenRouterArtwork("test-key", "Fictional archivist", "1024x1536", false, refs, undefined, model, { tencent: { referenceMode } });
      const body = JSON.parse(fetcher.mock.calls[0][1].body);
      expect(body.prompt).toContain(expected);
      expect(body.bodyPose).toBeUndefined();
      expect(body.seed).toBeUndefined();
    },
  );

  it("requires the crop to belong to the first selected reference and contain a valid square JPEG", async () => {
    const jpeg = readFileSync(new URL("./fixtures/tencent-square-crop.jpg", import.meta.url)).toString("base64");
    expect(() => applyArtworkFaceCrop(refs, { path: "world/body", jpeg })).toThrow("first selected reference");
    expect(() => applyArtworkFaceCrop(refs, { path: "world/face", jpeg: png })).toThrow("crop is invalid");
    const cropped = applyArtworkFaceCrop(refs, { path: "world/face", jpeg });
    expect(cropped[0].image.type).toBe("image/jpeg");
    expect(Buffer.from(await cropped[0].image.arrayBuffer()).toString("base64")).toBe(jpeg);
    expect(cropped[1]).toBe(refs[1]);
  });
});

// Photorealistic remains the output medium even after a close-reference instruction.
it("keeps Tencent photographic rendering separate from the reference's art style", async () => {
  const png = Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
  const fetcher = vi.fn().mockImplementation(async () => Response.json({ data: [{ b64_json: png }] }));
  vi.stubGlobal("fetch", fetcher);
  const refs = [{ path: "world/ref", label: "Painted archivist study", image: new Blob(["mock"], { type: "image/jpeg" }) }];
  await generateOpenRouterArtwork("mock", "A clothed archivist at work", "1024x1536", false, refs, undefined, TENCENT_IMAGE_MODEL,
    { tencent: { referenceMode: "match", photographic: true } });
  const body = JSON.parse(fetcher.mock.calls[0][1].body);
  expect(body.prompt).toContain("Match its composition");
  expect(body.prompt).toContain("Do not reproduce the reference's illustration");
  expect(body.prompt.indexOf("OUTPUT MEDIUM: LIVE-ACTION CAMERA PHOTOGRAPH")).toBeGreaterThan(body.prompt.indexOf("Match its composition"));
  expect(body.input_references).toHaveLength(1);
  await generateOpenRouterArtwork("mock", "A painted portrait of an archivist", "1024x1536", false, refs, undefined, TENCENT_IMAGE_MODEL,
    { tencent: { referenceMode: "match" } });
  expect(JSON.parse(fetcher.mock.calls[1][1].body).prompt).not.toContain("OUTPUT MEDIUM:");
});

describe("Grok and Muse artwork", () => {
  const png = Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
  const figure = new Blob(["private figure"], { type: "image/png" });

  it.each([
    [GROK_IMAGE_MODEL, { resolution: "1K", quality: "low" }],
    [MUSE_IMAGE_MODEL, {}],
  ])("uses the supported parameters for %s in artwork and wardrobe", async (model, settings) => {
    const fetcher = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ data: [{ b64_json: png }] }))));
    vi.stubGlobal("fetch", fetcher);
    await generateOpenRouterArtwork("key", "Landscape atlas", "1536x1024", false, [], undefined, model);
    const cover = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(cover).toEqual(expect.objectContaining({ ...settings, model, aspect_ratio: "3:2", n: 1, stream: false }));
    expect(cover.input_references).toBeUndefined();
    expect(cover.background).toBeUndefined();
    if (model === MUSE_IMAGE_MODEL) {
      expect(cover.resolution).toBeUndefined();
      expect(cover.quality).toBeUndefined();
    }
    const prompt = clothingPrompt({ name: "Archivist" }, "Court", "Linen & wool", "Blue cloak", undefined, undefined, true);
    const result = await generateClothing("key", figure, prompt, "1024x1536", undefined, "high", model);
    const wardrobe = JSON.parse(fetcher.mock.calls[1][1].body);
    expect(wardrobe).toMatchObject({ ...settings, model, aspect_ratio: "2:3", input_references: [{type: "image_url", image_url: {url: expect.stringMatching(/^data:image\/png;base64,/)}}] });
    expect(wardrobe.background).toBeUndefined();
    expect(wardrobe.prompt).toContain("full-body wardrobe concept");
    expect(wardrobe.prompt).toContain("Blue cloak");
    expect(wardrobe.prompt).not.toContain("transparent clothing overlay");
    expect(result.headers.get("X-Image-Format")).toBe("png");
  });

  it("rejects more than three Grok references before calling OpenRouter", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const refs = Array.from({ length: 4 }, (_, i) => ({ path: String(i), label: "Figure", image: figure }));
    await expect(generateOpenRouterArtwork("key", "Character", "1024x1024", false, refs, undefined, GROK_IMAGE_MODEL)).rejects.toMatchObject({ status: 400 });
    expect(fetcher).not.toHaveBeenCalled();
  });
});


it("requests true maximum native 2:1 GPT Sunburst map size and maximum quality without affecting normal image requests",async()=>{
 const png=Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64"),fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:png}]})));
 vi.stubGlobal("fetch",fetcher);
 await generateOpenRouterArtwork("key","Atlas","3840x1920",false,[],undefined,undefined,{legacyModel:"openai/gpt-image-2.6-sunburst",map:true,binary:true,nativeAtlasFinal:true});
 const body=JSON.parse(fetcher.mock.calls[0][1].body);
 expect(body).toMatchObject({model:"openai/gpt-image-2.6-sunburst",size:"3840x1920",quality:"max",output_format:"webp",output_compression:100,background:"opaque",n:1});
 expect(body.aspect_ratio).toBeUndefined();
 await expect(generateOpenRouterArtwork("key","Atlas","4096x2048",false,[],undefined,undefined,{legacyModel:"openai/gpt-image-2.6-sunburst",map:true,nativeAtlasFinal:true})).rejects.toThrow(/Invalid native Atlas/);
 expect(fetcher).toHaveBeenCalledTimes(1);
});


describe("Seedream native Atlas artists",()=>{
 it.each([["bytedance-seed/seedream-5-5","2048x1024","2K"],["bytedance-seed/seedream-4.5","4096x2048","4K"]] as const)("routes %s at its native tier",async(model,size,tier)=>{
  const jpeg=Buffer.from([255,216,255,217]).toString("base64"),fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:jpeg}]})));
  vi.stubGlobal("fetch",fetcher);
  await generateOpenRouterArtwork("key","Fantasy atlas",size,false,[],undefined,undefined,{legacyModel:model,map:true,binary:true,seedreamAtlasFinal:tier});
  const body=JSON.parse(fetcher.mock.calls[0][1].body);
  expect(body).toMatchObject({model,resolution:tier,aspect_ratio:"2:1",output_format:"jpeg",n:1});
  expect(body.quality).toBeUndefined();expect(body.size).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it("rejects an unsupported Seedream 5.5 4K request rather than silently falling back",async()=>{
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  await expect(generateOpenRouterArtwork("key","Atlas","4096x2048",false,[],undefined,undefined,{legacyModel:"bytedance-seed/seedream-5-5",map:true,seedreamAtlasFinal:"4K"})).rejects.toThrow(/Invalid Seedream Atlas/);
  expect(fetcher).not.toHaveBeenCalled();
 });
});

describe("Tencent Atlas image delivery",()=>{
  const png=Buffer.from([137,80,78,71,13,10,26,10,0]);
  const link="https://storage.googleapis.com/openrouter-generated-media-us/v1/result.png?X-Goog-Signature=test";
  const options={map:true,binary:true,cloudResolution:"4K" as const,tencent:{aspectRatio:"2:1" as const}};
  const render=()=>generateOpenRouterArtwork("test-key","Atlas continent","4096x2048",false,[],undefined,TENCENT_IMAGE_MODEL,options);
  it("downloads the signed result once without credentials or redirects, preserving native bytes",async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(Response.json({data:[{url:link,media_type:"image/png"}]}))
      .mockResolvedValueOnce(new Response(png));
    vi.stubGlobal("fetch",fetcher);
    const result=await render();
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({resolution:"4K",aspect_ratio:"2:1",response_format:"url"});
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1][0]).toBe(link);
    expect(fetcher.mock.calls[1][1]).toMatchObject({redirect:"error",credentials:"omit"});
    expect(fetcher.mock.calls[1][1].headers).toBeUndefined();
    expect(Buffer.from(await result.arrayBuffer())).toEqual(png);
  });
  it.each([
    "https://storage.googleapis.com/openrouter-generated-media-eu/v2/result.png?Signature=legacy",
    "https://openrouter-generated-media-us.storage.googleapis.com/output/result.png?X-Goog-Signature=test",
    "https://aigc-output-image-file-1326893053.cos.ap-guangzhou.myqcloud.com/result/main.png?q-signature=test",
  ])("accepts trusted alternate delivery URL %s",async(url)=>{
    const fetcher=vi.fn().mockResolvedValueOnce(Response.json({data:[{url}]})).mockResolvedValueOnce(new Response(png));
    vi.stubGlobal("fetch",fetcher);
    expect(Buffer.from(await (await render()).arrayBuffer())).toEqual(png);
    expect(fetcher.mock.calls[1][0]).toBe(url);
    expect(fetcher.mock.calls[1][1]).toMatchObject({redirect:"error",credentials:"omit"});
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("downloads an OpenRouter-hosted image without sending credentials",async()=>{
    const url="https://openrouter.ai/api/v1/images/download/test?signature=secret";
    const fetcher=vi.fn().mockResolvedValueOnce(Response.json({data:[{url}]})).mockResolvedValueOnce(new Response(png));
    vi.stubGlobal("fetch",fetcher);
    expect(Buffer.from(await (await render()).arrayBuffer())).toEqual(png);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1]).toEqual([url,expect.objectContaining({redirect:"manual",credentials:"omit"})]);
    expect(fetcher.mock.calls[1][1].headers).toBeUndefined();
  });
  it("follows one OpenRouter redirect to a trusted media bucket",async()=>{
    const url="https://openrouter.ai/api/v1/images/download/test";
    const fetcher=vi.fn().mockResolvedValueOnce(Response.json({data:[{url}]}))
      .mockResolvedValueOnce(new Response(null,{status:302,headers:{Location:link}}))
      .mockResolvedValueOnce(new Response(png));
    vi.stubGlobal("fetch",fetcher);
    expect(Buffer.from(await (await render()).arrayBuffer())).toEqual(png);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls[2]).toEqual([link,expect.objectContaining({redirect:"error",credentials:"omit"})]);
    expect(fetcher.mock.calls[2][1].headers).toBeUndefined();
  });
  it.each(["http://127.0.0.1/private","https://openrouter.ai/second","https://openrouter.ai.evil.example/image","https://storage.googleapis.com/other-bucket/test"])("blocks an unsafe OpenRouter redirect %s",async(location)=>{
    const fetcher=vi.fn().mockResolvedValueOnce(Response.json({data:[{url:"https://openrouter.ai/api/v1/images/download/test"}]}))
      .mockResolvedValueOnce(new Response(null,{status:302,headers:{Location:location}}));
    vi.stubGlobal("fetch",fetcher);
    await expect(render()).rejects.toThrow("could not be downloaded");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("accepts an inline image in the URL field without fetching it",async()=>{
    const fetcher=vi.fn().mockResolvedValue(Response.json({data:[{url:"data:image/png;base64,"+png.toString("base64")}]}));
    vi.stubGlobal("fetch",fetcher);
    expect(Buffer.from(await (await render()).arrayBuffer())).toEqual(png);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("diagnoses unknown hosts without disclosing signed URLs or retrying",async()=>{
    const fetcher=vi.fn().mockResolvedValue(Response.json({data:[{url:"https://unknown.example/private?signature=SECRET"}]},{headers:{"X-Generation-Id":"gen-host-test"}}));
    vi.stubGlobal("fetch",fetcher);
    const failure = await render().catch(error => error);
    expect(failure.message).toMatch(/host: unknown.example.*Generation reference: gen-host-test/);
    expect(failure.message).not.toMatch(/SECRET|private/);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("supports the inline fallback without a second call",async()=>{
    const fetcher=vi.fn().mockResolvedValue(Response.json({data:[{b64_json:png.toString("base64")}]}));
    vi.stubGlobal("fetch",fetcher);
    expect(Buffer.from(await (await render()).arrayBuffer())).toEqual(png);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it.each(["https://openrouter.ai.evil.example/image","https://openrouter.ai:8443/image","https://user@openrouter.ai/image","http://127.0.0.1/private","https://storage.googleapis.com/other-bucket/v1/result.png?X-Goog-Signature=x","https://storage.googleapis.com.evil.example/openrouter-generated-media-us/v1/result.png?X-Goog-Signature=x","https://openrouter-generated-media-us.storage.googleapis.com.evil.example/result.png","https://other.storage.googleapis.com/result.png","https://aigc-output-image-file-999.cos.ap-guangzhou.myqcloud.com/result.png","https://user@storage.googleapis.com/openrouter-generated-media-us/result.png","https://storage.googleapis.com:8443/openrouter-generated-media-us/result.png","https://storage.googleapis.com/openrouter-generated-media-us/../other-bucket/result.png"])("rejects untrusted download links %s", async(url)=>{
    const fetcher=vi.fn().mockResolvedValue(Response.json({data:[{url}]}));
    vi.stubGlobal("fetch",fetcher);
    await expect(render()).rejects.toThrow("unrecognized image download link");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("reports the sanitized upstream generation ID instead of a raw provider error",async()=>{
    const fetcher=vi.fn().mockResolvedValue(Response.json({error:{message:"private upstream error"}},{headers:{"X-Generation-Id":"gen-test-123"}}));
    vi.stubGlobal("fetch",fetcher);
    await expect(render()).rejects.toThrow("Generation reference: gen-test-123");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("rejects oversized downloads without another paid generation",async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(Response.json({data:[{url:link}]}))
      .mockResolvedValueOnce(new Response(png,{headers:{"Content-Length":String(19*1024*1024)}}));
    vi.stubGlobal("fetch",fetcher);
    await expect(render()).rejects.toThrow("exceeded the image size limit");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("Atlas provider failure diagnostics",()=>{
 const render=()=>generateOpenRouterArtwork("test-key","Map", "1024x1024",false,[],undefined,TENCENT_IMAGE_MODEL,{map:true});
 it.each([[502,"HTTP 502","failed to complete"],[503,"HTTP 503","temporarily unavailable"],[504,"HTTP 504","timed out"],[413,"HTTP 413","size of the reference request"]] as const)("identifies HTTP %s without exposing private upstream errors or retrying",async(status,code,reason)=>{
  const fetcher=vi.fn().mockResolvedValue(Response.json({error:{message:"PRIVATE provider payload"}},{status,headers:{"X-Generation-Id":"gen-test-502"}}));
  vi.stubGlobal("fetch",fetcher);
  const error=await render().catch(e=>e);
  expect(error.message).toContain(code);expect(error.message).toContain(reason);expect(error.message).toContain("gen-test-502");
  expect(error.message).not.toContain("PRIVATE");expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it("recognizes routing restrictions and sanitizes a response-body generation id",async()=>{
  const fetcher=vi.fn().mockResolvedValue(Response.json({id:"gen-body-id",error:{message:"No eligible providers for request"}},{status:503}));
  vi.stubGlobal("fetch",fetcher);
  await expect(render()).rejects.toThrow(/No eligible provider.*gen-body-id/);
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it("reports network failure rather than a generic render error without retrying",async()=>{
  const fetcher=vi.fn().mockRejectedValue(new Error("PRIVATE url"));
  vi.stubGlobal("fetch",fetcher);
  const error=await render().catch(e=>e);
  expect(error.message).toContain("connection was interrupted");expect(error.message).not.toContain("PRIVATE");
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
});
