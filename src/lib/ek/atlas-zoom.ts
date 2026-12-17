import {DEFAULT_STYLE_REF} from "./map-styles";
import {validMapTransform} from "./atlas-integrity";
import {coverageFromAffine} from "./geometry";
import { ringsMeet } from "./world-geology";
import type { Feature, LoreEntry, MapRow } from "./api";
import { isCanonical } from "./canon-status";
import { bbox, pointInPolygon, rectToAspect, type Pt, type Rect } from "./geometry";

export function zoomCrop(visible: Rect | null, zoom: number, w: number, h: number): Rect | null {
  if (!visible || !(zoom >= 1.8) || !(w > 0 && h > 0)) return null;
  const x0 = Math.max(0, visible.x0),
    y0 = Math.max(0, visible.y0);
  const x1 = Math.min(1, visible.x1),
    y1 = Math.min(1, visible.y1);
  const width = (x1 - x0) * w,
    height = (y1 - y0) * h;
  if (!(width >= 48 && height >= 48)) return null;
  // Inscribe the closest supported output format. Never include land hidden off-screen.
  const ratio = width / height;
  const aspect = ratio > Math.sqrt(1.5) ? 1.5 : ratio < Math.sqrt(2 / 3) ? 2 / 3 : 1;
  const dx = (Math.min(width, height * aspect) * 0.5) / w;
  const dy = (Math.min(height, width / aspect) * 0.5) / h;
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  return { x0: cx - dx, y0: cy - dy, x1: cx + dx, y1: cy + dy };
}

export const nextScale: Record<string, string> = {
  world: "continent",
  continent: "kingdom",
  kingdom: "province",
  province: "region",
  region: "settlement",
  settlement: "district",
  district: "building",
};

type Placement = Pick<Feature, "lore_entry_id" | "kind" | "geometry" | "is_secret">;
type Entry = Pick<LoreEntry, "id" | "name" | "type" | "is_secret" | "properties">;
export function zoomDefaults(
  parent: { name: string; scale: string },
  rect: Rect,
  placements: readonly Placement[],
  lore: readonly Entry[],
  gridRef: string | null,
  existing: ReadonlySet<string>,
) {
  const dx = rect.x1 - rect.x0,
    dy = rect.y1 - rect.y0;
  const cx = rect.x0 + dx / 2,
    cy = rect.y0 + dy / 2;
  const byId = new Map(
    lore
      .filter((e) => !e.is_secret && !existing.has(e.id) && isCanonical(e.properties))
      .map((e) => [e.id, e]),
  );
  const choices: { entry: Entry; score: number }[] = [];
  for (const f of placements) {
    const entry = f.lore_entry_id && byId.get(f.lore_entry_id);
    if (f.is_secret || !entry || !f.geometry.length) continue;
    if (f.kind === "marker" && ["settlement", "landmark"].includes(entry.type)) {
      const [x, y] = f.geometry[0];
      const score = Math.hypot((x - cx) / dx, (y - cy) / dy);
      if (score < 0.28) choices.push({ entry, score });
    } else if (
      f.kind === "area" &&
      ["continent", "kingdom", "region", "territory"].includes(entry.type)
    ) {
      const box = bbox(f.geometry);
      // Link only to a whole visible area, never to its much smaller interior.
      const coverage = ((box.x1 - box.x0) * (box.y1 - box.y0)) / (dx * dy);
      if (
        box.x0 >= rect.x0 &&
        box.y0 >= rect.y0 &&
        box.x1 <= rect.x1 &&
        box.y1 <= rect.y1 &&
        coverage >= 0.28 &&
        pointInPolygon([cx, cy], f.geometry)
      )
        choices.push({ entry, score: 2 - coverage });
    }
  }
  choices.sort((a, b) => a.score - b.score);
  const best = choices[0],
    second = choices[1];
  const entry = best && (!second || second.score - best.score >= 0.06) ? best.entry : undefined;
  const scale =
    entry?.type === "landmark"
      ? "building"
      : entry?.type === "territory"
        ? "province"
        : (entry?.type ??
          (nextScale[parent.scale] ?? "region"));
  return {
    entryId: entry?.id ?? null,
    scale,
    name: entry?.name ?? [parent.name, gridRef || "Close-up"].join(" · "),
  };
}

// A centre test avoids entering a child when only a corner intersects the visible rectangle.
export function childCoverage(visible: Rect, ring: Pt[]): number {
  const sample = (x: number, y: number): Pt => [
    visible.x0 + x * (visible.x1 - visible.x0),
    visible.y0 + y * (visible.y1 - visible.y0),
  ];
  if (!pointInPolygon(sample(0.5, 0.5), ring)) return 0;
  const cells = [0.1, 0.3, 0.5, 0.7, 0.9];
  let hits = 0;
  for (const x of cells) for (const y of cells) if (pointInPolygon(sample(x, y), ring)) hits++;
  return hits / 25;
}

// A coastal crop can include water at its centre. Check the full crop against saved, rendered land.
export function overlapsRenderedLand(
  rect: Rect,
  features: readonly Pick<Feature, "id" | "geometry" | "kind" | "is_secret">[],
  terrain?: Record<string, string>,
) {
  if (!terrain) return false;
  const { x0, x1, y0, y1 } = rect;
  const frame: Pt[] = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  return features.some(
    (f) =>
      f.kind === "area" &&
      !f.is_secret &&
      !!terrain[f.id] &&
      f.geometry.length >= 3 &&
      ringsMeet(frame, f.geometry),
  );
}

/** Live child art is a non-destructive preview. Only aligned same-style
 * maps may overlay a parent; the user still explicitly approves parent artwork. */
export function showChildArtworkOnParent(child: Pick<MapRow,"image_path"|"transform"|"calibration_status"|"style_ref">,parent:Pick<MapRow,"style_ref">) {
 const tf=validMapTransform(child.transform);
 return !!child.image_path&&child.calibration_status==="calibrated"&&(child.style_ref??DEFAULT_STYLE_REF)===(parent.style_ref??DEFAULT_STYLE_REF)&&!!tf&&coverageFromAffine(tf).every(p=>p.every(n=>n>=-1e-8&&n<=1+1e-8));
}

/** Use the same current, calibrated camera for the outline and the actual crop. */
export function viewportMapRect(view: {x:number;y:number;k:number} | null, size: {w:number;h:number} | null | undefined, w:number,h:number): Rect|null {
  if (!view || !size || ![view.x,view.y,view.k,size.w,size.h,w,h].every(Number.isFinite) || Math.min(view.k,size.w,size.h,w,h)<=0) return null;
  return {x0:-view.x/(view.k*w),y0:-view.y/(view.k*h),x1:(size.w-view.x)/(view.k*w),y1:(size.h-view.y)/(view.k*h)};
}

/** Reposition the existing crop without changing its dimensions or scale. */
export function centreAreaFrame(rect:Rect, point:Pt):Rect {
  const width=rect.x1-rect.x0,height=rect.y1-rect.y0;
  const x0=Math.max(0,Math.min(1-width,point[0]-width/2));
  const y0=Math.max(0,Math.min(1-height,point[1]-height/2));
  return {x0,y0,x1:x0+width,y1:y0+height};
}

export function resizeAreaFrame(rect:Rect,factor:number,w:number,h:number):Rect {
  const x=(rect.x0+rect.x1)/2,y=(rect.y0+rect.y1)/2;
  const dx=rect.x1-rect.x0,dy=rect.y1-rect.y0;
  const f=Math.min(1/dx,1/dy,Math.max(48/(dx*w),48/(dy*h),factor));
  return centreAreaFrame({x0:0,y0:0,x1:dx*f,y1:dy*f},[x,y]);
}

/** Return a well-padded whole-landmass frame on an explicit user request,
 * independent of the phone's aspect ratio. Prefer the ring at the centre,
 * then the closest actual boundary, not an arbitrary country's bounding box. */
export function fitNearbyLandmass(rect:Rect,rings:readonly Pt[][],w:number,h:number):Rect|null {
  if (!(w>0&&h>0)) return null;
  const cx=(rect.x0+rect.x1)/2,cy=(rect.y0+rect.y1)/2;
  const distance=(ring:Pt[])=>{
    if(pointInPolygon([cx,cy],ring)) return 0;
    let best=Infinity;
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length],dx=(b[0]-a[0])*w,dy=(b[1]-a[1])*h;
      const px=(cx-a[0])*w,py=(cy-a[1])*h,t=Math.max(0,Math.min(1,(px*dx+py*dy)/(dx*dx+dy*dy||1)));
      best=Math.min(best,Math.hypot(px-t*dx,py-t*dy));
    }
    return best;
  };
  const chosen=rings.filter(r=>r.length>=3).map(r=>({r,d:distance(r)})).sort((a,b)=>a.d-b.d)[0]?.r;
  if(!chosen)return null;
  const b=bbox(chosen),dx=(b.x1-b.x0)*.08,dy=(b.y1-b.y0)*.08;
  const padded={x0:Math.max(0,b.x0-dx),y0:Math.max(0,b.y0-dy),x1:Math.min(1,b.x1+dx),y1:Math.min(1,b.y1+dy)};
  const ratio=(padded.x1-padded.x0)*w/((padded.y1-padded.y0)*h);
  const options=[1.5,1,2/3].sort((a,b)=>Math.abs(Math.log(a/ratio))-Math.abs(Math.log(b/ratio)));
  for(const aspect of options){
    const next=rectToAspect(padded,aspect,w,h);
    if(next.x0<=b.x0+1e-8&&next.y0<=b.y0+1e-8&&next.x1>=b.x1-1e-8&&next.y1>=b.y1-1e-8)return next;
  }
  return null;
}
