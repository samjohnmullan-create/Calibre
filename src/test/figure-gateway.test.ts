// @vitest-environment node
import {afterEach,describe,expect,it,vi} from "vitest";
import {generateBaseFigure,figureModel} from "@/lib/ek/ai/figure-gateway.server";
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
const png=Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
describe("Independent Calibre figure generation",()=>{
  it("uses OpenRouter, a fixed native-alpha model and portrait framing even if the legacy model is misconfigured",async()=>{
    vi.stubEnv("OPENROUTER_IMAGE_MODEL","unknown");
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:png}]})));vi.stubGlobal("fetch",fetcher);
    const result=await generateBaseFigure("key","Neutral figure",[],undefined,"high");
    expect(fetcher).toHaveBeenCalledTimes(1);expect(fetcher.mock.calls[0][0]).toBe("https://openrouter.ai/api/v1/images");
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({model:figureModel,background:"transparent",output_format:"png",aspect_ratio:"2:3",quality:"high",n:1,stream:false});
    expect(result.headers.get("X-Image-Replay")).toBe("disabled");
    expect(result.headers.get("X-Image-Format")).toBe("png");
  });
  it("preserves reference image data and base outfit direction",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:png}]})));vi.stubGlobal("fetch",fetcher);
    await generateBaseFigure("key","Neutral figure",[{path:"world/cover.png",label:"Cover",image:new Blob(["abc"],{type:"image/png"})}]);
    const body=JSON.parse(fetcher.mock.calls[0][1].body);expect(body.input_references).toEqual([{type:"image_url",image_url:{url:"data:image/png;base64,YWJj"}}]);expect(body.prompt).toContain("neutral undergarment base");
  });
  it("does not retry provider failures",async()=>{const fetcher=vi.fn().mockResolvedValue(new Response("declined",{status:403}));vi.stubGlobal("fetch",fetcher);await expect(generateBaseFigure("key","Neutral figure")).rejects.toMatchObject({status:403});expect(fetcher).toHaveBeenCalledTimes(1);});
});
