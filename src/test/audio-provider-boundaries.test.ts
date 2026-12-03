import {describe,it,expect,vi} from "vitest";
import {executePreparedMusic} from "../lib/ek/ai/music-provider.server";
import {executePreparedSound} from "../lib/ek/ai/sound-provider.server";
import {musicBase64Groups} from "../lib/ek/music-stream";
import {effectPayload} from "../lib/ek/sound-forge";
const event=(data:string)=>"data: "+JSON.stringify({choices:[{delta:{audio:{data}}}]})+"\n\n";
describe("paid audio provider boundaries",()=>{
 it("handles documented split streams and independently padded fragments",async()=>{
  const source=Buffer.from([73,68,51,0,1,2,3]);
  const base=source.toString("base64");
  for(const fragments of [[base.slice(0,3),base.slice(3)],[source.subarray(0,4).toString("base64"),source.subarray(4).toString("base64")]]){
   const send=vi.fn(async()=>new Response(fragments.map(event).join("")+"data: [DONE]\n\n"));
   expect(await executePreparedMusic({prompt:"Original instrumental"},"test",send as typeof fetch)).toEqual({ok:true,audio:base,mime:"audio/mpeg"});
   expect(send).toHaveBeenCalledTimes(1);
  }
 });
 it("rejects malformed streams and missing completion",async()=>{
  expect(()=>musicBase64Groups(["A"])).toThrow();
  const send=vi.fn(async()=>new Response(event("SUQzAA==")));
  expect((await executePreparedMusic({prompt:"Music"},"test",send as typeof fetch)).ok).toBe(false);
  expect(send).toHaveBeenCalledTimes(1);
 });
 it("sound provider validates MIME and MP3 and never retries",async()=>{
  const payload=effectPayload({kind:"effect",prompt:"Bell",duration:5,loop:false,influence:0.3});
  const send=vi.fn(async()=>new Response(new Uint8Array([73,68,51,0]),{headers:{"Content-Type":"audio/mpeg"}}));
  expect(await executePreparedSound(payload,"test",send as typeof fetch)).toEqual({ok:true,audio:"SUQzAA==",mime:"audio/mpeg"});
  expect(send).toHaveBeenCalledTimes(1);
  const bad=vi.fn(async()=>new Response("bad",{headers:{"Content-Type":"audio/mpeg"}}));
  expect((await executePreparedSound(payload,"test",bad as typeof fetch)).ok).toBe(false);
 });
});
