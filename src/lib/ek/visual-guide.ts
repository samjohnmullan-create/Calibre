import {z} from "zod";
import type {ArtworkSource} from "./artwork-reference";
export const POSE_GUIDE_MAX=300000;
export const visualGuideSchema=z.object({kind:z.enum(["pose","expression"]),jpeg:z.string().min(16).max(POSE_GUIDE_MAX).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).strict();
export type VisualGuide=z.infer<typeof visualGuideSchema>;
export type SavedVisualGuide=VisualGuide&{name:string};
export function readVisualGuides(value:unknown):SavedVisualGuide[]{
 if(!Array.isArray(value))return [];
 const names=new Set<string>();return value.flatMap(v=>{if(!v||typeof v.name!=="string"||!v.name.trim()||v.name.length>60||names.has(v.name.trim().toLowerCase()))return [];const parsed=visualGuideSchema.safeParse({kind:v.kind,jpeg:v.jpeg});if(!parsed.success)return [];names.add(v.name.trim().toLowerCase());return [{...parsed.data,name:v.name.trim()}];}).slice(0,10);
}
export function guideIdentityLimit(maxReferences: number, identityOnly: boolean, guide: boolean, style = false): number {
  const capacity = maxReferences - Number(guide) - Number(style);
  return Math.max(0, Math.min(identityOnly ? 2 : maxReferences, capacity));
}

export function artworkReferenceRole(source: Pick<ArtworkSource, "kind">): string {
  switch (source.kind) {
    case "pose": return "body pose and geometry only";
    case "expression": return "facial expression and gaze only";
    case "style": return "lighting, palette and rendering style only";
    case "species": return "shared species biology only";
    case "parent": return "hereditary facial cues only";
    default: return "subject identity only";
  }
}

export function visualGuideDirection(sources: ArtworkSource[]): string {
  return [
    "SEPARATE VISUAL REFERENCE ROLES",
    ...sources.map((source, index) => `Reference ${index + 1}: ${JSON.stringify(source.label)} (${artworkReferenceRole(source)})`),
    sources.some((source) => source.kind === "pose" || source.kind === "expression")
      ? "The pose or expression guide is NOT the subject. Transfer only its indicated motion, joint positions, weight distribution or facial muscle expression as appropriate. Never transfer its face shape, identity, age, body size, species, clothing, markings, background or artistic style. A joint diagram is spatial guidance, not visible artwork to reproduce. Use canonical subject lore and individual identity images for appearance; adapt the guide to the subject's anatomy without inventing limbs. Explicit current pose controls override conflicting guide details. Preserve clothing and requested framing. Render one subject, not a collage, with no guide lines or joint dots."
      : "",
    sources.some((source) => source.kind === "style")
      ? "Use the style reference only for compatible lighting, palette and surface treatment. Do not copy its identity, age, anatomy, markings, clothing, pose, framing, composition or background. The selected art medium and explicit creator direction take precedence."
      : "",
  ].filter(Boolean).join("\n");
}
export type Joint={x:number;y:number};
export const JOINT_NAMES=["head","neck","left shoulder","right shoulder","left elbow","right elbow","left wrist","right wrist","pelvis","left hip","right hip","left knee","right knee","left ankle","right ankle"] as const;
export type JointName=typeof JOINT_NAMES[number];
export type Skeleton=Record<JointName,Joint>;
export const JOINT_LINKS:[JointName,JointName][]=[["head","neck"],["neck","left shoulder"],["neck","right shoulder"],["left shoulder","left elbow"],["left elbow","left wrist"],["right shoulder","right elbow"],["right elbow","right wrist"],["neck","pelvis"],["pelvis","left hip"],["pelvis","right hip"],["left hip","left knee"],["left knee","left ankle"],["right hip","right knee"],["right knee","right ankle"]];
export function neutralSkeleton():Skeleton{return {"head":{x:50,y:12},"neck":{x:50,y:22},"left shoulder":{x:64,y:25},"right shoulder":{x:36,y:25},"left elbow":{x:69,y:40},"right elbow":{x:31,y:40},"left wrist":{x:70,y:54},"right wrist":{x:30,y:54},"pelvis":{x:50,y:53},"left hip":{x:58,y:57},"right hip":{x:42,y:57},"left knee":{x:60,y:76},"right knee":{x:40,y:76},"left ankle":{x:62,y:94},"right ankle":{x:38,y:94}};}
export function moveJoint(s:Skeleton,key:JointName,x:number,y:number):Skeleton{
 if(!Number.isFinite(x)||!Number.isFinite(y))return s;
 return {...s,[key]:{x:Math.max(3,Math.min(97,x)),y:Math.max(3,Math.min(97,y))}};
}
