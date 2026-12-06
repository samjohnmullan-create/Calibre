// @vitest-environment node
import {afterEach,expect,it,vi} from "vitest";
import {tokenEngineSettings,tokenPrompt,TOKEN_ENGINES} from "@/lib/ek/token";
import {TENCENT_IMAGE_MODEL} from "@/lib/ek/ai/cloud-artwork-models";
import {BUILTIN_STYLES} from "@/lib/ek/map-styles";
import {generateOpenRouterArtwork} from "@/lib/ek/ai/openrouter-artwork.server";
afterEach(()=>vi.unstubAllGlobals());
it("retains transparent GPT tokens and offers a separate Tencent circular crop",()=>{
 expect(TOKEN_ENGINES).toEqual(["auto",TENCENT_IMAGE_MODEL]);
 expect(tokenEngineSettings("auto")).toMatchObject({transparent:true,circularCrop:false});
 expect(tokenEngineSettings(TENCENT_IMAGE_MODEL)).toMatchObject({transparent:false,circularCrop:true,model:TENCENT_IMAGE_MODEL,resolution:"1K"});
 const entry={name:"Archivist",type:"character",summary:"Grey hair"};
 const p=tokenPrompt(entry,BUILTIN_STYLES[0]!.rules,"",TENCENT_IMAGE_MODEL);
 expect(p).toContain("central circular safe area");expect(p).toContain("plain, subdued");expect(p).not.toContain("fully transparent background");
 expect(tokenPrompt(entry,BUILTIN_STYLES[0]!.rules,"")).toContain("fully transparent background");
});
it("requests Tencent in square opaque mode using the same reference-aware image adapter",async()=>{
 const settings=tokenEngineSettings(TENCENT_IMAGE_MODEL);
 const fetcher=vi.fn().mockResolvedValue(Response.json({data:[{b64_json:Buffer.from([255,216,255,0]).toString("base64")}]}));
 vi.stubGlobal("fetch",fetcher);
 const res=await generateOpenRouterArtwork("key","Circular token","1024x1024",settings.transparent,[],undefined,settings.model,{cloudResolution:settings.resolution,tencent:{aspectRatio:"1:1"},requirePngAlpha:settings.transparent});
 expect(res.headers.get("X-Image-Format")).toBe("jpeg");expect(res.headers.get("X-Image-Replay")).toBe("disabled");
 const body=JSON.parse(fetcher.mock.calls[0][1].body);
 expect(body).toMatchObject({model:TENCENT_IMAGE_MODEL,resolution:"1K",aspect_ratio:"1:1",n:1,stream:false});
 expect(body.background).toBeUndefined();
});