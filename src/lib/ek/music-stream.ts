export const MAX_MUSIC_BASE64=3800000;
export function collectMusicEvent(line:string,parts:string[]){
 if(!line.startsWith("data:"))return false;
 const data=line.slice(5).trim();
 if(data==="[DONE]")return true;
 if(!data)return false;
 const event=JSON.parse(data);
 if(event.error||event.choices?.some((c: any)=>c.finish_reason==="error"||c.finish_reason==="content_filter"))throw new Error("Music provider ended with an error.");
 for(const choice of event.choices??[]){
  const fragment=choice.delta?.audio?.data;
  if(typeof fragment==="string"){
   if(!/^[A-Za-z0-9+/=]+$/.test(fragment))throw new Error("Invalid audio stream.");
   parts.push(fragment);
  }
 }
 return false;
}
