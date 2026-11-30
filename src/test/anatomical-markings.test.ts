import {describe,it,expect} from "vitest";
import {emptyMarking,upsertMarking,readMarkings,toggleMarkingLock,deleteMarking,markingsForPrompt} from "@/lib/ek/anatomical-markings";
import {visualLoreContext} from "@/lib/ek/visual-lore";
import {compileModelPrompt} from "@/lib/ek/ai/model-prompt";
import {detachGalleryPaths,galleryLinkedPaths} from "@/lib/ek/gallery-cleanup";
const mark={...emptyMarking("scar-1"),location:"Below left eye",shape:"Crescent",dimensions:"3 cm",orientation:"Diagonal toward ear",colour:"Silver",texture:"Healed",referencePath:"private/world/scar.png"};
describe("Anatomical markings",()=>{
 it("records multiple separate precise markings and updates individual records",()=>{
 const a=upsertMarking([],mark);const b=upsertMarking(a,{...emptyMarking("mark-2"),type:"Tattoo",side:"Right",region:"Hand"});
 expect(readMarkings(b)).toHaveLength(2);expect(readMarkings(upsertMarking(b,{...mark,colour:"White"}))[0].colour).toBe("White");
 });
 it("requires unlocking before editing or deleting",()=>{
 const p=toggleMarkingLock(upsertMarking([],mark),mark.id);
 expect(()=>upsertMarking(p,{...mark,colour:"Red"})).toThrow("Unlock");expect(()=>deleteMarking(p,mark.id)).toThrow("Unlock");
 expect(readMarkings(deleteMarking(toggleMarkingLock(p,mark.id),mark.id))).toEqual([]);
 });
 it("sends exact placement and locked traits without private file paths",()=>{
 const p=toggleMarkingLock(upsertMarking([],mark),mark.id);
 expect(markingsForPrompt(p)[0]).not.toHaveProperty("referencePath");
 const prompt=visualLoreContext({name:"A",type:"character",properties:p});
 expect(prompt).toContain("Below left eye");expect(prompt).toContain("3 cm");expect(prompt).not.toContain(mark.referencePath);
 expect(compileModelPrompt(prompt,"tencent/hy-image-v3.5-preview")).toContain("LOCKED ANATOMICAL MARKINGS");
 });
 it("detaches deleted images without deleting or unlocking the marking",()=>{
 const p=toggleMarkingLock(upsertMarking([],mark),mark.id);
 expect(galleryLinkedPaths(null,p).has(mark.referencePath)).toBe(true);
 const next=detachGalleryPaths(null,p,[mark.referencePath]);expect(readMarkings(next.properties)[0]).toMatchObject({locked:true,referencePath:"",location:mark.location});
 });
});
