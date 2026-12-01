// @vitest-environment node
import {describe,it,expect} from "vitest";
import {visualGuideSchema,guideIdentityLimit,visualGuideDirection,moveJoint,neutralSkeleton,readVisualGuides} from "@/lib/ek/visual-guide";
import {loadVisualGuide} from "@/lib/ek/ai/visual-guide.server";
describe("visual guides",()=>{
 it("reserves one reference slot without reducing Tencent's existing two identity limit unnecessarily",()=>{expect(guideIdentityLimit(4,true,true)).toBe(2);expect(guideIdentityLimit(3,false,true)).toBe(2);expect(guideIdentityLimit(4,false,false)).toBe(4);});
 it("separates identity, body pose and facial expression roles",()=>{const text=visualGuideDirection([{path:"w/a",label:"Face"},{path:"inline",label:"Pose",kind:"pose"},{path:"inline2",label:"Expression",kind:"expression"}]);expect(text).toContain("subject identity only");expect(text).toContain("body pose and geometry only");expect(text).toContain("facial expression and gaze only");expect(text).toContain("NOT the subject");});
 it("validates payload and rejects non-images before generation",()=>{expect(visualGuideSchema.safeParse({kind:"pose",jpeg:"x".repeat(300001)}).success).toBe(false);expect(()=>loadVisualGuide({kind:"pose",jpeg:"AAAA".repeat(20)})).toThrow();});
 it("bounds joint movement and preserves other joints",()=>{const s=neutralSkeleton();const next=moveJoint(s,"left wrist",120,-20);expect(next["left wrist"]).toEqual({x:97,y:3});expect(next.head).toEqual(s.head);expect(s["left wrist"].x).toBe(70);});
 it("filters saved duplicate and invalid guides",()=>{const item={name:"Pose",kind:"pose",jpeg:"AAAA".repeat(10)};expect(readVisualGuides([item,{...item,name:"pose"},{name:"bad",kind:"other",jpeg:"bad"}])).toEqual([item]);});
});
