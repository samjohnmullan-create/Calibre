// @vitest-environment node
import {describe,it,expect} from "vitest";
import {detachGalleryPaths,galleryLinkedPaths} from "@/lib/ek/gallery-cleanup";
describe("gallery cleanup",()=>{
 const props=[{key:"_identity_face",value:"a"},{key:"_identity_body",value:"b"},{key:"Figure image",value:"a"},{key:"Age",value:"38"},{key:"_identity_marks",value:"a"},{key:"Clothing image",value:"c"}];
 it("detects all linked files",()=>expect([...galleryLinkedPaths("d",props)].sort()).toEqual(["a","b","c","d"]));
 it("removes linked paths and cover while preserving lore",()=>expect(detachGalleryPaths("a",props,["a","b"])).toEqual({cover:null,properties:props.filter(p=>!["_identity_face","_identity_body","Figure image"].includes(p.key))}));
 it("clears all artwork without deleting notes",()=>expect(detachGalleryPaths("d",props,["a","b","c","d"])).toEqual({cover:null,properties:[props[3],props[4]]}));
 it("leaves links intact for unrelated gallery images",()=>expect(detachGalleryPaths("d",props,["unlinked"])).toEqual({cover:"d",properties:props}));
});
