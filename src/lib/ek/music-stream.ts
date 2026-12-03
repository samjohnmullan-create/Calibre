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
   if(!/^[A-Za-z0-9+/]+={0,2}$/.test(fragment))throw new Error("Invalid audio stream.");
   parts.push(fragment);
  }
 }
 return false;
}

// OpenRouter documents concatenation of base64 fragments before decoding. Some
// upstream encoders may emit independently padded pieces; decode only complete
// padded groups, and reject malformed or noncanonical streams instead of silently truncating.
export function musicBase64Groups(parts:readonly string[],limit=MAX_MUSIC_BASE64){
 const groups:string[]=[];let pending="",total=0;
 for(const part of parts){
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(part))throw new Error("Invalid audio stream.");
  total+=part.length;if(total>limit)throw new Error("Music output exceeds the preview size limit.");
  pending+=part;
  if(part.endsWith("=")){
   if(pending.length%4!==0)throw new Error("Invalid padded audio stream.");
   groups.push(pending);pending="";
  }
 }
 if(pending){if(pending.length%4===1)throw new Error("Incomplete audio stream.");groups.push(pending);}
 if(!groups.length)throw new Error("Empty audio stream.");
 return groups;
}
