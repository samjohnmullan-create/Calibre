// @vitest-environment node
import {describe,expect,it,vi,beforeEach} from "vitest";
import type {Feature,MapRow} from "@/lib/ek/api";
import {blankAssetPath} from "@/lib/ek/atlas-blank";
import {coverageFromAffine,rectToAffine,type Pt,type Affine} from "@/lib/ek/geometry";
import {ancestorOcean,detailCoast,detailLandPercent,independentIslandCoast,projectRegisteredCoast,refreshOceanReference} from "@/lib/ek/atlas-detail-ocean";

const mock=vi.hoisted(()=>({rows:new Map<string,Feature[]>(),fail:false,read:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from(table:string){
 if(table!=="map_features")throw Error("Unexpected table");
 let mapId="";
 const query={select:()=>query,eq:(key:string,value:string)=>{if(key==="map_id")mapId=value;return query;},order:()=>query,range:async(offset:number,end:number)=>{mock.read(mapId);return mock.fail?{data:null,error:{message:"read failed"}}:{data:(mock.rows.get(mapId)??[]).slice(offset,end+1),error:null};}};
 return query;
}}}));
vi.mock("@/lib/ek/atlas-detail-files",()=>({loadDetailPhysical:async()=>({plan:null,water:null,elevation:null,latitudes:null,spanKm:null})}));
const box=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const world={id:"world",project_id:"project",realm_id:"realm",name:"Annwn",scale:"world",parent_map_id:null,image_path:blankAssetPath("project","world","image/webp"),generated:false,visual_artwork:null,width:3840,height:1920,span_km:40000} as MapRow;
const tf:Affine=[.01,0,.77,0,.02,.63];
const island={...world,id:"island",name:"Continent 6",scale:"continent",parent_map_id:world.id,image_path:"project/maps/island/v1.webp",generated:true,calibration_status:"calibrated",style_ref:"builtin:satellite",transform:tf,coverage:coverageFromAffine(tf),width:4096,height:4096} as MapRow;
const original={id:"source",project_id:world.project_id,map_id:world.id,kind:"area",layer_id:"land",label:"Continent 6",lore_entry_id:null,geometry:box(.771,.632,.008,.016),style:{atlas_draw:{version:1,strokes:[]}},is_secret:false,valid_from:null,valid_to:null} as unknown as Feature;
const inherited={...original,id:"inherited",map_id:island.id,geometry:box(.1,.1,.8,.8),style:{inherited_from:original.id}} as Feature;
const political={...inherited,id:"state",label:"Linus",layer_id:"political",geometry:box(.35,.25,.5,.5),style:{atlas_border:"state",atlas_parent:inherited.id}} as Feature;
beforeEach(()=>{mock.rows.clear();mock.rows.set(world.id,[original]);mock.rows.set(island.id,[inherited,political]);mock.fail=false;mock.read.mockClear();});
describe("registered independent island detail",()=>{
 it("can render a state before the blank world has been rendered",async()=>{
   expect(()=>detailCoast(world,[original],null)).toThrow("rendered world");
   const coast=await ancestorOcean(island,[world,island]);
   expect(coast?.landmasses).toEqual([inherited.geometry]);
   const frame=rectToAffine({x0:.3,y0:.2,x1:.95,y1:.8});
   expect(detailLandPercent(projectRegisteredCoast(coast!,frame))).toBeGreaterThan(80);
   expect(mock.read.mock.calls.map(c=>c[0])).toEqual([world.id,island.id]);
 });
 it("carries the island coast through a registered state to the next level",async()=>{
   const subTf:Affine=[.65,0,.3,0,.6,.2];
   const state={...island,id:"state",scale:"province",parent_map_id:island.id,transform:subTf,coverage:coverageFromAffine(subTf)} as MapRow;
   const coast=await ancestorOcean(state,[world,island,state]);
   expect(coast?.landmasses).toEqual(projectRegisteredCoast({landmasses:[inherited.geometry],lakes:[]},subTf).landmasses);
 });
 it("does not fall back to unlinked, historical, secret, political or uncalibrated geometry",()=>{
   for(const feature of [
     {...inherited,style:{}},
     {...inherited,valid_to:23},
     {...inherited,is_secret:true},
     {...inherited,layer_id:"political"},
     {...inherited,style:{...inherited.style,atlas_border:"state" as const}},
     {...inherited,style:{...inherited.style,region_proposal:true}},
   ])expect(independentIslandCoast(island,world,[original],[feature])).toBeNull();
   expect(independentIslandCoast(island,world,[{...original,is_secret:true}],[inherited])).toBeNull();
   expect(independentIslandCoast({...island,calibration_status:"approximate"},world,[original],[inherited])).toBeNull();
   expect(independentIslandCoast({...island,realm_id:"elsewhere"},world,[original],[inherited])).toBeNull();
 });
 it("does not treat a failed parent read as an empty coastline",async()=>{
   mock.fail=true;
   await expect(ancestorOcean(island,[world,island])).rejects.toThrow("registered coastline");
 });
 it("refreshes using the accepted independent artwork, not the unrendered blank canvas",async()=>{
   expect(await refreshOceanReference(island,[world,island],"existing artwork",null)).toEqual({art:"existing artwork",coast:{landmasses:[inherited.geometry],lakes:[]}});
 });
});
