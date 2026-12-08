// @vitest-environment node
import {describe,it,expect,vi,beforeEach} from "vitest";
import {executeWorldPlanning,type PreparedWorldPlanning} from "@/lib/ek/ai/world-plan-prepared.server";
import {worldPlanningInputSchema} from "@/lib/ek/world-planning-input";
import {GatewayError} from "@/lib/ek/ai/seed.server";
import {atlasWorldDraftSchema} from "@/lib/ek/world-plan";
import {plannedLandCoverage,landBalanceDirection} from "@/lib/ek/world-land-balance";
const run=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/ek/ai/seed.server",()=>({
 runStructured:run,
 GatewayError:class extends Error{constructor(readonly status:number,message:string,readonly kind?:"output-limit"){super(message);}},
}));
const data=worldPlanningInputSchema.parse({projectId:"11111111-1111-4111-8111-111111111111",brief:"Balanced fictional world",north:90,south:-90,spanKm:40000,imageDataUrl:null,requestedBiomes:[],globeTexture:true,aspect:2,landBalance:"balanced"});
const payload:PreparedWorldPlanning={version:1,data,instructions:"Plan the world.",text:"Author's original geography",loreBiomes:[],variation:{landShares:[1],layoutSeed:42},project:{name:"Test world",description:null}};
const ring=(x:number,y:number,s:number)=>[{x,y},{x:x+s,y},{x:x+s,y:y+s},{x,y:y+s}];
const draft=(landmasses:ReturnType<typeof ring>[])=>({lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:"",landmasses});
// Do not return the mock: Vitest would call it as a teardown function.
beforeEach(()=>{run.mockReset();});
describe("Atlas planning failure recovery",()=>{
 it("corrects insufficient land coverage using one alternate planner and preserves the original lore prompt",async()=>{
  run.mockResolvedValueOnce(draft([ring(.1,.1,.3)])).mockResolvedValueOnce(draft([ring(.2,.2,.6)]));
  const result=await executeWorldPlanning(payload,"thinking");
  expect(result.ok).toBe(true);
  if(result.ok)expect(plannedLandCoverage(result.plan)).toBeCloseTo(.36,1);
  expect(run).toHaveBeenCalledTimes(2);
  expect(run.mock.calls[1][1]).toContain("outside the balanced range");
  expect(run.mock.calls[1][2]).toBe(payload.text);
  expect(run.mock.calls[1][4]).toBe("z-ai/glm-5.3-flash");
  expect(run.mock.calls[1][6]).toEqual({label:"atlas world plan correction",maxTokens:24000});
 });
 it("repairs overlapping natural whole-world proposals without another provider call",async()=>{
  run.mockResolvedValue(draft([ring(.1,.1,.5),ring(.3,.3,.5)]));
  const r=await executeWorldPlanning({...payload,data:{...data,coastlineDetail:"natural"}},"thinking");
  expect(r.ok).toBe(true);
  if(r.ok){expect(r.plan.layoutAdjustment?.reason).toBe("overlap");expect(plannedLandCoverage(r.plan)).toBeGreaterThan(.25);expect(r.plan.landmasses).toHaveLength(2);}
  expect(run).toHaveBeenCalledTimes(1);
 });
 it("does not allow invalid overlapping exact geometry through to artwork",async()=>{
  run.mockResolvedValue(draft([ring(.1,.1,.5),ring(.3,.3,.5)]));
  const r=await executeWorldPlanning(payload,"thinking");
  expect(r).toMatchObject({ok:false,code:"invalid-geography"});
  if(!r.ok)expect(r.error).toContain("overlapping landmasses");
  expect(run).toHaveBeenCalledTimes(2);
 });
 it("corrects an invalid completed structured answer but never retries a timeout or refusal",async()=>{
  run.mockImplementationOnce(async()=>{throw new GatewayError(502,"The AI returned an invalid answer. Try again.");}).mockResolvedValueOnce(draft([ring(.2,.2,.6)]));
  expect((await executeWorldPlanning(payload,"thinking")).ok).toBe(true);
  expect(run).toHaveBeenCalledTimes(2);
  for(const error of [new GatewayError(504,"OpenRouter did not respond in time. Try again."),new GatewayError(422,"The selected provider declined the request."),new GatewayError(429,"The OpenRouter model is busy. Try again shortly.")]){
   run.mockReset().mockImplementation(async()=>{throw error;});
   expect(await executeWorldPlanning(payload,"thinking")).toMatchObject({ok:false,code:"provider",error:error.message+" No artwork was requested."});
   expect(run).toHaveBeenCalledTimes(1);
  }
 });
 it("does not automatically regenerate a sketch and limits correction to one call",async()=>{
  run.mockImplementation(async()=>{throw new GatewayError(502,"The AI returned an invalid answer. Try again.");});
  expect((await executeWorldPlanning({...payload,data:{...data,imageDataUrl:"data:image/png;base64,eA=="}}, "thinking")).ok).toBe(false);
  expect(run).toHaveBeenCalledTimes(1);
  run.mockReset().mockResolvedValue(draft([ring(.1,.1,.3)]));
  const result=await executeWorldPlanning(payload,"thinking");
  expect(result).toMatchObject({ok:false,code:"land-coverage"});
  expect(run).toHaveBeenCalledTimes(2);
 });
 it("recovers one confirmed output-limit failure with a smaller schema and no partial plan",async()=>{
  run.mockImplementationOnce(async()=>{throw new GatewayError(422,"The geography model reached its output limit before completing the world plan.","output-limit");}).mockResolvedValueOnce(draft([ring(.2,.2,.6)]));
  const result=await executeWorldPlanning(payload,"thinking");
  expect(result.ok).toBe(true);
  expect(run).toHaveBeenCalledTimes(2);
  expect(run.mock.calls[1][1]).toContain("exhausted its output limit");
  expect(run.mock.calls[1][4]).toBe("z-ai/glm-5.3-flash");
  expect(run.mock.calls[0][6]).toMatchObject({maxTokens:24000});
  expect(run.mock.calls[1][6]).toMatchObject({maxTokens:24000});
  run.mockReset().mockImplementation(async()=>{throw new GatewayError(422,"Incomplete","output-limit");});
  expect(await executeWorldPlanning(payload,"thinking")).toMatchObject({ok:false,code:"output-limit"});
  expect(run).toHaveBeenCalledTimes(2);
 });
 it("rejects overlong coordinate arrays and excess terrain in the provider schema",()=>{
  const normal=atlasWorldDraftSchema(3),compact=atlasWorldDraftSchema(3,true);
  const base=draft([ring(.2,.2,.6)]);
  expect(normal.safeParse(base).success).toBe(true);
  const outline=Array.from({length:20},(_,i)=>({x:.5+.3*Math.cos(i/20*Math.PI*2),y:.5+.3*Math.sin(i/20*Math.PI*2)}));
  expect(normal.safeParse(draft([outline])).success).toBe(true);
  expect(compact.safeParse(draft([outline])).success).toBe(false);
  expect(normal.safeParse({...base,rivers:Array.from({length:7},()=>({name:"River",pts:[{x:.2,y:.2},{x:.3,y:.3}]}))}).success).toBe(false);
  expect(normal.safeParse(draft([[{x:2,y:.1},{x:.2,y:.4},{x:.1,y:.2}]])).success).toBe(false);
 });
 it("gives the planner explicit absolute map-area targets",()=>{
  expect(landBalanceDirection("balanced",[.6,.4])).toContain("0.2100, 0.1400");
 });
});

it("locks an approved coastline before any terrain planning or layout correction",async()=>{
 const approved={version:1 as const,rings:[[[.12,.2],[.82,.2],[.82,.6],[.12,.6]],[[0,.9],[1,.9],[1,1],[0,1]]] as [number,number][][],poles:{north:"ice" as const,south:"land" as const}};
 run.mockResolvedValue(draft([ring(.3,.3,.1)]));
 const result=await executeWorldPlanning({...payload,data:{...data,approvedCoastlines:approved,coastlineDetail:"natural"}},"thinking");
 expect(result.ok).toBe(true);
 if(result.ok){
  expect(result.plan.landmasses).toEqual(approved.rings);
  expect(result.plan.coastlineSource).toBe("image-silhouette");
  expect(result.plan.polarSettings).toEqual(approved.poles);
  expect(result.plan.layoutAdjustment).toBeUndefined();
  expect(result.plan.geology?.coastlineDetail).toBe("exact");
 }
 expect(run).toHaveBeenCalledTimes(1);
});
it("rejects incompatible approved polar settings before spending a provider call",async()=>{
 const approved={version:1 as const,rings:[[[.2,.2],[.8,.2],[.8,.8],[.2,.8]]] as [number,number][][],poles:{north:"land" as const,south:"ocean" as const}};
 const result=await executeWorldPlanning({...payload,data:{...data,approvedCoastlines:approved}},"thinking");
 expect(result).toMatchObject({ok:false,code:"request"});
 expect(run).not.toHaveBeenCalled();
});

it("preserves procedural source, seed and approved coastline through terrain planning",async()=>{
 const approved={version:1 as const,rings:[[[.12,.2],[.82,.2],[.82,.6],[.12,.6]],[[0,.9],[1,.9],[1,1],[0,1]]] as [number,number][][],poles:{north:"ice" as const,south:"land" as const},proceduralSeed:42};
 run.mockResolvedValue(draft([ring(.3,.3,.1)]));
 const result=await executeWorldPlanning({...payload,data:{...data,approvedCoastlines:approved,coastlineDetail:"natural"}},"thinking");
 expect(result.ok).toBe(true);
 if(result.ok){expect(result.plan.landmasses).toEqual(approved.rings);expect(result.plan.coastlineSource).toBe("procedural");expect(result.plan.coastlineSeed).toBe(42);expect(result.plan.layoutAdjustment).toBeUndefined();}
 expect(run).toHaveBeenCalledTimes(1);
});
