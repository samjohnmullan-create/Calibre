import {describe,it,expect} from "vitest";
import {audiobookPackage,chapterFileName} from "@/lib/ek/audiobook-assembly";
const chapters=[{id:"a",title:"Beginning"},{id:"b",title:"Ending"}],bytes=new Uint8Array([73,68,51,0,0,0]);
describe("audiobook package",()=>{
 it("orders by manuscript rather than attachment order and includes playlist",()=>{const chunks=audiobookPackage("Book",chapters,[{chapterId:"b",name:"b.mp3",bytes},{chapterId:"a",name:"a.mp3",bytes}]);const decoded=chunks.map(c=>new TextDecoder().decode(c));expect(decoded.indexOf("001-Beginning.mp3")).toBeLessThan(decoded.indexOf("002-Ending.mp3"));expect(decoded).toContain("#EXTM3U\n001-Beginning.mp3\n002-Ending.mp3\n");expect(new DataView(chunks[0]!.buffer).getUint32(0,true)).toBe(0x04034b50);expect(new DataView(chunks.at(-1)!.buffer).getUint16(10,true)).toBe(4);});
 it("rejects missing chapters, unrecognized audio and unsafe file names",()=>{expect(()=>audiobookPackage("Book",chapters,[{chapterId:"a",name:"a.mp3",bytes}])).toThrow();expect(()=>audiobookPackage("Book",[chapters[0]!],[{chapterId:"a",name:"a.wav",bytes}])).toThrow();expect(chapterFileName({id:"x",title:"../escape"},0,"x.mp3")).toBe("001-escape.mp3");});
});
