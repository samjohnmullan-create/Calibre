// @vitest-environment node
import {describe,it,expect,vi,beforeEach} from "vitest";
import {executeWorldPlanning,type PreparedWorldPlanning} from "@/lib/ek/ai/world-plan-prepared.server";
import {worldPlanningInputSchema} from "@/lib/ek/world-planning-input";
import {GatewayError} from "@/lib/ek/ai/seed.server";
import {plannedLandCoverage,landBalanceDirection} from "@/lib/ek/world-land-balance";
const run=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/ek/ai/seed.server",()=>({
 runStructured:run,
 GatewayError:class extends Error{constructor(readonly status:number,message:string){super(message);}},
}));
const data=worldPlanningInputSchema.parse({projectId:"11111111-1111-4111-8111-111111111111",brief:"Balanced fictional world",north:90,south:-90,spanKm:40000,imageDataUrl:null,requestedBiomes:[],globeTexture:true,aspect:2,landBalance:"balanced"});
const payload:PreparedWorldPlanning={version:1,data,instructions:"Plan the world.",text:"Author's original geography",loreBiomes:[],variation:{landShares:[1],layoutSeed:42},project:{name:"Test world",description:null}};
const ring=(x:number,y:number,s:number)=>[{x,y},{x:x+s,y},{x:x+s,y:y+s},{x,y:y+s}];
const draft=(landmasses:ReturnType<typeof ring>[])=>({lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:"",landmasses});
beforeEach(()=>run.mockReset());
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
  expect(run.mock.calls[1][6]).toEqual({label:"atlas world plan correction"});
 });
 it("does not allow invalid overlapping geometry through to artwork",async()=>{
  run.mockResolvedValue(draft([ring(.1,.1,.5),ring(.3,.3,.5)]));
  const r=await executeWorldPlanning(payload,"thinking");
  expect(r).toMatchObject({ok:false,code:"invalid-geography"});
  if(!r.ok)expect(r.error).toContain("overlapping landmasses");
  expect(run).toHaveBeenCalledTimes(2);
 });
 it("corrects an invalid completed structured answer but never retries a timeout or refusal",async()=>{
  run.mockRejectedValueOnce(new GatewayError(502,"The AI returned an invalid answer. Try again.")).mockResolvedValueOnce(draft([ring(.2,.2,.6)]));
  expect((await executeWorldPlanning(payload,"thinking")).ok).toBe(true);
  expect(run).toHaveBeenCalledTimes(2);
  for(const error of [new GatewayError(504,"OpenRouter did not respond in time. Try again."),new GatewayError(422,"The selected provider declined the request."),new GatewayError(429,"The OpenRouter model is busy. Try again shortly.")]){
   run.mockReset().mockRejectedValue(error);
   expect(await executeWorldPlanning(payload,"thinking")).toMatchObject({ok:false,code:"provider",error:error.message+" No artwork was requested."});
   expect(run).toHaveBeenCalledTimes(1);
  }
 });
 it("does not automatically regenerate a sketch and limits correction to one call",async()=>{
  run.mockRejectedValue(new GatewayError(502,"The AI returned an invalid answer. Try again."));
  expect((await executeWorldPlanning({...payload,data:{...data,imageDataUrl:"data:image/png;base64,eA=="}}, "thinking")).ok).toBe(false);
  expect(run).toHaveBeenCalledTimes(1);
  run.mockReset().mockResolvedValue(draft([ring(.1,.1,.3)]));
  const result=await executeWorldPlanning(payload,"thinking");
  expect(result).toMatchObject({ok:false,code:"land-coverage"});
  expect(run).toHaveBeenCalledTimes(2);
 });
 it("gives the planner explicit absolute map-area targets",()=>{
  expect(landBalanceDirection("balanced",[.6,.4])).toContain("0.2100, 0.1400");
 });
});
