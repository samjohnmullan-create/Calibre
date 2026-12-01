import {describe,it,expect} from "vitest";
import {normalizeReferenceSelection,moveReferenceFirst} from "@/lib/ek/artwork-reference";
const sources=[{path:"a",label:"Face"},{path:"b",label:"Body"},{path:"c",label:"Cover"}];
describe("reference selection controls",()=>{it("preserves order while enforcing available slots",()=>{expect(normalizeReferenceSelection(sources,["b","missing","b","a","c"],2)).toEqual(["b","a"]);});it("promotes only an existing selection",()=>{expect(moveReferenceFirst(["a","b","c"],"c")).toEqual(["c","a","b"]);expect(moveReferenceFirst(["a"],"b")).toEqual(["a"]);});});