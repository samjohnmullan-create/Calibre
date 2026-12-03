import {describe,it,expect} from "vitest";
import {worldAudioFolder,worldAudioName,worldAudioPath,parseWorldAudioName} from "../lib/ek/world-audio";
const user="00000000-0000-4000-8000-000000000001",project="00000000-0000-4000-8000-000000000002";
describe("world audio library",()=>{
 it("scopes files to account and world and supports MP3 and WAV",()=>{const folder=worldAudioFolder(user,project),name=worldAudioName("music","Moon festival",user,"audio/mpeg");expect(parseWorldAudioName(name)).toEqual({role:"music",title:"moon festival",mime:"audio/mpeg"});expect(worldAudioPath(folder,name)).toBe(folder+"/"+name);expect(parseWorldAudioName(worldAudioName("mix","Final mix",user,"audio/wav"))?.mime).toBe("audio/wav");});
 it("rejects path traversal and unsupported formats",()=>{expect(()=>worldAudioFolder(user,"../")).toThrow();expect(()=>worldAudioPath(worldAudioFolder(user,project),"../sample.mp3")).toThrow();expect(()=>worldAudioName("music","test",user,"text/html")).toThrow();});
});
