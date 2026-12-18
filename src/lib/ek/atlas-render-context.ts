import type {Rect} from "./geometry";
import {validMapTransform} from "./atlas-integrity";

/** A separate read-only map overview. The output crop itself never expands. */
export function detailOverviewFrame(target:Rect):Rect|null{
 const {x0,y0,x1,y1}=target;
 if(![x0,y0,x1,y1].every(Number.isFinite)||x0<0||y0<0||x1>1||y1>1||x1<=x0||y1<=y0)return null;
 const dx=x1-x0,dy=y1-y0,margin=.6;
 const frame={x0:Math.max(0,x0-dx*margin),y0:Math.max(0,y0-dy*margin),x1:Math.min(1,x1+dx*margin),y1:Math.min(1,y1+dy*margin)};
 return Math.abs(frame.x0-x0)+Math.abs(frame.x1-x1)+Math.abs(frame.y0-y0)+Math.abs(frame.y1-y1)>1e-8?frame:null;
}
export function targetInOverview(target:Rect,frame:Rect):Rect{
 const w=frame.x1-frame.x0,h=frame.y1-frame.y0;
 return {x0:(target.x0-frame.x0)/w,y0:(target.y0-frame.y0)/h,x1:(target.x1-frame.x0)/w,y1:(target.y1-frame.y0)/h};
}

/** Existing calibrated axis-aligned children have an exact rectangle in
 * their parent's artwork. Do not fabricate one for rotated/unregistered maps. */
export function childOverviewTarget(child:{parent_map_id?:unknown;calibration_status?:unknown;transform?:unknown}):Rect|null{
 if(!child.parent_map_id||child.calibration_status!=="calibrated")return null;
 const m=validMapTransform(child.transform);
 if(!m||Math.abs(m[1])>1e-9||Math.abs(m[3])>1e-9||m[0]<=0||m[4]<=0)return null;
 const r={x0:m[2],y0:m[5],x1:m[2]+m[0],y1:m[5]+m[4]};
 if(r.x0< -1e-8||r.y0< -1e-8||r.x1>1+1e-8||r.y1>1+1e-8)return null;
 const clamp=(v:number)=>Math.min(1,Math.max(0,v));
 return {x0:clamp(r.x0),y0:clamp(r.y0),x1:clamp(r.x1),y1:clamp(r.y1)};
}
export const TILE_CONTINUITY="The image is a cropped window into one connected landscape, not a request to fit a complete named region or miniature map inside it. Preserve whole landforms where they already fit. Features crossing a frame edge must continue through the edge at their existing position, direction and scale. Never close, recenter, squeeze or duplicate a larger feature to fit the tile.";
/** App-generated coordinates correspond to the overview, not the output. */
export function detailOverviewDirection(target:Rect):string|null{
 const frame=detailOverviewFrame(target);if(!frame)return null;
 const b=targetInOverview(target,frame);
 const pct=(v:number)=>Number((v*100).toFixed(2));
 return "LAST REFERENCE: wider parent overview, READ ONLY. Amber rectangle at "+[b.x0,b.y0,b.x1,b.y1].map(pct).join(",")+"% (left,top,right,bottom) is the exact target. Output ONLY that rectangle at requested size, matching the separate target crop. Use outside terrain for continuity; never include the overview or its border in the output.";
}
