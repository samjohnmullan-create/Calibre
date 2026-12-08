import {describe,it,expect} from "vitest";
import {placeAtlasAreaLabels} from "@/lib/ek/atlas-area-labels";
import {pointInPolygon,type Pt} from "@/lib/ek/geometry";
const rect=(a:number,b:number,c:number,d:number):Pt[]=>[[a,b],[c,b],[c,d],[a,d]];
describe("Atlas area label fitting",()=>{
 it("prioritises a named area over an overlapping draft label on a phone",()=>{
  // A shallow shared area can fit one label, but not both.
  const geometry=rect(.2,.2,.45,.34),labels=placeAtlasAreaLabels([{id:"draft",name:"Region 01",geometry,proposal:true,selected:false},{id:"named",name:"Coed Du",geometry,proposal:false,selected:false}],375,188);
  expect(labels.has("named")).toBe(true);expect(labels.has("draft")).toBe(false);
 });
 it("shows small region labels as the author zooms, and always keeps the selected label",()=>{
  const geometry=rect(.2,.2,.26,.3),draft={id:"draft",name:"Region 04",geometry,proposal:true,selected:false};
  expect(placeAtlasAreaLabels([draft],375,188).size).toBe(0);
  expect(placeAtlasAreaLabels([draft],2000,1000).has("draft")).toBe(true);
  expect(placeAtlasAreaLabels([{...draft,selected:true}],375,188).has("draft")).toBe(true);
 });
 it("uses an interior anchor in a concave region",()=>{
  const geometry:Pt[]=[[.1,.1],[.9,.1],[.9,.9],[.7,.9],[.7,.3],[.3,.3],[.3,.9],[.1,.9]];
  const label=placeAtlasAreaLabels([{id:"a",name:"Forest",geometry,proposal:false,selected:false}],800,400).get("a");
  expect(label).toBeDefined();expect(pointInPolygon(label!.point,geometry)).toBe(true);
 });
});
