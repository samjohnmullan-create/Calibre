import { supabase } from "@/integrations/supabase/client";
import type { LoreEntry, MapRow } from "../api";
import type { Pt } from "../geometry";
import { DEFAULT_STYLE_REF } from "../map-styles";
import { displayArtworkPath, visualHistory, MAX_VISUAL_REVISIONS } from "../atlas-visual-revisions";
import { commitPatch, type LoreArtChange } from "./atlas-commit-patch";
import { generateMap, loadImage } from "./map-gen-client";
export type { LoreArtChange } from "./atlas-commit-patch";

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw Error("Could not prepare map artwork.");
  return ctx;
}
function guide(ctx: CanvasRenderingContext2D, p: Pt, code: string, colour: string) {
  const { width, height } = ctx.canvas;
  const x = p[0] * width,
    y = p[1] * height;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = "bold 14px sans-serif";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#111";
  ctx.fillStyle = "#fff";
  const tx = x > width - 55 ? x - 40 : x + 6,
    ty = y < 24 ? y + 18 : y - 5;
  ctx.strokeText(code, tx, ty);
  ctx.fillText(code, tx, ty);
}

// The provider can reinterpret its full reference. Composite only feathered
// discs around old and new sites, never the entire rectangle between them.
function blendPatch(
  base: CanvasRenderingContext2D,
  candidate: HTMLImageElement,
  frame: ReturnType<typeof commitPatch>,
) {
  const { x, y, spanX, spanY, outW, outH, patch } = frame;
  if (Math.abs(Math.log(candidate.naturalWidth / candidate.naturalHeight / (outW / outH))) > 0.015)
    throw Error("Spark changed the crop proportions. The original map is unchanged.");
  const mask = canvas(outW, outH),
    layer = canvas(outW, outH);
  const radius = patch.radius * outW;
  function disc(p: Pt, r: number) {
    const u = p[0] * outW,
      v = p[1] * outH;
    const gradient = mask.createRadialGradient(u, v, r * 0.66, u, v, r);
    gradient.addColorStop(0, "#000");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    mask.fillStyle = gradient;
    mask.fillRect(u - r, v - r, r * 2, r * 2);
  }
  for (const m of [...patch.erase, ...patch.draw]) disc(m.point, radius);
  mask.globalCompositeOperation = "destination-out";
  for (const m of patch.keep) disc(m.point, radius * 0.28);
  layer.drawImage(candidate, 0, 0, outW, outH);
  layer.globalCompositeOperation = "destination-in";
  layer.drawImage(mask.canvas, 0, 0);
  base.drawImage(layer.canvas, x, y, spanX, spanY);
}

export async function renderLoreCommit(
  map: MapRow,
  changes: readonly LoreArtChange[],
  lore: readonly LoreEntry[],
  context: readonly { entryId: string; point: Pt }[] = [],
  landMask?: readonly Pt[][],
): Promise<{ original: string; updated: string }> {
  if (
    landMask &&
    (!landMask.length ||
      landMask.some(
        (ring) =>
          ring.length < 3 ||
          ring.some((p) => p.length !== 2 || p.some((v) => !Number.isFinite(v) || v < 0 || v > 1)),
      ))
  )
    throw Error("Render the land before adding lore to its artwork.");
  const path = displayArtworkPath(map),
    history = visualHistory(map);
  if (
    !path ||
    !map.image_path ||
    !map.width ||
    !map.height ||
    (map.visual_artwork != null && !history)
  )
    throw Error("Map artwork or its revision history is unavailable.");
  if ((history?.revisions.length ?? 0) >= MAX_VISUAL_REVISIONS)
    throw Error("The map artwork history is full.");
  const signed = await supabase.storage.from("project-files").createSignedUrl(path, 120);
  if (signed.error || !signed.data?.signedUrl) throw Error("Cannot read current map artwork.");
  const image = await loadImage(signed.data.signedUrl);
  const w = image.naturalWidth,
    h = image.naturalHeight;
  if (
    Math.min(w, h) < 32 ||
    Math.max(w, h) > 8192 ||
    Math.abs(Math.log(w / h / (map.width / map.height))) > 0.01
  )
    throw Error("Review the map dimensions before using Commit lore.");
  const frame = commitPatch(map, w, h, changes, lore, context);
  const { x, y, spanX, spanY, outW, outH, patch } = frame;
  const base = canvas(w, h);
  base.drawImage(image, 0, 0);
  const original = base.canvas.toDataURL("image/jpeg", 0.94);
  if (original === "data:,") throw Error("Map too large for this device.");
  const reference = canvas(outW, outH);
  reference.fillStyle = "#797979";
  reference.fillRect(0, 0, outW, outH);
  reference.drawImage(image, x, y, spanX, spanY, 0, 0, outW, outH);
  patch.erase.forEach((m, i) => guide(reference, m.point, "R" + (i + 1), "#0088ff"));
  patch.draw.forEach((m, i) => guide(reference, m.point, "A" + (i + 1), "#fe29b3"));
  const blob = await new Promise<Blob | null>((resolve) =>
    reference.canvas.toBlob(resolve, "image/jpeg", 0.96),
  );
  if (!blob) throw Error("Could not prepare the artwork reference.");
  const form = new FormData();
  form.set("kind", "lore-commit");
  form.set("map_id", map.id);
  form.set("project_id", map.project_id);
  form.set("basis_image_path", map.image_path);
  form.set("basis_updated_at", map.updated_at);
  form.set("style_ref", map.style_ref || DEFAULT_STYLE_REF);
  form.set("size", outW + "x" + outH);
  form.set("lore_patch", JSON.stringify(patch));
  form.set("image", blob, "sites.jpg");
  let result: string | undefined;
  await generateMap(form, (src, final) => {
    if (final) result = src;
  });
  if (!result) throw Error("No completed artwork was returned.");
  // Blank maps retain the uncharted parchment outside the rendered land.
  // Their land polygons are disjoint by construction.
  if (landMask) {
    base.beginPath();
    for (const ring of landMask) {
      ring.forEach(([u, v], i) => {
        if (i) base.lineTo(u * w, v * h);
        else base.moveTo(u * w, v * h);
      });
      base.closePath();
    }
    base.clip();
  }
  blendPatch(base, await loadImage(result), frame);
  const updated = base.canvas.toDataURL("image/png");
  if (updated === "data:,") throw Error("Map too large for this device.");
  return { original, updated };
}
