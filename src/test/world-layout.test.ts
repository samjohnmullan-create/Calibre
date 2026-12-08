import {describe,it,expect} from "vitest";
import {fitProposedWorldLayout} from "@/lib/ek/world-layout";
import {makeWorldPlan,worldPlanInputSchema,worldPlanWarnings,type WorldPlanDraft} from "@/lib/ek/world-plan";
import {prepareWorldGeology,ringsMeet} from "@/lib/ek/world-geology";
import {assertWorldLandBalance,plannedLandCoverage} from "@/lib/ek/world-land-balance";
import {pointInPolygon,type Pt} from "@/lib/ek/geometry";
const ring=(x:number,y:number,w:number,h=w)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const draft:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""};
const make=(rings:ReturnType<typeof ring>[],over:Partial<WorldPlanDraft>={})=>makeWorldPlan({...draft,...over,landmasses:rings},{north:90,south:-90},40000);
const disjoint=(rings:Pt[][])=>rings.every((r,i)=>rings.slice(i+1).every(q=>!ringsMeet(r,q)));
describe("Atlas deterministic proposed-world fitting",()=>{
 it("separates overlapping landmasses, fits the balance and carries related terrain and water",()=>{
  const original=make([ring(.1,.15,.45),ring(.4,.35,.45)],{
   peaks:[{x:.2,y:.25,m:2000,r:.04,name:"West"},{x:.72,y:.62,m:3200,r:.05,name:"East"}],
   ridges:[{pts:[{x:.15,y:.25},{x:.3,y:.3}],m:1500,w:.03}],
   rivers:[{name:"West River",pts:[{x:.2,y:.3},{x:.25,y:.4},{x:.25,y:.6}]}],
   lakes:[{name:"East Lake",pts:ring(.62,.55,.05)}],
   biomes:[{kind:"desert",fantasy:false,pts:ring(.65,.55,.08),reason:"Dry"}],
  });
  const before=JSON.stringify(original),fixed=fitProposedWorldLayout(original,"balanced",2)!;
  expect(fixed).not.toBeNull();expect(fixed.landmasses).toHaveLength(2);
  expect(disjoint(fixed.landmasses!)).toBe(true);expect(()=>assertWorldLandBalance(fixed,"balanced")).not.toThrow();
  expect(fixed.layoutAdjustment?.reason).toBe("overlap");
  expect(fixed.elevation.peaks.map(p=>p.m)).toEqual([2000,3200]);
  expect(pointInPolygon([fixed.elevation.peaks[0].x,fixed.elevation.peaks[0].y],fixed.landmasses![0])).toBe(true);
  expect(pointInPolygon([fixed.elevation.peaks[1].x,fixed.elevation.peaks[1].y],fixed.landmasses![1])).toBe(true);
  expect(fixed.rivers[0].name).toBe("West River");expect(fixed.rivers[0].pts).toHaveLength(3);
  expect(fixed.lakes[0].pts.every(p=>pointInPolygon(p,fixed.landmasses![1]))).toBe(true);
  expect(fixed.biomes[0].pts.every(p=>pointInPolygon(p,fixed.landmasses![1]))).toBe(true);
  expect(JSON.stringify(original)).toBe(before);expect(fitProposedWorldLayout(original,"balanced",2)).toEqual(fixed);
  const geology=prepareWorldGeology(fixed,{seed:42,coastlineDetail:"natural",islandDensity:"lore"});
  expect(disjoint(geology.landmasses!)).toBe(true);expect(()=>assertWorldLandBalance(geology,"balanced")).not.toThrow();
  expect(worldPlanInputSchema.parse(JSON.parse(JSON.stringify(geology)))).toEqual(geology);
  expect(worldPlanWarnings(geology).some(w=>w.includes("Atlas separated or resized"))).toBe(true);
 });
 it("corrects an overlapping nine-continent proposal without changing the count",()=>{
  const rings=Array.from({length:9},(_,i)=>ring(.09+(i%3)*.10,.14+Math.floor(i/3)*.12,.15,.19));
  const original=make(rings),fixed=fitProposedWorldLayout(original,"balanced",2)!;
  expect(fixed).not.toBeNull();expect(fixed.landmasses).toHaveLength(9);
  expect(disjoint(fixed.landmasses!)).toBe(true);expect(plannedLandCoverage(fixed)).toBeGreaterThan(.25);
  expect(plannedLandCoverage(fixed)).toBeLessThan(.55);
 });
 it("leaves good plans, saved outlines and lore-controlled coverage alone",()=>{
  const good=make([ring(.2,.2,.6)]);
  expect(fitProposedWorldLayout(good,"balanced",2)).toBe(good);
  expect(fitProposedWorldLayout({...good,sourceImagePath:"existing"},"balanced",2)).toBeNull();
  expect(fitProposedWorldLayout(good,"lore",2)).toBeNull();
  expect(fitProposedWorldLayout({...good,landmasses:[[[.1,.1],[.8,.8],[.8,.1],[.1,.8]]]},"balanced",2)).toBeNull();
 });
 it("expands an undersized but non-overlapping natural proposal without inventing islands",()=>{
  const original=make([ring(.1,.1,.2),ring(.6,.6,.2)]),fixed=fitProposedWorldLayout(original,"balanced",2)!;
  expect(fixed?.layoutAdjustment?.reason).toBe("coverage");expect(fixed.landmasses).toHaveLength(2);expect(disjoint(fixed.landmasses!)).toBe(true);expect(()=>assertWorldLandBalance(fixed,"balanced")).not.toThrow();
 });
 it("flags ambiguous feature ownership without dropping the feature",()=>{
  const original=make([ring(.1,.1,.5),ring(.3,.3,.5)],{peaks:[{x:.4,y:.4,m:3000,r:.03,name:"Shared"}]});
  const fixed=fitProposedWorldLayout(original,"balanced",2)!;
  expect(fixed?.layoutAdjustment?.uncertainFeatures).toBe(1);
  expect(fixed.elevation.peaks[0].name).toBe("Shared");
  expect(disjoint(fixed.landmasses!)).toBe(true);
 });
});

it("preserves original centers instead of packing separated continents for a small coverage shortfall",()=>{
 const original=make([ring(.08,.23,.34),ring(.58,.35,.34)]);
 const fixed=fitProposedWorldLayout(original,"balanced",2)!;
 expect(fixed.layoutAdjustment?.method).toBe("local");
 expect(disjoint(fixed.landmasses!)).toBe(true);
 for(let i=0;i<2;i++){
  const avg=(r:Pt[])=>r.reduce((a,p)=>[a[0]+p[0]/r.length,a[1]+p[1]/r.length],[0,0]);
  const a=avg(original.landmasses![i]),b=avg(fixed.landmasses![i]);
  expect(Math.hypot(a[0]-b[0],a[1]-b[1])).toBeLessThan(.02);
 }
 expect(()=>assertWorldLandBalance(fixed,"balanced")).not.toThrow();
});
