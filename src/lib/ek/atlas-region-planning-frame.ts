import {bbox,type Pt,type Rect} from "./geometry";
export const NAMED_REGION_BATCH_LIMIT=8;
/** Use only the assigned parent's approved land rings. Marine planning needs the whole world. */
export function namedRegionFrame(rings:Pt[][],anchors:readonly number[],marine:boolean):Rect{
 if(marine)return {x0:0,y0:0,x1:1,y1:1};
 const unique=[...new Set(anchors)];
 if(!unique.length||unique.some(i=>!rings[i]||rings[i].length<3))throw Error("The selected parent continent is not mapped.");
 const frame=bbox(unique.flatMap(i=>rings[i]));
 if(![frame.x0,frame.y0,frame.x1,frame.y1].every(Number.isFinite)||frame.x1<=frame.x0||frame.y1<=frame.y0)throw Error("The parent continent has an invalid placement frame.");
 return frame;
}
const q=(v:number)=>Math.max(0,Math.min(1000,Math.round(v*1000)));
export function regionPromptPoint(p:Pt,frame:Rect):Pt{
 return [q((p[0]-frame.x0)/(frame.x1-frame.x0)),q((p[1]-frame.y0)/(frame.y1-frame.y0))];
}
export function regionPromptBounds(geometry:Pt[],frame:Rect):Rect{
 const b=bbox(geometry),a=regionPromptPoint([b.x0,b.y0],frame),z=regionPromptPoint([b.x1,b.y1],frame);
 return {x0:a[0],y0:a[1],x1:z[0],y1:z[1]};
}
export function decodeNamedRegionPoints(points:readonly number[][],frame:Rect):Pt[]{
 if(points.some(p=>p.length!==2||p.some(v=>!Number.isInteger(v)||v<0||v>1000)))throw Error("Region planner returned invalid frame coordinates.");
 return points.map(p=>[frame.x0+(frame.x1-frame.x0)*p[0]/1000,frame.y0+(frame.y1-frame.y0)*p[1]/1000]);
}
