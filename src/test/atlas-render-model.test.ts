// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { encode } from "jpeg-js";
import { ATLAS_FINAL_GPT, ATLAS_FINAL_TENCENT, ATLAS_FINAL_SEEDREAM_55, ATLAS_FINAL_SEEDREAM_45 } from "@/lib/ek/atlas-final-artwork";
import { renderModels, renderModelSettings, validDrawRenderSize, renderRequestSize, gptRenderQuality, ATLAS_GPT_FLARE } from "@/lib/ek/atlas-render-model";
import { generateOpenRouterArtwork } from "@/lib/ek/ai/openrouter-artwork.server";

const [tencent, standard, hd, gpt] = [ATLAS_FINAL_TENCENT,ATLAS_FINAL_SEEDREAM_55,ATLAS_FINAL_SEEDREAM_45,ATLAS_FINAL_GPT];
afterEach(() => vi.unstubAllGlobals());
it("limits edit choices to multi-reference models at the billed resolution", () => {
  for (const kind of ["region","settlement","refresh"] as const) {
    for (const size of ["1536x1024","1024x1024","1024x1536"]) {
      expect(renderModels(kind,size).map(x=>x.id)).toEqual([tencent,standard,gpt,ATLAS_GPT_FLARE]);
    }
    for (const size of ["3072x2048","2048x2048","2048x3072"]) {
      expect(renderModels(kind,size).map(x=>x.id)).toEqual([tencent,hd,gpt,ATLAS_GPT_FLARE]);
    }
  }
  expect(renderModels("draw-land","3840x1920").map(x=>x.id)).toEqual([gpt,tencent,hd,ATLAS_GPT_FLARE]);
  expect(renderModels("draw-land","2048x1024")).toEqual([]);
  expect(renderModels("region","4096x2048")).toEqual([]);
  expect(renderModels("refresh","4096x2048").map(x=>x.id)).toEqual([tencent,hd,gpt,ATLAS_GPT_FLARE]);
  expect(renderModels("settlement","1x1")).toEqual([]);
  expect(renderModelSettings(standard,"2048x3072")).toBeNull();
  expect(renderModelSettings(hd,"2048x3072")).toMatchObject({aspect_ratio:"2:3",resolution:"4K"});
  expect(renderModelSettings(gpt,"4096x2048")).toMatchObject({size:"3840x1920",quality:"max"});
  expect(validDrawRenderSize(gpt,4096,2048)).toBe(false);
  expect(validDrawRenderSize(hd,4096,2048)).toBe(true);
  expect(validDrawRenderSize(hd,2048,1024)).toBe(false);
  expect(validDrawRenderSize("unknown",3840,1920)).toBe(false);
});

const refs = ["paint","crop"].map(name=>({path:name,label:name,image:new Blob([name],{type:"image/png"})}));
it.each([standard,gpt,ATLAS_GPT_FLARE])("sends both registered references and portrait settings through %s", async model => {
  const bytes = encode({width:1024,height:1536,data:new Uint8Array(1024*1536*4)},60).data;
  const request = vi.fn(async (_url:string,_init:RequestInit) =>
    Response.json({data:[{b64_json:Buffer.from(bytes).toString("base64")}]}));
  vi.stubGlobal("fetch",request);
  const result = await generateOpenRouterArtwork("test","authored map","1024x1536",false,refs,undefined,model,{map:true,atlasEdit:true});
  expect(result.status).toBe(200);
  expect(await result.text()).toContain("image_generation.completed");
  expect(request).toHaveBeenCalledOnce();
  const body=JSON.parse(request.mock.calls[0]![1].body as string);
  expect(body).toMatchObject(model===standard
    ?{model,resolution:"2K",aspect_ratio:"2:3",output_format:"jpeg"}
    :{model,size:"1024x1536",quality:"max",output_format:"webp"});
  expect(body.input_references.map((ref:{image_url:{url:string}})=>Buffer.from(ref.image_url.url.split(",")[1],"base64").toString())).toEqual(["paint","crop"]);
});

it("rejects an invalid model or tier before dispatch and refuses the wrong output frame",async()=>{
  const bytes=encode({width:24,height:16,data:new Uint8Array(24*16*4)},60).data;
  const request=vi.fn(async()=>Response.json({data:[{b64_json:Buffer.from(bytes).toString("base64")}]}));
  vi.stubGlobal("fetch",request);
  for(const model of ["unknown",hd]){
    await expect(generateOpenRouterArtwork("test","map","1024x1536",false,refs,undefined,model,{map:true,atlasEdit:true})).rejects.toThrow(/Invalid Atlas/);
  }
  expect(request).not.toHaveBeenCalled();
  await expect(generateOpenRouterArtwork("test","map","1024x1536",false,refs,undefined,standard,{map:true,atlasEdit:true})).rejects.toThrow(/resolution or aspect ratio/);
  expect(request).toHaveBeenCalledOnce();
});

it("preserves the aspect and native quality for Draft, Balanced and Ultra",()=>{
  expect(renderRequestSize(gpt,"3840x1920","draft")).toBe("2048x1024");
  expect(renderRequestSize(gpt,"2048x3072","draft")).toBe("1024x1536");
  expect(renderRequestSize(gpt,"3072x2048","balanced")).toBe("3072x2048");
  expect(renderRequestSize(tencent,"4096x2048","draft")).toBe("4096x2048");
  expect(renderModelSettings(gpt,"2048x1024",gptRenderQuality("draft"))).toMatchObject({quality:"medium",size:"2048x1024"});
  expect(renderModelSettings(gpt,"3840x1920",gptRenderQuality("balanced"))).toMatchObject({quality:"high"});
  expect(gptRenderQuality("ultra")).toBe("max");
  expect(validDrawRenderSize(gpt,2048,1024,"draft")).toBe(true);
  expect(validDrawRenderSize(gpt,3840,1920,"draft")).toBe(false);
});
it("benchmarks GPT with the same input reference and standard crop in Balanced quality",async()=>{
  const bytes=encode({width:1024,height:1024,data:new Uint8Array(1024*1024*4)},60).data;
  const request=vi.fn(async (_url:string,_init:RequestInit)=>Response.json({data:[{b64_json:Buffer.from(bytes).toString("base64")}]}));
  vi.stubGlobal("fetch",request);
  await generateOpenRouterArtwork("test","common brief","1024x1024",false,refs.slice(0,1),undefined,gpt,{map:true,mapBenchmark:true});
  const body=JSON.parse(request.mock.calls[0]![1].body as string);
  expect(body).toMatchObject({model:gpt,size:"1024x1024",quality:"high",prompt:"common brief"});
  expect(body.input_references).toHaveLength(1);
});

it.each([[gpt,"medium"],[gpt,"high"],[gpt,"max"],[ATLAS_GPT_FLARE,"high"]] as const)("requests the original inline response and accepts signed fallback for %s %s",async(model,quality)=>{
 const bytes=encode({width:1024,height:1024,data:new Uint8Array(1024*1024*4)},60).data;
 const link="https://storage.googleapis.com/openrouter-generated-media-us/v1/gpt-result.jpg?X-Goog-Signature=test";
 const request=vi.fn().mockResolvedValueOnce(Response.json({data:[{url:link}]})).mockResolvedValueOnce(new Response(bytes));
 vi.stubGlobal("fetch",request);
 const result=await generateOpenRouterArtwork("test","registered map","1024x1024",false,refs,undefined,model,{map:true,atlasEdit:true,quality,binary:true});
 expect(Buffer.from(await result.arrayBuffer())).toEqual(Buffer.from(bytes));
 const body=JSON.parse(request.mock.calls[0][1].body);
 expect(body).toMatchObject({model,size:"1024x1024",quality});
 expect(body).not.toHaveProperty("response_format");
 expect(body).not.toHaveProperty("provider");
 expect(request.mock.calls[1][0]).toBe(link);
 expect(request.mock.calls[1][1]).toMatchObject({redirect:"error",credentials:"omit"});
 expect(request).toHaveBeenCalledTimes(2);
});
it("supports exact native Flare land drawing dimensions and Draft without changing the crop aspect",()=>{
 expect(renderRequestSize(ATLAS_GPT_FLARE,"3840x1920","draft")).toBe("2048x1024");
 expect(validDrawRenderSize(ATLAS_GPT_FLARE,3840,1920,"balanced")).toBe(true);
 expect(validDrawRenderSize(ATLAS_GPT_FLARE,2048,1024,"draft")).toBe(true);
 expect(renderModelSettings(ATLAS_GPT_FLARE,"3072x2048","high")).toMatchObject({size:"3072x2048",quality:"high"});
});
