import type { MapRow } from "./api";
import type { Rect,Pt } from "./geometry";
import {traceZone} from "./atlas-zone-artwork";
import { loadImage } from "./ai/map-gen-client";
import { activeVisual, MAX_VISUAL_REVISIONS, visualHistory } from "./atlas-visual-revisions";
import { saveVisualArtwork } from "./atlas-visual-storage";

/** Use the same half-open pixel-centre rule as drawRegionCrop. Clip to
 * integer edges but keep the original fractional transform when painting. */
export function regionPixelBounds(rect: Rect, width: number, height: number) {
  const { x0, y0, x1, y1 } = rect;
  if (![x0, y0, x1, y1].every(Number.isFinite) || x0 < -1e-8 || y0 < -1e-8 ||
      x1 > 1 + 1e-8 || y1 > 1 + 1e-8 || x1 <= x0 || y1 <= y0 ||
      !Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw Error("Choose a valid area on this map.");
  }
  const left = Math.max(0, Math.ceil(x0 * width - 0.5));
  const top = Math.max(0, Math.ceil(y0 * height - 0.5));
  const right = Math.min(width, Math.ceil(x1 * width - 0.5));
  const bottom = Math.min(height, Math.ceil(y1 * height - 0.5));
  if (left >= right || top >= bottom) throw Error("Select a larger area to re-render.");
  return { left, top, width: right - left, height: bottom - top };
}

export function regionArtworkIssue(parent: MapRow, rect?: Rect): string | null {
  const history = visualHistory(parent);
  if (parent.visual_artwork != null && !history) return "Review the existing artwork history first.";
  if ((history?.revisions.length ?? 0) >= MAX_VISUAL_REVISIONS) return "Artwork history is full.";
  const active = activeVisual(parent);
  const w = active?.width ?? parent.width, h = active?.height ?? parent.height;
  if (!parent.image_path || !w || !h) return "Open the current map artwork first.";
  if (Math.max(w, h) > 8192 || w * h > 16777216) return "This map exceeds the region editing size limit.";
  if (rect) {
    try { regionPixelBounds(rect, w, h); }
    catch (e) { return e instanceof Error ? e.message : "Check the selected area."; }
  }
  return null;
}

/** The reviewed crop already has its water restored. Only place it back
 * on the active image. Never replace the parent with the generation guide,
 * which may include temporary land fills or a rebuilt ocean outside it. */
export async function saveRegionArtwork(
  parent: MapRow,
  parentUrl: string,
  candidate: string,
  rect: Rect,
  terrain?: Record<string, string>,
  selection?: readonly Pt[],
  protectedRings: readonly Pt[][] = [],
  additionalSelection: readonly Pt[][] = [],
) {
  const issue = regionArtworkIssue(parent, rect);
  if (issue) throw Error(issue);
  const active = activeVisual(parent);
  const [base, patch] = await Promise.all([loadImage(parentUrl), loadImage(candidate)]);
  const w = base.naturalWidth, h = base.naturalHeight;
  if (w !== (active?.width ?? parent.width) || h !== (active?.height ?? parent.height)) {
    throw Error("The active artwork changed. Reopen this area before saving.");
  }
  const bounds = regionPixelBounds(rect, w, h);
  const sw = (rect.x1 - rect.x0) * w, sh = (rect.y1 - rect.y0) * h;
  if (!patch.naturalWidth || !patch.naturalHeight ||
      Math.abs(Math.log((patch.naturalWidth / patch.naturalHeight) / (sw / sh))) >= 0.04) {
    throw Error("The generated artwork does not fit this region. Generate again.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  let png: Blob | null;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Cannot prepare this map revision.");
    ctx.drawImage(base, 0, 0);
    ctx.beginPath();
    ctx.rect(bounds.left, bounds.top, bounds.width, bounds.height);
    ctx.clip();
    if(additionalSelection.length){
      // One union path clips the patch to each painted piece. Unpainted
      // gaps and holes must retain their exact previous artwork.
      ctx.beginPath();
      for(const ring of [...(selection?[selection]:[]),...additionalSelection]){
        ring.forEach(([x,y],i)=>i?ctx.lineTo(x*w,y*h):ctx.moveTo(x*w,y*h));ctx.closePath();
      }
      ctx.clip();
    }else if(selection){traceZone(ctx,selection,w,h);ctx.clip();}
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(patch, rect.x0 * w, rect.y0 * h, sw, sh);
    for(const ring of protectedRings){ctx.save();traceZone(ctx,ring,w,h);ctx.clip();ctx.drawImage(base,0,0);ctx.restore();}
    png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  } finally {
    canvas.width = 1;
  }
  if (!png) throw Error("Could not export the edited map.");
  // saveVisualArtwork verifies permissions and the reviewed map version
  // before upload and only advances history if the original still matches.
  // Only fully covered land supplied by the caller gets a new digest. Partial
  // edits must leave the rest of that land eligible for a later full render.
  const merged = terrain && Object.keys(terrain).length ? { ...active?.terrain, ...terrain } : undefined;
  await saveVisualArtwork(parent, [], png, "terrain", active?.children ?? [], undefined, merged);
}
