// @vitest-environment node
import {describe,it,expect} from "vitest";
import {approvedCoastlinesSchema} from "@/lib/ek/approved-coastlines";
import {namedCatalog} from "@/lib/ek/atlas-named-geography";
import {namedGeographySchema} from "@/lib/ek/atlas-named-geography-schema";
import {readAuthoredFrame,readAuthoredExtent,fitAuthoredExtent,proposeAuthoredRegions} from "@/lib/ek/atlas-authored-region-frames";
import {regionBoundaryWithin} from "@/lib/ek/atlas-region-vectors";
const uid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const world=uid(1),realm=uid(2),main=uid(3),region=uid(4),coastRegion=uid(5),sea=uid(6),other=uid(7),foreign=uid(8);
const frame="Frame: Mainland is locked at 4,000 km west–east by 2,800 km north–south. Origin at the north-west corner. X east, Y south. Grid A–H.";
const coast=approvedCoastlinesSchema.parse({version:1,rings:[[[.2,.1],[.4,.1],[.55,.25],[.52,.48],[.67,.7],[.49,.85],[.32,.78],[.25,.52],[.12,.38]],[[.77,.3],[.9,.3],[.9,.55],[.77,.55]]],poles:{north:"ice",south:"ice"}});
const make=(id:string,type:string,name:string,summary="")=>({id,type,name,summary,realm_id:realm,is_secret:false});
const link=(source_id:string,target_id:string)=>({source_id,target_id,rel_type:"located_within",valid_from:null,valid_to:null});
const entries=[make(world,"world","World"),make(main,"continent","Mainland"),make(region,"region","Plain","Old extent X5000–6000 Y100–300"),make(coastRegion,"region","Western Beaches"),make(sea,"region","Inner Sea"),make(other,"continent","Elsewhere"),make(foreign,"region","Other region")];
const catalog=namedCatalog(entries,[link(main,world),link(other,world),link(region,main),link(coastRegion,main),link(sea,world),link(foreign,other)],world,coast)!;
const g=namedGeographySchema.parse({worldEntryId:world,realmId:realm,assignments:[{entryId:main,anchor:0}],continentsApproved:true,areas:[],issues:[],approved:false});
describe("free authored regional coordinate placement",()=>{
 it("requires an explicitly oriented frame and rejects conflicting/out-of-range extents",()=>{
  const f=readAuthoredFrame(frame)!;expect(f).toEqual({width:4000,height:2800});
  expect(readAuthoredFrame(frame.replace("X east, Y south","X west, Y north"))).toBeNull();
  expect(readAuthoredFrame("The mainland is about 4000 km across")).toBeNull();
  expect(readAuthoredExtent("v1.1 map canon. X982–3564 Y1225–2100.",f).range).toEqual([982,3564,1225,2100]);
  expect(readAuthoredExtent("X982–3564 Y1225–2100; X10–20 Y30–40",f).range).toBeNull();
  expect(readAuthoredExtent("X100–5000 Y300–1000",f).range).toBeNull();
  expect(readAuthoredExtent("Old X10–20 Y30–40.\nCurrent local anchor: below X982–3564 Y1225–2100 · Grid D3–F10\nNearby X1–2 Y3–4",f).range).toEqual([982,3564,1225,2100]);
  expect(readAuthoredExtent("Current local anchor: X2182–2691 Y2716–2800+",f).range).toBeNull();
 });
 it("fits coastal ranges to the actual land width and clips exact geometry",()=>{
  const f=readAuthoredFrame(frame)!;
  const fit=fitAuthoredExtent(f,[0,1200,300,2000],coast.rings[0]);expect(fit).not.toBeNull();
  expect(regionBoundaryWithin(fit!.geometry,coast.rings[0])).toBe(true);
 });
 it("places existing entries without a paid model and preserves prior successful geometry",()=>{
  const bodies=new Map([[main,frame],[region,"Current extent X1709–2473 Y1015–1610."],[coastRegion,"X0–1200 Y300–2000"],[sea,"X0–4000 Y0–2800"],[foreign,"X0–1000 Y0–1000"]]);
  const result=proposeAuthoredRegions(g,catalog,coast,bodies,120000);
  expect(result.recovered).toBe(2);
  expect(result.next.areas.map(a=>a.entryId).sort()).toEqual([region,coastRegion].sort());
  expect(result.next.areas.every(a=>a.parentEntryId===main&&regionBoundaryWithin(a.geometry,coast.rings[0]))).toBe(true);
  expect(result.next.areas.find(a=>a.entryId===region)!.note).toContain("X1709–2473 Y1015–1610");
  const retry=proposeAuthoredRegions(result.next,catalog,coast,new Map([[main,frame],[region,"X20–50 Y30–60"]]),120000);
  expect(retry.recovered).toBe(0);expect(retry.next.areas).toEqual(result.next.areas);
 });
});