import {describe,it,expect} from "vitest";
import {readSpecimens,writeSpecimens,specimensAtYear,specimenLocations,type Specimen} from "@/lib/ek/specimen-catalogue";
import {scientificSections,anatomyDiagramPrompt} from "@/lib/ek/species-scientific-plate";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002";
const record:Specimen={id:a,label:"Fossil",condition:"Fossil",year:10,locationId:b,observations:"Three supporting arches",uncertainties:"Incomplete"};
describe("scientific creature and specimen catalogue",()=>{
 it("stores observations separately from species traits",()=>{const p=writeSpecimens([{key:"Covering",value:"Scales"}],[record],[b]);expect(readSpecimens(p)).toEqual([record]);expect(p).toContainEqual({key:"Covering",value:"Scales"});expect(specimensAtYear(p,9)).toEqual([]);expect(specimensAtYear(p,10)).toEqual([record]);});
 it("validates location and distinct records",()=>{expect(()=>writeSpecimens([],[record],[])).toThrow();expect(()=>writeSpecimens([],[record,record],[b])).toThrow();const l={id:b,name:"Forest",project_id:"world",type:"region",properties:[],is_secret:false};expect(specimenLocations([l,{...l,is_secret:true}],"world")).toEqual([l]);});
 it("includes recorded fauna anatomy and preserves species behaviour",()=>{const p=[{key:"Limbs",value:"Six legs"},{key:"Covering",value:"Scales"}];expect(scientificSections(p,false,"fauna").find(s=>s.title==="Recorded creature traits")?.facts.map(f=>f.value)).toContain("Six legs");expect(scientificSections(p,false).some(s=>s.title==="Recorded creature traits")).toBe(false);expect(anatomyDiagramPrompt("Test creature",undefined,p,"external",[],"fauna")).toContain("Six legs");});
});
