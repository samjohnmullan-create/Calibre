/** Portable ordered chapter package. ZIP store mode avoids extra compression work and
 * preserves the original MP3/WAV bytes. No third-party decoder or upload. */
export const BOOK_MAX_BYTES=128*1024*1024;
export const BOOK_MAX_FILES=40;
export type BookChapter={id:string;title:string};
export type BookRecording={chapterId:string;name:string;bytes:Uint8Array};
const encoder=new TextEncoder();
const clean=(s:string)=>s.normalize("NFKD").replace(/[^a-zA-Z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,70)||"chapter";
export function chapterFileName(chapter:BookChapter,index:number,original:string){const ext=original.toLowerCase().endsWith(".wav")?".wav":original.toLowerCase().endsWith(".mp3")?".mp3":null;if(!ext)throw new Error("Use an MP3 or WAV recording.");return String(index+1).padStart(3,"0")+"-"+clean(chapter.title)+ext;}
const crcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(bytes:Uint8Array){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]!^(c>>>8);return (c^0xffffffff)>>>0;}
function header(n:number){const bytes=new Uint8Array(n);return {bytes,v:new DataView(bytes.buffer)};}
export function audiobookPackage(title:string,chapters:readonly BookChapter[],recordings:readonly BookRecording[]){
 if(!chapters.length||chapters.length>BOOK_MAX_FILES||new Set(chapters.map(c=>c.id)).size!==chapters.length||recordings.length!==chapters.length||new Set(recordings.map(r=>r.chapterId)).size!==recordings.length)throw new Error("Choose one recording for every chapter in this export (maximum 40).");
 let total=0;const files=chapters.map((c,i)=>{const r=recordings.find(r=>r.chapterId===c.id);if(!r||r.bytes.length<4)throw new Error("Missing chapter recording: "+c.title);total+=r.bytes.byteLength;if(total>BOOK_MAX_BYTES)throw new Error("Book package exceeds 128 MB. Export a smaller chapter range.");const ext=r.name.toLowerCase();const b=r.bytes;if(ext.endsWith(".wav")&&!(b.length>=12&&String.fromCharCode(...b.slice(0,4))==="RIFF"&&String.fromCharCode(...b.slice(8,12))==="WAVE"))throw new Error("Invalid WAV: "+c.title);if(ext.endsWith(".mp3")&&!(String.fromCharCode(...b.slice(0,3))==="ID3"||(b[0]===255&&(b[1]!&224)===224)))throw new Error("Invalid MP3: "+c.title);return {name:chapterFileName(c,i,r.name),bytes:r.bytes};});
 const manifest=encoder.encode(JSON.stringify({version:1,title,chapters:chapters.map((c,i)=>({id:c.id,title:c.title,file:files[i]!.name}))},null,2));
 const playlist=encoder.encode("#EXTM3U\n"+files.map(f=>f.name).join("\n")+"\n");
 const all=[...files,{name:"chapters.json",bytes:manifest},{name:"audiobook.m3u",bytes:playlist}];
 const chunks:Uint8Array[]=[],central:Uint8Array[]=[];let offset=0,centralSize=0;
 for(const file of all){const name=encoder.encode(file.name),crc=crc32(file.bytes),size=file.bytes.length;
  const h=header(30);h.v.setUint32(0,0x04034b50,true);h.v.setUint16(4,20,true);h.v.setUint32(14,crc,true);h.v.setUint32(18,size,true);h.v.setUint32(22,size,true);h.v.setUint16(26,name.length,true);
  chunks.push(h.bytes,name,file.bytes);
  const c=header(46);c.v.setUint32(0,0x02014b50,true);c.v.setUint16(4,20,true);c.v.setUint16(6,20,true);c.v.setUint32(16,crc,true);c.v.setUint32(20,size,true);c.v.setUint32(24,size,true);c.v.setUint16(28,name.length,true);c.v.setUint32(42,offset,true);central.push(c.bytes,name);centralSize+=46+name.length;offset+=30+name.length+size;
 }
 const end=header(22);end.v.setUint32(0,0x06054b50,true);end.v.setUint16(8,all.length,true);end.v.setUint16(10,all.length,true);end.v.setUint32(12,centralSize,true);end.v.setUint32(16,offset,true);
 return [...chunks,...central,end.bytes];
}
