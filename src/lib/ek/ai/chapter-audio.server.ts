import {createHash} from "node:crypto";
import {splitSpeech,type VoiceProfile} from "@/lib/ek/character-voice";
import {MAX_CHAPTER_AUDIO_CHARS,MAX_CHAPTER_AUDIO_PARTS,type BackgroundScenePart} from "@/lib/ek/background-scene";
export function chapterAudioManifest(text:string,profile:VoiceProfile,speaker:BackgroundScenePart["speaker"]){
 const source=text.trim();
 if(!source||source.length>MAX_CHAPTER_AUDIO_CHARS)throw new Error("Chapter must contain 1–15,000 characters. Use shorter chapters or scene selections for longer manuscripts.");
 const parts=splitSpeech(source,profile,MAX_CHAPTER_AUDIO_CHARS);
 if(!parts.length||parts.length>MAX_CHAPTER_AUDIO_PARTS)throw new Error("This chapter exceeds 60 audio clips. Use shorter chapter sections.");
 const snapshot=createHash("sha256").update(JSON.stringify([source,profile,speaker,parts])).digest("hex");
 return {parts,snapshot};
}
