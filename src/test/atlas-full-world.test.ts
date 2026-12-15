// @vitest-environment node
import {describe,it,expect,vi} from "vitest";
import {imageSize} from "image-size";
import {fullAtlasWorldInputSchema} from "@/lib/ek/atlas-full-world";
import {parseFullAtlasInput,prepareFullAtlasArtwork} from "@/lib/ek/ai/atlas-full-world.server";
import {worldPlanningInputSchema} from "@/lib/ek/world-planning-input";
import {builtinStyle} from "@/lib/ek/map-styles";
import {makeWorldPlan,type WorldPlanDraft} from "@/lib/ek/world-plan";
import {executeDurableAtlasMap,type AtlasMapRef,type AtlasMapWorker} from "@/lib/ek/ai/durable-atlas-map.server";
const projectId="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222";
const base=fullAtlasWorldInputSchema.parse({projectId,id,brief:"Two islands",north:90,south:-90,spanKm:40000,requestedBiomes:[],size:"2048x1024",styleRef:"builtin:parchment",regionDensity:"moderate",label:"New world",context:""});
const meta={size:base.size,styleRef:base.styleRef,brief:base.brief,regionDensity:base.regionDensity,focusEntryId:base.focusEntryId,label:base.label};
const data=worldPlanningInputSchema.parse({...base,imageDataUrl:null,aspect:2,globeTexture:true});
const raw={version:2,planning:{version:1,data,instructions:"Plan geography.",text:"Create two islands.",loreBiomes:[],variation:{landShares:[.6,.4],layoutSeed:42},project:{name:"Test world",description:null}},meta,rules:builtinStyle(base.styleRef)!.rules,context:""};
const draft:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[{name:"River",pts:[{x:.35,y:.35},{x:.35,y:.8}]}],lakes:[],biomes:[],notes:""};
const plan=makeWorldPlan({...draft,landmasses:[[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}]]},{north:90,south:-90},40000);
describe("full world artwork preparation",()=>{
 it("accepts the stored snapshot and creates a real server-side geographic reference",()=>{
  expect(parseFullAtlasInput(raw,projectId).meta).toEqual(meta);
  const result=prepareFullAtlasArtwork(raw,{...meta,plan},projectId);
  expect(result).toMatchObject({size:"2048x1024",aspectRatio:"2:1",resolution:"2K",guide:{mime:"image/png"}});
  expect(result.prompt).toContain("authoritative physical geography guide");
  expect(result.prompt).toContain("Two islands");
  expect(result.prompt).toContain("Do not add towns, cities, villages, buildings");
  expect(imageSize(Buffer.from(result.guide.data,"base64"))).toMatchObject({width:1024,height:512,type:"png"});
 });
 it("rejects changed world, shape, or style settings",()=>{
  expect(()=>parseFullAtlasInput(raw,id)).toThrow();
  expect(()=>parseFullAtlasInput({...raw,planning:{...raw.planning,data:{...data,aspect:1}}},projectId)).toThrow();
  expect(()=>prepareFullAtlasArtwork(raw,{...meta,plan,styleRef:"builtin:satellite"},projectId)).toThrow();
 });
 it("renders a saved full-world plan without making a second planning call",async()=>{
  const ref:AtlasMapRef={userId:"owner",projectId,id,createdAt:"2026-12-08T00:00:00Z"};
  const input="owner/"+id+"/attempt/request.json",output="owner/"+id+"/attempt/result";
  const worker:AtlasMapWorker={
   rpc:vi.fn(async op=>op==="load"?{status:"ready",inputPath:input,resultPath:output,fullWorld:true,phase:"rendering",meta:{...meta,plan}}:op==="reserve"?{status:"reserved"}:op==="complete"?true:[]),
   read:vi.fn(async()=>new Blob([JSON.stringify(raw)])),write:vi.fn(async()=>{}),remove:vi.fn(async()=>{}),
   generate:vi.fn(async()=>new Response(new Uint8Array([1,2,3]),{headers:{"Content-Type":"image/png"}})),refund:vi.fn(async()=>true),
  };
  await executeDurableAtlasMap(ref,worker);
  expect(worker.generate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({size:"2048x1024",guide:expect.objectContaining({mime:"image/png"})}));
  expect(worker.rpc).not.toHaveBeenCalledWith("reserve_plan",expect.anything());
  expect(worker.rpc).toHaveBeenCalledWith("complete",{...ref,mime:"image/png"});
  expect(worker.write).toHaveBeenCalledWith(output,expect.any(Blob));
 });
});

it("keeps the selected alternative artwork model across the queued planning and rendering snapshot",()=>{
 const artworkModel="bytedance-seed/seedream-5-5" as const;
 const snapshot={...raw,meta:{...meta,artworkModel}};
 expect(parseFullAtlasInput(snapshot,projectId).meta.artworkModel).toBe(artworkModel);
 expect(prepareFullAtlasArtwork(snapshot,{...meta,artworkModel,plan},projectId)).toMatchObject({artworkModel,aspectRatio:"2:1",prompt:expect.stringContaining("Do not add towns, cities, villages, buildings")});
 expect(()=>prepareFullAtlasArtwork(snapshot,{...meta,plan},projectId)).toThrow();
 expect(fullAtlasWorldInputSchema.safeParse({...base,artworkModel:"untrusted-model"}).success).toBe(false);
});
