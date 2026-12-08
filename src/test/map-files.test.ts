import { beforeEach, describe, expect, it, vi } from "vitest";
const { list, download } = vi.hoisted(() => ({list:vi.fn(),download:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{storage:{from:()=>({list,download})}}}));
import { loadElevation, loadLatitudes, loadWorldPlan, readMapJson, loadWater } from "@/lib/ek/map-files";
const path="project/elevation/map.json";
const data=(value:unknown)=>({data:{text:async()=>JSON.stringify(value)},error:null});
describe("Atlas saved terrain reads",()=>{
 beforeEach(()=>{vi.resetAllMocks();list.mockResolvedValue({data:[{name:"map.json"}],error:null});});
 it("distinguishes a missing file from a failed folder read",async()=>{
  list.mockResolvedValueOnce({data:[],error:null});
  expect(await readMapJson(path)).toBeNull();
  expect(download).not.toHaveBeenCalled();
  list.mockResolvedValueOnce({data:null,error:{message:"offline"}});
  await expect(readMapJson(path)).rejects.toThrow("check saved map data");
 });
 it("rejects failed downloads instead of reporting an empty terrain",async()=>{
  download.mockResolvedValueOnce({data:null,error:{message:"denied"}});
  await expect(loadElevation(path)).rejects.toThrow("read saved map data");
 });
 it("retains the source image binding when loading valid elevation",async()=>{
  download.mockResolvedValueOnce(data({version:1,lowlandM:80,peaks:[],ridges:[],plateaus:[],notes:"Flat",sourceImagePath:"project/maps/map/v2.png"}));
  expect(await loadElevation(path)).toMatchObject({version:1,sourceImagePath:"project/maps/map/v2.png",lowlandM:80});
 });
 it("does not interpret malformed elevation, latitudes or plans as default values",async()=>{
  download.mockResolvedValueOnce(data({version:1}));await expect(loadElevation(path)).rejects.toThrow("unsupported format");
  download.mockResolvedValueOnce(data({north:90,south:90}));await expect(loadLatitudes(path)).rejects.toThrow("invalid");
  download.mockResolvedValueOnce(data({version:1}));await expect(loadWorldPlan(path)).rejects.toThrow("unsupported format");
  download.mockResolvedValueOnce({data:{text:async()=>"{bad"},error:null});await expect(readMapJson(path)).rejects.toThrow("not valid JSON");
 });
 it("reads an exact file even when a storage search may have been truncated",async()=>{
  list.mockResolvedValueOnce({data:Array.from({length:100},(_,i)=>({name:"other-"+i})),error:null});
  download.mockResolvedValueOnce(data({north:60,south:20}));
  expect(await loadLatitudes(path)).toEqual({version:1,north:60,south:20});
 });
});

it("validates saved hydrology and distinguishes absent from failed reads",async()=>{
 list.mockResolvedValueOnce({data:[],error:null});expect(await loadWater(path)).toBeNull();
 list.mockResolvedValue({data:[{name:"map.json"}],error:null});
 const water={version:1,sourceImagePath:"project/maps/map/v2.png",rivers:[],lakes:[]};
 download.mockResolvedValueOnce(data(water));expect(await loadWater(path)).toEqual(water);
 download.mockResolvedValueOnce(data({version:1}));await expect(loadWater(path)).rejects.toThrow("unsupported format");
 download.mockResolvedValueOnce({data:null,error:{message:"offline"}});await expect(loadWater(path)).rejects.toThrow("read saved map data");
});
