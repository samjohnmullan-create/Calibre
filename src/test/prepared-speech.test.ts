import {describe,it,expect,vi} from "vitest";
import {prepareSpeech,executePreparedSpeech} from "../lib/ek/ai/speech.server";
import {DEFAULT_VOICE} from "../lib/ek/character-voice";
describe("prepared speech provider boundary",()=>{
 it("validates voice and text before preparing a paid request",async()=>{
  expect((await prepareSpeech(DEFAULT_VOICE,"Hello",async()=>false)).ok).toBe(false);
  expect((await prepareSpeech(DEFAULT_VOICE,"x".repeat(301),async()=>true)).ok).toBe(false);
  const result=await prepareSpeech(DEFAULT_VOICE,"Hello",async()=>true);
  expect(result).toEqual({ok:true,payload:{model:DEFAULT_VOICE.model,voice:DEFAULT_VOICE.voice,input:"Hello",response_format:"mp3"}});
 });
 it("executes one provider request and returns bounded MP3",async()=>{
  const prepared=await prepareSpeech(DEFAULT_VOICE,"Hello",async()=>true);if(!prepared.ok)throw new Error("preparation failed");
  const send=vi.fn(async()=>new Response(new Uint8Array([73,68,51,0]),{headers:{"content-type":"audio/mpeg"}}));
  expect(await executePreparedSpeech(prepared.payload,"test-key",send as typeof fetch)).toEqual({ok:true,audio:"SUQzAA==",mime:"audio/mpeg"});
  expect(send).toHaveBeenCalledTimes(1);
 });
 it("never retries a failed or malformed provider response",async()=>{
  const prepared=await prepareSpeech(DEFAULT_VOICE,"Hello",async()=>true);if(!prepared.ok)throw new Error("preparation failed");
  const send=vi.fn(async()=>new Response("failure",{status:503}));
  expect((await executePreparedSpeech(prepared.payload,"test-key",send as typeof fetch)).ok).toBe(false);
  expect(send).toHaveBeenCalledTimes(1);
  const invalid=vi.fn(async()=>new Response("not an mp3",{headers:{"content-type":"audio/mpeg"}}));
  expect((await executePreparedSpeech(prepared.payload,"test-key",invalid as typeof fetch)).ok).toBe(false);
  const oversized=vi.fn(async()=>new Response(new Uint8Array(1500001),{headers:{"content-type":"audio/mpeg"}}));
  expect((await executePreparedSpeech(prepared.payload,"test-key",oversized as typeof fetch)).ok).toBe(false);
 });
});
