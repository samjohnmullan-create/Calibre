import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {cleanup,fireEvent,render,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import type {ReactNode} from "react";
import type {MapRow} from "@/lib/ek/api";
import {ParentArtworkReview} from "@/components/ek/atlas/ParentArtworkReview";
const f=vi.hoisted(()=>{
 const world={id:"world",project_id:"project",name:"Annwn",scale:"world",style_ref:undefined as string|undefined,parent_map_id:null,image_path:"project/maps/world/blank-v1.webp",width:3840,height:1920,updated_at:"now",visual_artwork:null};
 const ring=[[.2,.2],[.8,.2],[.8,.8],[.2,.8]];
 const features=[{id:"continent",kind:"area",geometry:ring,layer_id:"coast",sort:0,style:{},label:"Continent",lore_entry_id:null,is_secret:false},{id:"shallows",kind:"area",geometry:[[0,0],[1,0],[1,1],[0,1]],layer_id:"water",sort:1,style:{atlas_world_mask:{version:1,type:"shallows",mode:"area",width:.05,strength:100,feather:20}},label:"Shallows",lore_entry_id:null,is_secret:false}];
 const layers=[{id:"coast",category:"landmass",visible:false},{id:"water",category:"natural",visible:true}];
 return {world,ring,features,layers,maps:[world],lore:[],wash:vi.fn(),sand:vi.fn(),water:vi.fn(),protect:vi.fn(),generate:vi.fn(),save:vi.fn(),crop:vi.fn(),review:vi.fn()};
});
vi.mock("@/integrations/supabase/client",()=>({supabase:{storage:{from:()=>({list:async()=>({data:[],error:null})})}}}));
vi.mock("@/lib/ek/api",()=>({useMaps:()=>({data:f.maps}),useLoreIndex:()=>({data:f.lore}),useFeatures:()=>({data:f.features,isPending:false,isError:false}),useLayers:()=>({data:f.layers,isPending:false,isError:false}),useSignedUrl:()=>({data:"immutable-original.webp"}),qk:{maps:()=>["maps"]},featuresQuery:()=>({queryKey:["features"],queryFn:async()=>f.features}),layersQuery:()=>({queryKey:["layers"],queryFn:async()=>f.layers})}));
vi.mock("@/lib/ek/atlas-parchment-wash",()=>({blendParchment:f.wash}));
vi.mock("@/lib/ek/atlas-shoreline",()=>({
 applySandyCoast:f.sand,
 hasSandyCoast:(masks:{meta:{type:string}}[])=>masks.some(m=>m.meta.type==="coastal-sand"),
}));
vi.mock("@/lib/ek/atlas-detail-files",()=>({loadDetailPhysical:async()=>({plan:null,water:null})}));
vi.mock("@/lib/ek/atlas-drawing-store",()=>({readDrawing:()=>null}));
vi.mock("@/lib/ek/atlas-detail-ocean",()=>({worldOceanReference:f.water,preserveDetailOcean:f.protect,refreshOceanReference:async(_m:unknown,_maps:unknown,art:string,coast:unknown)=>({art,coast})}));
vi.mock("@/lib/ek/ai/map-gen-client",()=>({loadImage:async()=>({naturalWidth:3840,naturalHeight:1920}),cropRegion:f.crop,generateMap:f.generate,reviewDetailArtwork:f.review}));
vi.mock("@/lib/ek/atlas-visual-storage",()=>({saveVisualArtwork:f.save,restoreVisualArtwork:vi.fn()}));
vi.mock("@/components/ek/atlas/OceanRepair",()=>({OceanRepair:()=>null}));
vi.mock("@/components/ek/atlas/AtlasReconciliation",()=>({AtlasReconciliation:()=>null}));
vi.mock("@/components/ek/SparkButton",()=>({SparkButton:({children,onClick,disabled}:{children:ReactNode;onClick:()=>void;disabled:boolean})=><button onClick={onClick} disabled={disabled}>{children}</button>}));
vi.mock("@/components/ui/slider",()=>({Slider:()=>null}));
beforeEach(()=>{
 vi.clearAllMocks();
 f.wash.mockImplementation(async(art:string)=>art);
 f.water.mockResolvedValue("trusted-ocean");
 f.protect.mockImplementation(async(candidate:string)=>candidate==="ai-phantom-land"?"coast-locked-candidate":"coast-locked-reference");
 f.crop.mockResolvedValue({file:new File(["test"],"reference.png",{type:"image/png"})});
 f.generate.mockImplementation(async(_form:FormData,onFrame:(url:string,final:boolean)=>void)=>onFrame("ai-phantom-land",true));
 f.review.mockResolvedValue({aspectMatches:true,coastAgreement:100,landRetention:100});
 f.save.mockResolvedValue(undefined);
 vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue({drawImage:vi.fn()} as never);
 vi.spyOn(HTMLCanvasElement.prototype,"toDataURL").mockReturnValue("data:image/png;base64,AA==");
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
function setup(){const qc=new QueryClient({defaultOptions:{queries:{retry:false}}});return render(<QueryClientProvider client={qc}><ParentArtworkReview parent={f.world as MapRow}/></QueryClientProvider>);}
it("never bypasses the immutable coastline lock when an ocean mask is present, even on a hidden coastline layer",async()=>{
 const ui=setup(),button=ui.getByRole("button",{name:"Render world terrain"}) as HTMLButtonElement;
 await waitFor(()=>expect(button.disabled).toBe(false));
 fireEvent.click(button);
 await waitFor(()=>expect(f.protect).toHaveBeenCalledWith("ai-phantom-land","trusted-ocean",expect.objectContaining({landmasses:[f.ring]})));
 expect(f.water).toHaveBeenCalledWith("immutable-original.webp",expect.objectContaining({landmasses:[f.ring]}),expect.arrayContaining([expect.objectContaining({meta:expect.objectContaining({type:"shallows"})})]));
 await waitFor(()=>expect(f.review).toHaveBeenCalledWith("data:image/png;base64,AA==",expect.anything(),2));
 await waitFor(()=>expect(ui.getByAltText("Candidate artwork").getAttribute("src")).not.toBe("ai-phantom-land"));
 expect(f.generate.mock.calls[0][0].get("brief")).toContain("fine sepia penwork");
 expect(f.wash).toHaveBeenCalledWith("data:image/png;base64,AA==",expect.objectContaining({landmasses:[f.ring]}),{amount:.7});
 expect(f.wash.mock.invocationCallOrder[0]).toBeGreaterThan(f.protect.mock.invocationCallOrder.at(-1)!);
});
it("previews a free repair without calling the image generator or saving automatically",async()=>{
 const ui=setup(),button=ui.getByRole("button",{name:"Repair world coastline · free"}) as HTMLButtonElement;
 await waitFor(()=>expect(button.disabled).toBe(false));
 fireEvent.click(button);
 await waitFor(()=>expect(ui.getByAltText("Candidate artwork").getAttribute("src")).toBe("coast-locked-reference"));
 expect(f.generate).not.toHaveBeenCalled();expect(f.save).not.toHaveBeenCalled();
 expect(f.protect).toHaveBeenCalledWith("data:image/png;base64,AA==","trusted-ocean",expect.objectContaining({landmasses:[f.ring]}));
});

it.each([false,true])("adds painted beaches after water restoration and before approval (AI %s)",async(ai)=>{
 const row=f.features[1];
 const original=row.style;
 row.style={atlas_world_mask:{...original.atlas_world_mask!,type:"coastal-sand"}};
 try{
  f.sand.mockResolvedValue("with-beaches");
  const ui=setup();
  const button=ui.getByRole("button",{name:ai?"Render world terrain":"Preview sandy coastline · free"}) as HTMLButtonElement;
  await waitFor(()=>expect(button.disabled).toBe(false));
  fireEvent.click(button);
  await waitFor(()=>expect(f.sand).toHaveBeenCalledTimes(1));
  expect(f.sand.mock.invocationCallOrder[0]).toBeGreaterThan(f.protect.mock.invocationCallOrder.at(-1)!);
  expect(f.sand.mock.calls[0][1][0].meta.type).toBe("coastal-sand");
  expect(f.generate).toHaveBeenCalledTimes(ai?1:0);
  await waitFor(()=>expect(ui.getByAltText("Candidate artwork").getAttribute("src")).toBe("with-beaches"));
  expect(f.save).not.toHaveBeenCalled();
  fireEvent.click(ui.getByRole("checkbox"));
  fireEvent.click(ui.getByRole("button",{name:"Approve & use artwork"}));
  await waitFor(()=>expect(f.save.mock.calls[0]?.[2]).toBe("with-beaches"));
 }finally{row.style=original;}
});

it("offers satellite water for existing worlds without billing, saving or changing style",async()=>{
 const ui=setup();
 const button=await ui.findByRole("button",{name:"Preview satellite water · free"});
 await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(button);
 await waitFor(()=>expect(f.protect).toHaveBeenCalledWith("data:image/png;base64,AA==","trusted-ocean",
   expect.objectContaining({landmasses:[f.ring]}),undefined,false,
   expect.objectContaining({scale:"world",masks:expect.arrayContaining([expect.objectContaining({meta:expect.objectContaining({type:"shallows"})})])})));
 await ui.findByAltText("Candidate artwork");
 expect(f.wash).not.toHaveBeenCalled();
 expect(f.generate).not.toHaveBeenCalled();
 expect(f.save).not.toHaveBeenCalled();
 expect(f.protect.mock.calls.at(-1)?.[5]?.generatedWater).toBeUndefined();
});

it("blends only the visible parchment locally and requires review before saving",async()=>{
 f.wash.mockResolvedValueOnce("blended-parchment");
 const ui=setup();
 const button=await ui.findByRole("button",{name:"Blend parchment · free"});
 await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(button);
 const image=await ui.findByAltText("Candidate artwork");
 expect(image.getAttribute("src")).toBe("blended-parchment");
 expect(ui.getByAltText("Current parent artwork").getAttribute("src")).toBe("immutable-original.webp");
 expect(f.wash).toHaveBeenCalledWith("immutable-original.webp",expect.objectContaining({landmasses:[f.ring]}));
 expect(f.review).toHaveBeenCalledWith("blended-parchment",expect.anything(),2);
 expect(f.generate).not.toHaveBeenCalled();
 expect(f.water).not.toHaveBeenCalled();
 expect(f.protect).not.toHaveBeenCalled();
 expect(f.sand).not.toHaveBeenCalled();
 const approve=ui.getByRole("button",{name:"Approve & use artwork"}) as HTMLButtonElement;
 expect(approve.disabled).toBe(true);
 expect(f.save).not.toHaveBeenCalled();
 fireEvent.click(ui.getByRole("checkbox"));
 fireEvent.click(approve);
 await waitFor(()=>expect(f.save.mock.calls[0]?.slice(1,4)).toEqual([[],"blended-parchment","terrain"]));
});
it("does not offer to save an unchanged parchment image",async()=>{
 const ui=setup();
 const button=await ui.findByRole("button",{name:"Blend parchment · free"});
 await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(button);
 expect((await ui.findByRole("alert")).textContent).toContain("No parchment colour");
 expect(ui.queryByAltText("Candidate artwork")).toBeNull();
 expect(f.generate).not.toHaveBeenCalled();
 expect(f.save).not.toHaveBeenCalled();
});
it("leaves satellite terrain rendering outside the parchment path",async()=>{
 f.world.style_ref="builtin:satellite";
 try{
  const ui=setup(),button=ui.getByRole("button",{name:"Render world terrain"}) as HTMLButtonElement;
  await waitFor(()=>expect(button.disabled).toBe(false));
  expect(ui.queryByRole("button",{name:"Blend parchment · free"})).toBeNull();
  fireEvent.click(button);
  await ui.findByAltText("Candidate artwork");
  expect(f.generate.mock.calls[0][0].get("brief")).toContain("orbital map");
  expect(f.protect).toHaveBeenCalledWith("ai-phantom-land","trusted-ocean",expect.objectContaining({landmasses:[f.ring]}),undefined,false,expect.objectContaining({generatedWater:true,masks:expect.arrayContaining([expect.objectContaining({meta:expect.objectContaining({type:"shallows"})})])}));
  expect(f.wash).not.toHaveBeenCalled();
 }finally{f.world.style_ref=undefined;}
});

it("passes the selected rendering model with the registered world and requires a fresh review on change",async()=>{
 const ui=setup(),button=ui.getByRole("button",{name:"Render world terrain"}) as HTMLButtonElement;
 await waitFor(()=>expect(button.disabled).toBe(false));
 const picker=ui.getByRole("combobox",{name:"Render model"}) as HTMLSelectElement;
 expect(picker.options.length).toBeGreaterThanOrEqual(3);
 const seedream=Array.from(picker.options).find(o=>o.label.includes("Seedream"))!;
 fireEvent.change(picker,{target:{value:seedream.value}});
 expect(f.generate).not.toHaveBeenCalled();
 fireEvent.click(button);
 await ui.findByAltText("Candidate artwork");
 const body=f.generate.mock.calls[0][0] as FormData;
 expect(body.get("render_model")).toBe(seedream.value);
 expect(body.get("world_masks")).toBe("1");
 expect(body.has("paint_signature")).toBe(true);
 expect(body.has("image")).toBe(true);
 fireEvent.change(picker,{target:{value:picker.options[0].value}});
 expect(ui.queryByAltText("Candidate artwork")).toBeNull();
 expect(f.save).not.toHaveBeenCalled();
});

it("previews a targeted shoreline blend on satellite worlds without generating or saving",async()=>{
 f.world.style_ref="builtin:satellite";
 try{
  const ui=setup(),button=await ui.findByRole("button",{name:"Blend coastline · free"});
  await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
  await ui.findByAltText("Candidate artwork");
  expect(f.protect).toHaveBeenCalledWith("data:image/png;base64,AA==","trusted-ocean",expect.objectContaining({landmasses:[f.ring]}),undefined,false,expect.objectContaining({shoreOnly:true,generatedWater:true}));
  expect(f.generate).not.toHaveBeenCalled();expect(f.save).not.toHaveBeenCalled();
 }finally{f.world.style_ref=undefined;}
});
