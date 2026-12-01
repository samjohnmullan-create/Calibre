import {z} from "zod";
export const POSE_FIELDS=[
 {key:"framing",label:"Framing",values:["automatic","headshot","head and shoulders","chest up","waist up","full body"]},
 {key:"body",label:"Body position",values:["automatic","standing relaxed","standing at attention","weight shifted to one leg","seated upright","seated relaxed","kneeling","crouching","walking","running","reaching","leaning against a surface","reclining"]},
 {key:"orientation",label:"Body direction",values:["automatic","front facing","three-quarter left","three-quarter right","left profile","right profile","rear facing"]},
 {key:"head",label:"Head position",values:["automatic","facing forward","three-quarter view","left profile","right profile","looking over left shoulder","looking over right shoulder","chin raised","head lowered","slight head tilt"]},
 {key:"expression",label:"Expression",values:["automatic","neutral","subtle smile","joyful","confident","determined","stern","angry","sad","thoughtful","surprised","fearful","disgusted","suspicious","weary","mysterious"]},
 {key:"gaze",label:"Gaze",values:["automatic","toward camera","past camera","left","right","upward","downward","eyes closed"]},
 {key:"leftHand",label:"Subject's left hand",values:["automatic","relaxed","open palm","closed fist","on hip","in pocket","holding a specified object","resting on lap","reaching outward","behind back"]},
 {key:"rightHand",label:"Subject's right hand",values:["automatic","relaxed","open palm","closed fist","on hip","in pocket","holding a specified object","resting on lap","reaching outward","behind back"]},
 {key:"camera",label:"Camera angle",values:["automatic","eye level","low angle","high angle","ground level","overhead"]},
 {key:"motion",label:"Movement",values:["automatic","still","natural walking stride","mid-stride action","turning","wind-swept motion","dynamic movement"]},
] as const;
export const posePlanSchema=z.object({
 framing:z.enum(POSE_FIELDS[0].values).default("automatic"),
 body:z.enum(POSE_FIELDS[1].values).default("automatic"),
 orientation:z.enum(POSE_FIELDS[2].values).default("automatic"),
 head:z.enum(POSE_FIELDS[3].values).default("automatic"),
 expression:z.enum(POSE_FIELDS[4].values).default("automatic"),
 gaze:z.enum(POSE_FIELDS[5].values).default("automatic"),
 leftHand:z.enum(POSE_FIELDS[6].values).default("automatic"),
 rightHand:z.enum(POSE_FIELDS[7].values).default("automatic"),
 camera:z.enum(POSE_FIELDS[8].values).default("automatic"),
 motion:z.enum(POSE_FIELDS[9].values).default("automatic"),
 notes:z.string().trim().max(600).default(""),
}).strict();
export type PosePlan=z.infer<typeof posePlanSchema>;
export const emptyPose=():PosePlan=>posePlanSchema.parse({});
export function hasPosePlan(plan:PosePlan){return POSE_FIELDS.some(f=>plan[f.key]!=="automatic")||!!plan.notes.trim();}
export const posePresets:{name:string;plan:PosePlan}[]=[
 {name:"Neutral full-body reference",plan:posePlanSchema.parse({framing:"full body",body:"standing relaxed",orientation:"front facing",head:"facing forward",expression:"neutral",gaze:"toward camera",leftHand:"relaxed",rightHand:"relaxed",camera:"eye level",motion:"still"})},
 {name:"Profile study",plan:posePlanSchema.parse({framing:"full body",body:"standing at attention",orientation:"left profile",head:"left profile",expression:"neutral",camera:"eye level",motion:"still"})},
 {name:"Rear reference",plan:posePlanSchema.parse({framing:"full body",body:"standing relaxed",orientation:"rear facing",head:"automatic",gaze:"automatic",camera:"eye level",motion:"still",notes:"Back of head visible, face turned away from the viewer."})},
 {name:"Heroic stance",plan:posePlanSchema.parse({framing:"full body",body:"weight shifted to one leg",orientation:"three-quarter right",expression:"determined",camera:"low angle",leftHand:"on hip",rightHand:"relaxed"})},
 {name:"Seated conversation",plan:posePlanSchema.parse({framing:"waist up",body:"seated relaxed",orientation:"three-quarter left",expression:"subtle smile",gaze:"past camera",camera:"eye level"})},
 {name:"On the move",plan:posePlanSchema.parse({framing:"full body",body:"walking",orientation:"three-quarter right",motion:"natural walking stride",camera:"eye level",expression:"determined"})},
 {name:"Intense close-up",plan:posePlanSchema.parse({framing:"headshot",head:"facing forward",expression:"stern",gaze:"toward camera",camera:"eye level"})},
];
export function poseDirection(plan:PosePlan):string{
 if(!hasPosePlan(plan))return "";
 const fields=POSE_FIELDS.filter(f=>plan[f.key]!=="automatic").map(f=>f.label+": "+plan[f.key]);
 return ["POSE & EXPRESSION · CURRENT COMPOSITION",...fields,plan.notes?"Creator pose details: "+plan.notes:"",plan.framing==="full body"?"Show the entire subject including species-appropriate extremities and feet, with sufficient margins. Do not crop the head or feet.":"", "The explicit pose and camera choices replace conflicting pose, gaze, framing, hand positions and expression in prior image references. Preserve canonical identity, age, body plan, locked visual traits and clothing. Interpret left and right from the subject's perspective; adapt poses to existing anatomy without inventing limbs. Do not invent objects when none are specified. Render one subject, no labels, grids or pose collage."].filter(Boolean).join("\n");
}
export function poseNeedsNewComposition(plan:PosePlan):boolean{return plan.framing==="full body"||plan.body!=="automatic"||plan.orientation!=="automatic"||plan.camera!=="automatic"||plan.motion!=="automatic";}
export type SavedPose={name:string;plan:PosePlan};
export function readSavedPoses(value:unknown):SavedPose[]{
 if(!Array.isArray(value))return [];
 const names=new Set<string>();return value.flatMap(v=>{if(!v||typeof v.name!=="string"||!v.name.trim()||v.name.length>60||names.has(v.name.trim().toLowerCase()))return [];const parsed=posePlanSchema.safeParse(v.plan);if(!parsed.success||!hasPosePlan(parsed.data))return [];names.add(v.name.trim().toLowerCase());return [{name:v.name.trim(),plan:parsed.data}];}).slice(0,30);
}
