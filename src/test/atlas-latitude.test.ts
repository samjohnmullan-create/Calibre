import {describe,it,expect} from "vitest";
import {ancestorLatitude,type LatitudeMap} from "@/lib/ek/atlas-latitude";
const root:LatitudeMap={id:"root",project_id:"world",parent_map_id:null,name:"World",scale:"world",image_path:"root",transform:null};
const region:LatitudeMap={...root,id:"region",name:"Region",scale:"region",parent_map_id:"root",transform:[.5,0,0,0,.5,.1]};
const city:LatitudeMap={...region,id:"city",name:"City",scale:"town",parent_map_id:"region",transform:[.2,0,0,0,.2,.2]};
describe("nested climate inheritance",()=>{
 it("projects through every north-up ancestor even without intermediate climate data",async()=>{const r=await ancestorLatitude(city,[root,region,city],async()=>null);expect(r?.levels).toBe(2);expect(r?.assumed).toBe(true);expect(r?.latitudes.north).toBeCloseTo(54);expect(r?.latitudes.south).toBeCloseTo(36);});
 it("prefers nearest explicitly saved band and rejects rotated or foreign parents",async()=>{const r=await ancestorLatitude(city,[root,region,city],async m=>m.id==="region"?{version:1,north:30,south:10}:null);expect(r?.latitudes.north).toBeCloseTo(26);expect(r?.latitudes.south).toBeCloseTo(22);expect(await ancestorLatitude({...city,transform:[.2,0,0,.1,.2,.2]},[root,region],async()=>null)).toBeNull();expect(await ancestorLatitude(city,[{...region,project_id:"other"},root],async()=>null)).toBeNull();});
});
