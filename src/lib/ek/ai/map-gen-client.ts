// Browser helpers for AI map generation: styles, cropping, streaming and carry-over.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { BUILTIN_STYLES, isStyleRules, type StyleDef } from "@/lib/ek/map-styles";
import { bbox, rectToAffine, toChildCoords, type Affine, type Pt, type Rect } from "@/lib/ek/geometry";
import type { Feature } from "@/lib/ek/api";
import type { MapGrid } from "@/lib/ek/map-grid";
import {clipDetailGeometry,clipDetailOutline,clippedDetailFeatures,detailCoastAgreement,detailLandRetention,type DetailAnchor} from "@/lib/ek/atlas-detail-context";
import type {WorldPlan} from "@/lib/ek/world-plan";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {artworkLandMask} from "@/lib/ek/map-artwork-mask";
import {detailArtworkMask, reviewRegionLand} from "@/lib/ek/atlas-detail-land";
import type {AtlasRenderReceipt} from "../atlas-render-receipt";
import { streamImage,imageResponseError } from "./stream-image";
import {ATLAS_REFERENCE_BUCKET,atlasReferencePath,prepareAtlasRequest} from "../atlas-map-transport";

// Standard sizes first: sizeForAspect picks the nearest aspect, so auto-sized
// region maps stay at standard resolution unless the user picks high res.
export const SIZE_OPTIONS = [
  { size: "1536x1024", aspect: 1.5, label: "Landscape 3:2" },
  { size: "1024x1024", aspect: 1, label: "Square" },
  { size: "1024x1536", aspect: 2 / 3, label: "Portrait 2:3" },
  { size: "3072x2048", aspect: 1.5, label: "Landscape 3:2 · High res" },
  { size: "2048x2048", aspect: 1, label: "Square · High res" },
  { size: "2048x3072", aspect: 2 / 3, label: "Portrait 2:3 · High res" },
] as const;
export function sizeForAspect(a: number) {
  return [...SIZE_OPTIONS].sort((x, y) => Math.abs(Math.log(x.aspect / a)) - Math.abs(Math.log(y.aspect / a)))[0];
}

export function useStyles(projectId: string) {
  return useQuery({
    queryKey: ["mapStyles", projectId],
    queryFn: async (): Promise<StyleDef[]> => {
      const { data, error } = await supabase.from("map_styles").select("*").eq("project_id", projectId).order("created_at");
      if (error) throw error;
      const custom = (data ?? []).filter((r) => isStyleRules(r.rules)).map((r) => ({ ref: r.id, name: r.name, rules: r.rules as never, version: r.version, builtin: false }));
      return [...custom, ...BUILTIN_STYLES];
    },
  });
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => rej(new Error("Couldn't read the map image.")); i.src = url; });
}

export async function downscale(url: string, max = 1024): Promise<string> {
  const img = await loadImage(url);
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

export type MapAnnotation = {
  grid: MapGrid;
  /** Numbered outlines Spark is asked about (e.g. traced landmasses "L1"). */
  marks?: { label: string; at: Pt; geometry: Pt[] }[];
  /** Named outlines that show where something already is; dashed when only proposed. */
  tags?: { text: string; at: Pt; geometry?: Pt[]; dashed?: boolean }[];
};

/** Draw the reference grid, numbered marks and name tags onto a 2D context sized w×h. */
export function drawAnnotations(g: CanvasRenderingContext2D, w: number, h: number, a: MapAnnotation) {
  const { cols, rows } = a.grid; const cw = w / cols, ch = h / rows;
  const path = (geometry: Pt[]) => { g.beginPath(); geometry.forEach((p, i) => (i ? g.lineTo(p[0] * w, p[1] * h) : g.moveTo(p[0] * w, p[1] * h))); g.closePath(); };
  const lines = () => { g.beginPath(); for (let i = 0; i <= cols; i++) { g.moveTo(i * cw, 0); g.lineTo(i * cw, h); } for (let j = 0; j <= rows; j++) { g.moveTo(0, j * ch); g.lineTo(w, j * ch); } g.stroke(); };
  g.save();
  g.lineJoin = "round";
  g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 3; lines();
  g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1; lines();
  const label = (text: string, x: number, y: number, size: number, fill = "#fff", align: CanvasTextAlign = "left", baseline: CanvasTextBaseline = "top") => {
    g.font = `700 ${size}px ui-sans-serif, system-ui, sans-serif`; g.textAlign = align; g.textBaseline = baseline;
    g.strokeStyle = "rgba(0,0,0,.85)"; g.lineWidth = Math.max(3, size / 3.5); g.strokeText(text, x, y); g.fillStyle = fill; g.fillText(text, x, y);
  };
  const cell = Math.max(9, Math.min(15, Math.min(cw, ch) * 0.24));
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) label(`${String.fromCharCode(65 + i)}${j + 1}`, i * cw + 3, j * ch + 3, cell);
  for (const t of a.tags ?? []) {
    if (t.geometry && t.geometry.length >= 3) {
      path(t.geometry); g.setLineDash(t.dashed ? [8, 6] : []);
      g.strokeStyle = "rgba(0,0,0,.6)"; g.lineWidth = 5; g.stroke(); g.strokeStyle = "#00e5ff"; g.lineWidth = 2.5; g.stroke(); g.setLineDash([]);
    }
    label(t.text.slice(0, 28), t.at[0] * w, t.at[1] * h, 15, "#7ff3ff", "center", "middle");
  }
  for (const m of a.marks ?? []) {
    path(m.geometry);
    g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 5; g.stroke(); g.strokeStyle = "#ff2bd6"; g.lineWidth = 2.5; g.stroke();
  }
  for (const m of a.marks ?? []) {
    const x = m.at[0] * w, y = m.at[1] * h; g.font = "700 20px ui-sans-serif, system-ui, sans-serif";
    const tw = g.measureText(m.label).width + 14;
    g.fillStyle = "#ff2bd6"; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.roundRect(x - tw / 2, y - 14, tw, 28, 6); g.fill(); g.stroke();
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(m.label, x, y + 1);
  }
  g.restore();
}

/** A downscaled copy of the map with the reference grid (and optional marks) drawn on, for Spark to read positions from. */
export async function annotateMap(url: string, max: number, a: MapAnnotation): Promise<string> {
  const img = await loadImage(url);
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  const g = c.getContext("2d");
  if (!g) throw new Error("Couldn't prepare the map image.");
  g.drawImage(img, 0, 0, c.width, c.height);
  drawAnnotations(g, c.width, c.height, a);
  return c.toDataURL("image/jpeg", 0.85);
}

/** The preflight and the AI request use the exact same normalised source crop. */
export function drawRegionCrop(img:HTMLImageElement,r:Rect,g:CanvasRenderingContext2D,outW:number,outH:number){
  const W=img.naturalWidth,H=img.naturalHeight;
  if(![r.x0,r.y0,r.x1,r.y1,W,H,outW,outH].every(Number.isFinite)||r.x0< -1e-8||r.y0< -1e-8||r.x1>1+1e-8||r.y1>1+1e-8||r.x1<=r.x0||r.y1<=r.y0||W<=0||H<=0)throw Error("The selected map area is invalid.");
  g.imageSmoothingQuality="high";
  if(r.x0===0&&r.y0===0&&r.x1===1&&r.y1===1){
    g.drawImage(img,0,0,outW,outH);
    return;
  }
  // Scaling straight from the atlas lets smoothing sample neighbouring
  // artwork. Copy only texels centred in the selection at native resolution.
  function range(lo:number,hi:number,size:number){
    const start=Math.max(0,Math.ceil(lo*size-.5)),end=Math.min(size,Math.ceil(hi*size-.5));
    if(end>start)return {start,count:end-start};
    // A subpixel crop may have no centre. Use the pixel under its midpoint.
    return {start:Math.max(0,Math.min(size-1,Math.floor((lo+hi)*size/2))),count:1};
  }
  const {start:x,count:w}=range(r.x0,r.x1,W),{start:y,count:h}=range(r.y0,r.y1,H);
  const cut=document.createElement("canvas");
  cut.width=w+2;cut.height=h+2;
  try{
    const c=cut.getContext("2d");
    if(!c)throw new Error("Could not isolate the selected map area.");
    c.imageSmoothingEnabled=false;
    c.drawImage(img,x,y,w,h,1,1,w,h);
    // Repeat the inner edges so fractional crops keep their precise mapping
    // without introducing transparent seams or pixels from outside the frame.
    c.drawImage(cut,1,1,w,1,1,0,w,1);
    c.drawImage(cut,1,h,w,1,1,h+1,w,1);
    c.drawImage(cut,1,0,1,h+2,0,0,1,h+2);
    c.drawImage(cut,w,0,1,h+2,w+1,0,1,h+2);
    g.drawImage(cut,1+r.x0*W-x,1+r.y0*H-y,(r.x1-r.x0)*W,(r.y1-r.y0)*H,0,0,outW,outH);
  }finally{cut.width=1;}
}
export async function previewRegion(url:string,r:Rect,aspect:number) {
  const img=await loadImage(url),w=Math.max(2,Math.round(480*Math.min(1,aspect))),h=Math.max(2,Math.round(480*Math.min(1,1/aspect)));
  const c=document.createElement("canvas");c.width=w;c.height=h;
  const g=c.getContext("2d",{willReadFrequently:true});if(!g)throw Error("Could not preview the selected area.");
  try {
    drawRegionCrop(img,r,g,w,h);
    const mask=detailArtworkMask(g.getImageData(0,0,w,h).data,w,h);
    return {url:c.toDataURL("image/jpeg",.9),artworkLand:Math.round(mask.reduce((a,b)=>a+b,0)*100/mask.length)};
  }finally{c.width=1;}
}

/** Crop a parent-map region at native resolution (capped), optionally drawing guide marks for existing features. */
export async function cropRegion(url: string, r: Rect, outW: number, outH: number, guides: Pt[][] = [], registered?:{plan:Pick<WorldPlan,"landmasses"|"lakes"|"rivers">|null;anchors:{anchor:DetailAnchor;geometry:Pt[]}[];zones?:{code:string;geometry:Pt[]}[]}): Promise<{ file: File; preview: string;guidePreview:string }> {
  const img = await loadImage(url);
  const c = document.createElement("canvas"); c.width = outW; c.height = outH;
  const g = c.getContext("2d")!;
  drawRegionCrop(img,r,g,outW,outH);
  const preview = c.toDataURL("image/jpeg", 0.9);
  // Clip centrelines before stroking. Canvas clipping alone lets a thick pen
  // outside the crop leave a visible mark along its edge.
  const path=(pts:Pt[],closed:boolean,color:string,width:number,tf?:Affine)=>{
    for(const line of clipDetailOutline(pts,closed,tf)){
      g.beginPath();
      line.forEach(([x,y],i)=>i?g.lineTo(x*outW,y*outH):g.moveTo(x*outW,y*outH));
      g.strokeStyle=color;g.lineWidth=width;g.stroke();
    }
  };
  const tf=rectToAffine(r);
  for (const geom of guides) {
    const colour="rgba(220,40,40,.9)";
    if(geom.length===1){
      const point=clipDetailGeometry(geom,"marker",tf)[0]?.[0];
      if(point){g.fillStyle=colour;g.beginPath();g.arc(point[0]*outW,point[1]*outH,6,0,Math.PI*2);g.fill();}
    }else path(geom,false,colour,3,tf);
  }
  if(registered){
    for(const ring of registered.plan?.landmasses??[])path(ring,true,"#21d9ef",2.5);
    for(const lake of registered.plan?.lakes??[])path(lake.pts,true,"#21d9ef",2.5);
    for(const river of registered.plan?.rivers??[])path(river.pts,false,"#21d9ef",3);
    for(const {anchor,geometry} of registered.anchors){
      if(anchor.kind!=="marker")path(geometry,anchor.kind==="area","rgba(235,57,152,.85)",2);
      if(!anchor.point.every(n=>n>=0&&n<=1))continue;
      const [x,y]=anchor.point;
      g.beginPath();g.arc(x*outW,y*outH,7,0,Math.PI*2);g.fillStyle="#da297f";g.fill();
      g.font="bold 15px sans-serif";g.strokeStyle="#171717";g.lineWidth=3;
      g.strokeText(anchor.code,x*outW+9,y*outH-5);g.fillStyle="#fff";g.fillText(anchor.code,x*outW+9,y*outH-5);
    }
  }
  for(const zone of registered?.zones??[]){
    path(zone.geometry,true,"#d946ef",2.5);
    const box=bbox(zone.geometry),x=(box.x0+box.x1)/2*outW,y=(box.y0+box.y1)/2*outH;
    g.font="bold 16px sans-serif";g.strokeStyle="#171717";g.lineWidth=3;
    g.strokeText(zone.code,x,y);g.fillStyle="#f5d0fe";g.fillText(zone.code,x,y);
  }
  const guidePreview=c.toDataURL("image/jpeg",.9);
  const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Crop failed"))), "image/png"));
  c.width = 1;
  return { file: new File([blob], "region.png", { type: "image/png" }), preview,guidePreview };
}

/** Re-encode generated map artwork as WebP so large maps load quickly. */
export async function dataUrlToFile(dataUrl: string, name: string): Promise<File> {
  const img = await loadImage(dataUrl);
  const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext("2d")!.drawImage(img, 0, 0);
  const blob: Blob | null = await new Promise((res) => c.toBlob(res, "image/webp", 0.9));
  if (blob && blob.type === "image/webp") return new File([blob], name.replace(/\.\w+$/, "") + ".webp", { type: "image/webp" });
  const original = await (await fetch(dataUrl)).blob();
  const extension = original.type === "image/jpeg" ? "jpg" : original.type === "image/webp" ? "webp" : "png";
  return new File([original], name.replace(/\.\w+$/, "") + "." + extension, { type: original.type });
}

/** Preserve all guide pixels. Only an input larger than the provider's
 * established reference limit needs re-encoding; the render size never changes. */
async function fitAtlasReference(file:File,limit:number):Promise<File>{
 const url=URL.createObjectURL(file),canvas=document.createElement("canvas");
 try{
  const img=await loadImage(url);
  if(!img.naturalWidth||!img.naturalHeight||Math.max(img.naturalWidth,img.naturalHeight)>8192)throw Error("The map guide dimensions are unsupported.");
  canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
  const g=canvas.getContext("2d");if(!g)throw Error("Could not prepare the map reference.");
  g.drawImage(img,0,0);
  for(const mime of ["image/webp","image/jpeg"])for(const quality of [.98,.95,.9,.85]){
   const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,mime,quality));
   if(blob?.type===mime&&blob.size>0&&blob.size<=limit)return new File([blob],mime==="image/webp"?"atlas-guide.webp":"atlas-guide.jpg",{type:mime});
   if(blob?.type!==mime)break;
  }
  throw Error("The map guide is over the supported reference size. No generation was started.");
 }finally{canvas.width=1;URL.revokeObjectURL(url);}
}

async function atlasTransport(form:FormData){
 const {data}=await supabase.auth.getSession(),session=data.session;
 if(!session?.access_token)throw Error("Please sign in again.");
 const prepared=await prepareAtlasRequest(form,session.user?.id??"",{
  newId:()=>crypto.randomUUID(),fitReference:fitAtlasReference,
  upload:async(path,file)=>{
   const {error}=await supabase.storage.from(ATLAS_REFERENCE_BUCKET).upload(path,file,{contentType:file.type,cacheControl:"0",upsert:false});
   if(error)throw Error("Reference upload failed.");
  },
  remove:async path=>{
   const bucket=supabase.storage.from(ATLAS_REFERENCE_BUCKET);
   await bucket.remove([path]);
   // Recover a bounded number of orphaned uploads on the next render. Only
   // this project's caller-scoped temporary folder is eligible, never artwork.
   const folder=path.slice(0,path.lastIndexOf("/"));
   const projectId=String(form.get("project_id")??""),userId=session.user?.id??"";
   const {data:old,error}=await bucket.list(folder,{limit:50,sortBy:{column:"created_at",order:"asc"}});
   if(error)return;
   const cutoff=Date.now()-24*60*60*1000;
   const stale=(old??[]).flatMap(row=>{
    const candidate=atlasReferencePath(projectId,userId,row.name);
    return row.id&&candidate?.startsWith(folder+"/")&&row.created_at&&Date.parse(row.created_at)<cutoff?[candidate]:[];
   });
   if(stale.length)await bucket.remove(stale);
  },
 });
 return {...prepared,token:session.access_token};
}

/** Read a completed map preview from the shared Spark image stream. */
export async function generateMap(form: FormData, onFrame: (src: string, final: boolean) => void,onReceipt?: (receipt:AtlasRenderReceipt)=>void) {
 const prepared=await atlasTransport(form);
 try{await streamImage("/api/generate-map",prepared.form,onFrame,undefined,{Authorization:"Bearer "+prepared.token},onReceipt);}
 finally{await prepared.cleanup();}
}

/** Queue only the artwork phase; the server has accepted the geography guide. */
export async function queueAtlasMap(form:FormData){
 const prepared=await atlasTransport(form);
 try{
  const res=await fetch("/api/generate-map",{method:"POST",body:prepared.form,headers:{Authorization:"Bearer "+prepared.token}});
  if(res.status!==202)throw Error(await imageResponseError(res));
  const result=await res.json() as {id?:string;status?:string};
  if(!result.id)throw Error("Submission unconfirmed. Check Spark Activity before starting another job.");
  return result;
 }finally{await prepared.cleanup();}
}
export async function loadQueuedMapImage(url:string,maxBytes:number,mime:string):Promise<string>{
 const response=await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store"});
 if(!response.ok||!response.body)throw Error("Map artwork is unavailable.");
 const reader=response.body.getReader(),parts:Uint8Array[]=[];let size=0;
 try{while(true){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>maxBytes)throw Error("Map artwork exceeds the download limit.");parts.push(next.value);}}finally{await reader.cancel().catch(()=>{});}
 if(!size)throw Error("Map artwork is empty.");
 const blob=new Blob(parts.map(p=>new Uint8Array(p)),{type:mime});
 return await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>typeof r.result==="string"?resolve(r.result):reject(Error("Could not read map artwork."));r.onerror=()=>reject(Error("Could not read map artwork."));r.readAsDataURL(blob);});
}

/** Parent features inside a child's region, re-expressed as placements of the same lore on the child map. */
export function carryOver(parentFeatures: Feature[], m: Affine, childMapId: string, layerFallback: string | null): Feature[] {
 const now=new Date().toISOString();
 const bySource=new Map(parentFeatures.map(f=>[f.id,f]));
 const clipped=clippedDetailFeatures(parentFeatures,m).map(f=>({sourceId:f.id.slice(0,f.id.lastIndexOf(":")),feature:{...f,id:crypto.randomUUID(),map_id:childMapId,layer_id:f.layer_id??layerFallback,created_at:now,updated_at:now}}));
 const localIds=new Map<string,string[]>();
 for(const {sourceId,feature} of clipped)localIds.set(sourceId,[...(localIds.get(sourceId)??[]),feature.id]);
 return clipped.map(({sourceId,feature})=>{
  const sourceParent=bySource.get(sourceId)?.style?.atlas_parent;
  const localParent=sourceParent?localIds.get(sourceParent):undefined;
  // Never carry a dangling parent ID into a different map. A split parent
  // has no single unambiguous local ID; its canonical lore link still works.
  return localParent?.length===1?{...feature,style:{...feature.style,atlas_parent:localParent[0]}}:feature;
 });
}
export type AreaReview = {
  aspectMatches: boolean;
  coastAgreement: number | null;
  landRetention: number | null;
  missingPieces?: number;
  recovery?: { url: string; originalOnly: boolean };
};
export async function reviewDetailArtwork(url:string,plan:Pick<WorldPlan,"landmasses"|"lakes">|null,aspect:number,reference?:string,recover=false):Promise<AreaReview>{
 const [img,original]=await Promise.all([loadImage(url),reference?loadImage(reference):Promise.resolve(null)]),w=Math.max(2,Math.round(256*Math.min(1,aspect))),h=Math.max(2,Math.round(256*Math.min(1,1/aspect)));
 const aspectMatches=Math.abs(Math.log((img.naturalWidth/img.naturalHeight)/aspect))<.04;
 if(recover && aspectMatches && original && plan?.landmasses?.length) {
   return {aspectMatches,...await reviewRegionLand(img,original,plan,aspect)};
 }
 const c=document.createElement("canvas");c.width=w;c.height=h;const g=c.getContext("2d");if(!g)throw Error("Cannot inspect detail artwork.");
 g.drawImage(img,0,0,w,h);
 try {
  const expected=plan?.landmasses?.length?plannedLandMask(plan,w,h):null;
  const actual=expected?artworkLandMask(g.getImageData(0,0,w,h).data,w,h):null;
  let landRetention=expected&&actual?detailLandRetention(expected,actual):null;
  // Colour classification is unreliable for some stylised maps. Only enforce
  // retention when the registered land is recognisable in the source crop.
  if(expected&&original){g.clearRect(0,0,w,h);g.drawImage(original,0,0,w,h);const baseline=detailLandRetention(expected,artworkLandMask(g.getImageData(0,0,w,h).data,w,h));if(baseline==null||baseline<80)landRetention=null;}
  return {aspectMatches,
   coastAgreement:expected&&actual?detailCoastAgreement(expected,actual):null,
   landRetention};
 } finally {c.width=1;}
}

/** Outline landmasses on a map image in the browser (coastline trace on a ~720px copy for coast-hugging outlines). */
export async function outlineLandmasses(file: Blob): Promise<[number, number][][]> {
  const { landMask, smoothMask, traceLandmasses } = await import("@/lib/ek/landmass");
  const bmp = await createImageBitmap(file); const w = 720, h = Math.max(1, Math.round((bmp.height / bmp.width) * 720));
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); if (!g) return [];
  g.drawImage(bmp, 0, 0, w, h); const px = g.getImageData(0, 0, w, h).data;
  let m = landMask(px, w, h); m = smoothMask(smoothMask(m, w, h), w, h);
  return traceLandmasses(m, w, h, { eps: 0.0015, minFrac: 0.0008, max: 40 });
}
