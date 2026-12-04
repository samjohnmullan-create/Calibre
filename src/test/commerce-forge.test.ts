import {describe,it,expect} from "vitest";
import {readCurrency,writeCurrency,convertDenominations,tradeOpportunities,recordedTradeRoutes} from "@/lib/ek/commerce-forge";
const profile={name:"Crown coin",baseUnit:"Copper",denominations:[{name:"Copper",multiplier:1},{name:"Silver",multiplier:10},{name:"Gold",multiplier:100}]};
const town={id:"town",name:"Town",type:"settlement",project_id:"world",is_secret:false,properties:[{key:"Imports",value:"Iron, Moonleaf"}]};
const supplier={...town,id:"supplier",name:"Supplier",properties:[{key:"Exports",value:"iron; Moonleaf"}]};
const road={...town,id:"road",name:"Route",type:"road",properties:[]};
const edge=(source_id:string,target_id:string)=>({project_id:"world",source_id,target_id,rel_type:"connects",valid_from:10,valid_to:20});
describe("commerce forge",()=>{
 it("preserves existing lore and converts within one currency",()=>{const p=writeCurrency(town.properties,profile);expect(p).toContainEqual(town.properties[0]);expect(readCurrency(p)).toEqual(profile);expect(convertDenominations(profile,2,"Gold","Silver")).toBe(20);});
 it("rejects invalid base units and duplicates",()=>{expect(()=>writeCurrency([],{...profile,baseUnit:"Missing"})).toThrow();expect(()=>writeCurrency([],{...profile,denominations:[...profile.denominations,{name:"gold",multiplier:2}]})).toThrow();});
 it("matches exact goods rather than resource category aliases",()=>{expect(tradeOpportunities(town,[supplier,{...supplier,id:"ore",properties:[{key:"Exports",value:"Ore"}]}],"world").map(r=>r.goods)).toEqual([["Iron","Moonleaf"]]);});
 it("excludes secret, foreign and future suppliers",()=>{expect(tradeOpportunities(town,[{...supplier,is_secret:true},{...supplier,id:"foreign",project_id:"other"},{...supplier,id:"future",start_year:20}],"world",10)).toEqual([]);});
 it("derives endpoints from Atlas connections and filters dates",()=>{const entries=[town,supplier,road],edges=[edge("road","town"),edge("road","supplier")];expect(recordedTradeRoutes(town,entries,edges,"world",15)[0]?.endpoints.map(e=>e.id)).toEqual(["town","supplier"]);expect(recordedTradeRoutes(town,entries,edges,"world",21)).toEqual([]);});
});
