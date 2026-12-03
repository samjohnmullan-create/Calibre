import {z} from "zod";
import {VOICE_MODELS,voiceProfileSchema,type VoiceProfile} from "./character-voice";
export const deliverySchema=z.enum(["saved","neutral","happy","cheerful","excited","confident","sad","frustrated","angry","curious","confused","sarcasm","shameful","jealousy"]);
export type Delivery=z.infer<typeof deliverySchema>;
export function supportedDeliveries(profile:VoiceProfile):Delivery[]{
 const p=voiceProfileSchema.parse(profile);
 if(p.model!=="mistralai/voxtral-mini-tts-2603")return ["saved"];
 const prefix=p.voice.slice(0,p.voice.lastIndexOf("_")+1);
 return ["saved",...VOICE_MODELS[p.model].filter(v=>v.startsWith(prefix)).flatMap(v=>{const parsed=deliverySchema.safeParse(v.slice(prefix.length));return parsed.success?[parsed.data]:[];})];
}
export function directedVoice(profile:VoiceProfile,delivery:Delivery="saved"):VoiceProfile{
 const p=voiceProfileSchema.parse(profile);
 if(delivery==="saved")return p;
 if(!supportedDeliveries(p).includes(delivery))throw new Error("This delivery is unavailable for the selected voice.");
 return voiceProfileSchema.parse({...p,voice:p.voice.slice(0,p.voice.lastIndexOf("_")+1)+delivery});
}
export function deliveryLabel(d:Delivery){return d==="saved"?"Saved voice delivery":d==="sarcasm"?"Sarcastic":d==="jealousy"?"Jealous":d==="shameful"?"Ashamed":d[0]!.toUpperCase()+d.slice(1);}
