// @vitest-environment node
import {describe,it,expect} from "vitest";
import {traceCoastlineStudy,coastlineFidelity,MIN_COAST_AREA_ALIGNMENT,MIN_COAST_EDGE_ALIGNMENT} from "@/lib/ek/coastline-study";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {pointInPolygon,type Pt} from "@/lib/ek/geometry";
import {worldPlanInputSchema,makeWorldPlan} from "@/lib/ek/world-plan";
import {prepareWorldGeology} from "@/lib/ek/world-geology";
import {guidedRequestSchema,changeGuidedDraft} from "@/lib/ek/atlas-guided-draft";
import {lorePlacementSchema} from "@/lib/ek/atlas-lore-binding-schema";
import {coastlinePromptRings} from "@/lib/ek/coastline-prompt-summary";
const w=512,h=256,poles={north:"ice",south:"land"} as const;
function detailedWorld(){
 const coast:Pt[]=Array.from({length:720},(_,i)=>{
  const a=i/720*Math.PI*2,r=1+.060*Math.cos(a*83)+.022*Math.sin(a*31)+.035*Math.sin(a*7);
  return [.47+Math.cos(a)*.35*r,.43+Math.sin(a)*.255*r];
 });
 const rings:Pt[][]=[coast,[[0,.9],[1,.9],[1,1],[0,1]]];
 const mask=plannedLandMask({landmasses:rings,lakes:[]},w,h),rgba=new Uint8ClampedArray(mask.length*4);
 for(let i=0;i<mask.length;i++){const v=mask[i]?0:255;rgba.set([v,v,v,255],i*4);}
 return {mask,rgba};
}
describe("fine image-derived continent coastlines",()=>{
 it("preserves bays and peninsulas beyond the old 160-point cap through saved physical plans",()=>{
  const {mask,rgba}=detailedWorld(),study=traceCoastlineStudy(rgba,w,h,poles,"balanced");
  expect(study.approved.rings[0].length).toBeGreaterThan(160);
  expect(study.overlap).toBeGreaterThanOrEqual(MIN_COAST_AREA_ALIGNMENT);
  expect(study.edgeAlignment).toBeGreaterThanOrEqual(MIN_COAST_EDGE_ALIGNMENT);
  const request=guidedRequestSchema.parse({projectId:"00000000-0000-4000-8000-000000000001",size:"2048x1024",styleRef:"builtin:topographic",label:"Fine world",brief:"Original",context:"",regionDensity:"moderate",north:90,south:-90,spanKm:40000,continentCount:2,focusEntryId:null,requestedBiomes:[],coastlineDetail:"exact",landBalance:"balanced",islandDensity:"sparse",reliefDetail:"smooth",approvedCoastlines:study.approved});
  const saved=changeGuidedDraft(null,{kind:"capture",request});
  const base={...makeWorldPlan({lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:study.approved.rings,coastlineSource:"image-silhouette" as const,polarSettings:poles};
  const geology=worldPlanInputSchema.parse(prepareWorldGeology(base,{seed:1,coastlineDetail:"exact",islandDensity:"sparse"}));
  expect(geology.landmasses).toEqual(saved.request.approvedCoastlines.rings);
  const fidelity=coastlineFidelity(mask,plannedLandMask(geology,w,h),w,h);
  expect(fidelity.edgeAlignment).toBeGreaterThanOrEqual(MIN_COAST_EDGE_ALIGNMENT);
  expect(lorePlacementSchema.safeParse({id:"00000000-0000-4000-8000-000000000002",entryId:"00000000-0000-4000-8000-000000000003",kind:"continent",anchor:0,from:null,to:null,geometry:study.approved.rings[0]}).success).toBe(true);
  expect(coastlinePromptRings(study.approved.rings)[0].length).toBeLessThanOrEqual(160);
 },15000);
 it("rejects area-only accuracy as a substitute for the coastline edge",()=>{
  const {mask}=detailedWorld(),coarse=mask.slice();
  for(let y=3;y<h-3;y++)for(let x=3;x<w-3;x++){
   let n=0;for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++)n+=mask[(y+dy)*w+x+dx];
   coarse[y*w+x]=Number(n>=25);
  }
  const q=coastlineFidelity(mask,coarse,w,h);
  expect(q.overlap).toBeGreaterThan(.90);expect(q.edgeAlignment).toBeLessThan(MIN_COAST_EDGE_ALIGNMENT);
 });
 it("scanline masks retain pixel-centre parity with concave polygons, overlaps and lakes",()=>{
  const a:Pt[]=[[.125,.125],[.875,.125],[.875,.375],[.375,.375],[.375,.875],[.125,.875]];
  const b:Pt[]=[[.2,.25],[.85,.6],[.65,.9]];
  const lake:Pt[]=[[.1875,.1875],[.3125,.1875],[.3125,.3125],[.1875,.3125]];
  for(const [width,height] of [[8,8],[37,19],[128,64]]){
   const m=plannedLandMask({landmasses:[a,b],lakes:[{name:"Lake",pts:lake}]},width,height);
   const expected=Uint8Array.from({length:width*height},(_,i)=>{
    const p:Pt=[(i%width+.5)/width,(Math.floor(i/width)+.5)/height];
    return Number((pointInPolygon(p,a)||pointInPolygon(p,b))&&!pointInPolygon(p,lake));
   });
   expect(Buffer.from(m).equals(Buffer.from(expected))).toBe(true);
  }
 });
});
