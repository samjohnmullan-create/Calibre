// @vitest-environment node
import {afterEach,describe,expect,it,vi} from "vitest";
import {FIGURE_MODELS,figurePrompt} from "@/lib/ek/culture";
import {TENCENT_IMAGE_MODEL} from "@/lib/ek/ai/cloud-artwork-models";
import {generateBaseFigure} from "@/lib/ek/ai/figure-gateway.server";
import {removeFigureBackdrop} from "@/lib/ek/figure-backdrop";
afterEach(()=>vi.unstubAllGlobals());
describe("Tencent base figures",()=>{
 it("uses native 1K 2:3 Tencent output with a contrasting background and existing identity references",async()=>{
  expect(FIGURE_MODELS).toContain(TENCENT_IMAGE_MODEL);
  const fetcher=vi.fn().mockResolvedValue(Response.json({data:[{b64_json:Buffer.from([255,216,255,0]).toString("base64")}]}));
  vi.stubGlobal("fetch",fetcher);
  const prompt=figurePrompt({name:"Arden",type:"character"},"",{backdrop:"green",mode:"references"});
  expect(prompt).toContain("neutral A-pose");expect(prompt).toContain("modest");expect(prompt).toContain("#00FF00");expect(prompt).not.toContain("Transparent background:");
  const r=await generateBaseFigure("key",prompt,[{path:"world/ref.png",label:"Identity",image:new Blob(["ref"],{type:"image/png"})}],undefined,"medium",TENCENT_IMAGE_MODEL,"standard","green");
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({model:TENCENT_IMAGE_MODEL,aspect_ratio:"2:3",resolution:"1K",n:1,stream:false,input_references:[{type:"image_url"}]});
  expect(r.headers.get("X-Image-Format")).toBe("jpeg");
 });
 it("removes edge-connected magenta but preserves the position and internal magenta features",()=>{
  const w=10,h=15,rgba=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;rgba.set(x>=3&&x<=6&&y>=2&&y<=12?[180,120,80,255]:[255,0,255,255],i);}
  const internal=(5*w+4)*4;rgba.set([255,0,255,255],internal);
  const result=removeFigureBackdrop(rgba,w,h,"magenta");expect(result.removed).toBe(106);expect(rgba[3]).toBe(0);expect(rgba[internal+3]).toBe(255);expect(rgba[(7*w+4)*4+3]).toBe(255);
 });
 it("rejects non-keyed or empty backgrounds instead of creating an unusable wardrobe figure",()=>{
  const w=10,h=15;
  const opaque=new Uint8ClampedArray(w*h*4).fill(255);
  expect(()=>removeFigureBackdrop(opaque,w,h,"green")).toThrow(/consistent keyed/);
  for(let i=0;i<w*h;i++)opaque.set([0,255,0,255],i*4);
  expect(()=>removeFigureBackdrop(opaque,w,h,"green")).toThrow(/separated reliably/);
 });
});
