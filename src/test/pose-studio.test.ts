// @vitest-environment node
import {describe,it,expect} from "vitest";
import {posePlanSchema,emptyPose,hasPosePlan,posePresets,poseDirection,poseNeedsNewComposition,readSavedPoses} from "@/lib/ek/pose-studio";
describe("pose studio",()=>{
 it("preserves legacy behavior when unset and validates all presets",()=>{expect(hasPosePlan(emptyPose())).toBe(false);expect(poseDirection(emptyPose())).toBe("");for(const p of posePresets)expect(posePlanSchema.safeParse(p.plan).success).toBe(true);});
 it("compiles distinct subject-side hands and full-body composition",()=>{const p=posePlanSchema.parse({framing:"full body",leftHand:"on hip",rightHand:"holding a specified object",camera:"low angle",notes:"A lantern"});const text=poseDirection(p);expect(text).toContain("Subject's left hand: on hip");expect(text).toContain("Subject's right hand: holding a specified object");expect(text).toContain("A lantern");expect(text).toContain("Do not crop the head or feet");expect(text).toContain("Preserve canonical identity");expect(poseNeedsNewComposition(p)).toBe(true);});
 it("rejects unknown options and oversized notes",()=>{expect(posePlanSchema.safeParse({camera:"unknown"}).success).toBe(false);expect(posePlanSchema.safeParse({notes:"x".repeat(601)}).success).toBe(false);});
 it("filters broken or duplicate saved presets",()=>{const p=posePresets[0];expect(readSavedPoses([p,{...p,name:p.name.toLowerCase()},{name:"Bad",plan:{body:"bad"}},{name:"Empty",plan:emptyPose()}])).toEqual([p]);});
});
