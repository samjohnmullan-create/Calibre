// @vitest-environment node
import {afterEach,describe,expect,it,vi} from "vitest";
import {figurePrompt,FIGURE_MODELS,figureSize,riverflowCanvasAllowed} from "@/lib/ek/culture";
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

describe("Figure creation modes",()=>{
  const entry={name:"Arden",type:"character",summary:"A forest traveller"};
  it("keeps fixed wardrobe framing and lets custom traits take priority",()=>{
    const prompt=figurePrompt(entry,"",{mode:"custom",custom:{height:"190 cm",build:"athletic",style:"realistic"}});
    expect(prompt).toContain("takes priority");expect(prompt).toContain("190 cm");expect(prompt).toContain("transparent background");expect(prompt).toContain("A-pose");
  });
  it("uses selected artwork for visual identity in reference mode",()=>{expect(figurePrompt(entry,"",{mode:"references"})).toContain("primary visual identity");});
  it("routes Riverflow through its native WebP adapter",async()=>{
    const bytes=Buffer.alloc(30);bytes.write("RIFF",0);bytes.write("WEBP",8);bytes.write("VP8X",12);bytes[20]=16;
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:bytes.toString("base64")}]})));vi.stubGlobal("fetch",fetcher);
    const response=await generateBaseFigure("key","Neutral figure",[],undefined,"medium",FIGURE_MODELS[1]);
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({model:FIGURE_MODELS[1],background:"transparent",output_format:"webp",size:"1024x1536"});expect(response.headers.get("X-Image-Format")).toBe("webp");
  });
});

describe("Riverflow larger figure sizes",()=>{
 it("uses larger native canvas only for Riverflow",()=>{expect(figureSize(FIGURE_MODELS[1],"high")).toBe("1536x2304");expect(figureSize(FIGURE_MODELS[1],"ultra")).toBe("2560x3840");expect(figureSize(FIGURE_MODELS[0],"ultra")).toBe("1024x1536");});
 it("supports high resolution matching wardrobe canvases but rejects excessive dimensions",()=>{expect(riverflowCanvasAllowed(2560,3840)).toBe(true);expect(riverflowCanvasAllowed(4096,4096)).toBe(false);expect(riverflowCanvasAllowed(5000,1000)).toBe(false);});
 it("requests Ultra directly from provider",async()=>{const bytes=Buffer.alloc(30);bytes.write("RIFF",0);bytes.write("WEBP",8);bytes.write("VP8X",12);bytes[20]=16;const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:bytes.toString("base64")}]})));vi.stubGlobal("fetch",fetcher);await generateBaseFigure("key","Neutral figure",[],undefined,"medium",FIGURE_MODELS[1],"ultra");expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({size:"2560x3840",output_format:"webp",background:"transparent"});});
});
