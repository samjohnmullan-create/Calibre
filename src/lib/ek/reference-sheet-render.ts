import { referenceSheetFacts, type SheetSubject, type QueuedReferenceSheet } from "./reference-sheet";
import type { ScientificPlate } from "./species-scientific-plate";
type Panel = { label:string; image:Blob };
async function decode(blob:Blob):Promise<HTMLImageElement>{
  const url=URL.createObjectURL(blob);
  try { const img=new Image();img.src=url;await img.decode();return img; }
  finally { URL.revokeObjectURL(url); }
}
function fit(ctx:CanvasRenderingContext2D,img:HTMLImageElement,x:number,y:number,w:number,h:number){
  const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight);
  const iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;
  const left=x+(w-iw)/2,top=y+(h-ih)/2;
  ctx.drawImage(img,left,top,iw,ih);
  return {left,top,width:iw,height:ih};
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
export async function renderReferenceSheet(name:string,properties:unknown,panels:Panel[],includeFacts:boolean,quick=false,subject:SheetSubject="character", savedFacts?: QueuedReferenceSheet["facts"]):Promise<Blob>{
  if(!panels.length)throw new Error("No artwork to assemble.");
  const images=await Promise.all(panels.map(p=>decode(p.image)));
  const width=2400, margin=64, gap=28, header=140, panelHeight=quick?1480:1420;
  const canvas=document.createElement("canvas");canvas.width=width;
  const measure=canvas.getContext("2d");if(!measure)throw new Error("Canvas unavailable.");
  measure.font="27px system-ui,sans-serif";
  const facts = savedFacts ?? (includeFacts ? referenceSheetFacts(properties, subject) : []);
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
  return canvasPng(canvas);
}

function canvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error("PNG export failed."));
  }, "image/png"));
}

export async function renderScientificPlate(plate: ScientificPlate, artwork?: Blob): Promise<Blob> {
  const illustration = artwork ? await decode(artwork) : undefined;
  const canvas = document.createElement("canvas");
  const width = 1600, margin = 64, gap = 32, lineHeight = 31, headerHeight = 216;
  const contentWidth = width - 2 * margin;
  const columnWidth = (contentWidth - gap) / 2;
  const illustrationHeight = illustration ? Math.max(300, Math.min(900, contentWidth * illustration.naturalHeight / illustration.naturalWidth)) : 0;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable.");
  ctx.font = "24px system-ui, sans-serif";

  const sections = plate.sections.map(section => {
    const facts = section.facts.map(fact => ({
      label: fact.label,
      lines: [fact.value, fact.notes].filter(Boolean).flatMap(text => wrap(ctx, text, columnWidth - 26)),
    }));
    const rows = [];
    for (let i = 0; i < facts.length; i += 2) {
      const cells = facts.slice(i, i + 2);
      rows.push({ cells, height: 58 + lineHeight * Math.max(...cells.map(cell => cell.lines.length)) });
    }
    return { title: section.title, rows, height: 72 + rows.reduce((sum, row) => sum + row.height, 0) };
  });

  const callouts = illustration ? plate.callouts ?? [] : [];
  const legend = callouts.map(item => wrap(ctx, item.label.trim() || "Unlabelled structure", contentWidth - 66));
  const legendHeight = legend.length ? 68 + legend.reduce((sum, lines) => sum + lines.length * lineHeight + 12, 0) : 0;
  const captionHeight = illustration && plate.illustrationLabel ? 40 : 0;
  const height = headerHeight + illustrationHeight + captionHeight + legendHeight + sections.reduce((sum, item) => sum + item.height, 0) + margin;
  const scale = Math.min(1, 8192 / height, Math.sqrt(16_000_000 / (width * height)));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.fillStyle = "#f7f5ed";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#215b53";
  ctx.font = "bold 24px system-ui, sans-serif";
  ctx.fillText("ANATOMY PLATE", margin, 64);
  ctx.fillStyle = "#17251f";
  ctx.font = "bold 50px system-ui, sans-serif";
  ctx.fillText(plate.name, margin, 125, contentWidth);
  ctx.font = "28px system-ui, sans-serif";
  ctx.fillText(plate.subject, margin, 172, contentWidth);
  ctx.fillStyle = "#97aaa0";
  ctx.fillRect(margin, 192, contentWidth, 2);

  let y = headerHeight;
  if (illustration) {
    ctx.fillStyle = "#eeeee5";
    ctx.fillRect(margin, y, contentWidth, illustrationHeight);
    const imageBounds = fit(ctx, illustration, margin + 12, y + 12, contentWidth - 24, illustrationHeight - 24);
    callouts.forEach((item, index) => {
      drawMarker(ctx, imageBounds.left + item.x * imageBounds.width, imageBounds.top + item.y * imageBounds.height, index + 1);
    });
    y += illustrationHeight;
    if (plate.illustrationLabel) {
      ctx.fillStyle = "#215b53";
      ctx.font = "bold 21px system-ui, sans-serif";
      ctx.fillText(plate.illustrationLabel, margin, y + 28, contentWidth);
      y += captionHeight;
    }
  }
  if (legend.length) {
    ctx.fillStyle = "#215b53";
    ctx.font = "bold 28px system-ui, sans-serif";
    ctx.fillText("Anatomy legend", margin, y + 43);
    y += 68;
    legend.forEach((lines, index) => {
      drawMarker(ctx, margin + 18, y + 14, index + 1);
      ctx.fillStyle = "#17251f";
      ctx.font = "24px system-ui, sans-serif";
      lines.forEach((line, lineIndex) => ctx.fillText(line, margin + 56, y + 22 + lineHeight * lineIndex));
      y += lines.length * lineHeight + 12;
    });
  }
  for (const section of sections) {
    ctx.fillStyle = "#215b53";
    ctx.font = "bold 28px system-ui, sans-serif";
    ctx.fillText(section.title, margin, y + 44, contentWidth);
    y += 72;
    for (const row of section.rows) {
      row.cells.forEach((cell, index) => {
        const x = margin + index * (columnWidth + gap);
        ctx.fillStyle = "#ebece3";
        ctx.fillRect(x, y, columnWidth, row.height - 10);
        ctx.fillStyle = "#215b53";
        ctx.font = "bold 21px system-ui, sans-serif";
        ctx.fillText(cell.label, x + 13, y + 27, columnWidth - 26);
        ctx.fillStyle = "#17251f";
        ctx.font = "24px system-ui, sans-serif";
        cell.lines.forEach((line, lineIndex) => ctx.fillText(line, x + 13, y + 56 + lineHeight * lineIndex));
      });
      y += row.height;
    }
  }
  return canvasPng(canvas);
}

function drawMarker(ctx: CanvasRenderingContext2D, x: number, y: number, index: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 17, 0, 2 * Math.PI);
  ctx.fillStyle = "#123d34";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.font = "bold 17px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(index), x, y + 1);
  ctx.restore();
}
