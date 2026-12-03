import {describe,it,expect,vi} from "vitest";
import {DEFAULT_MUSIC,DEFAULT_SONG,MUSIC_PRO_MODEL,buildSongPrompt,writeSongPlan,readSongPlan} from "../lib/ek/music-forge";
import {executePreparedMusic} from "../lib/ek/ai/music-provider.server";
describe("Lyria composition preparation",()=>{
 it("keeps lyrics separate from the existing music brief and omits them for instrumental songs",()=>{
  const plan={...DEFAULT_SONG,vocal:"vocals" as const,lyrics:"The moon returns",language:"Common",purpose:"anthem" as const};
  expect(readSongPlan(writeSongPlan([],plan))).toEqual(plan);
  const song=buildSongPrompt(DEFAULT_MUSIC,plan,{name:"Moon kingdom"},[]);
  expect(song).toContain("The moon returns");expect(song).toContain("full-length anthem");expect(song).toContain("Language: Common");
  expect(buildSongPrompt(DEFAULT_MUSIC,{...plan,vocal:"instrumental"},{name:"Moon kingdom"},[])).not.toContain("The moon returns");
 });
 it("allows a full-song model in the isolated provider adapter",async()=>{
  const send=vi.fn(async()=>new Response('data: {"choices":[{"delta":{"audio":{"data":"SUQzAA=="}}}]}\n\ndata: [DONE]\n\n'));
  expect((await executePreparedMusic({prompt:"Original song",model:MUSIC_PRO_MODEL},"test",send as typeof fetch)).ok).toBe(true);
  expect(JSON.parse(String((send.mock.calls as unknown as [string,RequestInit][])[0]?.[1].body)).model).toBe(MUSIC_PRO_MODEL);
 });
});
