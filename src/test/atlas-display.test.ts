import {describe,it,expect} from "vitest";
import {orderedDisplayLayers,layerMove,sharedLayerPreset,validFeatureYears} from "@/lib/ek/atlas-display";
const rows=[{id:"a",name:"Roads",category:"infrastructure",visible:true,locked:false,sort:3},{id:"b",name:"Forest",category:"natural",visible:true,locked:false,sort:1},{id:"c",name:"Notes",category:"custom",visible:true,locked:true,sort:2}];
describe("Atlas display controls",()=>{
 it("keeps shared ordering deterministic when filtered and moves by actual layer identity",()=>{expect(orderedDisplayLayers(rows,"road").map(x=>x.id)).toEqual(["a"]);expect(layerMove(rows,"a",-1)).toEqual([{id:"b",sort:0},{id:"a",sort:1}]);expect(layerMove(rows,"b",-1)).toEqual([]);});
 it("changes only visibility differences and preserves custom layers",()=>{expect(sharedLayerPreset(rows,["natural"])).toEqual([{id:"a",visible:false}]);expect(sharedLayerPreset(rows,null)).toEqual([]);});
 it("validates whole years and rejects reversed ranges before save",()=>{expect(validFeatureYears("-10","0")).toEqual({valid_from:-10,valid_to:0});expect(validFeatureYears("","")).toEqual({valid_from:null,valid_to:null});expect(validFeatureYears("10","5")).toBeNull();expect(validFeatureYears("abc","5")).toBeNull();});
});
