import { referenceSheetFacts, type SheetSubject } from "./reference-sheet";
type Panel = { label:string; image:Blob };
async function decode(blob:Blob):Promise<HTMLImageElement>{
  const url=URL.createObjectURL(blob);
  try { const img=new Image();img.src=url;await img.decode();return img; }
  finally { URL.revokeObjectURL(url); }
}
function fit(ctx:CanvasRenderingContext2D,img:HTMLImageElement,x:number,y:number,w:number,h:number){
  const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight);
  const iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;
  ctx.drawImage(img,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
}
function wrap(ctx:CanvasRenderingContext2D,text:string,max:number):string[]{
  const lines:string[]=[];let line="";
  for(const word of text.split(/\s+/)){
    if(line&&ctx.measureText(line+" "+word).width>max){lines.push(line);line="";}
    // Bound unbroken strings too.
    let rest=word;
    while(ctx.measureText(rest).width>max){let n=1;while(n<rest.length&&ctx.measureText(rest.slice(0,n+1)).width<=max)n++;if(line){lines.push(line);line="";}lines.push(rest.slice(0,n));rest=rest.slice(n);}
    line+=(line?" ":"")+rest;
  }
  if(line)lines.push(line);return lines;
}
export async function renderReferenceSheet(name:string,properties:unknown,panels:Panel[],includeFacts:boolean,quick=false,subject:SheetSubject="character"):Promise<Blob>{
  if(!panels.length)throw new Error("No artwork to assemble.");
  const images=await Promise.all(panels.map(p=>decode(p.image)));
  const width=2400, margin=64, gap=28, header=140, panelHeight=quick?1480:1420;
  const canvas=document.createElement("canvas");canvas.width=width;
  const measure=canvas.getContext("2d");if(!measure)throw new Error("Canvas unavailable.");
  measure.font="27px system-ui,sans-serif";
  const facts=includeFacts?referenceSheetFacts(properties,subject):[];
  const cols=2, factWidth=(width-2*margin-gap)/cols;
  const rows=facts.map(f=>wrap(measure,f.label+": "+f.value,factWidth-12));
  let factsHeight=0;
  for(let i=0;i<rows.length;i+=cols)factsHeight+=Math.max(...rows.slice(i,i+cols).map(l=>l.length))*36+24;
  const height=header+panelHeight+margin+(facts.length?factsHeight+70:0);
  // Preserve larger generated sheets instead of downsampling to the original 2400px layout.
  const desired=quick?Math.max(1,images[0].naturalWidth/(width-2*margin-24),images[0].naturalHeight/(panelHeight-24)):1;
  const scale=Math.min(desired,2,8192/height,Math.sqrt(32_000_000/(width*height)));
  canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
  const ctx=canvas.getContext("2d")!;ctx.scale(canvas.width/width,canvas.height/height);ctx.fillStyle="#171b20";ctx.fillRect(0,0,width,height);
  ctx.fillStyle="#f5eadb";ctx.font="bold 52px system-ui,sans-serif";ctx.fillText(name.slice(0,160)||(subject==="species"?"Species":"Character"),margin,70,width-margin*2);
  ctx.fillStyle="#b3b6b9";ctx.font="26px system-ui,sans-serif";ctx.fillText(subject.toUpperCase()+" REFERENCE  /  "+(quick?"GENERATED SHEET":subject==="species"?"SELECTED ARTWORK":"APPROVED IDENTITY VIEWS"),margin,112);
  const count=panels.length,pw=(width-margin*2-gap*(count-1))/count;
  panels.forEach((p,i)=>{
    const x=margin+i*(pw+gap);ctx.fillStyle="#292e34";ctx.fillRect(x,header,pw,panelHeight);
    fit(ctx,images[i],x+12,header+12,pw-24,panelHeight-(quick?24:72));
    if(!quick){ctx.fillStyle="#f5eadb";ctx.font="bold 27px system-ui,sans-serif";ctx.textAlign="center";ctx.fillText(p.label,x+pw/2,header+panelHeight-22,pw-20);ctx.textAlign="left";}
  });
  let y=header+panelHeight+55;
  if(facts.length){ctx.fillStyle="#f5eadb";ctx.font="bold 28px system-ui,sans-serif";ctx.fillText("CANONICAL DETAILS",margin,y);y+=45;ctx.font="27px system-ui,sans-serif";ctx.fillStyle="#d2d6d9";
    for(let i=0;i<rows.length;i+=cols){const group=rows.slice(i,i+cols);group.forEach((lines,j)=>lines.forEach((line,k)=>ctx.fillText(line,margin+j*(factWidth+gap),y+k*36)));y+=Math.max(...group.map(l=>l.length))*36+24;}
  }
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("PNG export failed.")),"image/png"));
}
