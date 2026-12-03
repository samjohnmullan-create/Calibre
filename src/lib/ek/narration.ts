import {z} from "zod";
import {deliverySchema} from "./audio-director";
import {voiceProfileSchema,splitSpeech,type VoiceProfile} from "./character-voice";
export const narrationRequest=z.object({
 projectId:z.string().uuid(),chapterId:z.string().uuid(),
 text:z.string().trim().min(1).max(300),
 delivery:deliverySchema.optional(),
 speaker:z.discriminatedUnion("kind",[
  z.object({kind:z.literal("narrator"),profile:voiceProfileSchema}).strict(),
  z.object({kind:z.literal("character"),entryId:z.string().uuid()}).strict()
 ])
}).strict();
export const MAX_NARRATION_CHARS=2000;
export function narrationSegments(text:string,profile:VoiceProfile){
 return splitSpeech(z.string().trim().min(1).max(MAX_NARRATION_CHARS).parse(text),profile);
}
