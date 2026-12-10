import {inflateSync} from "node:zlib";
/** Bounded non-interlaced 8-bit PNG reader for model-generated masks.
 * Unsupported encodings are rejected inside the charged() refund path.
 * No browser decoder, third-party image dependency or unbounded inflate. */
export function decodeAtlasMaskPng(bytes:Uint8Array,nativeArtwork=false){
 const maxBytes=(nativeArtwork?18:8)*1024*1024,maxPixels=nativeArtwork?8388608:4194304;
 const input=Buffer.from(bytes),signature=Buffer.from([137,80,78,71,13,10,26,10]);
 if(input.length<33||input.length>maxBytes||!input.subarray(0,8).equals(signature))throw Error("GPT Image did not return a supported PNG silhouette.");
 let width=0,height=0,type=-1,channels=0,palette:Buffer|undefined,transparency:Buffer|undefined,ended=false;
 const chunks:Buffer[]=[];
 for(let at=8;at+12<=input.length;){
  const n=input.readUInt32BE(at),tag=input.toString("ascii",at+4,at+8),end=at+12+n;
  if(end>input.length)throw Error("Incomplete PNG silhouette.");
  const data=input.subarray(at+8,at+8+n);at=end;
  if(tag==="IHDR"){
   if(width||n!==13)throw Error("Invalid PNG header.");
   width=data.readUInt32BE(0);height=data.readUInt32BE(4);type=data[9];
   channels=({0:1,2:3,3:1,4:2,6:4} as Record<number,number>)[type]??0;
   if(width<64||height<32||width>4096||height>4096||width*height>maxPixels||data[8]!==8||!channels||data[10]||data[11]||data[12])throw Error("Unsupported PNG dimensions or encoding. Use a standard non-interlaced 8-bit image.");
  }else if(tag==="PLTE"){if(n<3||n>768||n%3)throw Error("Invalid PNG palette.");palette=data;}
  else if(tag==="tRNS")transparency=data;
  else if(tag==="IDAT")chunks.push(data);
  else if(tag==="IEND"){ended=true;break;}
 }
 if(!width||!channels||!chunks.length||!ended||type===3&&!palette)throw Error("Incomplete PNG silhouette.");
 const stride=width*channels,expected=height*(stride+1),packed=inflateSync(Buffer.concat(chunks),{maxOutputLength:expected});
 if(packed.length!==expected)throw Error("Invalid PNG scanline length.");
 let prev=new Uint8Array(stride),row=new Uint8Array(stride);
 const rgba=new Uint8ClampedArray(width*height*4);
 const paeth=(a:number,b:number,c:number)=>{const p=a+b-c,da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c);return da<=db&&da<=dc?a:db<=dc?b:c;};
 for(let y=0;y<height;y++){
  const filter=packed[y*(stride+1)];
  if(filter>4)throw Error("Invalid PNG scanline filter.");
  for(let i=0;i<stride;i++){
   const a=i>=channels?row[i-channels]:0,b=prev[i],c=i>=channels?prev[i-channels]:0;
   row[i]=(packed[y*(stride+1)+1+i]+(filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c)))&255;
  }
  for(let x=0;x<width;x++){
   const j=x*channels,i=(y*width+x)*4;
   if(type===6)rgba.set(row.subarray(j,j+4),i);
   else if(type===4)rgba.set([row[j],row[j],row[j],row[j+1]],i);
   else if(type===3){
    const k=row[j],p=k*3;if(p+2>=palette!.length)throw Error("Invalid PNG palette index.");
    rgba.set([palette![p],palette![p+1],palette![p+2],transparency?.[k]??255],i);
   }else if(type===0){
    const g=row[j],a=transparency?.length===2&&transparency.readUInt16BE(0)===g?0:255;rgba.set([g,g,g,a],i);
   }else{
    const r=row[j],g=row[j+1],b=row[j+2],a=transparency?.length===6&&transparency.readUInt16BE(0)===r&&transparency.readUInt16BE(2)===g&&transparency.readUInt16BE(4)===b?0:255;
    rgba.set([r,g,b,a],i);
   }
  }
  const temp=prev;prev=row;row=temp;
 }
 return {width,height,rgba};
}
