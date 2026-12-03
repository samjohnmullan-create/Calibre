import {parseSpeechCatalog,STATIC_VOICE_CATALOG,type SpeechCatalogItem,type VoiceProfile} from "@/lib/ek/character-voice";
let cache:{until:number;items:SpeechCatalogItem[]}|undefined;
export async function speechCatalog(){
 if(cache&&cache.until>Date.now())return cache.items;
 const r=await fetch("https://openrouter.ai/api/v1/models?output_modalities=speech",{signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new Error("Speech catalog unavailable");
 const items=[...STATIC_VOICE_CATALOG,...parseSpeechCatalog(await r.json())];
 cache={items,until:Date.now()+300000};return items;
}
export async function validateCatalogVoice(profile:VoiceProfile){
 const known=STATIC_VOICE_CATALOG.find(m=>m.id===profile.model);
 const item=known??(await speechCatalog()).find(m=>m.id===profile.model);
 return Boolean(item?.voices.includes(profile.voice));
}
