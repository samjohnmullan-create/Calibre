import {describe,it,expect} from "vitest";
import {naturalForgeEntries} from "@/lib/ek/natural-forge-workspace";
import {emptyPreparation,writePreparation} from "@/lib/ek/natural-forge";
import {WARDROBE_ASSET_KEY} from "@/lib/ek/smart-wardrobe";
const plant={id:"plant",project_id:"world",name:"Moonleaf",type:"flora",properties:[] as {key:string;value:string}[]};
const relic={...plant,id:"relic",name:"Elixir",type:"artefact"};
describe("natural forge workspace",()=>{
 it("lists only plants in this world",()=>expect(naturalForgeEntries([plant,relic,{...plant,project_id:"other"}],"world","herbalist").map(e=>e.id)).toEqual(["plant"]));
 it("finds non-wardrobe artefacts and saved preparations",()=>{const potion={...relic,properties:writePreparation([],emptyPreparation(),[])};expect(naturalForgeEntries([plant,potion,{...relic,id:"outfit",properties:[{key:WARDROBE_ASSET_KEY,value:"outfit"}]}],"world","alchemist","",true).map(e=>e.id)).toEqual(["relic"]);expect(naturalForgeEntries([plant,potion],"world","alchemist","elixir")).toEqual([potion]);});
});
