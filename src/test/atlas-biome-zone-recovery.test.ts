// @vitest-environment node
import {describe,it,expect} from "vitest";
import {guidedRequestSchema,changeGuidedDraft,setGuidedPhysicalLayer} from "@/lib/ek/atlas-guided-draft";
import {initialStagedWorld,sparkStagedBiomes,generateLocalPhysicalLayer} from "@/lib/ek/atlas-staged-geography";
import {biomeStageLoreScope} from "@/lib/ek/atlas-biome-zones";
import {worldPlanInputSchema,type WorldPlanDraft} from "@/lib/ek/world-plan";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {loreBiome} from "@/lib/ek/climate";
const request=guidedRequestSchema.parse({projectId:"00000000-0000-4000-8000-000000000001",brief:"Original",context:"",north:90,south:-90,spanKm:40000,continentCount:2,focusEntryId:null,requestedBiomes:[],coastlineDetail:"exact",islandDensity:"lore",reliefDetail:"smooth",landBalance:"balanced",approvedCoastlines:{version:1,proceduralSeed:42,rings:[[[.12,.2],[.82,.2],[.82,.6],[.12,.6]],[[0,.9],[1,.9],[1,1],[0,1]]],poles:{north:"ice",south:"land"}},size:"2048x1024",styleRef:"builtin:parchment",regionDensity:"moderate",label:"World"});
const biome=loreBiome({id:"00000000-0000-4000-8000-000000000002",name:"Silver forest",summary:"Temperate forest."});
const zone=(kind:string,a:number,b:number,c:number,d:number,fantasy=false):WorldPlanDraft["biomes"][number]=>({kind,fantasy,pts:[{x:a,y:b},{x:c,y:b},{x:c,y:d},{x:a,y:d}],reason:"Proposed placement"});
describe("recover individual lore biome zones",()=>{
 it("retains usable zones, resolves a unique lore name, clips coast and water and reports omissions",()=>{
  const base=initialStagedWorld(request,42),plan={...base,lakes:[{name:"Lake",pts:[[.42,.35],[.52,.35],[.52,.45],[.42,.45]] as [number,number][]}]};
  const proposals=[zone("Silver forest",.05,.24,.36,.52),zone("Temperate forest",.38,.26,.76,.56),zone("mystery",.2,.3,.3,.4),zone("desert",.02,.65,.08,.75),zone("mana-waste",.2,.3,.3,.4,true)];
  const next=sparkStagedBiomes(plan,request,proposals,[biome]);
  expect(next.biomes.map(z=>z.kind)).toEqual([biome.id,"temperate-forest"]);
  expect(next.customBiomes).toEqual([biome]);
  expect(next.biomeZoneReview?.accepted).toBe(2);
  expect(next.biomeZoneReview?.adjusted).toHaveLength(2);
  expect(next.biomeZoneReview?.omitted.map(z=>z.reason)).toEqual(["unknown","outside-dry-land","unsupported-fantasy"]);
  expect(next.landmasses).toEqual(plan.landmasses);expect(next.elevation).toEqual(plan.elevation);expect(next.lakes).toEqual(plan.lakes);expect(next.rivers).toEqual(plan.rivers);
  const dry=plannedLandMask(plan,192,96);
  for(const z of next.biomes){const mask=plannedLandMask({landmasses:[z.pts],lakes:[]},192,96);expect(mask.every((v,i)=>!v||!!dry[i])).toBe(true);}
  expect(worldPlanInputSchema.parse(JSON.parse(JSON.stringify(next))).biomeZoneReview).toEqual(next.biomeZoneReview);
  const locked=changeGuidedDraft(null,{kind:"captureAndLock",request}),skipped=changeGuidedDraft(locked,{kind:"skipRegionOverlay"});
  const d={...skipped,physical:plan,generated:["elevation","hydrology","climate"] as const,approved:["elevation","hydrology","climate"] as const};
  const saved=setGuidedPhysicalLayer({...d,generated:[...d.generated],approved:[...d.approved]},"biomes",next);
  expect(saved.approved).toEqual(["elevation","hydrology","climate"]);expect(saved.physical?.biomeZoneReview).toEqual(next.biomeZoneReview);
  expect(generateLocalPhysicalLayer(request,next,"biomes",0).biomeZoneReview).toBeUndefined();
 });
 it("rejects all unusable proposals but accepts a deliberate empty list",()=>{
  const plan=initialStagedWorld(request,42);
  expect(()=>sparkStagedBiomes(plan,request,[zone("unknown",.2,.3,.3,.4)],[])).toThrow(/None of Spark/);
  expect(sparkStagedBiomes(plan,request,[],[]).biomes).toEqual([]);
 });
 it("only scopes established, non-secret lore to the selected world",()=>{
  const entries=[{id:"w1",type:"world",name:"World A",realm_id:"a"},{id:"w2",type:"world",name:"World B",realm_id:"b"},{id:"a",type:"biome",name:"A",realm_id:"a"},{id:"b",type:"biome",name:"B",realm_id:"b"},{id:"s",type:"biome",name:"Secret",realm_id:"a",is_secret:true},{id:"d",type:"biome",name:"Draft",realm_id:"a",properties:[{key:"_canon_status",value:"draft"}]}];
  expect(biomeStageLoreScope(entries,"w1").map(e=>e.id)).toEqual(["w1","a"]);
  expect(biomeStageLoreScope(entries,null)).toEqual([]);
 });
});
