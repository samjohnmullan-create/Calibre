import {describe,it,expect} from "vitest";
import {emptyMarking,upsertMarking,readMarkings,normalizedPlacement,validPlacement,markingsForPrompt,toggleMarkingLock} from "@/lib/ek/anatomical-markings";
import {detachGalleryPaths,galleryLinkedPaths} from "@/lib/ek/gallery-cleanup";
const path="world/gallery/entry/body.png";
describe("Anatomical body map",()=>{
 it("keeps the same image-relative coordinates at different screen sizes",()=>{
 expect(normalizedPlacement("Front",path,75,120,300,600)).toEqual(normalizedPlacement("Front",path,150,240,600,1200));
 expect(normalizedPlacement("Front",path,75,120,300,600)).toEqual({view:"Front",path,x:0.25,y:0.2});
 });
 it("rejects invalid or non-finite placements and clamps valid clicks",()=>{
 expect(normalizedPlacement("Rear",path,0,0,0,300)).toBeUndefined();
 expect(validPlacement({view:"Rear",path,x:NaN,y:0.5})).toBeUndefined();
 expect(validPlacement({view:"Sideways",path,x:0.5,y:0.5})).toBeUndefined();
 expect(normalizedPlacement("Rear",path,-5,301,200,300)).toMatchObject({x:0,y:1});
 });
 it("stores view and path, never leaks private paths or coordinates into model prompt",()=>{
 const placement=normalizedPlacement("Left profile",path,50,70,100,100)!;
 const p=upsertMarking([],{...emptyMarking("scar"),placement});
 expect(readMarkings(p)[0].placement).toEqual(placement);
 expect(markingsForPrompt(p)[0]).toMatchObject({placementView:"Left profile"});
 expect(JSON.stringify(markingsForPrompt(p))).not.toContain(path);
 expect(markingsForPrompt(p)[0]).not.toHaveProperty("placement");
 });
 it("clears only the map anchor if its image is removed, preserving locked anatomy",()=>{
 const p=toggleMarkingLock(upsertMarking([],{...emptyMarking("scar"),location:"Left cheek",placement:normalizedPlacement("Front",path,50,70,100,100)}),"scar");
 expect(galleryLinkedPaths(null,p).has(path)).toBe(true);
 const after=detachGalleryPaths(null,p,[path]);expect(readMarkings(after.properties)[0]).toMatchObject({locked:true,location:"Left cheek"});expect(readMarkings(after.properties)[0].placement).toBeUndefined();
 });
});
