import {z} from "zod";
import {MAX_LAYER_BYTES} from "./scene-audio-mix";
export const MIX_ROLES=["ambience","effects","music"] as const;
const track=z.object({role:z.enum(MIX_ROLES),filename:z.string().min(1).max(255).nullable(),volume:z.number().min(0).max(1),startSeconds:z.number().min(0).max(600),loop:z.boolean()}).strict();
export const mixProjectSchema=z.object({version:z.literal(1),projectId:z.string().uuid(),duration:z.number().int().min(1).max(600),voiceVolume:z.number().min(0).max(1),tracks:z.array(track).length(3).refine(t=>new Set(t.map(r=>r.role)).size===3,"Each layer must be unique")}).strict();
export type MixProject=z.infer<typeof mixProjectSchema>;
export function parseMixProject(raw:string,projectId:string){if(raw.length>20000)throw new Error("Invalid mix project size.");const p=mixProjectSchema.parse(JSON.parse(raw));if(p.projectId!==projectId)throw new Error("This mix project belongs to another world.");return p;}
export function validateRelink(file:{name:string;size:number},expected:string|null){if(file.size<4||file.size>MAX_LAYER_BYTES)throw new Error("Audio file exceeds the layer limit or is empty.");if(expected&&file.name!==expected)throw new Error("Choose the recorded source file: "+expected);}
