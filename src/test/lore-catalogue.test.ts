import {describe,it,expect} from "vitest";
import {BUILTIN_TYPES} from "@/lib/ek/lore-types";
import {catalogueTree,classifyLore,matchesCollection,validCollection} from "@/lib/ek/lore-catalogue";
import {writePreparation,emptyPreparation} from "@/lib/ek/natural-forge";
import {writeCulturalMusic,blankCulturalMusic} from "@/lib/ek/cultural-music";
const garment={type:"artefact",properties:[{key:"_wardrobe_asset_kind",value:"garment"}]},artefact={type:"artefact",properties:[]},preparation={type:"artefact",properties:writePreparation([],emptyPreparation(),[])},tradition={type:"lore",properties:writeCulturalMusic([],blankCulturalMusic("tradition"))};
describe("encyclopedia collections",()=>{
 it("classifies every existing type once, retaining original records",()=>{const rows=BUILTIN_TYPES.map(t=>({type:t.key,properties:[]}));expect(catalogueTree(rows).reduce((n,g)=>n+g.count,0)).toBe(rows.length);expect(classifyLore({type:"custom",properties:[]}).group).toBe("reference");expect(classifyLore({type:"idea",properties:[]}).group).toBe("stories");});
 it("separates wardrobe assets and preparations without changing their stored artefact type",()=>{expect(matchesCollection(garment,"world")).toBe(false);expect(matchesCollection(garment,"all")).toBe(true);expect(matchesCollection(garment,"group:assets")).toBe(true);expect(matchesCollection(artefact,"type:preparation")).toBe(false);expect(matchesCollection(preparation,"type:preparation")).toBe(true);expect(matchesCollection(tradition,"group:society")).toBe(true);expect(preparation.type).toBe("artefact");});
 it("validates collection links",()=>{expect(validCollection("group:nature")).toBe("group:nature");expect(validCollection("type:preparation")).toBe("type:preparation");expect(validCollection("group:missing")).toBeUndefined();expect(validCollection("type:../bad")).toBeUndefined();});
});
