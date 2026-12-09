import {z} from "zod";
import {bindingAnchors,bindableLore,bindingAtYear,materializeLoreBindings,validateLorePlacements,type BindableLore,type LoreAnchor,type LoreOverlayKind} from "./atlas-lore-bindings";
import type {GuidedDraft} from "./atlas-guided-draft";
import type {Pt} from "./geometry";
export const suggestibleAreaKinds=["continent","region","political","culture"] as const;
export type SuggestibleAreaKind=typeof suggestibleAreaKinds[number];
export const areaSuggestionSchema=z.object({suggestions:z.array(z.object({anchor:z.number().int().min(0).max(99),reason:z.string().trim().min(1).max(320)})).max(12)});
export function isSuggestibleArea(kind:LoreOverlayKind):kind is SuggestibleAreaKind{return suggestibleAreaKinds.some(k=>k===kind);}
export function eligibleLoreAreas(draft:GuidedDraft,entryId:string,kind:SuggestibleAreaKind,from:number|null,to:number|null,entries:readonly BindableLore[],year:number|null=null){
 const bindings=draft.loreBindings,realm=bindings?.realmId;
 if(!draft.physical||draft.approved.length!==4||!realm||bindings.approved||draft.planning||!entries.some(e=>e.id===entryId&&bindableLore(e,realm,kind)&&bindingAtYear({from,to},e,year)))return [];
 const existing=materializeLoreBindings(draft,true)?.items??[];
 return bindingAnchors(draft,kind).filter(a=>{
  try{validateLorePlacements({realmId:realm,items:[...existing,{id:"00000000-0000-4000-8000-000000000000",entryId,kind,anchor:a.index,from,to,geometry:a.geometry}]},entries,draft.physical??undefined);return true;}catch{return false;}
 });
}
export function filterAreaSuggestions(raw:unknown,eligible:readonly LoreAnchor[]){
 const parsed=areaSuggestionSchema.parse(raw),ids=new Set(eligible.map(a=>a.index)),seen=new Set<number>();
 return parsed.suggestions.filter(s=>{if(!ids.has(s.anchor)||seen.has(s.anchor))return false;seen.add(s.anchor);return true;});
}
const digits=["111101101101111","010110010010111","111001111100111","111001111001111","101101111001001","111100111001111","111100111101111","111001001001001","111101111101111","111101111001111"];
/** Preserve the original terrain reference. Draw numbered area outlines on a copy. */
export function numberedAreaReference(base:Uint8ClampedArray,w:number,h:number,anchors:readonly LoreAnchor[]){
 if(base.length!==w*h*4||w<32||h<16)throw Error("Invalid area reference.");
 const rgba=new Uint8ClampedArray(base),put=(x:number,y:number,c:readonly number[])=>{if(x>=0&&x<w&&y>=0&&y<h)rgba.set(c,(y*w+x)*4);};
 const colors=[[235,81,63],[36,193,233],[255,213,62],[173,117,232],[115,221,122],[255,141,68]];
 function line(a:Pt,b:Pt,c:readonly number[]){const n=Math.max(1,Math.ceil(Math.hypot((a[0]-b[0])*w,(a[1]-b[1])*h)*1.5));for(let k=0;k<=n;k++){const x=Math.round((a[0]+(b[0]-a[0])*k/n)*(w-1)),y=Math.round((a[1]+(b[1]-a[1])*k/n)*(h-1));put(x,y,c);put(x+1,y,c);put(x,y+1,c);}}
 const legend=anchors.map((a,i)=>{
  const color=[...colors[i%colors.length],255],p=a.geometry,xs=p.map(v=>v[0]),ys=p.map(v=>v[1]),box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  for(let j=0;j<p.length;j++)line(p[j],p[(j+1)%p.length],color);
  const name=String(a.index+1),cx=Math.round((box[0]+box[2])*.5*(w-1)),cy=Math.round((box[1]+box[3])*.5*(h-1)),scale=w>=768?3:2;
  const lw=name.length*4*scale+2*scale,lh=7*scale,x0=Math.max(0,Math.min(w-lw,cx-Math.floor(lw/2))),y0=Math.max(0,Math.min(h-lh,cy-Math.floor(lh/2)));
  for(let y=y0;y<y0+lh;y++)for(let x=x0;x<x0+lw;x++)put(x,y,[24,27,35,255]);
  for(let j=0;j<name.length;j++)for(let py=0;py<5;py++)for(let px=0;px<3;px++)if(digits[Number(name[j])][py*3+px]==="1")for(let oy=0;oy<scale;oy++)for(let ox=0;ox<scale;ox++)put(x0+scale+j*4*scale+px*scale+ox,y0+scale+py*scale+oy,[255,255,255,255]);
  return {anchor:a.index,mapNumber:a.index+1,label:a.label,bounds:box.map(v=>Math.round(v*1000)/1000)};
 });
 return {rgba,legend};
}
