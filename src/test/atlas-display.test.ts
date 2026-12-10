import {describe,it,expect} from "vitest";
import {orderedDisplayLayers,layerMove,sharedLayerPreset,validFeatureYears,personalLayerVisible,updatePersonalLayerSelection,parsePersonalLayerSelection,groupVisibilityItems,displayLayerGroup,ATLAS_UNLAYERED_OVERLAY} from "@/lib/ek/atlas-display";
const rows=[{id:"a",name:"Roads",category:"infrastructure",visible:true,locked:false,sort:3},{id:"b",name:"Forest",category:"natural",visible:true,locked:false,sort:1},{id:"c",name:"Notes",category:"custom",visible:true,locked:true,sort:2}];
describe("Atlas display controls",()=>{
 it("keeps shared ordering deterministic when filtered and moves by actual layer identity",()=>{expect(orderedDisplayLayers(rows,"road").map(x=>x.id)).toEqual(["a"]);expect(layerMove(rows,"a",-1)).toEqual([{id:"b",sort:0},{id:"a",sort:1}]);expect(layerMove(rows,"b",-1)).toEqual([]);});
 it("changes only visibility differences and preserves custom layers",()=>{expect(sharedLayerPreset(rows,["natural"])).toEqual([{id:"a",visible:false}]);expect(sharedLayerPreset(rows,null)).toEqual([]);});
 it("validates whole years and rejects reversed ranges before save",()=>{expect(validFeatureYears("-10","0")).toEqual({valid_from:-10,valid_to:0});expect(validFeatureYears("","")).toEqual({valid_from:null,valid_to:null});expect(validFeatureYears("10","5")).toBeNull();expect(validFeatureYears("abc","5")).toBeNull();});
});

it("personal visibility never overrides shared-hidden layers or active fog",()=>{
 const fog={id:"fog",category:"fog",visible:true},sharedHidden={id:"x",category:"natural",visible:false};
 const hidden=new Set(["a","fog",ATLAS_UNLAYERED_OVERLAY]);
 expect(personalLayerVisible(rows[0],hidden)).toBe(false);
 expect(personalLayerVisible(rows[1],hidden)).toBe(true);
 expect(personalLayerVisible(fog,hidden)).toBe(true);
 expect(personalLayerVisible(sharedHidden,new Set())).toBe(false);
 expect(personalLayerVisible(undefined,hidden)).toBe(false);
});
it("changing personal groups preserves other selections, and invalid stored data is ignored",()=>{
 expect(updatePersonalLayerSelection(["a","other"],["a","b"],["a"])).toEqual(["other","b"]);
 expect(updatePersonalLayerSelection(["other","b"],["a","b"],["a","b"])).toEqual(["other"]);
 expect(parsePersonalLayerSelection(["a","a",null,1,"","x".repeat(129),"b"])).toEqual(["a","b"]);
 expect(parsePersonalLayerSelection({a:true})).toEqual([]);
 const items=rows.map(r=>({id:r.id,label:r.name,group:displayLayerGroup(r.category)}));
 expect(groupVisibilityItems(items,"geography").flatMap(g=>g.items.map(i=>i.id))).toEqual(["b"]);
 expect(groupVisibilityItems(items,"roads")[0]?.items[0]?.id).toBe("a");
});
