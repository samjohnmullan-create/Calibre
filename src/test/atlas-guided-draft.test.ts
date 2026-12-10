// @vitest-environment node
import {describe,it,expect} from "vitest";
import {startGuidedImagePlanning,finishGuidedImagePlanning} from "@/lib/ek/atlas-guided-draft";
import {canRenderGuided,changeGuidedDraft,finishGuidedPlanning,guidedDraftSchema,guidedPhysicalLayers,guidedPlanningInput,guidedPresentationSchema,guidedRequestSchema,GUIDED_PLANNING_LEASE_MS,matchesGuidedCoast,startGuidedPlanning} from "@/lib/ek/atlas-guided-draft";
import {makeWorldPlan,worldPlanInputSchema,type WorldPlan} from "@/lib/ek/world-plan";
import {acceptedPhysicalBasis} from "@/lib/ek/atlas-layer-model";
import {setGuidedPhysicalLayer} from "@/lib/ek/atlas-guided-draft";
const projectId="00000000-0000-4000-8000-000000000001";
const request=guidedRequestSchema.parse({
 projectId,size:"2048x1024",styleRef:"builtin:topographic",label:"Original world",brief:"A fictional world",context:"",regionDensity:"moderate",
 north:90,south:-90,spanKm:40000,continentCount:2,focusEntryId:null,requestedBiomes:[],coastlineDetail:"exact",landBalance:"balanced",islandDensity:"sparse",reliefDetail:"natural",
 approvedCoastlines:{version:1,proceduralSeed:42,poles:{north:"ice",south:"land"},rings:[[[.12,.2],[.82,.2],[.82,.6],[.12,.6]],[[0,.9],[1,.9],[1,1],[0,1]]]},
});
const physical:WorldPlan={...makeWorldPlan({lowlandM:90,peaks:[{x:.5,y:.4,m:2500,r:.1,name:"Peak"}],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:request.approvedCoastlines.rings,polarSettings:request.approvedCoastlines.poles,coastlineSource:"procedural",coastlineSeed:42};
const id="00000000-0000-4000-8000-000000000002";
const captured=()=>changeGuidedDraft(null,{kind:"capture",request});
const locked=()=>changeGuidedDraft(captured(),{kind:"lock"});
const planned=()=>finishGuidedPlanning(startGuidedPlanning(locked(),id,100),id,physical,null);
const approved=()=>guidedPhysicalLayers.reduce((d,layer)=>changeGuidedDraft(d,{kind:"approve",layer}),planned());
describe("saved guided Atlas revisions",()=>{
 it("requires a saved and locked coastline before paid planning",()=>{
  expect(()=>startGuidedPlanning(captured(),id)).toThrow(/Approve the coastline/);
  expect(()=>changeGuidedDraft(locked(),{kind:"capture",request})).toThrow(/Unlock/);
  expect(guidedPlanningInput(request)).toMatchObject({projectId,aspect:2,globeTexture:true,imageDataUrl:null,approvedCoastlines:request.approvedCoastlines});
  expect(startGuidedPlanning(locked(),id,100).planning).toEqual({id,startedAt:100});
 });
 it("requires valid geometry and preserves an exact approved coast through planning",()=>{
  expect(matchesGuidedCoast(request,physical)).toBe(true);
  const running=startGuidedPlanning(locked(),id,100);
  expect(()=>finishGuidedPlanning(running,id,{...physical,landmasses:[[[.2,.2],[.8,.2],[.8,.8],[.2,.8]]]},null)).toThrow();
  expect(()=>finishGuidedPlanning(running,id,{...physical,spanKm:60000},null)).toThrow();
  expect(()=>finishGuidedPlanning(running,id,{...physical,coastlineSeed:43},null)).toThrow();
  expect(()=>finishGuidedPlanning(running,projectId,physical,null)).toThrow(/no longer current/);
  expect(planned().physical).toEqual(physical);
  const invalid={...request,approvedCoastlines:{...request.approvedCoastlines,poles:{north:"land" as const,south:"land" as const}}};
  expect(()=>changeGuidedDraft(null,{kind:"capture",request:invalid})).toThrow();
 });
 it("does not allow a second planning request or approval while planning is reserved",()=>{
  const running=startGuidedPlanning(locked(),id,100);
  expect(()=>startGuidedPlanning(running,id,100)).toThrow();
  expect(()=>changeGuidedDraft(running,{kind:"unlock"},100)).toThrow();
  expect(()=>changeGuidedDraft(running,{kind:"recover"},100+GUIDED_PLANNING_LEASE_MS-1)).toThrow();
  const recovered=changeGuidedDraft(running,{kind:"recover"},100+GUIDED_PLANNING_LEASE_MS);
  expect(recovered.planning).toBeNull();expect(recovered.error).toContain("coin history");expect(recovered.physical).toBeNull();
 });
 it("requires separate physical reviews in dependency order",()=>{
  let d=planned();expect(canRenderGuided(d)).toBe(false);
  expect(()=>changeGuidedDraft(d,{kind:"approve",layer:"hydrology"})).toThrow();
  for(const layer of guidedPhysicalLayers){expect(canRenderGuided(d)).toBe(false);d=changeGuidedDraft(d,{kind:"approve",layer});}
  expect(canRenderGuided(d)).toBe(true);
  expect(guidedDraftSchema.parse(JSON.parse(JSON.stringify(d)))).toEqual(d);
  expect(guidedDraftSchema.safeParse({...d,approved:["hydrology"]}).success).toBe(false);
 });
 it("reopens dependent approvals without changing the saved physical candidate",()=>{
  const d=approved(),next=changeGuidedDraft(d,{kind:"reopen",layer:"hydrology"});
  expect(next.approved).toEqual(["elevation"]);expect(next.physical).toEqual(d.physical);
  expect(canRenderGuided(next)).toBe(false);
  expect(()=>changeGuidedDraft(next,{kind:"discardPhysical"})).toThrow();
  const cleared=changeGuidedDraft(changeGuidedDraft(next,{kind:"reopen",layer:"elevation"}),{kind:"discardPhysical"});
  expect(cleared.coastlineLocked).toBe(true);expect(cleared.physical).toBeNull();expect(cleared.request.approvedCoastlines).toEqual(request.approvedCoastlines);
  const unlocked=changeGuidedDraft(d,{kind:"unlock"});expect(unlocked.coastlineLocked).toBe(false);expect(unlocked.approved).toEqual([]);expect(unlocked.physical).toBeNull();expect(canRenderGuided(d)).toBe(true);
 });
 it("keeps all approved physical data when changing presentation independently",()=>{
  const d=approved(),next=changeGuidedDraft(d,{kind:"presentation",settings:{size:"4096x2048",styleRef:"builtin:topographic",artworkModel:null,regionDensity:"dense"}});
  expect(next.request.size).toBe("4096x2048");expect(next.request.regionDensity).toBe("dense");expect(next.physical).toEqual(d.physical);expect(next.approved).toEqual(d.approved);expect(canRenderGuided(next)).toBe(true);
  expect(guidedPresentationSchema.safeParse({size:"4096x2048",styleRef:"builtin:topographic",artworkModel:"bytedance-seed/seedream-5-5",regionDensity:"dense"}).success).toBe(false);
 });
});

 describe("saved seasonal settings",()=>{
  it("requires open generated climate, preserves accepted elevation and water and survives the plan schema",()=>{
   const d=approved(),settings={version:1 as const,axialTilt:31};
   expect(()=>changeGuidedDraft(d,{kind:"setSeasonalClimate",settings})).toThrow();
   const reopened=changeGuidedDraft(d,{kind:"reopen",layer:"climate"});
   const next=changeGuidedDraft(reopened,{kind:"setSeasonalClimate",settings});
   expect(next.approved).toEqual(["elevation","hydrology"]);
   expect(next.generated).toEqual(["elevation","hydrology","climate"]);
   expect(next.physical?.seasonalClimate).toEqual(settings);
   expect(next.physical?.elevation).toEqual(d.physical?.elevation);
   expect(next.physical?.rivers).toEqual(d.physical?.rivers);
   expect(next.physical?.lakes).toEqual(d.physical?.lakes);
   expect(next.physical?.landmasses).toEqual(d.physical?.landmasses);
   expect(next.physical?.biomes).toEqual([]);
   expect(canRenderGuided(next)).toBe(false);
   expect(guidedDraftSchema.parse(JSON.parse(JSON.stringify(next))).physical?.seasonalClimate).toEqual(settings);
   expect(worldPlanInputSchema.parse(next.physical).seasonalClimate).toEqual(settings);
   expect(d.physical?.seasonalClimate).toBeUndefined();
   expect(()=>changeGuidedDraft(reopened,{kind:"setSeasonalClimate",settings:{version:1,axialTilt:46}})).toThrow();
   const climateApproved=changeGuidedDraft(next,{kind:"approve",layer:"climate"});
   expect(()=>setGuidedPhysicalLayer(climateApproved,"biomes",{...climateApproved.physical!,seasonalClimate:{version:1,axialTilt:0}})).toThrow(/orbital settings/);
   const biomeCandidate=changeGuidedDraft(climateApproved,{kind:"generateLayer",layer:"biomes",seed:42});
   expect(biomeCandidate.physical?.seasonalClimate).toEqual(settings);
  });
  it("records seasonal settings in climate provenance without changing upstream layer revisions",()=>{
   const before=acceptedPhysicalBasis(physical,2,"example.png");
   const after=acceptedPhysicalBasis({...physical,seasonalClimate:{version:1,axialTilt:30}},2,"example.png");
   expect(after.records.slice(0,4)).toEqual(before.records.slice(0,4));
   expect(after.records.find(r=>r.layer==="climate")?.revision).not.toEqual(before.records.find(r=>r.layer==="climate")?.revision);
  });
 });

describe("accepted annual circulation model",()=>{
 it("requires explicit climate reopening, preserves upstream geography and prevents generator changes",()=>{
  const d=approved();
  expect(()=>changeGuidedDraft(d,{kind:"setClimateFeedback",enabled:true})).toThrow();
  const open=changeGuidedDraft(d,{kind:"reopen",layer:"climate"});
  const next=changeGuidedDraft(open,{kind:"setClimateFeedback",enabled:true});
  expect(next.approved).toEqual(["elevation","hydrology"]);
  expect(next.generated).toEqual(["elevation","hydrology","climate"]);
  expect(next.physical?.climateFeedback).toBe("circulation-v1");
  expect(next.physical?.elevation).toEqual(d.physical?.elevation);
  expect(next.physical?.lakes).toEqual(d.physical?.lakes);
  expect(next.physical?.rivers).toEqual(d.physical?.rivers);
  expect(next.physical?.landmasses).toEqual(d.physical?.landmasses);
  expect(canRenderGuided(next)).toBe(false);
  expect(worldPlanInputSchema.parse(JSON.parse(JSON.stringify(next.physical))).climateFeedback).toBe("circulation-v1");
  expect(guidedDraftSchema.parse(JSON.parse(JSON.stringify(next))).physical?.climateFeedback).toBe("circulation-v1");
  const after=changeGuidedDraft(next,{kind:"approve",layer:"climate"});
  expect(()=>setGuidedPhysicalLayer(after,"biomes",{...after.physical!,climateFeedback:undefined})).toThrow(/annual climate model/);
  expect(changeGuidedDraft(after,{kind:"generateLayer",layer:"biomes",seed:42}).physical?.climateFeedback).toBe("circulation-v1");
  const standard=changeGuidedDraft(next,{kind:"setClimateFeedback",enabled:false});
  expect(standard.physical?.climateFeedback).toBeUndefined();
  expect(d.physical?.climateFeedback).toBeUndefined();
 });
 it("records the chosen model in climate provenance only",()=>{
  const a=acceptedPhysicalBasis(physical,2,"example.png"),b=acceptedPhysicalBasis({...physical,climateFeedback:"circulation-v1"},2,"example.png");
  expect(b.records.slice(0,4)).toEqual(a.records.slice(0,4));
  expect(b.records.find(r=>r.layer==="climate")?.revision).not.toEqual(a.records.find(r=>r.layer==="climate")?.revision);
 });
});

describe("new simple layered world region gate",()=>{
 it("saves and locks a silhouette and requires an explicit region decision before terrain",()=>{
  const lockedNew=changeGuidedDraft(null,{kind:"captureAndLock",request});
  expect(lockedNew.coastlineLocked).toBe(true);expect(lockedNew.regionStage).toBe("open");
  expect(()=>changeGuidedDraft(lockedNew,{kind:"generateLayer",layer:"elevation",seed:1})).toThrow(/region overlay/);
  expect(()=>startGuidedPlanning(lockedNew,id)).toThrow(/region overlay/);
  expect(()=>changeGuidedDraft(lockedNew,{kind:"approveRegionOverlay"})).toThrow();
  const skipped=changeGuidedDraft(lockedNew,{kind:"skipRegionOverlay"});
  expect(skipped.regionStage).toBe("skipped");expect(startGuidedPlanning(skipped,id).planning).toBeTruthy();
  expect(changeGuidedDraft(lockedNew,{kind:"unlock"}).regionStage).toBeUndefined();
 });
});

describe("simplified terrain and environment stages",()=>{
 it("reserves image passes only on the correct open stage",()=>{
  const d=changeGuidedDraft(null,{kind:"captureAndLock",request});
  expect(()=>startGuidedImagePlanning(d,id,"terrainOverlay")).toThrow();
  const ready=changeGuidedDraft(d,{kind:"skipRegionOverlay"});
  const running=startGuidedImagePlanning(ready,id,"terrainOverlay",100);
  expect(running.planning?.stage).toBe("terrainOverlay");
  expect(()=>startGuidedImagePlanning(running,id,"terrainOverlay")).toThrow();
  expect(finishGuidedImagePlanning(running,id,null).planning).toBeNull();
  expect(()=>startGuidedImagePlanning(ready,id,"finalArtwork")).toThrow();
 });
});

describe("active silhouette replacement",()=>{
 it("replaces the active coast atomically without retaining downstream layers or mutating the earlier revision",()=>{
  const old=approved(),newRequest=guidedRequestSchema.parse({...request,approvedCoastlines:{...request.approvedCoastlines,proceduralSeed:43,rings:[[[.16,.18],[.78,.18],[.78,.62],[.16,.62]],[[0,.9],[1,.9],[1,1],[0,1]]]}});
  const before=JSON.stringify(old),next=changeGuidedDraft(old,{kind:"replaceSilhouette",request:newRequest});
  expect(next.request.approvedCoastlines).toEqual(newRequest.approvedCoastlines);
  expect(next.coastlineLocked).toBe(false);expect(next.silhouetteReview).toBe(true);
  expect(next.physical).toBeNull();expect(next.approved).toEqual([]);expect(next.regionOverlay).toBeUndefined();expect(next.loreBindings).toBeUndefined();
  expect(JSON.stringify(old)).toBe(before);
  expect(guidedDraftSchema.parse(JSON.parse(JSON.stringify(next)))).toEqual(next);
  expect(()=>startGuidedPlanning(next,id)).toThrow();
  const lockedNew=changeGuidedDraft(next,{kind:"lock"});
  expect(lockedNew.coastlineLocked).toBe(true);expect(lockedNew.silhouetteReview).toBeUndefined();expect(lockedNew.regionStage).toBe("open");
  expect(()=>startGuidedPlanning(lockedNew,id)).toThrow(/region overlay/);
 });
 it("does not replace a recorded running request",()=>{
  const running=startGuidedPlanning(locked(),id,100);
  expect(()=>changeGuidedDraft(running,{kind:"replaceSilhouette",request},101)).toThrow(/still recorded/);
 });
});

describe("artwork-led draft adoption",()=>{
 const art={id,artist:"gpt" as const,width:3840,height:1920,mime:"image/png" as const,bytes:100000,styleRef:"builtin:topographic"};
 const coast={version:1 as const,poles:request.approvedCoastlines.poles,rings:request.approvedCoastlines.rings};
 it("retains the saved native artwork and world scope, but clears previous coordinates and approvals",()=>{
  const old=guidedDraftSchema.parse({...approved(),finalArtwork:art});
  const next=changeGuidedDraft(old,{kind:"adoptArtwork",artworkId:id,coast});
  expect(next.request.projectId).toBe(old.request.projectId);
  expect(next.request.focusEntryId).toBe(old.request.focusEntryId);
  expect(next.request.approvedCoastlines).toEqual(coast);
  expect(next.request.landBalance).toBe("lore");
  expect(next.sourceArtwork).toEqual(art);
  expect(next.finalArtwork).toBeUndefined();
  expect(next.coastlineLocked).toBe(false);
  expect(next.physical).toBeNull();
  expect(next.approved).toEqual([]);
  expect(next.namedGeography).toBeUndefined();
  expect(next.loreBindings).toBeUndefined();
  expect(old.physical).toEqual(physical);
  expect(old.finalArtwork).toEqual(art);
  expect(changeGuidedDraft(next,{kind:"lock"}).sourceArtwork).toEqual(art);
 });
 it("rejects an unsaved original or a stale artwork ID",()=>{
  expect(()=>changeGuidedDraft(approved(),{kind:"adoptArtwork",artworkId:id,coast})).toThrow();
  const old=guidedDraftSchema.parse({...approved(),finalArtwork:art});
  expect(()=>changeGuidedDraft(old,{kind:"adoptArtwork",artworkId:projectId,coast})).toThrow();
  expect(()=>changeGuidedDraft(old,{kind:"adoptArtwork",artworkId:id,coast:{...coast,proceduralSeed:3}})).toThrow();
  expect(()=>changeGuidedDraft(old,{kind:"adoptArtwork",artworkId:id,coast:{...coast,poles:{north:"ocean",south:"land"}}})).toThrow();
 });
});
